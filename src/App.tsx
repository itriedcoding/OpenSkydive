import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CircleAlert,
  Eye,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { TopBar } from './components/TopBar';
import { OverlayPanel, type Notice } from './components/OverlayPanel';
import { SettingsDialog } from './components/SettingsDialog';
import { BrandMark } from './components/AppIcon';
import { OverlayLayer } from './components/OverlayLayer';
import { DemoDesktop, type DemoDesktopHandle } from './demo/DemoDesktop';
import { useSpeechInput } from './useVoice';
import {
  ApiError,
  getBridgeHealth,
  getBridgeScreen,
  getHealth,
  planStep,
  sendBridgeAction,
} from './api';
import {
  DEFAULT_SETTINGS,
  SHORTCUT_OPTIONS,
  type ActionSpeed,
  type AgentAction,
  type AgentOverlay,
  type AgentPhase,
  type AppMode,
  type BridgeHealth,
  type BridgeScreen,
  type HealthResponse,
  type HistoryEntry,
  type LogEntry,
  type PendingReview,
  type PlanResponse,
  type ScreenSnapshot,
  type Settings,
  type Usage,
} from './types';

const KEYS = {
  settings: 'openskydive.settings.v1',
  memory: 'openskydive.memory.v1',
  usage: 'openskydive.usage.v1',
};

const MAX_STEPS = 20;
const MIRROR_PAD_X = 56;
const MIRROR_PAD_Y = 116;
const MOVE_MS: Record<ActionSpeed, number> = { deliberate: 560, balanced: 290, fast: 120 };
const DEMO_SUGGESTIONS = [
  'Take a note called Launch day',
  'Plan a launch review on Dec 22 at 10:00 and add it to my calendar',
  'Where do I add a new note?',
  'Send an email to Maya about the launch saying we go live at 10',
];
const DESKTOP_SUGGESTIONS = [
  "What's on my screen right now?",
  'Open my calendar and add a meeting tomorrow at 10:00',
  'Find where I can change the overlay background color',
];

const TARGET_LABELS: Record<string, string> = {
  'dock.notes': 'Notes',
  'dock.files': 'Files',
  'dock.browser': 'Browser',
  'dock.sheets': 'Sheets',
  'dock.calendar': 'Calendar',
  'dock.mail': 'Mail',
  'notes.new': 'New note',
  'notes.title': 'Note title',
  'notes.body': 'Note body',
  'notes.delete': 'Delete note',
  'files.delete': 'Delete selected item',
  'files.save': 'Save file',
  'files.editor': 'File editor',
  'files.newFile': 'New file',
  'files.newFolder': 'New folder',
  'browser.address': 'Address bar',
  'browser.go': 'Go',
  'calendar.add': 'New event',
  'calendar.event.title': 'Event title',
  'calendar.event.date': 'Event date',
  'calendar.event.time': 'Start time',
  'calendar.event.end': 'End time',
  'calendar.event.save': 'Save event',
  'calendar.event.cancel': 'Cancel',
  'calendar.event.delete': 'Delete event',
  'mail.compose': 'Compose',
  'mail.compose.to': 'Recipient',
  'mail.compose.subject': 'Subject',
  'mail.compose.body': 'Message body',
  'mail.compose.send': 'Send email',
  'mail.compose.close': 'Close composer',
};

/* ------------------------------------------------------------------ */
/* Local persistence                                                   */
/* ------------------------------------------------------------------ */

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function loadSettings(): Settings {
  const raw = readStorage<Partial<Settings> | null>(KEYS.settings, null);
  const merged: Settings = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
  if (!SHORTCUT_OPTIONS.some((option) => option.id === merged.shortcut)) merged.shortcut = DEFAULT_SETTINGS.shortcut;
  if (!['deliberate', 'balanced', 'fast'].includes(merged.actionSpeed)) merged.actionSpeed = DEFAULT_SETTINGS.actionSpeed;
  if (!['default', 'fastest'].includes(merged.modelSpeed)) merged.modelSpeed = DEFAULT_SETTINGS.modelSpeed;
  if (!['sky', 'mint', 'amber', 'rose'].includes(merged.accent)) merged.accent = DEFAULT_SETTINGS.accent;
  if (!['midnight', 'graphite', 'daylight'].includes(merged.panelTheme)) merged.panelTheme = DEFAULT_SETTINGS.panelTheme;
  if (typeof merged.customInstructions !== 'string') merged.customInstructions = '';
  merged.customInstructions = merged.customInstructions.slice(0, 2000);
  merged.voiceReplies = merged.voiceReplies !== false;
  merged.keepFocus = merged.keepFocus === true;
  return merged;
}

interface MemoryFile {
  logs: LogEntry[];
  history: HistoryEntry[];
}

function loadMemory(): MemoryFile {
  const raw = readStorage<Partial<MemoryFile> | null>(KEYS.memory, null);
  const validLogs = Array.isArray(raw?.logs)
    ? raw.logs
        .filter(
          (entry): entry is LogEntry =>
            Boolean(entry) &&
            typeof entry.id === 'string' &&
            typeof entry.text === 'string' &&
            ['user', 'agent', 'action', 'system', 'error'].includes(entry.kind),
        )
        .slice(-30)
    : [];
  const validHistory = Array.isArray(raw?.history)
    ? raw.history
        .filter(
          (entry): entry is HistoryEntry =>
            Boolean(entry) && typeof entry.text === 'string' && ['user', 'assistant', 'note'].includes(entry.role),
        )
        .slice(-30)
    : [];
  return { logs: validLogs, history: validHistory };
}

function loadUsage(): Usage {
  const raw = readStorage<Partial<Usage> | null>(KEYS.usage, null);
  const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.round(value) : 0);
  return {
    tasks: number(raw?.tasks),
    steps: number(raw?.steps),
    seconds: number(raw?.seconds),
  };
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) return !['button', 'checkbox', 'radio', 'submit', 'range'].includes(target.type);
  return false;
}

function matchesShortcut(event: KeyboardEvent, shortcut: string): boolean {
  if (event.code !== 'Space') return false;
  const parts = shortcut.split('+');
  return (
    event.ctrlKey === parts.includes('ctrl') &&
    event.altKey === parts.includes('alt') &&
    event.metaKey === parts.includes('meta') &&
    event.shiftKey === parts.includes('shift')
  );
}

function shortcutLabel(shortcut: Settings['shortcut']): string {
  return SHORTCUT_OPTIONS.find((option) => option.id === shortcut)?.label.replace(/\s+/g, ' ') || 'Ctrl + Space';
}

function friendlyTarget(id: string): string {
  if (TARGET_LABELS[id]) return TARGET_LABELS[id];
  if (id.startsWith('notes.list.')) return 'Open note';
  if (id.startsWith('files.item.')) return 'File item';
  if (id.startsWith('sheets.cell.')) return `Cell ${id.split('.').pop()}`;
  if (id.startsWith('calendar.day.')) return 'Calendar day';
  if (id.startsWith('mail.message.')) return 'Message';
  if (id.startsWith('browser.')) return id.split('.').slice(1).join(' ');
  return id.replace(/\./g, ' › ');
}

function actionLabel(action: AgentAction): string {
  switch (action.type) {
    case 'click':
      return action.target ? `Click: ${friendlyTarget(action.target)}` : 'Click on the screen';
    case 'type':
      return `Type ${String(action.text ?? '').length} characters`;
    case 'key':
      return `Press ${action.combo || 'a key'}`;
    case 'scroll':
      return 'Scroll';
    case 'drag':
      return 'Drag';
    case 'move':
      return 'Move the pointer';
    case 'wait':
      return `Wait ${action.ms ?? 0} ms`;
    default:
      return 'Run a step';
  }
}

function historyAction(action: AgentAction): string {
  switch (action.type) {
    case 'click':
      return action.target ? `click ${action.target}` : `click at ${Math.round(action.x ?? 0)}, ${Math.round(action.y ?? 0)}`;
    case 'type':
      return `type text (${String(action.text ?? '').length} chars)`;
    case 'key':
      return `press ${action.combo || 'key'}`;
    case 'scroll':
      return 'scroll';
    case 'drag':
      return 'drag';
    case 'move':
      return 'move pointer';
    case 'wait':
      return `wait ${action.ms ?? 0}ms`;
    default:
      return action.type;
  }
}

function defaultRiskTitle(action: AgentAction, elementId?: string): string {
  if (action.description) return action.description;
  switch (elementId) {
    case 'mail.compose.send':
      return 'Send this email?';
    case 'files.delete':
      return 'Delete this file?';
    case 'notes.delete':
      return 'Delete this note?';
    case 'calendar.event.delete':
      return 'Delete this event?';
    default:
      if (elementId) return `Approve “${friendlyTarget(elementId)}”?`;
      return 'Approve this step?';
  }
}

function riskDetailFor(action: AgentAction, elementId: string | undefined, snapshot: ScreenSnapshot): string {
  if (elementId === 'mail.compose.send' && snapshot.elements?.length) {
    const read = (id: string) => snapshot.elements?.find((element) => element.id === id)?.value?.trim() || '';
    const to = read('mail.compose.to');
    const subject = read('mail.compose.subject');
    const body = read('mail.compose.body').replace(/\s+/g, ' ').trim();
    const lines = [`To: ${to || 'the recipient'}`, `Subject: ${subject || '(no subject)'}`];
    if (body) lines.push(`Message: ${body.length > 150 ? `${body.slice(0, 147).trimEnd()}…` : body}`);
    return lines.join('\n');
  }
  return defaultRiskDetail(elementId);
}

function defaultRiskDetail(elementId?: string): string {
  switch (elementId) {
    case 'mail.compose.send':
      return 'OpenSkydive will send the draft in the Mail window. Check the recipient, subject, and message before you approve.';
    case 'files.delete':
      return 'The selected item will be removed from the Files window in the demo workspace. You cannot undo this in the demo.';
    case 'notes.delete':
      return 'The open note will be deleted from the Notes window in the demo workspace.';
    case 'calendar.event.delete':
      return 'The event will be removed from the calendar.';
    default:
      return 'This step can send, delete, or share something. Approve it only if you agree with what it will do.';
  }
}

/* ------------------------------------------------------------------ */
/* App                                                                 */
/* ------------------------------------------------------------------ */

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState('');
  const [appMode, setAppMode] = useState<AppMode>('demo');
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelX, setPanelX] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [phase, setPhase] = useState<AgentPhase>('idle');
  const [logs, setLogs] = useState<LogEntry[]>(() => loadMemory().logs);
  const [currentSay, setCurrentSay] = useState('');
  const [saySource, setSaySource] = useState<'openai' | 'local-demo' | null>(null);
  const [overlays, setOverlays] = useState<AgentOverlay[]>([]);
  const [pendingReview, setPendingReview] = useState<PendingReview | null>(null);
  const [pausedReason, setPausedReason] = useState<'takeover' | 'user' | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [stepCount, setStepCount] = useState(0);
  const [usage, setUsage] = useState<Usage>(loadUsage);

  const [input, setInput] = useState('');
  const [voiceMode, setVoiceMode] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceInterim, setVoiceInterim] = useState('');

  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealth | null>(null);
  const [bridgeChecking, setBridgeChecking] = useState(false);
  const [bridgeScreen, setBridgeScreen] = useState<BridgeScreen | null>(null);
  const [bridgeError, setBridgeError] = useState('');
  const [mirrorSize, setMirrorSize] = useState({ width: 0, height: 0 });

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const appModeRef = useRef(appMode);
  appModeRef.current = appMode;
  const phaseRef = useRef<AgentPhase>('idle');
  const logsRef = useRef(logs);
  logsRef.current = logs;
  const healthRef = useRef<HealthResponse | null>(health);
  healthRef.current = health;
  const healthErrorRef = useRef(healthError);
  healthErrorRef.current = healthError;
  const bridgeHealthRef = useRef<BridgeHealth | null>(bridgeHealth);
  bridgeHealthRef.current = bridgeHealth;
  const bridgeScreenRef = useRef<BridgeScreen | null>(bridgeScreen);
  bridgeScreenRef.current = bridgeScreen;
  const voiceModeRef = useRef(voiceMode);
  voiceModeRef.current = voiceMode;
  const panelOpenRef = useRef(panelOpen);
  panelOpenRef.current = panelOpen;
  const historyRef = useRef<HistoryEntry[]>(loadMemory().history);

  const demoRef = useRef<DemoDesktopHandle>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mirrorStageRef = useRef<HTMLDivElement>(null);
  const realCursorRef = useRef<HTMLDivElement>(null);
  const realCursorPosRef = useRef({ x: 520, y: 500 });
  const realMoveRef = useRef<Promise<void>>(Promise.resolve());
  const runningRef = useRef(false);
  const stopRef = useRef(false);
  const pausedRef = useRef(false);
  const pauseReasonRef = useRef<'takeover' | 'user' | null>(null);
  const resumeWaitersRef = useRef<(() => void)[]>([]);
  const reviewWaitersRef = useRef<((approve: boolean) => void)[]>([]);
  const queueRef = useRef<string[]>([]);
  const goalRef = useRef('');
  const overlayCounterRef = useRef(0);
  const noticeTimerRef = useRef<number | null>(null);
  const planAbortRef = useRef<AbortController | null>(null);
  const lastEscRef = useRef(0);

  const updatePhase = useCallback((next: AgentPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  /* ----------------------------- UI helpers ----------------------------- */

  const showNotice = (text: string, kind: Notice['kind'] = 'info') => {
    setNotice({ text, kind });
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), kind === 'error' ? 9000 : 5500);
  };

  const appendLog = (kind: LogEntry['kind'], text: string): LogEntry => {
    const entry: LogEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      kind,
      text,
    };
    setLogs((current) => [...current.slice(-29), entry]);
    return entry;
  };

  const addHistory = (entry: HistoryEntry) => {
    historyRef.current = [...historyRef.current.slice(-29), entry];
  };

  const persistMemory = () => {
    try {
      window.localStorage.setItem(
        KEYS.memory,
        JSON.stringify({ logs: logsRef.current.slice(-30), history: historyRef.current.slice(-30) }),
      );
    } catch {
      // Private browsing or a full quota must not break the agent loop.
    }
  };

  const stopSpeaking = () => {
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch {
      // Speech synthesis is optional.
    }
  };

  const speak = (text: string) => {
    if (!voiceModeRef.current || !settingsRef.current.voiceReplies || !text.trim()) return;
    try {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text.slice(0, 500));
      utterance.lang = 'en-US';
      utterance.rate = 1.04;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Spoken replies are nice to have; text still works.
    }
  };

  /* ----------------------------- Health API ----------------------------- */

  const loadHealth = useCallback(async () => {
    try {
      const next = await getHealth();
      setHealth(next);
      setHealthError('');
    } catch (error) {
      setHealth(null);
      setHealthError(error instanceof Error ? error.message : 'The API server is not reachable.');
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  /* ----------------------------- Desktop bridge ----------------------------- */

  const checkDesktop = useCallback(async () => {
    setBridgeChecking(true);
    setBridgeError('');
    const nextHealth = await getBridgeHealth();
    setBridgeHealth(nextHealth);
    if (nextHealth.ok) {
      try {
        const screen = await getBridgeScreen();
        setBridgeScreen(screen);
        setBridgeError('');
      } catch (error) {
        setBridgeScreen(null);
        setBridgeError(error instanceof Error ? error.message : 'Could not capture the screen.');
      }
    } else {
      setBridgeScreen(null);
      setBridgeError(nextHealth.message || 'Start the bridge with: npm run bridge');
    }
    setBridgeChecking(false);
    void loadHealth();
  }, [loadHealth]);

  const bridgeOk = Boolean(bridgeHealth?.ok);
  const plannerOk = Boolean(health && !healthError && health.planner === 'openai');
  const desktopReady = appMode === 'desktop' && bridgeOk && plannerOk && Boolean(bridgeScreen);

  useEffect(() => {
    if (appMode !== 'desktop' || !bridgeOk) return;
    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      if (['thinking', 'acting', 'review', 'paused'].includes(phaseRef.current)) return;
      try {
        const screen = await getBridgeScreen();
        if (!cancelled) {
          setBridgeScreen(screen);
          setBridgeError('');
        }
      } catch (error) {
        if (!cancelled) setBridgeError(error instanceof Error ? error.message : 'The live view stopped. Press Retry.');
      }
    };
    const timer = window.setInterval(() => void tick(), 1000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [appMode, bridgeOk]);

  useEffect(() => {
    if (!desktopReady || !bridgeScreen) return;
    const stage = mirrorStageRef.current;
    if (!stage) return;
    const update = () => {
      const availableWidth = Math.max(280, stage.clientWidth - MIRROR_PAD_X);
      const availableHeight = Math.max(180, stage.clientHeight - MIRROR_PAD_Y);
      const scale = Math.min(availableWidth / bridgeScreen.width, availableHeight / bridgeScreen.height);
      setMirrorSize({
        width: Math.max(1, Math.floor(bridgeScreen.width * scale)),
        height: Math.max(1, Math.floor(bridgeScreen.height * scale)),
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [desktopReady, bridgeScreen?.width, bridgeScreen?.height, appMode]);

  /* ----------------------------- Voice input ----------------------------- */

  const handleVoiceError = (message: string) => {
    showNotice(message, 'warn');
    if (voiceModeRef.current) {
      setVoiceMode(false);
      setMutedState(false);
      setVoiceInterim('');
    }
  };

  const setMutedState = (muted: boolean) => setVoiceMuted(muted);

  const handleVoiceFinal = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    if (runningRef.current && /^(stop|cancel|abort|stop now|stop the task)$/i.test(clean)) {
      appendLog('user', clean);
      stopAgent();
      return;
    }
    startNewTask(clean);
  };

  const { listening: voiceListening, supported: voiceSupported } = useSpeechInput(
    voiceMode && panelOpen && !voiceMuted,
    handleVoiceFinal,
    (text) => setVoiceInterim(text),
    handleVoiceError,
  );

  /* ----------------------------- Persistence ----------------------------- */

  useEffect(() => {
    try {
      window.localStorage.setItem(KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore storage failures.
    }
  }, [settings]);

  useEffect(() => {
    persistMemory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logs]);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEYS.usage, JSON.stringify(usage));
    } catch {
      // Ignore storage failures.
    }
  }, [usage]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      if (planAbortRef.current) planAbortRef.current.abort();
    };
  }, []);

  /* ----------------------------- Agent loop ----------------------------- */

  const waitForResume = () => new Promise<void>((resolve) => resumeWaitersRef.current.push(resolve));
  const waitForReview = () => new Promise<boolean>((resolve) => reviewWaitersRef.current.push(resolve));

  const pauseAgent = (reason: 'takeover' | 'user') => {
    if (!runningRef.current || stopRef.current || pausedRef.current) return;
    if (phaseRef.current === 'review') return;
    pausedRef.current = true;
    pauseReasonRef.current = reason;
    setPausedReason(reason);
    updatePhase('paused');
  };

  const resumeAgent = () => {
    if (!runningRef.current || !pausedRef.current) return;
    pausedRef.current = false;
    pauseReasonRef.current = null;
    setPausedReason(null);
    updatePhase('thinking');
    const waiters = resumeWaitersRef.current.splice(0);
    waiters.forEach((resolve) => resolve());
  };

  const stopAgent = () => {
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch {
      // Ignore speech shutdown errors.
    }
    if (!runningRef.current) return;
    stopRef.current = true;
    pausedRef.current = false;
    pauseReasonRef.current = null;
    reportAbort();
    const resumeWaiters = resumeWaitersRef.current.splice(0);
    resumeWaiters.forEach((resolve) => resolve());
    const reviewWaiters = reviewWaitersRef.current.splice(0);
    reviewWaiters.forEach((resolve) => resolve(false));
    setPendingReview(null);
    setPausedReason(null);
    setCurrentSay('Stopped. Give me a new instruction when you are ready.');
    setSaySource(null);
    appendLog('system', 'Stopped by you.');
  };

  const reportAbort = () => {
    try {
      planAbortRef.current?.abort();
    } catch {
      // Ignore a request that has already finished.
    }
  };

  const resolveReview = (approve: boolean) => {
    const waiters = reviewWaitersRef.current.splice(0);
    setPendingReview(null);
    if (approve) updatePhase('acting');
    else updatePhase(stopRef.current ? 'idle' : 'thinking');
    waiters.forEach((resolve) => resolve(approve));
  };

  const riskForAction = (action: AgentAction, snapshot: ScreenSnapshot): PendingReview | null => {
    let elementId: string | undefined;
    if (action.type === 'click' && snapshot.elements?.length) {
      const risky = snapshot.elements.filter((element) => element.risk);
      if (risky.length) {
        let match = action.target ? risky.find((element) => element.id === action.target) : undefined;
        if (!match) {
          const x = action.x ?? -1;
          const y = action.y ?? -1;
          match = risky.find(
            (element) =>
              x >= element.x - element.w / 2 - 18 &&
              x <= element.x + element.w / 2 + 18 &&
              y >= element.y - element.h / 2 - 18 &&
              y <= element.y + element.h / 2 + 18,
          );
        }
        if (match) elementId = match.id;
      }
    }
    if (!elementId && action.review !== true) return null;
    return {
      title: defaultRiskTitle(action, elementId),
      detail: riskDetailFor(action, elementId, snapshot),
      kind: action.type,
      target: elementId || action.target,
    };
  };

  const animateRealCursor = (x: number, y: number, duration: number): Promise<void> => {
    const run = async () => {
      const from = { ...realCursorPosRef.current };
      if (duration <= 0) {
        realCursorPosRef.current = { x, y };
        if (realCursorRef.current) {
          realCursorRef.current.style.left = `${x / 10}%`;
          realCursorRef.current.style.top = `${y / 10}%`;
        }
        return;
      }
      const start = performance.now();
      await new Promise<void>((resolve) => {
        const frame = (now: number) => {
          const t = clamp((now - start) / duration, 0, 1);
          const eased = 1 - Math.pow(1 - t, 3);
          const cx = from.x + (x - from.x) * eased;
          const cy = from.y + (y - from.y) * eased;
          realCursorPosRef.current = { x: cx, y: cy };
          if (realCursorRef.current) {
            realCursorRef.current.style.left = `${cx / 10}%`;
            realCursorRef.current.style.top = `${cy / 10}%`;
          }
          if (t < 1) window.requestAnimationFrame(frame);
          else resolve();
        };
        window.requestAnimationFrame(frame);
      });
    };
    realMoveRef.current = realMoveRef.current.then(run, run);
    return realMoveRef.current;
  };

  const executeAction = async (action: AgentAction): Promise<{ ok: boolean; message?: string }> => {
    const speed = settingsRef.current.actionSpeed;
    let result: { ok: boolean; message?: string };

    if (appModeRef.current === 'demo') {
      if (!demoRef.current) return { ok: false, message: 'The demo workspace is not ready yet.' };
      result = await demoRef.current.performAction({ ...action, speed }, speed);
    } else {
      const payload: AgentAction = { ...action, speed };
      delete payload.target;
      delete payload.review;
      delete payload.description;
      try {
        if (action.type === 'click' || action.type === 'scroll' || action.type === 'move') {
          await animateRealCursor(action.x ?? 500, action.y ?? 500, MOVE_MS[speed]);
        } else if (action.type === 'drag') {
          await animateRealCursor(action.fromX ?? action.x ?? 500, action.fromY ?? action.y ?? 500, MOVE_MS[speed]);
          await animateRealCursor(action.toX ?? action.fromX ?? 500, action.toY ?? action.fromY ?? 500, MOVE_MS[speed]);
        }
        const response = await sendBridgeAction(payload);
        result = { ok: response.ok, message: response.message };
      } catch (error) {
        result = { ok: false, message: error instanceof Error ? error.message : 'The desktop bridge did not answer.' };
      }
    }

    const label = actionLabel(action);
    if (!stopRef.current) {
      if (result.ok) appendLog('action', label);
      else appendLog('error', `${label} failed: ${result.message || 'unknown error'}`);
    }
    return result;
  };

  const runLoop = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    stopRef.current = false;
    pausedRef.current = false;
    pauseReasonRef.current = null;
    const taskStart = Date.now();
    let steps = 0;
    let finalPhase: AgentPhase = 'done';
    let reachedLimit = true;
    let endedByStop = false;

    updatePhase('thinking');
    setStepCount(0);
    setCurrentSay('');
    setOverlays([]);

    try {
      while (steps < MAX_STEPS) {
        if (stopRef.current) {
          finalPhase = 'idle';
          endedByStop = true;
          break;
        }
        if (pausedRef.current) {
          await waitForResume();
          if (stopRef.current) {
            finalPhase = 'idle';
            endedByStop = true;
            break;
          }
          updatePhase('thinking');
        }

        const goal = goalRef.current;
        const instructions = queueRef.current.splice(0);
        const historyForRequest = historyRef.current.slice(-26);

        let snapshot: ScreenSnapshot;
        if (appModeRef.current === 'demo') {
          if (!demoRef.current) throw new Error('The demo workspace is not ready yet. Try again in a moment.');
          snapshot = await demoRef.current.getSnapshot();
        } else {
          const screen = await getBridgeScreen();
          setBridgeScreen(screen);
          snapshot = {
            mode: 'desktop',
            width: screen.width,
            height: screen.height,
            image: screen.image,
            summary: {
              note: 'A live screenshot of the real desktop is attached. Use coordinates relative to the full screen, 0 to 1000.',
              screen: { width: screen.width, height: screen.height },
            },
          };
        }
        if (stopRef.current) {
          finalPhase = 'idle';
          endedByStop = true;
          break;
        }

        updatePhase('thinking');
        const controller = new AbortController();
        planAbortRef.current = controller;
        let plan: PlanResponse;
        try {
          plan = await planStep(
            {
              goal,
              instructions,
              history: historyForRequest,
              screen: snapshot,
              settings: settingsRef.current,
            },
            controller.signal,
          );
        } catch (error) {
          if (stopRef.current || (error instanceof DOMException && error.name === 'AbortError')) {
            finalPhase = 'idle';
            endedByStop = true;
            break;
          }
          throw error;
        } finally {
          planAbortRef.current = null;
        }
        if (stopRef.current) {
          finalPhase = 'idle';
          endedByStop = true;
          break;
        }

        setSaySource(plan.source);
        if (plan.clearOverlays) setOverlays([]);
        if (plan.overlays.length) {
          const prepared = plan.overlays.map((overlay) => ({
            ...overlay,
            id: overlay.id || `ov-${++overlayCounterRef.current}`,
          }));
          setOverlays((previous) => [...(plan.clearOverlays ? [] : previous), ...prepared].slice(-16));
        }
        if (plan.say) {
          setCurrentSay(plan.say);
          addHistory({ role: 'assistant', text: plan.say });
          speak(plan.say);
        }

        if (pausedRef.current) {
          await waitForResume();
          if (stopRef.current) {
            finalPhase = 'idle';
            endedByStop = true;
            break;
          }
        }

        let declined = false;
        let actionFailed = false;
        updatePhase('acting');

        for (const action of plan.actions) {
          if (stopRef.current) break;
          if (pausedRef.current) {
            await waitForResume();
            if (stopRef.current) break;
            updatePhase('acting');
          }

          const risk = riskForAction(action, snapshot);
          if (risk) {
            let review = risk;
            if (action.type === 'click' && appModeRef.current === 'demo' && demoRef.current) {
              try {
                const fresh = riskForAction(action, await demoRef.current.getSnapshot());
                if (fresh && fresh.detail !== risk.detail) review = fresh;
              } catch {
                // Keep the review built from the earlier snapshot.
              }
            }
            setPendingReview(review);
            updatePhase('review');
            addHistory({ role: 'note', text: `Waiting for review: ${review.title}` });
            const approved = await waitForReview();
            setPendingReview(null);
            if (stopRef.current) break;
            if (!approved) {
              addHistory({
                role: 'note',
                text: `User declined: ${review.title}. Do not repeat this action unless the user asks again.`,
              });
              appendLog('system', `Skipped: ${review.title}`);
              declined = true;
              updatePhase('thinking');
              break;
            }
            addHistory({ role: 'note', text: `User approved: ${review.title}` });
            updatePhase('acting');
          }

          const result = await executeAction(action);
          if (stopRef.current) break;
          addHistory({
            role: 'note',
            text: result.ok
              ? `Action completed: ${historyAction(action)}`
              : `Action failed: ${historyAction(action)}. ${result.message || 'The action did not run.'}`,
          });
          if (!result.ok) {
            actionFailed = true;
            break;
          }
        }

        steps += 1;
        setStepCount(steps);

        if (stopRef.current) {
          finalPhase = 'idle';
          endedByStop = true;
          break;
        }
        if (pausedRef.current) {
          await waitForResume();
          if (stopRef.current) {
            finalPhase = 'idle';
            endedByStop = true;
            break;
          }
        }
        if (plan.done && !declined && !actionFailed && queueRef.current.length === 0) {
          finalPhase = 'done';
          reachedLimit = false;
          break;
        }
      }

      if (steps >= MAX_STEPS && reachedLimit && !endedByStop) {
        finalPhase = 'done';
        const limitMessage = 'I reached the step limit for this task. Tell me to continue when you are ready.';
        setCurrentSay(limitMessage);
        addHistory({ role: 'assistant', text: limitMessage });
        appendLog('system', 'Step limit reached. Ask me to continue.');
      }
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Something went wrong while planning the task.';
      finalPhase = 'error';
      setCurrentSay(message);
      appendLog('error', message);
      showNotice(message, 'error');
      stopSpeaking();
    } finally {
      planAbortRef.current = null;
      runningRef.current = false;
      stopRef.current = false;
      pausedRef.current = false;
      pauseReasonRef.current = null;
      queueRef.current = [];
      setPausedReason(null);
      setPendingReview(null);
      updatePhase(finalPhase);
      const elapsed = Math.max(0, Math.round((Date.now() - taskStart) / 1000));
      if (steps > 0) {
        setUsage((previous) => ({
          tasks: previous.tasks + (endedByStop ? 0 : 1),
          steps: previous.steps + steps,
          seconds: previous.seconds + elapsed,
        }));
      }
      persistMemory();
    }
  };

  /* ----------------------------- Quick local commands ----------------------------- */

  const handleQuickCommand = (text: string): boolean => {
    const lower = text.toLowerCase();

    const clearOverlayCommand =
      /\b(?:clear|remove|hide|erase)\b[^.!?]*\b(?:overlay|overlays|drawings?|pointer|annotations?|shapes?)\b/i.test(text) ||
      /\bclear\b[^.!?]*\b(?:note|notes|screen|it)\b/i.test(text);

    if (clearOverlayCommand && !/\b(?:take|add|create|write|make)\b[^.!?]*\bnotes?\b/i.test(text)) {
      const hadOverlays = overlays.length > 0;
      setOverlays([]);
      const reply = hadOverlays ? 'Cleared the overlay.' : 'There is nothing drawn on the screen right now.';
      setCurrentSay(reply);
      setSaySource(null);
      appendLog('user', text);
      appendLog('agent', reply);
      addHistory({ role: 'assistant', text: reply });
      return true;
    }

    const styleCommand =
      /\b(?:overlay|panel|theme|background|text color|text colour|accent)\b/i.test(text) &&
      /\b(?:change|make|set|turn|use|switch|color|colour|style|tint)\b/i.test(text);
    if (styleCommand) {
      const patch: Partial<Settings> = {};
      let theme: Settings['panelTheme'] | null = null;
      const mentionsBackground = /\b(?:overlay|panel|theme|background|tone|style)\b/i.test(lower);
      const mentionsAccent = /\b(?:accent|pointer|drawing|highlight|text|color|colour)\b/i.test(lower);

      if (/\b(?:midnight|dark|black|navy|deep blue)\b/.test(lower)) theme = 'midnight';
      else if (/\b(?:graphite|slate|gray|grey|charcoal)\b/.test(lower)) theme = 'graphite';
      else if (/\b(?:daylight|light|white|cream|paper)\b/.test(lower)) theme = 'daylight';
      else if (/\b(?:background|panel|theme|overlay)\b/.test(lower) && /\bblue\b/.test(lower)) theme = 'midnight';

      const colorMatch = lower.match(/\b(sky|cyan|blue|mint|green|teal|amber|orange|yellow|gold|rose|pink|red)\b/);
      let accent: Settings['accent'] | null = null;
      if (colorMatch) {
        const word = colorMatch[1];
        if (word === 'sky' || word === 'cyan' || word === 'blue') accent = 'sky';
        else if (word === 'mint' || word === 'green' || word === 'teal') accent = 'mint';
        else if (word === 'amber' || word === 'orange' || word === 'yellow' || word === 'gold') accent = 'amber';
        else accent = 'rose';
      }

      if (theme && mentionsBackground) patch.panelTheme = theme;
      if (accent && (mentionsAccent || mentionsBackground)) patch.accent = accent;
      if (theme && /\btext\b/.test(lower) && !accent) patch.accent = theme === 'daylight' ? 'sky' : 'sky';

      if (patch.panelTheme || patch.accent) {
        setSettings((previous) => ({ ...previous, ...patch }));
        const parts: string[] = [];
        if (patch.panelTheme) parts.push(`${patch.panelTheme} panel`);
        if (patch.accent) parts.push(`${patch.accent} accent`);
        const reply = `Updated the overlay to the ${parts.join(' with a ')}.`;
        setCurrentSay(reply);
        setSaySource(null);
        appendLog('user', text);
        appendLog('agent', reply);
        addHistory({ role: 'assistant', text: reply });
        return true;
      }
    }

    return false;
  };

  /* ----------------------------- Task entry points ----------------------------- */

  const startNewTask = (raw: string) => {
    const text = raw.trim();
    if (!text) return;

    if (runningRef.current) {
      if (phaseRef.current === 'review') {
        showNotice('Approve or skip the review first, or press Stop.', 'warn');
        return;
      }
      queueRef.current.push(text);
      addHistory({ role: 'user', text });
      appendLog('user', text);
      setInput('');
      setVoiceInterim('');
      if (pausedRef.current) resumeAgent();
      showNotice('Added to the task. I will steer after this step.', 'info');
      return;
    }

    if (handleQuickCommand(text)) {
      setInput('');
      setVoiceInterim('');
      return;
    }

    if (appModeRef.current === 'desktop') {
      if (!healthRef.current || healthRef.current.planner !== 'openai') {
        showNotice(
          'Real desktop control needs an AI planner. Add OPENAI_API_KEY (or OPENAI_BASE_URL) to .env, restart the server, then reload.',
          'warn',
        );
        return;
      }
      if (!bridgeHealthRef.current?.ok) {
        showNotice('The desktop bridge is not connected. Run “npm run bridge”, then press Retry.', 'warn');
        return;
      }
    }

    setInput('');
    setVoiceInterim('');
    setSettingsOpen(false);
    historyRef.current = [...historyRef.current.slice(-6), { role: 'user', text }];
    goalRef.current = text;
    queueRef.current = [text];
    appendLog('user', text);
    void runLoop();
  };

  const submitComposer = () => {
    const text = input.trim();
    if (!text) return;
    startNewTask(text);
  };

  const handleSuggestion = (suggestion: string) => {
    startNewTask(suggestion);
  };

  const handleUserTakeover = () => {
    if (!runningRef.current || pausedRef.current || stopRef.current) return;
    if (phaseRef.current === 'review') return;
    pauseAgent('takeover');
  };

  const handleModeChange = (next: AppMode) => {
    if (next === appModeRef.current) return;
    if (runningRef.current) {
      showNotice('Stop the current task before switching workspace.', 'warn');
      return;
    }
    stopSpeaking();
    setAppMode(next);
    appModeRef.current = next;
    updatePhase('idle');
    setCurrentSay('');
    setSaySource(null);
    setOverlays([]);
    setPendingReview(null);
    setPausedReason(null);
    setVoiceInterim('');
    setStepCount(0);
    queueRef.current = [];
    if (next === 'desktop') void checkDesktop();
  };

  const toggleVoiceMode = (voice: boolean) => {
    if (voice === voiceModeRef.current) return;
    if (!voice) {
      setVoiceMode(false);
      setVoiceInterim('');
      setVoiceMuted(false);
      stopSpeaking();
    } else {
      setVoiceMuted(false);
      setVoiceMode(true);
    }
  };

  const toggleMute = () => {
    setVoiceMuted((previous) => !previous);
    setVoiceInterim('');
    if (!voiceMuted) stopSpeaking();
  };

  const resetMemory = () => {
    if (runningRef.current) {
      showNotice('Stop the current task before resetting memory.', 'warn');
      return;
    }
    historyRef.current = [];
    setLogs([]);
    logsRef.current = [];
    setCurrentSay('');
    setSaySource(null);
    setOverlays([]);
    setPendingReview(null);
    try {
      window.localStorage.removeItem(KEYS.memory);
    } catch {
      // Ignore storage failures.
    }
    showNotice('Memory cleared. Usage counts stay as they are.', 'info');
  };

  const openSettings = () => {
    setSettingsOpen(true);
    setVoiceInterim('');
  };

  const changeSettings = (patch: Partial<Settings>) => {
    setSettings((previous) => ({ ...previous, ...patch }));
  };

  /* ----------------------------- Panel drag ----------------------------- */

  const handlePanelDragStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (window.innerWidth < 800) return;
    if ((event.target as HTMLElement).closest('button, input, a, select')) return;
    const panel = (event.currentTarget as HTMLElement).closest('.agent-panel') as HTMLElement | null;
    if (!panel) return;
    event.preventDefault();
    const rect = panel.getBoundingClientRect();
    const startX = event.clientX;
    const startLeft = rect.left;
    const width = rect.width;
    const onMove = (moveEvent: PointerEvent) => {
      const maxLeft = Math.max(12, window.innerWidth - width - 12);
      setPanelX(clamp(startLeft + (moveEvent.clientX - startX), 12, maxLeft));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 800) {
        setPanelX(null);
        return;
      }
      const width = Math.min(740, window.innerWidth - 24);
      setPanelX((previous) =>
        previous === null ? null : Math.max(12, Math.min(previous, window.innerWidth - width - 12)),
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  /* ----------------------------- Keyboard shortcuts ----------------------------- */

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (matchesShortcut(event, settings.shortcut)) {
        event.preventDefault();
        setPanelOpen((previous) => !previous);
        return;
      }
      if (panelOpenRef.current && (event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        toggleVoiceMode(!voiceModeRef.current);
        return;
      }
      if (event.key === 'Escape') {
        if (settingsOpen) {
          event.preventDefault();
          setSettingsOpen(false);
          return;
        }
        const now = Date.now();
        if (now - lastEscRef.current <= 1000) {
          lastEscRef.current = 0;
          if (runningRef.current) {
            event.preventDefault();
            stopAgent();
          }
          return;
        }
        lastEscRef.current = now;
        if (isEditableTarget(event.target)) {
          (event.target as HTMLElement).blur();
        }
        return;
      }
      if (
        appModeRef.current === 'desktop' &&
        settingsRef.current.keepFocus &&
        panelOpenRef.current &&
        !settingsOpen &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        event.key.length === 1 &&
        !isEditableTarget(event.target) &&
        !(event.target instanceof HTMLElement && event.target.closest('.agent-panel, .settings-dialog'))
      ) {
        event.preventDefault();
        inputRef.current?.focus();
        setInput((previous) => previous + event.key);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
    // The handler reads changing values through refs. These dependencies only decide when to reattach.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.shortcut, settingsOpen, appMode, voiceMode, panelOpen]);

  /* ----------------------------- Derived UI values ----------------------------- */

  const working = ['thinking', 'acting', 'review', 'paused'].includes(phase);
  const statusLabel =
    phase === 'thinking'
      ? 'Thinking'
      : phase === 'acting'
        ? 'Acting'
        : phase === 'review'
          ? 'Review needed'
          : phase === 'paused'
            ? pausedReason === 'takeover'
              ? 'You have control'
              : 'Paused'
            : phase === 'done'
              ? 'Done'
              : phase === 'error'
                ? 'Needs attention'
                : 'Ready';
  const modelLabel =
    saySource === 'openai' || (!saySource && health?.planner === 'openai')
      ? health?.model || 'AI planner'
      : 'Demo planner';
  const shortcutText = shortcutLabel(settings.shortcut);
  const accentColor =
    settings.accent === 'mint' ? '#5af0b3' : settings.accent === 'amber' ? '#ffc35c' : settings.accent === 'rose' ? '#ff8aa8' : '#5cebff';
  const memoryEntries = logs.length + historyRef.current.length;
  const showSuggestions = appMode === 'demo' ? DEMO_SUGGESTIONS : DESKTOP_SUGGESTIONS;
  const showSetup = appMode === 'desktop' && !desktopReady;
  const panelLeftStyle: React.CSSProperties =
    panelX === null
      ? { left: '50%', transform: 'translateX(-50%)' }
      : { left: `${panelX}px`, transform: 'none' };

  const panel = (
    <OverlayPanel
      phase={phase}
      statusLabel={statusLabel}
      panelTheme={settings.panelTheme}
      source={saySource ?? (health?.planner === 'openai' ? 'openai' : null)}
      modelLabel={modelLabel}
      logs={logs}
      currentSay={currentSay}
      input={input}
      onInputChange={setInput}
      onSubmit={submitComposer}
      onStop={stopAgent}
      onMinimize={() => setPanelOpen(false)}
      onOpenSettings={openSettings}
      pendingReview={pendingReview}
      onReview={resolveReview}
      pausedReason={pausedReason}
      onResume={resumeAgent}
      notice={notice}
      voiceMode={voiceMode}
      onVoiceModeChange={toggleVoiceMode}
      voiceListening={voiceListening}
      voiceSupported={voiceSupported}
      voiceInterim={voiceInterim}
      voiceMuted={voiceMuted}
      onToggleMute={toggleMute}
      voiceReplies={settings.voiceReplies}
      onVoiceReplyToggle={() => changeSettings({ voiceReplies: !settings.voiceReplies })}
      shortcutLabel={shortcutText}
      appMode={appMode}
      onPanelDragStart={handlePanelDragStart}
      onRecenter={() => setPanelX(null)}
      inputRef={inputRef}
      stepCount={stepCount}
      suggestions={showSuggestions}
      onSuggestion={handleSuggestion}
    />
  );

  return (
    <div className="app-shell" data-accent={settings.accent}>
      <div className="accent-vars" style={{ ['--accent' as string]: accentColor }}>
        <TopBar
          appMode={appMode}
          onAppModeChange={handleModeChange}
          health={health}
          healthError={healthError}
          bridgeOk={bridgeOk}
          running={working}
        />

        <main className="workspace">
          {appMode === 'demo' ? (
            <DemoDesktop
              ref={demoRef}
              overlays={overlays}
              onRemoveOverlay={(id) => setOverlays((previous) => previous.filter((overlay) => overlay.id !== id))}
              onOpenSettings={openSettings}
              onUserTakeover={handleUserTakeover}
              showCursor={phase === 'thinking' || phase === 'acting'}
            />
          ) : (
            <>
              {desktopReady && bridgeScreen ? (
                <div className="desktop-stage mirror-stage" ref={mirrorStageRef}>
                  <div
                    className="mirror-frame"
                    style={{ width: mirrorSize.width || undefined, height: mirrorSize.height || undefined }}
                    onPointerMove={handleUserTakeover}
                    onPointerDown={handleUserTakeover}
                  >
                    <img src={bridgeScreen.image} alt="Live view of this computer" draggable={false} />
                    <OverlayLayer overlays={overlays} onRemove={(id) => setOverlays((previous) => previous.filter((overlay) => overlay.id !== id))} />
                    {(phase === 'thinking' || phase === 'acting') && (
                      <div
                        className="agent-cursor"
                        ref={realCursorRef}
                        style={{ left: `${realCursorPosRef.current.x / 10}%`, top: `${realCursorPosRef.current.y / 10}%` }}
                        aria-hidden="true"
                      >
                        <svg width="25" height="29" viewBox="0 0 25 29">
                          <path
                            d="M3.2 2.4 21 12.3l-8.2 2.1-4.1 8.2L3.2 2.4Z"
                            fill="var(--accent)"
                            stroke="#061221"
                            strokeWidth="1.7"
                            strokeLinejoin="round"
                          />
                        </svg>
                      </div>
                    )}
                  </div>
                  <div className="mirror-badge">
                    <span className="live-dot" /> LIVE · This computer · {bridgeScreen.width} × {bridgeScreen.height}
                  </div>
                  {bridgeError && (
                    <div className="mirror-lost" role="alert">
                      <WifiOff size={22} />
                      <strong>Live view paused</strong>
                      <span>{bridgeError}</span>
                      <button type="button" className="solid-button small" onClick={() => void checkDesktop()}>
                        <RefreshCw size={14} /> Retry
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="desktop-stage setup-stage">
                  <div className="setup-card">
                    <div className="setup-kicker">
                      <span className="setup-kicker-icon">
                        <Eye size={14} />
                      </span>
                      THIS COMPUTER · LOCAL BRIDGE
                    </div>
                    <h1>Bring your own computer into the loop.</h1>
                    <p className="setup-lead">
                      OpenSkydive can see your screen, move the pointer, and type in your apps. Setup takes three short
                      steps. Everything runs locally except the planning request to the model you choose.
                    </p>

                    <div className="setup-steps">
                      <div className={`setup-step ${bridgeOk ? 'done' : ''}`}>
                        <span className="setup-step-num">{bridgeOk ? '✓' : '1'}</span>
                        <div className="setup-step-body">
                          <div className="setup-step-title">
                            <strong>Start the desktop bridge</strong>
                            <span className={`setup-status ${bridgeOk ? 'ok' : bridgeChecking ? 'checking' : 'todo'}`}>
                              {bridgeChecking ? (
                                <>
                                  <LoaderCircle size={12} className="spin" /> Checking…
                                </>
                              ) : bridgeOk ? (
                                <>
                                  <Wifi size={12} /> Connected{bridgeHealth?.platform ? ` · ${bridgeHealth.platform}` : ''}
                                </>
                              ) : (
                                <>
                                  <WifiOff size={12} /> Not connected
                                </>
                              )}
                            </span>
                          </div>
                          <p>
                            In a terminal at the project root, install the Python helper once, then start it. It listens
                            only on 127.0.0.1.
                          </p>
                          <div className="setup-code">
                            <code>pip install -r bridge/requirements.txt</code>
                            <code>npm run bridge</code>
                          </div>
                          {!bridgeOk && !bridgeChecking && (bridgeHealth?.message || bridgeError) && (
                            <p className="setup-inline-error">
                              <CircleAlert size={13} /> {bridgeHealth?.message || bridgeError}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className={`setup-step ${plannerOk ? 'done' : ''}`}>
                        <span className="setup-step-num">{plannerOk ? '✓' : '2'}</span>
                        <div className="setup-step-body">
                          <div className="setup-step-title">
                            <strong>Connect an AI planner</strong>
                            <span className={`setup-status ${plannerOk ? 'ok' : 'todo'}`}>
                              {plannerOk ? (
                                <>
                                  <KeyRound size={12} /> {health?.model}
                                </>
                              ) : (
                                <>
                                  <Terminal size={12} /> Needed for desktop tasks
                                </>
                              )}
                            </span>
                          </div>
                          <p>
                            Add a vision-capable model to <code>.env</code>, then restart the app. Any OpenAI-compatible
                            endpoint works.
                          </p>
                          <div className="setup-code">
                            <code>OPENAI_API_KEY=your_key_here</code>
                            <code># or: OPENAI_BASE_URL=http://localhost:11434/v1</code>
                          </div>
                          <p className="setup-hint">The built-in demo planner is free but only works in the demo workspace.</p>
                        </div>
                      </div>

                      <div className="setup-step">
                        <span className="setup-step-num">3</span>
                        <div className="setup-step-body">
                          <div className="setup-step-title">
                            <strong>Allow screen capture and input control</strong>
                            <span className="setup-status neutral">One-time system permission</span>
                          </div>
                          <p>
                            On macOS, allow <strong>Screen Recording</strong> and <strong>Accessibility</strong> for your
                            terminal or Python in System Settings › Privacy &amp; Security. Windows and Linux usually need
                            no extra permission; on Linux, make sure an X11 display is running.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="setup-safe">
                      <ShieldCheck size={16} />
                      <span>
                        Screen frames stay in memory and go only to the planner you configured. Steps that send, delete,
                        or share wait for your approval.
                      </span>
                    </div>

                    <div className="setup-actions">
                      <button type="button" className="solid-button" onClick={() => void checkDesktop()} disabled={bridgeChecking}>
                        {bridgeChecking ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />}
                        Retry connection
                      </button>
                      <button type="button" className="ghost-button" onClick={() => handleModeChange('demo')}>
                        Back to the demo workspace
                      </button>
                      <span className="setup-actions-spacer" />
                      <span className="setup-privacy">
                        <ShieldCheck size={13} /> No frames stored
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {panelOpen ? (
            <div className={`panel-position ${panelX === null ? 'centered' : 'free'}`} style={panelLeftStyle}>
              {panel}
            </div>
          ) : (
            <button
              type="button"
              className={`mini-panel mini-${phase}`}
              onClick={() => setPanelOpen(true)}
              title={`Open OpenSkydive (${shortcutText})`}
              aria-label="Open OpenSkydive"
            >
              <BrandMark size={25} />
              <span className="mini-name">OpenSkydive</span>
              <span className="mini-state">
                {working && <LoaderCircle size={12} className="spin" />}
                {phase === 'review' ? 'Review needed' : working ? statusLabel : phase === 'done' ? 'Done' : phase === 'error' ? 'Needs attention' : 'Ready'}
              </span>
              <kbd>{shortcutText}</kbd>
            </button>
          )}

          {!panelOpen && notice && (
            <div className={`global-notice notice-${notice.kind}`} role="status">
              <CircleAlert size={15} />
              <span>{notice.text}</span>
            </div>
          )}
        </main>

        {settingsOpen && (
          <SettingsDialog
            settings={settings}
            onChange={changeSettings}
            onClose={() => setSettingsOpen(false)}
            onResetMemory={resetMemory}
            usage={usage}
            health={health}
            healthError={healthError}
            appMode={appMode}
            memoryEntries={memoryEntries}
          />
        )}
      </div>
    </div>
  );
}

void sleep;
