// Shared validation and normalization for planner output and API requests.

export const MAX_ACTIONS = 8;
export const MAX_OVERLAYS = 12;
export const MAX_TYPE_LENGTH = 10000;

const ACTION_TYPES = new Set(['click', 'move', 'type', 'key', 'scroll', 'drag', 'wait']);
const OVERLAY_KINDS = new Set(['box', 'circle', 'arrow', 'text', 'freehand']);
const COLOR_RE = /^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/;
const TARGET_RE = /^[A-Za-z0-9_.:-]+$/;
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Return a finite number from a number or numeric string, otherwise null. */
function num(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Clamp a numeric value. Returns `fallback` when the value is not finite. */
export function clamp(value, min, max, fallback = min) {
  const n = num(value);
  if (n === null) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Clamp a normalized 0..1000 coordinate, rounded to two decimal places. */
function coord(value, fallback) {
  const n = num(value);
  if (n === null) return fallback;
  const clamped = Math.min(1000, Math.max(0, n));
  return Math.round(clamped * 100) / 100;
}

/** Remove control characters, trim and cap a string. Non-strings become "". */
export function cleanString(value, maxLength = 1000) {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(CONTROL_RE, '').trim();
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength) : cleaned;
}

function targetId(value) {
  if (typeof value !== 'string') return undefined;
  const id = value.trim();
  if (!id || id.length > 120 || !TARGET_RE.test(id)) return undefined;
  return id;
}

function reviewFields(action, raw) {
  if (raw.review === true) action.review = true;
  const description = cleanString(raw.description, 240);
  if (description) action.description = description;
  return action;
}

/** Validate and normalize one action. Invalid actions return null. */
export function normalizeAction(raw) {
  if (!isPlainObject(raw)) return null;
  const type = typeof raw.type === 'string' ? raw.type.trim().toLowerCase() : '';
  if (!ACTION_TYPES.has(type)) return null;

  if (type === 'click') {
    const target = targetId(raw.target);
    const x = num(raw.x);
    const y = num(raw.y);
    if ((x === null || y === null) && !target) return null;
    const action = {
      type: 'click',
      x: coord(raw.x, 500),
      y: coord(raw.y, 500),
      button: raw.button === 'right' ? 'right' : 'left',
      clicks: num(raw.clicks) === 2 ? 2 : 1,
    };
    if (target) action.target = target;
    return reviewFields(action, raw);
  }

  if (type === 'move') {
    const x = num(raw.x);
    const y = num(raw.y);
    if (x === null || y === null) return null;
    return { type: 'move', x: coord(x, 500), y: coord(y, 500) };
  }

  if (type === 'type') {
    if (typeof raw.text !== 'string') return null;
    const text = cleanString(raw.text, MAX_TYPE_LENGTH);
    if (!text) return null;
    const action = { type: 'type', text };
    return reviewFields(action, raw);
  }

  if (type === 'key') {
    const combo = cleanString(raw.combo, 40).replace(/\s+/g, ' ');
    if (!combo) return null;
    const action = { type: 'key', combo };
    return reviewFields(action, raw);
  }

  if (type === 'scroll') {
    const x = num(raw.x);
    const y = num(raw.y);
    if (x === null || y === null) return null;
    const deltaY = Math.round(clamp(raw.deltaY, -2400, 2400, 0));
    const deltaX = Math.round(clamp(raw.deltaX, -2400, 2400, 0));
    if (deltaY === 0 && deltaX === 0) return null;
    const action = { type: 'scroll', x: coord(x, 500), y: coord(y, 500), deltaY };
    if (deltaX !== 0) action.deltaX = deltaX;
    return action;
  }

  if (type === 'drag') {
    const fromX = num(raw.fromX);
    const fromY = num(raw.fromY);
    const toX = num(raw.toX);
    const toY = num(raw.toY);
    if (fromX === null || fromY === null || toX === null || toY === null) return null;
    return {
      type: 'drag',
      fromX: coord(fromX, 500),
      fromY: coord(fromY, 500),
      toX: coord(toX, 500),
      toY: coord(toY, 500),
    };
  }

  // wait
  const ms = num(raw.ms);
  if (ms === null) return null;
  const waitMs = Math.round(clamp(ms, 0, 5000, 0));
  if (waitMs <= 0) return null;
  return { type: 'wait', ms: waitMs };
}

/** Validate and normalize one screen overlay. Invalid overlays return null. */
export function normalizeOverlay(raw) {
  if (!isPlainObject(raw)) return null;
  const kind = typeof raw.kind === 'string' ? raw.kind.trim().toLowerCase() : '';
  if (!OVERLAY_KINDS.has(kind)) return null;
  const x = num(raw.x);
  const y = num(raw.y);
  if (x === null || y === null) return null;

  const overlay = { kind, x: coord(x, 500), y: coord(y, 500) };
  const color = typeof raw.color === 'string' ? raw.color.trim() : '';
  if (color && COLOR_RE.test(color)) overlay.color = color;

  if (kind === 'box' || kind === 'circle') {
    const defaultSize = kind === 'circle' ? 90 : 120;
    const w = num(raw.w);
    const h = num(raw.h);
    overlay.w = coord(w === null ? defaultSize : w, defaultSize);
    overlay.h = coord(h === null ? defaultSize : h, defaultSize);
    overlay.w = Math.max(2, overlay.w);
    overlay.h = Math.max(2, overlay.h);
    return overlay;
  }

  if (kind === 'arrow') {
    const toX = num(raw.toX);
    const toY = num(raw.toY);
    if (toX === null || toY === null) return null;
    overlay.toX = coord(toX, 500);
    overlay.toY = coord(toY, 500);
    return overlay;
  }

  if (kind === 'text') {
    const text = cleanString(raw.text, 240);
    if (!text) return null;
    overlay.text = text;
    const w = num(raw.w);
    if (w !== null) overlay.w = clamp(w, 10, 1000, 240);
    return overlay;
  }

  // freehand
  if (!Array.isArray(raw.points)) return null;
  const points = [];
  for (const point of raw.points.slice(0, 500)) {
    if (!isPlainObject(point)) continue;
    const px = num(point.x);
    const py = num(point.y);
    if (px === null || py === null) continue;
    points.push({ x: coord(px, 500), y: coord(py, 500) });
    if (points.length >= 120) break;
  }
  if (points.length < 2) return null;
  overlay.points = points;
  return overlay;
}

/** Normalize a complete planner response into the public contract. */
export function normalizePlan(raw, { source } = {}) {
  const obj = isPlainObject(raw) ? raw : {};
  const actions = Array.isArray(obj.actions)
    ? obj.actions.map(normalizeAction).filter(Boolean).slice(0, MAX_ACTIONS)
    : [];
  const overlays = Array.isArray(obj.overlays)
    ? obj.overlays.map(normalizeOverlay).filter(Boolean).slice(0, MAX_OVERLAYS)
    : [];

  const plan = {
    say: cleanString(obj.say, 1200),
    actions,
    overlays,
    clearOverlays: obj.clearOverlays === true,
    done: obj.done === true,
  };
  if (source === 'openai' || source === 'local-demo') plan.source = source;
  return plan;
}

function normalizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isPlainObject)
    .slice(-60)
    .map((entry) => {
      const role = entry.role === 'assistant' || entry.role === 'note' ? entry.role : 'user';
      return { role, text: cleanString(entry.text, 4000) };
    })
    .filter((entry) => entry.text);
}

/**
 * Validate and normalize a POST /api/plan request body.
 * Returns { ok: true, body } or { ok: false, message }.
 */
export function validatePlanRequest(raw) {
  if (!isPlainObject(raw)) return { ok: false, message: 'Request body must be a JSON object.' };

  const goal = typeof raw.goal === 'string' ? cleanString(raw.goal, 8000) : '';
  const instructions = Array.isArray(raw.instructions)
    ? raw.instructions
        .filter((item) => typeof item === 'string')
        .map((item) => cleanString(item, 2000))
        .filter(Boolean)
        .slice(0, 10)
    : [];
  if (!goal && instructions.length === 0) {
    return { ok: false, message: 'A non-empty "goal" (or a new instruction) is required.' };
  }

  if (!isPlainObject(raw.screen)) {
    return { ok: false, message: 'The "screen" object is required.' };
  }
  const mode = raw.screen.mode;
  if (mode !== 'demo' && mode !== 'desktop') {
    return { ok: false, message: 'screen.mode must be "demo" or "desktop".' };
  }

  const screen = { mode };
  if (typeof raw.screen.focusedApp === 'string') {
    screen.focusedApp = cleanString(raw.screen.focusedApp, 80);
  }
  if (raw.screen.summary !== undefined) screen.summary = raw.screen.summary;
  if (Array.isArray(raw.screen.elements)) screen.elements = raw.screen.elements.filter(isPlainObject).slice(0, 400);
  if (typeof raw.screen.image === 'string') screen.image = raw.screen.image;
  const width = num(raw.screen.width);
  const height = num(raw.screen.height);
  if (width !== null && width > 0) screen.width = Math.round(width);
  if (height !== null && height > 0) screen.height = Math.round(height);

  const rawSettings = isPlainObject(raw.settings) ? raw.settings : {};
  const settings = {
    actionSpeed: ['deliberate', 'balanced', 'fast'].includes(rawSettings.actionSpeed)
      ? rawSettings.actionSpeed
      : 'balanced',
    modelSpeed: rawSettings.modelSpeed === 'fastest' ? 'fastest' : 'default',
    customInstructions: cleanString(rawSettings.customInstructions, 4000),
  };

  return { ok: true, body: { goal, instructions, history: normalizeHistory(raw.history), screen, settings } };
}

export { isPlainObject };
