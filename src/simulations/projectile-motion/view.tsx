import { useMemo, useRef, useState } from 'react';
import { SceneCanvas, type Bounds, type SceneInteraction } from '../../rendering/canvas2d/SceneCanvas';
import { arrow, clear, dot, drawGrid, drawScaleBar, polyline, tag } from '../../rendering/canvas2d/draw';
import { color, cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { runColor } from '../../components/graphs/EngineChart';
import { formatNumber } from '../../utilities/format';
import { toDeg, toRad } from '../core/numerics';
import type { LabDefinition, LabViewProps } from '../view-types';
import { predictTrajectory, projectileModel, type ProjectileParams, type ProjectileState } from './model';

const LAUNCH_PX_PER_MS = 2.4; // launch-vector handle length per m/s

function usePrediction(p: ProjectileParams) {
  return useMemo(() => predictTrajectory(p), [p]);
}

function Scene({ engine, experiment }: LabViewProps<ProjectileParams, ProjectileState>) {
  const p = engine.params;
  const prediction = usePrediction(p);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const draggingLaunch = useRef(false);

  const fitBounds = (): Bounds => {
    // Frame the trajectory at its own scale: a 3 mm hop and a 2500 km shot both fill the view.
    let pxmin = 0, pxmax = 0, pymin = Math.min(0, p.hf, p.h0), pymax = Math.max(0, p.hf, p.h0);
    for (const [x, y] of prediction.points) {
      pxmin = Math.min(pxmin, x); pxmax = Math.max(pxmax, x); pymin = Math.min(pymin, y); pymax = Math.max(pymax, y);
    }
    const size = Math.max(pxmax - pxmin, pymax - pymin, 1e-6);
    let xmin = Math.min(pxmin, -0.2 * size), xmax = Math.max(pxmax, size);
    let ymin = pymin - 0.1 * size, ymax = Math.max(pymax, pymin + 0.4 * size);
    for (const t of experiment?.targets ?? []) { xmax = Math.max(xmax, t.x + t.radius * 3); ymax = Math.max(ymax, t.y + t.radius * 3); }
    const padX = (xmax - xmin) * 0.06;
    return { xmin: xmin - padX, xmax: xmax + padX, ymin: ymin - (ymax - ymin) * 0.04, ymax: ymax + (ymax - ymin) * 0.12 };
  };

  const atStart = () => engine.phase !== 'running' && engine.state.t === 0;

  const launchTip = (cam: import('../../rendering/canvas2d/camera').Camera2D) => {
    const ox = cam.toScreenX(0), oy = cam.toScreenY(p.h0);
    const th = toRad(p.angle);
    const len = Math.max(18, p.v0 * LAUNCH_PX_PER_MS);
    return { ox, oy, tx: ox + Math.cos(th) * len, ty: oy - Math.sin(th) * len };
  };

  const interaction: SceneInteraction = {
    hitTest: (_wx, _wy, sx, sy, cam) => {
      if (!atStart()) return null;
      const { tx, ty } = launchTip(cam);
      return Math.hypot(sx - tx, sy - ty) < 14 ? { id: 'launch', cursor: 'grab' } : null;
    },
    onDragStart: () => { draggingLaunch.current = true; },
    onDrag: (_h, wx, wy, cam) => {
      const ox = cam.toScreenX(0), oy = cam.toScreenY(p.h0);
      const sx = cam.toScreenX(wx), sy = cam.toScreenY(wy);
      const dx = sx - ox, dy = oy - sy;
      const angle = Math.round(Math.max(-90, Math.min(90, toDeg(Math.atan2(dy, Math.max(0, dx) || 1e-9)))) * 2) / 2;
      const v0 = Math.round(Math.min(120, Math.max(0, Math.hypot(dx, dy) / LAUNCH_PX_PER_MS)) * 2) / 2;
      engine.setParams({ ...engine.params, angle, v0 });
    },
    onDragEnd: () => { draggingLaunch.current = false; },
  };

  const draw = (ctx: CanvasRenderingContext2D, cam: import('../../rendering/canvas2d/camera').Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    const prev = engine.prevState;
    const a = engine.alpha;
    clear(ctx, width, height);
    drawGrid(ctx, cam, { unit: 'm' });

    // Terrain: landing level y_f, with the launch platform from y_f (or a pit) to y_0.
    const groundTop = cam.toScreenY(p.hf);
    ctx.fillStyle = cssVar('--scene-ground');
    ctx.fillRect(0, groundTop, width, height - groundTop);
    ctx.strokeStyle = cssVar('--scene-axis');
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, groundTop + 0.5); ctx.lineTo(width, groundTop + 0.5); ctx.stroke();
    const x0 = cam.toScreenX(0);
    if (p.h0 > p.hf) {
      const w = Math.max(10, Math.min(36, 1.2 * cam.scale));
      const top = cam.toScreenY(p.h0);
      ctx.fillStyle = cssVar('--bg-3');
      ctx.fillRect(x0 - w, top, w, groundTop - top);
      ctx.strokeStyle = cssVar('--line-3');
      ctx.strokeRect(x0 - w + 0.5, top + 0.5, w, groundTop - top);
    } else if (p.h0 < p.hf) {
      const top = cam.toScreenY(p.h0);
      const w = Math.max(14, Math.min(48, 1.6 * cam.scale));
      ctx.fillStyle = cssVar('--scene-bg');
      ctx.fillRect(x0 - w, groundTop, w * 2, top - groundTop);
      ctx.fillStyle = cssVar('--scene-ground');
      ctx.fillRect(x0 - w, top, w * 2, height - top);
    }

    // Targets (guided experiment).
    for (const t of experiment?.targets ?? []) {
      const tx = cam.toScreenX(t.x), ty = cam.toScreenY(t.y), r = Math.max(6, t.radius * cam.scale);
      ctx.fillStyle = withAlpha(cssVar('--accent'), 0.12);
      ctx.strokeStyle = cssVar('--accent');
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(tx, ty, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(tx - 5, ty); ctx.lineTo(tx + 5, ty); ctx.moveTo(tx, ty - 5); ctx.lineTo(tx, ty + 5); ctx.stroke();
      tag(ctx, `${t.label ?? 'Objetivo'} (${formatNumber(t.x, 3)}, ${formatNumber(t.y, 3)}) m`, tx + r + 6, ty, cssVar('--accent'));
    }

    // Archived runs.
    for (const run of engine.runs) {
      const xs = run.data.x, ys = run.data.y;
      if (!xs || !ys || xs.length < 2) continue;
      const c = color(runColor(run.id));
      ctx.strokeStyle = withAlpha(c, 0.75);
      ctx.lineWidth = 1.5;
      polyline(ctx, cam, xs, ys);
      ctx.stroke();
      const n = xs.length - 1;
      tag(ctx, `${run.label}: ${run.params.v0} m/s, ${run.params.angle}°${run.params.drag ? ', aire' : ''}${run.params.planet !== 'earth' ? ', ' + run.params.planet : ''}`, cam.toScreenX(xs[n]!) + 6, cam.toScreenY(ys[n]!) - 12, c);
    }

    // Predicted path.
    if (p.showPrediction && prediction.points.length > 1) {
      ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.35);
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      prediction.points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(cam.toScreenX(x), cam.toScreenY(y)) : ctx.lineTo(cam.toScreenX(x), cam.toScreenY(y))));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Live trail.
    const rx = engine.recorder.get('x'), ry = engine.recorder.get('y');
    ctx.strokeStyle = cssVar('--trail');
    ctx.lineWidth = 2;
    polyline(ctx, cam, rx, ry);
    ctx.lineTo(cam.toScreenX(s.y[0]!), cam.toScreenY(s.y[1]!));
    ctx.stroke();

    // Apex & impact markers (simulated, else predicted).
    const apex = s.apex ?? prediction.state.apex;
    if (apex && p.angle > 0) {
      const ax = cam.toScreenX(apex.x), ay = cam.toScreenY(apex.y);
      ctx.strokeStyle = withAlpha(cssVar('--sci-position'), 0.6);
      ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax, groundTop); ctx.stroke();
      ctx.setLineDash([]);
      dot(ctx, ax, ay, 4, cssVar('--sci-position'));
      tag(ctx, `y_max ${formatNumber(apex.y, 4)} m${s.apex ? '' : ' (prev.)'}`, ax, ay - 16, cssVar('--text-1'), 'center');
    }
    const impact = s.impact ?? prediction.state.impact;
    if (impact) {
      const ix = cam.toScreenX(impact.x), iy = cam.toScreenY(impact.y);
      ctx.strokeStyle = cssVar('--sci-velocity');
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(ix - 6, iy - 6); ctx.lineTo(ix + 6, iy + 6); ctx.moveTo(ix + 6, iy - 6); ctx.lineTo(ix - 6, iy + 6); ctx.stroke();
      tag(ctx, `R ${formatNumber(impact.x, 4)} m${s.impact ? '' : ' (prev.)'}`, ix, iy + 18, cssVar('--text-1'), 'center');
    }

    // Launch vector handle (editable before launching).
    if (atStart()) {
      const { ox, oy, tx, ty } = launchTip(cam);
      arrow(ctx, ox, oy, tx, ty, cssVar('--accent'), 2.5, 11);
      ctx.beginPath(); ctx.arc(tx, ty, 7, 0, Math.PI * 2);
      ctx.fillStyle = withAlpha(cssVar('--accent'), 0.2); ctx.fill();
      ctx.strokeStyle = cssVar('--accent'); ctx.lineWidth = 1.5; ctx.stroke();
      // Angle arc
      ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.4);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + 46, oy); ctx.stroke();
      ctx.beginPath(); ctx.arc(ox, oy, 30, 0, -toRad(p.angle), p.angle > 0); ctx.stroke();
      tag(ctx, `${formatNumber(p.v0, 3)} m/s · ${formatNumber(p.angle, 3)}°`, tx + 10, ty - 10, cssVar('--accent'));
    }

    // Projectile (interpolated between fixed steps for smooth motion).
    let px = s.y[0]!, py = s.y[1]!;
    if (prev && engine.phase === 'running') {
      px = prev.y[0]! + (s.y[0]! - prev.y[0]!) * a;
      py = prev.y[1]! + (s.y[1]! - prev.y[1]!) * a;
    }
    const sx = cam.toScreenX(px), sy = cam.toScreenY(py);
    const vx = s.y[2]!, vy = s.y[3]!;
    const k = 70 / Math.max(5, p.v0); // vector scale: launch speed ≈ 70 px
    if (p.showComponents) {
      arrow(ctx, sx, sy, sx + vx * k, sy, cssVar('--sci-velocity-x'), 1.5, 7, true);
      arrow(ctx, sx, sy, sx, sy - vy * k, cssVar('--sci-velocity'), 1.5, 7, true);
    }
    if (p.showVelocity) arrow(ctx, sx, sy, sx + vx * k, sy - vy * k, cssVar('--sci-velocity'), 2.25, 10);
    if (p.showAcceleration) {
      const kk = 5; // px per m/s²
      const sp = Math.hypot(vx, vy);
      const kd = p.drag ? ((0.5 * p.rho * p.cd * Math.PI * p.diameter ** 2) / 4) / p.mass : 0;
      const ax = -kd * sp * vx, ay = -p.g - kd * sp * vy;
      arrow(ctx, sx, sy, sx + ax * kk, sy - ay * kk, cssVar('--sci-acceleration'), 2, 9);
    }
    dot(ctx, sx, sy, 7, cssVar('--text-1'), withAlpha(cssVar('--scene-bg'), 0.9));

    drawScaleBar(ctx, cam, 'm', 1, 'proyectil no a escala');
    if (p.drag && p.wind !== 0) {
      // Wind indicator (top right): arrow in the direction the air moves.
      const wx = width - 24, wy = 28, len = 36 * Math.sign(p.wind);
      arrow(ctx, wx - (len > 0 ? 36 : 0), wy, wx - (len > 0 ? 36 : 0) + Math.abs(len) * Math.sign(len), wy, cssVar('--sci-reference'), 2, 8);
      tag(ctx, `viento ${formatNumber(Math.abs(p.wind), 3)} m/s ${p.wind > 0 ? 'a favor' : 'en contra'}`, wx - 46, wy + 4, cssVar('--sci-reference'), 'right');
    }

    // Hover readout
    if (hover) tag(ctx, `x ${formatNumber(hover.x, 4)} m · y ${formatNumber(hover.y, 4)} m`, width - 12, height - 18, cssVar('--text-2'), 'right');
  };

  const fitKey = `${p.v0}|${p.angle}|${p.h0}|${p.hf}|${p.g}|${p.drag}|${p.mass}|${p.cd}|${p.rho}|${p.diameter}|${experiment?.id}`;

  return (
    <SceneCanvas
      engine={engine}
      align="bottom"
      draw={draw}
      fitBounds={fitBounds}
      fitKey={draggingLaunch.current ? undefined : fitKey}
      interaction={interaction}
      ariaLabel={`Escena del lanzamiento de proyectiles: v₀ = ${p.v0} m/s, θ = ${p.angle}°, altura inicial ${p.h0} m.`}
      description={engine.state.impact ? `Impacto a ${formatNumber(engine.state.impact.x, 4)} metros.` : undefined}
      onHover={(pt) => setHover(pt)}
      version={hover}
      minScale={1e-9}
      maxScale={1e9}
    />
  );
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Trayectorias calculadas para tres ángulos de lanzamiento" draw={(ctx, w, h) => {
      const base = projectileModel.validate({ ...projectileModel.defaults, v0: 20 }).params;
      const ground = h - 22;
      const sc = (w - 40) / 45;
      ctx.strokeStyle = cssVar('--scene-axis');
      ctx.beginPath(); ctx.moveTo(0, ground + 0.5); ctx.lineTo(w, ground + 0.5); ctx.stroke();
      [[30, '--run-1'], [45, '--lab-projectile'], [65, '--run-3']].forEach(([ang, col], i) => {
        const pts = predictTrajectory({ ...base, angle: ang as number, drag: i === 1 ? false : base.drag }).points;
        ctx.strokeStyle = cssVar(col as string);
        ctx.lineWidth = i === 1 ? 2.5 : 1.5;
        ctx.setLineDash(i === 1 ? [] : [4, 4]);
        ctx.beginPath();
        pts.forEach(([x, y], j) => (j ? ctx.lineTo(20 + x * sc, ground - y * sc) : ctx.moveTo(20 + x * sc, ground - y * sc)));
        ctx.stroke();
      });
      ctx.setLineDash([]);
      const top = predictTrajectory({ ...base, angle: 45 }).state.apex!;
      dot(ctx, 20 + top.x * sc, ground - top.y * sc, 4, cssVar('--text-1'));
    }} />
  );
}

export const projectileLab: LabDefinition = {
  model: projectileModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  describeSpeed: (s) => `${formatNumber(s, 3)}× tiempo real`,
};
