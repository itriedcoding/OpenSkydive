import { useEffect, useRef } from 'react';
import {
  ArrowUp,
  Check,
  CircleAlert,
  GripHorizontal,
  Hand,
  Keyboard,
  LoaderCircle,
  Mic,
  MicOff,
  Minus,
  MousePointer2,
  Settings as SettingsIcon,
  ShieldAlert,
  Sparkles,
  Square,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AgentPhase, LogEntry, PendingReview, Settings } from '../types';
import { SHORTCUT_OPTIONS } from '../types';
import { BrandMark } from './AppIcon';

export interface Notice {
  text: string;
  kind: 'info' | 'warn' | 'error';
}

interface OverlayPanelProps {
  phase: AgentPhase;
  statusLabel: string;
  panelTheme: Settings['panelTheme'];
  source: 'openai' | 'local-demo' | null;
  modelLabel: string;
  logs: LogEntry[];
  currentSay: string;
  input: string;
  onInputChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  onMinimize: () => void;
  onOpenSettings: () => void;
  pendingReview: PendingReview | null;
  onReview: (approve: boolean) => void;
  pausedReason: 'takeover' | 'user' | null;
  onResume: () => void;
  notice: Notice | null;
  voiceMode: boolean;
  onVoiceModeChange: (voice: boolean) => void;
  voiceListening: boolean;
  voiceSupported: boolean;
  voiceInterim: string;
  voiceMuted: boolean;
  onToggleMute: () => void;
  onVoiceReplyToggle: () => void;
  voiceReplies: boolean;
  shortcutLabel: string;
  appMode: 'demo' | 'desktop';
  onPanelDragStart: (event: React.PointerEvent<HTMLDivElement>) => void;
  onRecenter: () => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  stepCount: number;
  suggestions: string[];
  onSuggestion: (suggestion: string) => void;
}

const SUGGESTIONS = [
  'Take a note called Launch day',
  'Plan a launch review on Dec 22 at 10:00 and add it to my calendar',
  'Where do I add a new note?',
  'Send an email to Maya about the launch saying we go live at 10',
];

const LOG_ICONS = {
  user: User,
  agent: Sparkles,
  action: MousePointer2,
  system: CircleAlert,
  error: CircleAlert,
};

function isWorkingPhase(phase: AgentPhase): boolean {
  return phase === 'thinking' || phase === 'acting' || phase === 'review' || phase === 'paused';
}

export function OverlayPanel(props: OverlayPanelProps) {
  const {
    phase,
    statusLabel,
    panelTheme,
    source,
    modelLabel,
    logs,
    currentSay,
    input,
    onInputChange,
    onSubmit,
    onStop,
    onMinimize,
    onOpenSettings,
    pendingReview,
    onReview,
    pausedReason,
    onResume,
    notice,
    voiceMode,
    onVoiceModeChange,
    voiceListening,
    voiceSupported,
    voiceInterim,
    voiceMuted,
    onToggleMute,
    onVoiceReplyToggle,
    voiceReplies,
    shortcutLabel,
    appMode,
    onPanelDragStart,
    onRecenter,
    inputRef,
    stepCount,
    suggestions,
    onSuggestion,
  } = props;

  const feedRef = useRef<HTMLDivElement>(null);
  const chipList = suggestions.length ? suggestions : SUGGESTIONS;


  useEffect(() => {
    if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight;
  }, [logs.length, currentSay]);

  const working = isWorkingPhase(phase);
  const displayInput = input || (voiceMode && !voiceMuted ? voiceInterim : '');
  const recentLogs = logs.slice(-3);
  const showWelcome = phase === 'idle' && logs.length === 0 && !currentSay;
  const lastLog = recentLogs[recentLogs.length - 1];
  const sayIsDuplicate = Boolean(currentSay && lastLog && lastLog.kind === 'agent' && lastLog.text === currentSay);
  const showThinking = (phase === 'thinking' || phase === 'acting') && !currentSay && !recentLogs.length;
  const submitLabel = working ? 'Send this instruction to steer the current task' : 'Send instruction';

  const submit = () => {
    if (!input.trim() && !(voiceMode && !voiceMuted && voiceInterim.trim())) return;
    onSubmit();
  };

  return (
    <section
      className={`agent-panel panel-${panelTheme} ${working ? 'is-working' : ''} ${phase === 'review' ? 'needs-review' : ''}`}
      aria-label="OpenSkydive control panel"
    >
      <div
        className="panel-head"
        onPointerDown={onPanelDragStart}
        onDoubleClick={onRecenter}
        title="Drag to move. Double-click to center."
      >
        <div className="panel-brand">
          <BrandMark size={27} />
          <span className="panel-name">OpenSkydive</span>
          <span className={`phase-pill phase-${phase}`}>
            <span className="phase-dot" />
            {statusLabel}
          </span>
        </div>
        <div className="panel-head-actions">
          <span className="planner-chip" title={source === 'openai' ? `Plan from ${modelLabel}` : 'No API key needed for demo tasks'}>
            <Sparkles size={11} strokeWidth={2.4} />
            {modelLabel}
          </span>
          <button type="button" className="panel-icon-btn" aria-label="Open settings" title="Settings" onClick={onOpenSettings}>
            <SettingsIcon size={16} />
          </button>
          <button
            type="button"
            className="panel-icon-btn"
            aria-label="Minimize OpenSkydive"
            title={`Minimize (${shortcutLabel})`}
            onClick={onMinimize}
          >
            <Minus size={17} />
          </button>
        </div>
      </div>

      <div className="panel-body">
        {showWelcome ? (
          <div className="panel-welcome">
            <div className="welcome-copy">
              <h2>What should we do on your computer?</h2>
              <p>
                {appMode === 'demo'
                  ? 'Ask in your own words. I can work across the demo apps, draw on the screen, and pause whenever you take over.'
                  : 'Tell me what to do on this computer. Watch the live mirror, review risky steps, and stop me at any moment.'}
              </p>
            </div>
            <div className="suggestion-row">
              {chipList.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  className="suggestion-chip"
                  onClick={() => onSuggestion(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="panel-conversation">
            {recentLogs.length > 0 && (
              <div className="panel-feed" ref={feedRef}>
                {recentLogs.map((entry) => {
                  const Icon = LOG_ICONS[entry.kind] || Sparkles;
                  return (
                    <div key={entry.id} className={`feed-row feed-${entry.kind}`}>
                      <span className="feed-icon">
                        <Icon size={12} strokeWidth={2.3} />
                      </span>
                      <span className="feed-text">{entry.text}</span>
                    </div>
                  );
                })}
              </div>
            )}
            {showThinking && (
              <div className="panel-thinking">
                <LoaderCircle size={15} className="spin" />
                <span>{phase === 'thinking' ? 'Looking at the screen…' : 'Carrying out the step…'}</span>
              </div>
            )}
            {currentSay && !sayIsDuplicate && (
              <div className="panel-say">
                <span className="say-mark">
                  <Sparkles size={14} strokeWidth={2.2} />
                </span>
                <p>{currentSay}</p>
              </div>
            )}
            {phase === 'paused' && !pausedReason && (
              <div className="panel-thinking">
                <LoaderCircle size={15} className="spin" />
                <span>Paused — waiting for you to resume.</span>
              </div>
            )}
          </div>
        )}

        {pendingReview && (
          <div className="review-card" role="alertdialog" aria-label="Review this action before it runs">
            <span className="review-icon">
              <ShieldAlert size={19} strokeWidth={2.1} />
            </span>
            <div className="review-copy">
              <span className="review-kicker">Review before I continue</span>
              <strong>{pendingReview.title}</strong>
              <p>{pendingReview.detail}</p>
            </div>
            <div className="review-actions">
              <button type="button" className="ghost-button" onClick={() => onReview(false)}>
                Skip
              </button>
              <button type="button" className="review-approve" onClick={() => onReview(true)}>
                <Check size={15} strokeWidth={2.6} /> Approve
              </button>
            </div>
          </div>
        )}

        {phase === 'paused' && pausedReason === 'takeover' && (
          <div className="paused-banner" role="status">
            <span className="paused-icon">
              <Hand size={18} strokeWidth={2.1} />
            </span>
            <div>
              <strong>You&apos;re in control</strong>
              <p>I paused when you moved onto the screen. Work directly. I&apos;ll wait.</p>
            </div>
            <button type="button" className="resume-button" onClick={onResume}>
              Resume agent
            </button>
          </div>
        )}

        {notice && (
          <div className={`panel-notice notice-${notice.kind}`} role="status">
            <CircleAlert size={14} />
            <span>{notice.text}</span>
          </div>
        )}
      </div>

      <div className="panel-compose">
        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="composer-field">
            <input
              ref={inputRef}
              className="composer-input"
              value={displayInput}
              placeholder={
                phase === 'review'
                  ? 'Approve or skip the action above…'
                  : working
                    ? 'Steer the task while it runs…'
                    : voiceMode && !voiceMuted
                      ? 'Listening… speak, or type here'
                      : 'Ask OpenSkydive to do something…'
              }
              aria-label="Instruction for OpenSkydive"
              autoComplete="off"
              spellCheck={false}
              disabled={phase === 'review'}
              onChange={(event) => onInputChange(event.target.value)}
            />
            {working && (
              <span className="composer-step" title="Steps in this task">
                step {Math.max(1, stepCount)}
              </span>
            )}
            <button
              type="submit"
              className="composer-send"
              aria-label={submitLabel}
              title={submitLabel}
              disabled={!input.trim() || phase === 'review'}
            >
              <ArrowUp size={17} strokeWidth={2.6} />
            </button>
          </div>
          {working && (
            <button type="button" className="stop-button" onClick={onStop} title="Stop the current task">
              <Square size={11} fill="currentColor" strokeWidth={0} /> Stop
            </button>
          )}
        </form>

        <div className="panel-controls">
          <div className="mode-switch" role="group" aria-label="Input mode">
            <button
              type="button"
              className={!voiceMode ? 'active' : ''}
              aria-pressed={!voiceMode}
              onClick={() => onVoiceModeChange(false)}
              title="Typing mode (⌘D / Ctrl+D to switch)"
            >
              <Keyboard size={13} /> Type
            </button>
            <button
              type="button"
              className={voiceMode ? 'active' : ''}
              aria-pressed={voiceMode}
              onClick={() => onVoiceModeChange(true)}
              title="Voice mode (⌘D / Ctrl+D to switch)"
            >
              <Mic size={13} /> Voice
            </button>
          </div>

          {voiceMode && (
            <>
              <button
                type="button"
                className={`voice-mute ${voiceMuted ? 'muted' : ''}`}
                aria-label={voiceMuted ? 'Unmute microphone' : 'Mute microphone'}
                title={voiceMuted ? 'Unmute microphone' : 'Mute microphone'}
                onClick={onToggleMute}
              >
                {voiceMuted ? <MicOff size={13} /> : <Mic size={13} />}
                {voiceMuted ? 'Muted' : voiceListening ? 'Listening' : voiceSupported ? 'Starting…' : 'No voice'}
                {!voiceMuted && (
                  <span className={`voice-bars ${voiceListening ? 'on' : ''}`} aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </button>
              <button
                type="button"
                className={`voice-reply ${voiceReplies ? 'on' : ''}`}
                aria-label={voiceReplies ? 'Turn spoken replies off' : 'Turn spoken replies on'}
                aria-pressed={voiceReplies}
                title={voiceReplies ? 'Spoken replies are on' : 'Spoken replies are off'}
                onClick={onVoiceReplyToggle}
              >
                {voiceReplies ? <Volume2 size={13} /> : <VolumeX size={13} />}
              </button>
            </>
          )}

          <span className="controls-spacer" />
          <span className="drag-hint" aria-hidden="true">
            <GripHorizontal size={13} /> drag
          </span>
          <span className="shortcut-hint">
            <kbd>{shortcutLabel}</kbd> open <span className="hint-sep">·</span> <kbd>⌘D</kbd> voice{' '}
            <span className="hint-sep">·</span> <kbd>Esc</kbd> <kbd>Esc</kbd> stop
          </span>
        </div>
      </div>

      <div className="panel-foot">
        <span>
          <span className="privacy-dot" /> Screen frames and audio stay in memory. Nothing is uploaded except the
          current planning step.
        </span>
        <span className="panel-foot-right">{appMode === 'demo' ? 'Safe demo workspace' : 'This computer · local bridge'}</span>
      </div>
    </section>
  );
}

export { SHORTCUT_OPTIONS };
export type { AgentPhase, LogEntry, PendingReview };
