/**
 * Transverse waves on a stretched string:  ∂²y/∂t² + γ ∂y/∂t = v² ∂²y/∂x²,  v = √(T/μ).
 *
 * Integrated with the leapfrog scheme at Courant number 1 (Δx = vΔt). Without
 * damping that scheme is EXACT at the grid points: shapes travel one cell per
 * step without numerical dispersion, so measured speeds, reflections and the
 * frequencies of the standing waves match d'Alembert's solution to round-off.
 */
import type { Diagnostic, ExperimentContext, GuidedExperiment, Measurement, ParamSpec, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

/** Number of cells along the string. */
export const CELLS = 240;
/** Probes used for the measurements (cell indices). */
export const PROBE_1 = CELLS / 4;
export const PROBE_2 = (3 * CELLS) / 4;

export type WaveSource = 'driver' | 'pulse' | 'two-pulses' | 'mode';
export type WaveEnd = 'fixed' | 'free' | 'open';

export interface WaveParams {
  source: WaveSource;
  T: number; // tension (N)
  mu: number; // linear density (g/m)
  L: number; // length (m)
  f: number; // driving frequency (Hz)
  A: number; // amplitude (cm)
  n: number; // harmonic for the initial mode
  end: WaveEnd;
  inverted: boolean; // second pulse upside down
  gamma: number; // damping (1/s)
  showEnvelope: boolean;
}

const defaults: WaveParams = { source: 'driver', T: 16, mu: 10, L: 2, f: 10, A: 1, n: 2, end: 'fixed', inverted: false, gamma: 0.5, showEnvelope: true };

const params: ParamSpec[] = [
  {
    kind: 'select', key: 'source', label: 'Qué genera la onda', group: 'source', level: 'explore',
    options: [
      { value: 'driver', label: 'Vibrador (onda continua)' },
      { value: 'pulse', label: 'Un pulso' },
      { value: 'two-pulses', label: 'Dos pulsos que se cruzan' },
      { value: 'mode', label: 'Cuerda pulsada en un armónico' },
    ],
  },
  { kind: 'number', key: 'f', label: 'Frecuencia del vibrador', symbol: 'f', unit: 'Hz', min: 0.5, max: 100, limits: [1e-3, 1e9], step: 0.1, precision: 1, group: 'source', level: 'explore' },
  { kind: 'number', key: 'n', label: 'Armónico', symbol: 'n', min: 1, max: 10, limits: [1, 40], step: 1, precision: 0, group: 'source', level: 'explore', description: 'Forma inicial: n medias ondas entre los extremos.' },
  { kind: 'boolean', key: 'inverted', label: 'Segundo pulso invertido', group: 'source', level: 'explore' },
  { kind: 'number', key: 'A', label: 'Amplitud', symbol: 'A', unit: 'cm', min: 0.1, max: 10, limits: [1e-6, 1e4], step: 0.1, precision: 1, group: 'source', level: 'learn' },
  { kind: 'number', key: 'T', label: 'Tensión de la cuerda', symbol: 'T', unit: 'N', min: 1, max: 500, limits: [1e-9, 1e15], step: 1, scale: 'log', precision: 0, group: 'string', level: 'explore' },
  { kind: 'number', key: 'mu', label: 'Densidad lineal', symbol: 'μ', unit: 'g/m', min: 1, max: 100, limits: [1e-6, 1e6], step: 0.5, scale: 'log', precision: 1, group: 'string', level: 'learn', description: 'Masa por metro de cuerda: una cuerda más gruesa es más lenta.' },
  { kind: 'number', key: 'L', label: 'Longitud', symbol: 'L', unit: 'm', min: 0.5, max: 10, limits: [1e-3, 1e5], step: 0.1, precision: 1, group: 'string', level: 'learn' },
  {
    kind: 'select', key: 'end', label: 'Extremo derecho', group: 'string', level: 'explore',
    options: [
      { value: 'fixed', label: 'Fijo (atado a la pared)' },
      { value: 'free', label: 'Libre (anilla en una varilla)' },
      { value: 'open', label: 'Sin reflexión (cuerda muy larga)' },
    ],
  },
  { kind: 'number', key: 'gamma', label: 'Amortiguamiento', symbol: 'γ', unit: '1/s', min: 0, max: 5, limits: [0, 1e6], step: 0.05, precision: 2, group: 'string', level: 'advanced', description: 'Pérdidas de energía (aire, rozamiento interno).' },
  { kind: 'boolean', key: 'showEnvelope', label: 'Envolvente (máximo reciente)', group: 'display', level: 'learn', resets: false },
];

/* ------------------------------------------------------------------ physics */

export const waveSpeed = (p: WaveParams): number => Math.sqrt(p.T / (p.mu / 1000));
export const wavelength = (p: WaveParams): number => waveSpeed(p) / p.f;
/** Resonant frequency of harmonic n (fixed–fixed: n v/2L; fixed–free: (2n−1) v/4L). */
export function harmonic(p: WaveParams, n: number, end: WaveEnd = p.end): number | null {
  const v = waveSpeed(p);
  if (end === 'fixed') return (n * v) / (2 * p.L);
  if (end === 'free') return ((2 * n - 1) * v) / (4 * p.L);
  return null;
}
/** Effective right-end condition: an initial standing mode always uses a fixed end. */
export const effectiveEnd = (p: WaveParams): WaveEnd => (p.source === 'mode' ? 'fixed' : p.end);
/** Pulse width (standard deviation, m). */
const pulseSigma = (p: WaveParams) => p.L / (p.source === 'two-pulses' ? 28 : 22);
const gauss = (x: number, s: number) => Math.exp(-0.5 * (x / s) * (x / s));

export interface WaveState {
  t: number;
  steps: number;
  y: Float64Array; // current displacement (m)
  yPrev: Float64Array; // displacement one step earlier
  env: Float64Array; // decaying envelope of |y|
  /** Rising crossings of A/2 at probes 1 and 2 (pulse source). */
  cross1: number | null;
  cross2: number | null;
  /** Largest + and − displacement at probe 2 once the incident pulse has passed. */
  backMax: number;
  backMin: number;
  /** Largest |y| on the whole string, and its smallest value while two pulses overlap. */
  peak: number;
  minPeak: number;
  /** Upward zero crossings at the antinode (mode source). */
  zeroUps: number[];
  done: boolean;
}

export function createState(p: WaveParams): WaveState {
  const N = CELLS;
  const dx = p.L / N;
  const A = p.A / 100;
  const y = new Float64Array(N + 1), yPrev = new Float64Array(N + 1);
  if (p.source === 'two-pulses') {
    const s = pulseSigma(p), sgn = p.inverted ? -1 : 1;
    // Right-moving f(x − vt) centred at L/4 and left-moving g(x + vt) centred at 3L/4.
    // One step back in time each shape sits one cell behind (Courant number 1).
    const f = (x: number) => A * gauss(x - p.L / 4, s);
    const g = (x: number) => sgn * A * gauss(x - (3 * p.L) / 4, s);
    for (let i = 1; i < N; i++) {
      y[i] = f(i * dx) + g(i * dx);
      yPrev[i] = f((i + 1) * dx) + g((i - 1) * dx);
    }
  } else if (p.source === 'mode') {
    const k = (p.n * Math.PI) / p.L;
    for (let i = 1; i < N; i++) y[i] = A * Math.sin(k * i * dx);
    // Released from rest: y(−Δt) = y(+Δt) = [y(x−Δx) + y(x+Δx)]/2 (exact d'Alembert).
    for (let i = 1; i < N; i++) yPrev[i] = 0.5 * (y[i - 1]! + y[i + 1]!);
  }
  return { t: 0, steps: 0, y, yPrev, env: new Float64Array(N + 1), cross1: null, cross2: null, backMax: 0, backMin: 0, peak: 0, minPeak: Infinity, zeroUps: [], done: false };
}

/** Displacement imposed at the left end at time t. */
export function leftEnd(p: WaveParams, t: number): number {
  const A = p.A / 100;
  if (p.source === 'driver') return A * Math.sin(2 * Math.PI * p.f * t);
  if (p.source === 'pulse') {
    const tau = pulseSigma(p) / waveSpeed(p);
    return A * gauss(t - 4 * tau, tau);
  }
  return 0;
}

/** Simulated duration of one run. */
export function runDuration(p: WaveParams): number {
  const cross = p.L / waveSpeed(p);
  switch (p.source) {
    case 'pulse': return 2 * cross + (8 * pulseSigma(p)) / waveSpeed(p) + 0.05 * cross;
    case 'two-pulses': return 0.75 * cross;
    case 'mode': return (6 * p.L) / waveSpeed(p); // three fundamental periods
    default: return 40 * cross;
  }
}

let ynext = new Float64Array(CELLS + 1);

export function step(s: WaveState, p: WaveParams, dt: number): void {
  if (s.done) return;
  const N = CELLS;
  const c = 0.5 * p.gamma * dt;
  const a = 1 / (1 + c), b = 1 - c;
  if (ynext.length !== N + 1) ynext = new Float64Array(N + 1);
  const y = s.y, yp = s.yPrev;
  for (let i = 1; i < N; i++) ynext[i] = (y[i + 1]! + y[i - 1]! - b * yp[i]!) * a;
  const t1 = s.t + dt;
  ynext[0] = leftEnd(p, t1);
  const end = effectiveEnd(p);
  if (end === 'fixed') ynext[N] = 0;
  else if (end === 'free') ynext[N] = (2 * y[N - 1]! - b * yp[N]!) * a; // mirror ghost cell: y[N+1] = y[N−1]
  else ynext[N] = y[N - 1]!; // exact one-way (absorbing) condition at Courant number 1
  yp.set(y);
  y.set(ynext);
  s.t = t1;
  s.steps++;

  // Envelope decays over ~3 driver periods (or one crossing time without a driver).
  const memory = p.source === 'driver' ? 3 / p.f : p.L / waveSpeed(p);
  const decay = Math.exp(-dt / memory);
  let peak = 0;
  for (let i = 0; i <= N; i++) {
    const v = Math.abs(y[i]!);
    s.env[i] = Math.max(v, s.env[i]! * decay);
    if (v > peak) peak = v;
  }
  s.peak = Math.max(s.peak, peak);
  const A = p.A / 100;

  if (p.source === 'pulse') {
    const half = A / 2;
    if (s.cross1 === null && y[PROBE_1]! >= half) s.cross1 = s.t - dt * frac(yp[PROBE_1]!, y[PROBE_1]!, half);
    if (s.cross2 === null && y[PROBE_2]! >= half) s.cross2 = s.t - dt * frac(yp[PROBE_2]!, y[PROBE_2]!, half);
    // Once the incident pulse is past probe 2 (6σ later), watch for the reflection.
    if (s.cross2 !== null && s.t > s.cross2 + (6 * pulseSigma(p)) / waveSpeed(p)) {
      s.backMax = Math.max(s.backMax, y[PROBE_2]!);
      s.backMin = Math.min(s.backMin, y[PROBE_2]!);
    }
  } else if (p.source === 'two-pulses') {
    // Track the flattest moment while the pulses overlap (around t = L/4v).
    const meet = p.L / (4 * waveSpeed(p));
    if (Math.abs(s.t - meet) <= (2 * pulseSigma(p)) / waveSpeed(p)) s.minPeak = Math.min(s.minPeak, peak);
  } else if (p.source === 'mode') {
    const i = Math.round(CELLS / (2 * p.n));
    if (yp[i]! < 0 && y[i]! >= 0) s.zeroUps.push(s.t - dt * frac(yp[i]!, y[i]!, 0));
  }
  if (s.t >= runDuration(p) - 1e-9 * runDuration(p)) s.done = true;
}

/** Fraction of the last step between the threshold crossing and the current time. */
function frac(before: number, after: number, level: number): number {
  return after === before ? 0 : (after - level) / (after - before);
}

/** Measured pulse speed between the two probes (pulse source). */
export function measuredSpeed(s: WaveState, p: WaveParams): number | null {
  if (s.cross1 === null || s.cross2 === null) return null;
  return ((PROBE_2 - PROBE_1) * (p.L / CELLS)) / (s.cross2 - s.cross1);
}
/** Sign of the reflected pulse: +1 upright, −1 inverted, 0 none (pulse source, finished run). */
export function reflectedSign(s: WaveState, p: WaveParams): number | null {
  if (p.source !== 'pulse' || !s.done) return null;
  const A = p.A / 100;
  if (Math.max(s.backMax, -s.backMin) < 0.2 * A) return 0;
  return s.backMax >= -s.backMin ? 1 : -1;
}
/** Measured period of the standing wave (mode source). */
export function measuredPeriod(s: WaveState): number | null {
  const z = s.zeroUps;
  return z.length >= 2 ? (z[z.length - 1]! - z[0]!) / (z.length - 1) : null;
}
/** Interior nodes of the envelope (local minima well below its maximum). */
export function envelopeNodes(s: WaveState): number {
  let max = 0;
  for (let i = 0; i <= CELLS; i++) max = Math.max(max, s.env[i]!);
  if (max === 0) return 0;
  // Count low stretches that have a loop (high stretch) on both sides; the
  // quiet zones at the ends of the string are not interior nodes.
  const lim = 0.25 * max;
  let nodes = 0, seenHigh = false, pendingLow = false;
  for (let i = 0; i <= CELLS; i++) {
    const low = s.env[i]! < lim;
    if (low) { if (seenHigh) pendingLow = true; }
    else { if (pendingLow) nodes++; pendingLow = false; seenHigh = true; }
  }
  return nodes;
}
export function envelopeMax(s: WaveState): number {
  let max = 0;
  for (let i = 0; i <= CELLS; i++) max = Math.max(max, s.env[i]!);
  return max;
}
/** Mechanical energy of the string (J). */
export function energy(s: WaveState, p: WaveParams, dt: number): number {
  const dx = p.L / CELLS, mu = p.mu / 1000;
  let E = 0;
  for (let i = 0; i < CELLS; i++) {
    const vy = (s.y[i]! - s.yPrev[i]!) / dt;
    const slope = (s.y[i + 1]! - s.y[i]!) / dx;
    E += 0.5 * mu * vy * vy * dx + 0.5 * p.T * slope * slope * dx;
  }
  return E;
}

/* ------------------------------------------------------------------ experiments */

type Ctx = ExperimentContext<WaveParams, WaveState>;
const allRuns = (ctx: Ctx) => {
  const out: { p: WaveParams; sum: Record<string, number> }[] = ctx.runs.map((r) => ({ p: r.params, sum: r.summary }));
  if (ctx.state.done) out.push({ p: ctx.params, sum: summarize(ctx.state, ctx.params) });
  return out;
};

const experiments: GuidedExperiment<WaveParams, WaveState>[] = [
  {
    id: 'tension',
    title: 'Tensa la cuerda',
    objective: 'Mide la velocidad de un pulso y repite con al menos el cuádruple de tensión. ¿Cuánto más rápido va?',
    setup: { source: 'pulse', T: 16, mu: 10, L: 2, A: 2, end: 'fixed', gamma: 0 },
    instructions: ['Lanza el pulso: la velocidad medida entre las dos marcas aparece en Datos.', 'Sube la tensión a 64 N o más y lanza otro.'],
    hints: ['v = √(T/μ): con 4 veces más tensión…'],
    explanation: 'La velocidad de una onda en una cuerda depende solo de la cuerda: v = √(T/μ). Con 4 veces más tensión va el doble de rápido. Por eso al tensar una cuerda de guitarra suena más aguda: la onda va más rápido y la frecuencia sube.',
    scoreLabel: 'Cociente de velocidades',
    scoreBetter: 'max',
    check: (ctx) => {
      const r = allRuns(ctx).filter((x) => x.p.source === 'pulse' && Number.isFinite(x.sum.speed));
      for (const a of r) for (const b of r) if (b.p.T >= 4 * a.p.T && a.p.mu === b.p.mu) return { done: true, score: b.sum.speed! / a.sum.speed! };
      return { done: false, progress: r.length ? 'Ahora con al menos 4 veces la tensión.' : 'Lanza el primer pulso hasta el final.' };
    },
  },
  {
    id: 'reflection',
    title: 'Rebote en el extremo',
    objective: 'Observa cómo vuelve el pulso con el extremo fijo y con el extremo libre.',
    setup: { source: 'pulse', T: 16, mu: 10, L: 2, A: 2, end: 'fixed', gamma: 0 },
    instructions: ['Lanza el pulso con el extremo fijo y deja que vuelva.', 'Cambia a extremo libre y repite.'],
    hints: ['Fíjate si el pulso reflejado vuelve hacia arriba o hacia abajo.'],
    explanation: 'En un extremo fijo la cuerda no puede moverse: para cumplirlo, la onda reflejada vuelve invertida. En un extremo libre la cuerda sube más de lo normal y el pulso vuelve derecho. Es la misma física que el eco o la luz reflejada en un espejo.',
    check: (ctx) => {
      const r = allRuns(ctx).filter((x) => x.p.source === 'pulse');
      const fixed = r.some((x) => x.p.end === 'fixed' && x.sum.reflected === -1);
      const free = r.some((x) => x.p.end === 'free' && x.sum.reflected === 1);
      if (fixed && free) return { done: true };
      return { done: false, progress: fixed ? 'Ahora con el extremo libre.' : free ? 'Ahora con el extremo fijo.' : 'Deja que el pulso vuelva al principio.' };
    },
  },
  {
    id: 'cancel',
    title: 'Dos pulsos que se anulan',
    objective: 'Haz que dos pulsos se crucen y que, por un instante, la cuerda quede completamente plana.',
    setup: { source: 'two-pulses', T: 16, mu: 10, L: 2, A: 2, end: 'fixed', inverted: false, gamma: 0 },
    instructions: ['Lánzalos: ¿qué pasa cuando se encuentran?', 'Invierte el segundo pulso y repite.'],
    hints: ['Los desplazamientos se suman: +A y −A dan…'],
    explanation: 'Principio de superposición: cuando dos ondas coinciden, sus desplazamientos se suman. Dos pulsos iguales forman uno el doble de alto (interferencia constructiva); uno derecho y otro invertido se anulan (destructiva) y la cuerda queda plana un instante. La energía no desaparece: en ese momento toda es cinética y los pulsos reaparecen y siguen su camino.',
    scoreLabel: 'Altura mínima / A',
    scoreUnit: '%',
    scoreBetter: 'min',
    check: (ctx) => {
      const p = ctx.params, s = ctx.state;
      if (p.source !== 'two-pulses' || !Number.isFinite(s.minPeak) || s.t < p.L / (4 * waveSpeed(p)) + (2 * pulseSigma(p)) / waveSpeed(p)) return { done: false, progress: p.inverted ? 'Lánzalos y espera a que se crucen.' : 'Prueba a invertir el segundo pulso.' };
      const ratio = s.minPeak / (p.A / 100);
      if (ratio < 0.05) return { done: true, score: ratio * 100 };
      return { done: false, progress: `Al cruzarse llegaron al ${Math.round(ratio * 100)} % de la amplitud: no se anulan.` };
    },
  },
  {
    id: 'third-harmonic',
    title: 'Encuentra el tercer armónico',
    objective: 'Ajusta la frecuencia del vibrador para que la cuerda forme una onda estacionaria de 3 vientres (2 nodos intermedios).',
    setup: { source: 'driver', T: 16, mu: 10, L: 2, A: 1, f: 12, end: 'fixed', gamma: 0.5 },
    instructions: ['Cambia la frecuencia y espera a que la onda se estabilice.', 'Busca 3 vientres grandes con puntos quietos (nodos) entre ellos.'],
    hints: ['El fundamental (1 vientre) está en f₁ = v/2L = 10 Hz.', 'Los armónicos son múltiplos: f_n = n·f₁.'],
    explanation: 'Solo ciertas frecuencias producen ondas estacionarias: las que hacen que en la cuerda quepa un número entero de medias longitudes de onda, f_n = n v/(2L). A esas frecuencias la onda reflejada refuerza a la incidente (resonancia) y la amplitud crece mucho. Así eligen las notas los instrumentos de cuerda.',
    scoreLabel: 'f / f₁',
    check: (ctx) => {
      const p = ctx.params, s = ctx.state;
      if (p.source !== 'driver' || p.end !== 'fixed') return { done: false, progress: 'Usa el vibrador con el extremo fijo.' };
      if (s.t < 12 * (p.L / waveSpeed(p))) return { done: false, progress: 'Espera a que la onda se estabilice…' };
      const nodes = envelopeNodes(s), big = envelopeMax(s) >= 3 * (p.A / 100);
      if (nodes === 2 && big) return { done: true, score: p.f / harmonic(p, 1)! };
      return { done: false, progress: big ? `Hay ${nodes} nodos intermedios: busca 2.` : 'La amplitud es pequeña: no estás en resonancia.' };
    },
  },
];

/* ------------------------------------------------------------------ model */

const f3 = (v: number, d = 4) => (Number.isFinite(v) ? Number(v.toPrecision(d)).toString() : '—');

export function summarize(s: WaveState, p: WaveParams): Record<string, number> {
  const T = measuredPeriod(s);
  return {
    speed: measuredSpeed(s, p) ?? NaN,
    reflected: reflectedSign(s, p) ?? NaN,
    period: T ?? NaN,
    freq: T ? 1 / T : NaN,
    maxEnv: (envelopeMax(s) / (p.A / 100)),
    nodes: envelopeNodes(s),
  };
}

export const wavesModel: SimulationModel<WaveParams, WaveState> = {
  id: 'waves',
  version: 1,
  meta: {
    title: 'Ondas en una cuerda',
    shortTitle: 'Ondas',
    area: 'Oscilaciones y ondas',
    summary: 'Pulsos, reflexión, superposición y ondas estacionarias en una cuerda tensa. Busca los armónicos.',
    difficulty: 'Intermedio',
    durationMin: 12,
    objectives: ['Relacionar velocidad, frecuencia y longitud de onda.', 'Ver la reflexión en extremos fijos y libres.', 'Encontrar los armónicos de una cuerda.'],
    accent: '--lab-waves',
  },
  groups: [{ id: 'source', label: 'Fuente' }, { id: 'string', label: 'Cuerda' }, { id: 'display', label: 'Visualización' }],
  params,
  defaults,
  presets: [
    { id: 'fundamental', label: 'Fundamental', description: 'Vibrador a f₁ = v/2L.', params: { source: 'driver', T: 16, mu: 10, L: 2, f: 10, A: 1, end: 'fixed', gamma: 0.5 } },
    { id: 'second', label: '2.º armónico', params: { source: 'driver', T: 16, mu: 10, L: 2, f: 20, A: 1, end: 'fixed', gamma: 0.5 } },
    { id: 'pulse', label: 'Pulso', params: { source: 'pulse', A: 2, end: 'fixed', gamma: 0 } },
    { id: 'superposition', label: 'Superposición', params: { source: 'two-pulses', A: 2, inverted: false, gamma: 0 } },
    { id: 'travelling', label: 'Onda viajera', description: 'Sin reflexión: la onda avanza y no vuelve.', params: { source: 'driver', f: 25, end: 'open', gamma: 0 } },
  ],
  validate(raw) {
    const r = validateScalars<WaveParams>(raw, params, defaults);
    r.params.n = Math.round(r.params.n);
    return r;
  },
  inactiveParams: (p) => {
    const off: string[] = [];
    if (p.source !== 'driver') off.push('f');
    if (p.source !== 'mode') off.push('n');
    else off.push('end');
    if (p.source !== 'two-pulses') off.push('inverted');
    if (p.source === 'pulse' || p.source === 'two-pulses') off.push('showEnvelope');
    return off;
  },
  createState,
  cloneState: (s) => ({ ...s, y: s.y.slice(), yPrev: s.yPrev.slice(), env: s.env.slice(), zeroUps: s.zeroUps.slice() }),
  step,
  dt: (p) => p.L / (CELLS * waveSpeed(p)),
  stepQuantum: (p) => (p.L / (CELLS * waveSpeed(p))) * 8,
  // A trip along the string takes ~2.5 s on screen (1 s with the vibrator, whose runs are longer).
  defaultSpeed: (p) => (p.L / waveSpeed(p)) / (p.source === 'driver' ? 1 : 2.5),
  time: (s) => s.t,
  status: (s, p) => {
    if (!s.done) return { finished: false };
    if (p.source === 'pulse') {
      const v = measuredSpeed(s, p), r = reflectedSign(s, p);
      return { finished: true, outcome: `Pulso a ${v !== null ? f3(v) : '—'} m/s; ${r === -1 ? 'vuelve invertido' : r === 1 ? 'vuelve derecho' : 'no vuelve'}` };
    }
    if (p.source === 'mode') return { finished: true, outcome: `Periodo medido ${f3(measuredPeriod(s) ?? NaN)} s` };
    if (p.source === 'two-pulses') return { finished: true, outcome: `Al cruzarse: ${Math.round((s.minPeak / (p.A / 100)) * 100)} % de la amplitud` };
    return { finished: true, outcome: `${envelopeNodes(s)} nodos intermedios; amplitud ${f3(envelopeMax(s) / (p.A / 100), 3)}·A` };
  },
  measurements(s, p) {
    const v = waveSpeed(p);
    const dt = p.L / (CELLS * v);
    const f1 = harmonic(p, 1, effectiveEnd(p));
    const T = measuredPeriod(s);
    const m: Measurement[] = [
      { id: 't', label: 'Tiempo', symbol: 't', value: s.t, unit: 's', precision: 4, level: 'explore', kind: 'live' },
      { id: 'v', label: 'Velocidad de la onda', symbol: 'v = √(T/μ)', value: v, unit: 'm/s', precision: 2, level: 'explore', kind: 'predicted' },
    ];
    if (p.source === 'driver') {
      m.push(
        { id: 'lambda', label: 'Longitud de onda', symbol: 'λ = v/f', value: wavelength(p), unit: 'm', precision: 3, level: 'explore', kind: 'predicted' },
        { id: 'nodes', label: 'Nodos intermedios', symbol: 'nodos', value: envelopeNodes(s), precision: 0, level: 'explore', kind: 'live' },
        { id: 'env', label: 'Amplitud máxima / A', symbol: 'y_max/A', value: envelopeMax(s) / (p.A / 100), precision: 2, level: 'explore', kind: 'live' },
        { id: 'fn', label: 'Armónico más cercano', symbol: 'n', value: f1 ? Math.max(1, effectiveEnd(p) === 'free' ? Math.round((p.f / f1 + 1) / 2) : Math.round(p.f / f1)) : null, precision: 0, level: 'learn', kind: 'predicted', note: f1 ? undefined : 'Sin reflexión no hay ondas estacionarias' },
        { id: 'period', label: 'Periodo del vibrador', symbol: 'T = 1/f', value: 1 / p.f, unit: 's', precision: 4, level: 'learn', kind: 'predicted' },
      );
    }
    if (p.source === 'pulse') {
      const r = reflectedSign(s, p);
      m.push(
        { id: 'vm', label: 'Velocidad medida', symbol: 'v_med', value: measuredSpeed(s, p), unit: 'm/s', precision: 3, level: 'explore', kind: 'result', note: s.cross2 === null ? 'Entre las dos marcas' : undefined },
        { id: 'back', label: 'Pulso reflejado', symbol: '±', value: r, precision: 0, level: 'explore', kind: 'result', note: r === null ? 'Espera a que vuelva' : r === -1 ? 'Invertido' : r === 1 ? 'Derecho' : 'No hay reflexión' },
        { id: 'trip', label: 'Tiempo de ida y vuelta', symbol: '2L/v', value: (2 * p.L) / v, unit: 's', precision: 4, level: 'learn', kind: 'predicted' },
      );
    }
    if (p.source === 'two-pulses') {
      m.push(
        { id: 'peak', label: 'Altura máxima / A', symbol: 'y_max/A', value: s.peak / (p.A / 100), precision: 3, level: 'explore', kind: 'live' },
        { id: 'min', label: 'Altura al cruzarse / A', symbol: 'mín', value: Number.isFinite(s.minPeak) ? s.minPeak / (p.A / 100) : null, precision: 3, level: 'explore', kind: 'result' },
      );
    }
    if (p.source === 'mode') {
      m.push(
        { id: 'Tm', label: 'Periodo medido', symbol: 'T_med', value: T, unit: 's', precision: 5, level: 'explore', kind: 'result' },
        { id: 'fnp', label: `Frecuencia f_${p.n} = n·v/2L`, symbol: `f_${p.n}`, value: harmonic(p, p.n, 'fixed'), unit: 'Hz', precision: 3, level: 'explore', kind: 'predicted' },
        { id: 'fm', label: 'Frecuencia medida', symbol: 'f_med', value: T ? 1 / T : null, unit: 'Hz', precision: 3, level: 'explore', kind: 'result' },
        { id: 'lam', label: 'Longitud de onda', symbol: 'λ = 2L/n', value: (2 * p.L) / p.n, unit: 'm', precision: 3, level: 'learn', kind: 'predicted' },
      );
    }
    if (f1 && p.source !== 'mode') m.push({ id: 'f1', label: 'Frecuencia fundamental', symbol: effectiveEnd(p) === 'fixed' ? 'f₁ = v/2L' : 'f₁ = v/4L', value: f1, unit: 'Hz', precision: 3, level: 'learn', kind: 'predicted' });
    m.push({ id: 'E', label: 'Energía de la cuerda', symbol: 'E', value: energy(s, p, dt), unit: 'J', precision: 5, level: 'advanced', kind: 'live' });
    return m;
  },
  series: [
    { id: 'yMid', label: 'y en el centro', unit: 'cm', color: '--sci-position', sample: (s) => s.y[CELLS / 2]! * 100 },
    { id: 'y1', label: 'y en la marca 1', unit: 'cm', color: '--sci-velocity', sample: (s) => s.y[PROBE_1]! * 100 },
    { id: 'y2', label: 'y en la marca 2', unit: 'cm', color: '--sci-acceleration', sample: (s) => s.y[PROBE_2]! * 100 },
    { id: 'y0', label: 'y del vibrador', unit: 'cm', color: '--sci-reference', sample: (s) => s.y[0]! * 100 },
    { id: 'peak', label: 'Amplitud máxima', unit: 'cm', color: '--sci-energy', sample: (s) => { let m = 0; for (let i = 0; i <= CELLS; i++) m = Math.max(m, s.env[i]!); return m * 100; } },
  ],
  charts: [
    { id: 'probes', title: 'Desplazamiento en las marcas', x: 't', y: ['y1', 'y2'], level: 'explore', symmetric: true },
    { id: 'mid', title: 'Centro de la cuerda y vibrador', x: 't', y: ['yMid', 'y0'], level: 'explore', symmetric: true },
    { id: 'env', title: 'Amplitud máxima (resonancia)', x: 't', y: ['peak'], level: 'learn' },
  ],
  defaultCharts: ['probes', 'env'],
  diagnostics(s, p) {
    const out: Diagnostic[] = [{ id: 'cfl', level: 'info', message: `Salto de rana con número de Courant 1 (${CELLS} celdas): exacto en los nodos de la malla para la ecuación de ondas sin amortiguamiento.` }];
    if (p.source === 'driver' && wavelength(p) < (8 * p.L) / CELLS) out.push({ id: 'res', level: 'warning', message: `λ = ${f3(wavelength(p), 3)} m ocupa menos de 8 celdas: la onda se ve escalonada. Baja la frecuencia.` });
    if (envelopeMax(s) > 0.15 * p.L) out.push({ id: 'big', level: 'warning', message: 'Amplitud grande frente a la longitud: el modelo lineal (pequeñas oscilaciones) deja de ser fiel.' });
    return out;
  },
  summarize,
  summaryLabels: { speed: { label: 'Velocidad', unit: 'm/s' }, freq: { label: 'Frecuencia', unit: 'Hz' }, nodes: { label: 'Nodos' } },
  experiments,
  learning: {
    intro: 'Una onda es una perturbación que viaja transportando energía, no materia: cada trozo de cuerda sube y baja, pero la forma avanza. En una cuerda la velocidad depende solo de la tensión y del grosor, y las ondas que van y vuelven se superponen para formar ondas estacionarias: las notas de una guitarra.',
    concepts: [
      { title: 'Velocidad', body: 'v = √(T/μ): más tensión, más rápida; cuerda más pesada, más lenta. No depende de la amplitud ni de la frecuencia.' },
      { title: 'Frecuencia y longitud de onda', body: 'Cada punto oscila con la frecuencia f del vibrador; la distancia entre crestas es λ = v/f.' },
      { title: 'Reflexión', body: 'En un extremo fijo la onda vuelve invertida; en uno libre, derecha.' },
      { title: 'Superposición y ondas estacionarias', body: 'Las ondas que se cruzan suman sus desplazamientos. La onda que va y la que vuelve forman, a ciertas frecuencias, una onda estacionaria con nodos (puntos quietos) y vientres.' },
    ],
    equations: [
      { id: 'v', title: 'Velocidad en una cuerda', tex: 'v = \\sqrt{\\frac{T}{\\mu}}', level: 'explore', live: (p) => `v = \\sqrt{\\frac{${p.T}}{${f3(p.mu / 1000)}}} = ${f3(waveSpeed(p))}\\,\\mathrm{m/s}` },
      { id: 'lambda', title: 'Relación fundamental', tex: 'v = \\lambda f', level: 'explore', live: (p) => `\\lambda = \\frac{${f3(waveSpeed(p))}}{${p.f}} = ${f3(wavelength(p))}\\,\\mathrm{m}` },
      { id: 'harm', title: 'Armónicos (dos extremos fijos)', tex: 'f_n = n\\,\\frac{v}{2L} \\qquad \\lambda_n = \\frac{2L}{n}', level: 'explore', live: (p) => `f_1 = ${f3(harmonic(p, 1, 'fixed')!)}\\,\\mathrm{Hz}` },
      { id: 'harmfree', title: 'Armónicos (un extremo libre)', tex: 'f_n = (2n-1)\\,\\frac{v}{4L}', level: 'learn' },
      { id: 'wave', title: 'Ecuación de ondas', tex: '\\frac{\\partial^2 y}{\\partial t^2} = v^2\\,\\frac{\\partial^2 y}{\\partial x^2}', level: 'advanced' },
      { id: 'standing', title: 'Onda estacionaria', tex: 'y = 2A\\sin(kx)\\cos(\\omega t)', level: 'advanced' },
    ],
    variables: [
      { symbol: 'T', meaning: 'Tensión de la cuerda', unit: 'N' },
      { symbol: '\\mu', meaning: 'Densidad lineal (masa por metro)', unit: 'kg/m' },
      { symbol: 'f', meaning: 'Frecuencia', unit: 'Hz' },
      { symbol: '\\lambda', meaning: 'Longitud de onda', unit: 'm' },
      { symbol: 'L', meaning: 'Longitud de la cuerda', unit: 'm' },
    ],
    questions: [
      { id: 'q1', prompt: 'Si duplicas la frecuencia del vibrador, la longitud de onda…', options: ['Se duplica', 'Se reduce a la mitad', 'No cambia'], correct: 1, feedback: 'v = λf y la velocidad la fija la cuerda.' },
      { id: 'q2', prompt: 'Un pulso que se refleja en un extremo fijo vuelve…', options: ['Invertido', 'Derecho', 'No vuelve'], correct: 0, feedback: 'El extremo fijo obliga a y = 0 allí: la reflexión se invierte.' },
      { id: 'q3', prompt: 'El 3.er armónico de una cuerda con f₁ = 110 Hz es…', options: ['36.7 Hz', '220 Hz', '330 Hz'], correct: 2, feedback: 'f_n = n f₁ = 3 · 110 Hz.' },
    ],
    assumptions: ['Cuerda ideal y uniforme, perfectamente flexible.', 'Pequeñas oscilaciones (modelo lineal).', 'El vibrador impone el movimiento del extremo izquierdo.'],
    limitations: ['Las cuerdas reales tienen rigidez: los armónicos altos quedan algo desafinados.', 'El amortiguamiento real depende de la frecuencia; aquí es uniforme.'],
    numerics: [{ title: 'Diferencias finitas con Δx = vΔt', body: 'Con el paso temporal justo igual al tiempo que tarda la onda en cruzar una celda, el esquema de salto de rana reproduce exactamente la solución de d\'Alembert en los nodos de la malla: no hay dispersión numérica.' }],
  },
};
