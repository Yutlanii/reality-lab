import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { SimulationEngine } from '../../simulations/core/engine';
import { Icon } from '../../components/Icon';
import { Camera2D } from './camera';
import { useCanvas2D } from './useCanvas';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEngine = SimulationEngine<any, any>;

export interface Bounds {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
}

export interface DragHandle {
  id: string;
  cursor?: string;
  data?: unknown;
}

export interface SceneInteraction {
  /** Return a handle if the pointer is over a draggable/clickable object (world + screen coords). */
  hitTest?: (wx: number, wy: number, sx: number, sy: number, cam: Camera2D) => DragHandle | null;
  onDragStart?: (h: DragHandle, wx: number, wy: number) => void;
  onDrag?: (h: DragHandle, wx: number, wy: number, cam: Camera2D) => void;
  onDragEnd?: (h: DragHandle) => void;
  /** Click on empty space (no drag). Return true if handled (suppresses nothing else). */
  onClick?: (wx: number, wy: number, cam: Camera2D) => boolean | void;
  /** Keyboard handling while the canvas is focused. Return true if handled. */
  onKey?: (e: KeyboardEvent) => boolean;
  /** Cursor for empty space (e.g. crosshair for a placement tool). */
  emptyCursor?: () => string;
}

interface Props {
  engine: AnyEngine;
  draw: (ctx: CanvasRenderingContext2D, cam: Camera2D, info: { width: number; height: number }) => void;
  /** World rectangle that should be visible by default. */
  fitBounds: () => Bounds;
  /** Re-fit automatically when this key changes and the user has not moved the camera. */
  fitKey?: unknown;
  interaction?: SceneInteraction;
  ariaLabel: string;
  description?: string;
  overlay?: ReactNode;
  onHover?: (p: { x: number; y: number } | null, cam: Camera2D) => void;
  /** Extra redraw trigger. */
  version?: unknown;
  /** Vertical alignment of fitted content when there is spare room ('bottom' keeps the ground down). */
  align?: 'center' | 'bottom';
  /** Equal pixel margin around fitted content. */
  margin?: number;
  minScale?: number;
  maxScale?: number;
  /** Register an imperative redraw function (for overlays that change without engine events). */
  invalidateRef?: React.MutableRefObject<(() => void) | null>;
}

export function SceneCanvas({ engine, draw, fitBounds, fitKey, interaction, ariaLabel, description, overlay, onHover, version, margin = 48, align = 'center', minScale, maxScale, invalidateRef }: Props) {
  const camRef = useRef(new Camera2D());
  const userMoved = useRef(false);
  const lastFitKey = useRef<unknown>(Symbol('init'));
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const fitRef = useRef(fitBounds);
  fitRef.current = fitBounds;
  const [cursor, setCursor] = useState('grab');
  const [moved, setMoved] = useState(false);

  const doFit = useCallback(() => {
    const b = fitRef.current();
    const small = camRef.current.width < 520;
    // Leave room for the guided-experiment card when it is open on the right.
    const card = !small && !!canvasRef.current?.closest('[data-card="open"]');
    camRef.current.fit(b.xmin, b.xmax, b.ymin, b.ymax, margin, { ...(small ? { top: 8, bottom: 56 } : { top: 40, right: card ? 380 : 40, bottom: 64 }), align });
  }, [margin]);

  const { canvasRef, invalidate } = useCanvas2D(
    ({ ctx, width, height }) => {
      const cam = camRef.current;
      cam.setViewport(width, height);
      if (minScale !== undefined) cam.minScale = minScale;
      if (maxScale !== undefined) cam.maxScale = maxScale;
      if (!userMoved.current && lastFitKey.current !== fitKey) {
        lastFitKey.current = fitKey;
        doFit();
      }
      drawRef.current(ctx, cam, { width, height });
    },
    (w, h) => {
      camRef.current.setViewport(w, h);
      if (!userMoved.current) doFit();
    },
  );

  useEffect(() => {
    if (invalidateRef) invalidateRef.current = invalidate;
  }, [invalidate, invalidateRef]);

  useEffect(() => {
    const a = engine.onFrame(invalidate);
    const b = engine.onChange(invalidate);
    return () => { a(); b(); };
  }, [engine, invalidate]);

  useEffect(() => {
    invalidate();
  }, [version, fitKey, invalidate]);

  const markMoved = () => {
    userMoved.current = true;
    setMoved(true);
  };

  const fitNow = () => {
    userMoved.current = false;
    setMoved(false);
    doFit();
    invalidate();
  };

  const zoomBy = (factor: number) => {
    const cam = camRef.current;
    cam.zoomAt(cam.width / 2, cam.height / 2, factor);
    markMoved();
    invalidate();
  };

  // ---------------------------------------------------------------- pointer handling
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ mode: 'pan' | 'object' | 'pinch'; handle?: DragHandle; startX: number; startY: number; lastX: number; lastY: number; moved: boolean; pinchDist?: number } | null>(null);

  const local = (e: React.PointerEvent | React.WheelEvent | PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const canvas = canvasRef.current!;
    canvas.focus({ preventScroll: true });
    canvas.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const cam = camRef.current;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current = { mode: 'pinch', startX: p.x, startY: p.y, lastX: (a!.x + b!.x) / 2, lastY: (a!.y + b!.y) / 2, moved: true, pinchDist: Math.hypot(a!.x - b!.x, a!.y - b!.y) };
      return;
    }
    const wx = cam.toWorldX(p.x), wy = cam.toWorldY(p.y);
    const h = e.button === 0 ? interaction?.hitTest?.(wx, wy, p.x, p.y, cam) : null;
    if (h) {
      drag.current = { mode: 'object', handle: h, startX: p.x, startY: p.y, lastX: p.x, lastY: p.y, moved: false };
      interaction?.onDragStart?.(h, wx, wy);
      setCursor('grabbing');
    } else {
      drag.current = { mode: 'pan', startX: p.x, startY: p.y, lastX: p.x, lastY: p.y, moved: false };
      setCursor(interaction?.emptyCursor?.() === 'crosshair' ? 'crosshair' : 'grabbing');
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = local(e);
    const cam = camRef.current;
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, p);
    const d = drag.current;
    if (d) {
      if (d.mode === 'pinch' && pointers.current.size >= 2) {
        const [a, b] = [...pointers.current.values()];
        const cx = (a!.x + b!.x) / 2, cy = (a!.y + b!.y) / 2;
        const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        cam.panPixels(cx - d.lastX, cy - d.lastY);
        if (d.pinchDist && dist > 0) cam.zoomAt(cx, cy, dist / d.pinchDist);
        d.pinchDist = dist; d.lastX = cx; d.lastY = cy;
        markMoved();
        invalidate();
        return;
      }
      if (Math.hypot(p.x - d.startX, p.y - d.startY) > 3) d.moved = true;
      if (d.mode === 'object' && d.handle) {
        interaction?.onDrag?.(d.handle, cam.toWorldX(p.x), cam.toWorldY(p.y), cam);
      } else if (d.mode === 'pan' && d.moved) {
        cam.panPixels(p.x - d.lastX, p.y - d.lastY);
        markMoved();
        invalidate();
      }
      d.lastX = p.x; d.lastY = p.y;
    } else {
      const h = interaction?.hitTest?.(cam.toWorldX(p.x), cam.toWorldY(p.y), p.x, p.y, cam);
      setCursor(h ? h.cursor ?? 'grab' : interaction?.emptyCursor?.() ?? 'grab');
    }
    onHover?.({ x: cam.toWorldX(p.x), y: cam.toWorldY(p.y) }, cam);
  };

  const endPointer = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    if (!d) return;
    if (d.mode === 'pinch') {
      if (pointers.current.size < 2) drag.current = null;
      return;
    }
    const cam = camRef.current;
    if (d.mode === 'object' && d.handle) interaction?.onDragEnd?.(d.handle);
    if (d.mode === 'pan' && !d.moved && e.type === 'pointerup') {
      const p = local(e);
      interaction?.onClick?.(cam.toWorldX(p.x), cam.toWorldY(p.y), cam);
    }
    drag.current = null;
    setCursor(interaction?.emptyCursor?.() ?? 'grab');
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Non-passive wheel listener so the page does not scroll while zooming.
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
      camRef.current.zoomAt(e.clientX - r.left, e.clientY - r.top, factor);
      userMoved.current = true;
      setMoved(true);
      invalidate();
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [canvasRef, invalidate]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (interaction?.onKey?.(e.nativeEvent)) { e.preventDefault(); return; }
    const cam = camRef.current;
    const panStep = 40;
    switch (e.key) {
      case '+': case '=': zoomBy(1.25); break;
      case '-': case '_': zoomBy(0.8); break;
      case 'f': case 'F': case '0': fitNow(); break;
      case 'ArrowLeft': cam.panPixels(panStep, 0); markMoved(); invalidate(); break;
      case 'ArrowRight': cam.panPixels(-panStep, 0); markMoved(); invalidate(); break;
      case 'ArrowUp': cam.panPixels(0, panStep); markMoved(); invalidate(); break;
      case 'ArrowDown': cam.panPixels(0, -panStep); markMoved(); invalidate(); break;
      default: return;
    }
    e.preventDefault();
  };

  return (
    <div className="scene">
      <canvas
        ref={canvasRef}
        className="scene__canvas"
        style={{ cursor }}
        tabIndex={0}
        role="img"
        aria-label={ariaLabel}
        aria-describedby={description ? 'scene-desc' : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerLeave={() => onHover?.(null, camRef.current)}
        onDoubleClick={fitNow}
        onKeyDown={onKeyDown}
      />
      {description && <p id="scene-desc" className="sr-only" aria-live="polite">{description}</p>}
      {overlay}
      <div className="scene__view-tools" role="toolbar" aria-label="Vista">
        <button type="button" className="icon-btn icon-btn--glass" onClick={() => zoomBy(1.25)} aria-label="Acercar" title="Acercar (+)"><Icon name="plus" /></button>
        <button type="button" className="icon-btn icon-btn--glass" onClick={() => zoomBy(0.8)} aria-label="Alejar" title="Alejar (−)"><Icon name="minus" /></button>
        <button type="button" className={`icon-btn icon-btn--glass ${moved ? 'is-attention' : ''}`} onClick={fitNow} aria-label="Encuadrar" title="Encuadrar (F)"><Icon name="fit" /></button>
      </div>
    </div>
  );
}
