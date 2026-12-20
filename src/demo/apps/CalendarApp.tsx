import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, Plus, Trash2, X } from 'lucide-react';

const DEMO_TODAY = '2026-12-20';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type EventTone = 'sky' | 'mint' | 'amber' | 'rose' | 'violet';

interface CalEvent {
  id: string;
  title: string;
  date: string;
  start: string;
  end: string;
  tone: EventTone;
}

interface EventForm {
  editingId: string | null;
  title: string;
  date: string;
  time: string;
  end: string;
  tone: EventTone;
  error: string;
}

const INITIAL_EVENTS: CalEvent[] = [
  { id: 'evt-design', title: 'Design review', date: '2026-12-20', start: '10:00', end: '11:00', tone: 'sky' },
  { id: 'evt-lunch', title: 'Lunch with Maya', date: '2026-12-20', start: '12:30', end: '13:30', tone: 'amber' },
  { id: 'evt-gym', title: 'Gym', date: '2026-12-20', start: '18:00', end: '19:00', tone: 'rose' },
  { id: 'evt-standup', title: 'Team standup', date: '2026-12-21', start: '09:00', end: '09:30', tone: 'violet' },
  { id: 'evt-rollout', title: 'Skydive rollout', date: '2026-12-22', start: '10:00', end: '11:30', tone: 'mint' },
  { id: 'evt-demo', title: 'Community demo', date: '2026-12-28', start: '16:00', end: '17:00', tone: 'sky' },
];

const TONES: EventTone[] = ['sky', 'mint', 'amber', 'rose', 'violet'];

function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function toYmd(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function validDate(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const d = parseYmd(ymd);
  return !Number.isNaN(d.getTime()) && toYmd(d) === ymd;
}

function validTime(value: string): boolean {
  const match = value.match(/^(\d{2}):(\d{2})$/);
  if (!match) return false;
  const h = Number(match[1]);
  const m = Number(match[2]);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

function monthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date(year, month, 1));
}

function dayLabel(ymd: string): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(parseYmd(ymd));
}

export function CalendarApp() {
  const [cursor, setCursor] = useState({ year: 2026, month: 11 });
  const [events, setEvents] = useState<CalEvent[]>(INITIAL_EVENTS);
  const [form, setForm] = useState<EventForm | null>(null);

  const first = new Date(cursor.year, cursor.month, 1);
  const gridStart = new Date(cursor.year, cursor.month, 1 - first.getDay());
  const days = Array.from({ length: 42 }, (_, i) => {
    const date = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    return { date, ymd: toYmd(date) };
  });
  const todayEvents = events.filter((event) => event.date === DEMO_TODAY).sort((a, b) => a.start.localeCompare(b.start));

  const shiftMonth = (delta: number) => {
    setCursor((current) => {
      const next = new Date(current.year, current.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const goToday = () => setCursor({ year: 2026, month: 11 });

  const openAdd = (date: string) => {
    if (!form) {
      setForm({ editingId: null, title: '', date, time: '10:00', end: '11:00', tone: 'sky', error: '' });
    }
  };

  const openEdit = (event: CalEvent) => {
    setForm({
      editingId: event.id,
      title: event.title,
      date: event.date,
      time: event.start,
      end: event.end,
      tone: event.tone,
      error: '',
    });
  };

  const closeForm = () => setForm(null);

  const saveForm = () => {
    if (!form) return;
    const title = form.title.trim() || 'New event';
    if (!validDate(form.date)) {
      setForm({ ...form, error: 'Use a real date in YYYY-MM-DD format, for example 2026-12-22.' });
      return;
    }
    if (!validTime(form.time) || !validTime(form.end)) {
      setForm({ ...form, error: 'Use 24-hour times in HH:MM format, for example 10:00 and 11:00.' });
      return;
    }
    if (form.end <= form.time) {
      setForm({ ...form, error: 'The end time must be later than the start time.' });
      return;
    }
    if (form.editingId) {
      setEvents((current) =>
        current.map((event) =>
          event.id === form.editingId ? { ...event, title, date: form.date, start: form.time, end: form.end, tone: form.tone } : event,
        ),
      );
    } else {
      setEvents((current) => [
        ...current,
        { id: `evt-${Date.now()}`, title, date: form.date, start: form.time, end: form.end, tone: form.tone },
      ]);
    }
    setForm(null);
  };

  const deleteEvent = () => {
    if (!form?.editingId) return;
    setEvents((current) => current.filter((event) => event.id !== form.editingId));
    setForm(null);
  };

  return (
    <div className="calendar-app">
      <header className="cal-head">
        <div className="cal-title">
          <span className="cal-mark">
            <CalendarDays size={18} strokeWidth={2.1} />
          </span>
          <div>
            <strong>Calendar</strong>
            <span>Demo workspace · Dec 20, 2026</span>
          </div>
        </div>
        <div className="cal-controls">
          <button
            type="button"
            className="icon-button"
            data-agent="calendar.prev"
            data-agent-name="Previous month"
            data-agent-role="button"
            data-agent-app="calendar"
            aria-label="Previous month"
            title="Previous month"
            onClick={() => shiftMonth(-1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="ghost-button"
            data-agent="calendar.today"
            data-agent-name="Today"
            data-agent-role="button"
            data-agent-app="calendar"
            onClick={goToday}
          >
            Today
          </button>
          <button
            type="button"
            className="icon-button"
            data-agent="calendar.next"
            data-agent-name="Next month"
            data-agent-role="button"
            data-agent-app="calendar"
            aria-label="Next month"
            title="Next month"
            onClick={() => shiftMonth(1)}
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            className="solid-button small"
            data-agent="calendar.add"
            data-agent-name="New event"
            data-agent-role="button"
            data-agent-app="calendar"
            onClick={() => openAdd(DEMO_TODAY)}
          >
            <Plus size={15} strokeWidth={2.5} /> New event
          </button>
        </div>
      </header>

      <div className="cal-layout">
        <section className="cal-month">
          <div className="cal-month-label">
            <h3>{monthLabel(cursor.year, cursor.month)}</h3>
            <span>Click a day to add an event</span>
          </div>
          <div className="cal-weekdays">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="cal-grid">
            {days.map(({ date, ymd }) => {
              const dayEvents = events.filter((event) => event.date === ymd).sort((a, b) => a.start.localeCompare(b.start));
              const inMonth = date.getMonth() === cursor.month;
              const isToday = ymd === DEMO_TODAY;
              const fullLabel = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(date);
              return (
                <div
                  key={ymd}
                  className={`cal-cell ${inMonth ? '' : 'muted'} ${isToday ? 'today' : ''}`}
                  data-agent={`calendar.day.${ymd}`}
                  data-agent-name={`${fullLabel}${isToday ? ' (today)' : ''}`}
                  data-agent-role="button"
                  data-agent-app="calendar"
                  role="button"
                  tabIndex={0}
                  onClick={() => openAdd(ymd)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      openAdd(ymd);
                    }
                  }}
                >
                  <span className="cal-day-num">{date.getDate()}</span>
                  <div className="cal-chips">
                    {dayEvents.slice(0, 2).map((event) => (
                      <button
                        key={event.id}
                        type="button"
                        className={`cal-chip tone-${event.tone}`}
                        onClick={(clickEvent) => {
                          clickEvent.stopPropagation();
                          openEdit(event);
                        }}
                      >
                        <span>{event.start}</span> {event.title}
                      </button>
                    ))}
                    {dayEvents.length > 2 && <span className="cal-more">+{dayEvents.length - 2} more</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <aside className="cal-agenda">
          <div className="cal-agenda-head">
            <span className="cal-agenda-day">20</span>
            <div>
              <strong>Sunday</strong>
              <span>December 2026</span>
            </div>
          </div>
          <p className="cal-agenda-label">Today · {todayEvents.length} events</p>
          <div className="cal-agenda-list">
            {todayEvents.map((event) => (
              <button key={event.id} type="button" className={`cal-agenda-event tone-${event.tone}`} onClick={() => openEdit(event)}>
                <span className="cal-agenda-bar" />
                <span className="cal-agenda-time">
                  <Clock size={12} /> {event.start} – {event.end}
                </span>
                <strong>{event.title}</strong>
              </button>
            ))}
          </div>
          <div className="cal-agenda-tip">
            <strong>Try this</strong>
            <p>“Plan a launch review on Dec 22 at 10:00 and add it to my calendar.”</p>
          </div>
        </aside>
      </div>

      {form && (
        <div
          className="cal-modal-backdrop"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) closeForm();
          }}
        >
          <div className="cal-modal" role="dialog" aria-modal="true" aria-label={form.editingId ? 'Edit event' : 'New event'}>
            <div className="cal-modal-head">
              <div>
                <span className="eyebrow">{form.editingId ? 'Edit event' : 'New event'}</span>
                <h3>{form.editingId ? 'Update this event' : 'Add to your calendar'}</h3>
              </div>
              <button type="button" className="icon-button" aria-label="Close event editor" onClick={closeForm}>
                <X size={16} />
              </button>
            </div>

            <div className="cal-modal-body">
              <label className="field">
                <span>Title</span>
                <input
                  data-agent="calendar.event.title"
                  data-agent-name="Event title"
                  data-agent-role="textbox"
                  data-agent-app="calendar"
                  value={form.title}
                  placeholder="What is happening?"
                  autoFocus
                  onChange={(event) => setForm({ ...form, title: event.target.value, error: '' })}
                />
              </label>
              <label className="field">
                <span>Date</span>
                <input
                  data-agent="calendar.event.date"
                  data-agent-name="Event date"
                  data-agent-role="textbox"
                  data-agent-app="calendar"
                  value={form.date}
                  placeholder="YYYY-MM-DD"
                  spellCheck={false}
                  onChange={(event) => setForm({ ...form, date: event.target.value, error: '' })}
                />
              </label>
              <div className="field-row">
                <label className="field">
                  <span>Starts</span>
                  <input
                    data-agent="calendar.event.time"
                    data-agent-name="Start time"
                    data-agent-role="textbox"
                    data-agent-app="calendar"
                    value={form.time}
                    placeholder="HH:MM"
                    spellCheck={false}
                    onChange={(event) => setForm({ ...form, time: event.target.value, error: '' })}
                  />
                </label>
                <label className="field">
                  <span>Ends</span>
                  <input
                    data-agent="calendar.event.end"
                    data-agent-name="End time"
                    data-agent-role="textbox"
                    data-agent-app="calendar"
                    value={form.end}
                    placeholder="HH:MM"
                    spellCheck={false}
                    onChange={(event) => setForm({ ...form, end: event.target.value, error: '' })}
                  />
                </label>
              </div>
              <div className="cal-tone-row">
                <span>Color</span>
                <div>
                  {TONES.map((tone) => (
                    <button
                      key={tone}
                      type="button"
                      className={`cal-tone tone-${tone} ${form.tone === tone ? 'active' : ''}`}
                      aria-label={`${tone} color`}
                      title={`${tone} color`}
                      onClick={() => setForm({ ...form, tone })}
                    />
                  ))}
                </div>
              </div>
              {form.error && <p className="form-error">{form.error}</p>}
              {form.date && validDate(form.date) && <p className="cal-preview">Will be saved on {dayLabel(form.date)}, {form.time || '—'}–{form.end || '—'}</p>}
            </div>

            <div className="cal-modal-foot">
              {form.editingId && (
                <button
                  type="button"
                  className="ghost-button danger"
                  data-agent="calendar.event.delete"
                  data-agent-name="Delete event"
                  data-agent-role="button"
                  data-agent-app="calendar"
                  data-risk="true"
                  onClick={deleteEvent}
                >
                  <Trash2 size={14} /> Delete
                </button>
              )}
              <span className="spacer" />
              <button
                type="button"
                className="ghost-button"
                data-agent="calendar.event.cancel"
                data-agent-name="Cancel"
                data-agent-role="button"
                data-agent-app="calendar"
                onClick={closeForm}
              >
                Cancel
              </button>
              <button
                type="button"
                className="solid-button"
                data-agent="calendar.event.save"
                data-agent-name="Save event"
                data-agent-role="button"
                data-agent-app="calendar"
                onClick={saveForm}
              >
                Save event
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
