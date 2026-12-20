export type AppMode = 'demo' | 'desktop';
export type ActionSpeed = 'deliberate' | 'balanced' | 'fast';
export type ModelSpeed = 'default' | 'fastest';
export type Accent = 'sky' | 'mint' | 'amber' | 'rose';
export type PanelTheme = 'midnight' | 'graphite' | 'daylight';
export type ShortcutId = 'ctrl+space' | 'alt+space' | 'ctrl+shift+space' | 'meta+shift+space' | 'meta+space';

export interface Settings {
  shortcut: ShortcutId;
  actionSpeed: ActionSpeed;
  modelSpeed: ModelSpeed;
  customInstructions: string;
  voiceReplies: boolean;
  keepFocus: boolean;
  accent: Accent;
  panelTheme: PanelTheme;
}

export const DEFAULT_SETTINGS: Settings = {
  shortcut: 'ctrl+space',
  actionSpeed: 'balanced',
  modelSpeed: 'default',
  customInstructions: '',
  voiceReplies: true,
  keepFocus: false,
  accent: 'sky',
  panelTheme: 'midnight',
};

export const SHORTCUT_OPTIONS: { id: ShortcutId; label: string }[] = [
  { id: 'ctrl+space', label: 'Ctrl + Space' },
  { id: 'alt+space', label: 'Alt + Space' },
  { id: 'ctrl+shift+space', label: 'Ctrl + Shift + Space' },
  { id: 'meta+shift+space', label: '⌘ + Shift + Space' },
  { id: 'meta+space', label: '⌘ + Space' },
];

/** A computer action. Coordinates are normalized 0..1000 relative to the screen. */
export interface AgentAction {
  type: string;
  x?: number;
  y?: number;
  button?: 'left' | 'right';
  clicks?: 1 | 2;
  target?: string;
  review?: boolean;
  description?: string;
  text?: string;
  combo?: string;
  deltaX?: number;
  deltaY?: number;
  fromX?: number;
  fromY?: number;
  toX?: number;
  toY?: number;
  ms?: number;
  speed?: ActionSpeed;
}

export type OverlayKind = 'box' | 'circle' | 'arrow' | 'text' | 'freehand';

export interface AgentOverlay {
  id?: string;
  kind: OverlayKind;
  x: number;
  y: number;
  w?: number;
  h?: number;
  toX?: number;
  toY?: number;
  text?: string;
  points?: { x: number; y: number }[];
  color?: string;
}

export interface AgentElement {
  id: string;
  name: string;
  role: string;
  app?: string;
  text?: string;
  value?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  risk?: boolean;
  clicks?: number;
}

export interface PlanResponse {
  say: string;
  actions: AgentAction[];
  overlays: AgentOverlay[];
  clearOverlays: boolean;
  done: boolean;
  source: 'openai' | 'local-demo';
}

export interface HistoryEntry {
  role: 'user' | 'assistant' | 'note';
  text: string;
}

export interface ScreenSnapshot {
  mode: AppMode;
  focusedApp?: string;
  summary?: unknown;
  elements?: AgentElement[];
  image?: string;
  width?: number;
  height?: number;
}

export interface PlanRequest {
  goal: string;
  instructions: string[];
  history: HistoryEntry[];
  screen: ScreenSnapshot;
  settings: Settings;
}

export interface HealthResponse {
  ok: boolean;
  planner: 'openai' | 'demo';
  model: string;
  fastModel: string | null;
  version: string;
}

export interface BridgeHealth {
  ok: boolean;
  version?: string;
  platform?: string;
  screen?: { width: number; height: number };
  error?: string;
  message?: string;
}

export interface BridgeScreen {
  image: string;
  width: number;
  height: number;
  cursorX?: number;
  cursorY?: number;
}

export type AgentPhase = 'idle' | 'thinking' | 'acting' | 'review' | 'paused' | 'done' | 'error';

export interface PendingReview {
  title: string;
  detail: string;
  kind: string;
  target?: string;
}

export interface LogEntry {
  id: string;
  kind: 'user' | 'agent' | 'action' | 'system' | 'error';
  text: string;
}

export interface Usage {
  tasks: number;
  steps: number;
  seconds: number;
}
