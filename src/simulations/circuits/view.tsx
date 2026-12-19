import { SceneCanvas, type Bounds } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { clear, tag, zigzag } from '../../rendering/canvas2d/draw';
import { cssVar, withAlpha } from '../../rendering/theme';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { formatNumber } from '../../utilities/format';
import type { LabDefinition, LabViewProps } from '../view-types';
import { capacitorVoltage, circuitModel, currents, MICRO, type CircuitParams, type CircuitState } from './model';

type Pt = [number, number];

const ohms = (r: number) => (r >= 1000 ? `${formatNumber(r / 1000, 3)} kΩ` : `${formatNumber(r, 3)} Ω`);
const amps = (i: number) => (Math.abs(i) >= 1 ? `${formatNumber(i, 3)} A` : `${formatNumber(i * 1000, 3)} mA`);

/** Points at distance d along a closed polyline. */
function along(path: Pt[], d: number): Pt {
  let total = 0;
  const seg: number[] = [];
  for (let i = 1; i < path.length; i++) { const l = Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]); seg.push(l); total += l; }
  let x = ((d % total) + total) % total;
  for (let i = 0; i < seg.length; i++) {
    if (x <= seg[i]!) { const a = path[i]!, b = path[i + 1]!; const t = x / seg[i]!; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
    x -= seg[i]!;
  }
  return path[0]!;
}
function pathLength(path: Pt[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]);
  return total;
}

function Scene({ engine }: LabViewProps<CircuitParams, CircuitState>) {
  const p = engine.params;
  const parallel = p.circuit === 'parallel';
  const W = parallel ? 9 : 8, H = 5;
  const fitBounds = (): Bounds => ({ xmin: -2.2, xmax: W + 1.8, ymin: -0.9, ymax: H + 0.9 });

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const s = engine.state;
    clear(ctx, width, height);
    const X = (x: number) => cam.toScreenX(x), Y = (y: number) => cam.toScreenY(y);
    const wire = cssVar('--text-2');
    const bg = cssVar('--scene-bg');
    const u = cam.scale;
    const discharging = p.circuit === 'rc' && p.phase === 'discharge';
    const [I1, I2] = currents(p, s);

    // Wires
    ctx.strokeStyle = wire;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    const loops: Pt[][] = parallel
      ? [[[0, 0], [0, H], [5, H], [5, 0], [0, 0]], [[0, 0], [0, H], [W, H], [W, 0], [0, 0]]]
      : [[[0, 0], [0, H], [W, H], [W, 0], [0, 0]]];
    for (const loop of loops) {
      ctx.beginPath();
      loop.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(X(x), Y(y)) : ctx.lineTo(X(x), Y(y))));
      ctx.stroke();
    }

    // Moving charges (conventional current, + → −)
    if (p.showCurrent) {
      const dotsOn = (loop: Pt[], offset: number, col: string) => {
        const L = pathLength(loop);
        const gap = 0.55;
        ctx.fillStyle = col;
        for (let d = 0; d < L - 1e-9; d += gap) {
          const [x, y] = along(loop, d + offset);
          ctx.beginPath(); ctx.arc(X(x), Y(y), Math.max(2.5, 0.06 * u), 0, Math.PI * 2); ctx.fill();
        }
      };
      if (p.circuit === 'rc') {
        dotsOn(loops[0]!, (s.flow1 / (p.C * MICRO * p.V)) * 8, withAlpha(cssVar('--sci-field'), 0.85));
      } else {
        const Imax = Math.max(Math.abs(I1), Math.abs(I2), 1e-12);
        dotsOn(loops[0]!, (s.flow1 / Imax) * 1.4, withAlpha(cssVar('--sci-field'), 0.85));
        if (parallel) dotsOn(loops[1]!, (s.flow2 / Imax) * 1.4, withAlpha(cssVar('--sci-velocity'), 0.85));
      }
    }

    const cut = (x: number, y: number, w: number, h: number) => { ctx.fillStyle = bg; ctx.fillRect(X(x - w / 2), Y(y + h / 2), w * u, h * u); };
    const resistorH = (x: number, y: number, label: string, value: string) => {
      cut(x, y, 1.6, 0.5);
      zigzag(ctx, X(x - 0.8), Y(y), X(x + 0.8), Y(y), cssVar('--text-1'), 5, Math.max(5, 0.16 * u), 2.25);
      tag(ctx, `${label} = ${value}`, X(x), Y(y + 0.42), cssVar('--text-1'), 'center');
    };
    const resistorV = (x: number, y: number, label: string, value: string) => {
      cut(x, y, 0.5, 1.6);
      zigzag(ctx, X(x), Y(y + 0.8), X(x), Y(y - 0.8), cssVar('--text-1'), 5, Math.max(5, 0.16 * u), 2.25);
      tag(ctx, `${label} = ${value}`, X(x + 0.38), Y(y) + 4, cssVar('--text-1'));
    };

    // Battery (left side) — long plate is +
    const by = H / 2;
    const batteryCol = discharging ? withAlpha(cssVar('--text-3'), 0.6) : cssVar('--text-1');
    if (discharging) {
      // Battery taken out of the loop: draw it to the side and keep the wire closed.
      const bx = -1.3;
      ctx.strokeStyle = batteryCol;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(X(bx - 0.45), Y(by + 0.12)); ctx.lineTo(X(bx + 0.45), Y(by + 0.12)); ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(X(bx - 0.25), Y(by - 0.12)); ctx.lineTo(X(bx + 0.25), Y(by - 0.12)); ctx.stroke();
      tag(ctx, 'pila desconectada', X(bx), Y(by - 0.55), cssVar('--text-3'), 'center');
    } else {
      cut(0, by, 1.2, 0.5);
      ctx.strokeStyle = cssVar('--sci-error');
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(X(-0.45), Y(by + 0.12)); ctx.lineTo(X(0.45), Y(by + 0.12)); ctx.stroke();
      ctx.strokeStyle = cssVar('--text-1');
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(X(-0.25), Y(by - 0.12)); ctx.lineTo(X(0.25), Y(by - 0.12)); ctx.stroke();
      tag(ctx, '+', X(0.6), Y(by + 0.2), cssVar('--sci-error'));
      tag(ctx, `${formatNumber(p.V, 3)} V`, X(-0.6), Y(by) + 4, cssVar('--text-1'), 'right');
    }

    if (parallel) {
      resistorV(5, H / 2, 'R₁', ohms(p.R1));
      resistorV(W, H / 2, 'R₂', ohms(p.R2));
      tag(ctx, `I₁ = ${amps(I1)}`, X(5.38), Y(H / 2 - 1.05), cssVar('--sci-field'));
      tag(ctx, `I₂ = ${amps(I2)}`, X(W + 0.38), Y(H / 2 - 1.05), cssVar('--sci-velocity'));
      tag(ctx, `I = ${amps(I1 + I2)}`, X(2.5), Y(H + 0.35), cssVar('--text-1'), 'center');
    } else {
      resistorH(W / 2, H, 'R₁', ohms(p.R1));
      if (p.circuit === 'series') {
        resistorV(W, H / 2, 'R₂', ohms(p.R2));
        tag(ctx, `V₁ = ${formatNumber(I1 * p.R1, 3)} V`, X(W / 2), Y(H - 0.5), cssVar('--text-2'), 'center');
        tag(ctx, `V₂ = ${formatNumber(I2 * p.R2, 3)} V`, X(W + 0.38), Y(H / 2 - 0.5), cssVar('--text-2'));
      } else {
        // Capacitor on the right side: two plates with charges proportional to q.
        const cy = H / 2;
        cut(W, cy, 1.4, 0.6);
        ctx.strokeStyle = cssVar('--text-1');
        ctx.lineWidth = 4;
        const gapY = 0.16;
        ctx.beginPath(); ctx.moveTo(X(W - 0.6), Y(cy + gapY)); ctx.lineTo(X(W + 0.6), Y(cy + gapY)); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(X(W - 0.6), Y(cy - gapY)); ctx.lineTo(X(W + 0.6), Y(cy - gapY)); ctx.stroke();
        const frac = Math.max(0, Math.min(1, capacitorVoltage(p, s) / p.V));
        const n = Math.round(frac * 7);
        ctx.font = `700 ${Math.max(10, 0.22 * u)}px ${cssVar('--font-ui')}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < n; i++) {
          const x = X(W - 0.52 + (i * 1.04) / 6);
          ctx.fillStyle = cssVar('--sci-error'); ctx.fillText('+', x, Y(cy + gapY + 0.2));
          ctx.fillStyle = cssVar('--sci-position'); ctx.fillText('−', x, Y(cy - gapY - 0.2));
        }
        tag(ctx, `C = ${formatNumber(p.C, 4)} µF`, X(W + 0.8), Y(cy + 0.5), cssVar('--text-1'));
        tag(ctx, `V_C = ${formatNumber(capacitorVoltage(p, s), 3)} V`, X(W + 0.8), Y(cy - 0.55), cssVar('--sci-potential'));
        // Charge gauge
        const gx = X(W + 0.8), gy = Y(cy - 0.95), gw = 1.1 * u;
        ctx.fillStyle = cssVar('--bg-3'); ctx.fillRect(gx, gy, gw, 6);
        ctx.fillStyle = cssVar('--sci-potential'); ctx.fillRect(gx, gy, gw * frac, 6);
      }
      tag(ctx, `I = ${amps(I1)}`, X(W / 2), Y(-0.45), cssVar('--sci-field'), 'center');
    }
  };

  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey={`${p.circuit}`}
      ariaLabel={p.circuit === 'rc' ? `Circuito RC: pila de ${p.V} V, resistencia de ${p.R1} Ω y condensador de ${p.C} µF (${p.phase === 'charge' ? 'cargando' : 'descargando'}).` : `Dos resistencias de ${p.R1} Ω y ${p.R2} Ω en ${p.circuit === 'series' ? 'serie' : 'paralelo'} con una pila de ${p.V} V.`}
      minScale={10}
      maxScale={400}
    />
  );
}

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Esquema de un circuito con pila, resistencia y condensador" draw={(ctx, w, h) => {
      const x0 = w * 0.2, x1 = w * 0.8, y0 = h * 0.2, y1 = h * 0.8;
      ctx.strokeStyle = cssVar('--text-2'); ctx.lineWidth = 2;
      ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.fillStyle = cssVar('--bg-2');
      ctx.fillRect(x0 - 8, h / 2 - 8, 16, 16);
      ctx.fillRect((x0 + x1) / 2 - 22, y0 - 8, 44, 16);
      ctx.fillRect(x1 - 12, h / 2 - 8, 24, 16);
      ctx.strokeStyle = cssVar('--sci-error'); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x0 - 10, h / 2 - 4); ctx.lineTo(x0 + 10, h / 2 - 4); ctx.stroke();
      ctx.strokeStyle = cssVar('--text-1'); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x0 - 6, h / 2 + 4); ctx.lineTo(x0 + 6, h / 2 + 4); ctx.stroke();
      zigzag(ctx, (x0 + x1) / 2 - 22, y0, (x0 + x1) / 2 + 22, y0, cssVar('--text-1'), 4, 5, 2);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x1 - 12, h / 2 - 4); ctx.lineTo(x1 + 12, h / 2 - 4); ctx.moveTo(x1 - 12, h / 2 + 4); ctx.lineTo(x1 + 12, h / 2 + 4); ctx.stroke();
      ctx.fillStyle = cssVar('--lab-circuits');
      for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(x0 + 20 + i * ((x1 - x0 - 40) / 5), y1, 3, 0, Math.PI * 2); ctx.fill(); }
    }} />
  );
}

export const circuitLab: LabDefinition = {
  model: circuitModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
  playbackDisabled: () => null,
  describeSpeed: (s) => `${formatNumber(s, 3)}× tiempo real`,
};
