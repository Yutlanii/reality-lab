import { SceneCanvas, type Bounds, type SceneInteraction } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { arrow, clear, dot, drawGrid, drawScaleBar, tag } from '../../rendering/canvas2d/draw';
import { cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { formatNumber } from '../../utilities/format';
import { toDeg, toRad, wrapAngle } from '../core/numerics';
import type { LabDefinition, LabViewProps } from '../view-types';
import { pendulumModel, type PendulumParams, type PendulumState } from './model';

function bobRadiusPx(m: number): number {
  return Math.max(9, Math.min(22, 12 * Math.cbrt(m)));
}

function Scene({ engine }: LabViewProps<PendulumParams, PendulumState>) {
  const p = engine.params;
  const atStart = () => engine.phase !== 'running' && engine.state.t === 0;

  const fitBounds = (): Bounds => {
    const L = p.L;
    const canFlip = Math.abs(p.theta0) > 90 || Math.abs(p.omega0) > 0;
    return { xmin: -L * 1.3, xmax: L * 1.3, ymin: -L * 1.25, ymax: canFlip ? L * 1.25 : L * 0.3 };
  };

  const interaction: SceneInteraction = {
    hitTest: (_wx, _wy, sx, sy, cam) => {
      if (engine.phase === 'running') return null;
      const th = engine.state.y[0]!;
      const bx = cam.toScreenX(p.L * Math.sin(th)), by = cam.toScreenY(-p.L * Math.cos(th));
      return Math.hypot(sx - bx, sy - by) < bobRadiusPx(p.m) + 6 ? { id: 'bob', cursor: 'grab' } : null;
    },
    onDrag: (_h, wx, wy) => {
      const deg = Math.round(toDeg(Math.atan2(wx, -wy)) * 2) / 2;
      engine.setParams({ ...engine.params, theta0: Math.max(-179, Math.min(179, deg)) });
    },
  };

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    const prev = engine.prevState;
    clear(ctx, width, height);
    drawGrid(ctx, cam, { unit: 'm', axes: false, labels: false, minPx: 60 });
    const ox = cam.toScreenX(0), oy = cam.toScreenY(0);
    const Lpx = p.L * cam.scale;

    // Protractor
    ctx.strokeStyle = cssVar('--line-2');
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(ox, oy, Lpx, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = cssVar('--text-3');
    ctx.font = `10px ${cssVar('--font-mono')}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let d = -180; d < 180; d += 15) {
      const r = toRad(d);
      const dx = Math.sin(r), dy = Math.cos(r);
      const major = d % 45 === 0;
      ctx.beginPath();
      ctx.moveTo(ox + dx * (Lpx - (major ? 9 : 5)), oy + dy * (Lpx - (major ? 9 : 5)));
      ctx.lineTo(ox + dx * Lpx, oy + dy * Lpx);
      ctx.stroke();
      if (major && d !== 0) ctx.fillText(`${d}°`, ox + dx * (Lpx + 16), oy + dy * (Lpx + 16));
    }
    // Equilibrium line
    ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.25);
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox, oy + Lpx + 10); ctx.stroke();
    ctx.setLineDash([]);

    // Support
    ctx.fillStyle = cssVar('--bg-4');
    ctx.fillRect(ox - 44, oy - 8, 88, 8);
    ctx.strokeStyle = cssVar('--line-3');
    for (let i = -40; i < 44; i += 8) { ctx.beginPath(); ctx.moveTo(ox + i, oy - 8); ctx.lineTo(ox + i + 6, oy - 14); ctx.stroke(); }

    // Current angle (interpolated for display only).
    let th = s.y[0]!, thL = s.y[2]!;
    if (prev && engine.phase === 'running') {
      th = prev.y[0]! + (s.y[0]! - prev.y[0]!) * engine.alpha;
      thL = prev.y[2]! + (s.y[2]! - prev.y[2]!) * engine.alpha;
    }

    // Trail: last ~1.5 s of bob positions from the recorder.
    if (p.showTrail) {
      const ts = engine.recorder.get('t'), thetas = engine.recorder.get('theta');
      const n = ts.length;
      let i0 = n - 1;
      while (i0 > 0 && ts[n - 1]! - ts[i0]! < 1.5) i0--;
      for (let i = Math.max(1, i0); i < n; i++) {
        const f = (i - i0) / Math.max(1, n - i0);
        ctx.strokeStyle = withAlpha(cssVar('--sci-angle'), 0.6 * f);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cam.toScreenX(p.L * Math.sin(thetas[i - 1]!)), cam.toScreenY(-p.L * Math.cos(thetas[i - 1]!)));
        ctx.lineTo(cam.toScreenX(p.L * Math.sin(thetas[i]!)), cam.toScreenY(-p.L * Math.cos(thetas[i]!)));
        ctx.stroke();
      }
    }

    // Small-angle (linear) ghost pendulum.
    if (p.showSmallAngle) {
      const gx = cam.toScreenX(p.L * Math.sin(thL)), gy = cam.toScreenY(-p.L * Math.cos(thL));
      ctx.strokeStyle = withAlpha(cssVar('--sci-reference'), 0.7);
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(gx, gy); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(gx, gy, bobRadiusPx(p.m), 0, Math.PI * 2);
      ctx.strokeStyle = cssVar('--sci-reference'); ctx.stroke();
      tag(ctx, 'ángulo pequeño', gx + bobRadiusPx(p.m) + 6, gy + 14, cssVar('--text-3'));
    }

    // Angle arc
    const wrapped = wrapAngle(th);
    ctx.strokeStyle = cssVar('--sci-angle');
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const r = Math.min(56, Lpx * 0.35);
    ctx.arc(ox, oy, r, Math.PI / 2, Math.PI / 2 - wrapped, wrapped > 0);
    ctx.stroke();
    tag(ctx, `θ ${formatNumber(toDeg(wrapped), 3)}°`, ox + Math.sin(wrapped / 2) * (r + 30), oy + Math.cos(wrapped / 2) * (r + 18), cssVar('--sci-angle'), 'center');

    // Rod and bob
    const bx = cam.toScreenX(p.L * Math.sin(th)), by = cam.toScreenY(-p.L * Math.cos(th));
    ctx.strokeStyle = cssVar('--text-2');
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(bx, by); ctx.stroke();
    dot(ctx, ox, oy, 4, cssVar('--text-1'));
    const R = bobRadiusPx(p.m);
    const grad = ctx.createRadialGradient(bx - R * 0.35, by - R * 0.35, R * 0.1, bx, by, R);
    grad.addColorStop(0, cssVar('--text-1'));
    grad.addColorStop(1, cssVar('--text-3'));
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(bx, by, R, 0, Math.PI * 2); ctx.fill();
    if (atStart()) {
      ctx.strokeStyle = cssVar('--accent');
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(bx, by, R + 5, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      tag(ctx, 'arrastra para cambiar θ₀', bx + R + 10, by - R - 4, cssVar('--accent'));
    }

    // Velocity vector (tangential, v = Lω)
    if (p.showVelocity) {
      const om = s.y[1]!;
      const v = p.L * om;
      const vMax = Math.sqrt(2 * p.g * p.L * (1 - Math.cos(toRad(p.theta0)))) + Math.abs(p.L * toRad(p.omega0)) + 1e-9;
      const len = (v / Math.max(vMax, 0.2)) * 70;
      const tx = Math.cos(th), ty = Math.sin(th); // tangent direction (increasing θ) in world coords
      arrow(ctx, bx, by, bx + tx * len, by - ty * len, cssVar('--sci-velocity'), 2.25, 9);
    }
    drawScaleBar(ctx, cam, 'm', 1, 'masa no a escala');
  };

  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey={`${p.L}|${Math.abs(p.theta0) > 90 || p.omega0 !== 0}`}
      interaction={interaction}
      ariaLabel={`Péndulo de ${p.L} m con ángulo inicial ${p.theta0}°.`}
      minScale={1e-12}
      maxScale={1e15}
    />
  );
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Péndulo con estela del movimiento" draw={(ctx, w, h) => {
      const ox = w / 2, oy = 18, L = h * 0.68;
      ctx.strokeStyle = cssVar('--line-2');
      ctx.beginPath(); ctx.arc(ox, oy, L, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
      for (let i = 0; i < 9; i++) {
        const th = toRad(-40 + i * 10);
        ctx.strokeStyle = withAlpha(cssVar('--lab-pendulum'), 0.12 + i * 0.05);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + Math.sin(th) * L, oy + Math.cos(th) * L); ctx.stroke();
        dot(ctx, ox + Math.sin(th) * L, oy + Math.cos(th) * L, 4, withAlpha(cssVar('--lab-pendulum'), 0.2 + i * 0.09));
      }
      const th = toRad(40);
      ctx.strokeStyle = cssVar('--text-2'); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + Math.sin(th) * L, oy + Math.cos(th) * L); ctx.stroke();
      dot(ctx, ox + Math.sin(th) * L, oy + Math.cos(th) * L, 9, cssVar('--text-1'));
      ctx.fillStyle = cssVar('--bg-4'); ctx.fillRect(ox - 30, oy - 6, 60, 6);
    }} />
  );
}

export const pendulumLab: LabDefinition = {
  model: pendulumModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  describeSpeed: (s) => `${formatNumber(s, 3)}× tiempo real`,
};
