import { useCallback, useEffect, useRef, useState } from 'react';
import { useCanvas2D } from '../../rendering/canvas2d/useCanvas';
import { drawPlot, nearestIndex, type PlotLayout, type PlotOptions, type PlotSeries } from '../../rendering/charts/plot';
import { cssVar } from '../../rendering/theme';
import { formatNumber } from '../../utilities/format';

export interface PlotData {
  series: PlotSeries[];
  options: PlotOptions;
  xLabel: string;
  /** Units per series id, for the tooltip. */
  units: Record<string, string>;
  monotonicX: boolean;
}

interface Props {
  getData: () => PlotData;
  /** Subscribe to data changes; return an unsubscribe function. */
  subscribe?: (redraw: () => void) => () => void;
  /** Change this to force a redraw (e.g. when the data source changes). */
  version?: unknown;
  height?: number;
  ariaLabel: string;
}

interface Hover {
  x: number;
  y: number;
  rows: { label: string; color: string; value: string }[];
  xText: string;
}

/** Canvas plot with crosshair tooltip. Pure presentation: data is pulled through `getData`. */
export function PlotCanvas({ getData, subscribe, version, height = 180, ariaLabel }: Props) {
  const layout = useRef<PlotLayout | null>(null);
  const dataRef = useRef<PlotData | null>(null);
  const hoverPx = useRef<{ x: number; y: number } | null>(null);
  const [hover, setHover] = useState<Hover | null>(null);
  const getDataRef = useRef(getData);
  getDataRef.current = getData;

  const computeHover = useCallback(() => {
    const L = layout.current, D = dataRef.current, hp = hoverPx.current;
    if (!L || !D || !hp) { setHover(null); return; }
    const live = D.series.filter((s) => !s.ghost);
    const primary = live[0];
    if (!primary || primary.x.length === 0) { setHover(null); return; }
    let idx: number;
    if (D.monotonicX) idx = nearestIndex(primary.x, L.invX(hp.x), true);
    else {
      let best = -1, bd = Infinity;
      for (let i = 0; i < primary.x.length; i++) {
        const y = primary.y[i]!;
        if (!Number.isFinite(y)) continue;
        const d = Math.hypot(L.px(primary.x[i]!) - hp.x, L.py(y) - hp.y);
        if (d < bd) { bd = d; best = i; }
      }
      idx = best;
    }
    if (idx < 0) { setHover(null); return; }
    const xv = primary.x[idx]!;
    const rows = live.map((s) => {
      const i = s === primary || D.monotonicX === false ? idx : nearestIndex(s.x, xv, D.monotonicX);
      const v = s.y[i] ?? NaN;
      return { label: s.label, color: s.color, value: `${formatNumber(v, 5)} ${D.units[s.id] ?? ''}`.trim() };
    });
    const markerY = primary.y[idx]!;
    setHover({
      x: L.px(xv),
      y: Number.isFinite(markerY) && !(L.logY && markerY <= 0) ? L.py(markerY) : hp.y,
      rows,
      xText: `${D.xLabel} = ${formatNumber(xv, 5)} ${D.options.xUnit ?? ''}`.trim(),
    });
  }, []);

  const { canvasRef, invalidate } = useCanvas2D(({ ctx, width, height: h }) => {
    ctx.fillStyle = cssVar('--bg-2');
    ctx.fillRect(0, 0, width, h);
    const data = getDataRef.current();
    dataRef.current = data;
    layout.current = drawPlot(ctx, width, h, data.series, data.options);
    if (hoverPx.current) computeHover();
  });

  useEffect(() => {
    invalidate();
  }, [version, invalidate]);

  useEffect(() => {
    if (!subscribe) return;
    let last = 0;
    let t = 0;
    const off = subscribe(() => {
      const now = performance.now();
      if (now - last > 33) { last = now; invalidate(); }
      else if (!t) t = window.setTimeout(() => { t = 0; last = performance.now(); invalidate(); }, 34);
    });
    return () => { off(); if (t) clearTimeout(t); };
  }, [subscribe, invalidate]);

  const onMove = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    hoverPx.current = { x: e.clientX - r.left, y: e.clientY - r.top };
    computeHover();
  };
  const onLeave = () => {
    hoverPx.current = null;
    setHover(null);
  };

  return (
    <div className="plot" style={{ height }} onPointerMove={onMove} onPointerLeave={onLeave}>
      <canvas ref={canvasRef} className="plot__canvas" role="img" aria-label={ariaLabel} />
      {hover && layout.current && (
        <>
          <div className="plot__crosshair" style={{ left: hover.x, top: layout.current.top, height: layout.current.height }} />
          <div className="plot__dot" style={{ left: hover.x, top: hover.y }} />
          <div className={`plot__tooltip ${hover.x > (layout.current.left + layout.current.width) * 0.6 ? 'plot__tooltip--left' : ''}`} style={{ left: hover.x, top: layout.current.top }}>
            <div className="plot__tooltip-x">{hover.xText}</div>
            {hover.rows.map((r) => (
              <div key={r.label} className="plot__tooltip-row">
                <span className="swatch" style={{ background: r.color }} />
                <span className="plot__tooltip-label">{r.label}</span>
                <span className="plot__tooltip-value">{r.value}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
