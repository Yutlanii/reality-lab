import { SceneCanvas, type Bounds, type SceneInteraction } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { arrow, clear, drawGrid, drawScaleBar, tag, zigzag } from '../../rendering/canvas2d/draw';
import { cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { formatNumber } from '../../utilities/format';
import type { LabDefinition, LabViewProps } from '../view-types';
import { amplitude, omega0, springModel, staticStretch, type SpringParams, type SpringState } from './model';

/** Visual natural length of the spring (m). */
const L0 = 1;
/** The static stretch of a vertical spring is drawn to scale only up to this length. */
const MAX_STRETCH = 1.2;

/** Power-of-ten magnification so an amplitude A is drawn between ~0.05 m and ~1 m. */
export function displayGain(A: number): number {
  if (!(A > 0) || (A >= 0.05 && A <= 1)) return 1;
  return Math.pow(10, Math.round(Math.log10(0.3 / A)));
}

function Scene({ engine }: LabViewProps<SpringParams, SpringState>) {
  const p = engine.params;
  const vertical = p.orientation === 'vertical';
  // Displacements far from the ~1 m scene are drawn magnified (or shrunk) by a power of ten.
  const A = amplitude(p);
  const gain = displayGain(A);
  const reach = Math.max(0.4, A * gain * 1.15, p.F0 > 0 ? 1 : 0);
  const stretch = Math.min(MAX_STRETCH, staticStretch(p));
  const box = 0.32;

  // Axis along the spring: horizontal → +x to the right; vertical → +x downwards.
  const fitBounds = (): Bounds => vertical
    ? { xmin: -1.4, xmax: 1.4, ymin: -(L0 + stretch + reach + box), ymax: 0.15 }
    : { xmin: -L0 - 0.2, xmax: reach + box + 0.3, ymin: -0.15, ymax: 0.75 };

  /** World position of the block centre for displacement x. */
  const blockAt = (x: number) => (vertical ? { x: 0, y: -(L0 + stretch + x) - box / 2 } : { x: x + box / 2, y: box / 2 });

  const interaction: SceneInteraction = {
    hitTest: (wx, wy) => {
      if (engine.phase === 'running') return null;
      const c = blockAt(engine.state.y[0]! * gain);
      return Math.abs(wx - c.x) < box * 0.7 && Math.abs(wy - c.y) < box * 0.7 ? { id: 'block', cursor: 'grab' } : null;
    },
    onDrag: (_h, wx, wy) => {
      const x = vertical ? -wy - L0 - stretch - box / 2 : wx - box / 2;
      const xs = Math.max(-1, Math.min(1, x));
      engine.update('x0', gain === 1 ? Math.round(xs * 100) / 100 : Number((xs / gain).toPrecision(2)));
    },
  };

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    let x = s.y[0]!;
    const prev = engine.prevState;
    if (prev && engine.phase === 'running') x = prev.y[0]! + (s.y[0]! - prev.y[0]!) * engine.alpha;
    clear(ctx, width, height);
    drawGrid(ctx, cam, { unit: 'm', axes: false, labels: false, minPx: 60 });
    const c = blockAt(x * gain);
    const bx = cam.toScreenX(c.x), by = cam.toScreenY(c.y);
    const half = (box / 2) * cam.scale;
    const springCol = cssVar('--lab-spring');

    if (vertical) {
      // Ceiling
      const cy = cam.toScreenY(0);
      ctx.fillStyle = cssVar('--bg-4');
      ctx.fillRect(cam.toScreenX(-0.8), cy - 10, 1.6 * cam.scale, 10);
      // Natural length and equilibrium marks
      const yNat = cam.toScreenY(-L0), yEq = cam.toScreenY(-(L0 + stretch));
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.25);
      ctx.beginPath(); ctx.moveTo(cam.toScreenX(-1.1), yNat); ctx.lineTo(cam.toScreenX(1.1), yNat); ctx.stroke();
      ctx.strokeStyle = withAlpha(cssVar('--sci-reference'), 0.9);
      ctx.beginPath(); ctx.moveTo(cam.toScreenX(-1.1), yEq); ctx.lineTo(cam.toScreenX(1.1), yEq); ctx.stroke();
      ctx.setLineDash([]);
      tag(ctx, 'longitud natural', cam.toScreenX(-1.1), yNat - 6, cssVar('--text-3'));
      tag(ctx, `equilibrio (mg/k = ${formatNumber(staticStretch(p), 3)} m${staticStretch(p) > MAX_STRETCH ? ', no a escala' : ''})`, cam.toScreenX(-1.1), yEq + 14, cssVar('--sci-reference'));
      zigzag(ctx, bx, cy, bx, by - half, springCol, 12, Math.min(18, Math.max(6, 0.09 * cam.scale)));
    } else {
      // Wall and floor
      const wx = cam.toScreenX(-L0), fy = cam.toScreenY(0);
      ctx.fillStyle = cssVar('--bg-3');
      ctx.fillRect(0, fy, width, height - fy);
      ctx.strokeStyle = cssVar('--line-3');
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, fy); ctx.lineTo(width, fy); ctx.stroke();
      ctx.fillStyle = cssVar('--bg-4');
      ctx.fillRect(wx - 12, cam.toScreenY(0.7), 12, fy - cam.toScreenY(0.7));
      // Equilibrium mark
      const ex = cam.toScreenX(box / 2);
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = withAlpha(cssVar('--sci-reference'), 0.9);
      ctx.beginPath(); ctx.moveTo(ex, cam.toScreenY(0.62)); ctx.lineTo(ex, fy); ctx.stroke();
      ctx.setLineDash([]);
      tag(ctx, 'equilibrio', ex, cam.toScreenY(0.62) - 6, cssVar('--sci-reference'), 'center');
      // Amplitude band
      if (p.b === 0 && p.F0 === 0 && A > 0) {
        const Ad = A * gain;
        ctx.fillStyle = withAlpha(cssVar('--sci-position'), 0.07);
        ctx.fillRect(cam.toScreenX(-Ad + box / 2), cam.toScreenY(0.55), 2 * Ad * cam.scale, cam.toScreenY(0) - cam.toScreenY(0.55));
        tag(ctx, `±A = ${formatNumber(A, 3)} m`, cam.toScreenX(Ad + box / 2), cam.toScreenY(0.55) - 6, cssVar('--sci-position'), 'center');
      }
      zigzag(ctx, wx, by, bx - half, by, springCol, 12, Math.min(16, Math.max(6, 0.06 * cam.scale)));
    }

    // Block
    ctx.fillStyle = cssVar('--text-2');
    ctx.strokeStyle = cssVar('--text-1');
    ctx.lineWidth = 1.5;
    ctx.fillRect(bx - half, by - half, 2 * half, 2 * half);
    ctx.strokeRect(bx - half, by - half, 2 * half, 2 * half);
    if (engine.phase !== 'running' && s.t === 0) {
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = cssVar('--accent');
      ctx.strokeRect(bx - half - 5, by - half - 5, 2 * half + 10, 2 * half + 10);
      ctx.setLineDash([]);
      tag(ctx, 'arrastra para estirar', bx + half + 10, by - half - 8, cssVar('--accent'));
    }

    // Vectors (screen direction of +x)
    const ux = vertical ? 0 : 1, uy = vertical ? 1 : 0;
    const scaleRef = A > 0 ? A : 0.05;
    if (p.showForce) {
      const F = -p.k * x;
      const len = Math.max(-160, Math.min(160, (F / (p.k * scaleRef)) * 70));
      if (Math.abs(len) > 3) {
        const ox = bx + (vertical ? -half - 18 : 0), oy = by + (vertical ? 0 : -half - 18);
        arrow(ctx, ox, oy, ox + ux * len, oy + uy * len, cssVar('--sci-acceleration'), 2.25, 9);
        tag(ctx, `F ${formatNumber(Math.abs(F), 3)} N`, ox + ux * len + (vertical ? -8 : len > 0 ? 6 : -6), oy + uy * len + (vertical ? 4 : -6), cssVar('--sci-acceleration'), vertical ? 'right' : len > 0 ? 'left' : 'right');
      }
    }
    if (p.showVelocity) {
      const v = s.y[1]!;
      const len = Math.max(-160, Math.min(160, (v / (omega0(p) * scaleRef)) * 70));
      if (Math.abs(len) > 3) {
        const ox = bx + (vertical ? half + 18 : 0), oy = by + (vertical ? 0 : half + 18);
        arrow(ctx, ox, oy, ox + ux * len, oy + uy * len, cssVar('--sci-velocity'), 2.25, 9);
        tag(ctx, `v ${formatNumber(Math.abs(v), 3)} m/s`, ox + ux * len + (vertical ? 8 : len > 0 ? 6 : -6), oy + uy * len + (vertical ? 4 : 14), cssVar('--sci-velocity'), vertical ? 'left' : len > 0 ? 'left' : 'right');
      }
    }
    // With a gain the bar measures displacements (the drawing of spring and block is schematic).
    if (gain === 1) drawScaleBar(ctx, cam, 'm');
    else drawScaleBar(ctx, cam, 'm', 1 / gain, gain > 1 ? `desplazamientos ampliados ×${formatNumber(gain)}` : `desplazamientos reducidos ÷${formatNumber(1 / gain)}`);
  };

  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey={`${p.orientation}|${Math.round(reach * 20)}|${Math.round(stretch * 20)}`}
      interaction={interaction}
      ariaLabel={`Muelle ${vertical ? 'vertical' : 'horizontal'} de k = ${p.k} N/m con una masa de ${p.m} kg.`}
      minScale={1e-6}
      maxScale={1e9}
    />
  );
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Bloque unido a un muelle y su gráfica x(t)" draw={(ctx, w, h) => {
      const fy = h * 0.62;
      ctx.fillStyle = cssVar('--bg-4'); ctx.fillRect(w * 0.06, fy - 44, 7, 44);
      zigzag(ctx, w * 0.06 + 7, fy - 16, w * 0.4, fy - 16, cssVar('--lab-spring'), 8, 7, 2);
      ctx.fillStyle = cssVar('--text-2'); ctx.fillRect(w * 0.4, fy - 32, 32, 32);
      ctx.strokeStyle = cssVar('--line-3'); ctx.beginPath(); ctx.moveTo(w * 0.04, fy); ctx.lineTo(w * 0.96, fy); ctx.stroke();
      ctx.strokeStyle = cssVar('--sci-position'); ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i <= 60; i++) { const xx = w * 0.06 + (w * 0.88 * i) / 60; const yy = h * 0.84 + Math.cos(i / 4.5) * h * 0.08; if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy); }
      ctx.stroke();
    }} />
  );
}

export const springLab: LabDefinition = {
  model: springModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  describeSpeed: (s) => `${formatNumber(s, 3)}× tiempo real`,
};
