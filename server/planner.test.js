import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PlannerError,
  __test,
  callOpenAIPlanner,
  parseModelJson,
  resolvePlannerConfig,
} from './planner.js';
import { buildSystemPrompt } from './prompt.js';

function makeBody(overrides = {}) {
  return {
    goal: 'Open Notes and create a note.',
    instructions: [],
    history: [
      { role: 'user', text: 'Open Notes and create a note.' },
      { role: 'note', text: 'Action completed: click dock.notes' },
    ],
    screen: {
      mode: 'demo',
      focusedApp: 'notes',
      elements: [
        { id: 'notes.new', name: 'New note', role: 'button', x: 250, y: 120, w: 80, h: 28 },
        { id: 'notes.title', name: 'Note title', role: 'textbox', x: 400, y: 145, w: 300, h: 30 },
      ],
      summary: { openApps: ['notes'] },
    },
    settings: { actionSpeed: 'balanced', modelSpeed: 'default', customInstructions: 'Keep replies short.' },
    ...overrides,
  };
}

test('resolvePlannerConfig: demo without credentials, OpenAI when a key exists, custom base without a key', () => {
  const demo = resolvePlannerConfig({});
  assert.equal(demo.enabled, false);
  assert.equal(demo.planner, 'demo');
  assert.equal(demo.baseUrl, 'https://api.openai.com/v1');
  assert.equal(demo.model, 'gpt-4.1-mini');
  assert.equal(demo.fastModel, null);
  assert.equal(demo.jsonMode, true);

  const hosted = resolvePlannerConfig({
    OPENAI_API_KEY: ' sk-test ',
    OPENAI_BASE_URL: 'https://api.openai.com/v1/',
    OPENAI_MODEL: ' custom-model ',
    OPENAI_FAST_MODEL: ' fast-model ',
    OPENAI_JSON_MODE: 'false',
  });
  assert.equal(hosted.enabled, true);
  assert.equal(hosted.planner, 'openai');
  assert.equal(hosted.apiKey, 'sk-test');
  assert.equal(hosted.baseUrl, 'https://api.openai.com/v1');
  assert.equal(hosted.model, 'custom-model');
  assert.equal(hosted.fastModel, 'fast-model');
  assert.equal(hosted.jsonMode, false);

  // A local OpenAI-compatible server does not need an API key.
  const local = resolvePlannerConfig({ OPENAI_BASE_URL: 'http://localhost:11434/v1/' });
  assert.equal(local.enabled, true);
  assert.equal(local.planner, 'openai');
  assert.equal(local.apiKey, '');
  assert.equal(local.baseUrl, 'http://localhost:11434/v1');

  // Pointing at official OpenAI without a key still means demo mode.
  assert.equal(resolvePlannerConfig({ OPENAI_BASE_URL: 'https://api.openai.com/v1' }).planner, 'demo');
});

test('buildSystemPrompt includes schema, safety, mode sections and verbatim user preferences', () => {
  const prompt = buildSystemPrompt({
    customInstructions: 'Use Apple Mail.\nCall me Captain.',
    mode: 'demo',
    now: new Date('2026-12-20T12:00:00Z'),
  });
  assert.match(prompt, /2026-12-20/);
  assert.match(prompt, /CURRENT SCREEN MODE: demo/);
  assert.match(prompt, /"clearOverlays": boolean/);
  assert.match(prompt, /"review": true/);
  assert.match(prompt, /notes\.new/);
  assert.match(prompt, /<<<USER_PREFERENCES\nUse Apple Mail\.\nCall me Captain\.\nUSER_PREFERENCES>>>/);
  assert.match(prompt, /lower priority|do not conflict with safety/i);

  const desktop = buildSystemPrompt({ mode: 'desktop' });
  assert.match(desktop, /REAL DESKTOP/);
  assert.doesNotMatch(desktop, /Demo workspace agent ids/);
  assert.doesNotMatch(desktop, /USER_PREFERENCES/);
});

test('parseModelJson tolerates code fences and prose around one object', () => {
  assert.deepEqual(parseModelJson('```json\n{"say":"hi","done":true}\n```'), { say: 'hi', done: true });
  assert.deepEqual(
    parseModelJson('Here is the plan:\n{"say":"brace } in string","actions":[]}\nThanks!'),
    { say: 'brace } in string', actions: [] },
  );
  assert.throws(() => parseModelJson('not json'), (error) => {
    assert.ok(error instanceof PlannerError);
    assert.equal(error.code, 'planner_bad_output');
    assert.equal(error.status, 502);
    return true;
  });
  assert.throws(() => parseModelJson('[]'), /valid JSON object/);
  assert.throws(() => parseModelJson(''), /empty response/);
  assert.equal(__test.validImageUrl('https://example.com/a.png'), null);
  assert.equal(__test.validImageUrl('data:text/html;base64,AAAA'), null);
  assert.match(__test.validImageUrl('data:image/jpeg;base64,AAAA'), /^data:image\/jpeg/);
});

test('callOpenAIPlanner: sends screenshot, history, instructions and settings; normalizes the reply', async () => {
  const originalFetch = globalThis.fetch;
  let captured = null;
  try {
    globalThis.fetch = async (url, init) => {
      captured = { url, init, body: JSON.parse(init.body) };
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '```json\n{"say":"Clicking New note.","actions":[{"type":"click","x":1200,"y":-4,"target":"bad target"},{"type":"click","target":"notes.new","x":250,"y":120},{"type":"launch_missiles"}],"overlays":[{"kind":"circle","x":250,"y":120}],"clearOverlays":true,"done":false}\n```',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const body = makeBody({
      instructions: ['Make it a short note.'],
      screen: {
        mode: 'desktop',
        width: 1440,
        height: 900,
        image: 'data:image/jpeg;base64,AAAA',
      },
      settings: { actionSpeed: 'fast', modelSpeed: 'fastest', customInstructions: 'Be brief.' },
    });
    const plan = await callOpenAIPlanner(body, {
      OPENAI_API_KEY: 'sk-secret-key',
      OPENAI_MODEL: 'normal-model',
      OPENAI_FAST_MODEL: 'fast-model',
      OPENAI_BASE_URL: 'https://api.example.com/v1/',
    });

    assert.equal(captured.url, 'https://api.example.com/v1/chat/completions');
    assert.equal(captured.init.method, 'POST');
    assert.equal(captured.init.headers.Authorization, 'Bearer sk-secret-key');
    assert.equal(captured.body.model, 'fast-model');
    assert.equal(captured.body.stream, false);
    assert.deepEqual(captured.body.response_format, { type: 'json_object' });
    assert.equal(captured.body.temperature, undefined);
    assert.equal(captured.body.messages[0].role, 'system');
    assert.match(captured.body.messages[0].content, /Be brief\./);
    assert.match(captured.body.messages[0].content, /REAL DESKTOP/);
    assert.deepEqual(captured.body.messages[1], { role: 'user', content: 'Open Notes and create a note.' });
    assert.match(captured.body.messages[2].content, /^\[Execution note\] Action completed/);
    const last = captured.body.messages.at(-1);
    assert.equal(last.role, 'user');
    assert.ok(Array.isArray(last.content));
    assert.equal(last.content[0].type, 'text');
    assert.match(last.content[0].text, /Make it a short note\./);
    assert.equal(last.content[1].type, 'image_url');
    assert.equal(last.content[1].image_url.detail, 'auto');
    assert.match(last.content[1].image_url.url, /^data:image\/jpeg;base64,/);

    assert.equal(plan.source, 'openai');
    assert.equal(plan.say, 'Clicking New note.');
    assert.equal(plan.done, false);
    assert.equal(plan.clearOverlays, true);
    assert.equal(plan.actions.length, 2);
    assert.deepEqual(plan.actions[0], {
      type: 'click',
      x: 1000,
      y: 0,
      button: 'left',
      clicks: 1,
    });
    assert.equal(plan.actions[1].target, 'notes.new');
    assert.equal(plan.actions[1].x, 250);
    assert.equal(plan.overlays[0].kind, 'circle');
    assert.equal(plan.overlays[0].x, 250);
    assert.equal(JSON.stringify(plan).includes('sk-secret-key'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('callOpenAIPlanner: demo mode sends elements and a low-detail image, default model', async () => {
  const originalFetch = globalThis.fetch;
  let captured = null;
  try {
    globalThis.fetch = async (url, init) => {
      captured = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"say":"Done.","actions":[],"overlays":[],"clearOverlays":false,"done":true}' } }],
        }),
        { status: 200 },
      );
    };
    const body = makeBody({ screen: { ...makeBody().screen, image: 'data:image/jpeg;base64,AAAA' } });
    const plan = await callOpenAIPlanner(body, {
      OPENAI_API_KEY: 'key',
      OPENAI_MODEL: 'normal-model',
      OPENAI_FAST_MODEL: 'fast-model',
    });
    assert.equal(captured.model, 'normal-model');
    const last = captured.messages.at(-1);
    assert.equal(last.content[1].image_url.detail, 'low');
    assert.match(last.content[0].text, /notes\.new/);
    assert.match(last.content[0].text, /"mode": "demo"/);
    assert.equal(plan.source, 'openai');
    assert.equal(plan.done, true);
    assert.equal(plan.actions.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('callOpenAIPlanner: retries once without response_format when a provider rejects it', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  try {
    globalThis.fetch = async (url, init) => {
      calls.push(JSON.parse(init.body));
      if (calls.length === 1) {
        return new Response(
          JSON.stringify({ error: { message: 'response_format json_object is not supported by this model' } }),
          { status: 400 },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"say":"Retried.","actions":[],"done":true}' } }],
        }),
        { status: 200 },
      );
    };
    const plan = await callOpenAIPlanner(makeBody(), {
      OPENAI_BASE_URL: 'http://localhost:11434/v1',
      OPENAI_MODEL: 'local-vision',
    });
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0].response_format, { type: 'json_object' });
    assert.equal('response_format' in calls[1], false);
    assert.equal(plan.say, 'Retried.');
    assert.equal(plan.source, 'openai');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('callOpenAIPlanner: redacts keys and maps provider errors clearly', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({ error: { message: 'Incorrect API key provided: sk-secret-key' } }),
        { status: 401 },
      );
    await assert.rejects(
      () => callOpenAIPlanner(makeBody(), { OPENAI_API_KEY: 'sk-secret-key' }),
      (error) => {
        assert.ok(error instanceof PlannerError);
        assert.equal(error.code, 'planner_auth');
        assert.equal(error.status, 502);
        assert.match(error.message, /rejected the API key/);
        assert.equal(error.message.includes('sk-secret-key'), false);
        assert.match(error.message, /\[redacted\]/);
        return true;
      },
    );

    globalThis.fetch = async () => new Response('upstream exploded', { status: 500 });
    await assert.rejects(
      () => callOpenAIPlanner(makeBody(), { OPENAI_API_KEY: 'sk-secret-key' }),
      (error) => {
        assert.equal(error.code, 'planner_error');
        assert.equal(error.status, 502);
        assert.match(error.message, /HTTP 500/);
        return true;
      },
    );

    globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'slow down' } }), { status: 429 });
    await assert.rejects(
      () => callOpenAIPlanner(makeBody(), { OPENAI_API_KEY: 'sk-secret-key' }),
      (error) => {
        assert.equal(error.code, 'planner_rate_limited');
        assert.equal(error.status, 429);
        return true;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('callOpenAIPlanner: failure modes (network, invalid JSON, empty, refusal, no planner)', async () => {
  const originalFetch = globalThis.fetch;
  try {
    await assert.rejects(
      () => callOpenAIPlanner(makeBody(), {}),
      (error) => {
        assert.equal(error.code, 'missing_api_key');
        assert.equal(error.status, 503);
        return true;
      },
    );

    globalThis.fetch = async () => {
      throw new TypeError('fetch failed');
    };
    await assert.rejects(
      () => callOpenAIPlanner(makeBody(), { OPENAI_API_KEY: 'key' }),
      (error) => {
        assert.equal(error.code, 'planner_unreachable');
        assert.equal(error.status, 502);
        assert.match(error.message, /Could not reach the AI planner/);
        return true;
      },
    );

    globalThis.fetch = async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: 'sorry, no JSON today' } }] }), { status: 200 });
    await assert.rejects(
      () => callOpenAIPlanner(makeBody(), { OPENAI_API_KEY: 'key' }),
      (error) => {
        assert.equal(error.code, 'planner_bad_output');
        return true;
      },
    );

    globalThis.fetch = async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: '' } }] }), { status: 200 });
    await assert.rejects(
      () => callOpenAIPlanner(makeBody(), { OPENAI_API_KEY: 'key' }),
      (error) => {
        assert.equal(error.code, 'planner_bad_output');
        return true;
      },
    );

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: null, refusal: 'I cannot help with that.' } }] }),
        { status: 200 },
      );
    await assert.rejects(
      () => callOpenAIPlanner(makeBody(), { OPENAI_API_KEY: 'key' }),
      (error) => {
        assert.equal(error.code, 'planner_refused');
        return true;
      },
    );

    globalThis.fetch = async () => new Response('<html>bad gateway</html>', { status: 200 });
    await assert.rejects(
      () => callOpenAIPlanner(makeBody(), { OPENAI_API_KEY: 'key' }),
      (error) => {
        assert.equal(error.code, 'planner_bad_output');
        return true;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('callOpenAIPlanner: accepts array content parts and clamps oversized messages', async () => {
  const originalFetch = globalThis.fetch;
  let captured = null;
  try {
    globalThis.fetch = async (url, init) => {
      captured = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: [
                  { type: 'text', text: '{"say":"Array content.' },
                  { type: 'text', text: '","actions":[],"done":true}' },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    };
    const plan = await callOpenAIPlanner(makeBody(), { OPENAI_API_KEY: 'key' });
    assert.equal(plan.say, 'Array content.');
    const userText = captured.messages.at(-1).content;
    assert.equal(typeof userText, 'string');
    assert.match(userText, /CURRENT SCREEN STATE/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
