import { SceneCanvas, type Bounds } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { arrow, clear, drawGrid, tag } from '../../rendering/canvas2d/draw';
import { cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { formatNumber } from '../../utilities/format';
import type { LabDefinition, LabViewProps } from '../view-types';
import { CART, collisionModel, momentum, TRACK, type CollisionParams, type CollisionState } from './model';

/** Cart height grows with mass (cube root up to 50 kg, then slowly) so 1 g and 10⁸ kg both fit the scene. */
export const cartHeight = (m: number) => Math.min(1.3, 0.32 + 0.12 * Math.cbrt(Math.min(m, 50)) + 0.06 * Math.log10(Math.max(1, m / 50)));

function drawCart(ctx: CanvasRenderingContext2D, cam: Camera2D, x: number, m: number, col: string, label: string) {
  const h = cartHeight(m);
  const x0 = cam.toScreenX(x - CART / 2), x1 = cam.toScreenX(x + CART / 2);
  const wheel = Math.max(3, 0.07 * cam.scale);
  const yb = cam.toScreenY(0) - 2 * wheel, yt = cam.toScreenY(h);
  ctx.fillStyle = withAlpha(col, 0.85);
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.5;
  const r = Math.min(8, (x1 - x0) * 0.12);
  ctx.beginPath();
  ctx.roundRect(x0, yt, x1 - x0, yb - yt, r);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = cssVar('--text-1');
  for (const fx of [0.25, 0.75]) {
    ctx.beginPath(); ctx.arc(x0 + (x1 - x0) * fx, yb + wheel, wheel, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = cssVar('--bg-1');
  ctx.font = `600 ${Math.max(10, Math.min(13, (x1 - x0) * 0.16))}px ${cssVar('--font-ui')}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, (x0 + x1) / 2, (yt + yb) / 2);
}

function Scene({ engine }: LabViewProps<CollisionParams, CollisionState>) {
  const p = engine.params;
  const fitBounds = (): Bounds => ({ xmin: -0.4, xmax: TRACK + 0.4, ymin: p.showMomentum ? -1.5 : -0.3, ymax: 1.6 });

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    clear(ctx, width, height);
    drawGrid(ctx, cam, { unit: 'm', axes: false, labels: false, minPx: 60 });
    const c1 = cssVar('--sci-position'), c2 = cssVar('--sci-velocity');

    // Track with metre ticks
    const ty = cam.toScreenY(0);
    ctx.strokeStyle = cssVar('--line-3');
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cam.toScreenX(0), ty); ctx.lineTo(cam.toScreenX(TRACK), ty); ctx.stroke();
    ctx.lineWidth = 1;
    ctx.fillStyle = cssVar('--text-3');
    ctx.font = `10px ${cssVar('--font-mono')}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let m = 0; m <= TRACK; m++) {
      const x = cam.toScreenX(m);
      ctx.beginPath(); ctx.moveTo(x, ty); ctx.lineTo(x, ty + (m % 2 === 0 ? 7 : 4)); ctx.stroke();
      if (m % 2 === 0) ctx.fillText(`${m} m`, x, ty + 9);
    }

    // Impact marker
    if (s.impact) {
      const sx = cam.toScreenX(s.impact.x);
      ctx.strokeStyle = withAlpha(cssVar('--sci-error'), 0.6);
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(sx, ty); ctx.lineTo(sx, cam.toScreenY(1.4)); ctx.stroke();
      ctx.setLineDash([]);
      tag(ctx, `choque t = ${formatNumber(s.impact.t, 3)} s`, sx, cam.toScreenY(1.4) - 6, cssVar('--sci-error'), 'center');
    }

    drawCart(ctx, cam, s.x1, p.m1, c1, `${formatNumber(p.m1, 3)} kg`);
    drawCart(ctx, cam, s.x2, p.m2, c2, `${formatNumber(p.m2, 3)} kg`);

    // Velocity arrows above each cart
    if (p.showVelocity) {
      const vmax = Math.max(1, Math.abs(p.v1), Math.abs(p.v2));
      for (const [x, v, m, col] of [[s.x1, s.v1, p.m1, c1], [s.x2, s.v2, p.m2, c2]] as const) {
        const y = cam.toScreenY(cartHeight(m) + 0.25);
        const len = (v / vmax) * 1.2 * cam.scale;
        const sx = cam.toScreenX(x);
        if (Math.abs(len) > 3) arrow(ctx, sx, y, sx + len, y, col, 2.25, 9);
        tag(ctx, `${formatNumber(v, 3)} m/s`, sx, y - 12, col, 'center');
      }
    }

    // Momentum bars (zero at the middle of the track)
    if (p.showMomentum) {
      const pmax = Math.max(1e-9, Math.abs(p.m1 * p.v1) + Math.abs(p.m2 * p.v2));
      const zero = cam.toScreenX(TRACK / 2);
      const unit = (TRACK * 0.36 * cam.scale) / pmax;
      const rows: [string, number, string][] = [
        ['p₁', p.m1 * s.v1, c1],
        ['p₂', p.m2 * s.v2, c2],
        ['p total', momentum(p, s.v1, s.v2), cssVar('--sci-momentum')],
      ];
      const bh = Math.max(8, 0.16 * cam.scale);
      ctx.strokeStyle = cssVar('--line-3');
      ctx.beginPath(); ctx.moveTo(zero, cam.toScreenY(-0.5)); ctx.lineTo(zero, cam.toScreenY(-1.45)); ctx.stroke();
      rows.forEach(([label, val, col], i) => {
        const y = cam.toScreenY(-0.62 - i * 0.3);
        const w = val * unit;
        ctx.fillStyle = withAlpha(col, i === 2 ? 0.9 : 0.75);
        ctx.fillRect(Math.min(zero, zero + w), y - bh / 2, Math.abs(w), bh);
        tag(ctx, label, cam.toScreenX(0), y + 4, col);
        tag(ctx, `${formatNumber(val, 4)} kg·m/s`, zero + (w >= 0 ? w + 6 : w - 6), y + 4, cssVar('--text-2'), w >= 0 ? 'left' : 'right');
      });
    }
  };

  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey={p.showMomentum}
      ariaLabel={`Carro de ${p.m1} kg a ${p.v1} m/s y carro de ${p.m2} kg a ${p.v2} m/s, restitución ${p.e}.`}
      minScale={5}
      maxScale={2000}
    />
  );
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Dos carros a punto de chocar" draw={(ctx, w, h) => {
      const ty = h * 0.66;
      ctx.strokeStyle = cssVar('--line-3'); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(w * 0.05, ty); ctx.lineTo(w * 0.95, ty); ctx.stroke();
      const cart = (x: number, cw: number, ch: number, col: string) => {
        ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x, ty - ch - 8, cw, ch, 5); ctx.fill();
        ctx.fillStyle = cssVar('--text-1');
        ctx.beginPath(); ctx.arc(x + cw * 0.25, ty - 4, 4, 0, Math.PI * 2); ctx.arc(x + cw * 0.75, ty - 4, 4, 0, Math.PI * 2); ctx.fill();
      };
      cart(w * 0.14, w * 0.2, h * 0.24, cssVar('--sci-position'));
      cart(w * 0.6, w * 0.2, h * 0.18, cssVar('--sci-velocity'));
      arrow(ctx, w * 0.24, h * 0.22, w * 0.46, h * 0.22, cssVar('--sci-position'), 2.5, 8);
    }} />
  );
}

export const collisionLab: LabDefinition = {
  model: collisionModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  describeSpeed: (s) => `${formatNumber(s, 3)}× tiempo real`,
};
