import { SceneCanvas, type Bounds } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { clear, dot, tag } from '../../rendering/canvas2d/draw';
import { cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { formatNumber } from '../../utilities/format';
import type { LabDefinition, LabViewProps } from '../view-types';
import { GAP, METALS, metalInfo, electronPosition, kMax, measuredCurrent, photoModel, photonEnergy, wavelengthName, type PhotoParams, type PhotoState } from './model';

/** Approximate colour of light of wavelength λ (nm); UV/IR shown as faint violet/red. */
export function wavelengthColor(l: number): string {
  let r = 0, g = 0, b = 0;
  if (l < 380) { r = 0.55; g = 0.25; b = 0.85; }
  else if (l < 440) { r = -(l - 440) / 60; b = 1; }
  else if (l < 490) { g = (l - 440) / 50; b = 1; }
  else if (l < 510) { g = 1; b = -(l - 510) / 20; }
  else if (l < 580) { r = (l - 510) / 70; g = 1; }
  else if (l < 645) { r = 1; g = -(l - 645) / 65; }
  else { r = 1; }
  const k = (x: number) => Math.round(255 * Math.max(0, Math.min(1, x)) * 0.92);
  return `rgb(${k(r)}, ${k(g)}, ${k(b)})`;
}

/** Deterministic pseudo-random height for an electron (from its emission time). */
const lane = (t0: number) => { const x = Math.sin(t0 * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };

const PLATE = 12; // half-height of the plates (mm)

function Scene({ engine }: LabViewProps<PhotoParams, PhotoState>) {
  const p = engine.params;
  const fitBounds = (): Bounds => ({ xmin: -22, xmax: 26, ymin: -24, ymax: 22 });

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    clear(ctx, width, height);
    const mm = (x: number, y: number) => [cam.toScreenX(x), cam.toScreenY(y)] as const;
    const d = GAP * 1000; // mm
    const col = wavelengthColor(p.lambda);

    // Vacuum tube
    const [tx0, ty0] = mm(-6, PLATE + 6), [tx1, ty1] = mm(d + 6, -PLATE - 6);
    ctx.fillStyle = withAlpha(cssVar('--lab-modern'), 0.05);
    ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.25);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(tx0, ty0, tx1 - tx0, ty1 - ty0, 18); ctx.fill(); ctx.stroke();
    tag(ctx, 'vacío', tx1 - 8, ty0 + 16, cssVar('--text-3'), 'right');

    // Light beam from the lamp to the cathode
    const [lx, ly] = mm(-18, 16);
    const [cx0, cy0] = mm(0, PLATE * 0.7), [cx1, cy1] = mm(0, -PLATE * 0.7);
    if (p.power > 0) {
      const g = ctx.createLinearGradient(lx, ly, cx0, (cy0 + cy1) / 2);
      g.addColorStop(0, withAlpha(col, 0.15));
      g.addColorStop(1, withAlpha(col, Math.min(0.6, 0.15 + p.power / 60)));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(lx, ly - 6); ctx.lineTo(cx0, cy0); ctx.lineTo(cx1, cy1); ctx.lineTo(lx, ly + 6); ctx.closePath(); ctx.fill();
      // Photons as short wavy dashes travelling along the beam
      const n = Math.round(4 + p.power / 4);
      for (let k = 0; k < n; k++) {
        const f = ((s.t / 40 + k / n) % 1);
        const fy = ((k * 0.618) % 1) * 2 - 1;
        const x = lx + (cx0 - lx) * f, y = ly + ((cy0 + cy1) / 2 + fy * (cy1 - cy0) * 0.4 * f - ly) * f;
        dot(ctx, x, y, 2.5, col);
      }
    }
    ctx.fillStyle = cssVar('--bg-4');
    ctx.beginPath(); ctx.arc(lx, ly, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.stroke();
    tag(ctx, `${p.lambda} nm · ${wavelengthName(p.lambda)}${p.lambda < 380 ? ' (invisible)' : ''} · ${photonEnergy(p).toFixed(2)} eV por fotón`, lx - 10, ly - 18, cssVar('--text-2'));

    // Plates
    const [ax, ay0] = mm(d, PLATE), [, ay1] = mm(d, -PLATE);
    const [kx, ky0] = mm(0, PLATE), [, ky1] = mm(0, -PLATE);
    ctx.fillStyle = metalInfo(p).color;
    ctx.fillRect(kx - 8, ky0, 8, ky1 - ky0);
    ctx.strokeStyle = cssVar('--text-2');
    ctx.lineWidth = 1;
    ctx.strokeRect(kx - 8, ky0, 8, ky1 - ky0);
    ctx.fillStyle = cssVar('--bg-4');
    ctx.fillRect(ax, ay0, 6, ay1 - ay0);
    ctx.strokeRect(ax, ay0, 6, ay1 - ay0);
    tag(ctx, `${metalInfo(p).label} (φ = ${metalInfo(p).phi} eV)`, kx - 4, ky1 + 16, cssVar('--text-2'), 'center');
    tag(ctx, 'ánodo', ax + 3, ay1 + 16, cssVar('--text-2'), 'center');

    // Electrons
    const ec = cssVar('--sci-position');
    for (const e of s.active) {
      const x = electronPosition(e, p, s.t) * 1000;
      const y = (lane(e.t0) * 2 - 1) * PLATE * 0.8;
      const [X, Y] = mm(Math.max(0, Math.min(d, x)), y);
      dot(ctx, X + 2, Y, 3.2, ec);
    }

    // Circuit: wires, battery and ammeter
    const by = -PLATE - 9;
    const [, wy] = mm(-4, by), [wax] = mm(d + 3, by);
    ctx.strokeStyle = cssVar('--text-2');
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(kx - 4, ky1); ctx.lineTo(kx - 4, wy); ctx.lineTo(wax, wy); ctx.lineTo(wax, ay1);
    ctx.stroke();
    // Battery (long plate = +). Positive V: anode at +.
    const [bx] = mm(d * 0.3, by);
    ctx.fillStyle = cssVar('--scene-bg');
    ctx.fillRect(bx - 8, wy - 12, 16, 24);
    ctx.strokeStyle = cssVar('--text-1');
    const plus = p.V >= 0 ? 1 : -1; // long plate on the anode side when V > 0
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bx - 4 * plus, wy - 12); ctx.lineTo(bx - 4 * plus, wy + 12); ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(bx + 4 * plus, wy - 6); ctx.lineTo(bx + 4 * plus, wy + 6); ctx.stroke();
    tag(ctx, `V = ${p.V >= 0 ? '+' : ''}${p.V.toFixed(2)} V`, bx - 16, wy + 30, cssVar('--text-1'), 'right');
    // Ammeter
    const [amx] = mm(d * 0.75, by);
    ctx.fillStyle = cssVar('--scene-bg');
    ctx.beginPath(); ctx.arc(amx, wy, 13, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = cssVar('--text-1'); ctx.stroke();
    ctx.fillStyle = cssVar('--text-1');
    ctx.font = `700 12px ${cssVar('--font-ui')}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('A', amx, wy + 0.5);
    const I = measuredCurrent(s, p);
    tag(ctx, `I = ${I === null ? '…' : formatNumber(I * 1e9, 3) + ' nA'}`, amx + 18, wy + 30, cssVar('--text-1'));

    const K = kMax(p);
    tag(ctx, K > 0 ? `K_max = hf − φ = ${K.toFixed(2)} eV` : `hf = ${photonEnergy(p).toFixed(2)} eV < φ: ningún fotón puede arrancar un electrón`, 14, height - 56, K > 0 ? cssVar('--text-2') : cssVar('--sci-error'));
  };

  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey="photo"
      ariaLabel={`Luz de ${p.lambda} nm sobre una placa de ${metalInfo(p).label} con ${p.V} V entre placas.`}
    />
  );
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Luz arrancando electrones de una placa metálica" draw={(ctx, w, h) => {
      const c = wavelengthColor(400);
      ctx.fillStyle = withAlpha(c, 0.35);
      ctx.beginPath(); ctx.moveTo(w * 0.08, h * 0.15); ctx.lineTo(w * 0.36, h * 0.35); ctx.lineTo(w * 0.36, h * 0.65); ctx.lineTo(w * 0.08, h * 0.25); ctx.fill();
      ctx.fillStyle = METALS.sodium.color; ctx.fillRect(w * 0.36, h * 0.2, 6, h * 0.6);
      ctx.fillStyle = cssVar('--bg-4'); ctx.fillRect(w * 0.8, h * 0.2, 6, h * 0.6);
      for (let i = 0; i < 6; i++) dot(ctx, w * (0.45 + i * 0.055), h * (0.3 + ((i * 0.37) % 1) * 0.4), 3, cssVar('--sci-position'));
    }} />
  );
}

export const photoLab: LabDefinition = {
  model: photoModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  describeSpeed: (s) => `1 s = ${formatNumber(s, 3)} ns simulados`,
};
