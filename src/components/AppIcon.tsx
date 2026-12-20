import { CalendarDays, FolderClosed, Globe2, Mail, NotebookPen, Settings2, Table2 } from 'lucide-react';

export type AppId = 'notes' | 'files' | 'browser' | 'sheets' | 'calendar' | 'mail' | 'settings';

export const APP_META: Record<AppId, { label: string; short: string; color: string; ink: string }> = {
  notes: { label: 'Notes', short: 'Notes', color: 'linear-gradient(160deg, #FFE08A, #F6B93B)', ink: '#4A3100' },
  files: { label: 'Files', short: 'Files', color: 'linear-gradient(160deg, #86CCFF, #3D8BFF)', ink: '#FFFFFF' },
  browser: { label: 'Browser', short: 'Browser', color: 'linear-gradient(160deg, #73F4E5, #21B8C9)', ink: '#05333A' },
  sheets: { label: 'Sheets', short: 'Sheets', color: 'linear-gradient(160deg, #8CEBA9, #22B36B)', ink: '#04351D' },
  calendar: { label: 'Calendar', short: 'Calendar', color: 'linear-gradient(160deg, #FF8B84, #EE4A4A)', ink: '#FFFFFF' },
  mail: { label: 'Mail', short: 'Mail', color: 'linear-gradient(160deg, #8FB4FF, #4967EE)', ink: '#FFFFFF' },
  settings: { label: 'Settings', short: 'Settings', color: 'linear-gradient(160deg, #D7DEEA, #9CA8BC)', ink: '#1C2637' },
};

const ICONS = {
  notes: NotebookPen,
  files: FolderClosed,
  browser: Globe2,
  sheets: Table2,
  calendar: CalendarDays,
  mail: Mail,
  settings: Settings2,
};

export function AppIcon({ app, size = 42 }: { app: AppId; size?: number }) {
  const meta = APP_META[app];
  if (app === 'calendar') {
    return (
      <span
        className="app-icon app-icon-calendar"
        style={{ width: size, height: size, borderRadius: Math.round(size * 0.26) }}
        aria-hidden="true"
      >
        <span className="app-icon-cal-top">DEC</span>
        <span className="app-icon-cal-day">20</span>
      </span>
    );
  }
  const Icon = ICONS[app];
  return (
    <span
      className="app-icon"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.26),
        background: meta.color,
        color: meta.ink,
      }}
      aria-hidden="true"
    >
      <Icon size={Math.round(size * 0.55)} strokeWidth={2.1} />
    </span>
  );
}

export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="brand-mark">
      <defs>
        <linearGradient id="brand-grad" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="#5CEBFF" />
          <stop offset="0.55" stopColor="#4E8CFF" />
          <stop offset="1" stopColor="#4A43DB" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill="#0A1628" />
      <rect x="0.75" y="0.75" width="62.5" height="62.5" rx="16.25" fill="none" stroke="#ffffff" strokeOpacity="0.16" strokeWidth="1.5" />
      <path d="M10 32.5 54 13 43.5 53 32 38.5 10 32.5Z" fill="url(#brand-grad)" />
      <path d="M32 38.5 54 13 27.5 27.5 32 38.5Z" fill="#ffffff" fillOpacity="0.94" />
      <path d="M32 38.5 27.5 27.5 43.5 53 32 38.5Z" fill="#081323" fillOpacity="0.32" />
    </svg>
  );
}
