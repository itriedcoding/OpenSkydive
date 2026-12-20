// OpenSkydive API server: planner, built-in demo planner, desktop bridge proxy, and static web app.

import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { localDemoPlanner } from './demoPlanner.js';
import { PlannerError, callOpenAIPlanner, resolvePlannerConfig } from './planner.js';
import { validatePlanRequest } from './validators.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

export const VERSION = '1.0.0';
const DEFAULT_BRIDGE_URL = 'http://127.0.0.1:8765';
const BRIDGE_HELP = 'Start the bridge with: npm run bridge';
const BRIDGE_TOKEN_HELP =
  'The bridge rejected the per-launch token. Restart the bridge with: npm run bridge. If it already runs, restart the OpenSkydive server so it reads the new token.';

/** Path of the token file the bridge writes (mode 0600). */
export function bridgeTokenFile() {
  const configured = (process.env.BRIDGE_TOKEN_FILE || '').trim();
  if (configured) return path.resolve(configured.replace(/^~(?=$|[/\\])/, os.homedir()));
  return path.join(os.homedir(), '.openskydive', 'bridge-token');
}

/** Read the per-launch bridge token from BRIDGE_TOKEN or the bridge's token file. */
export function readBridgeToken() {
  const fromEnv = (process.env.BRIDGE_TOKEN || '').trim();
  if (fromEnv) return fromEnv;
  try {
    return fs.readFileSync(bridgeTokenFile(), 'utf8').trim();
  } catch {
    return '';
  }
}

/** Minimal .env loader so `npm start` works without extra packages. Existing env vars win. */
export function loadDotEnv(filePath = path.join(ROOT, '.env')) {
  try {
    if (!fs.existsSync(filePath)) return;
    const text = fs.readFileSync(filePath, 'utf8');
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!match) continue;
      const key = match[1];
      let value = match[2].trim();
      if (/^(['"]).*\1$/.test(value)) {
        value = value.slice(1, -1);
      } else {
        value = value.replace(/\s+#.*$/, '').trim();
      }
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch {
    // A missing or unreadable .env file is not fatal; environment variables still work.
  }
}

function bridgeBaseUrl() {
  const raw = (process.env.BRIDGE_URL || DEFAULT_BRIDGE_URL).trim() || DEFAULT_BRIDGE_URL;
  return raw.replace(/\/+$/, '');
}

/** Forward a request to the local Python desktop bridge and relay its JSON response. */
async function proxyBridge(res, { method, endpoint, body, timeoutMs }) {
  const url = `${bridgeBaseUrl()}${endpoint}`;
  const token = readBridgeToken();
  let response;
  let text = '';
  try {
    const init = {
      method,
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    };
    if (token) {
      init.headers['X-Bridge-Token'] = token;
    }
    if (body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    response = await fetch(url, init);
    text = await response.text();
  } catch {
    return res.status(503).json({
      ok: false,
      error: 'bridge_unreachable',
      message: BRIDGE_HELP,
    });
  }

  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }

  // A 401 from the bridge means the token is missing, stale, or from another launch.
  if (response.status === 401) {
    return res.status(503).json({
      ok: false,
      error: 'bridge_unauthorized',
      message: BRIDGE_TOKEN_HELP,
    });
  }

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return res.status(response.status).json(data);
  }
  return res.status(response.ok ? 502 : response.status).json({
    ok: false,
    error: 'bridge_bad_response',
    message: 'The desktop bridge returned an unreadable response. Check the bridge terminal.',
  });
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // API responses must never be cached: screen frames and transcripts stay out of caches.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store, max-age=0');
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });
  app.use('/api', express.json({ limit: '30mb' }));

  app.get('/api/health', (req, res) => {
    const config = resolvePlannerConfig(process.env);
    res.json({
      ok: true,
      planner: config.planner,
      model: config.model,
      fastModel: config.fastModel,
      version: VERSION,
    });
  });

  app.post('/api/plan', async (req, res) => {
    const validation = validatePlanRequest(req.body);
    if (!validation.ok) {
      return res.status(400).json({ error: 'invalid_request', message: validation.message });
    }
    const body = validation.body;
    const config = resolvePlannerConfig(process.env);

    try {
      let plan;
      if (config.enabled) {
        plan = await callOpenAIPlanner(body, process.env);
      } else if (body.screen.mode === 'desktop') {
        return res.status(503).json({
          error: 'missing_api_key',
          message:
            'Real desktop control needs an AI planner. Set OPENAI_API_KEY (or OPENAI_BASE_URL for a local model) and restart the server.',
        });
      } else {
        plan = localDemoPlanner(body);
      }
      return res.json(plan);
    } catch (error) {
      if (error instanceof PlannerError) {
        // Log only a short, redacted message. Never log prompts, screen frames, or keys.
        console.error(`[planner] ${error.code}: ${error.message.slice(0, 300)}`);
        return res.status(error.status || 502).json({ error: error.code, message: error.message });
      }
      console.error(`[planner] unexpected error: ${error?.name || 'Error'}`);
      return res.status(502).json({
        error: 'planner_error',
        message: 'The AI planner failed unexpectedly. Please try again.',
      });
    }
  });

  app.get('/api/bridge/health', async (req, res) => {
    await proxyBridge(res, { method: 'GET', endpoint: '/health', timeoutMs: 2500 });
  });

  app.get('/api/bridge/screen', async (req, res) => {
    await proxyBridge(res, { method: 'GET', endpoint: '/screen', timeoutMs: 15000 });
  });

  app.post('/api/bridge/action', async (req, res) => {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    await proxyBridge(res, { method: 'POST', endpoint: '/action', body, timeoutMs: 15000 });
  });

  // Unknown API routes return JSON instead of the single-page app.
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'not_found', message: 'Unknown API endpoint.' });
  });

  const indexFile = path.join(DIST, 'index.html');
  const hasDist = fs.existsSync(indexFile);

  if (hasDist) {
    app.use(
      express.static(DIST, {
        index: false,
        fallthrough: true,
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
        },
      }),
    );
    // Single-page app fallback for client-side GET routes. /api is already handled.
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path === '/api' || req.path.startsWith('/api/')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(indexFile);
    });
  } else {
    app.get('/', (req, res) => {
      res
        .type('text/plain')
        .send(
          'OpenSkydive API is running. The web app is not built yet.\nRun "npm install" then "npm run build" (or "npm run dev"), then reload this page.\n',
        );
    });
  }

  // JSON error handler for body-parser and unexpected errors.
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error?.type === 'entity.too.large' || error?.status === 413) {
      return res.status(413).json({
        error: 'payload_too_large',
        message: 'Request body is too large. Screen frames must be under 30 MB.',
      });
    }
    if (error instanceof SyntaxError && error?.status === 400) {
      return res.status(400).json({ error: 'invalid_json', message: 'Request body is not valid JSON.' });
    }
    console.error(`[server] unexpected error: ${error?.name || 'Error'}`);
    return res.status(500).json({ error: 'server_error', message: 'The server hit an unexpected error.' });
  });

  return app;
}

const isMain = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  loadDotEnv();
  // Also read optional user-level config, used by the macOS menu-bar app bundle.
  loadDotEnv(path.join(os.homedir(), '.openskydive', '.env'));
  const app = createApp();
  const config = resolvePlannerConfig(process.env);
  const port = Number(process.env.PORT) || (process.argv.includes('--dev') ? 8787 : 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`OpenSkydive server listening on http://localhost:${port}`);
    console.log(
      config.planner === 'openai'
        ? `Planner: OpenAI-compatible (${config.model}${config.fastModel ? `, fast: ${config.fastModel}` : ''})`
        : 'Planner: built-in demo planner (set OPENAI_API_KEY or OPENAI_BASE_URL for open-ended tasks)',
    );
  });
}
