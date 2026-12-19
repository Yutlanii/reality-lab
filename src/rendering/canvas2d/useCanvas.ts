import { useCallback, useEffect, useRef } from 'react';
import { settingsStore } from '../../persistence/app-state';
import { onThemeChange } from '../theme';

export interface CanvasFrame {
  ctx: CanvasRenderingContext2D;
  width: number; // CSS pixels
  height: number;
  dpr: number;
}

/**
 * Canvas lifecycle: HiDPI sizing via ResizeObserver, on-demand redraws
 * (`invalidate()` schedules at most one draw per animation frame), theme
 * changes and the "low quality" setting (renders at 1× device pixel ratio).
 */
export function useCanvas2D(draw: (f: CanvasFrame) => void, onResize?: (w: number, h: number) => void) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawRef = useRef(draw);
  const resizeRef = useRef(onResize);
  drawRef.current = draw;
  resizeRef.current = onResize;
  const raf = useRef(0);
  const size = useRef({ w: 0, h: 0, dpr: 1 });

  const render = useCallback(() => {
    raf.current = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { w, h, dpr } = size.current;
    if (w === 0 || h === 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawRef.current({ ctx, width: w, height: h, dpr });
  }, []);

  const invalidate = useCallback(() => {
    if (raf.current === 0) raf.current = requestAnimationFrame(render);
  }, [render]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const apply = () => {
      const rect = canvas.getBoundingClientRect();
      const quality = settingsStore.get().quality;
      const dpr = quality === 'low' ? 1 : Math.min(2.5, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (w !== size.current.w || h !== size.current.h || dpr !== size.current.dpr) {
        size.current = { w, h, dpr };
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        resizeRef.current?.(w, h);
      }
      // Draw synchronously after a resize to avoid a blank frame.
      if (raf.current) cancelAnimationFrame(raf.current);
      render();
    };
    const ro = new ResizeObserver(apply);
    ro.observe(canvas);
    apply();
    const offTheme = onThemeChange(invalidate);
    const offSettings = settingsStore.subscribe(apply);
    return () => {
      ro.disconnect();
      offTheme();
      offSettings();
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [invalidate, render]);

  return { canvasRef, invalidate, size };
}
