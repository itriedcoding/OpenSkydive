// Built-in, no-key planner for the demo workspace.
// It recognizes a set of common demo tasks and returns the same plan shape as the AI planner.

import { cleanString } from './validators.js';

const DEMO_TODAY = '2026-12-20';
const DEFAULT_MODEL_NOTE = 'Captured with OpenSkydive on December 20, 2026.';

const MONTH_PATTERN =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const TIME_TAIL = String.raw`(?:\s*(?:(?:at|from|by)\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?(?:\s*(?:to|until|till|-|–|—)\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)?)?)?`;
const MONTHS = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const OPEN_APP_AND_RE =
  /^open\s+(?:the\s+|your\s+)?(?:notes?|files?|calendar|mail|e-?mail|sheets?|spreadsheet|browser|chrome|safari)(?:\s+app)?(?:\s*,\s*(?:then\s+)?|\s+(?:and\s+)?then\s+|\s+and\s+)/i;

const KNOWN_CONTACTS = {
  maya: 'maya@example.com',
  alex: 'alex@example.com',
  jordan: 'jordan@example.com',
  sam: 'sam@example.com',
};

function capFirst(text) {
  const value = String(text || '').trim();
  if (!value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function collapse(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

/** Strip greetings and polite prefixes while keeping the real request. */
function stripPolite(raw) {
  let text = String(raw ?? '')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .trim();

  for (let i = 0; i < 6; i += 1) {
    const before = text;
    text = text.replace(/^(?:(?:hey|hi|hello|ok(?:ay)?|please|now|so)\b[\s,:-]*)/i, '');
    text = text.replace(
      /^(?:(?:can|could|would|will)\s+you(?:\s+please)?|i\s+want\s+you\s+to|i'd\s+like\s+you\s+to|help\s+me)\b[\s,:-]*/i,
      '',
    );
    if (text === before) break;
  }
  return text.trim();
}

function historyEntries(history) {
  if (!Array.isArray(history)) return [];
  return history.filter((entry) => entry && typeof entry.text === 'string' && entry.text.trim());
}

/** Was a review declined after the most recent user message? */
function wasDeclined(history) {
  const recent = historyEntries(history).slice(-12);
  let lastUser = -1;
  let lastDecline = -1;
  recent.forEach((entry, index) => {
    const text = entry.text.toLowerCase();
    if (
      /\b(?:declined|did not approve|didn't approve|did not accept|rejected|denied|user skipped|not approved|skipped the action)\b/.test(
        text,
      )
    ) {
      lastDecline = index;
    } else if (entry.role === 'user') {
      lastUser = index;
    }
  });
  return lastDecline > lastUser;
}

function historyMentions(history, pattern) {
  return historyEntries(history).some((entry) => pattern.test(entry.text));
}

/** Entries after the most recent user message (the current turn's observations). */
function entriesSinceLastUser(history) {
  const entries = historyEntries(history);
  let lastUser = -1;
  entries.forEach((entry, index) => {
    if (entry.role === 'user') lastUser = index;
  });
  return lastUser === -1 ? entries : entries.slice(lastUser + 1);
}

function makePlan(overrides = {}) {
  return {
    say: '',
    actions: [],
    overlays: [],
    clearOverlays: true,
    done: true,
    source: 'local-demo',
    ...overrides,
  };
}

/* ------------------------------------------------------------------ */
/* Element and action helpers                                          */
/* ------------------------------------------------------------------ */

function makeElementTools(elements) {
  const list = elements.filter(
    (el) => el && typeof el.id === 'string' && el.id.trim() && !el.hidden && el.visible !== false,
  );
  const byId = new Map();
  for (const el of list) {
    if (!byId.has(el.id)) byId.set(el.id, el);
  }

  const has = (id) => byId.has(id);
  const get = (id) => byId.get(id) || null;

  const click = (id, extra = {}) => {
    const el = byId.get(id);
    const EX = Number(el?.x);
    const EY = Number(el?.y);
    const action = {
      type: 'click',
      target: id,
      x: Number.isFinite(EX) ? Math.max(0, Math.min(1000, Math.round(EX * 100) / 100)) : 500,
      y: Number.isFinite(EY) ? Math.max(0, Math.min(1000, Math.round(EY * 100) / 100)) : 500,
    };
    if (extra.clicks === 2) action.clicks = 2;
    if (extra.review === true) action.review = true;
    if (extra.description) action.description = extra.description;
    return action;
  };

  return { list, byId, has, get, click };
}

function typeAction(text) {
  return { type: 'type', text };
}

/* ------------------------------------------------------------------ */
/* Guidance ("where is...", "show me...")                              */
/* ------------------------------------------------------------------ */

const GUIDANCE_START_RE =
  /^(?:where\b|how\s+(?:do|can|would|should|to)\b|how\s+to\b|(?:can\s+you\s+|could\s+you\s+)?(?:show\s+me|show|point(?:\s+me)?(?:\s+to)?|guide\s+me(?:\s+to)?|teach\s+me)\b|find\b|locate\b|which\s+(?:button|control|menu|option|icon|app|tool|setting|field)\b)/i;

function guidanceSubject(raw) {
  let text = stripPolite(raw).replace(/[?!.]+$/g, '').trim();
  if (!GUIDANCE_START_RE.test(text)) return null;

  if (/^where\b/i.test(text)) {
    text = text.replace(
      /^where(?:\s+(?:is|are|do\s+i|can\s+i|would\s+i|should\s+i|to|does))?\s*/i,
      '',
    );
    text = text.replace(
      /^(?:find|see|get|click|go\s+to|add|create|write|change|set|turn\s+on|use|open|make|edit|type|put|enter)\b\s*/i,
      '',
    );
  } else if (/^how\b/i.test(text)) {
    text = text.replace(/^how\s+(?:(?:do|can|would|should)\s+(?:i|you|we|one)\s+)?/i, '');
    text = text.replace(
      /^(?:to\s+)?(?:add|create|write|change|set|turn\s+on|use|open|make|edit|find|get\s+to|do|go\s+to)\b\s*/i,
      '',
    );
  } else if (
    /^(?:can\s+you\s+|could\s+you\s+)?(?:show\s+me|show|point(?:\s+me)?(?:\s+to)?|guide\s+me(?:\s+to)?|teach\s+me)\b/i.test(
      text,
    )
  ) {
    text = text.replace(
      /^(?:can\s+you\s+|could\s+you\s+)?(?:show\s+me|show|point(?:\s+me)?(?:\s+to)?|guide\s+me(?:\s+to)?|teach\s+me)\b\s*/i,
      '',
    );
    text = text.replace(/^(?:where|how)(?:\s+(?:do\s+i|can\s+i|to|is|are))?\s*/i, '');
    text = text.replace(
      /^(?:to\s+)?(?:add|create|write|change|set|turn\s+on|use|open|make|edit|click|find|type|get\s+to)\b\s*/i,
      '',
    );
  } else if (/^(?:find|locate)\b/i.test(text)) {
    text = text.replace(/^(?:find|locate)\b\s*/i, '');
  } else if (/^which\b/i.test(text)) {
    text = text.replace(/^which\s+(?:button|control|menu|option|icon|app|tool|setting|field)\b\s*/i, '');
  }

  for (let i = 0; i < 3; i += 1) {
    text = text.replace(/^(?:the|a|an|my)\s+/i, '');
  }
  text = text.replace(/\s+(?:button|icon|control|please|for me|on my screen|in my app|in the app)\s*$/i, '');
  return collapse(text);
}

const GUIDANCE_STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'to',
  'for',
  'of',
  'in',
  'on',
  'at',
  'my',
  'me',
  'i',
  'you',
  'it',
  'is',
  'are',
  'do',
  'does',
  'can',
  'how',
  'where',
  'button',
  'icon',
  'control',
  'please',
  'click',
  'open',
  'use',
  'find',
  'this',
  'that',
  'app',
]);

function stemWord(token) {
  return token.length > 3 && token.endsWith('s') ? token.slice(0, -1) : token;
}

function prettyId(id) {
  const last = id.split('.').pop() || id;
  return capFirst(last.replace(/[_-]+/g, ' '));
}

function showGuidance(raw, elements, tools) {
  const subject = guidanceSubject(raw);
  if (subject === null) return null;
  const lower = subject.toLowerCase();
  let target = null;

  // A few high-value synonyms before the general token scorer.
  const special = [
    [/\b(?:new|add|create|write|make)\s+(?:a\s+)?note\b|\bnew note\b/, ['notes.new', 'notes.add', 'dock.notes']],
    [/\b(?:new|add|create|write|make)\s+(?:an?\s+)?(?:event|meeting|appointment)\b|\bnew event\b/, ['calendar.add', 'dock.calendar']],
    [/\b(?:new|write|compose|create|send)\s+(?:an?\s+)?(?:email|mail|message)\b|\bcompose\b/, ['mail.compose', 'dock.mail']],
    [/\binbox\b/, ['mail.folder.inbox']],
    [/\bsent\b/, ['mail.folder.sent']],
    [/\btrash\b|\bdeleted\b/, ['mail.folder.trash']],
    [/\b(?:search|address|url|website|link)\s*(?:bar|box|field)?\b|\baddress\b/, ['browser.address', 'dock.browser']],
    [/\b(?:new|create)\s+file\b/, ['files.newFile']],
    [/\b(?:new|create)\s+folder\b/, ['files.newFolder']],
    [/\bsave\b/, ['files.save']],
    [/\b(?:gear|settings?|preferences?|speed|appearance|background|overlay color)\b/, ['settings.open', 'dock.settings']],
  ];

  for (const [pattern, ids] of special) {
    if (pattern.test(lower)) {
      // "Where is the new note?" should point at notes.new even if its text wasn't captured.
      target = ids.find((id) => tools.has(id)) || null;
      if (target) break;
    }
  }

  if (!target) {
    const rawTokens = lower
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= 2 && !GUIDANCE_STOP_WORDS.has(token));
    const tokens = [...new Set(rawTokens.flatMap((token) => [token, stemWord(token)]))];
    if (tokens.length) {
      let bestScore = 0;
      let bestEl = null;
      const roleBonus = { button: 1.5, textbox: 1, input: 1, textarea: 1, select: 1, combobox: 1, link: 0.5, tab: 0.5 };
      for (const el of tools.list) {
        const id = String(el.id || '').toLowerCase();
        const name = String(el.name || '').toLowerCase();
        const app = String(el.app || '').toLowerCase();
        const text = `${el.text || ''} ${el.value || ''}`.toLowerCase();
        let score = 0;
        for (const token of tokens) {
          if (id === token) score += 9;
          else if (id.endsWith(`.${token}`)) score += 7;
          else if (id.includes(token)) score += 4;
          if (name.includes(token)) score += 3;
          if (app && app === token) score += 1;
          if (text.includes(token)) score += 1;
        }
        if (score <= 0) continue;
        score += roleBonus[String(el.role || '').toLowerCase()] || 0;
        // Slightly prefer controls over dock icons and non-editable labels when tied.
        if (id.startsWith('dock.')) score -= 0.25;
        if (score > bestScore) {
          bestScore = score;
          bestEl = el;
        }
      }
      if (bestEl) target = bestEl.id;
    }
  }

  if (!target) {
    return makePlan({
      say: subject
        ? `I couldn't find “${subject}” in the open demo apps. Open the app you want to learn about, or ask me to add a note, plan an event, search the browser, edit a cell, send an email, or manage a file.`
        : 'Ask me to point to a control, or tell me what you want to do in the demo workspace.',
      done: true,
      clearOverlays: true,
    });
  }

  const el = tools.get(target);
  const cx = Number.isFinite(Number(el?.x)) ? Number(el.x) : 500;
  const cy = Number.isFinite(Number(el?.y)) ? Number(el.y) : 500;
  const ew = Number.isFinite(Number(el?.w)) && Number(el.w) > 0 ? Number(el.w) : 50;
  const eh = Number.isFinite(Number(el?.h)) && Number(el.h) > 0 ? Number(el.h) : 22;
  const w = Math.min(1000, Math.max(70, ew + 44));
  const h = Math.min(1000, Math.max(50, eh + 40));
  const label = cleanString(el?.name || prettyId(target), 42).replace(/\s+/g, ' ') || prettyId(target);
  const belowY = cy + h / 2 + 18;
  const textY = belowY > 950 ? Math.max(10, cy - h / 2 - 44) : belowY;
  const textX = Math.max(10, Math.min(850, cx - Math.max(45, label.length * 3.1)));

  return makePlan({
    say: `I've circled “${label}” for you.`,
    actions: [],
    overlays: [
      { kind: 'circle', x: cx, y: cy, w, h },
      { kind: 'text', x: textX, y: textY, w: Math.min(300, Math.max(90, label.length * 7 + 24)), text: label },
    ],
    clearOverlays: true,
    done: true,
  });
}

/* ------------------------------------------------------------------ */
/* Notes                                                               */
/* ------------------------------------------------------------------ */

function deriveNoteTitle(body) {
  const words = collapse(body).replace(/^["']|["']$/g, '').split(' ').filter(Boolean);
  const clipped = words.slice(0, 7).join(' ').replace(/[,:;.\-–—]+$/g, '');
  return words.length > 7 ? `${clipped}…` : clipped;
}

function isNoteIntent(low) {
  if (/^notes?\s*[:\-–]/i.test(low)) return true;
  return /^(?:take|add|create|write|make|save|jot(?:\s+down)?|note(?:\s+down)?|new)\b[^.!?]*\bnotes?\b/i.test(low);
}

function parseNote(raw) {
  const text = stripPolite(raw).replace(/[.!?]+$/g, '').trim();
  let title = '';
  let body = '';

  const titled = text.match(
    /\b(?:called|titled|named)\s+["']?([^"':;]+?)["']?(?=\s+(?:with|saying|containing)\b|[:;]|$)/i,
  );
  const titledColon = text.match(/\b(?:called|titled|named)\s+["']?([^"':;]+?)["']?\s*:\s*(.+)$/i);
  if (titledColon) {
    title = titledColon[1].trim();
    body = titledColon[2].trim();
  } else if (titled) {
    title = titled[1].trim();
  }

  const withBody = text.match(/\b(?:with|saying|containing)\s+(?:the\s+)?(.+)$/i);
  if (withBody) body = withBody[1].trim();

  if (!title) {
    const about = text.match(/\bnotes?\s+(?:about|on|regarding|of)\s+(.+?)(?=\s+(?:with|saying|containing)\b|$)/i);
    if (about) title = about[1].trim();
  }

  if (!body) {
    const colon = text.match(/\bnotes?\s*[:\-–]\s*(.+)$/i);
    if (colon) body = colon[1].trim();
  }

  if (!title && !body) {
    const tail = text.match(
      /^(?:take|add|create|write|make|save|jot(?:\s+down)?|note(?:\s+down)?|new)\b(?:\s+(?:me|us|down|a|an|the|quick|new|short))+\s+(?:notes?)\b\s*(.*)$/i,
    );
    if (tail && tail[1].trim()) {
      body = tail[1].replace(/^(?:about|on|regarding|of)\s+/i, '').trim();
    }
  }

  if (!title && body) title = deriveNoteTitle(body);
  if (!title) title = 'Quick note';
  title = title.replace(/^["']|["']$/g, '').replace(/[,;.]+$/g, '').trim().slice(0, 80);
  title = capFirst(title);

  if (!body) body = DEFAULT_MODEL_NOTE;
  body = body.replace(/^["']|["']$/g, '').trim();

  return { title, body };
}

function handleNote(work, tools) {
  const { title, body } = parseNote(work);
  const actions = [tools.click('dock.notes')];
  actions.push(tools.click('notes.new'));
  actions.push(tools.click('notes.title'));
  actions.push(typeAction(title));
  actions.push(tools.click('notes.body'));
  actions.push(typeAction(body));
  return makePlan({
    say: `Added “${title}” to Notes.`,
    actions,
    done: true,
  });
}

/* ------------------------------------------------------------------ */
/* Calendar                                                            */
/* ------------------------------------------------------------------ */

function validYmd(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function formatYmd(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function addDaysYmd(ymd, days) {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return formatYmd(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

function parseCalendarDate(text) {
  if (/\bday\s+after\s+tomorrow\b/i.test(text)) return addDaysYmd(DEMO_TODAY, 2);
  if (/\btomorrow\b/i.test(text)) return addDaysYmd(DEMO_TODAY, 1);
  if (/\btoday\b|\btonight\b/i.test(text)) return DEMO_TODAY;

  let m = text.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (validYmd(year, month, day)) return formatYmd(year, month, day);
  }

  m = text.match(
    new RegExp(`\\b(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?\\b`, 'i'),
  );
  if (m) {
    const month = MONTHS[m[1].slice(0, 3).toLowerCase()];
    const day = Number(m[2]);
    const year = m[3] ? Number(m[3]) : 2026;
    if (month && validYmd(year, month, day)) return formatYmd(year, month, day);
  }

  m = text.match(
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_PATTERN})\\.?(?:,?\\s*(\\d{4}))?\\b`, 'i'),
  );
  if (m) {
    const day = Number(m[1]);
    const month = MONTHS[m[2].slice(0, 3).toLowerCase()];
    const year = m[3] ? Number(m[3]) : 2026;
    if (month && validYmd(year, month, day)) return formatYmd(year, month, day);
  }

  return null;
}

function parseTimeParts(hourStr, minuteStr, meridiem) {
  let hour = Number(hourStr);
  const minute = minuteStr === undefined || minuteStr === null || minuteStr === '' ? 0 : Number(minuteStr);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || minute < 0 || minute > 59) return null;
  if (meridiem) {
    const suffix = meridiem.toLowerCase();
    if (hour < 1 || hour > 12) return null;
    if (suffix === 'am') {
      if (hour === 12) hour = 0;
    } else if (hour !== 12) {
      hour += 12;
    }
  } else if (hour < 0 || hour > 23) {
    return null;
  }
  return hour * 60 + minute;
}

function formatTime(totalMinutes) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function parseTimeRange(text) {
  // "from 2 to 3pm", "10am to 11:30am", "12:30-1:30pm": second time carries am/pm.
  let m = text.match(
    /\b(?:from\s+|at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:to|until|till|-|–|—)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i,
  );
  if (m) {
    const firstMeridiem = m[3] || m[6];
    const start = parseTimeParts(m[1], m[2], firstMeridiem);
    const end = parseTimeParts(m[4], m[5], m[6]);
    if (start !== null && end !== null && end > start) return { start, end };
  }

  // "10:00 to 11:00" with no am/pm.
  m = text.match(
    /\b(?:from\s+|at\s+)?(\d{1,2}):(\d{2})\s*(?:to|until|till|-|–|—)\s*(\d{1,2}):(\d{2})\b/,
  );
  if (m) {
    const start = parseTimeParts(m[1], m[2], null);
    const end = parseTimeParts(m[3], m[4], null);
    if (start !== null && end !== null && end > start) return { start, end };
  }

  // Single time with am/pm (with or without a colon).
  m = text.match(/\b(?:at|from|by|@)?\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (m) {
    const start = parseTimeParts(m[1], m[2], m[3]);
    if (start !== null) return { start, end: Math.min(23 * 60 + 59, start + 60) };
  }

  // Single 24-hour time with a colon.
  m = text.match(/\b(?:at|from|by|@)?\s*(\d{1,2}):(\d{2})\b/);
  if (m) {
    const start = parseTimeParts(m[1], m[2], null);
    if (start !== null) return { start, end: Math.min(23 * 60 + 59, start + 60) };
  }

  // "at 10" / "from 10" with no minutes and no suffix.
  m = text.match(/\b(?:at|from|by|@)\s*(\d{1,2})\b(?!\s*:)/i);
  if (m) {
    const start = parseTimeParts(m[1], null, null);
    if (start !== null) return { start, end: Math.min(23 * 60 + 59, start + 60) };
  }

  if (/\bnoon\b/i.test(text)) return { start: 12 * 60, end: 13 * 60 };
  if (/\bmidnight\b/i.test(text)) return { start: 0, end: 60 };

  return { start: 10 * 60, end: 11 * 60 };
}

function cleanEventTitle(raw) {
  let text = collapse(raw);
  text = text
    .replace(/\s+(?:and\s+)?(?:add|put|save|place|sync)\s+(?:it\s+)?(?:to|in|on)\s+(?:my\s+|the\s+)?calendar.*$/i, '')
    .replace(/\s+(?:to|in|on)\s+(?:my\s+|the\s+)?calendar.*$/i, '');

  for (let i = 0; i < 2; i += 1) {
    text = text.replace(/^(?:a|an|the|new|my|another)\s+/i, '');
  }
  text = text.replace(/[,;:.!?]+$/g, '').trim();

  const datePatterns = [
    new RegExp(`\\s+(?:on\\s+)?(?:today|tomorrow|tonight|the\\s+day\\s+after\\s+tomorrow)\\b${TIME_TAIL}`, 'i'),
    new RegExp(`\\s+(?:on\\s+)?${MONTH_PATTERN}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s*\\d{4})?${TIME_TAIL}`, 'i'),
    new RegExp(`\\s+(?:on\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_PATTERN}\\.?(?:,?\\s*\\d{4})?${TIME_TAIL}`, 'i'),
    new RegExp(`\\s+(?:on\\s+)?20\\d{2}-\\d{1,2}-\\d{1,2}${TIME_TAIL}`, 'i'),
  ];
  const timePatterns = [
    /\s+(?:(?:at|from|by)\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)\b(?:\s*(?:to|until|till|-|–|—)\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b)?/i,
    /\s+(?:at|from|by)\s+\d{1,2}:\d{2}(?:\s*(?:to|until|till|-|–|—)\s*\d{1,2}:\d{2})?/i,
    /\s+(?:at|from)\s+\d{1,2}(?:\s*(?:to|until|till|-|–|—)\s*\d{1,2})?\b/i,
    /\s+(?:at\s+)?(?:noon|midnight)\b/i,
  ];

  for (let pass = 0; pass < 3; pass += 1) {
    const before = text;
    for (const pattern of datePatterns) text = text.replace(pattern, '');
    for (const pattern of timePatterns) text = text.replace(pattern, '');
    text = text.replace(/\s+(?:on|at|for|by|from|in|to|of)\s*$/i, '');
    text = text.replace(/[,;:.!?–—-]+$/g, '').trim();
    if (text === before) break;
  }

  text = collapse(text)
    .replace(/^(?:on|at|for|by|from|in|to|of)\s+/i, '')
    .replace(/[,;:.!?–—-]+$/g, '')
    .trim();
  return text;
}

function parseEventTitle(raw) {
  const text = collapse(stripPolite(raw)).replace(/[.!?]+$/g, '');
  const explicit = text.match(
    new RegExp(
      `\\b(?:called|titled|named)\\s+["']?([^"']+?)["']?(?=\\s+(?:on|at|for|from|tomorrow|today|next)\\b|[,;.]|$)`,
      'i',
    ),
  );
  if (explicit && explicit[1].trim()) {
    const title = cleanEventTitle(explicit[1]);
    if (title) return title;
  }

  let rest = text
    .replace(/\s+(?:and\s+)?(?:add|put|save|place|sync)\s+(?:it\s+)?(?:to|in|on)\s+(?:my\s+|the\s+)?calendar.*$/i, '')
    .replace(/\s+(?:to|in|on)\s+(?:my\s+|the\s+)?calendar.*$/i, '');
  rest = rest.replace(
    /^(?:add|schedule|create|plan|book|set\s+up|set|organize|organise|put|remind\s+me(?:\s+to)?|new)\b\s*/i,
    '',
  );
  const cleaned = cleanEventTitle(rest);
  return cleaned ? capFirst(cleaned) : 'New event';
}

function isCalendarIntent(low) {
  const hasVerb = /^(?:add|schedule|create|plan|book|set(?:\s+up)?|organize|organise|put|remind\s+me(?:\s+to)?|new)\b/i.test(
    low,
  );
  const hasEventWord = /\b(?:calendar|event|meeting|appointment|reminder|review|call|lunch|dinner|sync|standup|birthday|deadline|interview|workshop)\b/i.test(
    low,
  );
  return hasVerb && hasEventWord;
}

function handleCalendar(work, tools) {
  const task = stripPolite(work).replace(/[.!?]+$/g, '').trim();
  const date = parseCalendarDate(task) || DEMO_TODAY;
  const { start, end } = parseTimeRange(task);
  const title = parseEventTitle(task);
  const startText = formatTime(start);
  const endText = formatTime(end);
  const actions = [tools.click('dock.calendar')];
  actions.push(tools.click('calendar.add'));
  actions.push(tools.click('calendar.event.title'));
  actions.push(typeAction(title));
  actions.push(tools.click('calendar.event.date'));
  actions.push(typeAction(date));
  actions.push(tools.click('calendar.event.time'));
  actions.push(typeAction(startText));
  actions.push(tools.click('calendar.event.end'));
  actions.push(typeAction(endText));
  actions.push(tools.click('calendar.event.save'));
  return makePlan({
    say: `Added “${title}” to your calendar for ${date} at ${startText}.`,
    actions,
    done: true,
  });
}

/* ------------------------------------------------------------------ */
/* Browser                                                             */
/* ------------------------------------------------------------------ */

function cleanBrowserQuery(value) {
  let query = collapse(value)
    .replace(/^["']|["']$/g, '')
    .replace(/\b(?:in|on|using)\s+(?:the\s+)?(?:browser|chrome|safari|web|internet)\s*$/i, '')
    .replace(/\s+(?:for me|please)\s*$/i, '')
    .replace(/[.!?,;:]+$/g, '')
    .trim();
  if (/^the\s+/i.test(query)) query = query.replace(/^the\s+/i, '');
  return query.slice(0, 300);
}

function parseBrowserQuery(raw) {
  const text = collapse(stripPolite(raw)).replace(/[.!?]+$/g, '');
  let m = text.match(/\b(?:search(?:\s+the\s+web)?|look\s+up|google|browse)\b(?:\s+(?:for|about|to))?\s+(.+)$/i);
  if (m) return cleanBrowserQuery(m[1]);
  m = text.match(/\b(?:go\s+to|navigate\s+to|visit)\s+(.+)$/i);
  if (m) return cleanBrowserQuery(m[1]);
  m = text.match(/\bopen\s+(?:the\s+)?(?:website|site|page|url)\s+(.+)$/i);
  if (m) return cleanBrowserQuery(m[1]);
  m = text.match(/\bopen\s+(?:the\s+)?(?:browser|chrome|safari)\b(?:\s+(?:and|to|at|on|with))?\s*(.*)$/i);
  if (m) return cleanBrowserQuery(m[1]);
  return '';
}

function isBrowserIntent(low) {
  return (
    /(?:^|\b)(?:open|launch)\b[^.!?]*\b(?:browser|chrome|safari)\b/i.test(low) ||
    /^(?:search|look\s+up|google|browse|go\s+to|visit|navigate\s+to)\b/i.test(low) ||
    /^open\s+(?:the\s+)?(?:website|site|page|url)\b/i.test(low)
  );
}

function handleBrowser(work, tools) {
  const query = parseBrowserQuery(work);
  const actions = [tools.click('dock.browser')];
  if (!query) {
    return makePlan({ say: 'Opened the browser.', actions, done: true });
  }
  actions.push(tools.click('browser.address'));
  actions.push(typeAction(query));
  actions.push({ type: 'key', combo: 'ENTER' });
  return makePlan({
    say: `Searching the browser for “${query}”.`,
    actions,
    done: true,
  });
}

/* ------------------------------------------------------------------ */
/* Spreadsheet                                                         */
/* ------------------------------------------------------------------ */

function parseCellIntent(raw) {
  const text = collapse(stripPolite(raw)).replace(/[.!?]+$/g, '');
  let m = text.match(
    /\b(?:set|put|change|enter|type|fill|write|update)\s+(?:the\s+)?(?:cell\s+)?([A-Za-z]{1,2}[0-9]{1,2})\s+(?:to|with|as|equal(?:\s+to)?|=)\s+(.+)$/i,
  );
  if (m) return { cell: m[1].toUpperCase(), value: m[2].replace(/^["']|["']$/g, '').trim() };
  m = text.match(
    /\b(?:put|enter|type|write|add)\s+(.+?)\s+(?:in|into|to)\s+(?:the\s+)?(?:cell\s+)?([A-Za-z]{1,2}[0-9]{1,2})\b/i,
  );
  if (m) return { cell: m[2].toUpperCase(), value: m[1].replace(/^["']|["']$/g, '').trim() };
  m = text.match(/\b(?:set|change|update|edit)\s+(?:the\s+)?(?:cell\s+)?([A-Za-z]{1,2}[0-9]{1,2})\s*[:=]\s*(.+)$/i);
  if (m) return { cell: m[1].toUpperCase(), value: m[2].replace(/^["']|["']$/g, '').trim() };
  return null;
}

function isCellIntent(low) {
  if (!/\bcell\b/i.test(low) && !/\b[A-Za-z]{1,2}[0-9]{1,2}\b/.test(low)) return false;
  if (!/\b(?:set|put|change|enter|type|fill|write|update|edit)\b/i.test(low)) return false;
  if (isBrowserIntent(low) || isNoteIntent(low) || isCalendarIntent(low)) return false;
  return true;
}

function handleSheets(work, tools) {
  const parsed = parseCellIntent(work);
  if (!parsed || !parsed.value) {
    return makePlan({
      say: 'Tell me which cell to edit and what to put there, for example: “Set cell A1 to Launch budget”.',
      done: true,
    });
  }
  const { cell, value } = parsed;
  if (!/^[A-D](?:[1-8])$/.test(cell)) {
    return makePlan({
      say: `The built-in demo planner can edit cells A1 through D8. I couldn't set “${cell}”.`,
      done: true,
    });
  }
  const actions = [tools.click('dock.sheets')];
  actions.push(tools.click(`sheets.cell.${cell}`));
  actions.push(typeAction(value));
  return makePlan({
    say: `Set cell ${cell} to “${value}”.`,
    actions,
    done: true,
  });
}

/* ------------------------------------------------------------------ */
/* Mail                                                                */
/* ------------------------------------------------------------------ */

const EMAIL_GENERIC_NAMES = new Set([
  'the',
  'a',
  'an',
  'about',
  'saying',
  'that',
  'with',
  'to',
  'my',
  'me',
  'him',
  'her',
  'them',
  'please',
  'quick',
  'short',
]);

function isEmailIntent(low) {
  if (/^(?:e-?mail|mail)\s+[^\s]+/i.test(low)) return true;
  return /^(?:send|write|draft|compose)\b[^.!?]{0,40}\b(?:e-?mail|mail)\b/i.test(low);
}

function completedSend(history) {
  // Only look at observations from the current turn. A send that was declined
  // or that belongs to an earlier request must not count as completed.
  return entriesSinceLastUser(history).some((entry) => {
    const text = entry.text;
    if (/declin|did not approve|didn't approve|not approved|rejected|denied|skipp/i.test(text)) return false;
    return /mail\.compose\.send|sent (?:the )?(?:e-?mail|message)|(?:e-?mail|message) (?:was )?sent|sent successfully|finished sending|(?:completed|executed|clicked|pressed)[^.\n]{0,80}\bsend\b|\b(?:send|e-?mail)\b[^.\n]{0,40}\b(?:completed|succeeded|done)\b/i.test(
      text,
    );
  });
}

function parseEmail(raw) {
  const text = collapse(stripPolite(raw)).replace(/[.!?]+$/g, '').trim();
  let recipient = '';
  let name = '';

  const address = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (address) {
    recipient = address[0].toLowerCase();
    name = recipient.split('@')[0];
  }

  if (!recipient) {
    const patterns = [
      /\bsend\s+([A-Za-z][A-Za-z'-]*)\s+(?:an?\s+)?(?:quick\s+)?(?:e-?mail|mail|message)\b/i,
      /\b(?:e-?mail|mail|message)\s+to\s+([A-Za-z][A-Za-z'-]*)\b/i,
      /\b(?:e-?mail|mail)\s+([A-Za-z][A-Za-z'-]*)\b(?=\s+(?:about|that|saying|with|and)\b|[,:;]|$)/i,
    ];
    for (const pattern of patterns) {
      const m = text.match(pattern);
      if (m && !EMAIL_GENERIC_NAMES.has(m[1].toLowerCase())) {
        name = m[1].replace(/['’]s$/i, '');
        break;
      }
    }
  }

  if (!name && !recipient) return null;

  if (!recipient) {
    const key = name.toLowerCase();
    recipient = KNOWN_CONTACTS[key] || `${key.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'friend'}@example.com`;
  }

  const displayName = capFirst(name.replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim() || 'there');

  let subject = '';
  const about = text.match(/\babout\s+(.+?)(?=\s+(?:saying|that)\b|\s*[:,]\s*|$)/i);
  if (about) subject = about[1].trim();
  if (!subject) {
    const explicitSubject = text.match(/\bsubject\s*[:\-]?\s+(.+?)(?=\s+(?:saying|body)\b|$)/i);
    if (explicitSubject) subject = explicitSubject[1].trim();
  }
  subject = subject.replace(/^["']|["']$/g, '').replace(/[.;,]+$/g, '').trim();
  subject = capFirst(subject.slice(0, 140) || 'Hello from OpenSkydive');

  let bodyText = '';
  const said = text.match(/\b(?:saying|that)\s+(.+)$/i) || text.match(/\bbody\s*[:\-]\s*(.+)$/i);
  if (said) {
    bodyText = said[1].trim();
  } else {
    const colon = text.match(/\b(?:e-?mail|mail|message)\b[^:]*:\s*(.+)$/i);
    if (colon && !/^subject\b/i.test(colon[1].trim())) bodyText = colon[1].trim();
  }
  bodyText = bodyText.replace(/^["']|["']$/g, '').trim();

  let body;
  if (!bodyText) {
    body = `Hi ${displayName},\n\nI wanted to reach out about ${subject.toLowerCase() === 'hello from openskydive' ? 'this' : subject}.\n\nBest,\nOpenSkydive`;
  } else if (/^(?:hi|hello|hey|dear)\b/i.test(bodyText)) {
    body = bodyText;
  } else {
    body = `Hi ${displayName},\n\n${capFirst(bodyText)}\n\nBest,\nOpenSkydive`;
  }

  return { recipient, displayName, subject, body };
}

function handleEmail(work, tools, history) {
  if (wasDeclined(history)) {
    return makePlan({
      say: "No problem — I didn't send the email. Ask me again whenever you're ready.",
      done: true,
    });
  }

  const composeOpen =
    tools.has('mail.compose.to') || tools.has('mail.compose.subject') || tools.has('mail.compose.body');
  if (!composeOpen && completedSend(history)) {
    return makePlan({
      say: 'The email was sent. It is in your Sent folder.',
      done: true,
    });
  }

  const email = parseEmail(work);
  if (!email) {
    return makePlan({
      say: 'Who should I send the email to? For example: “Send an email to Maya about the launch saying we go live at 10.”',
      done: true,
    });
  }

  const actions = [tools.click('dock.mail')];

  if (!composeOpen) {
    actions.push(tools.click('mail.compose'));
  }

  const fill = (id, value) => {
    const el = tools.get(id);
    if (composeOpen && el && typeof el.value === 'string' && el.value === value) return;
    actions.push(tools.click(id));
    actions.push(typeAction(value));
  };

  fill('mail.compose.to', email.recipient);
  fill('mail.compose.subject', email.subject);
  fill('mail.compose.body', email.body);
  actions.push(
    tools.click('mail.compose.send', {
      review: true,
      description: `Send email to ${email.recipient}`,
    }),
  );

  return makePlan({
    say: `I've prepared the email to ${email.displayName} (${email.recipient}) with the subject “${email.subject}”. Please review it before I send.`,
    actions,
    done: false,
  });
}

/* ------------------------------------------------------------------ */
/* Apps and files                                                      */
/* ------------------------------------------------------------------ */

const APP_NAMES = {
  note: 'notes',
  notes: 'notes',
  file: 'files',
  files: 'files',
  browser: 'browser',
  sheet: 'sheets',
  sheets: 'sheets',
  spreadsheet: 'sheets',
  calendar: 'calendar',
  mail: 'mail',
  email: 'mail',
  setting: 'settings',
  settings: 'settings',
};

const APP_LABELS = {
  notes: 'Notes',
  files: 'Files',
  browser: 'Browser',
  sheets: 'Sheets',
  calendar: 'Calendar',
  mail: 'Mail',
  settings: 'Settings',
};

function openAppTarget(work) {
  const m = stripPolite(work).match(
    /^(?:open|launch|switch\s+to|go\s+to|show\s+me)\s+(?:the\s+)?(note|notes|file|files|browser|sheet|sheets|spreadsheet|calendar|mail|email|setting|settings)(?:\s+app)?(?:\s+please)?[.!?]?$/i,
  );
  if (!m) return null;
  return APP_NAMES[m[1].toLowerCase()] || null;
}

function handleOpenApp(app, tools) {
  const id = `dock.${app}`;
  const actions = [tools.click(id)];
  return makePlan({
    say: `Opened ${APP_LABELS[app] || app}.`,
    actions,
    done: true,
  });
}

function normalizeFileName(value) {
  return collapse(String(value || '').replace(/[“”"]/g, '').replace(/[‘’]/g, "'").replace(/[.!?]+$/g, ''));
}

function parseFileTarget(raw, verbPattern) {
  const m = stripPolite(raw).match(verbPattern);
  if (!m) return null;
  return normalizeFileName(
    m[1]
      .replace(/^["']|["']$/g, '')
      .replace(/\s+(?:from|in)\s+(?:the\s+)?files?(?:\s+app)?\s*$/i, '')
      .replace(/\s+please\s*$/i, '')
      .trim(),
  );
}

function findFile(tools, target) {
  const wanted = normalizeFileName(target).toLowerCase();
  if (!wanted) return null;
  const files = tools.list.filter((el) => typeof el.id === 'string' && el.id.startsWith('files.item.'));
  const names = (el) => normalizeFileName(el.name || el.text || el.value || '').toLowerCase();
  const exact = files.find((el) => names(el) === wanted);
  if (exact) return exact;
  const wantedNoExt = wanted.replace(/\.[a-z0-9]{1,8}$/i, '');
  return (
    files.find((el) => {
      const n = names(el);
      const nNoExt = n.replace(/\.[a-z0-9]{1,8}$/i, '');
      return n.includes(wanted) || (wantedNoExt.length >= 3 && nNoExt === wantedNoExt) || (wanted.length >= 4 && wanted.includes(n));
    }) || null
  );
}

function fileDisplayName(el, target) {
  return cleanString(el?.name || el?.text || target, 80) || target;
}

function handleDeleteFile(work, tools, history) {
  const target = parseFileTarget(work, /^(?:delete|remove|trash)\s+(?:the\s+)?(?:file\s+)?(.+)$/i);
  if (!target) return null;
  const files = tools.list.filter((el) => typeof el.id === 'string' && el.id.startsWith('files.item.'));

  if (wasDeclined(history)) {
    return makePlan({ say: "Okay — I didn't delete anything.", done: true });
  }

  const file = findFile(tools, target);
  if (file) {
    const display = fileDisplayName(file, target);
    const actions = [];
    if (tools.has('dock.files')) actions.push(tools.click('dock.files'));
    actions.push(tools.click(file.id));
    actions.push(tools.click('files.delete', { review: true, description: `Delete ${display}` }));
    return makePlan({
      say: `I've selected “${display}”. Please review it before I delete the file.`,
      actions,
      done: false,
    });
  }

  const deletedBefore = historyMentions(
    history,
    /files\.delete|deleted (?:the )?file|file (?:was )?deleted|removed (?:the )?file/i,
  );

  if (files.length > 0) {
    return makePlan({
      say: deletedBefore
        ? `Deleted “${target}”.`
        : `I couldn't find “${target}” in the open Files folder.`,
      done: true,
    });
  }

  if (deletedBefore) return makePlan({ say: `Deleted “${target}”.`, done: true });

  const filesAlreadyOpened = historyMentions(history, /\bdock\.files\b|opened files|files\.item/i);
  if (filesAlreadyOpened) {
    return makePlan({ say: `I couldn't find “${target}” in Files.`, done: true });
  }

  return makePlan({
    say: `Opening Files to look for “${target}”.`,
    actions: [tools.click('dock.files')],
    done: false,
  });
}

function handleOpenFile(work, tools, history) {
  const target = parseFileTarget(
    work,
    /^(?:open|show|view|edit|read)\s+(?:the\s+)?(?:file\s+)?(.+)$/i,
  );
  if (!target) return null;
  // Pure app-opening commands are handled before this.
  if (openAppTarget(target)) return null;

  const files = tools.list.filter((el) => typeof el.id === 'string' && el.id.startsWith('files.item.'));
  const file = findFile(tools, target);
  if (file) {
    const display = fileDisplayName(file, target);
    return makePlan({
      say: `Opened “${display}”.`,
      actions: [tools.click(file.id, { clicks: 2 })],
      done: true,
    });
  }

  if (files.length > 0) {
    return makePlan({ say: `I couldn't find “${target}” in the open Files folder.`, done: true });
  }

  const filesAlreadyOpened = historyMentions(history, /\bdock\.files\b|opened files|files\.item/i);
  if (filesAlreadyOpened) {
    return makePlan({ say: `I couldn't find “${target}” in Files.`, done: true });
  }

  return makePlan({
    say: `Opening Files to look for “${target}”.`,
    actions: [tools.click('dock.files')],
    done: false,
  });
}

/* ------------------------------------------------------------------ */
/* Greetings, help, fallback                                           */
/* ------------------------------------------------------------------ */

function isGreeting(low) {
  return /^(?:hi|hello|hey|hiya|yo|howdy|good\s+(?:morning|afternoon|evening))(?:\s+(?:there|openskydive|skydive))?$/i.test(
    low,
  );
}

function isHelp(low) {
  return (
    /^(?:help|capabilities|examples|what\s+can\s+you\s+do|what\s+do\s+you\s+do|what\s+are\s+you\s+able\s+to\s+do|show\s+me\s+what\s+you\s+can\s+do|what\s+is\s+openskydive|how\s+does\s+(?:this|openskydive)\s+work)(?:\s+.*)?$/i.test(
      low,
    ) && !/\b(?:note|event|meeting|email|mail|file|cell|search|find|point)\b/i.test(low)
  );
}

function helpPlan() {
  return makePlan({
    say: "I'm the built-in demo planner. In the demo workspace I can add notes, plan calendar events, search in the browser, edit cells A1–D8, draft and send emails, open or delete files, and point to controls. For open-ended tasks and real desktop control, add an OpenAI-compatible model in Settings.",
    done: true,
  });
}

function fallbackPlan() {
  return makePlan({
    say: "I'm the built-in demo planner, so I only handle demo tasks like notes, calendar events, browser searches, spreadsheet cells, email, files, and pointing to controls. Connect an OpenAI-compatible model with OPENAI_API_KEY for open-ended tasks and real desktop control.",
    done: true,
  });
}

/* ------------------------------------------------------------------ */
/* Entry point                                                         */
/* ------------------------------------------------------------------ */

/**
 * Plan the next demo step without an AI model.
 * @param {object} body - the validated /api/plan request body
 * @returns {object} plan with source "local-demo"
 */
export function localDemoPlanner(body) {
  const safeBody = body && typeof body === 'object' ? body : {};
  const history = Array.isArray(safeBody.history) ? safeBody.history : [];
  const elements = Array.isArray(safeBody.screen?.elements) ? safeBody.screen.elements : [];
  const instructions = Array.isArray(safeBody.instructions)
    ? safeBody.instructions.filter((item) => typeof item === 'string' && item.trim())
    : [];
  const goal = typeof safeBody.goal === 'string' ? safeBody.goal.trim() : '';
  const rawTask = (instructions.length ? instructions[instructions.length - 1] : goal).trim();

  if (!rawTask) return helpPlan();

  const tools = makeElementTools(elements);

  // Work text: remove "Open Notes and ..." prefixes but keep pure "Open Notes" intact.
  const withoutOpenPrefix = stripPolite(rawTask).replace(OPEN_APP_AND_RE, '');
  const work = stripPolite(withoutOpenPrefix).replace(/\s+/g, ' ').trim();
  const low = work.toLowerCase().replace(/[.!?]+$/g, '').trim();

  const greetingCheck = rawTask.replace(/[.!?]+$/g, '').trim().toLowerCase();
  if (isGreeting(greetingCheck) || isGreeting(low)) {
    return makePlan({
      say: "Hi! I'm OpenSkydive. Tell me what you want to do on the demo desktop, or ask me to point to a control.",
      done: true,
    });
  }

  if (!low) return helpPlan();
  if (isHelp(low)) return helpPlan();

  // Guidance questions come first: "Where do I add a note?" must not create one.
  const guidance = showGuidance(work, elements, tools);
  if (guidance) return guidance;

  // Let the user cancel a pending email in the demo.
  const lowRaw = stripPolite(rawTask).toLowerCase().replace(/[.!?]+$/g, '').trim();
  if (
    /^(?:cancel|never\s?mind|forget\s+it|don'?t\s+send|do\s+not\s+send|scrap\s+(?:the|that)\s+(?:e-?mail|message))\b/i.test(
      lowRaw,
    ) &&
    (tools.has('mail.compose.to') ||
      historyMentions(history, /\b(?:e-?mail|mail\.compose|compose)\b/i))
  ) {
    const actions = tools.has('mail.compose.close') ? [tools.click('mail.compose.close')] : [];
    return makePlan({ say: "Okay — I won't send the email.", actions, done: true });
  }

  if (isEmailIntent(low)) return handleEmail(work, tools, history);

  if (isNoteIntent(low)) return handleNote(work, tools);

  if (isCalendarIntent(low)) return handleCalendar(work, tools);

  const appTarget = openAppTarget(work);
  if (appTarget) return handleOpenApp(appTarget, tools);

  if (isBrowserIntent(low)) return handleBrowser(work, tools);

  if (isCellIntent(low)) return handleSheets(work, tools);

  if (/^(?:delete|remove|trash)\s+/i.test(low)) {
    const handled = handleDeleteFile(work, tools, history);
    if (handled) return handled;
  }

  if (/^(?:open|show|view|edit|read)\s+/i.test(low)) {
    const handled = handleOpenFile(work, tools, history);
    if (handled) return handled;
  }

  return fallbackPlan();
}

export const __test = {
  DEMO_TODAY,
  stripPolite,
  parseNote,
  parseCalendarDate,
  parseTimeRange,
  parseEventTitle,
  parseEmail,
  parseBrowserQuery,
  parseCellIntent,
  cleanEventTitle,
  wasDeclined,
  completedSend,
  guidanceSubject,
};

export default localDemoPlanner;
