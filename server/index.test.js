import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from './index.js';

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer(createApp());
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        base: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

function clearPlannerEnv() {
  delete process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_BASE_URL;
  delete process.env.OPENAI_MODEL;
  delete process.env.OPENAI_FAST_MODEL;
}

test('HTTP API: health, demo plan, validation, missing key, bridge proxy and 404', async (t) => {
  const saved = {};
  for (const key of [
    'OPENAI_API_KEY',
    'OPENAI_BASE_URL',
    'OPENAI_MODEL',
    'OPENAI_FAST_MODEL',
    'BRIDGE_URL',
    'BRIDGE_TOKEN',
    'BRIDGE_TOKEN_FILE',
  ]) {
    saved[key] = process.env[key];
  }
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  clearPlannerEnv();
  process.env.OPENAI_MODEL = 'gpt-test-model';
  process.env.OPENAI_FAST_MODEL = 'gpt-fast';
  process.env.BRIDGE_URL = 'http://127.0.0.1:9';
  delete process.env.BRIDGE_TOKEN;
  process.env.BRIDGE_TOKEN_FILE = path.join(os.tmpdir(), `openskydive-missing-token-${process.pid}`);

  const server = await startServer();
  t.after(() => server.close());

  // Health in demo mode.
  let response = await fetch(`${server.base}/api/health`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store, max-age=0');
  assert.deepEqual(await response.json(), {
    ok: true,
    planner: 'demo',
    model: 'gpt-test-model',
    fastModel: 'gpt-fast',
    version: '1.0.0',
  });

  // Demo plan works without a key.
  response = await fetch(`${server.base}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      goal: 'Take a note called Launch day',
      instructions: [],
      history: [],
      screen: { mode: 'demo', elements: [] },
      settings: { actionSpeed: 'balanced', modelSpeed: 'default' },
    }),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store, max-age=0');
  const plan = await response.json();
  assert.equal(plan.source, 'local-demo');
  assert.equal(plan.done, true);
  assert.ok(plan.actions.length >= 5);
  assert.equal(plan.actions[0].target, 'dock.notes');

  // Validation errors are JSON 400.
  response = await fetch(`${server.base}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ goal: '', screen: { mode: 'demo' } }),
  });
  assert.equal(response.status, 400);
  const badRequest = await response.json();
  assert.equal(badRequest.error, 'invalid_request');

  // Malformed JSON is a JSON 400 too.
  response = await fetch(`${server.base}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"goal": ',
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'invalid_json');

  // Real desktop mode needs a planner key.
  response = await fetch(`${server.base}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      goal: 'Open the browser.',
      screen: { mode: 'desktop', image: 'data:image/jpeg;base64,AAAA', width: 1440, height: 900 },
    }),
  });
  assert.equal(response.status, 503);
  const missingKey = await response.json();
  assert.equal(missingKey.error, 'missing_api_key');
  assert.match(missingKey.message, /OPENAI_API_KEY/);

  // Bridge proxy reports an unreachable bridge clearly.
  response = await fetch(`${server.base}/api/bridge/health`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: 'bridge_unreachable',
    message: 'Start the bridge with: npm run bridge',
  });

  response = await fetch(`${server.base}/api/bridge/screen`);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'bridge_unreachable');

  response = await fetch(`${server.base}/api/bridge/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'click', x: 500, y: 500 }),
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'bridge_unreachable');

  // Unknown API endpoint is JSON 404, not the SPA.
  response = await fetch(`${server.base}/api/nope`);
  assert.equal(response.status, 404);
  assert.equal((await response.json()).error, 'not_found');

  // A custom OpenAI-compatible base URL enables the AI planner even without a key.
  process.env.OPENAI_BASE_URL = 'http://localhost:11434/v1';
  response = await fetch(`${server.base}/api/health`);
  assert.equal((await response.json()).planner, 'openai');
});

test('HTTP API: bridge proxy sends the per-launch token and rejects unauthorized bridge responses', async (t) => {
  const saved = { ...process.env };
  const expectedToken = 'test-bridge-token-' + 'a'.repeat(24);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openskydive-token-'));
  const tokenFile = path.join(tmpDir, 'bridge-token');
  const seen = [];

  const bridge = http.createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, token: req.headers['x-bridge-token'] || null });
    if (req.headers['x-bridge-token'] !== expectedToken) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'unauthorized', message: 'bad token' }));
      return;
    }
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url === '/health') {
        res.end(JSON.stringify({ ok: true, version: '1.0.0' }));
      } else if (req.url === '/screen') {
        res.end(JSON.stringify({ image: 'data:image/jpeg;base64,AAAA', width: 10, height: 10 }));
      } else {
        res.end(JSON.stringify({ ok: true, action: JSON.parse(raw || '{}').type || 'unknown' }));
      }
    });
  });
  await new Promise((resolve, reject) => {
    bridge.once('error', reject);
    bridge.listen(0, '127.0.0.1', resolve);
  });
  t.after(async () => {
    await new Promise((done) => bridge.close(done));
    fs.rmSync(tmpDir, { recursive: true, force: true });
    process.env = saved;
  });

  process.env.BRIDGE_URL = `http://127.0.0.1:${bridge.address().port}`;
  process.env.BRIDGE_TOKEN = expectedToken;
  process.env.BRIDGE_TOKEN_FILE = path.join(tmpDir, 'unused-token-file');

  const server = await startServer();
  t.after(() => server.close());

  // Every proxied call carries the token from BRIDGE_TOKEN.
  let response = await fetch(`${server.base}/api/bridge/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, version: '1.0.0' });
  assert.equal(seen.at(-1).token, expectedToken);

  response = await fetch(`${server.base}/api/bridge/screen`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).width, 10);
  assert.equal(seen.at(-1).token, expectedToken);

  response = await fetch(`${server.base}/api/bridge/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'click', x: 500, y: 500 }),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).action, 'click');
  assert.equal(seen.at(-1).token, expectedToken);

  // A stale or wrong token is reported clearly and does not reach the action handler.
  process.env.BRIDGE_TOKEN = 'wrong-token-' + 'b'.repeat(24);
  const beforeWrong = seen.length;
  response = await fetch(`${server.base}/api/bridge/action`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'click', x: 500, y: 500 }),
  });
  assert.equal(response.status, 503);
  const unauthorized = await response.json();
  assert.equal(unauthorized.ok, false);
  assert.equal(unauthorized.error, 'bridge_unauthorized');
  assert.match(unauthorized.message, /npm run bridge/);
  assert.equal(seen.length, beforeWrong + 1);
  assert.equal(seen.at(-1).token, process.env.BRIDGE_TOKEN);

  // Without an env token, the server reads the token file written by the bridge.
  delete process.env.BRIDGE_TOKEN;
  fs.writeFileSync(tokenFile, `${expectedToken}\n`);
  process.env.BRIDGE_TOKEN_FILE = tokenFile;
  response = await fetch(`${server.base}/api/bridge/health`);
  assert.equal(response.status, 200);
  assert.equal(seen.at(-1).token, expectedToken);

  // No token at all sends no header; the bridge answers 401 and the proxy reports it.
  process.env.BRIDGE_TOKEN_FILE = path.join(tmpDir, 'no-such-token-file');
  response = await fetch(`${server.base}/api/bridge/health`);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'bridge_unauthorized');
  assert.equal(seen.at(-1).token, null);
});

test('HTTP API: real desktop plan forwards to the AI planner and relays provider errors without keys', async (t) => {
  const saved = { ...process.env };
  const originalFetch = globalThis.fetch;
  t.after(() => {
    process.env = saved;
    globalThis.fetch = originalFetch;
  });

  process.env.OPENAI_API_KEY = 'sk-http-secret';
  process.env.OPENAI_BASE_URL = 'https://api.example.test/v1';
  delete process.env.OPENAI_MODEL;
  delete process.env.OPENAI_FAST_MODEL;
  process.env.BRIDGE_URL = 'http://127.0.0.1:9';

  const server = await startServer();
  t.after(() => server.close());
  const realFetch = originalFetch;

  // First call: planner fails with a 401 that echoes the key.
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith(server.base)) return realFetch(url, init);
    const body = JSON.parse(init.body);
    assert.equal(body.model, 'gpt-4.1-mini');
    assert.equal(init.headers.Authorization, 'Bearer sk-http-secret');
    return new Response(
      JSON.stringify({ error: { message: 'Invalid key sk-http-secret' } }),
      { status: 401, headers: { 'Content-Type': 'application/json' } },
    );
  };

  let response = await realFetch(`${server.base}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      goal: 'Click the blue button.',
      screen: { mode: 'desktop', image: 'data:image/jpeg;base64,AAAA' },
      settings: { modelSpeed: 'fastest' },
    }),
  });
  assert.equal(response.status, 502);
  const errorBody = await response.json();
  assert.equal(errorBody.error, 'planner_auth');
  assert.equal(errorBody.message.includes('sk-http-secret'), false);
  assert.match(errorBody.message, /\[redacted\]/);

  // Second call: planner succeeds and the server returns a normalized plan.
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith(server.base)) return realFetch(url, init);
    const body = JSON.parse(init.body);
    assert.equal(body.model, 'gpt-4.1-mini');
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                say: 'I see the button.',
                actions: [{ type: 'move', x: 200, y: 300 }],
                overlays: [{ kind: 'box', x: 200, y: 300, w: 120, h: 50 }],
                clearOverlays: true,
                done: true,
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  response = await realFetch(`${server.base}/api/plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      goal: 'Where is the blue button?',
      screen: { mode: 'desktop', image: 'data:image/jpeg;base64,AAAA' },
    }),
  });
  assert.equal(response.status, 200);
  const plan = await response.json();
  assert.equal(plan.source, 'openai');
  assert.equal(plan.say, 'I see the button.');
  assert.equal(plan.actions.length, 1);
  assert.equal(plan.overlays[0].kind, 'box');
  assert.equal(plan.done, true);
});
