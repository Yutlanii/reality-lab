import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Icon } from '../../components/Icon';

export interface TourStep {
  /** CSS selector of the element to highlight; omitted = centred card. */
  target?: string;
  title: string;
  body: string;
}

interface Rect { x: number; y: number; w: number; h: number }

/**
 * Coach marks: dims the page, cuts a hole around the target element and shows
 * a short explanation next to it. Steps whose target is not on screen are skipped.
 */
export function Tour({ steps, open, onClose }: { steps: TourStep[]; open: boolean; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const available = steps.filter((s) => !s.target || isVisible(document.querySelector(s.target)));
  const step = available[Math.min(i, available.length - 1)];

  useEffect(() => { if (open) setI(0); }, [open]);

  const measure = useCallback(() => {
    if (!step?.target) { setRect(null); return; }
    const el = document.querySelector(step.target);
    if (!el) { setRect(null); return; }
    const r = el.getBoundingClientRect();
    setRect({ x: r.left, y: r.top, w: r.width, h: r.height });
  }, [step]);

  useLayoutEffect(() => {
    if (!open) return;
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' || e.key === 'Enter') next();
      else if (e.key === 'ArrowLeft') setI((n) => Math.max(0, n - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open || !step) return null;
  const last = i >= available.length - 1;
  function next() { if (last) onClose(); else setI((n) => n + 1); }

  const pad = 8;
  const hole = rect ? { x: rect.x - pad, y: rect.y - pad, w: rect.w + pad * 2, h: rect.h + pad * 2 } : null;
  const pos = popoverPosition(hole);

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <svg className="tour__mask" width="100%" height="100%" aria-hidden="true">
        <defs>
          <mask id="tour-hole">
            <rect width="100%" height="100%" fill="white" />
            {hole && <rect x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx="14" fill="black" />}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="currentColor" mask="url(#tour-hole)" />
      </svg>
      {hole && <div className="tour__ring" style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h }} />}
      <div className="tour__pop" style={pos}>
        <p className="tour__count">{i + 1} de {available.length}</p>
        <h2 id="tour-title" className="tour__title">{step.title}</h2>
        <p className="tour__body">{step.body}</p>
        <div className="tour__foot">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>Saltar</button>
          <span className="tour__spacer" />
          {i > 0 && <button type="button" className="btn btn--sm" onClick={() => setI((n) => n - 1)}>Atrás</button>}
          <button type="button" className="btn btn--primary btn--sm" onClick={next} autoFocus>
            {last ? 'Empezar' : 'Siguiente'}{!last && <Icon name="arrowRight" size={14} />}
          </button>
        </div>
      </div>
    </div>
  );
}

function isVisible(el: Element | null): boolean {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function popoverPosition(hole: Rect | null): React.CSSProperties {
  const W = 340, H = 210, m = 16;
  const vw = window.innerWidth, vh = window.innerHeight;
  if (!hole) return { left: Math.max(m, (vw - W) / 2), top: Math.max(m, (vh - H) / 2), width: Math.min(W, vw - 2 * m) };
  const width = Math.min(W, vw - 2 * m);
  const clampX = (x: number) => Math.min(Math.max(m, x), vw - width - m);
  // Prefer below, then above, then left/right, then overlaid at the bottom.
  if (hole.y + hole.h + m + H < vh) return { left: clampX(hole.x + hole.w / 2 - width / 2), top: hole.y + hole.h + m, width };
  if (hole.y - m - H > 0) return { left: clampX(hole.x + hole.w / 2 - width / 2), top: hole.y - m - H, width };
  if (hole.x - m - width > 0) return { left: hole.x - m - width, top: Math.min(Math.max(m, hole.y), vh - H - m), width };
  if (hole.x + hole.w + m + width < vw) return { left: hole.x + hole.w + m, top: Math.min(Math.max(m, hole.y), vh - H - m), width };
  return { left: clampX((vw - width) / 2), top: vh - H - m, width };
}
