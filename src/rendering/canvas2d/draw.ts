import { cssVar, withAlpha } from '../theme';
import { formatNumber } from '../../utilities/format';
import { niceStep, type Camera2D } from './camera';

export function clear(ctx: CanvasRenderingContext2D, w: number, h: number, fill = cssVar('--scene-bg')): void {
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, w, h);
}

/** Grid with minor/major lines and axis labels in world units. */
export function drawGrid(
  ctx: CanvasRenderingContext2D,
  cam: Camera2D,
  opts: { unit?: string; labels?: boolean; axes?: boolean; unitScale?: number; minPx?: number } = {},
): number {
  const { unit = 'm', labels = true, axes = true, unitScale = 1, minPx = 70 } = opts;
  const step = niceStep(minPx / cam.scale);
  const minor = step / 5;
  const b = cam.bounds;
  ctx.save();
  ctx.lineWidth = 1;
  // minor
  if (minor * cam.scale > 10) {
    ctx.strokeStyle = cssVar('--scene-grid');
    ctx.beginPath();
    for (let x = Math.ceil(b.xmin / minor) * minor; x <= b.xmax; x += minor) {
      const px = Math.round(cam.toScreenX(x)) + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, cam.height);
    }
    for (let y = Math.ceil(b.ymin / minor) * minor; y <= b.ymax; y += minor) {
      const py = Math.round(cam.toScreenY(y)) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(cam.width, py);
    }
    ctx.stroke();
  }
  // major
  ctx.strokeStyle = cssVar('--scene-grid-major');
  ctx.beginPath();
  for (let x = Math.ceil(b.xmin / step) * step; x <= b.xmax; x += step) {
    const px = Math.round(cam.toScreenX(x)) + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, cam.height);
  }
  for (let y = Math.ceil(b.ymin / step) * step; y <= b.ymax; y += step) {
    const py = Math.round(cam.toScreenY(y)) + 0.5;
    ctx.moveTo(0, py);
    ctx.lineTo(cam.width, py);
  }
  ctx.stroke();
  if (axes) {
    ctx.strokeStyle = cssVar('--scene-axis');
    ctx.beginPath();
    const x0 = Math.round(cam.toScreenX(0)) + 0.5;
    const y0 = Math.round(cam.toScreenY(0)) + 0.5;
    if (x0 >= 0 && x0 <= cam.width) { ctx.moveTo(x0, 0); ctx.lineTo(x0, cam.height); }
    if (y0 >= 0 && y0 <= cam.height) { ctx.moveTo(0, y0); ctx.lineTo(cam.width, y0); }
    ctx.stroke();
  }
  if (labels) {
    ctx.fillStyle = cssVar('--text-3');
    ctx.font = `10px ${cssVar('--font-mono')}`;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const yLab = Math.min(cam.height - 14, Math.max(4, cam.toScreenY(0) + 4));
    for (let x = Math.ceil(b.xmin / step) * step; x <= b.xmax; x += step) {
      if (Math.abs(x) < step * 1e-6) continue;
      ctx.fillText(`${formatNumber(x * unitScale, 4)}`, cam.toScreenX(x) + 3, yLab);
    }
    const xLab = Math.min(cam.width - 40, Math.max(4, cam.toScreenX(0) + 4));
    ctx.textBaseline = 'bottom';
    for (let y = Math.ceil(b.ymin / step) * step; y <= b.ymax; y += step) {
      if (Math.abs(y) < step * 1e-6) continue;
      ctx.fillText(`${formatNumber(y * unitScale, 4)}`, xLab, cam.toScreenY(y) - 2);
    }
    ctx.textBaseline = 'top';
    ctx.fillText(unit, xLab, 6);
  }
  ctx.restore();
  return step;
}

/** Scale bar in the bottom-left corner. */
export function drawScaleBar(ctx: CanvasRenderingContext2D, cam: Camera2D, unit: string, unitScale = 1, label?: string): void {
  const targetPx = 110;
  const step = niceStep(targetPx / cam.scale);
  const px = step * cam.scale;
  const x = 16;
  // On narrow scenes the playback bar spans the bottom edge: draw the scale at the top instead.
  const y = cam.width < 560 ? (label ? 46 : 30) : cam.height - 18;
  ctx.save();
  ctx.strokeStyle = cssVar('--text-2');
  ctx.fillStyle = cssVar('--text-2');
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y - 4);
  ctx.lineTo(x, y);
  ctx.lineTo(x + px, y);
  ctx.lineTo(x + px, y - 4);
  ctx.stroke();
  ctx.font = `11px ${cssVar('--font-mono')}`;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';
  ctx.fillText(`${formatNumber(step * unitScale, 3)} ${unit}`, x, y - 6);
  if (label) {
    // The caption goes on its own line above the bar so it never runs under the playback bar.
    ctx.fillStyle = cssVar('--text-3');
    ctx.fillText(label, x, y - 22);
  }
  ctx.restore();
}

/** Arrow from (x0,y0) to (x1,y1) in screen pixels. */
export function arrow(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, col: string, width = 2, head = 9, dashed = false): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ux = dx / len;
  const uy = dy / len;
  const h = Math.min(head, len * 0.6);
  ctx.save();
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  if (dashed) ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1 - ux * h * 0.8, y1 - uy * h * 0.8);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - ux * h - uy * h * 0.5, y1 - uy * h + ux * h * 0.5);
  ctx.lineTo(x1 - ux * h + uy * h * 0.5, y1 - uy * h - ux * h * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Small label with a translucent pill background. */
export function tag(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, col = cssVar('--text-1'), align: CanvasTextAlign = 'left'): void {
  ctx.save();
  ctx.font = `500 11px ${cssVar('--font-mono')}`;
  const w = ctx.measureText(text).width + 10;
  const h = 18;
  let bx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  bx = Math.round(bx);
  ctx.fillStyle = withAlpha(cssVar('--scene-bg'), 0.82);
  ctx.strokeStyle = cssVar('--line-2');
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(bx, Math.round(y - h / 2), w, h, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = col;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, bx + 5, Math.round(y) + 0.5);
  ctx.restore();
}

export function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, ring?: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (ring) {
    ctx.strokeStyle = ring;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

/** Polyline of world points (interleaved x,y arrays) through the camera. */
export function polyline(ctx: CanvasRenderingContext2D, cam: Camera2D, xs: ArrayLike<number>, ys: ArrayLike<number>, from = 0, to = xs.length): void {
  ctx.beginPath();
  let pen = false;
  for (let i = from; i < to; i++) {
    const x = xs[i]!;
    const y = ys[i]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) { pen = false; continue; }
    const px = cam.toScreenX(x);
    const py = cam.toScreenY(y);
    if (!pen) { ctx.moveTo(px, py); pen = true; } else ctx.lineTo(px, py);
  }
}

/** Zigzag spring between two screen points (`coils` turns, `amp` px half-width). */
export function zigzag(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, col: string, coils = 10, amp = 9, width = 2): void {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
  const lead = Math.min(14, len * 0.1);
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x0 + ux * lead, y0 + uy * lead);
  const body = len - 2 * lead;
  const n = coils * 2;
  for (let i = 1; i < n; i++) {
    const t = lead + (body * i) / n;
    const side = i % 2 === 1 ? 1 : -1;
    ctx.lineTo(x0 + ux * t + nx * amp * side, y0 + uy * t + ny * amp * side);
  }
  ctx.lineTo(x1 - ux * lead, y1 - uy * lead);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.restore();
}
