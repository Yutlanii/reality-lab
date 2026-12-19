import { SceneCanvas, type Bounds, type SceneInteraction } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { arrow, clear, dot, drawScaleBar, tag } from '../../rendering/canvas2d/draw';
import { cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { formatNumber } from '../../utilities/format';
import type { LabDefinition, LabViewProps } from '../view-types';
import {
  SNELL_R, aperture, axisExtent, criticalAngle, focalLength, measuredRefraction, opticsModel, predictedImage,
  type OpticsParams, type OpticsState, type Ray, type RayKind,
} from './model';

const DEG = Math.PI / 180;

function rayColor(kind: RayKind): string {
  switch (kind) {
    case 'parallel': return cssVar('--sci-velocity');
    case 'central': return cssVar('--sci-acceleration');
    case 'focal': return cssVar('--sci-position');
    default: return cssVar('--lab-optics');
  }
}

/** Draw the part of a ray the light has already covered at time t. */
function drawRay(ctx: CanvasRenderingContext2D, cam: Camera2D, r: Ray, t: number, col: string, width: number): void {
  ctx.strokeStyle = col;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(cam.toScreenX(r.pts[0]!), cam.toScreenY(r.pts[1]!));
  for (let i = 0; i + 3 < r.pts.length; i += 2) {
    const k = i / 2;
    const t0 = r.times[k]!, t1 = r.times[k + 1]!;
    if (t <= t0) break;
    const f = t >= t1 ? 1 : (t - t0) / (t1 - t0);
    const x = r.pts[i]! + (r.pts[i + 2]! - r.pts[i]!) * f, y = r.pts[i + 1]! + (r.pts[i + 3]! - r.pts[i + 1]!) * f;
    ctx.lineTo(cam.toScreenX(x), cam.toScreenY(y));
    if (f < 1) {
      ctx.stroke();
      dot(ctx, cam.toScreenX(x), cam.toScreenY(y), 3.5, col);
      return;
    }
  }
  ctx.stroke();
}

function angleArc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, a0: number, a1: number, col: string): void {
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.min(a0, a1), Math.max(a0, a1));
  ctx.stroke();
}

function elementBounds(p: OpticsParams): Bounds {
  const { xmin, xmax } = axisExtent(p);
  const pred = predictedImage(p);
  const ap = aperture(p);
  const yImg = pred ? Math.abs(pred.m * p.hObj) : 0;
  const ext = Math.min(Math.max(ap * 1.25, p.hObj * 1.6, yImg * 1.2), 4 * ap);
  return { xmin, xmax, ymin: -ext, ymax: ext };
}

function Scene({ engine }: LabViewProps<OpticsParams, OpticsState>) {
  const p = engine.params;
  const snell = p.setup === 'snell';

  const fitBounds = (): Bounds => (snell ? { xmin: -SNELL_R * 1.15, xmax: SNELL_R * 1.15, ymin: -SNELL_R * 1.1, ymax: SNELL_R * 1.1 } : elementBounds(p));

  const interaction: SceneInteraction = snell
    ? {
      hitTest: (wx, wy) => {
        const th = p.theta1 * DEG;
        return Math.hypot(wx + SNELL_R * Math.sin(th), wy - SNELL_R * Math.cos(th)) < SNELL_R * 0.12 ? { id: 'source', cursor: 'grab' } : null;
      },
      onDrag: (_h, wx, wy) => {
        const a = Math.atan2(-wx, Math.max(0.01, wy)) / DEG;
        engine.update('theta1', Math.round(Math.max(0, Math.min(89, a)) * 2) / 2);
      },
    }
    : {
      hitTest: (wx, wy) => (Math.abs(wx + p.dObj) < Math.max(1, p.dObj * 0.06) && wy > -0.5 && wy < p.hObj * 1.2 ? { id: 'object', cursor: 'ew-resize' } : null),
      onDrag: (_h, wx) => engine.update('dObj', Math.round(Math.max(1, Math.min(100, -wx)) * 2) / 2),
    };

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    clear(ctx, width, height);
    ctx.lineCap = 'round';
    if (snell) drawSnell(ctx, cam, p, s, width, height);
    else drawElement(ctx, cam, p, s, width, height);
    drawScaleBar(ctx, cam, 'cm');
  };

  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey={snell ? 'snell' : `${p.setup}|${p.shape}|${p.focal}|${p.hObj}`}
      interaction={interaction}
      ariaLabel={snell ? `Rayo de luz pasando de n = ${p.n1} a n = ${p.n2} con ${p.theta1}° de incidencia.` : `${p.setup === 'lens' ? 'Lente' : 'Espejo'} ${p.shape === 'converging' ? 'convergente' : 'divergente'} de f = ${p.focal} cm con un objeto a ${p.dObj} cm.`}
    />
  );
}

function drawSnell(ctx: CanvasRenderingContext2D, cam: Camera2D, p: OpticsParams, s: OpticsState, width: number, height: number): void {
  const y0 = cam.toScreenY(0), x0 = cam.toScreenX(0);
  const glass = cssVar('--lab-optics');
  // Media: the denser, the darker.
  ctx.fillStyle = withAlpha(glass, Math.min(0.3, (p.n1 - 1) * 0.25));
  ctx.fillRect(0, 0, width, y0);
  ctx.fillStyle = withAlpha(glass, Math.min(0.3, (p.n2 - 1) * 0.25));
  ctx.fillRect(0, y0, width, height - y0);
  ctx.strokeStyle = cssVar('--line-3');
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(width, y0); ctx.stroke();
  tag(ctx, `medio 1 · n₁ = ${p.n1.toFixed(2)}`, 14, y0 - 12, cssVar('--text-2'));
  tag(ctx, `medio 2 · n₂ = ${p.n2.toFixed(2)}`, 14, y0 + 22, cssVar('--text-2'));
  // Normal
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.35);
  ctx.beginPath(); ctx.moveTo(x0, cam.toScreenY(SNELL_R)); ctx.lineTo(x0, cam.toScreenY(-SNELL_R)); ctx.stroke();
  ctx.setLineDash([]);
  tag(ctx, 'normal', x0 + 6, cam.toScreenY(SNELL_R) + 10, cssVar('--text-3'));

  const col = cssVar('--lab-optics');
  for (const r of s.rays) {
    const w = r.kind === 'reflected' ? 1.5 + 2.5 * r.weight : 3.5;
    drawRay(ctx, cam, r, s.t, withAlpha(col, r.kind === 'reflected' ? Math.max(0.25, r.weight) : r.kind === 'refracted' ? Math.max(0.35, r.weight) : 1), w);
  }
  // Angles
  const R = Math.min(70, 0.3 * SNELL_R * cam.scale);
  const th1 = p.theta1 * DEG;
  angleArc(ctx, x0, y0, R, -Math.PI / 2, -Math.PI / 2 - th1, cssVar('--text-2'));
  tag(ctx, `θ₁ = ${p.theta1.toFixed(1)}°`, x0 - R * Math.sin(th1 / 2) - 8, y0 - R * Math.cos(th1 / 2) - 12, cssVar('--text-1'), 'right');
  const t2 = measuredRefraction(s);
  if (t2 !== null && s.t >= (s.rays[0]?.times[1] ?? 0)) {
    angleArc(ctx, x0, y0, R, Math.PI / 2, Math.PI / 2 - t2 * DEG, cssVar('--text-2'));
    tag(ctx, `θ₂ = ${t2.toFixed(1)}°`, x0 + R * Math.sin((t2 * DEG) / 2) + 8, y0 + R * Math.cos((t2 * DEG) / 2) + 16, cssVar('--text-1'));
  } else if (t2 === null && s.done) {
    tag(ctx, 'reflexión total', x0 + 12, y0 + 40, cssVar('--sci-error'));
  }
  const c = criticalAngle(p.n1, p.n2);
  if (c !== null) tag(ctx, `ángulo límite θc = ${c.toFixed(1)}°`, width - 14, height - 74, cssVar('--text-2'), 'right');
  // Source (draggable)
  const sx = cam.toScreenX(-SNELL_R * Math.sin(th1)), sy = cam.toScreenY(SNELL_R * Math.cos(th1));
  dot(ctx, sx, sy, 9, cssVar('--sci-energy'), cssVar('--scene-bg'));
  tag(ctx, 'fuente (arrastra)', sx + 12, sy - 10, cssVar('--text-3'));
}

function drawElement(ctx: CanvasRenderingContext2D, cam: Camera2D, p: OpticsParams, s: OpticsState, width: number, height: number): void {
  const mirror = p.setup === 'mirror';
  const f = focalLength(p);
  const ap = aperture(p);
  const y0 = cam.toScreenY(0), x0 = cam.toScreenX(0);
  // Optical axis
  ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.3);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(width, y0); ctx.stroke();
  // Focal points
  const marks: [number, string][] = mirror ? [[-f, 'F'], [-2 * f, 'C']] : [[-f, 'F'], [f, "F'"], [-2 * f, '2F'], [2 * f, "2F'"]];
  for (const [x, label] of marks) {
    const X = cam.toScreenX(x);
    if (X < -20 || X > width + 20) continue;
    dot(ctx, X, y0, label.startsWith('2') || label === 'C' ? 2.5 : 4, cssVar('--text-2'));
    tag(ctx, label, X, y0 + 18, cssVar('--text-2'), 'center');
  }
  // Element
  const top = cam.toScreenY(ap), bot = cam.toScreenY(-ap);
  const glass = cssVar('--lab-optics');
  if (mirror) {
    const bulge = Math.min(18, ap * cam.scale * 0.12) * (p.shape === 'converging' ? 1 : -1);
    ctx.strokeStyle = cssVar('--text-1');
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x0, top); ctx.quadraticCurveTo(x0 + 2 * bulge, y0, x0, bot); ctx.stroke();
    // Hatching behind the mirror
    ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.35);
    ctx.lineWidth = 1;
    for (let y = top + 6; y < bot; y += 10) { ctx.beginPath(); ctx.moveTo(x0 + 4 + bulge * (1 - ((y - y0) / (bot - y0)) ** 2), y); ctx.lineTo(x0 + 12 + bulge * (1 - ((y - y0) / (bot - y0)) ** 2), y - 6); ctx.stroke(); }
  } else {
    const w = Math.min(16, Math.max(8, ap * cam.scale * 0.1));
    ctx.fillStyle = withAlpha(glass, 0.22);
    ctx.strokeStyle = glass;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (p.shape === 'converging') {
      ctx.moveTo(x0, top);
      ctx.quadraticCurveTo(x0 + 2 * w, y0, x0, bot);
      ctx.quadraticCurveTo(x0 - 2 * w, y0, x0, top);
    } else {
      ctx.moveTo(x0 - w, top); ctx.lineTo(x0 + w, top);
      ctx.quadraticCurveTo(x0 + 0.2 * w, y0, x0 + w, bot);
      ctx.lineTo(x0 - w, bot);
      ctx.quadraticCurveTo(x0 - 0.2 * w, y0, x0 - w, top);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  // Rays
  for (const r of s.rays) {
    const col = rayColor(r.kind);
    drawRay(ctx, cam, r, s.t, r.kind === 'fan' ? withAlpha(col, 0.45) : col, r.kind === 'fan' ? 1.5 : 2.25);
    if (r.virtual && s.done) {
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = withAlpha(col, r.kind === 'fan' ? 0.35 : 0.7);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cam.toScreenX(r.virtual[0]), cam.toScreenY(r.virtual[1])); ctx.lineTo(cam.toScreenX(r.virtual[2]), cam.toScreenY(r.virtual[3])); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  // Object (draggable)
  const ox = cam.toScreenX(-p.dObj);
  arrow(ctx, ox, y0, ox, cam.toScreenY(p.hObj), cssVar('--text-1'), 3, 11);
  tag(ctx, 'objeto (arrastra)', ox, y0 + 36, cssVar('--text-3'), 'center');
  // Image
  if (s.done && s.image) {
    const real = mirror ? s.image.x < 0 : s.image.x > 0;
    const ix = cam.toScreenX(s.image.x), iy = cam.toScreenY(s.image.y);
    if (ix > -40 && ix < width + 40) {
      arrow(ctx, ix, y0, ix, iy, cssVar('--sci-error'), 3, 11, !real);
      tag(ctx, `imagen ${real ? 'real' : 'virtual'}`, ix, s.image.y >= 0 ? y0 + 36 : y0 - 26, cssVar('--sci-error'), 'center');
    }
  } else if (s.done) {
    tag(ctx, 'rayos paralelos: imagen en el infinito', width - 14, 40, cssVar('--text-2'), 'right');
  }
  // Legend for the principal rays
  if (p.showPrincipal) {
    const items: [RayKind, string][] = [['parallel', 'paralelo al eje → por el foco'], ['central', 'por el centro: no se desvía'], ['focal', 'por el foco → sale paralelo']];
    items.forEach(([k, label], i) => {
      ctx.fillStyle = rayColor(k);
      ctx.fillRect(width - 230, height - 92 + i * 18, 14, 3);
      tag(ctx, label, width - 210, height - 86 + i * 18, cssVar('--text-2'));
    });
  }
  tag(ctx, `f = ${formatNumber(f, 3)} cm · d_o = ${formatNumber(p.dObj, 3)} cm`, 14, height - 56, cssVar('--text-2'));
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Lente convergente formando una imagen" draw={(ctx, w, h) => {
      const c = cssVar('--lab-optics');
      const cx = w / 2, cy = h / 2;
      ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.3);
      ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(w, cy); ctx.stroke();
      ctx.fillStyle = withAlpha(c, 0.25); ctx.strokeStyle = c; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx, cy - h * 0.38); ctx.quadraticCurveTo(cx + 16, cy, cx, cy + h * 0.38); ctx.quadraticCurveTo(cx - 16, cy, cx, cy - h * 0.38); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = c; ctx.lineWidth = 2;
      for (const y of [-0.25, 0, 0.25]) { ctx.beginPath(); ctx.moveTo(w * 0.08, cy - h * 0.25); ctx.lineTo(cx, cy + y * h); ctx.lineTo(w * 0.86, cy + h * 0.22); ctx.stroke(); }
    }} />
  );
}

export const opticsLab: LabDefinition = {
  model: opticsModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  describeSpeed: (s) => `1 s = ${formatNumber(s * 1e9, 3)} ns simulados`,
};
