import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import type { ActionSpeed, AgentAction, AgentElement, AgentOverlay, ScreenSnapshot } from '../types';
import { APP_META, AppIcon, type AppId } from '../components/AppIcon';
import { OverlayLayer } from '../components/OverlayLayer';
import { NotesApp } from './apps/NotesApp';
import { FilesApp } from './apps/FilesApp';
import { BrowserApp } from './apps/BrowserApp';
import { SheetsApp } from './apps/SheetsApp';
import { CalendarApp } from './apps/CalendarApp';
import { MailApp } from './apps/MailApp';

export type DemoApp = 'notes' | 'files' | 'browser' | 'sheets' | 'calendar' | 'mail';

interface WindowState {
  app: DemoApp;
  open: boolean;
  minimized: boolean;
  maximized: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}

const WINDOW_DEFAULTS: Record<DemoApp, { x: number; y: number; w: number; h: number }> = {
  notes: { x: 4, y: 10, w: 46, h: 76 },
  calendar: { x: 52, y: 10, w: 44, h: 76 },
  files: { x: 20, y: 8, w: 60, h: 79 },
  browser: { x: 10, y: 8, w: 76, h: 79 },
  sheets: { x: 12, y: 8, w: 74, h: 79 },
  mail: { x: 13, y: 8, w: 74, h: 80 },
};

const INITIAL_WINDOWS: WindowState[] = [
  { app: 'notes', open: true, minimized: false, maximized: false, ...WINDOW_DEFAULTS.notes },
  { app: 'calendar', open: true, minimized: false, maximized: false, ...WINDOW_DEFAULTS.calendar },
  { app: 'files', open: false, minimized: false, maximized: false, ...WINDOW_DEFAULTS.files },
  { app: 'browser', open: false, minimized: false, maximized: false, ...WINDOW_DEFAULTS.browser },
  { app: 'sheets', open: false, minimized: false, maximized: false, ...WINDOW_DEFAULTS.sheets },
  { app: 'mail', open: false, minimized: false, maximized: false, ...WINDOW_DEFAULTS.mail },
];

const DEMO_APPS: DemoApp[] = ['notes', 'calendar', 'files', 'browser', 'sheets', 'mail'];
const DOCK_APPS: DemoApp[] = ['notes', 'files', 'browser', 'sheets', 'calendar', 'mail'];

const SPEED_MS: Record<ActionSpeed, { move: number; settle: number }> = {
  deliberate: { move: 620, settle: 320 },
  balanced: { move: 340, settle: 160 },
  fast: { move: 130, settle: 70 },
};

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 100) / 100;

export interface DemoDesktopHandle {
  getSnapshot: () => Promise<ScreenSnapshot>;
  performAction: (action: AgentAction, speed: ActionSpeed) => Promise<{ ok: boolean; message?: string }>;
}

interface DemoDesktopProps {
  overlays: AgentOverlay[];
  onRemoveOverlay: (id: string) => void;
  onOpenSettings: () => void;
  onUserTakeover: () => void;
  showCursor: boolean;
}

const SETTINGS_META = { label: 'Settings', short: 'Settings', color: '', ink: '' };

function isTextControl(el: Element): el is HTMLInputElement | HTMLTextAreaElement {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
}

function typeIntoElement(el: HTMLElement, text: string): boolean {
  if (isTextControl(el)) {
    if (el instanceof HTMLInputElement && el.type === 'checkbox') return false;
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (!setter) return false;
    const current = el.value;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = start !== null && end !== null ? current.slice(0, start) + text + current.slice(end) : current + text;
    setter.call(el, next);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    const caret = start !== null ? start + text.length : next.length;
    window.requestAnimationFrame(() => {
      try {
        el.setSelectionRange(caret, caret);
      } catch {
        // Some input types do not support selection ranges. Typing still worked.
      }
    });
    return true;
  }

  if (el.isContentEditable) {
    el.focus();
    return document.execCommand('insertText', false, text);
  }
  return false;
}

export const DemoDesktop = forwardRef<DemoDesktopHandle, DemoDesktopProps>(function DemoDesktop(
  { overlays, onRemoveOverlay, onOpenSettings, onUserTakeover, showCursor },
  ref,
) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [windows, setWindows] = useState<WindowState[]>(INITIAL_WINDOWS);
  const windowsRef = useRef(windows);
  windowsRef.current = windows;
  const [order, setOrder] = useState<DemoApp[]>(['notes', 'calendar']);
  const orderRef = useRef(order);
  orderRef.current = order;
  const [ripple, setRipple] = useState<{ x: number; y: number; key: number } | null>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const cursorPos = useRef({ x: 520, y: 500 });
  const movingRef = useRef<Promise<void>>(Promise.resolve());
  const interactionRef = useRef(0);

  const setRippleAt = (x: number, y: number) => {
    const key = Date.now();
    setRipple({ x, y, key });
    window.setTimeout(() => {
      setRipple((current) => (current?.key === key ? null : current));
    }, 620);
  };

  const animateCursor = (x: number, y: number, duration: number): Promise<void> => {
    const run = async () => {
      const from = { ...cursorPos.current };
      const start = performance.now();
      if (duration <= 0) {
        cursorPos.current = { x, y };
        if (cursorRef.current) {
          cursorRef.current.style.left = `${x / 10}%`;
          cursorRef.current.style.top = `${y / 10}%`;
        }
        return;
      }
      await new Promise<void>((resolve) => {
        const frame = (now: number) => {
          const t = clamp((now - start) / duration, 0, 1);
          const eased = 1 - Math.pow(1 - t, 3);
          const cx = from.x + (x - from.x) * eased;
          const cy = from.y + (y - from.y) * eased;
          cursorPos.current = { x: cx, y: cy };
          if (cursorRef.current) {
            cursorRef.current.style.left = `${cx / 10}%`;
            cursorRef.current.style.top = `${cy / 10}%`;
          }
          if (t < 1) window.requestAnimationFrame(frame);
          else resolve();
        };
        window.requestAnimationFrame(frame);
      });
    };
    movingRef.current = movingRef.current.then(run, run);
    return movingRef.current;
  };

  const bringToFront = (app: DemoApp) => {
    setOrder((current) => {
      if (current[current.length - 1] === app) return current;
      const next = [...current.filter((item) => item !== app), app];
      orderRef.current = next;
      return next;
    });
  };

  const openApp = (app: DemoApp) => {
    setWindows((current) => current.map((win) => (win.app === app ? { ...win, open: true, minimized: false } : win)));
    bringToFront(app);
  };

  const closeWindow = (app: DemoApp) => {
    setWindows((current) => current.map((win) => (win.app === app ? { ...win, open: false, minimized: false } : win)));
    setOrder((current) => current.filter((item) => item !== app));
  };

  const minimizeWindow = (app: DemoApp) => {
    setWindows((current) => current.map((win) => (win.app === app ? { ...win, minimized: true } : win)));
  };

  const toggleMaximize = (app: DemoApp) => {
    setWindows((current) => current.map((win) => (win.app === app ? { ...win, maximized: !win.maximized } : win)));
    bringToFront(app);
  };

  const startDragWindow = (event: React.PointerEvent<HTMLDivElement>, app: DemoApp) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button')) return;
    const root = rootRef.current;
    if (!root) return;
    const win = windowsRef.current.find((item) => item.app === app);
    if (!win || win.maximized) return;
    const rect = root.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = win.x;
    const originY = win.y;
    const onMove = (moveEvent: PointerEvent) => {
      const nextX = originX + ((moveEvent.clientX - startX) / rect.width) * 100;
      const nextY = originY + ((moveEvent.clientY - startY) / rect.height) * 100;
      setWindows((current) =>
        current.map((item) =>
          item.app === app
            ? {
                ...item,
                x: clamp(nextX, 1 - item.w + 6, 98),
                y: clamp(nextY, 1, 86),
              }
            : item,
        ),
      );
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const activeApp = (): DemoApp | null => {
    for (let i = orderRef.current.length - 1; i >= 0; i -= 1) {
      const app = orderRef.current[i];
      const win = windowsRef.current.find((item) => item.app === app);
      if (win?.open && !win.minimized) return app;
    }
    return null;
  };

  /** Find the element under a viewport point, ignoring the floating agent overlay. */
  const underlyingElement = (clientX: number, clientY: number): HTMLElement | null => {
    const root = rootRef.current;
    if (!root) return null;
    const stack = document.elementsFromPoint(clientX, clientY) as HTMLElement[];
    for (const el of stack) {
      if (el === root || !root.contains(el)) continue;
      let node: HTMLElement | null = el;
      let hidden = false;
      while (node && node !== root) {
        if (node.style.display === 'none') {
          hidden = true;
          break;
        }
        node = node.parentElement;
      }
      if (!hidden) return el;
    }
    return null;
  };

  const windowElementAt = (clientX: number, clientY: number): { win: WindowState; el: HTMLElement } | null => {
    const root = rootRef.current;
    if (!root) return null;
    for (let i = orderRef.current.length - 1; i >= 0; i -= 1) {
      const app = orderRef.current[i];
      const win = windowsRef.current.find((item) => item.app === app);
      if (!win?.open || win.minimized) continue;
      const dom = root.querySelector<HTMLElement>(`[data-window-app="${app}"]`);
      if (!dom) continue;
      const rect = dom.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        return { win, el: dom };
      }
    }
    return null;
  };

  const getSnapshot = async (): Promise<ScreenSnapshot> => {
    const root = rootRef.current;
    if (!root) {
      return { mode: 'demo', elements: [], focusedApp: undefined, summary: {} };
    }
    const rect = root.getBoundingClientRect();
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('[data-agent]'));
    const elements: AgentElement[] = [];

    for (const el of nodes) {
      if (el.offsetParent === null) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (r.right <= rect.left || r.left >= rect.right || r.bottom <= rect.top || r.top >= rect.bottom) continue;
      const id = el.dataset.agent;
      if (!id) continue;
      const role = el.dataset.agentRole || 'button';
      let value: string | undefined;
      if (isTextControl(el)) value = el.value.slice(0, 600);
      else if (el instanceof HTMLSelectElement) value = el.value;
      const rawText = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      const text = rawText.slice(0, role === 'region' ? 1600 : role === 'file' ? 600 : 220);
      const name = (el.dataset.agentName || el.getAttribute('aria-label') || rawText || id).slice(0, 120);
      const entry: AgentElement = {
        id,
        name,
        role,
        app: el.dataset.agentApp,
        x: round(((r.left + r.width / 2 - rect.left) / rect.width) * 1000),
        y: round(((r.top + r.height / 2 - rect.top) / rect.height) * 1000),
        w: round((r.width / rect.width) * 1000),
        h: round((r.height / rect.height) * 1000),
      };
      if (text) entry.text = text;
      if (value !== undefined) entry.value = value;
      if (el.dataset.risk === 'true') entry.risk = true;
      elements.push(entry);
    }

    const focusedApp = activeApp();
    const openWindows = orderRef.current
      .map((app) => {
        const win = windowsRef.current.find((item) => item.app === app);
        if (!win?.open || win.minimized) return null;
        const dom = root.querySelector<HTMLElement>(`[data-window-app="${app}"]`);
        const r = dom?.getBoundingClientRect();
        return r
          ? {
              app,
              title: APP_META[app].label,
              x: Math.round(r.left - rect.left),
              y: Math.round(r.top - rect.top),
              width: Math.round(r.width),
              height: Math.round(r.height),
            }
          : null;
      })
      .filter(Boolean);

    const activeInput = document.activeElement;
    const focusedField =
      activeInput && root.contains(activeInput) ? activeInput.closest<HTMLElement>('[data-agent]')?.dataset.agent : undefined;

    return {
      mode: 'demo',
      focusedApp: focusedApp ?? undefined,
      summary: {
        workspace: 'OpenSkydive safe demo workspace',
        demoDate: '2026-12-20',
        activeApp: focusedApp,
        openWindows,
        focusedField,
        screenText: (root.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 1800),
      },
      elements,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  };

  const clearFocusedText = (el: HTMLElement) => {
    if (isTextControl(el)) {
      el.select();
      return;
    }
    if (el.isContentEditable) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  };

  const clickAt = async (
    action: AgentAction,
    timing: { move: number; settle: number },
  ): Promise<{ ok: boolean; message?: string }> => {
    const root = rootRef.current;
    if (!root) return { ok: false, message: 'The demo workspace is not available.' };
    const rect = root.getBoundingClientRect();
    let target: HTMLElement | null = null;
    let point = { x: action.x ?? 500, y: action.y ?? 500 };

    if (action.target) {
      const candidate = root.querySelector<HTMLElement>(`[data-agent="${CSS.escape(action.target)}"]`);
      if (candidate && candidate.offsetParent !== null) {
        target = candidate;
        const r = candidate.getBoundingClientRect();
        point = {
          x: ((r.left + r.width / 2 - rect.left) / rect.width) * 1000,
          y: ((r.top + r.height / 2 - rect.top) / rect.height) * 1000,
        };
      }
    }

    if (!target) {
      const clientX = rect.left + (point.x / 1000) * rect.width;
      const clientY = rect.top + (point.y / 1000) * rect.height;
      const hit = underlyingElement(clientX, clientY);
      if (hit) {
        target =
          (hit.closest<HTMLElement>('button, input, textarea, select, a, [role="button"], [contenteditable="true"]') as HTMLElement | null) ??
          hit;
      }
    }

    await animateCursor(point.x, point.y, timing.move);
    setRippleAt(point.x, point.y);
    await sleep(90);

    if (!target) return { ok: true };

    const winEl = target.closest<HTMLElement>('[data-window-app]');
    const app = winEl?.dataset.windowApp as DemoApp | undefined;
    if (app) bringToFront(app);

    if ((target instanceof HTMLButtonElement || target instanceof HTMLInputElement) && target.disabled) {
      return { ok: false, message: 'That control is disabled right now.' };
    }

    if (isTextControl(target)) {
      target.focus({ preventScroll: false });
      if (action.clicks !== 2) clearFocusedText(target);
    } else if (target.isContentEditable) {
      target.focus();
      if (action.clicks !== 2) clearFocusedText(target);
    } else {
      if (action.clicks === 2) {
        target.click();
        target.dispatchEvent(
          new MouseEvent('dblclick', {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX: rect.left + (point.x / 1000) * rect.width,
            clientY: rect.top + (point.y / 1000) * rect.height,
          }),
        );
      } else {
        target.click();
      }
    }

    await sleep(timing.settle);
    return { ok: true };
  };

  const keyAction = async (comboRaw: string | undefined): Promise<{ ok: boolean; message?: string }> => {
    const combo = (comboRaw || '').trim().toUpperCase();
    if (!combo) return { ok: false, message: 'No key was given.' };
    const parts = combo.split('+').map((part) => part.trim()).filter(Boolean);
    const key = parts[parts.length - 1];
    const mods = new Set(parts.slice(0, -1));
    const root = rootRef.current;
    if (!root) return { ok: false, message: 'The demo workspace is not available.' };
    const active = document.activeElement as HTMLElement | null;
    const inDemo = Boolean(active && root.contains(active));

    if ((mods.has('CTRL') || mods.has('CMD') || mods.has('COMMAND')) && key === 'A') {
      if (inDemo && active) {
        clearFocusedText(active);
        return { ok: true };
      }
      return { ok: false, message: 'No field is focused.' };
    }

    if ((mods.has('CTRL') || mods.has('CMD') || mods.has('COMMAND')) && key === 'S') {
      const save = root.querySelector<HTMLButtonElement>('[data-agent="files.save"]');
      if (save && save.offsetParent !== null) {
        save.click();
        return { ok: true };
      }
    }

    const eventInit = { key: '', code: '', bubbles: true, cancelable: true, ctrlKey: mods.has('CTRL'), metaKey: mods.has('CMD') || mods.has('COMMAND'), altKey: mods.has('ALT') || mods.has('OPTION'), shiftKey: mods.has('SHIFT') };
    const keyMap: Record<string, { key: string; code: string }> = {
      ENTER: { key: 'Enter', code: 'Enter' },
      RETURN: { key: 'Enter', code: 'Enter' },
      ESC: { key: 'Escape', code: 'Escape' },
      ESCAPE: { key: 'Escape', code: 'Escape' },
      TAB: { key: 'Tab', code: 'Tab' },
      SPACE: { key: ' ', code: 'Space' },
      BACKSPACE: { key: 'Backspace', code: 'Backspace' },
      DELETE: { key: 'Delete', code: 'Delete' },
      UP: { key: 'ArrowUp', code: 'ArrowUp' },
      DOWN: { key: 'ArrowDown', code: 'ArrowDown' },
      LEFT: { key: 'ArrowLeft', code: 'ArrowLeft' },
      RIGHT: { key: 'ArrowRight', code: 'ArrowRight' },
      HOME: { key: 'Home', code: 'Home' },
      END: { key: 'End', code: 'End' },
    };
    const mapped = keyMap[key] || (/^[A-Z0-9]$/.test(key) ? { key: key.toLowerCase(), code: `Key${key}` } : null);
    if (!mapped) return { ok: false, message: `The demo workspace does not support the key combo "${combo}".` };

    if ((key === 'BACKSPACE' || key === 'DELETE') && inDemo && active && (isTextControl(active) || active.isContentEditable)) {
      if (isTextControl(active)) {
        const start = active.selectionStart;
        const end = active.selectionEnd;
        if (start !== null && end !== null) {
          if (start === end && key === 'BACKSPACE' && start > 0) {
            active.setSelectionRange(start - 1, end);
          } else if (start === end && key === 'DELETE' && start < active.value.length) {
            active.setSelectionRange(start, end + 1);
          }
          typeIntoElement(active, '');
        }
      }
      return { ok: true };
    }

    if (key === 'TAB') {
      const focusables = Array.from(
        root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex="0"]'),
      ).filter((el) => el.offsetParent !== null);
      const index = active ? focusables.indexOf(active) : -1;
      focusables[(index + 1) % Math.max(1, focusables.length)]?.focus();
      return { ok: true };
    }

    const target = inDemo && active ? active : root;
    target.dispatchEvent(new KeyboardEvent('keydown', { ...eventInit, ...mapped }));
    target.dispatchEvent(new KeyboardEvent('keyup', { ...eventInit, ...mapped }));
    await sleep(80);
    return { ok: true };
  };

  const scrollAt = async (action: AgentAction, timing: { move: number; settle: number }): Promise<{ ok: boolean; message?: string }> => {
    const root = rootRef.current;
    if (!root) return { ok: false, message: 'The demo workspace is not available.' };
    const rect = root.getBoundingClientRect();
    const x = action.x ?? 500;
    const y = action.y ?? 500;
    await animateCursor(x, y, timing.move);
    const clientX = rect.left + (x / 1000) * rect.width;
    const clientY = rect.top + (y / 1000) * rect.height;
    const hit = underlyingElement(clientX, clientY);
    let node: HTMLElement | null = hit;
    let scroller: HTMLElement | null = null;
    while (node && node !== root) {
      const style = window.getComputedStyle(node);
      const canScrollY = /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1;
      const canScrollX = /(auto|scroll)/.test(style.overflowX) && node.scrollWidth > node.clientWidth + 1;
      if (canScrollY || canScrollX) {
        scroller = node;
        break;
      }
      node = node.parentElement;
    }
    if (!scroller) return { ok: false, message: 'There is nothing to scroll at that position.' };
    const unit = rect.width / 1000;
    scroller.scrollTop += (action.deltaY ?? 0) * unit;
    scroller.scrollLeft += (action.deltaX ?? 0) * unit;
    await sleep(timing.settle);
    return { ok: true };
  };

  const performAction = async (action: AgentAction, speed: ActionSpeed): Promise<{ ok: boolean; message?: string }> => {
    const timing = SPEED_MS[speed] || SPEED_MS.balanced;
    const actionId = ++interactionRef.current;
    void actionId;
    try {
      if (!action || typeof action.type !== 'string') return { ok: false, message: 'Invalid action.' };
      switch (action.type) {
        case 'click':
          return await clickAt(action, timing);
        case 'move': {
          const x = action.x ?? 500;
          const y = action.y ?? 500;
          await animateCursor(x, y, timing.move);
          return { ok: true };
        }
        case 'type': {
          const active = document.activeElement as HTMLElement | null;
          const root = rootRef.current;
          if (!active || !root?.contains(active)) {
            return { ok: false, message: 'No text field is focused. Click a field first, then type.' };
          }
          const ok = typeIntoElement(active, String(action.text ?? ''));
          if (!ok) return { ok: false, message: 'The focused control does not accept text.' };
          await sleep(Math.min(timing.settle, 120));
          return { ok: true };
        }
        case 'key':
          return await keyAction(action.combo);
        case 'scroll':
          return await scrollAt(action, timing);
        case 'drag': {
          const root = rootRef.current;
          if (!root) return { ok: false, message: 'The demo workspace is not available.' };
          const fromX = action.fromX ?? action.x ?? 500;
          const fromY = action.fromY ?? action.y ?? 500;
          const toX = action.toX ?? fromX;
          const toY = action.toY ?? fromY;
          const rect = root.getBoundingClientRect();
          const hitWin = windowElementAt(rect.left + (fromX / 1000) * rect.width, rect.top + (fromY / 1000) * rect.height);
          await animateCursor(fromX, fromY, timing.move);
          if (hitWin && !hitWin.win.maximized) {
            await animateCursor(toX, toY, timing.move);
            setRippleAt(toX, toY);
            const dxPct = (toX - fromX) / 10;
            const dyPct = (toY - fromY) / 10;
            setWindows((current) =>
              current.map((item) =>
                item.app === hitWin.win.app
                  ? {
                      ...item,
                      x: clamp(item.x + dxPct, 1 - item.w + 6, 98),
                      y: clamp(item.y + dyPct, 1, 86),
                    }
                  : item,
              ),
            );
            await sleep(timing.settle);
          }
          return { ok: true };
        }
        case 'wait':
          await sleep(clamp(Number(action.ms) || 0, 0, 5000));
          return { ok: true };
        default:
          return { ok: false, message: `Unsupported action type "${String(action.type)}".` };
      }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'The action failed.' };
    }
  };

  useImperativeHandle(ref, () => ({ getSnapshot, performAction }));

  return (
    <div
      className="demo-desktop"
      ref={rootRef}
      onPointerMove={() => onUserTakeover()}
      onPointerDownCapture={() => onUserTakeover()}
    >
      <div className="desktop-wallpaper" aria-hidden="true">
        <span className="wallpaper-orb orb-one" />
        <span className="wallpaper-orb orb-two" />
        <span className="wallpaper-orb orb-three" />
        <span className="wallpaper-grid" />
      </div>

      {DEMO_APPS.map((app) => {
        const win = windows.find((item) => item.app === app) as WindowState;
        const visible = win.open && !win.minimized;
        const zIndex = 20 + Math.max(0, order.indexOf(app));
        const style: React.CSSProperties = win.maximized
          ? { zIndex, display: visible ? 'flex' : 'none' }
          : {
              zIndex,
              display: visible ? 'flex' : 'none',
              left: `${win.x}%`,
              top: `${win.y}%`,
              width: `${win.w}%`,
              height: `${win.h}%`,
            };
        return (
          <section
            key={app}
            className={`demo-window window-${app} ${win.maximized ? 'maximized' : ''} ${activeApp() === app ? 'active' : ''}`}
            data-window-app={app}
            style={style}
            aria-label={`${APP_META[app].label} window`}
            aria-hidden={!visible}
          >
            <div
              className="window-head"
              data-window-head={app}
              onPointerDown={(event) => startDragWindow(event, app)}
              onDoubleClick={(event) => {
                if (!(event.target as HTMLElement).closest('button')) toggleMaximize(app);
              }}
            >
              <div className="traffic-lights">
                <button
                  type="button"
                  className="traffic-light close"
                  aria-label={`Close ${APP_META[app].label}`}
                  title="Close"
                  onClick={() => closeWindow(app)}
                >
                  <X size={9} strokeWidth={3.2} />
                </button>
                <button
                  type="button"
                  className="traffic-light min"
                  aria-label={`Minimize ${APP_META[app].label}`}
                  title="Minimize"
                  onClick={() => minimizeWindow(app)}
                >
                  <Minimize2 size={8} strokeWidth={3.2} />
                </button>
                <button
                  type="button"
                  className="traffic-light max"
                  aria-label={`${win.maximized ? 'Restore' : 'Maximize'} ${APP_META[app].label}`}
                  title={win.maximized ? 'Restore' : 'Maximize'}
                  onClick={() => toggleMaximize(app)}
                >
                  <Maximize2 size={8} strokeWidth={3.2} />
                </button>
              </div>
              <div className="window-title">
                <AppIcon app={app} size={17} />
                <span>{APP_META[app].label}</span>
              </div>
              <div className="window-head-spacer" />
            </div>
            <div className="window-body">
              {app === 'notes' && <NotesApp />}
              {app === 'files' && <FilesApp />}
              {app === 'browser' && <BrowserApp />}
              {app === 'sheets' && <SheetsApp />}
              {app === 'calendar' && <CalendarApp />}
              {app === 'mail' && <MailApp />}
            </div>
          </section>
        );
      })}

      <div className="desktop-pill" aria-hidden="true">
        <span className="desktop-pill-dot" /> Safe demo workspace
      </div>

      <nav className="dock" aria-label="Demo apps">
        {DOCK_APPS.map((app) => {
          const win = windows.find((item) => item.app === app) as WindowState;
          const isOpen = win.open && !win.minimized;
          const isActive = activeApp() === app;
          return (
            <button
              key={app}
              type="button"
              className={`dock-item ${isActive ? 'active' : ''}`}
              data-agent={`dock.${app}`}
              data-agent-name={`${APP_META[app].label} app`}
              data-agent-role="button"
              data-agent-app="dock"
              aria-label={`Open ${APP_META[app].label}`}
              data-tooltip={APP_META[app].label}
              onClick={() => openApp(app)}
            >
              <AppIcon app={app as AppId} size={46} />
              <span className={`dock-dot ${isOpen ? 'on' : ''}`} />
            </button>
          );
        })}
        <span className="dock-divider" />
        <button
          type="button"
          className="dock-item dock-settings"
          data-agent="dock.settings"
          data-agent-name="OpenSkydive settings"
          data-agent-role="button"
          data-agent-app="dock"
          aria-label="Open OpenSkydive settings"
          data-tooltip="Settings"
          onClick={onOpenSettings}
        >
          <AppIcon app="settings" size={46} />
          <span className="dock-dot" />
        </button>
      </nav>

      <OverlayLayer overlays={overlays} onRemove={onRemoveOverlay} />

      {showCursor && (
        <div
          className="agent-cursor"
          ref={cursorRef}
          style={{ left: `${cursorPos.current.x / 10}%`, top: `${cursorPos.current.y / 10}%` }}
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

      {ripple && (
        <span
          key={ripple.key}
          className="agent-ripple"
          style={{ left: `${ripple.x / 10}%`, top: `${ripple.y / 10}%` }}
          aria-hidden="true"
        />
      )}
    </div>
  );
});

void SETTINGS_META;
