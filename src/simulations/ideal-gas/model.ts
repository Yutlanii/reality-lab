import { formatNumber, texNumber } from '../../utilities/format';
/**
 * Ideal gas from molecular dynamics: N hard disks bouncing in a box.
 *
 * Nothing here uses PV = NkT. The temperature comes from the kinetic energy
 * (kT = ⟨½mv²⟩ for the two degrees of freedom of motion in a plane) and the
 * pressure from the momentum the molecules hand to the walls (2m|vₙ| per hit),
 * averaged over the run. The gas law, Maxwell's speed distribution and the
 * independence of the pressure from the mass come out of the collisions.
 *
 * Simplification (shown in the lab): the motion is two-dimensional; the box
 * has a fixed depth D so that the pressure can be expressed in pascals.
 *
 * Internal units: nm, ps, u (atomic mass units). 1 nm/ps = 1000 m/s.
 */
import type { Diagnostic, ExperimentContext, GuidedExperiment, Measurement, ParamSpec, ProfileChart, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

export const KB = 1.380649e-23; // J/K
export const U_KG = 1.66053906660e-27; // kg
/** Boltzmann constant in u·nm²/ps²/K. */
export const KB_INT = KB / (U_KG * 1e-18 / 1e-24);
/** Box height and depth (nm). */
export const BOX_H = 40;
export const BOX_D = 2;
export const NA = 6.02214076e23;
export const R_GAS = KB * NA;

export type GasKind = 'helium' | 'neon' | 'argon' | 'xenon' | 'custom';
export type KnownGas = Exclude<GasKind, 'custom'>;
export const GASES: Record<KnownGas, { label: string; mass: number; radius: number }> = {
  helium: { label: 'Helio', mass: 4.0026, radius: 0.13 },
  neon: { label: 'Neón', mass: 20.18, radius: 0.15 },
  argon: { label: 'Argón', mass: 39.95, radius: 0.19 },
  xenon: { label: 'Xenón', mass: 131.29, radius: 0.22 },
};

export interface GasParams {
  gas: GasKind;
  /** Molecular mass (u); set by the gas, free with 'custom'. */
  mass: number;
  N: number;
  T: number; // K
  W: number; // box width (nm)
  seed: number;
  tracer: boolean;
  colorBySpeed: boolean;
}

const defaults: GasParams = { gas: 'argon', mass: 39.95, N: 100, T: 300, W: 50, seed: 1, tracer: true, colorBySpeed: true };

const params: ParamSpec[] = [
  {
    kind: 'select', key: 'gas', label: 'Gas', group: 'gas', level: 'explore',
    options: [
      ...(Object.keys(GASES) as KnownGas[]).map((k) => ({ value: k, label: `${GASES[k].label} (${GASES[k].mass.toFixed(1)} u)` })),
      { value: 'custom', label: 'Otro gas (elige la masa)' },
    ],
  },
  { kind: 'number', key: 'mass', label: 'Masa de cada molécula', symbol: 'm', unit: 'u', min: 1, max: 300, limits: [1e-3, 1e9], step: 0.01, scale: 'log', precision: 2, group: 'gas', level: 'learn', description: 'En unidades de masa atómica (g/mol). Cambiarla convierte el gas en «otro gas».' },
  { kind: 'number', key: 'N', label: 'Número de moléculas', symbol: 'N', min: 10, max: 400, limits: [2, 1000], step: 1, precision: 0, group: 'gas', level: 'explore' },
  { kind: 'number', key: 'T', label: 'Temperatura', symbol: 'T', unit: 'K', min: 50, max: 1000, limits: [1e-3, 1e9], step: 1, precision: 0, group: 'state', level: 'explore' },
  { kind: 'number', key: 'W', label: 'Anchura de la caja (volumen)', symbol: 'a', unit: 'nm', min: 20, max: 100, limits: [5, 1000], step: 1, precision: 0, group: 'state', level: 'explore', description: `V = a · ${BOX_H} nm · ${BOX_D} nm de fondo.` },
  { kind: 'number', key: 'seed', label: 'Semilla aleatoria', min: 1, max: 999, step: 1, precision: 0, group: 'state', level: 'advanced', description: 'Cambia las posiciones y direcciones iniciales (el resultado es reproducible).' },
  { kind: 'boolean', key: 'tracer', label: 'Seguir una molécula', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'colorBySpeed', label: 'Color según la rapidez', group: 'display', level: 'learn', resets: false },
];

/* ------------------------------------------------------------------ physics */

export const molMass = (p: GasParams): number => (p.gas === 'custom' ? p.mass : GASES[p.gas].mass);
export const radius = (p: GasParams): number => (p.gas === 'custom' ? 0.19 : GASES[p.gas].radius);
/** Speed every molecule starts with: ½mv₀² = kT. */
export const startSpeed = (p: GasParams): number => Math.sqrt((2 * KB_INT * p.T) / molMass(p));
export const volume = (p: GasParams): number => p.W * BOX_H * BOX_D * 1e-27; // m³
/** Ideal-gas prediction P = NkT/V (Pa). */
export const idealPressure = (p: GasParams): number => (p.N * KB * p.T) / volume(p);
/** Most probable and mean speed of the 2D Maxwell distribution (m/s). */
export const mostProbableSpeed = (p: GasParams): number => Math.sqrt((KB * p.T) / (molMass(p) * U_KG));
export const meanSpeed = (p: GasParams): number => Math.sqrt((Math.PI * KB * p.T) / (2 * molMass(p) * U_KG));
/** Duration of a run: 25 crossings of the box at the initial speed (ps). */
export const runDuration = (p: GasParams): number => (25 * p.W) / startSpeed(p);
const stepSize = (p: GasParams): number => (0.4 * radius(p)) / startSpeed(p);

function mulberry32(a: number): () => number {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GasState {
  t: number;
  x: Float64Array; y: Float64Array;
  /** Velocities in units of the starting speed v₀ (so a run at another temperature is the same trajectory, faster). */
  vx: Float64Array; vy: Float64Array;
  /** Momentum given to the walls, in units of m·v₀, and number of wall hits. */
  impulse: number;
  hits: number;
  collisions: number;
  /** Momentum on the walls since the last sample (for the instantaneous pressure). */
  window: number;
  windowT: number;
  pNow: number;
  /** Trail of the tracer molecule (0). */
  trail: number[];
  done: boolean;
}

export function createState(p: GasParams): GasState {
  const N = Math.round(p.N);
  const rnd = mulberry32(p.seed * 7919 + N);
  const r = radius(p);
  const x = new Float64Array(N), y = new Float64Array(N), vx = new Float64Array(N), vy = new Float64Array(N);
  // Jittered grid: no overlaps at the start.
  const cols = Math.ceil(Math.sqrt((N * p.W) / BOX_H));
  const rows = Math.ceil(N / cols);
  const cw = (p.W - 2 * r) / cols, ch = (BOX_H - 2 * r) / rows;
  for (let i = 0; i < N; i++) {
    const c = i % cols, rr = Math.floor(i / cols);
    const jitter = Math.max(0, Math.min(cw, ch) / 2 - 1.05 * r);
    x[i] = r + (c + 0.5) * cw + (rnd() * 2 - 1) * jitter;
    y[i] = r + (rr + 0.5) * ch + (rnd() * 2 - 1) * jitter;
    const a = rnd() * 2 * Math.PI;
    vx[i] = Math.cos(a);
    vy[i] = Math.sin(a);
  }
  return { t: 0, x, y, vx, vy, impulse: 0, hits: 0, collisions: 0, window: 0, windowT: 0, pNow: 0, trail: [x[0]!, y[0]!], done: false };
}

// Cell list. Between steps every head is −1, so only the occupied cells need resetting
// (a wide, dilute box has far more cells than molecules).
let cellHead = new Int32Array(0);
let cellNext = new Int32Array(0);
let occupied = new Int32Array(0);

export function step(s: GasState, p: GasParams, dt: number): void {
  if (s.done) return;
  const N = s.x.length, r = radius(p);
  const W = p.W, H = BOX_H;
  const { x, y, vx, vy } = s;
  // Distance covered per unit of reduced velocity. The nominal step is exactly 0.4·r
  // whatever the temperature (snapped so that rounding in dt·v₀ cannot differ).
  let h = dt * startSpeed(p);
  if (Math.abs(h - 0.4 * r) < 1e-9 * r) h = 0.4 * r;
  let imp = 0;
  for (let i = 0; i < N; i++) {
    x[i] = x[i]! + vx[i]! * h;
    y[i] = y[i]! + vy[i]! * h;
    if (x[i]! < r) { x[i] = 2 * r - x[i]!; vx[i] = -vx[i]!; imp += 2 * Math.abs(vx[i]!); s.hits++; }
    else if (x[i]! > W - r) { x[i] = 2 * (W - r) - x[i]!; vx[i] = -vx[i]!; imp += 2 * Math.abs(vx[i]!); s.hits++; }
    if (y[i]! < r) { y[i] = 2 * r - y[i]!; vy[i] = -vy[i]!; imp += 2 * Math.abs(vy[i]!); s.hits++; }
    else if (y[i]! > H - r) { y[i] = 2 * (H - r) - y[i]!; vy[i] = -vy[i]!; imp += 2 * Math.abs(vy[i]!); s.hits++; }
  }
  // Elastic collisions between equal disks (cell list, cells ≥ one diameter).
  const d = 2 * r;
  const nx = Math.max(1, Math.floor(W / d)), ny = Math.max(1, Math.floor(H / d));
  const cx = W / nx, cy = H / ny;
  if (cellHead.length < nx * ny) cellHead = new Int32Array(nx * ny).fill(-1);
  if (cellNext.length < N) { cellNext = new Int32Array(N); occupied = new Int32Array(N); }
  let nOcc = 0;
  for (let i = 0; i < N; i++) {
    const c = Math.min(nx - 1, Math.max(0, Math.floor(x[i]! / cx))) + nx * Math.min(ny - 1, Math.max(0, Math.floor(y[i]! / cy)));
    if (cellHead[c] === -1) occupied[nOcc++] = c;
    cellNext[i] = cellHead[c]!;
    cellHead[c] = i;
  }
  // Visit the occupied cells row by row, as a sweep over the whole grid would.
  const occ = occupied.subarray(0, nOcc).sort();
  const d2 = d * d;
  for (let oc = 0; oc < nOcc; oc++) {
    const cell = occ[oc]!, gx = cell % nx, gy = (cell - gx) / nx;
    for (let i = cellHead[cell]!; i !== -1; i = cellNext[i]!) {
      // Same cell (j after i in the list) and four forward neighbours.
      for (let k = 0; k < 5; k++) {
        const ox = k === 0 ? 0 : k === 1 ? 1 : k === 2 ? -1 : k === 3 ? 0 : 1;
        const oy = k === 0 ? 0 : k === 1 ? 0 : 1;
        const hx = gx + ox, hy = gy + oy;
        if (hx < 0 || hx >= nx || hy >= ny) continue;
        for (let j = k === 0 ? cellNext[i]! : cellHead[hx + nx * hy]!; j !== -1; j = cellNext[j]!) {
          const dx = x[j]! - x[i]!, dy = y[j]! - y[i]!;
          const q = dx * dx + dy * dy;
          if (q >= d2 || q === 0) continue;
          const dvx = vx[j]! - vx[i]!, dvy = vy[j]! - vy[i]!;
          const dot = dvx * dx + dvy * dy;
          if (dot >= 0) continue; // already separating
          // Equal masses: exchange the velocity components along the line of centres.
          const f = dot / q;
          vx[i] = vx[i]! + f * dx; vy[i] = vy[i]! + f * dy;
          vx[j] = vx[j]! - f * dx; vy[j] = vy[j]! - f * dy;
          s.collisions++;
        }
      }
    }
  }
  for (let oc = 0; oc < nOcc; oc++) cellHead[occ[oc]!] = -1;
  s.impulse += imp;
  s.window += imp;
  s.windowT += dt;
  s.t += dt;
  // Instantaneous pressure over windows of ~1/40 of the run.
  if (s.windowT >= runDuration(p) / 40) {
    s.pNow = pressureFrom(s.window, s.windowT, p);
    s.window = 0;
    s.windowT = 0;
  }
  const tr = s.trail;
  tr.push(x[0]!, y[0]!);
  if (tr.length > 1200) tr.splice(0, tr.length - 1200);
  if (s.t >= runDuration(p) * (1 - 1e-9)) s.done = true;
}

/** Pressure (Pa) from momentum delivered to the walls (in units of m·v₀) over a time span (ps). */
export function pressureFrom(impulse: number, time: number, p: GasParams): number {
  if (time <= 0) return 0;
  const force = (impulse * molMass(p) * startSpeed(p) * U_KG * 1e3) / (time * 1e-12); // u·nm/ps → kg·m/s; per s
  const area = 2 * (p.W + BOX_H) * BOX_D * 1e-18; // walls (m²)
  return force / area;
}
export const measuredPressure = (s: GasState, p: GasParams): number | null => (s.t > 0 ? pressureFrom(s.impulse, s.t, p) : null);

/** Temperature from the kinetic energy: kT = ⟨½mv²⟩ (two degrees of freedom). */
export function measuredTemperature(s: GasState, p: GasParams): number {
  const N = s.x.length, m = molMass(p), v0 = startSpeed(p);
  let ke = 0;
  for (let i = 0; i < N; i++) ke += s.vx[i]! ** 2 + s.vy[i]! ** 2;
  return (0.5 * m * v0 * v0 * ke) / N / KB_INT;
}
/** ⟨vₓ²⟩ averaged over both components (m²/s²). */
export function meanSquareComponent(s: GasState, p: GasParams): number {
  const N = s.x.length, v0 = startSpeed(p);
  let q = 0;
  for (let i = 0; i < N; i++) q += s.vx[i]! ** 2 + s.vy[i]! ** 2;
  return (q / (2 * N)) * v0 * v0 * 1e6;
}
/** Spread of the speeds: standard deviation / mean (0 at the start; 0.52 for Maxwell in 2D). */
export function speedSpread(s: GasState): number {
  const N = s.x.length;
  let a = 0, b = 0;
  for (let i = 0; i < N; i++) { const v = Math.hypot(s.vx[i]!, s.vy[i]!); a += v; b += v * v; }
  const mean = a / N;
  return Math.sqrt(Math.max(0, b / N - mean * mean)) / mean;
}
export const MAXWELL_SPREAD_2D = Math.sqrt(4 / Math.PI - 1);

/* ------------------------------------------------------------------ experiments */

type Ctx = ExperimentContext<GasParams, GasState>;
const finished = (ctx: Ctx) => {
  const out = ctx.runs.filter((r) => r.finished).map((r) => ({ p: r.params, P: r.summary.P! }));
  if (ctx.state.done) out.push({ p: ctx.params, P: measuredPressure(ctx.state, ctx.params)! });
  return out;
};
const same = (a: GasParams, b: GasParams, keys: (keyof GasParams)[]) => keys.every((k) => a[k] === b[k]);

const experiments: GuidedExperiment<GasParams, GasState>[] = [
  {
    id: 'boyle',
    title: 'Ley de Boyle',
    objective: 'Mide la presión, reduce el volumen a la mitad (o menos) a la misma temperatura y vuelve a medir.',
    setup: { gas: 'argon', N: 100, T: 300, W: 80 },
    instructions: ['Ejecuta hasta el final: la presión media aparece en Datos.', 'Reduce la anchura de la caja a 40 nm o menos y repite.'],
    hints: ['Con menos espacio, cada molécula choca más a menudo con las paredes.'],
    explanation: 'A temperatura constante, P·V se mantiene: con la mitad de volumen las moléculas golpean las paredes el doble de veces y la presión se duplica. Lo has medido contando choques, sin usar ninguna fórmula.',
    scoreLabel: 'P·V final / P·V inicial',
    check: (ctx) => {
      const r = finished(ctx);
      for (const a of r) for (const b of r) if (same(a.p, b.p, ['gas', 'N', 'T']) && b.p.W <= a.p.W / 2) {
        const ratio = (b.P * b.p.W) / (a.P * a.p.W);
        if (Math.abs(ratio - 1) < 0.12) return { done: true, score: ratio };
      }
      return { done: false, progress: r.length ? 'Ahora con la mitad de anchura (o menos).' : 'Deja que termine la primera medida.' };
    },
  },
  {
    id: 'gay-lussac',
    title: 'Calienta el gas',
    objective: 'Mide la presión a una temperatura y luego al doble (o más) de temperatura, con el mismo volumen.',
    setup: { gas: 'argon', N: 100, T: 200, W: 50 },
    instructions: ['Completa una medida.', 'Sube la temperatura a 400 K o más y mide otra vez.'],
    hints: ['A más temperatura, las moléculas van más rápido: golpean más fuerte y más a menudo.'],
    explanation: 'A volumen constante, la presión es proporcional a la temperatura absoluta (en kelvin). Doble temperatura significa doble energía cinética media, y las paredes reciben el doble de impulso por segundo.',
    scoreLabel: '(P₂/P₁) / (T₂/T₁)',
    check: (ctx) => {
      const r = finished(ctx);
      for (const a of r) for (const b of r) if (same(a.p, b.p, ['gas', 'N', 'W']) && b.p.T >= 2 * a.p.T) {
        const ratio = (b.P / a.P) / (b.p.T / a.p.T);
        if (Math.abs(ratio - 1) < 0.12) return { done: true, score: ratio };
      }
      return { done: false, progress: r.length ? 'Ahora al doble de temperatura.' : 'Deja que termine la primera medida.' };
    },
  },
  {
    id: 'mass',
    title: '¿Importa la masa?',
    objective: 'Mide la presión del helio y la del xenón con el mismo número de moléculas, temperatura y volumen.',
    setup: { gas: 'helium', N: 100, T: 300, W: 50 },
    instructions: ['Mide con helio.', 'Cambia a xenón (33 veces más pesado) y mide.'],
    hints: ['Las moléculas de xenón van mucho más despacio… pero pesan más.'],
    explanation: 'La presión sale igual. A la misma temperatura todas las moléculas tienen la misma energía cinética media: las pesadas van más despacio pero golpean con más fuerza, y los dos efectos se compensan. Por eso PV = NkT no depende del gas (ley de Avogadro).',
    scoreLabel: 'P(xenón) / P(helio)',
    check: (ctx) => {
      const r = finished(ctx);
      const he = r.find((x) => x.p.gas === 'helium');
      const xe = r.find((x) => x.p.gas === 'xenon' && he && same(x.p, he.p, ['N', 'T', 'W']));
      if (he && xe && Math.abs(xe.P / he.P - 1) < 0.12) return { done: true, score: xe.P / he.P };
      return { done: false, progress: he ? 'Ahora con xenón (mismos N, T y volumen).' : 'Mide primero con helio.' };
    },
  },
  {
    id: 'maxwell',
    title: 'Del orden al azar',
    objective: 'Todas las moléculas empiezan con la misma rapidez. Deja que choquen hasta que sus rapideces se repartan como predijo Maxwell.',
    setup: { gas: 'argon', N: 200, T: 300, W: 50 },
    instructions: ['Abre Datos → «Distribución de rapideces».', 'Ejecuta y observa cómo el histograma se ensancha hasta ajustarse a la curva.'],
    hints: ['Los choques reparten la energía: unas moléculas ganan y otras pierden.'],
    explanation: 'Cada choque intercambia energía al azar. Tras muchos choques las rapideces siguen la distribución de Maxwell-Boltzmann: muchas moléculas cerca de la rapidez más probable y unas pocas muy rápidas. La energía total no ha cambiado: la temperatura es la misma.',
    scoreLabel: 'Dispersión de rapideces',
    check: (ctx) => {
      const sp = speedSpread(ctx.state);
      if (sp >= 0.9 * MAXWELL_SPREAD_2D) return { done: true, score: sp };
      return { done: false, progress: ctx.state.t > 0 ? `Dispersión ${sp.toFixed(2)} (Maxwell: ${MAXWELL_SPREAD_2D.toFixed(2)}).` : 'Ejecuta la simulación.' };
    },
  },
];

/* ------------------------------------------------------------------ model */

const kPa = (v: number) => v / 1000;

export const gasModel: SimulationModel<GasParams, GasState> = {
  id: 'ideal-gas',
  version: 1,
  meta: {
    title: 'Gas ideal',
    shortTitle: 'Gas ideal',
    area: 'Termodinámica',
    summary: 'Cientos de moléculas chocando: la presión y la temperatura salen de su movimiento. Comprueba PV = NkT y la distribución de Maxwell.',
    difficulty: 'Intermedio',
    durationMin: 12,
    objectives: ['Relacionar la presión con los choques contra las paredes.', 'Relacionar la temperatura con la energía cinética.', 'Comprobar las leyes de los gases.'],
    accent: '--lab-gas',
  },
  groups: [{ id: 'gas', label: 'Gas' }, { id: 'state', label: 'Estado' }, { id: 'display', label: 'Visualización' }],
  params,
  defaults,
  presets: [
    { id: 'room', label: 'Argón a 300 K', params: { gas: 'argon', N: 100, T: 300, W: 50 } },
    { id: 'hot', label: 'Caliente', params: { T: 900 } },
    { id: 'small', label: 'Comprimido', params: { W: 25 } },
    { id: 'helium', label: 'Helio', params: { gas: 'helium' } },
    { id: 'crowd', label: '400 moléculas', params: { N: 400 } },
  ],
  validate(raw) {
    const r = validateScalars<GasParams>(raw, params, defaults);
    r.params.N = Math.round(r.params.N);
    r.params.seed = Math.round(r.params.seed);
    if (r.params.gas !== 'custom') r.params.mass = GASES[r.params.gas].mass;
    return r;
  },
  applyChange(p, key, value) {
    const next = { ...p, [key]: value } as GasParams;
    if (key === 'gas' && value !== 'custom') next.mass = GASES[value as KnownGas].mass;
    if (key === 'mass') next.gas = (Object.keys(GASES) as KnownGas[]).find((k) => Math.abs(GASES[k].mass - Number(value)) < 0.005) ?? 'custom';
    return next;
  },
  createState,
  cloneState: (s) => ({ ...s, x: s.x.slice(), y: s.y.slice(), vx: s.vx.slice(), vy: s.vy.slice(), trail: s.trail.slice() }),
  step,
  dt: stepSize,
  stepQuantum: (p) => stepSize(p) * 20,
  defaultSpeed: (p) => runDuration(p) / 15,
  time: (s) => s.t,
  status: (s, p) => (s.done ? { finished: true, outcome: `Presión media ${formatNumber(kPa(measuredPressure(s, p)!))} kPa (ideal ${formatNumber(kPa(idealPressure(p)))} kPa)` } : { finished: false }),
  measurements(s, p) {
    const P = measuredPressure(s, p);
    const m: Measurement[] = [
      { id: 't', label: 'Tiempo', symbol: 't', value: s.t, unit: 'ps', precision: 0, level: 'explore', kind: 'live' },
      { id: 'T', label: 'Temperatura (energía cinética)', symbol: 'T', value: measuredTemperature(s, p), unit: 'K', precision: 1, level: 'explore', kind: 'live' },
      { id: 'Pnow', label: 'Presión instantánea', symbol: 'P', value: s.pNow ? kPa(s.pNow) : null, unit: 'kPa', precision: 1, level: 'explore', kind: 'live' },
      { id: 'P', label: 'Presión media (choques con las paredes)', symbol: 'P̄', value: P === null ? null : kPa(P), unit: 'kPa', precision: 2, level: 'explore', kind: 'result', note: s.done ? undefined : 'Se afina con el tiempo' },
      { id: 'Pid', label: 'Gas ideal P = NkT/V', symbol: 'NkT/V', value: kPa(idealPressure(p)), unit: 'kPa', precision: 2, level: 'explore', kind: 'predicted' },
      { id: 'Z', label: 'PV/(NkT)', symbol: 'Z', value: P === null ? null : (P * volume(p)) / (p.N * KB * p.T), precision: 3, level: 'learn', kind: 'result', note: 'Vale 1 en un gas ideal' },
      { id: 'vmean', label: 'Rapidez media', symbol: 'v̄', value: (() => { let a = 0; for (let i = 0; i < s.x.length; i++) a += Math.hypot(s.vx[i]!, s.vy[i]!); return (a / s.x.length) * startSpeed(p) * 1000; })(), unit: 'm/s', precision: 0, level: 'explore', kind: 'live' },
      { id: 'vp', label: 'Rapidez más probable (Maxwell)', symbol: 'v_p', value: mostProbableSpeed(p), unit: 'm/s', precision: 0, level: 'learn', kind: 'predicted' },
      { id: 'spread', label: 'Dispersión de rapideces', symbol: 'σ/v̄', value: speedSpread(s), precision: 3, level: 'learn', kind: 'live', note: `Maxwell: ${MAXWELL_SPREAD_2D.toFixed(3)}` },
      { id: 'hits', label: 'Choques con las paredes', symbol: 'n', value: s.hits, precision: 0, level: 'learn', kind: 'live' },
      { id: 'coll', label: 'Choques entre moléculas', symbol: 'n', value: s.collisions, precision: 0, level: 'advanced', kind: 'live' },
      { id: 'V', label: 'Volumen', symbol: 'V', value: volume(p) * 1e27, unit: 'nm³', precision: 0, level: 'advanced', kind: 'predicted' },
    ];
    return m;
  },
  series: [
    { id: 'Pnow', label: 'Presión instantánea', unit: 'kPa', color: '--sci-position', sample: (s) => (s.pNow ? kPa(s.pNow) : NaN) },
    { id: 'Pmean', label: 'Presión media', unit: 'kPa', color: '--sci-acceleration', sample: (s, p) => (s.t > 0 ? kPa(pressureFrom(s.impulse, s.t, p)) : NaN) },
    { id: 'Pid', label: 'NkT/V', unit: 'kPa', color: '--sci-reference', sample: (_s, p) => kPa(idealPressure(p)) },
    { id: 'T', label: 'Temperatura', unit: 'K', color: '--sci-energy', sample: (s, p) => measuredTemperature(s, p) },
    { id: 'spread', label: 'Dispersión', unit: '', color: '--sci-velocity', sample: (s) => speedSpread(s) },
  ],
  charts: [
    { id: 'P', title: 'Presión', x: 't', y: ['Pnow', 'Pmean', 'Pid'], level: 'explore' },
    { id: 'spread', title: 'Dispersión de rapideces (σ/v̄)', x: 't', y: ['spread'], level: 'learn' },
    { id: 'T', title: 'Temperatura (constante: los choques conservan la energía)', x: 't', y: ['T'], level: 'advanced' },
  ],
  defaultCharts: ['P', 'speeds'],
  liveProfiles: true,
  timeUnit: 'ps',
  profiles(p, s) {
    const N = s.x.length;
    const vp = mostProbableSpeed(p);
    const vmax = 3.2 * vp;
    const bins = 16;
    const w = vmax / bins;
    const counts = new Float64Array(bins);
    for (let i = 0; i < N; i++) {
      const v = Math.hypot(s.vx[i]!, s.vy[i]!) * startSpeed(p) * 1000;
      const b = Math.min(bins - 1, Math.floor(v / w));
      counts[b] = counts[b]! + 1;
    }
    const hx: number[] = [], hy: number[] = [];
    for (let b = 0; b < bins; b++) { hx.push((b + 0.5) * w); hy.push((counts[b]! / N / w) * 1000); }
    const mx: number[] = [], my: number[] = [];
    const a = (molMass(p) * U_KG) / (KB * p.T);
    for (let k = 0; k <= 80; k++) { const v = (k / 80) * vmax; mx.push(v); my.push(a * v * Math.exp(-0.5 * a * v * v) * 1000); }
    const chart: ProfileChart = {
      id: 'speeds',
      title: 'Distribución de rapideces',
      level: 'explore',
      xLabel: 'rapidez',
      xUnit: 'm/s',
      yUnit: 'fracción por km/s',
      series: [
        { id: 'hist', label: 'Moléculas', color: '--lab-gas', x: hx, y: hy, markers: true },
        { id: 'mb', label: 'Maxwell-Boltzmann', color: '--sci-reference', x: mx, y: my, dashed: true },
      ],
      markerX: startSpeed(p) * 1000,
      note: 'La línea vertical marca la rapidez con la que empezaron todas.',
    };
    return [chart];
  },
  diagnostics(s, p) {
    const out: Diagnostic[] = [
      { id: 'md', level: 'info', message: 'Dinámica molecular de discos duros: la presión y la temperatura se miden, no se calculan con PV = NkT.' },
      { id: '2d', level: 'info', message: `Simplificación: movimiento en 2D; la caja tiene ${BOX_D} nm de fondo para dar la presión en pascales.` },
    ];
    const T = measuredTemperature(s, p);
    out.push({ id: 'energy', level: Math.abs(T - p.T) / p.T > 1e-9 ? 'warning' : 'info', message: `Energía conservada en los choques: |ΔT/T| = ${(Math.abs(T - p.T) / p.T).toExponential(1)}.` });
    const packing = (p.N * Math.PI * radius(p) ** 2) / (p.W * BOX_H);
    if (packing > 0.02) out.push({ id: 'dense', level: 'warning', message: `Las moléculas ocupan el ${(packing * 100).toFixed(1)} % del área: el gas empieza a separarse del ideal (presión algo mayor).` });
    return out;
  },
  summarize: (s, p) => ({ P: measuredPressure(s, p) ?? NaN, Pk: kPa(measuredPressure(s, p) ?? NaN), Z: ((measuredPressure(s, p) ?? NaN) * volume(p)) / (p.N * KB * p.T) }),
  summaryLabels: { Pk: { label: 'Presión', unit: 'kPa' }, Z: { label: 'PV/NkT' } },
  experiments,
  learning: {
    intro: 'Un gas son muchísimas moléculas moviéndose al azar y chocando. Lo que llamamos presión es el efecto de sus golpes contra las paredes, y lo que llamamos temperatura es su energía de movimiento. Aquí puedes ver ambos nacer de los choques.',
    concepts: [
      { title: 'Temperatura', body: 'Es una medida de la energía cinética media de las moléculas: ⟨½mv²⟩ = kT en un plano (3/2 kT en el espacio).' },
      { title: 'Presión', body: 'Cada choque con una pared le transmite un impulso 2mv. Muchos choques por segundo producen una fuerza constante: la presión es esa fuerza por unidad de superficie.' },
      { title: 'Ecuación de estado', body: 'Para un gas diluido, PV = NkT = nRT: no importa de qué gas se trate.' },
      { title: 'Distribución de Maxwell', body: 'Las moléculas no van todas igual de rápido: los choques reparten la energía y las rapideces siguen una curva característica.' },
    ],
    equations: [
      { id: 'pv', title: 'Gas ideal', tex: 'PV = NkT = nRT', level: 'explore', live: (p) => `P = \\frac{${p.N}\\cdot 1.381\\times10^{-23}\\cdot ${p.T}}{${texNumber(volume(p), 0)}} = ${texNumber(kPa(idealPressure(p)), 1)}\\,\\mathrm{kPa}` },
      { id: 'ke', title: 'Temperatura y energía cinética', tex: '\\langle \\tfrac12 m v^2 \\rangle = \\tfrac{f}{2} kT \\quad (f = 2 \\text{ en un plano}, 3 \\text{ en el espacio})', level: 'explore' },
      { id: 'boyle', title: 'Leyes de los gases', tex: '\\frac{P_1 V_1}{T_1} = \\frac{P_2 V_2}{T_2}', level: 'explore' },
      { id: 'vrms', title: 'Rapidez cuadrática media (3D)', tex: 'v_{rms} = \\sqrt{\\frac{3kT}{m}} = \\sqrt{\\frac{3RT}{M}}', level: 'learn' },
      { id: 'mb', title: 'Distribución de Maxwell (2D)', tex: 'f(v) = \\frac{mv}{kT}\\,e^{-mv^2/2kT}', level: 'advanced' },
    ],
    variables: [
      { symbol: 'P', meaning: 'Presión', unit: 'Pa' },
      { symbol: 'V', meaning: 'Volumen', unit: 'm³' },
      { symbol: 'N', meaning: 'Número de moléculas (n = N/N_A moles)', unit: '' },
      { symbol: 'T', meaning: 'Temperatura absoluta', unit: 'K' },
      { symbol: 'k', meaning: 'Constante de Boltzmann, 1.381·10⁻²³ J/K (R = kN_A = 8.314 J/(mol·K))', unit: 'J/K' },
    ],
    questions: [
      { id: 'q1', prompt: 'Si duplicas la temperatura (en K) sin cambiar el volumen, la presión…', options: ['Se duplica', 'Se reduce a la mitad', 'No cambia'], correct: 0, feedback: 'P = NkT/V.' },
      { id: 'q2', prompt: 'A la misma temperatura, las moléculas de helio respecto a las de xenón van…', options: ['Más rápido', 'Más despacio', 'Igual'], correct: 0, feedback: 'Misma energía cinética media con mucha menos masa → más rapidez.' },
      { id: 'q3', prompt: 'La temperatura del gas está relacionada con…', options: ['La energía cinética media de las moléculas', 'El tamaño de las moléculas', 'El número de moléculas'], correct: 0, feedback: 'kT es proporcional a la energía cinética media.' },
    ],
    assumptions: ['Moléculas esféricas y duras (discos en el plano); choques perfectamente elásticos.', 'Sin fuerzas entre moléculas salvo al chocar.', 'Movimiento en 2D; la caja tiene 2 nm de fondo para expresar la presión en pascales.'],
    limitations: ['Un gas real tiene atracciones entre moléculas (ecuación de Van der Waals).', 'A densidades altas el volumen propio de las moléculas aumenta la presión.'],
    numerics: [{ title: 'Dinámica molecular', body: 'Paso temporal fijo; los choques entre moléculas se detectan con una rejilla de celdas y se resuelven intercambiando las componentes de la velocidad a lo largo de la línea de centros (masas iguales: conserva exactamente la energía y el momento).' }],
  },
};
