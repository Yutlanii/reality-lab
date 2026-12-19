import { SceneCanvas, type Bounds } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { clear, dot, tag } from '../../rendering/canvas2d/draw';
import { cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { formatNumber } from '../../utilities/format';
import type { LabDefinition, LabViewProps } from '../view-types';
import { MUONS, gamma, relativityModel, survivalClassical, type RelParams, type RelState } from './model';

/** Analog clock dial; one turn = `period` units. */
function dial(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, value: number, period: number, label: string, unit: string, col: string): void {
  ctx.fillStyle = cssVar('--scene-bg');
  ctx.strokeStyle = col;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.4);
  ctx.lineWidth = 1.5;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(x + Math.sin(a) * r * 0.82, y - Math.cos(a) * r * 0.82); ctx.lineTo(x + Math.sin(a) * r * 0.95, y - Math.cos(a) * r * 0.95); ctx.stroke();
  }
  const a = ((value % period) / period) * Math.PI * 2;
  ctx.strokeStyle = col;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(a) * r * 0.75, y - Math.cos(a) * r * 0.75); ctx.stroke();
  dot(ctx, x, y, 3.5, col);
  tag(ctx, label, x, y + r + 16, cssVar('--text-2'), 'center');
  ctx.font = `600 15px ${cssVar('--font-mono')}`;
  ctx.fillStyle = cssVar('--text-1');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`${value.toFixed(2)} ${unit}`, x, y + r + 36);
}

function Scene({ engine }: LabViewProps<RelParams, RelState>) {
  const p = engine.params;
  const trip = p.scenario === 'trip';
  const fitBounds = (): Bounds => (trip ? { xmin: -0.12 * p.D, xmax: 1.12 * p.D, ymin: -0.42 * p.D, ymax: 0.3 * p.D } : { xmin: -0.55 * p.h, xmax: 0.55 * p.h, ymin: -0.08 * p.h, ymax: 1.08 * p.h });

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    clear(ctx, width, height);
    if (trip) drawTrip(ctx, cam, p, s, width, height);
    else drawMuons(ctx, cam, p, s, width, height);
  };

  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey={trip ? `trip|${p.D}` : `muons|${p.h}`}
      ariaLabel={trip ? `Viaje de ida y vuelta a ${p.D} años luz al ${p.v} % de la velocidad de la luz.` : `Muones creados a ${p.h} km cayendo al ${p.v} % de la velocidad de la luz.`}
    />
  );
}

function drawTrip(ctx: CanvasRenderingContext2D, cam: Camera2D, p: RelParams, s: RelState, width: number, height: number): void {
  // Stars in the background (deterministic)
  ctx.fillStyle = withAlpha(cssVar('--text-1'), 0.25);
  for (let k = 0; k < 60; k++) { const x = ((k * 0.618034) % 1) * width, y = ((k * 0.381966 * 7) % 1) * height; ctx.fillRect(x, y, 1.5, 1.5); }
  const y0 = cam.toScreenY(0);
  const ex = cam.toScreenX(0), sx = cam.toScreenX(p.D);
  // Route
  ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.25);
  ctx.setLineDash([6, 6]);
  ctx.beginPath(); ctx.moveTo(ex, y0); ctx.lineTo(sx, y0); ctx.stroke();
  ctx.setLineDash([]);
  // Earth and star
  ctx.fillStyle = cssVar('--sci-position');
  ctx.beginPath(); ctx.arc(ex, y0, 14, 0, Math.PI * 2); ctx.fill();
  tag(ctx, 'Tierra', ex, y0 + 32, cssVar('--text-2'), 'center');
  ctx.fillStyle = cssVar('--sci-energy');
  ctx.beginPath(); ctx.arc(sx, y0, 11, 0, Math.PI * 2); ctx.fill();
  tag(ctx, `estrella · ${p.D} años luz`, sx, y0 + 32, cssVar('--text-2'), 'center');
  // Ship
  const shx = cam.toScreenX(s.x), dir = s.back ? -1 : 1;
  ctx.fillStyle = cssVar('--lab-modern');
  ctx.beginPath(); ctx.moveTo(shx + 14 * dir, y0 - 22); ctx.lineTo(shx - 10 * dir, y0 - 30); ctx.lineTo(shx - 10 * dir, y0 - 14); ctx.closePath(); ctx.fill();
  tag(ctx, `v = ${p.v} % c`, shx, y0 - 40, cssVar('--lab-modern'), 'center');

  // Ruler: Earth's distance vs the distance measured on board
  const g = gamma(p);
  const ry = cam.toScreenY(-0.1 * p.D);
  ctx.strokeStyle = cssVar('--text-2');
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(ex, ry); ctx.lineTo(sx, ry); ctx.moveTo(ex, ry - 5); ctx.lineTo(ex, ry + 5); ctx.moveTo(sx, ry - 5); ctx.lineTo(sx, ry + 5); ctx.stroke();
  tag(ctx, `para la Tierra: ${p.D} años luz`, (ex + sx) / 2, ry - 8, cssVar('--text-2'), 'center');
  const cx1 = cam.toScreenX(p.D / g);
  ctx.strokeStyle = cssVar('--lab-modern');
  ctx.beginPath(); ctx.moveTo(ex, ry + 22); ctx.lineTo(cx1, ry + 22); ctx.moveTo(ex, ry + 17); ctx.lineTo(ex, ry + 27); ctx.moveTo(cx1, ry + 17); ctx.lineTo(cx1, ry + 27); ctx.stroke();
  tag(ctx, `para la nave: ${formatNumber(p.D / g, 3)} años luz (÷ γ)`, ex + 4, ry + 42, cssVar('--lab-modern'));

  // Clocks
  const r = Math.min(46, height * 0.08);
  const cy = cam.toScreenY(-0.3 * p.D);
  dial(ctx, width * 0.3, cy, r, s.t, 1, 'reloj de la Tierra', 'años', cssVar('--sci-position'));
  dial(ctx, width * 0.62, cy, r, s.tau, 1, 'reloj de la nave', 'años', cssVar('--lab-modern'));
  tag(ctx, `γ = ${g.toFixed(3)} · la nave envejece ×${(1 / g).toFixed(3)}`, 14, height - 56, cssVar('--text-2'));
}

function drawMuons(ctx: CanvasRenderingContext2D, cam: Camera2D, p: RelParams, s: RelState, width: number, height: number): void {
  // Sky gradient and ground
  const gy = cam.toScreenY(0), top = cam.toScreenY(p.h);
  const g = ctx.createLinearGradient(0, top, 0, gy);
  g.addColorStop(0, withAlpha(cssVar('--sci-position'), 0.02));
  g.addColorStop(1, withAlpha(cssVar('--sci-position'), 0.14));
  ctx.fillStyle = g;
  ctx.fillRect(0, top, width, gy - top);
  ctx.fillStyle = cssVar('--bg-4');
  ctx.fillRect(0, gy, width, height - gy);
  tag(ctx, 'suelo · detector', 14, gy + 18, cssVar('--text-2'));
  ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.3);
  ctx.setLineDash([4, 6]);
  ctx.beginPath(); ctx.moveTo(0, top); ctx.lineTo(width, top); ctx.stroke();
  ctx.setLineDash([]);
  tag(ctx, `${p.h} km: se crean los muones`, 14, top - 8, cssVar('--text-2'));
  // Muons: those still alive at the current height
  const y = cam.toScreenY(Math.max(0, s.x));
  const x0 = cam.toScreenX(-0.45 * p.h), x1 = cam.toScreenX(0.45 * p.h);
  const col = cssVar('--lab-modern');
  for (let i = 0; i < s.life.length; i++) {
    const alive = s.life[i]! > s.tau;
    const X = x0 + (x1 - x0) * s.lane[i]!;
    const jitter = ((s.lane[i]! * 97) % 1) * 18 - 9;
    if (alive) dot(ctx, X, y + jitter, 2.2, col);
    else if (s.tau - s.life[i]! < 0.15) dot(ctx, X, y + jitter, 3.5, withAlpha(cssVar('--sci-error'), 0.6));
  }
  const alive = s.alive;
  ctx.font = `600 16px ${cssVar('--font-mono')}`;
  ctx.fillStyle = cssVar('--text-1');
  ctx.textAlign = 'right';
  ctx.fillText(`${alive} / ${MUONS} vivos`, width - 18, 40);
  tag(ctx, `sin relatividad llegarían ≈ ${formatNumber(survivalClassical(p) * MUONS, 2)}`, width - 18, 62, cssVar('--text-3'), 'right');
  tag(ctx, `γ = ${gamma(p).toFixed(2)} · reloj de los muones ×${(1 / gamma(p)).toFixed(3)}`, 14, height - 56, cssVar('--text-2'));
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Dos relojes: uno en la Tierra y otro en una nave" draw={(ctx, w, h) => {
      for (const [x, col, a] of [[w * 0.32, cssVar('--sci-position'), 2.2], [w * 0.68, cssVar('--lab-modern'), 1.1]] as const) {
        ctx.strokeStyle = col; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(x, h / 2, h * 0.28, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x, h / 2); ctx.lineTo(x + Math.sin(a) * h * 0.2, h / 2 - Math.cos(a) * h * 0.2); ctx.stroke();
      }
    }} />
  );
}

export const relativityLab: LabDefinition = {
  model: relativityModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  describeSpeed: (s) => `1 s = ${formatNumber(s, 3)} simulados`,
};
