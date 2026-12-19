import { SceneCanvas, type Bounds } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { arrow, clear, dot, drawScaleBar, tag } from '../../rendering/canvas2d/draw';
import { cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { formatNumber } from '../../utilities/format';
import type { LabDefinition, LabViewProps } from '../view-types';
import { cyclotronOmega, cyclotronPeriod, driftSpeed, gyroRadius, magneticModel, type MagneticParams, type MagneticState } from './model';

/** Region the trajectory will cover (model x, y), for framing both views. */
export function trajectoryBounds(p: MagneticParams): Bounds {
  const r = gyroRadius(p);
  const cy = -Math.sign(cyclotronOmega(p)) * r;
  const drift = p.E > 0 ? driftSpeed(p) * 4 * cyclotronPeriod(p) : 0;
  return { xmin: -1.4 * r, xmax: Math.max(1.4 * r, drift + 1.4 * r), ymin: cy - 1.5 * r, ymax: cy + 1.5 * r };
}

function Scene({ engine }: LabViewProps<MagneticParams, MagneticState>) {
  const p = engine.params;
  const fitBounds = (): Bounds => trajectoryBounds(p);

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    clear(ctx, width, height);
    const positive = p.qE > 0;
    const pc = positive ? cssVar('--sci-error') : cssVar('--sci-position');

    // B field out of the screen: a lattice of ⊙ symbols (fixed in screen space).
    const step = 46;
    ctx.strokeStyle = withAlpha(cssVar('--lab-magnetic'), 0.35);
    ctx.fillStyle = withAlpha(cssVar('--lab-magnetic'), 0.45);
    ctx.lineWidth = 1;
    for (let y = step / 2; y < height; y += step) for (let x = step / 2; x < width; x += step) {
      ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    tag(ctx, `B = ${formatNumber(p.B, 3)} T ⊙ (hacia fuera)`, 14, height - 74, cssVar('--lab-magnetic'));
    if (p.E > 0) {
      ctx.strokeStyle = withAlpha(cssVar('--sci-field'), 0.35);
      for (let x = step; x < width; x += step * 2) arrow(ctx, x, height - 90, x, height - 130, withAlpha(cssVar('--sci-field'), 0.5), 1.5, 7);
      tag(ctx, `E = ${formatNumber(p.E, 3)} V/m ↑`, 14, height - 56, cssVar('--sci-field'));
    }

    // Predicted circle (E = 0, perpendicular motion)
    const r = gyroRadius(p);
    if (p.E === 0) {
      const cy = -Math.sign(cyclotronOmega(p)) * r;
      ctx.strokeStyle = withAlpha(cssVar('--sci-reference'), 0.8);
      ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(cam.toScreenX(0), cam.toScreenY(cy), r * cam.scale, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      dot(ctx, cam.toScreenX(0), cam.toScreenY(cy), 3, cssVar('--sci-reference'));
      ctx.strokeStyle = withAlpha(cssVar('--sci-reference'), 0.8);
      ctx.beginPath(); ctx.moveTo(cam.toScreenX(0), cam.toScreenY(cy)); ctx.lineTo(cam.toScreenX(r), cam.toScreenY(cy)); ctx.stroke();
      tag(ctx, `r = ${formatNumber(r, 4)} m`, cam.toScreenX(r / 2), cam.toScreenY(cy) - 6, cssVar('--sci-reference'), 'center');
    }

    // Trail
    const xs = engine.recorder.get('x'), ys = engine.recorder.get('y');
    ctx.strokeStyle = pc;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < xs.length; i++) { const X = cam.toScreenX(xs[i]!), Y = cam.toScreenY(ys[i]!); if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y); }
    ctx.lineTo(cam.toScreenX(s.r[0]!), cam.toScreenY(s.r[1]!));
    ctx.stroke();

    // Particle
    const px = cam.toScreenX(s.r[0]!), py = cam.toScreenY(s.r[1]!);
    dot(ctx, px, py, 9, pc, cssVar('--scene-bg'));
    ctx.fillStyle = '#fff';
    ctx.font = `700 12px ${cssVar('--font-ui')}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(positive ? '+' : '−', px, py + 0.5);

    const vx = s.u[0]!, vy = s.u[1]!;
    const vp = Math.hypot(vx, vy);
    if (p.showVelocity && vp > 0) {
      const L = 60;
      arrow(ctx, px, py, px + (vx / vp) * L, py - (vy / vp) * L, cssVar('--sci-velocity'), 2.25, 9);
      tag(ctx, 'v', px + (vx / vp) * (L + 10), py - (vy / vp) * (L + 10) + 4, cssVar('--sci-velocity'), 'center');
    }
    if (p.showForce && vp > 0) {
      // q v × B with B along +z: (vy, −vx)·qB
      const sgn = Math.sign(p.qE);
      const fx = sgn * vy, fy = -sgn * vx;
      const L = 48;
      arrow(ctx, px, py, px + (fx / vp) * L, py - (fy / vp) * L, cssVar('--sci-acceleration'), 2.25, 9);
      tag(ctx, 'F = qv×B', px + (fx / vp) * (L + 12), py - (fy / vp) * (L + 12) + 4, cssVar('--sci-acceleration'), 'center');
    }
    drawScaleBar(ctx, cam, 'm');
  };

  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey={`${p.particle}|${p.v}|${p.B}|${p.E}|${p.angle}|${p.qE}|${p.mU}`}
      ariaLabel={`Partícula de carga ${p.qE}e a ${formatNumber(p.v, 3)} m/s en un campo magnético de ${p.B} T.`}
      minScale={1e-20}
      maxScale={1e24}
    />
  );
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Trayectoria circular de una carga en un campo magnético" draw={(ctx, w, h) => {
      ctx.strokeStyle = withAlpha(cssVar('--lab-magnetic'), 0.4);
      for (let y = 14; y < h; y += 26) for (let x = 14; x < w; x += 26) { ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.stroke(); }
      ctx.strokeStyle = cssVar('--sci-error'); ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(w / 2, h / 2, h * 0.32, 0.4, Math.PI * 1.85); ctx.stroke();
      dot(ctx, w / 2 + Math.cos(0.4) * h * 0.32, h / 2 + Math.sin(0.4) * h * 0.32, 6, cssVar('--sci-error'));
    }} />
  );
}

export const magneticLab: LabDefinition = {
  model: magneticModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  describeSpeed: (s) => `1 s = ${formatNumber(s, 3)} s simulados`,
};
