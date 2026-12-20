// OpenAI-compatible chat completions planner. Works with OpenAI, Ollama, and other compatible endpoints.

import { buildSystemPrompt } from './prompt.js';
import { cleanString, isPlainObject, normalizePlan } from './validators.js';

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4.1-mini';
const REQUEST_TIMEOUT_MS = 75_000;
const MAX_ELEMENT_COUNT = 160;

export class PlannerError extends Error {
  constructor(message, { code = 'planner_error', status = 502 } = {}) {
    super(message);
    this.name = 'PlannerError';
    this.code = code;
    this.status = status;
  }
}

function officialOpenAI(baseUrl) {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === 'openai.com' || host.endsWith('.openai.com');
  } catch {
    return false;
  }
}

/** Resolve planner configuration from environment variables. */
export function resolvePlannerConfig(env = process.env) {
  const apiKey = typeof env.OPENAI_API_KEY === 'string' ? env.OPENAI_API_KEY.trim() : '';
  const rawBase = typeof env.OPENAI_BASE_URL === 'string' ? env.OPENAI_BASE_URL.trim() : '';
  const baseUrl = (rawBase || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const customBase = Boolean(rawBase) && !officialOpenAI(baseUrl);
  const enabled = Boolean(apiKey) || customBase;
  const model = (typeof env.OPENAI_MODEL === 'string' && env.OPENAI_MODEL.trim()) || DEFAULT_MODEL;
  const fastModel = (typeof env.OPENAI_FAST_MODEL === 'string' && env.OPENAI_FAST_MODEL.trim()) || null;
  const jsonMode = !['false', '0', 'no', 'off'].includes(String(env.OPENAI_JSON_MODE ?? 'true').trim().toLowerCase());

  return {
    enabled,
    planner: enabled ? 'openai' : 'demo',
    apiKey,
    baseUrl,
    model,
    fastModel,
    jsonMode,
  };
}

function finiteOrNull(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Keep only the useful fields of demo elements so the prompt stays small. */
function compactElements(elements) {
  if (!Array.isArray(elements)) return [];
  const out = [];
  for (const el of elements.slice(0, MAX_ELEMENT_COUNT)) {
    if (!isPlainObject(el) || typeof el.id !== 'string' || !el.id) continue;
    const item = {
      id: cleanString(el.id, 100),
      name: cleanString(el.name, 160),
      role: cleanString(el.role, 40) || 'element',
    };
    if (typeof el.app === 'string' && el.app) item.app = cleanString(el.app, 40);
    if (typeof el.text === 'string' && el.text) item.text = cleanString(el.text, 260);
    if (typeof el.value === 'string' && el.value) item.value = cleanString(el.value, 260);
    for (const key of ['x', 'y', 'w', 'h']) {
      const n = finiteOrNull(el[key]);
      if (n !== null) item[key] = Math.round(n * 100) / 100;
    }
    if (el.risk === true) item.risk = true;
    if (finiteOrNull(el.clicks) === 2) item.clicks = 2;
    out.push(item);
  }
  return out;
}

function serializeScreen(screen) {
  const state = { mode: screen.mode };
  if (screen.focusedApp) state.focusedApp = cleanString(screen.focusedApp, 80);
  if (screen.width) state.width = screen.width;
  if (screen.height) state.height = screen.height;

  let summaryText = '';
  if (screen.summary !== undefined) {
    try {
      summaryText = typeof screen.summary === 'string' ? screen.summary : JSON.stringify(screen.summary);
    } catch {
      summaryText = String(screen.summary);
    }
    if (summaryText && summaryText.length > 7000) summaryText = `${summaryText.slice(0, 7000)}…[summary truncated]`;
    if (summaryText) state.summary = summaryText;
  }

  if (screen.mode === 'demo') state.elements = compactElements(screen.elements);

  let json;
  try {
    json = JSON.stringify(state, null, 1);
  } catch {
    json = '{"mode":"demo","note":"screen state could not be serialized"}';
  }
  if (json.length > 20000) json = `${json.slice(0, 20000)}\n…[state truncated]`;
  return json;
}

function buildHistoryMessages(history) {
  if (!Array.isArray(history)) return [];
  const messages = [];
  for (const entry of history.slice(-20)) {
    if (!isPlainObject(entry)) continue;
    const text = cleanString(entry.text, 3000);
    if (!text) continue;
    if (entry.role === 'assistant') {
      messages.push({ role: 'assistant', content: text });
    } else if (entry.role === 'note') {
      messages.push({ role: 'user', content: `[Execution note] ${text}` });
    } else {
      messages.push({ role: 'user', content: text });
    }
  }
  return messages;
}

function buildUserText(body) {
  const goal = cleanString(body.goal, 8000);
  const instructions = Array.isArray(body.instructions)
    ? body.instructions.map((item) => cleanString(item, 2000)).filter(Boolean)
    : [];
  const instructionText = instructions.length
    ? instructions.map((item, index) => `${index + 1}. ${item}`).join('\n')
    : '(none)';
  return `USER GOAL:\n${goal || '(the goal is given in the new instructions)'}\n\nNEW INSTRUCTIONS SINCE THE LAST STEP (follow these):\n${instructionText}\n\nCURRENT SCREEN STATE (JSON):\n${serializeScreen(body.screen || { mode: 'demo' })}`;
}

function validImageUrl(image) {
  if (typeof image !== 'string') return null;
  const value = image.trim();
  if (/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(value)) return value;
  return null;
}

function buildMessages(body) {
  const customInstructions = isPlainObject(body.settings) ? body.settings.customInstructions : '';
  const mode = body.screen?.mode === 'desktop' ? 'desktop' : 'demo';
  const system = buildSystemPrompt({ customInstructions, mode });
  const messages = [{ role: 'system', content: system }, ...buildHistoryMessages(body.history)];
  const text = buildUserText(body);
  const image = validImageUrl(body.screen?.image);
  if (image) {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text },
        { type: 'image_url', image_url: { url: image, detail: mode === 'demo' ? 'low' : 'auto' } },
      ],
    });
  } else {
    messages.push({ role: 'user', content: text });
  }
  return messages;
}

function redact(text, secret) {
  let out = String(text ?? '');
  if (secret) out = out.split(secret).join('[redacted]');
  return out;
}

function providerMessage(rawText) {
  const text = String(rawText ?? '').trim();
  if (!text) return '';
  try {
    const parsed = JSON.parse(text);
    const message =
      parsed?.error?.message ?? parsed?.message ?? parsed?.detail ?? parsed?.error ?? null;
    if (typeof message === 'string' && message.trim()) return message.trim().slice(0, 600);
  } catch {
    // Not JSON; fall through to plain text.
  }
  return text.slice(0, 600);
}

function extractMessageContent(message) {
  if (!isPlainObject(message)) return { content: '', refusal: '' };
  let content = '';
  if (typeof message.content === 'string') {
    content = message.content;
  } else if (Array.isArray(message.content)) {
    content = message.content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (isPlainObject(part) && typeof part.text === 'string') return part.text;
        return '';
      })
      .join('');
  }
  const refusal = typeof message.refusal === 'string' ? message.refusal : '';
  return { content, refusal };
}

function firstBalancedJsonObject(text) {
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start !== -1) return text.slice(start, i + 1);
      }
    }
  }
  return null;
}

/** Parse JSON out of model content, tolerating code fences and extra prose. */
export function parseModelJson(content) {
  if (typeof content !== 'string' || !content.trim()) {
    throw new PlannerError('The AI planner returned an empty response.', {
      code: 'planner_bad_output',
      status: 502,
    });
  }
  const trimmed = content.trim();
  const unfenced = trimmed
    .replace(/^```(?:json|JSON)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();

  const candidates = [unfenced];
  const extracted = firstBalancedJsonObject(unfenced);
  if (extracted && extracted !== unfenced) candidates.push(extracted);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (isPlainObject(parsed)) return parsed;
    } catch {
      // Try the next candidate.
    }
  }
  throw new PlannerError('The AI planner did not return a valid JSON object. Please try again.', {
    code: 'planner_bad_output',
    status: 502,
  });
}

async function requestCompletion(config, payload) {
  const endpoint = `${config.baseUrl}/chat/completions`;
  let currentPayload = { ...payload };
  let lastError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

    let response;
    let rawText = '';
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(currentPayload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      rawText = await response.text();
    } catch (error) {
      const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
      if (timedOut) {
        throw new PlannerError('The AI planner took too long to respond. Please try again.', {
          code: 'planner_timeout',
          status: 504,
        });
      }
      throw new PlannerError(
        `Could not reach the AI planner at ${config.baseUrl}. Check the server connection and OPENAI_BASE_URL.`,
        { code: 'planner_unreachable', status: 502 },
      );
    }

    if (response.ok) {
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new PlannerError('The AI planner returned an unreadable response.', {
          code: 'planner_bad_output',
          status: 502,
        });
      }
      return data;
    }

    const providerText = redact(providerMessage(rawText), config.apiKey);
    const status = response.status;

    // Some OpenAI-compatible providers reject response_format. Retry once without it.
    if (
      attempt === 0 &&
      currentPayload.response_format &&
      (status === 400 || status === 422) &&
      /response_format|json_object|json mode|unsupported.*(?:param|format)/i.test(providerText)
    ) {
      currentPayload = { ...currentPayload };
      delete currentPayload.response_format;
      continue;
    }

    if (status === 401 || status === 403) {
      lastError = new PlannerError(
        `The AI provider rejected the API key or permissions (HTTP ${status}).${providerText ? ` ${providerText}` : ''}`,
        { code: 'planner_auth', status: 502 },
      );
    } else if (status === 429) {
      lastError = new PlannerError(
        `The AI provider is rate limiting requests (HTTP 429). Wait a moment and try again.${providerText ? ` ${providerText}` : ''}`,
        { code: 'planner_rate_limited', status: 429 },
      );
    } else if (status === 404) {
      lastError = new PlannerError(
        `The AI provider could not find the configured model or endpoint (HTTP 404). Check OPENAI_MODEL and OPENAI_BASE_URL.${providerText ? ` ${providerText}` : ''}`,
        { code: 'planner_not_found', status: 502 },
      );
    } else {
      lastError = new PlannerError(
        `AI planner request failed (HTTP ${status}).${providerText ? ` ${providerText}` : ''}`,
        { code: 'planner_error', status: 502 },
      );
    }
    throw lastError;
  }

  throw (
    lastError ||
    new PlannerError('AI planner request failed.', { code: 'planner_error', status: 502 })
  );
}

/**
 * Ask an OpenAI-compatible chat completions endpoint for the next plan.
 * Returns a normalized plan with source "openai".
 */
export async function callOpenAIPlanner(body, env = process.env) {
  const config = resolvePlannerConfig(env);
  if (!config.enabled) {
    throw new PlannerError(
      'No AI planner is configured. Set OPENAI_API_KEY or OPENAI_BASE_URL and restart the server.',
      { code: 'missing_api_key', status: 503 },
    );
  }

  const requestedModel = body?.settings?.modelSpeed === 'fastest' && config.fastModel
    ? config.fastModel
    : config.model;
  const payload = {
    model: requestedModel,
    messages: buildMessages(body),
    stream: false,
  };
  if (config.jsonMode) payload.response_format = { type: 'json_object' };

  const data = await requestCompletion(config, payload);
  const message = data?.choices?.[0]?.message;
  const { content, refusal } = extractMessageContent(message);

  if (!content.trim()) {
    if (refusal) {
      throw new PlannerError('The AI model declined this request. Try rephrasing it.', {
        code: 'planner_refused',
        status: 502,
      });
    }
    throw new PlannerError('The AI planner returned an empty response.', {
      code: 'planner_bad_output',
      status: 502,
    });
  }

  const rawPlan = parseModelJson(content);
  return normalizePlan(rawPlan, { source: 'openai' });
}

export const __test = { serializeScreen, compactElements, buildUserText, buildMessages, validImageUrl };
