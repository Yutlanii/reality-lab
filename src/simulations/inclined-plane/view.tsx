import { SceneCanvas, type Bounds, type SceneInteraction } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { arrow, clear, dot, drawGrid, drawScaleBar, tag } from '../../rendering/canvas2d/draw';
import { cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { formatNumber } from '../../utilities/format';
import type { LabDefinition, LabViewProps } from '../view-types';
import { inclineModel, normalForce, weightAlong, type InclineParams, type InclineState } from './model';

const DEG = Math.PI / 180;

function Scene({ engine }: LabViewProps<InclineParams, InclineState>) {
  const p = engine.params;
  const idle = () => engine.phase !== 'running';

  // Framing by angle band (15°) so that dragging the ramp only refits occasionally.
  const band = Math.min(4, Math.ceil(Math.max(p.angle, 1) / 15));
  const fitBounds = (): Bounds => {
    const th = Math.min(60, band * 15) * DEG;
    return { xmin: -0.1 * p.L, xmax: p.L * Math.cos(Math.min(th, 15 * DEG)) + 0.12 * p.L, ymin: -0.06 * p.L, ymax: p.L * Math.sin(th) + 0.22 * p.L };
  };

  const interaction: SceneInteraction = {
    hitTest: (_wx, _wy, sx, sy, cam) => {
      if (!idle()) return null;
      const th = engine.params.angle * DEG;
      const tx = cam.toScreenX(engine.params.L * Math.cos(th)), ty = cam.toScreenY(engine.params.L * Math.sin(th));
      return Math.hypot(sx - tx, sy - ty) < 16 ? { id: 'top', cursor: 'grab' } : null;
    },
    onDrag: (_h, wx, wy) => {
      const deg = Math.round((Math.atan2(Math.max(0, wy), Math.max(1e-6, wx)) / DEG) * 2) / 2;
      engine.update('angle', Math.max(0, Math.min(60, deg)));
    },
  };

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    const th = p.angle * DEG;
    const c = Math.cos(th), sn = Math.sin(th);
    clear(ctx, width, height);
    drawGrid(ctx, cam, { unit: 'm', axes: false, labels: false, minPx: 60 });

    // Ground
    const gy = cam.toScreenY(0);
    ctx.fillStyle = cssVar('--bg-3');
    ctx.fillRect(0, gy, width, height - gy);
    ctx.strokeStyle = cssVar('--line-3');
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(width, gy); ctx.stroke();

    // Ramp (right triangle with the bottom vertex at the origin)
    const x0 = cam.toScreenX(0), y0 = gy;
    const x1 = cam.toScreenX(p.L * c), y1 = cam.toScreenY(p.L * sn);
    ctx.fillStyle = withAlpha(cssVar('--lab-incline'), 0.14);
    ctx.strokeStyle = cssVar('--lab-incline');
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x1, y0); ctx.closePath(); ctx.fill(); ctx.stroke();

    // Angle arc
    const r = Math.min(60, p.L * cam.scale * 0.18);
    ctx.strokeStyle = cssVar('--sci-angle');
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x0, y0, r, -th, 0); ctx.stroke();
    tag(ctx, `θ = ${formatNumber(p.angle, 3)}°`, x0 + r + 6, y0 - 8, cssVar('--sci-angle'));

    // Top handle (drag to change the angle)
    if (idle()) {
      ctx.strokeStyle = cssVar('--accent');
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(x1, y1, 9, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      dot(ctx, x1, y1, 4, cssVar('--accent'));
      if (s.t === 0) tag(ctx, 'arrastra para inclinar', x1 + 14, y1 + 4, cssVar('--accent'));
    }

    // Block: a square of side b sitting on the surface at position s.
    const b = Math.max(0.3, p.L * 0.09) * Math.cbrt(p.m / 2);
    const nx = -sn, ny = c; // outward normal of the surface (world)
    const cxw = s.s * c + nx * (b / 2), cyw = s.s * sn + ny * (b / 2);
    const bx = cam.toScreenX(cxw), by = cam.toScreenY(cyw);
    const half = (b / 2) * cam.scale;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(-th);
    ctx.fillStyle = cssVar('--text-2');
    ctx.strokeStyle = cssVar('--text-1');
    ctx.lineWidth = 1.5;
    ctx.fillRect(-half, -half, 2 * half, 2 * half);
    ctx.strokeRect(-half, -half, 2 * half, 2 * half);
    ctx.restore();

    // Free-body diagram, scaled so that the weight is ~70 px.
    if (p.showForces || p.showComponents) {
      const mg = p.m * p.g;
      const k = 70 / Math.max(mg, 1e-9);
      const vec = (fx: number, fy: number, col: string, label: string, dashed = false) => {
        const ex = bx + fx * k, ey = by - fy * k;
        if (Math.hypot(fx, fy) * k < 3) return;
        arrow(ctx, bx, by, ex, ey, col, 2.25, 9, dashed);
        tag(ctx, label, ex + (fx >= 0 ? 6 : -6), ey + (fy >= 0 ? -6 : 14), col, fx >= 0 ? 'left' : 'right');
      };
      if (p.showForces) {
        vec(0, -mg, cssVar('--sci-acceleration'), `P ${formatNumber(mg, 3)} N`);
        const N = normalForce(p);
        vec(nx * N, ny * N, cssVar('--sci-position'), `N ${formatNumber(N, 3)} N`);
        const fr = s.friction;
        if (Math.abs(fr) > 1e-9) vec(fr * c, fr * sn, cssVar('--sci-energy'), `fᵣ ${formatNumber(Math.abs(fr), 3)} N`);
        if (p.F !== 0) vec(p.F * c, p.F * sn, cssVar('--sci-velocity'), `F ${formatNumber(Math.abs(p.F), 3)} N`);
        if (p.kAir > 0 && Math.abs(s.v) > 1e-9) {
          const fa = -Math.sign(s.v) * p.kAir * s.v * s.v;
          vec(fa * c, fa * sn, cssVar('--sci-reference'), `F_aire ${formatNumber(Math.abs(fa), 3)} N`, true);
        }
      }
      if (p.showComponents) {
        const Wx = weightAlong(p), Wy = normalForce(p);
        vec(-Wx * c, -Wx * sn, withAlpha(cssVar('--sci-acceleration'), 0.75), 'mg sen θ', true);
        vec(-nx * Wy, -ny * Wy, withAlpha(cssVar('--sci-acceleration'), 0.75), 'mg cos θ', true);
      }
      dot(ctx, bx, by, 3, cssVar('--text-1'));
    }

    // Velocity indicator along the slope
    if (Math.abs(s.v) > 1e-6) {
      const len = Math.max(-90, Math.min(90, s.v * 14));
      const ax = bx + nx * (half + 18), ay = by - ny * (half + 18);
      arrow(ctx, ax, ay, ax + len * c, ay - len * sn, cssVar('--sci-velocity'), 2, 8);
      tag(ctx, `v ${formatNumber(Math.abs(s.v), 3)} m/s`, ax + len * c + (len > 0 ? 6 : -6), ay - len * sn - 6, cssVar('--sci-velocity'), len > 0 ? 'left' : 'right');
    }
    drawScaleBar(ctx, cam, 'm', 1, 'fuerzas no a escala de longitud');
  };

  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey={`${p.L}|${band}`}
      interaction={interaction}
      align="bottom"
      ariaLabel={`Bloque de ${p.m} kg en una rampa de ${p.angle}° con μ estático ${p.muS} y dinámico ${p.muK}.`}
      minScale={1e-6}
      maxScale={1e9}
    />
  );
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Bloque sobre un plano inclinado con sus fuerzas" draw={(ctx, w, h) => {
      const x0 = w * 0.12, y0 = h * 0.86, L = w * 0.78, th = 28 * DEG;
      ctx.fillStyle = withAlpha(cssVar('--lab-incline'), 0.18);
      ctx.strokeStyle = cssVar('--lab-incline');
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + L * Math.cos(th), y0 - L * Math.sin(th)); ctx.lineTo(x0 + L * Math.cos(th), y0); ctx.closePath(); ctx.fill(); ctx.stroke();
      const sx = x0 + L * 0.55 * Math.cos(th), sy = y0 - L * 0.55 * Math.sin(th);
      const b = 26;
      const cx = sx - Math.sin(th) * b / 2, cy = sy - Math.cos(th) * b / 2;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-th);
      ctx.fillStyle = cssVar('--text-2'); ctx.fillRect(-b / 2, -b / 2, b, b);
      ctx.restore();
      arrow(ctx, cx, cy, cx, cy + 34, cssVar('--sci-acceleration'), 2, 7);
      arrow(ctx, cx, cy, cx - Math.sin(th) * 30, cy - Math.cos(th) * 30, cssVar('--sci-position'), 2, 7);
      arrow(ctx, cx, cy, cx + Math.cos(th) * 26, cy - Math.sin(th) * 26, cssVar('--sci-energy'), 2, 7);
    }} />
  );
}

export const inclineLab: LabDefinition = {
  model: inclineModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  describeSpeed: (s) => `${formatNumber(s, 3)}× tiempo real`,
};
