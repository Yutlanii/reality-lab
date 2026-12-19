import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { SceneCanvas, type Bounds, type SceneInteraction } from '../../rendering/canvas2d/SceneCanvas';
import type { Camera2D } from '../../rendering/canvas2d/camera';
import { arrow, clear, dot, drawGrid, drawScaleBar, polyline, tag } from '../../rendering/canvas2d/draw';
import { cssVar, getThemeVersion, mix, parseColor, withAlpha } from '../../rendering/theme';
import { settingsStore } from '../../persistence/app-state';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { NumberControl } from '../../components/controls/controls';
import { Icon } from '../../components/Icon';
import { formatNumber } from '../../utilities/format';
import type { LabDefinition, LabViewProps, WorkspaceUI } from '../view-types';
import { physicalField, potentialScale } from './units';
import { CORE_RADIUS, contourLevels, contourSegments, fieldAt, fieldInto, K_COULOMB, MICRO, potentialGrid, traceFieldLines, type Charge, type FieldLine } from './field';
import { electricModel, MAX_CHARGES, MAX_Q, type ElectricParams, type ElectricState, type Point } from './model';

export type Tool = 'select' | 'add+' | 'add-' | 'probeA' | 'probeB' | 'test';

function useUI<T>(ui: WorkspaceUI, key: string, fallback: T): T {
  return useSyncExternalStore(ui.subscribe, () => (ui.get()[key] as T) ?? fallback, () => fallback);
}
const setUI = (ui: WorkspaceUI, patch: Record<string, unknown>) => ui.set((s) => ({ ...s, ...patch }));

const snap = (v: number, step = 0.05) => Math.round(v / step) * step;
const newChargeId = (cs: Charge[]) => {
  let i = cs.length + 1;
  while (cs.some((c) => c.id === `c${i}`)) i++;
  return `c${i}`;
};

/* ---------------------------------------------------------------- cached field layers */

interface Layers {
  key: string;
  potential: HTMLCanvasElement | null;
  vmax: number;
  v0: number;
  contours: { level: number; segs: Float32Array }[];
  lines: FieldLine[];
  bounds: Bounds;
}

function potentialMap(charges: Charge[], b: Bounds, nx: number, ny: number): { canvas: HTMLCanvasElement; vmax: number; v0: number } {
  const grid = potentialGrid(charges, b, nx, ny, CORE_RADIUS);
  const qmax = Math.max(1e-9, ...charges.map((c) => Math.abs(c.q)));
  const vmax = Math.min(Math.max(Math.abs(grid.min), Math.abs(grid.max)), (K_COULOMB * qmax * MICRO) / 0.12) || 1;
  const v0 = vmax / 300;
  const denom = Math.log10(1 + vmax / v0);
  const pos = cssVar('--charge-pos'), neg = cssVar('--charge-neg'), mid = cssVar('--div-neutral');
  const [mr, mg, mb] = parseColor(mid);
  const canvas = document.createElement('canvas');
  canvas.width = nx;
  canvas.height = ny;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(nx, ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const v = grid.values[j * nx + i]!;
      const o = ((ny - 1 - j) * nx + i) * 4; // image rows go top→bottom, world y goes up
      if (Number.isNaN(v)) { img.data[o + 3] = 0; continue; }
      const t = Math.min(1, Math.log10(1 + Math.abs(v) / v0) / denom);
      const [r, g, bb] = t <= 0 ? [mr, mg, mb] : mix(mid, v > 0 ? pos : neg, Math.pow(t, 0.9));
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = bb; img.data[o + 3] = 150;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas, vmax, v0 };
}

function computeLayers(p: ElectricParams, cam: Camera2D, key: string): Layers {
  const b = cam.bounds;
  const quality = settingsStore.get().quality;
  const cell = quality === 'low' ? 7 : 4;
  const nx = Math.max(20, Math.min(480, Math.round(cam.width / cell)));
  const ny = Math.max(14, Math.min(320, Math.round(cam.height / cell)));
  let potential: HTMLCanvasElement | null = null;
  let vmax = 1, v0 = 1;
  if (p.showPotential && p.charges.length > 0 && typeof document !== 'undefined') {
    const m = potentialMap(p.charges, b, nx, ny);
    potential = m.canvas; vmax = m.vmax; v0 = m.v0;
  }
  const contours: Layers['contours'] = [];
  if (p.showEquipotentials && p.charges.length > 0) {
    const grid = potentialGrid(p.charges, b, Math.round(nx * 0.75), Math.round(ny * 0.75), CORE_RADIUS * 1.5);
    for (const level of contourLevels(grid.min, grid.max, p.contourDensity)) contours.push({ level, segs: contourSegments(grid, level) });
  }
  const lines = p.showLines && p.charges.length > 0
    ? traceFieldLines(p.charges, { linesPerMicroC: p.lineDensity, bounds: b, step: Math.max(0.004, Math.min(0.05, 2.5 / cam.scale)), maxSteps: 2500 })
    : [];
  return { key, potential, vmax, v0, contours, lines, bounds: b };
}

/* ---------------------------------------------------------------- scene */

function Scene({ engine, ui }: LabViewProps<ElectricParams, ElectricState>) {
  const p = engine.params;
  const tool = useUI<Tool>(ui, 'tool', 'select');
  const selected = useUI<string | null>(ui, 'selected', null);
  const layers = useRef<Layers | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const fitBounds = (): Bounds => {
    let xmin = -3.5, xmax = 3.5, ymin = -2.2, ymax = 2.2;
    for (const c of p.charges) { xmin = Math.min(xmin, c.x - 1.2); xmax = Math.max(xmax, c.x + 1.2); ymin = Math.min(ymin, c.y - 1.2); ymax = Math.max(ymax, c.y + 1.2); }
    return { xmin, xmax, ymin, ymax };
  };

  const atStart = () => engine.phase !== 'running' && engine.state.t === 0;

  const hitCharge = (sx: number, sy: number, cam: Camera2D): Charge | null => {
    for (let i = p.charges.length - 1; i >= 0; i--) {
      const c = p.charges[i]!;
      if (Math.hypot(cam.toScreenX(c.x) - sx, cam.toScreenY(c.y) - sy) < 16) return c;
    }
    return null;
  };

  const interaction: SceneInteraction = {
    hitTest: (_wx, _wy, sx, sy, cam) => {
      const near = (pt: Point | null) => pt && Math.hypot(cam.toScreenX(pt.x) - sx, cam.toScreenY(pt.y) - sy) < 12;
      if (p.testEnabled && atStart() && Math.hypot(cam.toScreenX(p.testX) - sx, cam.toScreenY(p.testY) - sy) < 12) return { id: 'test', cursor: 'grab' };
      if (near(p.probeA)) return { id: 'probeA', cursor: 'grab' };
      if (near(p.probeB)) return { id: 'probeB', cursor: 'grab' };
      const c = hitCharge(sx, sy, cam);
      return c ? { id: 'charge', data: c.id, cursor: 'grab' } : null;
    },
    onDragStart: (h) => {
      if (h.id === 'charge') setUI(ui, { selected: h.data });
    },
    onDrag: (h, wx, wy) => {
      const P = engine.params;
      const x = snap(wx), y = snap(wy);
      if (h.id === 'charge') engine.setParams({ ...P, charges: P.charges.map((c) => (c.id === h.data ? { ...c, x, y } : c)) });
      else if (h.id === 'probeA') engine.setParams({ ...P, probeA: { x: snap(wx, 0.01), y: snap(wy, 0.01) } });
      else if (h.id === 'probeB') engine.setParams({ ...P, probeB: { x: snap(wx, 0.01), y: snap(wy, 0.01) } });
      else if (h.id === 'test') engine.setParams({ ...P, testX: snap(wx, 0.01), testY: snap(wy, 0.01) });
    },
    onClick: (wx, wy) => {
      const P = engine.params;
      const t = toolRef.current;
      if (t === 'add+' || t === 'add-') {
        if (P.charges.length >= MAX_CHARGES) return;
        const id = newChargeId(P.charges);
        engine.setParams({ ...P, charges: [...P.charges, { id, x: snap(wx), y: snap(wy), q: t === 'add+' ? 2 : -2 }] });
        setUI(ui, { selected: id });
      } else if (t === 'probeA') engine.setParams({ ...P, probeA: { x: snap(wx, 0.01), y: snap(wy, 0.01) } });
      else if (t === 'probeB') engine.setParams({ ...P, probeB: { x: snap(wx, 0.01), y: snap(wy, 0.01) } });
      else if (t === 'test') engine.setParams({ ...P, testEnabled: true, testX: snap(wx, 0.01), testY: snap(wy, 0.01) });
      else setUI(ui, { selected: null });
    },
    onKey: (e) => {
      const sel = selectedRef.current;
      const P = engine.params;
      const c = P.charges.find((x) => x.id === sel);
      if (!c) return false;
      const step = e.shiftKey ? 0.01 : 0.1;
      const move = (dx: number, dy: number) => engine.setParams({ ...P, charges: P.charges.map((x) => (x.id === sel ? { ...x, x: Number((x.x + dx).toFixed(3)), y: Number((x.y + dy).toFixed(3)) } : x)) });
      switch (e.key) {
        case 'ArrowLeft': move(-step, 0); return true;
        case 'ArrowRight': move(step, 0); return true;
        case 'ArrowUp': move(0, step); return true;
        case 'ArrowDown': move(0, -step); return true;
        case 'Delete': case 'Backspace':
          engine.setParams({ ...P, charges: P.charges.filter((x) => x.id !== sel) });
          setUI(ui, { selected: null });
          return true;
        case 'Escape': setUI(ui, { selected: null }); return true;
      }
      return false;
    },
    emptyCursor: () => (toolRef.current === 'select' ? 'grab' : 'crosshair'),
  };

  const draw = (ctx: CanvasRenderingContext2D, cam: Camera2D, { width, height }: { width: number; height: number }) => {
    const P = engine.params;
    const s = engine.state;
    clear(ctx, width, height);
    const key = JSON.stringify([P.charges, P.showPotential, P.showEquipotentials, P.showLines, P.lineDensity, P.contourDensity, cam.snapshot(), width, height, getThemeVersion(), settingsStore.get().quality]);
    if (!layers.current || layers.current.key !== key) layers.current = computeLayers(P, cam, key);
    const L = layers.current;

    if (L.potential) {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(L.potential, 0, 0, width, height);
    }
    drawGrid(ctx, cam, { unit: P.lengthUnit, minPx: 80 });

    // Equipotentials
    if (P.showEquipotentials) {
      const pc = cssVar('--sci-potential');
      for (const { level, segs } of L.contours) {
        ctx.strokeStyle = level === 0 ? withAlpha(cssVar('--text-1'), 0.7) : withAlpha(pc, 0.85);
        ctx.lineWidth = level === 0 ? 1.5 : 1;
        ctx.setLineDash(level === 0 ? [5, 4] : []);
        ctx.beginPath();
        for (let i = 0; i < segs.length; i += 4) {
          ctx.moveTo(cam.toScreenX(segs[i]!), cam.toScreenY(segs[i + 1]!));
          ctx.lineTo(cam.toScreenX(segs[i + 2]!), cam.toScreenY(segs[i + 3]!));
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Field lines with direction arrows.
    if (P.showLines) {
      const lc = withAlpha(cssVar('--text-1'), 0.62);
      ctx.strokeStyle = lc;
      ctx.lineWidth = 1.2;
      for (const line of L.lines) {
        const pts = line.points;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i += 2) {
          const X = cam.toScreenX(pts[i]!), Y = cam.toScreenY(pts[i + 1]!);
          if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
        }
        ctx.stroke();
        // arrowheads roughly every 140 px of screen length
        let acc = 0;
        for (let i = 2; i < pts.length - 2; i += 2) {
          const x0 = cam.toScreenX(pts[i - 2]!), y0 = cam.toScreenY(pts[i - 1]!);
          const x1 = cam.toScreenX(pts[i]!), y1 = cam.toScreenY(pts[i + 1]!);
          acc += Math.hypot(x1 - x0, y1 - y0);
          if (acc > 140) {
            acc = 0;
            const dir = line.direction;
            const ux = (x1 - x0) * dir, uy = (y1 - y0) * dir;
            const len = Math.hypot(ux, uy) || 1;
            arrow(ctx, x1 - (ux / len) * 6, y1 - (uy / len) * 6, x1 + (ux / len) * 2, y1 + (uy / len) * 2, lc, 1.2, 7);
          }
        }
      }
    }

    // Field vectors on a grid (length ∝ log|E|, so both near and far field stay readable).
    if (P.showVectors && P.charges.length > 0) {
      const spacing = width / P.vectorDensity;
      const buf = new Float64Array(3);
      const pts: [number, number, number, number, number][] = [];
      for (let sy = spacing / 2; sy < height; sy += spacing) {
        for (let sx = spacing / 2; sx < width; sx += spacing) {
          const wx = cam.toWorldX(sx), wy = cam.toWorldY(sy);
          let tooClose = false;
          for (const c of P.charges) if (Math.hypot(wx - c.x, wy - c.y) < Math.max(CORE_RADIUS * 3, 14 / cam.scale)) tooClose = true;
          if (tooClose) continue;
          const m = fieldInto(P.charges, wx, wy, buf);
          if (m > 0 && Number.isFinite(m)) pts.push([sx, sy, buf[0]! / m, buf[1]! / m, m]);
        }
      }
      const mags = pts.map((q) => q[4]).sort((a, b) => a - b);
      const lo = Math.log10(mags[Math.floor(mags.length * 0.05)] ?? 1), hi = Math.log10(mags[Math.floor(mags.length * 0.97)] ?? 10);
      const fc = cssVar('--sci-field');
      for (const [sx, sy, ux, uy, m] of pts) {
        const t = Math.max(0.15, Math.min(1, (Math.log10(m) - lo) / Math.max(1e-6, hi - lo)));
        const len = spacing * 0.75 * t;
        arrow(ctx, sx - (ux * len) / 2, sy + (uy * len) / 2, sx + (ux * len) / 2, sy - (uy * len) / 2, withAlpha(fc, 0.35 + 0.65 * t), 1.4, 5 + 2 * t);
      }
    }

    // Probes
    const probe = (pt: Point | null, name: string) => {
      if (!pt) return;
      const X = cam.toScreenX(pt.x), Y = cam.toScreenY(pt.y);
      const f = physicalField(P, pt.x, pt.y);
      const m = Math.hypot(f.Ex, f.Ey);
      if (m > 0 && Number.isFinite(m)) arrow(ctx, X, Y, X + (f.Ex / m) * 34, Y - (f.Ey / m) * 34, cssVar('--sci-field'), 2.2, 9);
      ctx.strokeStyle = cssVar('--accent');
      ctx.lineWidth = 1.75;
      ctx.beginPath(); ctx.arc(X, Y, 7, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(X - 11, Y); ctx.lineTo(X - 4, Y); ctx.moveTo(X + 4, Y); ctx.lineTo(X + 11, Y); ctx.moveTo(X, Y - 11); ctx.lineTo(X, Y - 4); ctx.moveTo(X, Y + 4); ctx.lineTo(X, Y + 11); ctx.stroke();
      tag(ctx, `${name}  |E| ${formatNumber(m, 3)} N/C · V ${formatNumber(f.V, 3)} V`, X + 14, Y + 16, cssVar('--accent'));
    };
    probe(P.probeA, 'A');
    probe(P.probeB, 'B');
    if (P.probeA && P.probeB) {
      ctx.strokeStyle = withAlpha(cssVar('--accent'), 0.5);
      ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(cam.toScreenX(P.probeA.x), cam.toScreenY(P.probeA.y)); ctx.lineTo(cam.toScreenX(P.probeB.x), cam.toScreenY(P.probeB.y)); ctx.stroke();
      ctx.setLineDash([]);
    }

    // Test charge: trail, force and velocity.
    if (P.testEnabled) {
      const xs = engine.recorder.get('x'), ys = engine.recorder.get('y');
      ctx.strokeStyle = cssVar('--trail');
      ctx.lineWidth = 1.75;
      polyline(ctx, cam, xs, ys);
      ctx.stroke();
      const prev = engine.prevState;
      let X = s.y[0]!, Y = s.y[1]!;
      if (prev && engine.phase === 'running') { X = prev.y[0]! + (s.y[0]! - prev.y[0]!) * engine.alpha; Y = prev.y[1]! + (s.y[1]! - prev.y[1]!) * engine.alpha; }
      const sx = cam.toScreenX(X), sy = cam.toScreenY(Y);
      const f = fieldAt(P.charges, s.y[0]!, s.y[1]!);
      const Fx = P.testQ * f.Ex, Fy = P.testQ * f.Ey;
      const Fm = Math.hypot(Fx, Fy);
      if (Fm > 0 && Number.isFinite(Fm)) arrow(ctx, sx, sy, sx + (Fx / Fm) * 40, sy - (Fy / Fm) * 40, cssVar('--sci-acceleration'), 2, 9);
      const v = Math.hypot(s.y[2]!, s.y[3]!);
      if (v > 1e-6) arrow(ctx, sx, sy, sx + (s.y[2]! / v) * Math.min(60, 20 + v * 8), sy - (s.y[3]! / v) * Math.min(60, 20 + v * 8), cssVar('--sci-velocity'), 2, 9);
      dot(ctx, sx, sy, 7, P.testQ >= 0 ? cssVar('--charge-pos') : cssVar('--charge-neg'), cssVar('--text-1'));
      tag(ctx, `q ${formatNumber(P.testQ, 3)} ${P.chargeUnit}`, sx + 12, sy - 14, cssVar('--text-1'));
      if (atStart()) tag(ctx, 'arrástrala para elegir su posición inicial', sx + 12, sy + 14, cssVar('--accent'));
    }

    // Source charges.
    for (const c of P.charges) {
      const X = cam.toScreenX(c.x), Y = cam.toScreenY(c.y);
      const col = c.q >= 0 ? cssVar('--charge-pos') : cssVar('--charge-neg');
      const R = 10 + Math.min(6, Math.abs(c.q));
      const g = ctx.createRadialGradient(X - R * 0.3, Y - R * 0.3, 1, X, Y, R);
      g.addColorStop(0, withAlpha(col, 1));
      g.addColorStop(1, withAlpha(col, 0.75));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(X, Y, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = c.id === selectedRef.current ? cssVar('--accent') : withAlpha('#ffffff', 0.5);
      ctx.lineWidth = c.id === selectedRef.current ? 2.5 : 1;
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(X - 5, Y); ctx.lineTo(X + 5, Y);
      if (c.q >= 0) { ctx.moveTo(X, Y - 5); ctx.lineTo(X, Y + 5); }
      ctx.stroke();
      ctx.fillStyle = cssVar('--text-1');
      ctx.font = `500 11px ${cssVar('--font-mono')}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(`${c.q > 0 ? '+' : ''}${formatNumber(c.q, 3)} ${P.chargeUnit}`, X, Y + R + 4);
    }
    drawScaleBar(ctx, cam, 'm');
  };

  const hoverField = hover ? physicalField(p, hover.x, hover.y) : null;
  const L = layers.current;

  return (
    <SceneCanvas
      engine={engine}
      draw={draw}
      fitBounds={fitBounds}
      fitKey={p.charges.length === 0 ? 'empty' : 'charges'}
      interaction={interaction}
      ariaLabel={`Campo eléctrico de ${p.charges.length} cargas. Herramienta activa: ${tool}. Usa Tab para ir a los controles; con una carga seleccionada, las flechas la mueven y Supr la elimina.`}
      onHover={(pt) => setHover(pt)}
      version={`${tool}|${selected}`}
      minScale={5}
      maxScale={5000}
      overlay={
        <>
          {hoverField && (
            <div className="scene-readout" aria-live="off">
              <div><span className="muted">x, y</span> {formatNumber(hover!.x, 3)}, {formatNumber(hover!.y, 3)} {p.lengthUnit}</div>
              {hoverField.masked ? <div className="muted">Dentro del radio de exclusión de una carga</div> : (
                <>
                  <div><span className="muted">|E|</span> {formatNumber(Math.hypot(hoverField.Ex, hoverField.Ey), 4)} N/C</div>
                  <div><span className="muted">Eₓ, E_y</span> {formatNumber(hoverField.Ex, 3)}, {formatNumber(hoverField.Ey, 3)} N/C</div>
                  <div><span className="muted">V</span> {formatNumber(hoverField.V, 4)} V</div>
                </>
              )}
            </div>
          )}
          {p.showPotential && L && L.potential && <PotentialLegend vmax={L.vmax * potentialScale(p)} v0={L.v0 * potentialScale(p)} />}
        </>
      }
    />
  );
}

function PotentialLegend({ vmax, v0 }: { vmax: number; v0: number }) {
  const denom = Math.log10(1 + vmax / v0);
  const inv = (t: number) => Math.sign(t) * v0 * (Math.pow(10, Math.abs(t) * denom) - 1);
  const ticks = [-1, -0.5, 0, 0.5, 1];
  return (
    <div className="potential-legend" aria-label="Leyenda del mapa de potencial">
      <div className="potential-legend__title">Potencial V (escala logarítmica simétrica)</div>
      <div className="potential-legend__bar" />
      <div className="potential-legend__ticks">
        {ticks.map((t) => <span key={t}>{t === 0 ? '0' : formatNumber(inv(t), 2)}</span>)}
      </div>
      <div className="potential-legend__ticks potential-legend__ticks--labels"><span>negativo</span><span>positivo · V</span></div>
    </div>
  );
}

/* ---------------------------------------------------------------- custom controls */

function Controls({ engine, ui, level }: LabViewProps<ElectricParams, ElectricState>) {
  const p = engine.params;
  const tool = useUI<Tool>(ui, 'tool', 'select');
  const selected = useUI<string | null>(ui, 'selected', null);
  const sel = p.charges.find((c) => c.id === selected) ?? null;
  const setCharges = (charges: Charge[]) => engine.setParams({ ...engine.params, charges });
  useEffect(() => {
    if (selected && !p.charges.some((c) => c.id === selected)) setUI(ui, { selected: null });
  }, [p.charges, selected, ui]);

  const add = (sign: 1 | -1) => {
    if (p.charges.length >= MAX_CHARGES) return;
    const id = newChargeId(p.charges);
    // Place new charges on a ring so they never overlap existing ones.
    const n = p.charges.length;
    const ang = n * 2.399963; // golden angle
    setCharges([...p.charges, { id, x: Number((Math.cos(ang) * 1.2).toFixed(2)), y: Number((Math.sin(ang) * 1.2).toFixed(2)), q: 2 * sign }]);
    setUI(ui, { selected: id });
  };

  return (
    <div className="ef-controls">
      <section className="ctl-group">
        <h3 className="ctl-group__title ctl-group__title--static">Herramienta</h3>
        <div className="tool-grid" role="radiogroup" aria-label="Herramienta de la escena">
          {([
            ['select', 'cursor', 'Mover'],
            ['add+', 'plus', 'Carga +'],
            ['add-', 'minus', 'Carga −'],
            ['probeA', 'probe', 'Sonda A'],
            ['probeB', 'probe', 'Sonda B'],
            ['test', 'target', 'Carga de prueba'],
          ] as [Tool, string, string][]).map(([t, icon, label]) => (
            <button key={t} type="button" role="radio" aria-checked={tool === t} className={`tool-btn ${tool === t ? 'is-active' : ''}`} onClick={() => setUI(ui, { tool: t })} title={label}>
              <Icon name={icon} size={16} />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <p className="ctl__help">{tool === 'select' ? 'Arrastra cargas, sondas o la carga de prueba. Clic en una carga para seleccionarla.' : tool === 'add+' || tool === 'add-' ? 'Haz clic en la escena para colocar la carga.' : tool === 'test' ? 'Haz clic para colocar la carga de prueba y pulsa ▶ para soltarla.' : 'Haz clic en la escena para colocar la sonda.'}</p>
      </section>

      <section className="ctl-group">
        <h3 className="ctl-group__title ctl-group__title--static">Cargas ({p.charges.length}/{MAX_CHARGES})</h3>
        <div className="btn-row">
          <button type="button" className="btn btn--sm" onClick={() => add(1)} disabled={p.charges.length >= MAX_CHARGES} aria-label="Añadir carga positiva"><span className="charge-chip charge-chip--pos">+</span>Añadir</button>
          <button type="button" className="btn btn--sm" onClick={() => add(-1)} disabled={p.charges.length >= MAX_CHARGES} aria-label="Añadir carga negativa"><span className="charge-chip charge-chip--neg">−</span>Añadir</button>
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => { setCharges([]); setUI(ui, { selected: null }); }} disabled={p.charges.length === 0}><Icon name="trash" size={15} />Vaciar</button>
        </div>
        <ul className="charge-list">
          {p.charges.map((c) => (
            <li key={c.id}>
              <button type="button" className={`charge-row ${c.id === selected ? 'is-selected' : ''}`} onClick={() => setUI(ui, { selected: c.id })} aria-pressed={c.id === selected}>
                <span className={`charge-chip ${c.q >= 0 ? 'charge-chip--pos' : 'charge-chip--neg'}`}>{c.q >= 0 ? '+' : '−'}</span>
                <span className="charge-row__q">{c.q > 0 ? '+' : ''}{formatNumber(c.q, 3)} {p.chargeUnit}</span>
                <span className="charge-row__pos">({formatNumber(c.x, 3)}, {formatNumber(c.y, 3)}) m</span>
              </button>
            </li>
          ))}
        </ul>
        {sel && (
          <div className="charge-editor">
            <NumberControl spec={{ kind: 'number', key: 'q', label: `Carga ${sel.id}`, symbol: 'q', unit: p.chargeUnit, min: -10, max: 10, limits: [-MAX_Q, MAX_Q], step: 0.1, precision: 2, group: '', level: 'explore' }}
              value={sel.q} onChange={(q) => setCharges(p.charges.map((c) => (c.id === sel.id ? { ...c, q } : c)))} />
            {level !== 'explore' && (
              <div className="charge-editor__xy">
                <NumberControl spec={{ kind: 'number', key: 'x', label: 'x', unit: p.lengthUnit, min: -20, max: 20, step: 0.05, precision: 2, group: '', level: 'learn' }} value={sel.x} onChange={(x) => setCharges(p.charges.map((c) => (c.id === sel.id ? { ...c, x } : c)))} />
                <NumberControl spec={{ kind: 'number', key: 'y', label: 'y', unit: p.lengthUnit, min: -20, max: 20, step: 0.05, precision: 2, group: '', level: 'learn' }} value={sel.y} onChange={(y) => setCharges(p.charges.map((c) => (c.id === sel.id ? { ...c, y } : c)))} />
              </div>
            )}
            <div className="btn-row">
              <button type="button" className="btn btn--sm" onClick={() => setCharges(p.charges.map((c) => (c.id === sel.id ? { ...c, q: -c.q } : c)))}><Icon name="flip" size={15} />Invertir signo</button>
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => { setCharges(p.charges.filter((c) => c.id !== sel.id)); setUI(ui, { selected: null }); }}><Icon name="trash" size={15} />Eliminar</button>
            </div>
          </div>
        )}
      </section>

      <section className="ctl-group">
        <h3 className="ctl-group__title ctl-group__title--static">Sondas de medida</h3>
        <p className="ctl__help">{p.probeA ? `A en (${formatNumber(p.probeA.x, 3)}, ${formatNumber(p.probeA.y, 3)}) ${p.lengthUnit}` : 'A sin colocar'} · {p.probeB ? `B en (${formatNumber(p.probeB.x, 3)}, ${formatNumber(p.probeB.y, 3)}) ${p.lengthUnit}` : 'B sin colocar'}</p>
        <div className="btn-row">
          <button type="button" className="btn btn--sm" onClick={() => setUI(ui, { tool: 'probeA' })}><Icon name="probe" size={15} />Colocar A</button>
          <button type="button" className="btn btn--sm" onClick={() => setUI(ui, { tool: 'probeB' })}><Icon name="probe" size={15} />Colocar B</button>
          <button type="button" className="btn btn--sm btn--ghost" onClick={() => engine.setParams({ ...engine.params, probeA: null, probeB: null })} disabled={!p.probeA && !p.probeB}><Icon name="x" size={15} />Quitar</button>
        </div>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- thumbnail */

function Thumbnail({ className }: { className?: string }) {
  return (
    <ThumbnailCanvas className={className} label="Líneas de campo calculadas de un dipolo eléctrico" draw={(ctx, w, h) => {
      const charges: Charge[] = [{ id: 'a', x: -1, y: 0, q: 2 }, { id: 'b', x: 1, y: 0, q: -2 }];
      const sc = w / 5.5;
      const X = (x: number) => w / 2 + x * sc, Y = (y: number) => h / 2 - y * sc;
      const lines = traceFieldLines(charges, { linesPerMicroC: 6, bounds: { xmin: -2.75, xmax: 2.75, ymin: -(h / sc) / 2, ymax: (h / sc) / 2 } });
      ctx.strokeStyle = withAlpha(cssVar('--text-1'), 0.5);
      ctx.lineWidth = 1;
      for (const l of lines) {
        ctx.beginPath();
        for (let i = 0; i < l.points.length; i += 2) (i ? ctx.lineTo(X(l.points[i]!), Y(l.points[i + 1]!)) : ctx.moveTo(X(l.points[i]!), Y(l.points[i + 1]!)));
        ctx.stroke();
      }
      dot(ctx, X(-1), Y(0), 9, cssVar('--charge-pos'));
      dot(ctx, X(1), Y(0), 9, cssVar('--charge-neg'));
    }} />
  );
}

export const electricLab: LabDefinition = {
  model: electricModel,
  Scene: Scene as LabDefinition['Scene'],
  Controls: Controls as LabDefinition['Controls'],
  Thumbnail,
  playbackDisabled: (p: ElectricParams) => (p.testEnabled ? null : 'Activa la carga de prueba para simular su movimiento.'),
  describeSpeed: (s) => `${formatNumber(s, 3)}× tiempo real`,
};
