import { useId } from 'react';
import { X } from 'lucide-react';
import type { AgentOverlay } from '../types';

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function boundsFor(overlay: AgentOverlay): Bounds | null {
  if (overlay.kind === 'arrow') {
    return {
      minX: Math.min(overlay.x, overlay.toX ?? overlay.x),
      minY: Math.min(overlay.y, overlay.toY ?? overlay.y),
      maxX: Math.max(overlay.x, overlay.toX ?? overlay.x),
      maxY: Math.max(overlay.y, overlay.toY ?? overlay.y),
    };
  }
  if (overlay.kind === 'freehand' && overlay.points?.length) {
    return overlay.points.reduce<Bounds>(
      (acc, p) => ({
        minX: Math.min(acc.minX, p.x),
        minY: Math.min(acc.minY, p.y),
        maxX: Math.max(acc.maxX, p.x),
        maxY: Math.max(acc.maxY, p.y),
      }),
      { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
    );
  }
  return null;
}

function clampPercent(value: number): number {
  return Math.max(0.5, Math.min(99.5, value / 10));
}

/**
 * Draws the agent's annotations over a screen. Coordinates are normalized 0..1000,
 * so the same layer works on the demo workspace and on a real desktop mirror.
 */
export function OverlayLayer({
  overlays,
  onRemove,
}: {
  overlays: AgentOverlay[];
  onRemove?: (id: string) => void;
}) {
  const markerId = `os-arrow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  if (!overlays.length) return null;

  return (
    <div className="overlay-layer" aria-live="polite">
      {overlays.some((o) => o.kind === 'arrow') && (
        <svg className="overlay-svg" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <marker id={markerId} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
            </marker>
          </defs>
          {overlays
            .filter((o) => o.kind === 'arrow')
            .map((o, index) => (
              <line
                key={o.id || `arrow-${index}`}
                x1={o.x}
                y1={o.y}
                x2={o.toX}
                y2={o.toY}
                stroke={o.color || 'var(--accent)'}
                strokeWidth="5"
                strokeLinecap="round"
                markerEnd={`url(#${markerId})`}
                vectorEffect="non-scaling-stroke"
              />
            ))}
        </svg>
      )}

      {overlays.some((o) => o.kind === 'freehand') && (
        <svg className="overlay-svg" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
          {overlays
            .filter((o) => o.kind === 'freehand' && o.points?.length)
            .map((o, index) => (
              <polyline
                key={o.id || `freehand-${index}`}
                points={(o.points || []).map((p) => `${p.x},${p.y}`).join(' ')}
                fill="none"
                stroke={o.color || 'var(--accent)'}
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
        </svg>
      )}

      {overlays.map((overlay, index) => {
        const key = overlay.id || `${overlay.kind}-${index}`;
        const stroke = overlay.color || 'var(--accent)';

        if (overlay.kind === 'circle' || overlay.kind === 'box') {
          const w = Math.max(1, overlay.w ?? 90);
          const h = Math.max(1, overlay.h ?? 90);
          return (
            <div
              key={key}
              className={`overlay-entry overlay-entry-shape overlay-entry-${overlay.kind}`}
              data-overlay-id={overlay.id}
              style={{
                left: `${clampPercent(overlay.x - w / 2)}%`,
                top: `${clampPercent(overlay.y - h / 2)}%`,
                width: `${Math.min(100, w / 10)}%`,
                height: `${Math.min(100, h / 10)}%`,
                color: stroke,
                borderColor: stroke,
              }}
            >
              {onRemove && overlay.id && (
                <button
                  type="button"
                  className="overlay-remove"
                  aria-label="Remove drawing"
                  title="Remove drawing"
                  onClick={() => onRemove(overlay.id as string)}
                >
                  <X size={12} strokeWidth={3} />
                </button>
              )}
            </div>
          );
        }

        if (overlay.kind === 'text') {
          return (
            <div
              key={key}
              className="overlay-entry overlay-entry-text"
              data-overlay-id={overlay.id}
              style={{
                left: `${clampPercent(overlay.x)}%`,
                top: `${clampPercent(overlay.y)}%`,
                maxWidth: overlay.w ? `${Math.max(12, overlay.w / 10)}%` : '42%',
              }}
            >
              <span className="overlay-text" style={{ background: stroke }}>
                {overlay.text}
              </span>
              {onRemove && overlay.id && (
                <button
                  type="button"
                  className="overlay-remove overlay-remove-text"
                  aria-label="Remove note"
                  title="Remove note"
                  onClick={() => onRemove(overlay.id as string)}
                >
                  <X size={12} strokeWidth={3} />
                </button>
              )}
            </div>
          );
        }

        const bounds = boundsFor(overlay);
        if (!bounds) return null;
        return (
          <div
            key={key}
            className="overlay-entry overlay-entry-float"
            data-overlay-id={overlay.id}
            style={{
              left: `${clampPercent(bounds.minX)}%`,
              top: `${clampPercent(bounds.minY)}%`,
            }}
          >
            {onRemove && overlay.id && (
              <button
                type="button"
                className="overlay-remove"
                aria-label="Remove drawing"
                title="Remove drawing"
                onClick={() => onRemove(overlay.id as string)}
              >
                <X size={12} strokeWidth={3} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
