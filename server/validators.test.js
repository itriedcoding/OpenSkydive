import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_ACTIONS,
  MAX_OVERLAYS,
  clamp,
  cleanString,
  normalizeAction,
  normalizeOverlay,
  normalizePlan,
  validatePlanRequest,
} from './validators.js';

test('clamp handles finite numbers only', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(99, 0, 10), 10);
  assert.equal(clamp(undefined, 2, 8, 4), 4);
  assert.equal(clamp('7', 0, 10), 7);
  assert.equal(clamp('nope', 0, 10, 3), 3);
  assert.equal(clamp(NaN, 0, 10, 3), 3);
});

test('cleanString strips control characters, trims and caps', () => {
  assert.equal(cleanString('  hello\u0000world\u0007  ', 50), 'helloworld');
  assert.equal(cleanString('abcdef', 3), 'abc');
  assert.equal(cleanString(42, 10), '');
  assert.equal(cleanString('line 1\nline 2\tend', 100), 'line 1\nline 2\tend');
});

test('normalizeAction: click clamps coordinates, keeps target and review fields', () => {
  const action = normalizeAction({
    type: 'click',
    x: 1200,
    y: -50,
    target: 'mail.compose.send',
    review: true,
    description: '  Send email to maya@example.com  ',
  });
  assert.deepEqual(action, {
    type: 'click',
    x: 1000,
    y: 0,
    button: 'left',
    clicks: 1,
    target: 'mail.compose.send',
    review: true,
    description: 'Send email to maya@example.com',
  });
});

test('normalizeAction: click accepts a target without coordinates, rejects neither', () => {
  assert.deepEqual(normalizeAction({ type: 'click', target: 'notes.new' }), {
    type: 'click',
    x: 500,
    y: 500,
    button: 'left',
    clicks: 1,
    target: 'notes.new',
  });
  assert.equal(normalizeAction({ type: 'click' }), null);
  assert.equal(normalizeAction({ type: 'click', x: 'NaN', y: null }), null);
});

test('normalizeAction: click rejects unsafe targets, rounds double clicks, keeps right button', () => {
  const action = normalizeAction({
    type: 'click',
    x: 10,
    y: 20,
    target: 'notes.new" onclick="alert(1)',
    clicks: 2,
    button: 'right',
    review: 'yes',
  });
  assert.deepEqual(action, {
    type: 'click',
    x: 10,
    y: 20,
    button: 'right',
    clicks: 2,
  });
  assert.equal('target' in action, false);
  assert.equal('review' in action, false);
  assert.equal(normalizeAction({ type: 'click', x: 1, y: 2, clicks: 5 }).clicks, 1);
});

test('normalizeAction: move, type and key', () => {
  assert.deepEqual(normalizeAction({ type: 'move', x: 42.345, y: '77.8' }), {
    type: 'move',
    x: 42.35,
    y: 77.8,
  });
  assert.equal(normalizeAction({ type: 'move', x: 1 }), null);

  const typed = normalizeAction({ type: 'type', text: ` ${'a'.repeat(12000)} ` });
  assert.equal(typed.type, 'type');
  assert.equal(typed.text.length, 10000);
  assert.equal(normalizeAction({ type: 'type', text: '   ' }), null);
  assert.equal(normalizeAction({ type: 'type', text: 42 }), null);

  assert.deepEqual(normalizeAction({ type: 'key', combo: ' CTRL +  S ' }), {
    type: 'key',
    combo: 'CTRL + S',
  });
  assert.equal(normalizeAction({ type: 'key', combo: '' }), null);
  assert.equal(normalizeAction({ type: 'key', combo: `x`.repeat(100) }).combo.length, 40);
});

test('normalizeAction: scroll clamps deltas and drops no-op scrolls', () => {
  assert.deepEqual(normalizeAction({ type: 'scroll', x: 500, y: 500, deltaY: 99999, deltaX: -99999 }), {
    type: 'scroll',
    x: 500,
    y: 500,
    deltaY: 2400,
    deltaX: -2400,
  });
  assert.deepEqual(normalizeAction({ type: 'scroll', x: 500, y: 500, deltaY: -320 }), {
    type: 'scroll',
    x: 500,
    y: 500,
    deltaY: -320,
  });
  assert.equal(normalizeAction({ type: 'scroll', x: 500, y: 500, deltaY: 0 }), null);
  assert.equal(normalizeAction({ type: 'scroll', y: 500, deltaY: 100 }), null);
});

test('normalizeAction: drag and wait limits', () => {
  assert.deepEqual(
    normalizeAction({ type: 'drag', fromX: -10, fromY: 50, toX: 1200, toY: 900.126 }),
    { type: 'drag', fromX: 0, fromY: 50, toX: 1000, toY: 900.13 },
  );
  assert.equal(normalizeAction({ type: 'drag', fromX: 1, fromY: 2, toX: 3 }), null);
  assert.deepEqual(normalizeAction({ type: 'wait', ms: 99999 }), { type: 'wait', ms: 5000 });
  assert.equal(normalizeAction({ type: 'wait', ms: 0 }), null);
  assert.equal(normalizeAction({ type: 'wait', ms: -5 }), null);
  assert.equal(normalizeAction({ type: 'wait' }), null);
});

test('normalizeAction: drops unknown types and non-objects', () => {
  assert.equal(normalizeAction({ type: 'shell', command: 'rm -rf /' }), null);
  assert.equal(normalizeAction({ type: 'exec' }), null);
  assert.equal(normalizeAction(null), null);
  assert.equal(normalizeAction('click'), null);
  assert.equal(normalizeAction([{ type: 'click', x: 1, y: 1 }]), null);
});

test('normalizeOverlay: circle and box get default sizes and clamp', () => {
  assert.deepEqual(normalizeOverlay({ kind: 'circle', x: 100, y: 200, color: '#5ee7ff' }), {
    kind: 'circle',
    x: 100,
    y: 200,
    color: '#5ee7ff',
    w: 90,
    h: 90,
  });
  assert.deepEqual(normalizeOverlay({ kind: 'box', x: 100, y: 200, w: 5000, h: 0 }), {
    kind: 'box',
    x: 100,
    y: 200,
    w: 1000,
    h: 2,
  });
  assert.equal(normalizeOverlay({ kind: 'box', x: 1, y: 2, color: 'url(javascript:alert(1))' }).color, undefined);
  assert.equal(normalizeOverlay({ kind: 'circle', x: 1, y: 2, color: 'rgb(1,2,3)' }).color, undefined);
  assert.equal(normalizeOverlay({ kind: 'circle', x: 1 }), null);
});

test('normalizeOverlay: arrow, text and freehand', () => {
  assert.deepEqual(normalizeOverlay({ kind: 'arrow', x: 10, y: 20, toX: 300, toY: 400 }), {
    kind: 'arrow',
    x: 10,
    y: 20,
    toX: 300,
    toY: 400,
  });
  assert.equal(normalizeOverlay({ kind: 'arrow', x: 10, y: 20 }), null);

  const label = normalizeOverlay({ kind: 'text', x: 100, y: 110, text: '  Click here  ', w: 5000 });
  assert.equal(label.text, 'Click here');
  assert.equal(label.w, 1000);
  assert.equal(normalizeOverlay({ kind: 'text', x: 100, y: 110, text: '   ' }), null);
  assert.equal(normalizeOverlay({ kind: 'text', x: 100, y: 110, text: 'x'.repeat(500) }).text.length, 240);

  const sketch = normalizeOverlay({
    kind: 'freehand',
    x: 1,
    y: 2,
    points: [{ x: 1, y: 2 }, { x: '3', y: 4 }, { x: 'bad', y: 5 }, ...Array.from({ length: 200 }, (_, i) => ({ x: i, y: i }))],
  });
  assert.equal(sketch.points.length, 120);
  assert.deepEqual(sketch.points[1], { x: 3, y: 4 });
  assert.equal(normalizeOverlay({ kind: 'freehand', x: 1, y: 2, points: [{ x: 1, y: 2 }] }), null);
  assert.equal(normalizeOverlay({ kind: 'laser', x: 1, y: 2 }), null);
});

test('normalizePlan: fills defaults, caps arrays and only allows known sources', () => {
  const actions = Array.from({ length: 20 }, (_, i) => ({ type: 'click', x: i, y: i }));
  const overlays = Array.from({ length: 20 }, (_, i) => ({ kind: 'circle', x: i, y: i }));
  const plan = normalizePlan(
    {
      say: '  Working on it  ',
      actions: [...actions, { type: 'unknown' }],
      overlays: [...overlays, { kind: 'bad' }],
      clearOverlays: true,
      done: true,
      source: 'evil',
      extra: 'dropped',
    },
    { source: 'openai' },
  );
  assert.equal(plan.say, 'Working on it');
  assert.equal(plan.actions.length, MAX_ACTIONS);
  assert.equal(plan.overlays.length, MAX_OVERLAYS);
  assert.equal(plan.clearOverlays, true);
  assert.equal(plan.done, true);
  assert.equal(plan.source, 'openai');
  assert.equal('extra' in plan, false);

  assert.deepEqual(normalizePlan(null), {
    say: '',
    actions: [],
    overlays: [],
    clearOverlays: false,
    done: false,
  });
  assert.equal(normalizePlan({ done: 'true', clearOverlays: 1 }).done, false);
  assert.equal(normalizePlan({ done: 'true', clearOverlays: 1 }).clearOverlays, false);
  assert.equal('source' in normalizePlan({}, { source: 'untrusted' }), false);
  assert.equal(normalizePlan({ say: 'x'.repeat(5000) }).say.length, 1200);
});

test('validatePlanRequest: accepts and normalizes a good request', () => {
  const result = validatePlanRequest({
    goal: '  Take a note  ',
    instructions: ['  also make it short  ', 42, '   '],
    history: [
      { role: 'user', text: 'hello' },
      { role: 'assistant', text: 'hi' },
      { role: 'tool', text: 'note' },
      { role: 'note', text: '' },
      null,
    ],
    screen: {
      mode: 'demo',
      focusedApp: 'notes',
      summary: { open: ['notes'] },
      elements: [{ id: 'notes.new' }, 'bad', null],
      width: '1440',
      height: 900,
    },
    settings: { actionSpeed: 'fast', modelSpeed: 'fastest', customInstructions: '  Be brief  ' },
    unexpected: true,
  });
  assert.equal(result.ok, true);
  assert.equal(result.body.goal, 'Take a note');
  assert.deepEqual(result.body.instructions, ['also make it short']);
  assert.deepEqual(result.body.history, [
    { role: 'user', text: 'hello' },
    { role: 'assistant', text: 'hi' },
    { role: 'user', text: 'note' },
  ]);
  assert.equal(result.body.screen.mode, 'demo');
  assert.equal(result.body.screen.width, 1440);
  assert.equal(result.body.screen.elements.length, 1);
  assert.equal(result.body.settings.actionSpeed, 'fast');
  assert.equal(result.body.settings.modelSpeed, 'fastest');
  assert.equal(result.body.settings.customInstructions, 'Be brief');
  assert.equal('unexpected' in result.body, false);
});

test('validatePlanRequest: rejects bad requests and defaults bad settings', () => {
  assert.equal(validatePlanRequest(null).ok, false);
  assert.equal(validatePlanRequest([]).ok, false);
  assert.equal(validatePlanRequest({ screen: { mode: 'demo' } }).ok, false);
  assert.equal(validatePlanRequest({ goal: 'hi' }).ok, false);
  assert.equal(validatePlanRequest({ goal: 'hi', screen: { mode: 'phone' } }).ok, false);
  assert.equal(validatePlanRequest({ goal: '   ', instructions: [], screen: { mode: 'demo' } }).ok, false);
  assert.equal(validatePlanRequest({ goal: 'hi', screen: null }).ok, false);

  const defaults = validatePlanRequest({
    instructions: ['do it'],
    screen: { mode: 'desktop', image: 'data:image/jpeg;base64,abc', width: -5 },
    settings: { actionSpeed: 'warp', modelSpeed: 'ludicrous' },
  });
  assert.equal(defaults.ok, true);
  assert.equal(defaults.body.goal, '');
  assert.deepEqual(defaults.body.instructions, ['do it']);
  assert.equal(defaults.body.screen.width, undefined);
  assert.equal(defaults.body.screen.image, 'data:image/jpeg;base64,abc');
  assert.equal(defaults.body.settings.actionSpeed, 'balanced');
  assert.equal(defaults.body.settings.modelSpeed, 'default');
  assert.equal(defaults.body.settings.customInstructions, '');

  const longGoal = validatePlanRequest({ goal: 'x'.repeat(10000), screen: { mode: 'demo' } });
  assert.equal(longGoal.ok, true);
  assert.equal(longGoal.body.goal.length, 8000);
});
