import { useRef } from 'react';
import { SceneCanvas, type Bounds } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { clear, drawScaleBar, tag } from '../../rendering/canvas2d/draw';
import { cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { formatNumber } from '../../utilities/format';
import type { LabDefinition, LabViewProps } from '../view-types';
import { CELLS, PROBE_1, PROBE_2, effectiveEnd, envelopeMax, harmonic, waveSpeed, wavesModel, type WaveParams, type WaveState } from './model';

/** Smallest vertical range shown (m of displacement). */
function baseRange(p: WaveParams): number {
  const A = p.A / 100;
  if (p.source === 'driver') return A * (p.end === 'open' ? 2.2 : 4);
  if (p.source === 'two-pulses') return A * 2.3;
  return A * 1.3;
}

function Scene({ engine }: LabViewProps<WaveParams, WaveState>) {
  const p = engine.params;
  // The vertical scale only grows during a run (resonance builds up), so the
  // drawing never jumps back; it resets with the run.
  const range = useRef({ key: '', value: 0, t: 0 });
  const fitBounds = (): Bounds => ({ xmin: -0.1 * p.L, xmax: 1.1 * p.L, ymin: -0.22 * p.L, ymax: 0.22 * p.L });

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    clear(ctx, width, height);
    const dx = p.L / CELLS;
    const y0 = cam.toScreenY(0);
    // Exaggerated vertical scale: the full display range fills ~35 % of the height.
    const key = JSON.stringify(p);
    if (range.current.key !== key || s.t < range.current.t) range.current = { key, value: baseRange(p), t: 0 };
    range.current.t = s.t;
    range.current.value = Math.max(range.current.value, envelopeMax(s) * 1.15);
    const shown = range.current.value;
    const ys = (Math.min(height, 0.44 * p.L * cam.scale) * 0.8) / 2 / shown;
    const sx = (i: number) => cam.toScreenX(i * dx);
    const sy = (y: number) => y0 - y * ys;
    const col = cssVar('--lab-waves');
    const end = effectiveEnd(p);

    // Rest line
    ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.18);
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(sx(0), y0); ctx.lineTo(sx(CELLS), y0); ctx.stroke();
    ctx.setLineDash([]);

    // Predicted standing-wave envelope (mode source) or measured envelope.
    if (p.showEnvelope && (p.source === 'driver' || p.source === 'mode')) {
      ctx.fillStyle = withAlpha(col, 0.1);
      ctx.beginPath();
      ctx.moveTo(sx(0), sy(s.env[0]!));
      for (let i = 1; i <= CELLS; i++) ctx.lineTo(sx(i), sy(s.env[i]!));
      for (let i = CELLS; i >= 0; i--) ctx.lineTo(sx(i), sy(-s.env[i]!));
      ctx.closePath();
      ctx.fill();
    }
    if (p.source === 'mode') {
      const A = p.A / 100, k = (p.n * Math.PI) / CELLS;
      ctx.strokeStyle = withAlpha(cssVar('--sci-reference'), 0.75);
      ctx.setLineDash([5, 5]);
      for (const sg of [1, -1]) {
        ctx.beginPath();
        for (let i = 0; i <= CELLS; i++) { const Y = sy(sg * A * Math.abs(Math.sin(k * i))); if (i === 0) ctx.moveTo(sx(i), Y); else ctx.lineTo(sx(i), Y); }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (let j = 1; j < p.n; j++) tag(ctx, 'nodo', sx((j * CELLS) / p.n), y0 + 18, cssVar('--sci-reference'), 'center');
    }

    // Probes (pulse measurements)
    if (p.source === 'pulse') {
      for (const [i, name] of [[PROBE_1, 'marca 1'], [PROBE_2, 'marca 2']] as const) {
        ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.3);
        ctx.setLineDash([2, 4]);
        ctx.beginPath(); ctx.moveTo(sx(i), y0 - 0.17 * p.L * cam.scale); ctx.lineTo(sx(i), y0 + 0.17 * p.L * cam.scale); ctx.stroke();
        ctx.setLineDash([]);
        tag(ctx, name, sx(i), y0 + 0.17 * p.L * cam.scale + 14, cssVar('--text-3'), 'center');
      }
    }

    // String
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= CELLS; i++) { const X = sx(i), Y = sy(s.y[i]!); if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y); }
    ctx.stroke();
    // A few beads so the up-and-down motion of the medium is visible.
    for (let i = CELLS / 12; i < CELLS; i += CELLS / 12) {
      ctx.fillStyle = cssVar('--scene-bg');
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx(i), sy(s.y[i]!), 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Left end: vibrator or clamp
    const lx = sx(0), ly = sy(s.y[0]!);
    ctx.fillStyle = cssVar('--bg-4');
    if (p.source === 'driver' || p.source === 'pulse') {
      ctx.fillRect(lx - 34, y0 - 26, 22, 52);
      ctx.strokeStyle = cssVar('--line-3');
      ctx.strokeRect(lx - 34, y0 - 26, 22, 52);
      ctx.fillStyle = cssVar('--text-2');
      ctx.fillRect(lx - 12, ly - 3, 12, 6);
      tag(ctx, p.source === 'driver' ? `vibrador ${formatNumber(p.f, 3)} Hz` : 'pulso', lx - 34, y0 - 34, cssVar('--text-2'));
    } else {
      ctx.fillRect(lx - 12, y0 - 40, 12, 80);
    }
    // Right end
    const rx = sx(CELLS), ry = sy(s.y[CELLS]!);
    if (end === 'fixed') {
      ctx.fillStyle = cssVar('--bg-4');
      ctx.fillRect(rx, y0 - 40, 12, 80);
    } else if (end === 'free') {
      ctx.strokeStyle = cssVar('--text-2');
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(rx + 6, y0 - 0.2 * p.L * cam.scale); ctx.lineTo(rx + 6, y0 + 0.2 * p.L * cam.scale); ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(rx + 6, ry, 7, 5, 0, 0, Math.PI * 2); ctx.stroke();
      tag(ctx, 'extremo libre', rx - 4, y0 - 0.2 * p.L * cam.scale - 8, cssVar('--text-3'), 'right');
    } else {
      const g = ctx.createLinearGradient(rx - 60, 0, rx + 10, 0);
      g.addColorStop(0, withAlpha(cssVar('--scene-bg'), 0));
      g.addColorStop(1, cssVar('--scene-bg'));
      ctx.fillStyle = g;
      ctx.fillRect(rx - 60, 0, 70, height);
      tag(ctx, 'continúa →', rx - 4, y0 - 30, cssVar('--text-3'), 'right');
    }

    // Info
    const f1 = harmonic(p, 1, end);
    tag(ctx, `v = √(T/μ) = ${formatNumber(waveSpeed(p), 3)} m/s${f1 ? ` · f₁ = ${formatNumber(f1, 3)} Hz` : ''}${p.source === 'driver' ? ` · λ = ${formatNumber(waveSpeed(p) / p.f, 3)} m` : ''}`, 14, height - 74, cssVar('--text-2'));
    tag(ctx, `Escala vertical exagerada (±${formatNumber(shown * 100, 2)} cm)`, 14, height - 56, cssVar('--text-3'));
    drawScaleBar(ctx, cam, 'm');
  };

  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey={`${p.L}`}
      ariaLabel={`Cuerda de ${p.L} m con tensión ${p.T} N; onda a ${formatNumber(waveSpeed(p), 3)} m/s.`}
    />
  );
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Onda estacionaria en una cuerda" draw={(ctx, w, h) => {
      const col = cssVar('--lab-waves');
      ctx.fillStyle = withAlpha(col, 0.15);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 2) ctx.lineTo(x, h / 2 - Math.abs(Math.sin((x / w) * 2 * Math.PI)) * h * 0.3);
      for (let x = w; x >= 0; x -= 2) ctx.lineTo(x, h / 2 + Math.abs(Math.sin((x / w) * 2 * Math.PI)) * h * 0.3);
      ctx.fill();
      ctx.strokeStyle = col; ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 2) { const y = h / 2 - Math.sin((x / w) * 2 * Math.PI) * h * 0.22; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
    }} />
  );
}

export const wavesLab: LabDefinition = {
  model: wavesModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  describeSpeed: (s) => `1 s = ${formatNumber(s * 1000, 3)} ms simulados`,
};
