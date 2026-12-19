import { texNumber, formatNumber } from '../../utilities/format';
/**
 * Mass–spring oscillator: simple harmonic motion with optional viscous damping
 * and a sinusoidal driving force.
 *
 *   m x'' = −k x − b x' + F₀ cos(ω_d t)
 *
 * x is the displacement from equilibrium (for a vertical spring the static
 * stretch mg/k is absorbed in the equilibrium position, so the same equation holds).
 */
import { hermiteCrossing, RK4 } from '../core/numerics';
import type { Diagnostic, ExperimentContext, GuidedExperiment, Measurement, ParamSpec, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

export type SpringOrientation = 'horizontal' | 'vertical';

export interface SpringParams {
  k: number; // N/m
  m: number; // kg
  x0: number; // m
  v0: number; // m/s
  b: number; // kg/s
  orientation: SpringOrientation;
  g: number; // m/s² (vertical spring: static stretch)
  F0: number; // N, driving amplitude
  wd: number; // rad/s, driving angular frequency
  showVelocity: boolean;
  showForce: boolean;
}

const defaults: SpringParams = {
  k: 20, m: 1, x0: 0.3, v0: 0, b: 0, orientation: 'horizontal', g: 9.81, F0: 0, wd: 4, showVelocity: true, showForce: true,
};

const params: ParamSpec[] = [
  { kind: 'number', key: 'k', label: 'Constante del muelle', symbol: 'k', unit: 'N/m', min: 1, max: 500, limits: [1e-3, 1e9], step: 0.5, scale: 'log', precision: 1, group: 'system', level: 'explore' },
  { kind: 'number', key: 'm', label: 'Masa', symbol: 'm', unit: 'kg', min: 0.05, max: 20, limits: [1e-6, 1e6], step: 0.01, scale: 'log', precision: 2, group: 'system', level: 'explore' },
  { kind: 'number', key: 'x0', label: 'Elongación inicial', symbol: 'x₀', unit: 'm', min: -1, max: 1, limits: [-1e3, 1e3], step: 0.01, precision: 2, group: 'start', level: 'explore', description: 'También puedes arrastrar el bloque en la escena con la simulación en pausa.' },
  { kind: 'number', key: 'v0', label: 'Velocidad inicial', symbol: 'v₀', unit: 'm/s', min: -10, max: 10, limits: [-1e5, 1e5], step: 0.05, precision: 2, group: 'start', level: 'learn' },
  {
    kind: 'select', key: 'orientation', label: 'Montaje', group: 'system', level: 'explore',
    options: [{ value: 'horizontal', label: 'Horizontal (sin rozamiento con el suelo)' }, { value: 'vertical', label: 'Vertical (colgando)' }],
  },
  { kind: 'number', key: 'b', label: 'Amortiguamiento', symbol: 'b', unit: 'kg/s', min: 0, max: 40, limits: [0, 1e4], step: 0.05, precision: 2, group: 'damping', level: 'learn', description: 'Fuerza viscosa −b·v (rozamiento con el aire o un líquido).' },
  { kind: 'number', key: 'g', label: 'Gravedad', symbol: 'g', unit: 'm/s²', min: 0.1, max: 30, limits: [0.01, 1e4], step: 0.01, precision: 2, group: 'system', level: 'advanced', description: 'Solo cambia el estiramiento de equilibrio del muelle vertical, no el periodo.' },
  { kind: 'number', key: 'F0', label: 'Fuerza externa: amplitud', symbol: 'F₀', unit: 'N', min: 0, max: 50, limits: [0, 1e9], step: 0.1, precision: 1, group: 'drive', level: 'advanced' },
  { kind: 'number', key: 'wd', label: 'Fuerza externa: frecuencia angular', symbol: 'ω_d', unit: 'rad/s', min: 0.1, max: 60, limits: [1e-3, 1e5], step: 0.01, precision: 2, group: 'drive', level: 'advanced' },
  { kind: 'boolean', key: 'showVelocity', label: 'Vector velocidad', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showForce', label: 'Fuerza del muelle', group: 'display', level: 'explore', resets: false },
];

/* ------------------------------------------------------------------ physics */

export interface SpringState {
  t: number;
  y: Float64Array; // [x, v]
  E0: number;
  /** Times of upward (v > 0) crossings of x = 0. */
  crossTimes: number[];
  maxAbsX: number;
  maxAbsV: number;
  maxDrift: number;
}

export const omega0 = (p: SpringParams): number => Math.sqrt(p.k / p.m);
export const period = (p: SpringParams): number => 2 * Math.PI * Math.sqrt(p.m / p.k);
export const gamma = (p: SpringParams): number => p.b / (2 * p.m);
export const criticalDamping = (p: SpringParams): number => 2 * Math.sqrt(p.k * p.m);
/** Damped angular frequency (null when not oscillating). */
export function dampedOmega(p: SpringParams): number | null {
  const w2 = omega0(p) ** 2 - gamma(p) ** 2;
  return w2 > 0 ? Math.sqrt(w2) : null;
}
/** Undamped amplitude from the initial conditions. */
export const amplitude = (p: SpringParams): number => Math.hypot(p.x0, p.v0 / omega0(p));
export const staticStretch = (p: SpringParams): number => (p.orientation === 'vertical' ? (p.m * p.g) / p.k : 0);
/** Steady-state amplitude of the driven oscillator. */
export function drivenAmplitude(p: SpringParams): number {
  const w0 = omega0(p);
  return p.F0 / (p.m * Math.hypot(w0 * w0 - p.wd * p.wd, (p.b / p.m) * p.wd));
}
export const energy = (p: SpringParams, x: number, v: number): number => 0.5 * p.m * v * v + 0.5 * p.k * x * x;

export function derivative(p: SpringParams) {
  return (t: number, y: Float64Array, out: Float64Array): void => {
    const drive = p.F0 > 0 ? p.F0 * Math.cos(p.wd * t) : 0;
    out[0] = y[1]!;
    out[1] = (-p.k * y[0]! - p.b * y[1]! + drive) / p.m;
  };
}

export function createState(p: SpringParams): SpringState {
  return { t: 0, y: Float64Array.of(p.x0, p.v0), E0: energy(p, p.x0, p.v0), crossTimes: [], maxAbsX: Math.abs(p.x0), maxAbsV: Math.abs(p.v0), maxDrift: 0 };
}

/** Shortest oscillation time (s): the natural period or the driving period. */
export function springTimescale(p: SpringParams): number {
  return Math.min(period(p), p.F0 > 0 ? (2 * Math.PI) / p.wd : Infinity);
}

/**
 * At least 2000 steps per period (at most 1 ms for everyday springs, longer for very
 * slow ones) and, with strong damping, short enough for RK4 to stay stable.
 */
export const springDt = (p: SpringParams): number => {
  const tau = springTimescale(p);
  return Math.min(Math.max(1, tau / 4) / 1000, tau / 2000, p.b > 0 ? p.m / p.b : Infinity);
};

/** Real time for everyday springs; slow motion for very fast ones, fast forward for very slow ones. */
export function springSpeed(p: SpringParams): number {
  const tau = springTimescale(p);
  return tau > 4 ? tau / 4 : tau < 0.25 ? tau / 0.25 : 1;
}

const rk = new RK4(2);
const prev = new Float64Array(2);
const k0 = new Float64Array(2);
const k1 = new Float64Array(2);

export function step(s: SpringState, p: SpringParams, dt: number): void {
  const f = derivative(p);
  prev.set(s.y);
  const t0 = s.t;
  f(t0, prev, k0);
  rk.step(f, t0, s.y, dt);
  s.t = t0 + dt;
  f(s.t, s.y, k1);
  if (prev[0]! < 0 && s.y[0]! >= 0) {
    s.crossTimes.push(t0 + hermiteCrossing(prev[0]!, k0[0]!, s.y[0]!, k1[0]!, dt, 0) * dt);
    if (s.crossTimes.length > 64) s.crossTimes.splice(0, s.crossTimes.length - 64);
  }
  const ax = Math.abs(s.y[0]!);
  if (ax > s.maxAbsX) s.maxAbsX = ax;
  if (Math.abs(s.y[1]!) > s.maxAbsV) s.maxAbsV = Math.abs(s.y[1]!);
  if (p.b === 0 && p.F0 === 0 && s.E0 > 0) s.maxDrift = Math.max(s.maxDrift, Math.abs(energy(p, s.y[0]!, s.y[1]!) - s.E0) / s.E0);
}

export function measuredPeriod(times: number[]): number | null {
  if (times.length < 2) return null;
  return times[times.length - 1]! - times[times.length - 2]!;
}

/* ------------------------------------------------------------------ experiments */

type Ctx = ExperimentContext<SpringParams, SpringState>;
interface Obs { k: number; m: number; amp: number; T: number }
function observations(ctx: Ctx): Obs[] {
  const out: Obs[] = [];
  for (const r of ctx.runs) {
    if (r.params.b === 0 && r.params.F0 === 0 && Number.isFinite(r.summary.measuredPeriod)) out.push({ k: r.params.k, m: r.params.m, amp: r.summary.amplitude!, T: r.summary.measuredPeriod! });
  }
  const T = measuredPeriod(ctx.state.crossTimes);
  if (T !== null && ctx.params.b === 0 && ctx.params.F0 === 0) out.push({ k: ctx.params.k, m: ctx.params.m, amp: amplitude(ctx.params), T });
  return out;
}

const experiments: GuidedExperiment<SpringParams, SpringState>[] = [
  {
    id: 'mass-period',
    title: 'Masa y periodo',
    objective: 'Mide el periodo con una masa y con otra al menos 4 veces mayor (mismo muelle).',
    setup: { k: 20, m: 0.5, x0: 0.3, v0: 0, b: 0, F0: 0, orientation: 'horizontal' },
    instructions: ['Reproduce hasta que aparezca el periodo medido.', 'Cambia la masa a 2 kg (o más) y vuelve a medir.', 'Compara los dos periodos en la tabla de Datos.'],
    hints: ['T = 2π√(m/k): el periodo crece con la raíz cuadrada de la masa.'],
    explanation: 'Con cuatro veces más masa el periodo se duplica: T = 2π√(m/k). Más inercia hace que el muelle tarde más en frenar y devolver el bloque. Esto es justo al revés que en el péndulo, donde la masa no importa.',
    scoreLabel: 'Cociente de periodos',
    scoreBetter: 'max',
    check: (ctx) => {
      const o = observations(ctx);
      for (const a of o) for (const b of o) if (a.k === b.k && b.m >= 4 * a.m - 1e-9) return { done: true, score: b.T / a.T };
      return { done: false, progress: o.length ? 'Ahora mide con al menos el cuádruple de masa.' : 'Mide primero el periodo con 0.5 kg.' };
    },
  },
  {
    id: 'amplitude',
    title: 'El periodo no depende de la amplitud',
    objective: 'Mide el periodo con dos amplitudes muy distintas (una al menos el triple que la otra).',
    setup: { k: 20, m: 1, x0: 0.1, v0: 0, b: 0, F0: 0, orientation: 'horizontal' },
    instructions: ['Mide el periodo con x₀ = 0.1 m.', 'Cambia la elongación inicial a 0.4 m o más y vuelve a medir.'],
    hints: ['Si estiras más, el muelle tira más fuerte: recorre más distancia, pero más rápido.'],
    explanation: 'En un muelle ideal (ley de Hooke) el periodo es el mismo para cualquier amplitud: es un oscilador isócrono. Con el doble de amplitud la fuerza también es el doble, la velocidad máxima es el doble, y el tiempo de cada oscilación no cambia.',
    scoreLabel: 'Diferencia de periodos',
    scoreUnit: '%',
    scoreBetter: 'min',
    check: (ctx) => {
      const o = observations(ctx);
      for (const a of o) for (const b of o) if (a.k === b.k && a.m === b.m && b.amp >= 3 * a.amp - 1e-9) return { done: true, score: (Math.abs(b.T - a.T) / a.T) * 100 };
      return { done: false, progress: o.length ? 'Ahora mide con una amplitud al menos el triple.' : 'Mide el primer periodo.' };
    },
  },
  {
    id: 'one-second',
    title: 'Un muelle que marque el segundo',
    objective: 'Con una masa de 1 kg, elige la constante k para que el periodo sea 1.00 s (±1 %).',
    setup: { k: 10, m: 1, x0: 0.2, v0: 0, b: 0, F0: 0, orientation: 'horizontal' },
    instructions: ['Ejecuta y mira el periodo medido.', 'Ajusta k hasta que el periodo valga 1.00 s.'],
    hints: ['Despeja k de T = 2π√(m/k): k = 4π²m/T².'],
    explanation: 'k = 4π²m/T² = 4π² ≈ 39.5 N/m. Un muelle más rígido haría oscilar el bloque más deprisa; uno más blando, más despacio.',
    scoreLabel: 'Periodo obtenido',
    scoreUnit: 's',
    check: (ctx) => {
      const T = measuredPeriod(ctx.state.crossTimes);
      if (T !== null && ctx.params.m === 1 && ctx.params.b === 0 && ctx.params.F0 === 0 && Math.abs(T - 1) < 0.01) return { done: true, score: T };
      return { done: false, progress: T === null ? 'Ejecuta hasta medir un periodo.' : `Periodo actual: ${T.toFixed(3)} s.` };
    },
  },
  {
    id: 'resonance',
    title: 'Resonancia',
    objective: 'Empuja el oscilador con una fuerza periódica y encuentra la frecuencia con la que la amplitud se dispara (al menos 4 veces el estiramiento estático F₀/k).',
    setup: { k: 20, m: 0.5, x0: 0, v0: 0, b: 0.4, F0: 1, wd: 2, orientation: 'horizontal' },
    instructions: ['Ejecuta con ω_d = 2 rad/s: la amplitud es pequeña.', 'Cambia la frecuencia de la fuerza externa y vuelve a ejecutar.', 'Busca la frecuencia que da la mayor amplitud.'],
    hints: ['La frecuencia natural es ω₀ = √(k/m).', 'Con k = 20 N/m y m = 0.5 kg, ω₀ ≈ 6.32 rad/s.'],
    explanation: 'Cuando la fuerza externa empuja al ritmo natural del oscilador (ω_d ≈ ω₀ = √(k/m)), cada empujón llega en el momento justo y la energía se acumula: es la resonancia. La amplitud solo la limita el amortiguamiento: A ≈ F₀/(b·ω₀). Así se rompen puentes y copas, y así funcionan los columpios.',
    scoreLabel: 'Amplificación A/(F₀/k)',
    scoreBetter: 'max',
    check: (ctx) => {
      const p = ctx.params;
      if (p.F0 <= 0 || p.b <= 0) return { done: false, progress: 'Necesitas fuerza externa (F₀ > 0) y algo de amortiguamiento.' };
      const ratio = ctx.state.maxAbsX / (p.F0 / p.k);
      if (ratio >= 4 && Math.abs(p.x0) < 1e-9 && p.v0 === 0) return { done: true, score: ratio };
      return { done: false, progress: `Amplificación actual: ×${ratio.toFixed(1)}.` };
    },
  },
  {
    id: 'critical',
    title: 'Volver sin oscilar',
    objective: 'Ajusta el amortiguamiento para que el bloque vuelva al equilibrio lo antes posible sin pasarse (amortiguamiento crítico, ±5 %).',
    setup: { k: 20, m: 1, x0: 0.4, v0: 0, b: 1, F0: 0, orientation: 'horizontal' },
    instructions: ['Con b = 1 kg/s el bloque oscila mientras se frena.', 'Aumenta b hasta que deje de oscilar, pero sin pasarte.', 'Ejecuta para ver el resultado.'],
    hints: ['El amortiguamiento crítico es b = 2√(km).'],
    explanation: 'Con b = 2√(km) ≈ 8.94 kg/s el bloque vuelve al equilibrio sin oscilar y en el menor tiempo posible. Con menos oscila; con más (sobreamortiguado) se arrastra lentamente. Es lo que buscan los amortiguadores de un coche y los cierrapuertas.',
    scoreLabel: 'b / b_crítico',
    check: (ctx) => {
      const p = ctx.params;
      const r = p.b / criticalDamping(p);
      if (Math.abs(r - 1) <= 0.05 && p.F0 === 0 && ctx.state.t > 0.5) return { done: true, score: r };
      return { done: false, progress: ctx.state.t <= 0.5 && Math.abs(r - 1) <= 0.05 ? 'Ejecuta para verlo.' : `b es ${(r * 100).toFixed(0)} % del crítico.` };
    },
  },
];

/* ------------------------------------------------------------------ model */

const f = (v: number, d = 3) => texNumber(v, d);

export const springModel: SimulationModel<SpringParams, SpringState> = {
  id: 'spring',
  version: 1,
  meta: {
    title: 'Muelle y MAS',
    shortTitle: 'Muelle',
    area: 'Oscilaciones y ondas',
    summary: 'Ley de Hooke y movimiento armónico simple: periodo, energía, amortiguamiento y resonancia.',
    difficulty: 'Inicial',
    durationMin: 10,
    objectives: ['Aplicar la ley de Hooke.', 'Relacionar el periodo con la masa y la constante elástica.', 'Ver el amortiguamiento y la resonancia.'],
    accent: '--lab-spring',
  },
  groups: [
    { id: 'system', label: 'Muelle y masa' },
    { id: 'start', label: 'Condiciones iniciales' },
    { id: 'damping', label: 'Amortiguamiento' },
    { id: 'drive', label: 'Fuerza externa', collapsed: true },
    { id: 'display', label: 'Visualización' },
  ],
  params,
  defaults,
  presets: [
    { id: 'soft', label: 'Muelle blando', description: 'k = 5 N/m.', params: { k: 5, b: 0, F0: 0 } },
    { id: 'stiff', label: 'Muelle rígido', description: 'k = 200 N/m.', params: { k: 200, x0: 0.1, b: 0, F0: 0 } },
    { id: 'vertical', label: 'Colgando', description: 'Muelle vertical: el equilibrio baja mg/k.', params: { orientation: 'vertical', b: 0, F0: 0 } },
    { id: 'damped', label: 'Amortiguado', description: 'b = 1.5 kg/s.', params: { b: 1.5, F0: 0 } },
    { id: 'resonance', label: 'Resonancia', description: 'Fuerza externa a la frecuencia natural.', params: { k: 20, m: 0.5, x0: 0, v0: 0, b: 0.4, F0: 1, wd: 6.32 } },
  ],
  validate: (raw) => validateScalars<SpringParams>(raw, params, defaults),
  inactiveParams: (p) => (p.orientation === 'horizontal' ? ['g'] : []),
  createState,
  cloneState: (s) => ({ ...s, y: s.y.slice(), crossTimes: s.crossTimes.slice() }),
  step,
  dt: springDt,
  stepQuantum: (p) => Math.max(springDt(p), 0.02 * springSpeed(p)),
  defaultSpeed: springSpeed,
  time: (s) => s.t,
  status: () => ({ finished: false }),
  measurements(s, p) {
    const x = s.y[0]!, v = s.y[1]!;
    const out = new Float64Array(2);
    derivative(p)(s.t, s.y, out);
    const T = measuredPeriod(s.crossTimes);
    const wdmp = dampedOmega(p);
    const m: Measurement[] = [
      { id: 't', label: 'Tiempo', symbol: 't', value: s.t, unit: 's', precision: 2, level: 'explore', kind: 'live' },
      { id: 'x', label: 'Elongación', symbol: 'x', value: x, unit: 'm', precision: 3, level: 'explore', kind: 'live' },
      { id: 'v', label: 'Velocidad', symbol: 'v', value: v, unit: 'm/s', precision: 3, level: 'explore', kind: 'live' },
      { id: 'a', label: 'Aceleración', symbol: 'a', value: out[1]!, unit: 'm/s²', precision: 3, level: 'learn', kind: 'live' },
      { id: 'F', label: 'Fuerza del muelle', symbol: 'F = −kx', value: -p.k * x, unit: 'N', precision: 3, level: 'learn', kind: 'live' },
      { id: 'E', label: 'Energía mecánica', symbol: 'E', value: energy(p, x, v), unit: 'J', precision: 4, level: 'learn', kind: 'live' },
      { id: 'Tm', label: 'Periodo medido', symbol: 'T_med', value: T, unit: 's', precision: 4, level: 'explore', kind: 'result', note: T === null ? (wdmp === null ? 'Sobreamortiguado: no oscila' : 'Necesita dos pasos por el equilibrio') : undefined },
      { id: 'xmax', label: 'Máxima elongación alcanzada', symbol: '|x|_max', value: s.maxAbsX, unit: 'm', precision: 3, level: 'learn', kind: 'result' },
      { id: 'T', label: 'Periodo 2π√(m/k)', symbol: 'T', value: period(p), unit: 's', precision: 4, level: 'explore', kind: 'predicted' },
      { id: 'f', label: 'Frecuencia', symbol: 'f = 1/T', value: 1 / period(p), unit: 'Hz', precision: 4, level: 'explore', kind: 'predicted' },
      { id: 'A', label: 'Amplitud (sin rozamiento)', symbol: 'A', value: amplitude(p), unit: 'm', precision: 3, level: 'explore', kind: 'predicted' },
      { id: 'vmax', label: 'Velocidad máxima', symbol: 'Aω', value: amplitude(p) * omega0(p), unit: 'm/s', precision: 3, level: 'learn', kind: 'predicted' },
      { id: 'w0', label: 'Frecuencia angular natural', symbol: 'ω₀', value: omega0(p), unit: 'rad/s', precision: 3, level: 'learn', kind: 'predicted' },
      { id: 'bc', label: 'Amortiguamiento crítico', symbol: 'b_c = 2√(km)', value: criticalDamping(p), unit: 'kg/s', precision: 3, level: 'learn', kind: 'predicted' },
      { id: 'stretch', label: 'Estiramiento en equilibrio', symbol: 'mg/k', value: p.orientation === 'vertical' ? staticStretch(p) : null, unit: 'm', precision: 3, level: 'learn', kind: 'predicted', note: p.orientation === 'horizontal' ? 'Solo en vertical' : undefined },
      { id: 'Ad', label: 'Amplitud estacionaria forzada', symbol: 'A_d', value: p.F0 > 0 ? drivenAmplitude(p) : null, unit: 'm', precision: 4, level: 'advanced', kind: 'predicted' },
    ];
    return m;
  },
  series: [
    { id: 'x', label: 'x', unit: 'm', color: '--sci-position', sample: (s) => s.y[0]! },
    { id: 'v', label: 'v', unit: 'm/s', color: '--sci-velocity', sample: (s) => s.y[1]! },
    { id: 'a', label: 'a', unit: 'm/s²', color: '--sci-acceleration', sample: (s, p) => { const o = new Float64Array(2); derivative(p)(s.t, s.y, o); return o[1]!; } },
    { id: 'K', label: 'K', unit: 'J', color: '--sci-kinetic', sample: (s, p) => 0.5 * p.m * s.y[1]! ** 2 },
    { id: 'U', label: 'U', unit: 'J', color: '--sci-potential', sample: (s, p) => 0.5 * p.k * s.y[0]! ** 2 },
    { id: 'E', label: 'E', unit: 'J', color: '--sci-energy', sample: (s, p) => energy(p, s.y[0]!, s.y[1]!) },
  ],
  charts: [
    { id: 'x', title: 'Elongación x(t)', x: 't', y: ['x'], level: 'explore', symmetric: true },
    { id: 'v', title: 'Velocidad v(t)', x: 't', y: ['v'], level: 'explore', symmetric: true },
    { id: 'a', title: 'Aceleración a(t)', x: 't', y: ['a'], level: 'learn', symmetric: true },
    { id: 'energy', title: 'Energías K, U, E', x: 't', y: ['K', 'U', 'E'], level: 'explore' },
    { id: 'phase', title: 'Espacio de fases v(x)', x: 'x', y: ['v'], level: 'advanced' },
  ],
  defaultCharts: ['x', 'energy'],
  diagnostics(s, p) {
    const out: Diagnostic[] = [{ id: 'dt', level: 'info', message: `RK4 con Δt = ${formatNumber(springDt(p) * 1000)} ms (${Math.round(period(p) / springDt(p))} pasos por periodo).` }];
    if (p.b === 0 && p.F0 === 0 && s.E0 > 0) {
      const drift = Math.abs(energy(p, s.y[0]!, s.y[1]!) - s.E0) / s.E0;
      out.push({ id: 'drift', level: drift > 1e-6 ? 'warning' : 'info', message: `Conservación de la energía: |ΔE/E₀| = ${drift.toExponential(2)}.` });
    }
    return out;
  },
  summarize(s, p) {
    const T = measuredPeriod(s.crossTimes);
    return { measuredPeriod: T ?? NaN, amplitude: amplitude(p), maxAbsX: s.maxAbsX, period: period(p) };
  },
  summaryLabels: { measuredPeriod: { label: 'T medido', unit: 's' }, amplitude: { label: 'Amplitud', unit: 'm' }, maxAbsX: { label: '|x| máx.', unit: 'm' } },
  experiments,
  learning: {
    intro: 'Un bloque unido a un muelle es el oscilador más sencillo: la fuerza que lo devuelve al equilibrio es proporcional a lo que se separa de él (ley de Hooke). El resultado es un movimiento armónico simple, el mismo que describe muchísimas vibraciones de la naturaleza.',
    concepts: [
      { title: 'Ley de Hooke', body: 'Un muelle estirado o comprimido una distancia x ejerce una fuerza F = −kx: proporcional a la deformación y en sentido contrario. k mide la rigidez del muelle.' },
      { title: 'Movimiento armónico simple', body: 'La posición sigue un coseno: x(t) = A cos(ωt + φ) con ω = √(k/m). El periodo T = 2π√(m/k) no depende de la amplitud.' },
      { title: 'Energía', body: 'La energía pasa de elástica (½kx², máxima en los extremos) a cinética (½mv², máxima al pasar por el equilibrio). Sin rozamiento, la suma se conserva.' },
      { title: 'Amortiguamiento y resonancia', body: 'Una fuerza viscosa −bv hace decaer la amplitud. Si además se empuja periódicamente, la amplitud es máxima cuando el ritmo del empuje coincide con la frecuencia natural: resonancia.' },
    ],
    equations: [
      { id: 'eq', title: 'Ecuación del movimiento', tex: 'm\\ddot x = -kx - b\\dot x + F_0\\cos(\\omega_d t)', level: 'explore', description: 'Sin amortiguamiento ni fuerza externa: m ẍ = −kx.' },
      { id: 'hooke', title: 'Ley de Hooke', tex: 'F = -k\\,x', level: 'explore', live: (p, s) => `F = -${f(p.k, 1)}\\cdot (${f(s.y[0]!, 3)}) = ${f(-p.k * s.y[0]!, 3)}\\,\\mathrm{N}` },
      { id: 'T', title: 'Periodo', tex: 'T = 2\\pi\\sqrt{\\frac{m}{k}}', level: 'explore', live: (p) => `T = 2\\pi\\sqrt{\\frac{${f(p.m, 2)}}{${f(p.k, 1)}}} = ${f(period(p), 4)}\\,\\mathrm{s}` },
      { id: 'x', title: 'Solución', tex: 'x(t) = A\\cos(\\omega t + \\varphi),\\quad A = \\sqrt{x_0^2 + (v_0/\\omega)^2}', level: 'learn', live: (p) => `A = ${f(amplitude(p), 4)}\\,\\mathrm{m},\\ \\omega = ${f(omega0(p), 4)}\\,\\mathrm{rad/s}` },
      { id: 'E', title: 'Energía', tex: 'E = \\tfrac12 m v^2 + \\tfrac12 k x^2 = \\tfrac12 k A^2', level: 'learn', live: (p) => `E = ${f(0.5 * p.k * amplitude(p) ** 2, 4)}\\,\\mathrm{J}` },
      { id: 'damp', title: 'Oscilación amortiguada', tex: '\\omega_a = \\sqrt{\\omega_0^2 - \\left(\\frac{b}{2m}\\right)^2},\\quad b_c = 2\\sqrt{km}', level: 'advanced', live: (p) => { const w = dampedOmega(p); return w === null ? `b \\ge b_c = ${f(criticalDamping(p), 3)}\\ \\Rightarrow\\ \\text{no oscila}` : `\\omega_a = ${f(w, 4)}\\,\\mathrm{rad/s}`; } },
      { id: 'drive', title: 'Amplitud forzada', tex: 'A_d = \\frac{F_0/m}{\\sqrt{(\\omega_0^2 - \\omega_d^2)^2 + (b\\,\\omega_d/m)^2}}', level: 'advanced' },
    ],
    variables: [
      { symbol: 'x', meaning: 'Elongación respecto al equilibrio', unit: 'm' },
      { symbol: 'k', meaning: 'Constante elástica del muelle', unit: 'N/m' },
      { symbol: 'm', meaning: 'Masa del bloque', unit: 'kg' },
      { symbol: 'b', meaning: 'Coeficiente de amortiguamiento viscoso', unit: 'kg/s' },
      { symbol: 'A,\\ \\omega,\\ T', meaning: 'Amplitud, frecuencia angular y periodo', unit: 'm, rad/s, s' },
      { symbol: 'F_0,\\ \\omega_d', meaning: 'Amplitud y frecuencia angular de la fuerza externa', unit: 'N, rad/s' },
    ],
    questions: [
      { id: 'q1', prompt: 'Si cuadruplicas la masa colgada de un muelle, el periodo…', options: ['Se cuadruplica', 'Se duplica', 'No cambia', 'Se reduce a la mitad'], correct: 1, feedback: 'T ∝ √m.' },
      { id: 'q2', prompt: '¿Dónde es máxima la velocidad del bloque?', options: ['En los extremos', 'Al pasar por el equilibrio', 'Es constante'], correct: 1, feedback: 'En el equilibrio toda la energía es cinética.' },
      { id: 'q3', prompt: 'Un muelle vertical y uno horizontal iguales con la misma masa tienen…', options: ['El mismo periodo', 'Periodos distintos', 'El vertical no oscila'], correct: 0, feedback: 'La gravedad solo desplaza el punto de equilibrio (mg/k), no cambia la frecuencia.' },
    ],
    assumptions: ['Muelle ideal (lineal) y sin masa.', 'Sin rozamiento con el suelo en el montaje horizontal.', 'Amortiguamiento viscoso proporcional a la velocidad.'],
    limitations: ['Un muelle real deja de ser lineal (o se deforma permanentemente) si se estira demasiado.', 'La masa del muelle alarga un poco el periodo (en primera aproximación, se suma un tercio de ella a m).'],
    numerics: [{ title: 'Integrador', body: 'RK4 con al menos 2000 pasos por periodo. El periodo se mide con los cruces de x = 0 (localizados con interpolación de Hermite) y la conservación de la energía se comprueba en el diagnóstico.' }],
  },
};
