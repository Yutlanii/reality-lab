import { SceneCanvas, type Bounds, type SceneInteraction } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { clear, drawScaleBar, tag } from '../../rendering/canvas2d/draw';
import { cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { formatNumber } from '../../utilities/format';
import type { LabDefinition, LabViewProps } from '../view-types';
import { BOX_H, gasModel, idealPressure, measuredPressure, measuredTemperature, mostProbableSpeed, radius, startSpeed, type GasParams, type GasState } from './model';

/** Slow → fast colour ramp (blue → amber → red), by speed relative to the most probable one. */
function speedColor(ratio: number, slow: string, mid: string, fast: string): string {
  return ratio < 0.7 ? slow : ratio < 1.5 ? mid : fast;
}

function Scene({ engine }: LabViewProps<GasParams, GasState>) {
  const p = engine.params;
  const fitBounds = (): Bounds => ({ xmin: -6, xmax: 100 + 6, ymin: -6, ymax: BOX_H + 8 });

  const interaction: SceneInteraction = {
    hitTest: (wx, wy) => (engine.phase !== 'running' && Math.abs(wx - p.W) < 2.5 && wy > 0 && wy < BOX_H ? { id: 'piston', cursor: 'ew-resize' } : null),
    onDrag: (_h, wx) => engine.update('W', Math.round(Math.max(20, Math.min(100, wx)))),
  };

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    clear(ctx, width, height);
    const x0 = cam.toScreenX(0), y0 = cam.toScreenY(0), x1 = cam.toScreenX(p.W), y1 = cam.toScreenY(BOX_H);
    // Box interior
    ctx.fillStyle = withAlpha(cssVar('--lab-gas'), 0.06);
    ctx.fillRect(x0, y1, x1 - x0, y0 - y1);
    // Walls
    ctx.strokeStyle = cssVar('--text-2');
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x0, y1); ctx.lineTo(x0, y0); ctx.lineTo(x1, y0); ctx.stroke();
    // Piston (movable wall)
    ctx.fillStyle = cssVar('--bg-4');
    ctx.fillRect(x1, y1 - 2, 10, y0 - y1 + 4);
    ctx.fillRect(x1 + 10, (y0 + y1) / 2 - 4, cam.toScreenX(106) - x1 - 10, 8);
    ctx.strokeStyle = cssVar('--line-3');
    ctx.lineWidth = 1;
    ctx.strokeRect(x1, y1 - 2, 10, y0 - y1 + 4);
    tag(ctx, `pistón · ${p.W} nm${engine.phase !== 'running' ? ' (arrastra)' : ''}`, x1 + 14, y1 - 10, cssVar('--text-3'));

    // Molecules
    const rpx = Math.max(2.5, radius(p) * cam.scale);
    const vp = mostProbableSpeed(p) / 1000 / startSpeed(p); // in units of v₀
    const slow = cssVar('--sci-position'), mid = cssVar('--lab-gas'), fast = cssVar('--sci-error');
    const N = s.x.length;
    for (let i = 1; i < N; i++) {
      ctx.fillStyle = p.colorBySpeed ? speedColor(Math.hypot(s.vx[i]!, s.vy[i]!) / vp, slow, mid, fast) : mid;
      ctx.beginPath();
      ctx.arc(cam.toScreenX(s.x[i]!), cam.toScreenY(s.y[i]!), rpx, 0, Math.PI * 2);
      ctx.fill();
    }
    // Tracer molecule and its trail
    if (p.tracer && N > 0) {
      const tr = s.trail;
      ctx.strokeStyle = withAlpha(cssVar('--sci-acceleration'), 0.55);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let k = 0; k + 1 < tr.length; k += 2) { const X = cam.toScreenX(tr[k]!), Y = cam.toScreenY(tr[k + 1]!); if (k === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y); }
      ctx.stroke();
    }
    ctx.fillStyle = p.tracer ? cssVar('--sci-acceleration') : p.colorBySpeed ? speedColor(Math.hypot(s.vx[0]!, s.vy[0]!) / vp, slow, mid, fast) : mid;
    ctx.beginPath();
    ctx.arc(cam.toScreenX(s.x[0]!), cam.toScreenY(s.y[0]!), p.tracer ? rpx + 1.5 : rpx, 0, Math.PI * 2);
    ctx.fill();

    // Readouts in the scene
    const P = measuredPressure(s, p);
    tag(ctx, `T = ${measuredTemperature(s, p).toFixed(0)} K · P medida = ${P === null ? '—' : formatNumber(P / 1000, 4)} kPa · NkT/V = ${formatNumber(idealPressure(p) / 1000, 4)} kPa`, 14, height - 74, cssVar('--text-2'));
    if (p.colorBySpeed) {
      const items: [string, string][] = [[slow, 'lentas'], [mid, 'típicas'], [fast, 'rápidas']];
      let x = 14;
      for (const [c, l] of items) {
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(x + 4, height - 52, 4, 0, Math.PI * 2); ctx.fill();
        tag(ctx, l, x + 12, height - 48, cssVar('--text-3'));
        x += 72;
      }
    }
    drawScaleBar(ctx, cam, 'nm');
  };

  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey="gas"
      interaction={interaction}
      ariaLabel={`${p.N} moléculas de gas a ${p.T} K en una caja de ${p.W} por ${BOX_H} nm.`}
    />
  );
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Moléculas de gas en una caja" draw={(ctx, w, h) => {
      ctx.strokeStyle = cssVar('--text-2'); ctx.lineWidth = 3;
      ctx.strokeRect(w * 0.12, h * 0.15, w * 0.76, h * 0.7);
      let a = 12345;
      const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647);
      const cols = [cssVar('--sci-position'), cssVar('--lab-gas'), cssVar('--sci-error')];
      for (let i = 0; i < 34; i++) {
        ctx.fillStyle = cols[i % 3]!;
        ctx.beginPath(); ctx.arc(w * (0.15 + 0.7 * rnd()), h * (0.2 + 0.6 * rnd()), 3, 0, Math.PI * 2); ctx.fill();
      }
    }} />
  );
}

export const gasLab: LabDefinition = {
  model: gasModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  describeSpeed: (s) => `1 s = ${formatNumber(s, 3)} ps simulados`,
};
