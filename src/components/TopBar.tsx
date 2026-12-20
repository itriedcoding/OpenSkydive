import { Laptop, Monitor } from 'lucide-react';
import type { AppMode, HealthResponse } from '../types';
import { BrandMark } from './AppIcon';

interface TopBarProps {
  appMode: AppMode;
  onAppModeChange: (mode: AppMode) => void;
  health: HealthResponse | null;
  healthError: string;
  bridgeOk: boolean;
  running: boolean;
}

function GithubMark({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}

export function TopBar({ appMode, onAppModeChange, health, healthError, bridgeOk, running }: TopBarProps) {
  const plannerDemo = !healthError && health?.planner !== 'openai';
  const plannerLabel = healthError ? 'API offline' : health?.planner === 'openai' ? health.model : 'Built-in demo planner';

  return (
    <header className="topbar">
      <div className="topbar-left">
        <BrandMark size={25} />
        <span className="topbar-name">OpenSkydive</span>
        <span className="topbar-oss">OPEN SOURCE</span>
        <span className="topbar-version">v{health?.version || '1.0.0'}</span>
      </div>

      <div className="topbar-center">
        <div className="workspace-tabs" role="tablist" aria-label="Workspace">
          <button
            type="button"
            role="tab"
            aria-selected={appMode === 'demo'}
            className={appMode === 'demo' ? 'active' : ''}
            title="A safe demo desktop with Notes, Files, Browser, Sheets, Calendar, and Mail"
            onClick={() => onAppModeChange('demo')}
          >
            <Monitor size={14} /> Demo workspace
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={appMode === 'desktop'}
            className={appMode === 'desktop' ? 'active' : ''}
            title={running ? 'Stop the current task to switch' : 'Control your real desktop through the local bridge'}
            onClick={() => onAppModeChange('desktop')}
          >
            <Laptop size={14} /> This computer
            <span className={`tab-dot ${bridgeOk && health?.planner === 'openai' ? 'ok' : ''}`} />
          </button>
        </div>
      </div>

      <div className="topbar-right">
        <span className={`planner-pill ${healthError ? 'offline' : plannerDemo ? 'demo' : 'live'}`} title={plannerLabel}>
          <span className="planner-dot" />
          {plannerLabel}
        </span>
        <a
          className="topbar-github"
          href="https://github.com/itriedcoding/OpenSkydive"
          target="_blank"
          rel="noreferrer"
          aria-label="OpenSkydive on GitHub"
          title="OpenSkydive on GitHub"
        >
          <GithubMark />
        </a>
      </div>
    </header>
  );
}
