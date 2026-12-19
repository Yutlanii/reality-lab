import { cssVar, withAlpha } from '../theme';
import { formatNumber } from '../../utilities/format';
import { niceStep } from '../canvas2d/camera';

export interface PlotSeries {
  id: string;
  label: string;
  color: string; // resolved color
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  dashed?: boolean;
  width?: number;
  alpha?: number;
  markers?: boolean;
  /** Ghost series (archived runs) are drawn faded and skipped by the tooltip. */
  ghost?: boolean;
}

export interface PlotOptions {
  xUnit?: string;
  yUnit?: string;
  logY?: boolean;
  symmetric?: boolean;
  markerX?: number;
  /** Keep x and y scales equal (trajectory plots). */
  equalAspect?: boolean;
  includeZeroY?: boolean;
}

export interface PlotLayout {
  left: number;
  top: number;
  width: number;
  height: number;
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  logY: boolean;
  px: (x: number) => number;
  py: (y: number) => number;
  invX: (px: number) => number;
}

export function niceTicks(min: number, max: number, target = 5): number[] {
  if (!(max > min)) return [min];
  const step = niceStep((max - min) / target);
  const out: number[] = [];
  const start = Math.ceil(min / step - 1e-9) * step;
  for (let v = start; v <= max + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

export function computeRange(series: PlotSeries[], opts: PlotOptions): { xmin: number; xmax: number; ymin: number; ymax: number } {
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  for (const s of series) {
    const n = Math.min(s.x.length, s.y.length);
    for (let i = 0; i < n; i++) {
      const x = s.x[i]!, y = s.y[i]!;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (opts.logY && y <= 0) continue;
      if (x < xmin) xmin = x;
      if (x > xmax) xmax = x;
      if (y < ymin) ymin = y;
      if (y > ymax) ymax = y;
    }
  }
  if (!Number.isFinite(xmin)) return { xmin: 0, xmax: 1, ymin: opts.logY ? 1 : 0, ymax: opts.logY ? 10 : 1 };
  if (opts.markerX !== undefined && Number.isFinite(opts.markerX)) { xmin = Math.min(xmin, opts.markerX); xmax = Math.max(xmax, opts.markerX); }
  if (xmax === xmin) { xmax = xmin + 1; }
  if (opts.logY) {
    const lo = Math.log10(ymin), hi = Math.log10(ymax);
    const pad = Math.max(0.1, (hi - lo) * 0.05);
    return { xmin, xmax, ymin: Math.pow(10, lo - pad), ymax: Math.pow(10, hi + pad) };
  }
  if (opts.includeZeroY) { ymin = Math.min(0, ymin); ymax = Math.max(0, ymax); }
  if (opts.symmetric) { const m = Math.max(Math.abs(ymin), Math.abs(ymax)) || 1; ymin = -m; ymax = m; }
  let span = ymax - ymin;
  if (span <= Math.abs(ymax) * 1e-9 || span === 0) {
    // Flat series (e.g. conserved energy): show a small band around the value so round-off is not magnified.
    const c = (ymax + ymin) / 2;
    const h = c === 0 ? 1 : Math.abs(c) * 0.05;
    ymin = c - h; ymax = c + h; span = 2 * h;
  }
  const pad = span * 0.08;
  return { xmin, xmax, ymin: ymin - (opts.symmetric ? 0 : pad), ymax: ymax + (opts.symmetric ? 0 : pad) };
}

function logTicks(min: number, max: number): number[] {
  const out: number[] = [];
  const a = Math.floor(Math.log10(min)), b = Math.ceil(Math.log10(max));
  const every = Math.max(1, Math.ceil((b - a) / 6));
  for (let e = a; e <= b; e += every) { const v = Math.pow(10, e); if (v >= min && v <= max) out.push(v); }
  return out;
}

/** Draw axes, grid and series. Returns the layout for hit-testing. */
export function drawPlot(ctx: CanvasRenderingContext2D, w: number, h: number, series: PlotSeries[], opts: PlotOptions, range = computeRange(series, opts)): PlotLayout {
  const mono = cssVar('--font-mono');
  ctx.font = `10px ${mono}`;
  // Measure y tick labels for the left margin.
  const yt = opts.logY ? logTicks(range.ymin, range.ymax) : niceTicks(range.ymin, range.ymax, Math.max(2, Math.round(h / 45)));
  const labelW = Math.max(...yt.map((v) => ctx.measureText(formatNumber(v, 3)).width), 20);
  let { xmin, xmax, ymin, ymax } = range;
  const left = Math.ceil(labelW + 12);
  const right = 10;
  const top = 8;
  const bottom = 22;
  const pw = Math.max(10, w - left - right);
  const ph = Math.max(10, h - top - bottom);
  if (opts.equalAspect && !opts.logY) {
    const sx = pw / (xmax - xmin), sy = ph / (ymax - ymin);
    if (sx < sy) { const c = (ymin + ymax) / 2, half = ph / sx / 2; ymin = c - half; ymax = c + half; }
    else { const c = (xmin + xmax) / 2, half = pw / sy / 2; xmin = c - half; xmax = c + half; }
  }
  const lyMin = opts.logY ? Math.log10(ymin) : ymin;
  const lyMax = opts.logY ? Math.log10(ymax) : ymax;
  const px = (x: number) => left + ((x - xmin) / (xmax - xmin)) * pw;
  const py = (y: number) => top + ph - (((opts.logY ? Math.log10(y) : y) - lyMin) / (lyMax - lyMin)) * ph;
  const invX = (p: number) => xmin + ((p - left) / pw) * (xmax - xmin);

  // Grid
  ctx.lineWidth = 1;
  ctx.strokeStyle = cssVar('--line-1');
  ctx.beginPath();
  const yTicks = opts.logY ? logTicks(ymin, ymax) : niceTicks(ymin, ymax, Math.max(2, Math.round(ph / 40)));
  for (const v of yTicks) { const y = Math.round(py(v)) + 0.5; ctx.moveTo(left, y); ctx.lineTo(left + pw, y); }
  const xTicks = niceTicks(xmin, xmax, Math.max(2, Math.round(pw / 80)));
  for (const v of xTicks) { const x = Math.round(px(v)) + 0.5; ctx.moveTo(x, top); ctx.lineTo(x, top + ph); }
  ctx.stroke();
  // Zero line / baseline
  ctx.strokeStyle = cssVar('--line-3');
  ctx.beginPath();
  if (!opts.logY && ymin < 0 && ymax > 0) { const y = Math.round(py(0)) + 0.5; ctx.moveTo(left, y); ctx.lineTo(left + pw, y); }
  ctx.moveTo(left + 0.5, top); ctx.lineTo(left + 0.5, top + ph); ctx.lineTo(left + pw, top + ph);
  ctx.stroke();
  // Tick labels
  ctx.fillStyle = cssVar('--text-3');
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const v of yTicks) ctx.fillText(formatNumber(v, 3), left - 6, py(v));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const v of xTicks) ctx.fillText(formatNumber(v, 3), px(v), top + ph + 5);
  if (opts.xUnit) { ctx.textAlign = 'right'; ctx.fillText(opts.xUnit, left + pw, top + ph + 5 + 0); }

  // Marker
  if (opts.markerX !== undefined && Number.isFinite(opts.markerX)) {
    ctx.strokeStyle = cssVar('--accent');
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    const x = Math.round(px(opts.markerX)) + 0.5;
    ctx.moveTo(x, top); ctx.lineTo(x, top + ph);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Series
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top - 2, pw, ph + 4);
  ctx.clip();
  for (const s of series) {
    const n = Math.min(s.x.length, s.y.length);
    if (n === 0) continue;
    ctx.strokeStyle = s.ghost ? withAlpha(s.color, 0.45) : s.color;
    ctx.fillStyle = ctx.strokeStyle;
    ctx.lineWidth = s.width ?? (s.ghost ? 1.25 : 2);
    ctx.lineJoin = 'round';
    ctx.setLineDash(s.dashed ? [5, 4] : []);
    if (s.markers) {
      for (let i = 0; i < n; i++) {
        const x = s.x[i]!, y = s.y[i]!;
        if (!Number.isFinite(x) || !Number.isFinite(y) || (opts.logY && y <= 0)) continue;
        ctx.beginPath(); ctx.arc(px(x), py(y), 4, 0, Math.PI * 2); ctx.fill();
      }
      continue;
    }
    ctx.beginPath();
    let pen = false;
    // Decimate to ~2 points per pixel column for speed on long series.
    const stride = Math.max(1, Math.floor(n / (pw * 2)));
    for (let i = 0; i < n; i += stride) {
      const x = s.x[i]!, y = s.y[i]!;
      if (!Number.isFinite(x) || !Number.isFinite(y) || (opts.logY && y <= 0)) { pen = false; continue; }
      const X = px(x), Y = py(y);
      if (!pen) { ctx.moveTo(X, Y); pen = true; } else ctx.lineTo(X, Y);
    }
    // Always include the last point.
    const lx = s.x[n - 1]!, ly = s.y[n - 1]!;
    if (pen && Number.isFinite(lx) && Number.isFinite(ly) && !(opts.logY && ly <= 0)) ctx.lineTo(px(lx), py(ly));
    ctx.stroke();
    // End marker for live series.
    if (!s.ghost && !s.dashed && Number.isFinite(lx) && Number.isFinite(ly) && !(opts.logY && ly <= 0)) {
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(px(lx), py(ly), 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  ctx.setLineDash([]);
  return { left, top, width: pw, height: ph, xmin, xmax, ymin, ymax, logY: !!opts.logY, px, py, invX };
}

/** Index of the sample whose x is closest to `x` (x need not be monotonic; uses binary search when it is). */
export function nearestIndex(xs: ArrayLike<number>, x: number, monotonic: boolean): number {
  const n = xs.length;
  if (n === 0) return -1;
  if (monotonic) {
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid]! < x) lo = mid; else hi = mid;
    }
    return Math.abs(xs[lo]! - x) <= Math.abs(xs[hi]! - x) ? lo : hi;
  }
  let best = 0, bd = Infinity;
  for (let i = 0; i < n; i++) { const d = Math.abs(xs[i]! - x); if (d < bd) { bd = d; best = i; } }
  return best;
}
