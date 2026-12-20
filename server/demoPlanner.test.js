import assert from 'node:assert/strict';
import test from 'node:test';
import { localDemoPlanner } from './demoPlanner.js';

const ELEMENTS = [
  { id: 'dock.notes', name: 'Notes', role: 'dock', app: 'notes', x: 95, y: 950, w: 30, h: 34 },
  { id: 'dock.files', name: 'Files', role: 'dock', app: 'files', x: 145, y: 950, w: 30, h: 34 },
  { id: 'dock.browser', name: 'Browser', role: 'dock', app: 'browser', x: 195, y: 950, w: 30, h: 34 },
  { id: 'dock.sheets', name: 'Sheets', role: 'dock', app: 'sheets', x: 245, y: 950, w: 30, h: 34 },
  { id: 'dock.calendar', name: 'Calendar', role: 'dock', app: 'calendar', x: 295, y: 950, w: 30, h: 34 },
  { id: 'dock.mail', name: 'Mail', role: 'dock', app: 'mail', x: 345, y: 950, w: 30, h: 34 },
  { id: 'dock.settings', name: 'Settings', role: 'dock', app: 'settings', x: 395, y: 950, w: 30, h: 34 },
  { id: 'notes.new', name: 'New note', role: 'button', app: 'notes', x: 250, y: 120, w: 80, h: 28 },
  { id: 'notes.title', name: 'Note title', role: 'textbox', app: 'notes', x: 400, y: 145, w: 300, h: 30 },
  { id: 'notes.body', name: 'Note body', role: 'textbox', app: 'notes', x: 500, y: 400, w: 400, h: 400 },
  { id: 'notes.delete', name: 'Delete note', role: 'button', app: 'notes', x: 700, y: 110, w: 80, h: 28, risk: true },
  { id: 'browser.address', name: 'Address bar', role: 'textbox', app: 'browser', x: 500, y: 95, w: 500, h: 32 },
  { id: 'browser.go', name: 'Go', role: 'button', app: 'browser', x: 860, y: 95, w: 40, h: 32 },
  { id: 'sheets.cell.A1', name: 'Cell A1', role: 'textbox', app: 'sheets', x: 300, y: 250, w: 90, h: 28 },
  { id: 'sheets.cell.B3', name: 'Cell B3', role: 'textbox', app: 'sheets', x: 420, y: 330, w: 90, h: 28 },
  { id: 'mail.compose', name: 'New email', role: 'button', app: 'mail', x: 130, y: 150, w: 90, h: 32 },
  { id: 'mail.compose.to', name: 'To', role: 'textbox', app: 'mail', x: 500, y: 200, w: 500, h: 30 },
  { id: 'mail.compose.subject', name: 'Subject', role: 'textbox', app: 'mail', x: 500, y: 245, w: 500, h: 30 },
  { id: 'mail.compose.body', name: 'Message', role: 'textbox', app: 'mail', x: 500, y: 380, w: 500, h: 300 },
  { id: 'mail.compose.send', name: 'Send', role: 'button', app: 'mail', x: 900, y: 700, w: 70, h: 32, risk: true },
  { id: 'mail.compose.close', name: 'Close composer', role: 'button', app: 'mail', x: 960, y: 140, w: 30, h: 30 },
  { id: 'files.item.trip-plan', name: 'Trip plan.txt', role: 'button', app: 'files', x: 320, y: 250, w: 220, h: 30 },
  { id: 'files.item.welcome-md', name: 'Welcome.md', role: 'button', app: 'files', x: 320, y: 290, w: 220, h: 30 },
  { id: 'files.item.budget-csv', name: 'Budget.csv', role: 'button', app: 'files', x: 320, y: 330, w: 220, h: 30 },
  { id: 'files.delete', name: 'Delete file', role: 'button', app: 'files', x: 840, y: 140, w: 80, h: 30, risk: true },
  { id: 'settings.open', name: 'Open settings', role: 'button', app: 'notes', x: 1100, y: 80, w: 80, h: 30 },
];

const DOCK_ONLY = ELEMENTS.filter((el) => el.id.startsWith('dock.'));

function makeBody(goal, overrides = {}) {
  const { screen, history, instructions, settings, ...rest } = overrides;
  return {
    goal,
    instructions: instructions ?? [],
    history: history ?? [],
    screen: { mode: 'demo', focusedApp: 'notes', elements: ELEMENTS, ...screen },
    settings: { actionSpeed: 'balanced', modelSpeed: 'default', customInstructions: '', ...settings },
    ...rest,
  };
}

const targets = (plan) => plan.actions.filter((a) => a.type === 'click').map((a) => a.target);
const typed = (plan) => plan.actions.filter((a) => a.type === 'type').map((a) => a.text);
const clickFor = (plan, target) => plan.actions.find((a) => a.type === 'click' && a.target === target);

test('greeting, help and fallback are honest and take no actions', () => {
  const hello = localDemoPlanner(makeBody('Hello!'));
  assert.equal(hello.done, true);
  assert.equal(hello.actions.length, 0);
  assert.match(hello.say, /OpenSkydive/);

  const help = localDemoPlanner(makeBody('What can you do?'));
  assert.equal(help.done, true);
  assert.equal(help.actions.length, 0);
  assert.match(help.say, /built-in demo planner/);
  assert.match(help.say, /OpenAI-compatible model/);

  const fallback = localDemoPlanner(makeBody('Make me a sandwich'));
  assert.equal(fallback.done, true);
  assert.equal(fallback.actions.length, 0);
  assert.equal(fallback.source, 'local-demo');
  assert.match(fallback.say, /OPENAI_API_KEY/);
  assert.match(fallback.say, /demo tasks/);
});

test('note: opens Notes, creates a note and types title and body', () => {
  const plan = localDemoPlanner(makeBody('Take a note called Launch day'));
  assert.equal(plan.done, true);
  assert.equal(plan.source, 'local-demo');
  assert.deepEqual(targets(plan), [
    'dock.notes',
    'notes.new',
    'notes.title',
    'notes.body',
  ]);
  assert.deepEqual(typed(plan), ['Launch day', 'Captured with OpenSkydive on December 20, 2026.']);
  assert.equal(plan.actions[0].x, 95);
  assert.equal(plan.actions[0].y, 950);
  assert.match(plan.say, /Launch day/);
  // The new-note button is not in the fresh snapshot yet, so it carries fallback coordinates.
  const newClick = clickFor(plan, 'notes.new');
  assert.equal(newClick.x, 250);
  assert.equal(clickFor(plan, 'notes.title').x, 400);
});

test('note: parses titled and "about ... with ..." forms', () => {
  const plan = localDemoPlanner(makeBody('Write a note about the launch with demo notes for Friday'));
  assert.deepEqual(typed(plan), ['The launch', 'demo notes for Friday']);
  assert.deepEqual(targets(plan), ['dock.notes', 'notes.new', 'notes.title', 'notes.body']);
  assert.equal(plan.done, true);

  const colon = localDemoPlanner(makeBody('Add a note: Buy milk'));
  assert.deepEqual(typed(colon), ['Buy milk', 'Buy milk']);

  const direct = localDemoPlanner(makeBody('Open Notes and write a note called Ideas'));
  assert.deepEqual(typed(direct), ['Ideas', 'Captured with OpenSkydive on December 20, 2026.']);
  assert.equal(direct.actions[0].target, 'dock.notes');
});

test('calendar: parses date, time, 1-hour end and cleans the title', () => {
  const plan = localDemoPlanner(makeBody('Plan a launch review on Dec 22 at 10:00 and add it to my calendar'));
  assert.equal(plan.done, true);
  assert.deepEqual(targets(plan), [
    'dock.calendar',
    'calendar.add',
    'calendar.event.title',
    'calendar.event.date',
    'calendar.event.time',
    'calendar.event.end',
    'calendar.event.save',
  ]);
  assert.deepEqual(typed(plan), ['Launch review', '2026-12-22', '10:00', '11:00']);
  assert.match(plan.say, /Launch review/);
  assert.match(plan.say, /2026-12-22 at 10:00/);
});

test('calendar: handles tomorrow/am-pm, explicit titles, ranges and ISO dates', () => {
  const tomorrow = localDemoPlanner(makeBody('Schedule a meeting with Maya tomorrow at 2pm'));
  assert.deepEqual(typed(tomorrow), ['Meeting with Maya', '2026-12-21', '14:00', '15:00']);

  const explicit = localDemoPlanner(makeBody('Create an event called Design sync on December 22 from 10am to 11am'));
  assert.deepEqual(typed(explicit), ['Design sync', '2026-12-22', '10:00', '11:00']);

  const iso = localDemoPlanner(makeBody('Book dentist appointment on 2026-12-24 at 09:30'));
  assert.deepEqual(typed(iso), ['Dentist appointment', '2026-12-24', '09:30', '10:30']);

  const dayFirst = localDemoPlanner(makeBody('Add a team sync on 22 December at 16:15'));
  assert.deepEqual(typed(dayFirst), ['Team sync', '2026-12-22', '16:15', '17:15']);

  const today = localDemoPlanner(makeBody('Plan a lunch with Sam today at 12:30'));
  assert.deepEqual(typed(today), ['Lunch with Sam', '2026-12-20', '12:30', '13:30']);
});

test('browser: opens the browser, fills the address bar and presses Enter', () => {
  const plan = localDemoPlanner(makeBody('Open the browser and search for Skydive'));
  assert.equal(plan.done, true);
  assert.deepEqual(targets(plan), ['dock.browser', 'browser.address']);
  assert.deepEqual(typed(plan), ['Skydive']);
  assert.deepEqual(plan.actions.at(-1), { type: 'key', combo: 'ENTER' });
  assert.match(plan.say, /Skydive/);

  const weather = localDemoPlanner(makeBody('Go to weather'));
  assert.deepEqual(typed(weather), ['weather']);
  assert.equal(weather.actions.at(-1).combo, 'ENTER');

  const plain = localDemoPlanner(makeBody('Open the browser'));
  assert.deepEqual(targets(plain), ['dock.browser']);
  assert.equal(plain.actions.length, 1);
  assert.equal(plain.done, true);
});

test('sheets: sets a cell value and normalizes the cell reference', () => {
  const plan = localDemoPlanner(makeBody('Set cell a1 to Launch budget'));
  assert.equal(plan.done, true);
  assert.deepEqual(targets(plan), ['dock.sheets', 'sheets.cell.A1']);
  assert.deepEqual(typed(plan), ['Launch budget']);
  assert.equal(clickFor(plan, 'sheets.cell.A1').x, 300);
  assert.match(plan.say, /A1/);

  const put = localDemoPlanner(makeBody('Put 42 in B3'));
  assert.deepEqual(targets(put), ['dock.sheets', 'sheets.cell.B3']);
  assert.deepEqual(typed(put), ['42']);

  const change = localDemoPlanner(makeBody('Change C2 to Hello'));
  assert.deepEqual(typed(change), ['Hello']);
  assert.equal(targets(change)[1], 'sheets.cell.C2');

  const unsupported = localDemoPlanner(makeBody('Set cell E9 to Out of range'));
  assert.equal(unsupported.done, true);
  assert.equal(unsupported.actions.length, 0);
  assert.match(unsupported.say, /A1 through D8/);
});

test('email: composes all fields and asks for review before sending', () => {
  const goal = 'Send an email to Maya about the launch saying we go live at 10';
  const plan = localDemoPlanner(makeBody(goal, { screen: { elements: DOCK_ONLY } }));
  assert.equal(plan.done, false);
  assert.equal(plan.source, 'local-demo');
  assert.deepEqual(targets(plan), [
    'dock.mail',
    'mail.compose',
    'mail.compose.to',
    'mail.compose.subject',
    'mail.compose.body',
    'mail.compose.send',
  ]);
  assert.deepEqual(typed(plan), [
    'maya@example.com',
    'The launch',
    'Hi Maya,\n\nWe go live at 10\n\nBest,\nOpenSkydive',
  ]);
  const send = plan.actions.at(-1);
  assert.equal(send.target, 'mail.compose.send');
  assert.equal(send.review, true);
  assert.equal(send.description, 'Send email to maya@example.com');
  assert.match(plan.say, /review/i);
  assert.match(plan.say, /maya@example\.com/);
});

test('email: accepts an explicit address and "that ..." body', () => {
  const plan = localDemoPlanner(makeBody('Email alex@example.com that the build is ready'));
  assert.equal(plan.done, false);
  assert.deepEqual(typed(plan), [
    'alex@example.com',
    'Hello from OpenSkydive',
    'Hi Alex,\n\nThe build is ready\n\nBest,\nOpenSkydive',
  ]);
  assert.equal(plan.actions.at(-1).review, true);
  assert.equal(plan.actions.at(-1).description, 'Send email to alex@example.com');
});

test('email: does not duplicate fields that are already filled when the composer is open', () => {
  const openElements = ELEMENTS.map((el) => {
    if (el.id === 'mail.compose.to') return { ...el, value: 'maya@example.com' };
    if (el.id === 'mail.compose.subject') return { ...el, value: 'The launch' };
    return el;
  });
  const plan = localDemoPlanner(
    makeBody('Send an email to Maya about the launch saying we go live at 10', {
      screen: { elements: openElements },
    }),
  );
  assert.equal(plan.done, false);
  assert.equal(targets(plan).includes('mail.compose'), false);
  assert.deepEqual(typed(plan), ['Hi Maya,\n\nWe go live at 10\n\nBest,\nOpenSkydive']);
  assert.equal(plan.actions.at(-1).review, true);
});

test('email: after approval the next step reports it was sent', () => {
  const goal = 'Send an email to Maya about the launch saying we go live at 10';
  const history = [
    { role: 'user', text: goal },
    { role: 'assistant', text: "I've prepared the email. Please review it before I send." },
    { role: 'note', text: 'Action completed: click mail.compose.send' },
  ];
  const plan = localDemoPlanner(makeBody(goal, { screen: { elements: DOCK_ONLY }, history }));
  assert.equal(plan.done, true);
  assert.equal(plan.actions.length, 0);
  assert.match(plan.say, /sent/i);
  assert.match(plan.say, /Sent folder/);
});

test('email: after a declined review it does not retry and does not claim it was sent', () => {
  const goal = 'Send an email to Maya about the launch saying we go live at 10';
  const history = [
    { role: 'user', text: goal },
    { role: 'assistant', text: "I've prepared the email. Please review it before I send." },
    { role: 'note', text: 'User declined the review for click mail.compose.send' },
  ];
  const plan = localDemoPlanner(makeBody(goal, { screen: { elements: DOCK_ONLY }, history }));
  assert.equal(plan.done, true);
  assert.equal(plan.actions.length, 0);
  assert.match(plan.say, /didn't send/i);
  assert.doesNotMatch(plan.say, /was sent/);

  // A fresh user request after the decline is allowed again.
  const retry = localDemoPlanner(
    makeBody(goal, {
      screen: { elements: DOCK_ONLY },
      history: [...history, { role: 'user', text: goal }],
    }),
  );
  assert.equal(retry.done, false);
  assert.equal(retry.actions.at(-1).target, 'mail.compose.send');
});

test('email: asks who to send to when the recipient is missing', () => {
  const plan = localDemoPlanner(makeBody('Send an email about the launch'));
  assert.equal(plan.done, true);
  assert.equal(plan.actions.length, 0);
  assert.match(plan.say, /Who should I send/);
});

test('business email addressed to a name that is not a known contact uses a demo address', () => {
  const plan = localDemoPlanner(makeBody('Send an email to Priya about the roadmap saying can we talk tomorrow?'));
  assert.equal(plan.done, false);
  assert.equal(typed(plan)[0], 'priya@example.com');
  assert.equal(typed(plan)[1], 'The roadmap');
  assert.match(typed(plan)[2], /Hi Priya,/);
  assert.match(typed(plan)[2], /Can we talk tomorrow/);
});

test('files: opens a file with a double click when Files is already visible', () => {
  const plan = localDemoPlanner(makeBody('Open Trip plan.txt'));
  assert.equal(plan.done, true);
  assert.equal(plan.actions.length, 1);
  assert.deepEqual(plan.actions[0], {
    type: 'click',
    target: 'files.item.trip-plan',
    x: 320,
    y: 250,
    clicks: 2,
  });
  assert.match(plan.say, /Trip plan\.txt/);
});

test('files: opens Files first when it is closed, then opens the file on the next step', () => {
  const first = localDemoPlanner(makeBody('Open Trip plan.txt', { screen: { elements: DOCK_ONLY } }));
  assert.equal(first.done, false);
  assert.deepEqual(targets(first), ['dock.files']);
  assert.match(first.say, /Opening Files/);

  const second = localDemoPlanner(
    makeBody('Open Trip plan.txt', {
      history: [{ role: 'note', text: 'Action completed: click dock.files' }],
    }),
  );
  assert.equal(second.done, true);
  assert.equal(second.actions[0].target, 'files.item.trip-plan');
  assert.equal(second.actions[0].clicks, 2);
});

test('files: reports a missing file instead of guessing', () => {
  const plan = localDemoPlanner(makeBody('Open Missing.pdf'));
  assert.equal(plan.done, true);
  assert.equal(plan.actions.length, 0);
  assert.match(plan.say, /couldn't find/i);
  assert.match(plan.say, /Missing\.pdf/);
});

test('files: delete asks for review, then confirms after approval', () => {
  const goal = 'Delete Welcome.md';
  const first = localDemoPlanner(makeBody(goal));
  assert.equal(first.done, false);
  assert.deepEqual(targets(first), ['dock.files', 'files.item.welcome-md', 'files.delete']);
  const del = first.actions.at(-1);
  assert.equal(del.review, true);
  assert.equal(del.description, 'Delete Welcome.md');
  assert.match(first.say, /review/i);

  const remaining = ELEMENTS.filter((el) => el.id !== 'files.item.welcome-md');
  const second = localDemoPlanner(
    makeBody(goal, {
      screen: { elements: remaining },
      history: [
        { role: 'user', text: goal },
        { role: 'assistant', text: first.say },
        { role: 'note', text: 'User approved click files.delete' },
        { role: 'note', text: 'Action completed: click files.delete' },
      ],
    }),
  );
  assert.equal(second.done, true);
  assert.equal(second.actions.length, 0);
  assert.match(second.say, /Deleted “Welcome\.md”/);
});

test('files: a declined delete is not retried', () => {
  const goal = 'Delete Welcome.md';
  const plan = localDemoPlanner(
    makeBody(goal, {
      history: [
        { role: 'user', text: goal },
        { role: 'assistant', text: 'Please review before I delete the file.' },
        { role: 'note', text: 'User declined review for click files.delete' },
      ],
    }),
  );
  assert.equal(plan.done, true);
  assert.equal(plan.actions.length, 0);
  assert.match(plan.say, /didn't delete/i);
});

test('guidance: circles the new-note button and does not create a note', () => {
  const plan = localDemoPlanner(makeBody('Where do I add a new note?'));
  assert.equal(plan.done, true);
  assert.equal(plan.actions.length, 0);
  assert.equal(plan.clearOverlays, true);
  assert.equal(plan.overlays.length, 2);
  const circle = plan.overlays.find((o) => o.kind === 'circle');
  assert.equal(circle.x, 250);
  assert.equal(circle.y, 120);
  assert.equal(circle.w, 124);
  assert.equal(circle.h, 68);
  const label = plan.overlays.find((o) => o.kind === 'text');
  assert.equal(label.text, 'New note');
  assert.match(plan.say, /circled/i);
});

test('guidance: points to browser address bar, settings and arbitrary matching controls', () => {
  const address = localDemoPlanner(makeBody('Show me where to search in the browser'));
  const addressCircle = address.overlays.find((o) => o.kind === 'circle');
  assert.equal(address.done, true);
  assert.equal(address.actions.length, 0);
  assert.equal(addressCircle.x, 500);
  assert.equal(addressCircle.y, 95);

  const settings = localDemoPlanner(makeBody('Point to the settings gear'));
  const settingsCircle = settings.overlays.find((o) => o.kind === 'circle');
  assert.equal(settingsCircle.x, 1100);
  assert.equal(settingsCircle.y, 80);
  assert.match(settings.overlays.find((o) => o.kind === 'text').text, /settings/i);

  const title = localDemoPlanner(makeBody('Where is the note title field?'));
  const titleCircle = title.overlays.find((o) => o.kind === 'circle');
  assert.equal(titleCircle.x, 400);
  assert.equal(titleCircle.y, 145);
  assert.equal(title.actions.length, 0);
});

test('guidance: handles an unmatched subject honestly without overlays', () => {
  const plan = localDemoPlanner(makeBody('Where is the quantum flux capacitor?'));
  assert.equal(plan.done, true);
  assert.equal(plan.actions.length, 0);
  assert.equal(plan.overlays.length, 0);
  assert.match(plan.say, /couldn't find/i);
});

test('app opening and browser-as-app commands', () => {
  const openCalendar = localDemoPlanner(makeBody('Open Calendar'));
  assert.deepEqual(targets(openCalendar), ['dock.calendar']);
  assert.equal(openCalendar.done, true);
  assert.match(openCalendar.say, /Calendar/);

  const openMail = localDemoPlanner(makeBody('Open the mail app'));
  assert.deepEqual(targets(openMail), ['dock.mail']);

  const goCalendar = localDemoPlanner(makeBody('Go to calendar'));
  assert.deepEqual(targets(goCalendar), ['dock.calendar']);
});

test('cancelling a pending email closes the composer and takes no send action', () => {
  const goal = 'Send an email to Maya about the launch saying we go live at 10';
  const plan = localDemoPlanner(
    makeBody('Cancel the email', {
      instructions: ['Cancel the email'],
      history: [
        { role: 'user', text: goal },
        { role: 'assistant', text: "I've prepared the email. Please review it before I send." },
      ],
    }),
  );
  assert.equal(plan.done, true);
  assert.equal(plan.actions.some((a) => a.target === 'mail.compose.send'), false);
  assert.equal(plan.actions.length, 1);
  assert.equal(plan.actions[0].target, 'mail.compose.close');
  assert.match(plan.say, /won't send/i);
});
