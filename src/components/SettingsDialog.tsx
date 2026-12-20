import { Check, KeyRound, RotateCcw, Terminal, X } from 'lucide-react';
import type { HealthResponse, Settings, Usage } from '../types';
import { SHORTCUT_OPTIONS } from '../types';
import { BrandMark } from './AppIcon';

interface SettingsDialogProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
  onResetMemory: () => void;
  usage: Usage;
  health: HealthResponse | null;
  healthError: string;
  appMode: 'demo' | 'desktop';
  memoryEntries: number;
}

const ACCENTS: { id: Settings['accent']; label: string; color: string }[] = [
  { id: 'sky', label: 'Sky', color: '#5cebff' },
  { id: 'mint', label: 'Mint', color: '#5af0b3' },
  { id: 'amber', label: 'Amber', color: '#ffc35c' },
  { id: 'rose', label: 'Rose', color: '#ff8aa8' },
];

const THEMES: { id: Settings['panelTheme']; label: string }[] = [
  { id: 'midnight', label: 'Midnight' },
  { id: 'graphite', label: 'Graphite' },
  { id: 'daylight', label: 'Daylight' },
];

const ACTION_SPEEDS: { id: Settings['actionSpeed']; label: string; hint: string }[] = [
  { id: 'deliberate', label: 'Deliberate', hint: 'Slow pointer. Easy to follow.' },
  { id: 'balanced', label: 'Balanced', hint: 'The default pace.' },
  { id: 'fast', label: 'Fast', hint: 'Quick clicks and typing.' },
];

function formatUsageTime(totalSeconds: number): string {
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return `${minutes}m ${seconds}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function GithubMark({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

export function SettingsDialog(props: SettingsDialogProps) {
  const { settings, onChange, onClose, onResetMemory, usage, health, healthError, appMode, memoryEntries } = props;
  const plannerOnline = health?.planner === 'openai';

  return (
    <div
      className="settings-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="settings-dialog" role="dialog" aria-modal="true" aria-label="OpenSkydive settings">
        <header className="settings-head">
          <div className="settings-title">
            <BrandMark size={32} />
            <div>
              <span className="eyebrow">OpenSkydive</span>
              <h2>Skydive settings</h2>
            </div>
          </div>
          <button type="button" className="panel-icon-btn" aria-label="Close settings" title="Close settings" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="settings-body">
          <div className="settings-column">
            <section className="settings-section">
              <div className="settings-section-head">
                <h3>Control</h3>
                <span>Changes apply right away.</span>
              </div>

              <label className="settings-field">
                <span className="settings-label">Open / minimize shortcut</span>
                <select
                  value={settings.shortcut}
                  data-agent="settings.shortcut"
                  data-agent-name="Open shortcut"
                  data-agent-role="combobox"
                  onChange={(event) => onChange({ shortcut: event.target.value as Settings['shortcut'] })}
                >
                  {SHORTCUT_OPTIONS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <small>Works from any tab in this app. Choose a shortcut your system does not use.</small>
              </label>

              <div className="settings-field">
                <span className="settings-label">Action speed</span>
                <div className="segmented three" role="group" aria-label="Action speed">
                  {ACTION_SPEEDS.map((speed) => (
                    <button
                      key={speed.id}
                      type="button"
                      className={settings.actionSpeed === speed.id ? 'active' : ''}
                      aria-pressed={settings.actionSpeed === speed.id}
                      onClick={() => onChange({ actionSpeed: speed.id })}
                      data-agent={`settings.actionSpeed.${speed.id}`}
                      data-agent-name={`Action speed ${speed.label}`}
                      data-agent-role="button"
                    >
                      {speed.label}
                    </button>
                  ))}
                </div>
                <small>{ACTION_SPEEDS.find((speed) => speed.id === settings.actionSpeed)?.hint}</small>
              </div>

              <div className="settings-field">
                <span className="settings-label">Model speed</span>
                <div className="segmented two" role="group" aria-label="Model speed">
                  <button
                    type="button"
                    className={settings.modelSpeed === 'default' ? 'active' : ''}
                    aria-pressed={settings.modelSpeed === 'default'}
                    onClick={() => onChange({ modelSpeed: 'default' })}
                    data-agent="settings.modelSpeed.default"
                    data-agent-name="Model speed Default"
                    data-agent-role="button"
                  >
                    Default
                  </button>
                  <button
                    type="button"
                    className={settings.modelSpeed === 'fastest' ? 'active' : ''}
                    aria-pressed={settings.modelSpeed === 'fastest'}
                    onClick={() => onChange({ modelSpeed: 'fastest' })}
                    data-agent="settings.modelSpeed.fastest"
                    data-agent-name="Model speed Fastest"
                    data-agent-role="button"
                  >
                    Fastest
                  </button>
                </div>
                <small>
                  {health?.fastModel
                    ? `Fastest uses ${health.fastModel}. Default uses ${health.model}.`
                    : `Fastest uses ${health?.model || 'the same model'} unless OPENAI_FAST_MODEL is set. Model speed applies on the next task.`}
                </small>
              </div>

              <label className="settings-field">
                <span className="settings-label">Custom instructions</span>
                <textarea
                  rows={3}
                  value={settings.customInstructions}
                  placeholder="Example: Use Apple Mail for email. Keep answers short. Ask before opening new tabs."
                  data-agent="settings.instructions"
                  data-agent-name="Custom instructions"
                  data-agent-role="textbox"
                  onChange={(event) => onChange({ customInstructions: event.target.value })}
                />
                <small>These become working preferences for the planner. Safety review rules always win.</small>
              </label>

              <div className="toggle-row">
                <div>
                  <strong>Spoken replies in Voice mode</strong>
                  <span>Read short agent responses aloud. Turn this off if you only want text.</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.voiceReplies}
                  aria-label="Spoken replies in Voice mode"
                  className={`switch ${settings.voiceReplies ? 'on' : ''}`}
                  onClick={() => onChange({ voiceReplies: !settings.voiceReplies })}
                >
                  <span />
                </button>
              </div>

              <div className="toggle-row">
                <div>
                  <strong>Keep focus in OpenSkydive</strong>
                  <span>In real desktop mode, start typing and the panel takes your keys. Paused while you use the demo apps.</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.keepFocus}
                  aria-label="Keep focus in OpenSkydive"
                  className={`switch ${settings.keepFocus ? 'on' : ''}`}
                  onClick={() => onChange({ keepFocus: !settings.keepFocus })}
                >
                  <span />
                </button>
              </div>
            </section>
          </div>

          <div className="settings-column">
            <section className="settings-section">
              <div className="settings-section-head">
                <h3>Overlay style</h3>
                <span>Or just ask: “make the overlay background graphite”.</span>
              </div>
              <div className="settings-field">
                <span className="settings-label">Accent and drawing color</span>
                <div className="accent-swatches" role="group" aria-label="Accent color">
                  {ACCENTS.map((accent) => (
                    <button
                      key={accent.id}
                      type="button"
                      className={`accent-swatch ${settings.accent === accent.id ? 'active' : ''}`}
                      aria-label={`${accent.label} accent`}
                      aria-pressed={settings.accent === accent.id}
                      data-agent={`settings.accent.${accent.id}`}
                      data-agent-name={`${accent.label} accent color`}
                      data-agent-role="button"
                      onClick={() => onChange({ accent: accent.id })}
                      style={{ ['--swatch' as string]: accent.color }}
                    >
                      <span style={{ background: accent.color }} />
                      {accent.label}
                      {settings.accent === accent.id && <Check size={13} strokeWidth={3} />}
                    </button>
                  ))}
                </div>
              </div>
              <div className="settings-field">
                <span className="settings-label">Panel theme</span>
                <div className="theme-options" role="group" aria-label="Panel theme">
                  {THEMES.map((theme) => (
                    <button
                      key={theme.id}
                      type="button"
                      className={`theme-option theme-option-${theme.id} ${settings.panelTheme === theme.id ? 'active' : ''}`}
                      aria-pressed={settings.panelTheme === theme.id}
                      data-agent={`settings.theme.${theme.id}`}
                      data-agent-name={`${theme.label} overlay theme`}
                      data-agent-role="button"
                      onClick={() => onChange({ panelTheme: theme.id })}
                    >
                      <span className="theme-preview">
                        <i />
                        <i />
                        <i />
                      </span>
                      {theme.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="settings-section">
              <div className="settings-section-head">
                <h3>Planner</h3>
                <span>{appMode === 'demo' ? 'Demo workspace active' : 'This computer active'}</span>
              </div>
              <div className={`planner-status ${plannerOnline ? 'online' : ''}`}>
                <span className="planner-status-icon">{plannerOnline ? <KeyRound size={17} /> : <Terminal size={17} />}</span>
                <div>
                  <strong>
                    {healthError
                      ? 'API server is offline'
                      : plannerOnline
                        ? `AI planner connected · ${health?.model}`
                        : 'Built-in demo planner'}
                  </strong>
                  <p>
                    {healthError
                      ? healthError
                      : plannerOnline
                        ? `OpenAI-compatible endpoint. ${health?.fastModel ? `Fastest model: ${health.fastModel}.` : 'Fastest reuses the default model unless OPENAI_FAST_MODEL is set.'}`
                        : 'No key needed for demo tasks: notes, calendar, browser, cells, email, files, and pointing. Add OPENAI_API_KEY to .env for open-ended tasks and real desktop control.'}
                  </p>
                </div>
              </div>
              <div className="settings-usage">
                <div>
                  <span>Tasks</span>
                  <strong>{usage.tasks}</strong>
                </div>
                <div>
                  <span>Steps</span>
                  <strong>{usage.steps}</strong>
                </div>
                <div>
                  <span>Active time</span>
                  <strong>{formatUsageTime(usage.seconds)}</strong>
                </div>
                <div>
                  <span>Memory entries</span>
                  <strong>{memoryEntries}</strong>
                </div>
              </div>
              <button type="button" className="ghost-button wide" onClick={onResetMemory}>
                <RotateCcw size={14} /> Reset memory
              </button>
              <small className="settings-footnote">
                Reset memory clears the activity log and the planner&apos;s short history in this browser. Screen frames and
                voice audio are never stored.
              </small>
            </section>
          </div>
        </div>

        <footer className="settings-foot">
          <a href="https://github.com/itriedcoding/OpenSkydive" target="_blank" rel="noreferrer" className="settings-github">
            <GithubMark /> GitHub · MIT license
          </a>
          <span className="settings-foot-spacer" />
          <span className="settings-version">v{health?.version || '1.0.0'}</span>
          <button type="button" className="solid-button" onClick={onClose}>
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}
