import { useMemo, useState } from 'react';
import { SceneCanvas, type Bounds, type SceneInteraction } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { arrow, clear, dot, drawGrid, drawScaleBar, tag } from '../../rendering/canvas2d/draw';
import { color, cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { runColor } from '../../components/graphs/EngineChart';
import { formatDuration, formatNumber } from '../../utilities/format';
import type { LabDefinition, LabViewProps } from '../view-types';
import { BODIES, conicPoints, initialElements, mu, orbitModel, type CentralBody, type OrbitParams, type OrbitState } from './model';

const BODY_COLORS: Record<CentralBody, [string, string]> = {
  earth: ['#4f9be8', '#1c3f73'],
  moon: ['#b9bcc4', '#55585f'],
  mars: ['#e07a4f', '#7a2c12'],
  jupiter: ['#e3c08f', '#8a5a2b'],
  sun: ['#ffe08a', '#e8901c'],
  custom: ['#a3a9b6', '#4a4f5a'],
};

function Scene({ engine }: LabViewProps<OrbitParams, OrbitState>) {
  const p = engine.params;
  const el = useMemo(() => initialElements(p), [p]);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const r0 = p.r0;

  const fitBounds = (): Bounds => {
    if (el.type === 'elliptical' || el.type === 'circular') {
      const a = el.a! / 1000, e = el.e;
      const c = a * e; // centre offset from focus, opposite to periapsis
      const b = a * Math.sqrt(Math.max(0, 1 - e * e));
      const cx = -c * Math.cos(el.omega), cy = -c * Math.sin(el.omega);
      const ext = Math.max(a, b);
      const R = Math.max(ext, p.R * 1.2);
      return { xmin: Math.min(cx - R, -p.R * 1.2), xmax: Math.max(cx + R, p.R * 1.2), ymin: Math.min(cy - R, -p.R * 1.2), ymax: Math.max(cy + R, p.R * 1.2) };
    }
    const R = Math.max(r0 * 3, p.R * 3);
    return { xmin: -R, xmax: R, ymin: -R, ymax: R };
  };

  const atStart = () => engine.phase !== 'running' && engine.state.t === 0;
  const velScale = (cam: Camera2D) => { void cam; return 70 / Math.max(1, el.vCirc); }; // px per m/s

  const interaction: SceneInteraction = {
    hitTest: (_wx, _wy, sx, sy, cam) => {
      if (!atStart()) return null;
      const ox = cam.toScreenX(r0), oy = cam.toScreenY(0);
      const k = velScale(cam);
      const tx = ox + p.vr * k, ty = oy - p.vt * k;
      if (Math.hypot(sx - tx, sy - ty) < 12) return { id: 'vel', cursor: 'grab' };
      if (Math.hypot(sx - ox, sy - oy) < 12) return { id: 'pos', cursor: 'ew-resize' };
      return null;
    },
    onDrag: (h, wx, wy, cam) => {
      if (h.id === 'pos') {
        const r = Math.max(p.R * 1.02, Math.hypot(wx, wy));
        engine.setParams({ ...engine.params, r0: Number(r.toPrecision(4)) });
      } else {
        const k = velScale(cam);
        const ox = cam.toScreenX(r0), oy = cam.toScreenY(0);
        const sx = cam.toScreenX(wx), sy = cam.toScreenY(wy);
        const vr = Math.round((sx - ox) / k);
        const vt = Math.round((oy - sy) / k);
        engine.setParams({ ...engine.params, vr, vt });
      }
    },
  };

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    clear(ctx, width, height);
    drawGrid(ctx, cam, { unit: 'km', labels: true, axes: false, minPx: 90 });

    // Central body at true scale.
    const cx = cam.toScreenX(0), cy = cam.toScreenY(0);
    const Rpx = Math.max(2, p.R * cam.scale);
    const [c1, c2] = BODY_COLORS[p.body];
    if (p.body === 'sun') {
      const glow = ctx.createRadialGradient(cx, cy, Rpx * 0.9, cx, cy, Rpx * 2.2);
      glow.addColorStop(0, 'rgba(255,200,80,0.35)');
      glow.addColorStop(1, 'rgba(255,200,80,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(cx, cy, Rpx * 2.2, 0, Math.PI * 2); ctx.fill();
    }
    const g = ctx.createRadialGradient(cx - Rpx * 0.35, cy - Rpx * 0.35, Rpx * 0.1, cx, cy, Rpx);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, Rpx, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = withAlpha(c1, 0.5);
    ctx.lineWidth = 1;
    ctx.stroke();
    const bodyName = p.body === 'custom' ? 'Cuerpo central' : BODIES[p.body].label;
    tag(ctx, `${bodyName} · R ${formatNumber(p.R, 4)} km`, cx, cy + Rpx + 16, cssVar('--text-2'), 'center');

    // Analytic orbit (Kepler conic from the initial state).
    if (p.showPrediction && el.type !== 'radial') {
      const maxR = Math.max(cam.width, cam.height) / cam.scale * 3 * 1000;
      const pts = conicPoints(el, maxR, 720);
      if (pts.length > 1) {
        ctx.strokeStyle = withAlpha(cssVar('--sci-reference'), 0.7);
        ctx.lineWidth = 1.25;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(cam.toScreenX(x / 1000), cam.toScreenY(y / 1000)) : ctx.moveTo(cam.toScreenX(x / 1000), cam.toScreenY(y / 1000))));
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (p.showApsides && el.type !== 'radial' && el.e > 1e-3) {
      const per = [Math.cos(el.omega) * el.rp / 1000, Math.sin(el.omega) * el.rp / 1000];
      dot(ctx, cam.toScreenX(per[0]!), cam.toScreenY(per[1]!), 3.5, cssVar('--sci-reference'));
      tag(ctx, `periapsis ${formatNumber(el.rp / 1000 - p.R, 4)} km alt.`, cam.toScreenX(per[0]!) + 8, cam.toScreenY(per[1]!) - 12, cssVar('--text-2'));
      if (el.ra !== null) {
        const apo = [-Math.cos(el.omega) * el.ra / 1000, -Math.sin(el.omega) * el.ra / 1000];
        dot(ctx, cam.toScreenX(apo[0]!), cam.toScreenY(apo[1]!), 3.5, cssVar('--sci-reference'));
        tag(ctx, `apoapsis ${formatNumber(el.ra / 1000 - p.R, 4)} km alt.`, cam.toScreenX(apo[0]!) + 8, cam.toScreenY(apo[1]!) - 12, cssVar('--text-2'));
      }
    }

    // Archived runs.
    for (const run of engine.runs) {
      const xs = run.data.x, ys = run.data.y;
      if (!xs || !ys) continue;
      const c = color(runColor(run.id));
      ctx.strokeStyle = withAlpha(c, 0.7);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (let i = 0; i < xs.length; i++) { const X = cam.toScreenX(xs[i]!), Y = cam.toScreenY(ys[i]!); if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
      ctx.stroke();
      const n = xs.length - 1;
      tag(ctx, `${run.label}: v_t ${formatNumber(run.params.vt, 4)} m/s`, cam.toScreenX(xs[n]!) + 8, cam.toScreenY(ys[n]!) + 12, c);
    }

    // Trail (fading).
    const xs = engine.recorder.get('x'), ys = engine.recorder.get('y');
    const n = xs.length;
    const start = Math.max(0, n - Math.round(p.trail));
    const chunks = 12;
    const trailCol = cssVar('--sci-position');
    for (let c = 0; c < chunks; c++) {
      const a0 = start + Math.floor(((n - start) * c) / chunks);
      const a1 = start + Math.floor(((n - start) * (c + 1)) / chunks);
      if (a1 - a0 < 1) continue;
      ctx.strokeStyle = withAlpha(trailCol, 0.15 + 0.85 * ((c + 1) / chunks));
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = Math.max(start, a0 - 1); i <= Math.min(n - 1, a1); i++) {
        const X = cam.toScreenX(xs[i]!), Y = cam.toScreenY(ys[i]!);
        if (i === Math.max(start, a0 - 1)) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
      }
      if (c === chunks - 1) ctx.lineTo(cam.toScreenX(s.y[0]! / 1000), cam.toScreenY(s.y[1]! / 1000));
      ctx.stroke();
    }

    // Satellite (interpolated).
    const prev = engine.prevState;
    let X = s.y[0]! / 1000, Y = s.y[1]! / 1000;
    if (prev && engine.phase === 'running') {
      X = (prev.y[0]! + (s.y[0]! - prev.y[0]!) * engine.alpha) / 1000;
      Y = (prev.y[1]! + (s.y[1]! - prev.y[1]!) * engine.alpha) / 1000;
    }
    const sx = cam.toScreenX(X), sy = cam.toScreenY(Y);
    const k = velScale(cam);
    if (s.collided) {
      ctx.strokeStyle = cssVar('--critical');
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const an = (i / 8) * Math.PI * 2;
        ctx.beginPath(); ctx.moveTo(sx + Math.cos(an) * 5, sy + Math.sin(an) * 5); ctx.lineTo(sx + Math.cos(an) * 12, sy + Math.sin(an) * 12); ctx.stroke();
      }
      tag(ctx, 'Colisión', sx + 14, sy - 14, cssVar('--critical-text'));
    } else {
      if (atStart()) {
        // Editable initial velocity vector.
        arrow(ctx, sx, sy, sx + p.vr * k, sy - p.vt * k, cssVar('--accent'), 2.5, 10);
        ctx.beginPath(); ctx.arc(sx + p.vr * k, sy - p.vt * k, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = withAlpha(cssVar('--accent'), 0.2); ctx.fill();
        ctx.strokeStyle = cssVar('--accent'); ctx.lineWidth = 1.5; ctx.stroke();
        tag(ctx, `v ${formatNumber(Math.hypot(p.vt, p.vr), 4)} m/s`, sx + p.vr * k + 10, sy - p.vt * k - 10, cssVar('--accent'));
        // circular-speed reference tick
        const vc = el.vCirc * k;
        ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.5);
        ctx.setLineDash([2, 3]);
        ctx.beginPath(); ctx.moveTo(sx - 6, sy - vc); ctx.lineTo(sx + 6, sy - vc); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(sx - 6, sy - vc * Math.SQRT2); ctx.lineTo(sx + 6, sy - vc * Math.SQRT2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = cssVar('--text-3');
        ctx.font = `10px ${cssVar('--font-mono')}`;
        ctx.fillText('v_circ', sx - 48, sy - vc + 3);
        ctx.fillText('v_esc', sx - 44, sy - vc * Math.SQRT2 + 3);
      } else if (p.showVelocity) {
        arrow(ctx, sx, sy, sx + s.y[2]! * k, sy - s.y[3]! * k, cssVar('--sci-velocity'), 2.25, 10);
      }
      if (p.showAcceleration) {
        const r = Math.hypot(s.y[0]!, s.y[1]!);
        const am = mu(p) / (r * r);
        const a0 = mu(p) / Math.pow(p.r0 * 1000, 2);
        const len = 45 * Math.sqrt(am / a0);
        arrow(ctx, sx, sy, sx - (s.y[0]! / r) * len, sy + (s.y[1]! / r) * len, cssVar('--sci-acceleration'), 2, 9);
      }
      dot(ctx, sx, sy, 5.5, cssVar('--text-1'), withAlpha(cssVar('--scene-bg'), 0.9));
    }

    drawScaleBar(ctx, cam, 'km', 1, 'satélite no a escala');
    const T = el.period;
    tag(ctx, `t = ${formatDuration(s.t)}${T ? ` · ${formatNumber(s.t / T, 3)} órbitas` : ''}`, width - 12, 20, cssVar('--text-2'), 'right');
    if (hover) tag(ctx, `r ${formatNumber(Math.hypot(hover.x, hover.y), 4)} km`, width - 12, height - 18, cssVar('--text-2'), 'right');
  };

  const fitKey = `${p.r0}|${p.vt}|${p.vr}|${p.M}|${p.R}|${p.gScale}`;
  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey={fitKey}
      interaction={interaction}
      ariaLabel={`Escena orbital: órbita ${el.type}, excentricidad ${el.e.toFixed(3)}.`}
      description={engine.state.collided ? 'El satélite ha colisionado.' : engine.state.escaped ? 'El satélite ha escapado.' : undefined}
      onHover={(pt) => setHover(pt)}
      version={hover}
      minScale={1e-18}
      maxScale={1e6}
      margin={56}
    />
  );
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Órbitas keplerianas calculadas: circular, elíptica e hiperbólica" draw={(ctx, w, h) => {
      const cx = w * 0.42, cy = h * 0.52;
      const sc = (Math.min(w, h) * 0.42) / 16000;
      const base = orbitModel.validate(orbitModel.defaults).params;
      const vc = Math.sqrt(mu(base) / 8e6);
      [[vc, '--run-1', false], [vc * 1.22, '--lab-orbits', false], [vc * 1.5, '--run-3', true]].forEach(([v, col, dashed]) => {
        const el = initialElements({ ...base, r0: 8000, vt: v as number });
        const pts = conicPoints(el, 4e7, 360);
        ctx.strokeStyle = cssVar(col as string);
        ctx.lineWidth = dashed ? 1.5 : 2;
        ctx.setLineDash(dashed ? [4, 4] : []);
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(cx + (x / 1000) * sc, cy - (y / 1000) * sc) : ctx.moveTo(cx + (x / 1000) * sc, cy - (y / 1000) * sc)));
        ctx.stroke();
      });
      ctx.setLineDash([]);
      const g = ctx.createRadialGradient(cx - 4, cy - 4, 1, cx, cy, 6371 * sc);
      g.addColorStop(0, '#4f9be8'); g.addColorStop(1, '#1c3f73');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(cx, cy, 6371 * sc, 0, Math.PI * 2); ctx.fill();
      dot(ctx, cx + 8000 * sc, cy, 4, cssVar('--text-1'));
    }} />
  );
}

export const orbitLab: LabDefinition = {
  model: orbitModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  describeSpeed: (s) => `1 s = ${formatDuration(s)}`,
};
