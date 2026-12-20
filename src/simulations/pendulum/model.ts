import { texNumber, formatNumber } from '../../utilities/format';
import { ellipticK, hermiteCrossing, RK4, toDeg, toRad, wrapAngle } from '../core/numerics';
import type { Diagnostic, ExperimentContext, GuidedExperiment, Measurement, ParamSpec, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

export type PendulumPlanet = 'earth' | 'moon' | 'mars' | 'jupiter' | 'custom';
export const PENDULUM_PLANETS: Record<Exclude<PendulumPlanet, 'custom'>, { label: string; g: number }> = {
  earth: { label: 'Tierra', g: 9.80665 },
  moon: { label: 'Luna', g: 1.625 },
  mars: { label: 'Marte', g: 3.721 },
  jupiter: { label: 'Júpiter', g: 24.79 },
};

export interface PendulumParams {
  L: number; // m
  planet: PendulumPlanet;
  g: number; // m/s²
  theta0: number; // degrees
  omega0: number; // degrees/s
  m: number; // kg
  b: number; // damping coefficient, 1/s (θ'' + b θ' + …)
  kAir: number; // kg/m, quadratic air resistance on the bob F = k v² (k = ½ρC_dA)
  driveA: number; // drive amplitude, rad/s²
  driveW: number; // drive angular frequency, rad/s
  showSmallAngle: boolean;
  showVelocity: boolean;
  showTrail: boolean;
}

const defaults: PendulumParams = {
  L: 1.5,
  planet: 'earth',
  g: 9.80665,
  theta0: 30,
  omega0: 0,
  m: 1,
  b: 0,
  kAir: 0,
  driveA: 0,
  driveW: 2,
  showSmallAngle: false,
  showVelocity: true,
  showTrail: true,
};

const params: ParamSpec[] = [
  { kind: 'number', key: 'L', label: 'Longitud', symbol: 'L', unit: 'm', min: 0.1, max: 10, limits: [1e-9, 1e12], step: 0.01, precision: 2, group: 'pendulum', level: 'explore' },
  { kind: 'number', key: 'theta0', label: 'Ángulo inicial', symbol: 'θ₀', unit: '°', min: -179, max: 179, step: 0.5, precision: 1, group: 'pendulum', level: 'explore', description: 'También puedes arrastrar la masa en la escena cuando la simulación está en pausa.' },
  { kind: 'number', key: 'omega0', label: 'Velocidad angular inicial', symbol: 'ω₀', unit: '°/s', min: -720, max: 720, limits: [-1e6, 1e6], step: 1, precision: 0, group: 'pendulum', level: 'learn' },
  { kind: 'number', key: 'm', label: 'Masa', symbol: 'm', unit: 'kg', min: 0.01, max: 50, limits: [1e-6, 1e6], step: 0.01, scale: 'log', precision: 2, group: 'pendulum', level: 'explore', description: 'En el péndulo simple ideal la masa no afecta al movimiento, solo a la energía.' },
  {
    kind: 'select', key: 'planet', label: 'Entorno', group: 'environment', level: 'explore',
    options: [
      { value: 'earth', label: 'Tierra · 9.81 m/s²' },
      { value: 'moon', label: 'Luna · 1.62 m/s²' },
      { value: 'mars', label: 'Marte · 3.72 m/s²' },
      { value: 'jupiter', label: 'Júpiter · 24.79 m/s²' },
      { value: 'custom', label: 'Personalizado' },
    ],
  },
  { kind: 'number', key: 'g', label: 'Gravedad', symbol: 'g', unit: 'm/s²', min: 0.1, max: 30, limits: [0.01, 1e4], step: 0.01, precision: 2, group: 'environment', level: 'explore' },
  { kind: 'number', key: 'b', label: 'Amortiguamiento', symbol: 'b', unit: '1/s', min: 0, max: 5, limits: [0, 1e4], step: 0.01, precision: 2, group: 'environment', level: 'learn', description: 'Coeficiente del término bθ′ (par de rozamiento viscoso dividido por mL²).' },
  { kind: 'number', key: 'kAir', label: 'Resistencia del aire', symbol: 'k', unit: 'kg/m', min: 0, max: 0.05, limits: [0, 1e6], step: 0.0005, precision: 4, group: 'environment', level: 'learn', description: 'Arrastre cuadrático sobre la masa, F = k·v² (k = ½ρC_dA; una pelota de tenis ≈ 0.002 kg/m). Frena más las oscilaciones grandes: la amplitud baja ≈ (8/3)(kL/m)·A² por oscilación.' },
  { kind: 'number', key: 'driveA', label: 'Excitación: amplitud', symbol: 'A', unit: 'rad/s²', min: 0, max: 20, limits: [0, 1e6], step: 0.01, precision: 2, group: 'drive', level: 'advanced' },
  { kind: 'number', key: 'driveW', label: 'Excitación: frecuencia', symbol: 'ω_d', unit: 'rad/s', min: 0.1, max: 20, limits: [1e-3, 1e4], step: 0.01, precision: 2, group: 'drive', level: 'advanced' },
  { kind: 'boolean', key: 'showSmallAngle', label: 'Péndulo de ángulo pequeño (comparación)', group: 'display', level: 'learn', resets: false },
  { kind: 'boolean', key: 'showVelocity', label: 'Vector velocidad', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showTrail', label: 'Estela del movimiento', group: 'display', level: 'explore', resets: false },
];

/* ------------------------------------------------------------------ physics */

export interface PendulumState {
  t: number;
  /** [θ, ω, θ_lin, ω_lin] — nonlinear pendulum and its small-angle (linear) counterpart. */
  y: Float64Array;
  E0: number;
  crossTimes: number[];
  crossTimesLin: number[];
  maxAbsTheta: number;
  maxDrift: number;
  /** |θ| at each turning point (ω = 0), most recent last. */
  peaks: number[];
}

/** Angular deceleration factor of the air drag: α_air = −(kL/m)·ω|ω|. */
export const airFactor = (p: PendulumParams): number => (p.kAir * p.L) / p.m;

export function derivative(p: PendulumParams) {
  const w2 = p.g / p.L;
  const c = airFactor(p);
  return (t: number, y: Float64Array, out: Float64Array): void => {
    const drive = p.driveA > 0 ? p.driveA * Math.cos(p.driveW * t) : 0;
    const w = y[1]!, wl = y[3]!;
    out[0] = w;
    out[1] = -w2 * Math.sin(y[0]!) - p.b * w - c * w * Math.abs(w) + drive;
    out[2] = wl;
    out[3] = -w2 * y[2]! - p.b * wl - c * wl * Math.abs(wl) + drive;
  };
}

/** Small-amplitude estimate of the amplitude lost per oscillation by air drag (rad). */
export const airAmplitudeLoss = (p: PendulumParams, A: number): number => (8 / 3) * airFactor(p) * A * A;

export function energy(p: PendulumParams, theta: number, omega: number): number {
  return 0.5 * p.m * p.L * p.L * omega * omega + p.m * p.g * p.L * (1 - Math.cos(theta));
}

export function createState(p: PendulumParams): PendulumState {
  const th = toRad(p.theta0);
  const om = toRad(p.omega0);
  return { t: 0, y: new Float64Array([th, om, th, om]), E0: energy(p, th, om), crossTimes: [], crossTimesLin: [], maxAbsTheta: Math.abs(th), maxDrift: 0, peaks: [] };
}

/**
 * Shortest time scale of the motion (s): the small-angle period, a fast spin, the drive
 * period or the damping time. The step and the playback speed follow it, so a 1 mm
 * pendulum and a 1 km one are integrated and shown equally well.
 */
export function pendulumTimescale(p: PendulumParams): number {
  const w0sq = p.g / p.L;
  const omega0 = Math.abs(p.omega0) * Math.PI / 180;
  const fastest = Math.max(Math.sqrt(w0sq), Math.sqrt(omega0 * omega0 + 4 * w0sq), p.b, p.driveA > 0 ? p.driveW : 0);
  return (2 * Math.PI) / fastest;
}

/** At most 1 ms for everyday pendulums (the step scales up with very slow ones). */
export const pendulumDt = (p: PendulumParams): number => Math.min(Math.max(1, pendulumTimescale(p) / 4) / 1000, pendulumTimescale(p) / 4000);

/** Real time for everyday pendulums; slow motion for very fast ones, fast forward for very slow ones. */
export function pendulumSpeed(p: PendulumParams): number {
  const tau = pendulumTimescale(p);
  return tau > 4 ? tau / 4 : tau < 0.25 ? tau / 0.25 : 1;
}

const rk = new RK4(4);
const prev = new Float64Array(4);
const k0 = new Float64Array(4);
const k1 = new Float64Array(4);

export function step(s: PendulumState, p: PendulumParams, dt: number): void {
  const f = derivative(p);
  prev.set(s.y);
  const t0 = s.t;
  f(t0, prev, k0);
  rk.step(f, t0, s.y, dt);
  s.t = t0 + dt;
  f(s.t, s.y, k1);
  // Upward zero crossings (θ from − to +) mark one full period each, for both pendulums.
  if (prev[0]! < 0 && s.y[0]! >= 0) s.crossTimes.push(t0 + hermiteCrossing(prev[0]!, k0[0]!, s.y[0]!, k1[0]!, dt, 0) * dt);
  if (prev[2]! < 0 && s.y[2]! >= 0) s.crossTimesLin.push(t0 + hermiteCrossing(prev[2]!, k0[2]!, s.y[2]!, k1[2]!, dt, 0) * dt);
  if (s.crossTimes.length > 64) s.crossTimes.splice(0, s.crossTimes.length - 64);
  if (s.crossTimesLin.length > 64) s.crossTimesLin.splice(0, s.crossTimesLin.length - 64);
  s.maxAbsTheta = Math.max(s.maxAbsTheta, Math.abs(s.y[0]!));
  if (prev[1]! !== 0 && Math.sign(s.y[1]!) !== Math.sign(prev[1]!)) {
    const fr = hermiteCrossing(prev[1]!, k0[1]!, s.y[1]!, k1[1]!, dt, 0);
    s.peaks.push(Math.abs(prev[0]! + (s.y[0]! - prev[0]!) * fr));
    if (s.peaks.length > 200) s.peaks.splice(0, s.peaks.length - 200);
  }
  if (p.b === 0 && p.kAir === 0 && p.driveA === 0 && s.E0 > 0) {
    s.maxDrift = Math.max(s.maxDrift, Math.abs(energy(p, s.y[0]!, s.y[1]!) - s.E0) / s.E0);
  }
}

/* ------------------------------------------------------------------ analytic */

export const smallAnglePeriod = (p: PendulumParams): number => 2 * Math.PI * Math.sqrt(p.L / p.g);

/** Amplitude implied by energy conservation (undamped). null if the pendulum goes over the top. */
export function amplitude(p: PendulumParams): number | null {
  const th = toRad(p.theta0);
  const om = toRad(p.omega0);
  const c = Math.cos(th) - (p.L * om * om) / (2 * p.g);
  if (c <= -1) return null;
  return Math.acos(c);
}

/** Exact period of the undamped nonlinear pendulum: T = 4√(L/g)·K(sin(θ_max/2)). */
export function exactPeriod(p: PendulumParams): number | null {
  const a = amplitude(p);
  if (a === null) return null;
  return 4 * Math.sqrt(p.L / p.g) * ellipticK(Math.sin(a / 2));
}

export function measuredPeriod(times: number[]): number | null {
  if (times.length < 2) return null;
  return times[times.length - 1]! - times[times.length - 2]!;
}

/* ------------------------------------------------------------------ experiments */

type Ctx = ExperimentContext<PendulumParams, PendulumState>;
interface Obs { L: number; g: number; b: number; drive: number; amp: number; T: number; planet: PendulumPlanet }
function observations(ctx: Ctx): Obs[] {
  const obs: Obs[] = [];
  for (const r of ctx.runs) {
    if (Number.isFinite(r.summary.measuredPeriod)) obs.push({ L: r.params.L, g: r.params.g, b: r.params.b, drive: r.params.driveA, amp: r.summary.amplitudeDeg!, T: r.summary.measuredPeriod!, planet: r.params.planet });
  }
  const T = measuredPeriod(ctx.state.crossTimes);
  if (T !== null) obs.push({ L: ctx.params.L, g: ctx.params.g, b: ctx.params.b, drive: ctx.params.driveA, amp: toDeg(ctx.state.maxAbsTheta), T, planet: ctx.params.planet });
  return obs.filter((o) => o.b === 0 && o.drive === 0);
}

const experiments: GuidedExperiment<PendulumParams, PendulumState>[] = [
  {
    id: 'small-large',
    title: 'Ángulos pequeños y grandes',
    objective: 'Mide el periodo con una amplitud pequeña (≤ 10°) y con una grande (≥ 60°) y compáralos.',
    setup: { L: 1.5, planet: 'earth', g: 9.80665, theta0: 8, omega0: 0, b: 0, driveA: 0, showSmallAngle: true },
    instructions: ['Ejecuta hasta que aparezca el periodo medido y pulsa “Fijar ejecución”.', 'Cambia el ángulo inicial a 60° o más y vuelve a medir.', 'Compara los dos periodos con 2π√(L/g).'],
    hints: ['El péndulo fantasma (ángulo pequeño) sigue la ecuación linealizada θ″ = −(g/L)θ.', 'Con 90° el periodo real es casi un 18 % mayor que el de ángulo pequeño.'],
    explanation:
      'La fórmula T = 2π√(L/g) proviene de aproximar sin θ ≈ θ. Para amplitudes grandes la fuerza recuperadora es menor que la lineal y el péndulo tarda más: el periodo exacto es T = 4√(L/g)·K(sin(θ₀/2)), que crece sin límite al acercarse a 180°.',
    scoreLabel: 'Cociente T(grande)/T(pequeño)',
    scoreBetter: 'max',
    check: (ctx) => {
      const obs = observations(ctx);
      const small = obs.find((o) => o.amp <= 10.5);
      const large = obs.find((o) => o.amp >= 59.5 && small && o.L === small.L && o.g === small.g);
      if (small && large) return { done: true, score: large.T / small.T };
      return { done: false, progress: small ? 'Ya tienes la medida pequeña. Ahora mide con θ₀ ≥ 60° (misma L y g).' : 'Mide primero el periodo con θ₀ ≤ 10°.' };
    },
  },
  {
    id: 'length',
    title: 'Longitud y periodo',
    objective: 'Mide el periodo con dos longitudes, una al menos el doble que la otra, con amplitud pequeña (≤ 15°).',
    setup: { L: 0.5, planet: 'earth', g: 9.80665, theta0: 10, omega0: 0, b: 0, driveA: 0 },
    instructions: ['Mide el periodo con L = 0.5 m y fija la ejecución.', 'Aumenta L (por ejemplo a 2 m) y vuelve a medir.', '¿Se ha duplicado el periodo al duplicar L?'],
    hints: ['T ∝ √L: cuadruplicar L duplica el periodo.'],
    explanation: 'El periodo crece con la raíz cuadrada de la longitud: T = 2π√(L/g). Duplicar L multiplica T por √2 ≈ 1.41; cuadruplicarla lo duplica. Un péndulo más largo recorre un arco mayor con la misma aceleración angular relativa.',
    scoreLabel: 'Cociente de longitudes probado',
    scoreBetter: 'max',
    check: (ctx) => {
      const obs = observations(ctx).filter((o) => o.amp <= 15.5);
      for (const a of obs) for (const b of obs) if (b.g === a.g && b.L / a.L >= 2) return { done: true, score: b.L / a.L };
      return { done: false, progress: `${obs.length} medidas válidas (amplitud ≤ 15°).` };
    },
  },
  {
    id: 'earth-moon',
    title: 'La Tierra frente a la Luna',
    objective: 'Mide el periodo del mismo péndulo en la Tierra y en la Luna.',
    setup: { L: 1, planet: 'earth', g: 9.80665, theta0: 10, omega0: 0, b: 0, driveA: 0 },
    instructions: ['Mide el periodo en la Tierra y fija la ejecución.', 'Cambia el entorno a Luna sin tocar la longitud y vuelve a medir.'],
    hints: ['T ∝ 1/√g.'],
    explanation: 'Con una gravedad unas 6 veces menor, el periodo en la Luna es √6 ≈ 2.46 veces mayor. Un reloj de péndulo terrestre llevado a la Luna atrasaría muchísimo.',
    scoreLabel: 'Cociente T_Luna/T_Tierra',
    scoreBetter: 'max',
    check: (ctx) => {
      const obs = observations(ctx);
      const e = obs.find((o) => o.planet === 'earth');
      const m = obs.find((o) => o.planet === 'moon' && e && o.L === e.L);
      if (e && m) return { done: true, score: m.T / e.T };
      return { done: false, progress: e ? 'Ahora mide en la Luna con la misma longitud.' : 'Mide primero en la Tierra.' };
    },
  },
  {
    id: 'damping',
    title: 'Amortiguamiento y pérdida de energía',
    objective: 'Introduce amortiguamiento y deja oscilar el péndulo hasta que pierda la mitad de su energía.',
    setup: { L: 1.5, planet: 'earth', g: 9.80665, theta0: 40, omega0: 0, b: 0, driveA: 0 },
    instructions: ['Sube el amortiguamiento b (por ejemplo a 0.2 1/s).', 'Ejecuta y observa la gráfica de energía.', 'Espera a que la energía caiga por debajo del 50 %.'],
    hints: ['Para b pequeño, la energía decae aproximadamente como e^(−bt).'],
    explanation: 'El término bθ′ disipa energía a ritmo dE/dt = −b·mL²ω² ≤ 0. Para amortiguamiento débil la amplitud decae como e^(−bt/2) y la energía como e^(−bt); el periodo apenas cambia. Si b supera 2√(g/L) (amortiguamiento crítico) el péndulo ya no oscila.',
    scoreLabel: 'Tiempo hasta perder el 50 %',
    scoreUnit: 's',
    check: (ctx) => {
      if (ctx.params.b <= 0) return { done: false, progress: 'Activa el amortiguamiento (b > 0).' };
      const E = energy(ctx.params, ctx.state.y[0]!, ctx.state.y[1]!);
      const ratio = ctx.state.E0 > 0 ? E / ctx.state.E0 : 1;
      if (ratio < 0.5 && ctx.params.driveA === 0) return { done: true, score: ctx.state.t };
      return { done: false, progress: `Energía actual: ${(ratio * 100).toFixed(0)} % de la inicial.` };
    },
  },
  {
    id: 'analytic',
    title: 'Simulación frente a fórmula',
    objective: 'Mide el periodo con θ₀ ≥ 45° y compáralo con la aproximación de ángulo pequeño y con la solución exacta.',
    setup: { L: 2, planet: 'earth', g: 9.80665, theta0: 45, omega0: 0, b: 0, driveA: 0, showSmallAngle: true },
    instructions: ['Ejecuta hasta obtener el periodo medido.', 'Compara en Mediciones: periodo medido, periodo exacto (integral elíptica) y 2π√(L/g).'],
    hints: ['La diferencia entre el periodo medido y el exacto debería ser minúscula: es el error numérico.'],
    explanation: 'La simulación integra la ecuación no lineal completa; su periodo coincide con el exacto T = 4√(L/g)·K(sin(θ₀/2)) (calculado con la media aritmético-geométrica) hasta el error de medida. La aproximación de ángulo pequeño subestima el periodo: un 4 % a 45° y un 18 % a 90°.',
    scoreLabel: 'Diferencia con 2π√(L/g)',
    scoreUnit: '%',
    scoreBetter: 'max',
    check: (ctx) => {
      const T = measuredPeriod(ctx.state.crossTimes);
      if (Math.abs(ctx.params.theta0) >= 45 && ctx.params.omega0 === 0 && ctx.params.b === 0 && ctx.params.driveA === 0 && T !== null) {
        return { done: true, score: (T / smallAnglePeriod(ctx.params) - 1) * 100 };
      }
      return { done: false, progress: Math.abs(ctx.params.theta0) < 45 ? 'Usa θ₀ ≥ 45° sin amortiguamiento.' : 'Ejecuta hasta completar dos pasos por la vertical hacia la derecha.' };
    },
  },
];

/* ------------------------------------------------------------------ model */

const f = (v: number, d = 3) => texNumber(v, d);

export const pendulumModel: SimulationModel<PendulumParams, PendulumState> = {
  id: 'pendulum',
  version: 1,
  meta: {
    title: 'Péndulo',
    shortTitle: 'Péndulo',
    area: 'Oscilaciones y ondas',
    summary: 'Explora el péndulo no lineal: amplitudes grandes, amortiguamiento, excitación externa y su comparación con la aproximación de ángulo pequeño.',
    difficulty: 'Inicial',
    durationMin: 10,
    objectives: ['Relacionar el periodo con la longitud y la gravedad.', 'Ver los límites de la aproximación de ángulo pequeño.', 'Entender la disipación de energía por amortiguamiento.'],
    accent: '--lab-pendulum',
  },
  groups: [
    { id: 'pendulum', label: 'Péndulo' },
    { id: 'environment', label: 'Entorno' },
    { id: 'drive', label: 'Excitación externa', collapsed: true },
    { id: 'display', label: 'Visualización' },
  ],
  params,
  defaults,
  presets: [
    { id: 'small', label: 'Oscilación pequeña', description: '5°: comportamiento casi armónico.', params: { theta0: 5, omega0: 0, b: 0, driveA: 0, kAir: 0 } },
    { id: 'large', label: 'Gran amplitud', description: '150°: muy lejos de la aproximación lineal.', params: { theta0: 150, omega0: 0, b: 0, driveA: 0, showSmallAngle: true, kAir: 0 } },
    { id: 'damped', label: 'Amortiguado', description: 'b = 0.3 1/s.', params: { theta0: 60, omega0: 0, b: 0.3, driveA: 0, kAir: 0 } },
    { id: 'over', label: 'Da la vuelta', description: 'Velocidad suficiente para girar sobre el pivote.', params: { L: 1, theta0: 0, omega0: 400, b: 0, driveA: 0, kAir: 0 } },
    { id: 'air', label: 'Con aire', description: 'Pelota ligera: el aire frena sobre todo las oscilaciones grandes.', params: { L: 1.5, theta0: 60, omega0: 0, m: 0.06, b: 0, kAir: 0.002, driveA: 0 } },
    { id: 'resonance', label: 'Resonancia', description: 'Excitación cercana a la frecuencia natural.', params: { L: 1, theta0: 0, omega0: 0, b: 0.15, driveA: 0.6, driveW: 3.13, kAir: 0 } },
  ],
  validate(raw) {
    const r = validateScalars<PendulumParams>(raw, params, defaults);
    if (r.params.b > 2 * Math.sqrt(r.params.g / r.params.L)) {
      r.issues.push({ key: 'b', message: 'b supera el amortiguamiento crítico 2√(g/L) (en aproximación lineal): el péndulo no oscilará.', severity: 'corrected' });
    }
    return r;
  },
  applyChange(p, key, value) {
    const next = { ...p, [key]: value } as PendulumParams;
    if (key === 'planet' && value !== 'custom') {
      const pl = PENDULUM_PLANETS[value as Exclude<PendulumPlanet, 'custom'>];
      if (pl) next.g = pl.g;
    }
    if (key === 'g') {
      const match = (Object.keys(PENDULUM_PLANETS) as (keyof typeof PENDULUM_PLANETS)[]).find((k) => Math.abs(PENDULUM_PLANETS[k].g - Number(value)) < 1e-9);
      next.planet = match ?? 'custom';
    }
    return next;
  },
  createState,
  cloneState: (s) => ({ ...s, y: new Float64Array(s.y), crossTimes: s.crossTimes.slice(), crossTimesLin: s.crossTimesLin.slice(), peaks: s.peaks.slice() }),
  step,
  dt: pendulumDt,
  stepQuantum: (p) => Math.max(pendulumDt(p), 0.02 * pendulumSpeed(p)),
  defaultSpeed: pendulumSpeed,
  time: (s) => s.t,
  status: () => ({ finished: false }),
  measurements(s, p) {
    const th = s.y[0]!;
    const om = s.y[1]!;
    const d = derivative(p);
    const out4 = new Float64Array(4);
    d(s.t, s.y, out4);
    const E = energy(p, th, om);
    const T = measuredPeriod(s.crossTimes);
    const TL = measuredPeriod(s.crossTimesLin);
    const exact = exactPeriod(p);
    const rotating = amplitude(p) === null || s.maxAbsTheta > Math.PI;
    const m: Measurement[] = [
      { id: 't', label: 'Tiempo', symbol: 't', value: s.t, unit: 's', precision: 2, level: 'explore', kind: 'live' },
      { id: 'theta', label: 'Ángulo', symbol: 'θ', value: toDeg(wrapAngle(th)), unit: '°', precision: 1, level: 'explore', kind: 'live' },
      { id: 'omega', label: 'Velocidad angular', symbol: 'ω', value: om, unit: 'rad/s', precision: 3, level: 'explore', kind: 'live' },
      { id: 'alpha', label: 'Aceleración angular', symbol: 'α', value: out4[1]!, unit: 'rad/s²', precision: 3, level: 'learn', kind: 'live' },
      { id: 'v', label: 'Rapidez de la masa', symbol: 'v = Lω', value: Math.abs(om) * p.L, unit: 'm/s', precision: 3, level: 'learn', kind: 'live' },
      { id: 'E', label: 'Energía mecánica', symbol: 'E', value: E, unit: 'J', precision: 4, level: 'explore', kind: 'live' },
      { id: 'Eratio', label: 'Energía respecto a la inicial', symbol: 'E/E₀', value: s.E0 > 0 ? E / s.E0 : null, precision: 4, level: 'learn', kind: 'live' },
      { id: 'Tm', label: 'Periodo medido', symbol: 'T_med', value: rotating ? null : T, unit: 's', precision: 4, level: 'explore', kind: 'result', note: rotating ? 'Gira sobre el pivote: no oscila' : T === null ? 'Necesita dos cruces por la vertical' : undefined },
      { id: 'T0', label: 'Ángulo pequeño 2π√(L/g)', symbol: 'T₀', value: smallAnglePeriod(p), unit: 's', precision: 4, level: 'explore', kind: 'predicted' },
      { id: 'Tex', label: 'Periodo exacto (sin rozamiento)', symbol: 'T', value: exact, unit: 's', precision: 4, level: 'learn', kind: 'predicted', note: exact === null ? 'Da la vuelta completa' : undefined },
      { id: 'TL', label: 'Periodo del péndulo lineal (medido)', symbol: 'T_lin', value: TL, unit: 's', precision: 4, level: 'advanced', kind: 'result' },
      ...(p.kAir > 0 ? [
        { id: 'peak', label: 'Amplitud de la última oscilación', symbol: 'θ_max', value: s.peaks.length ? toDeg(s.peaks[s.peaks.length - 1]!) : null, unit: '°', precision: 2, level: 'explore', kind: 'result', note: s.peaks.length ? `${s.peaks.length} puntos de retorno` : undefined } as Measurement,
        { id: 'airLoss', label: 'Pérdida por oscilación (aire, fórmula)', symbol: '(8/3)(kL/m)A²', value: toDeg(airAmplitudeLoss(p, s.peaks.length ? s.peaks[s.peaks.length - 1]! : Math.abs(toRad(p.theta0)))), unit: '°', precision: 3, level: 'learn', kind: 'predicted', note: 'Aproximación de amplitud pequeña' } as Measurement,
      ] : []),
      { id: 'amp', label: 'Amplitud (energía inicial)', symbol: 'θ_max', value: amplitude(p) !== null ? toDeg(amplitude(p)!) : null, unit: '°', precision: 1, level: 'learn', kind: 'predicted' },
    ];
    return m;
  },
  series: [
    { id: 'theta', label: 'θ', unit: 'rad', color: '--sci-angle', sample: (s) => s.y[0]! },
    { id: 'thetaLin', label: 'θ (lineal)', unit: 'rad', color: '--sci-reference', sample: (s) => s.y[2]! },
    { id: 'omega', label: 'ω', unit: 'rad/s', color: '--sci-velocity', sample: (s) => s.y[1]! },
    { id: 'alpha', label: 'α', unit: 'rad/s²', color: '--sci-acceleration', sample: (s, p) => { const o = new Float64Array(4); derivative(p)(s.t, s.y, o); return o[1]!; } },
    { id: 'K', label: 'K', unit: 'J', color: '--sci-kinetic', sample: (s, p) => 0.5 * p.m * p.L * p.L * s.y[1]! * s.y[1]! },
    { id: 'U', label: 'U', unit: 'J', color: '--sci-potential', sample: (s, p) => p.m * p.g * p.L * (1 - Math.cos(s.y[0]!)) },
    { id: 'E', label: 'E', unit: 'J', color: '--sci-energy', sample: (s, p) => energy(p, s.y[0]!, s.y[1]!) },
    { id: 'period', label: 'T medido', unit: 's', color: '--sci-time', sample: (s) => measuredPeriod(s.crossTimes) ?? NaN },
  ],
  charts: [
    { id: 'theta', title: 'Ángulo θ(t)', x: 't', y: ['theta'], level: 'explore', symmetric: true },
    { id: 'theta-cmp', title: 'No lineal frente a ángulo pequeño', x: 't', y: ['theta', 'thetaLin'], level: 'learn', symmetric: true },
    { id: 'omega', title: 'Velocidad angular ω(t)', x: 't', y: ['omega'], level: 'explore', symmetric: true },
    { id: 'alpha', title: 'Aceleración angular α(t)', x: 't', y: ['alpha'], level: 'learn', symmetric: true },
    { id: 'energy', title: 'Energías K, U, E', x: 't', y: ['K', 'U', 'E'], level: 'explore' },
    { id: 'period', title: 'Periodo medido', x: 't', y: ['period'], level: 'learn' },
    { id: 'phase', title: 'Espacio de fases ω(θ)', x: 'theta', y: ['omega'], level: 'advanced' },
  ],
  defaultCharts: ['theta', 'energy'],
  profiles(p) {
    const n = 176;
    const a = new Float64Array(n), r = new Float64Array(n), one = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      a[i] = i;
      r[i] = (4 * ellipticK(Math.sin(toRad(i) / 2))) / (2 * Math.PI);
      one[i] = 1;
    }
    const amp = amplitude(p);
    return [{
      id: 'period-amp', title: 'Periodo frente a amplitud', level: 'learn', xLabel: 'θ_max', xUnit: '°', yUnit: 'T / T₀',
      series: [
        { id: 'exact', label: 'Exacto (no lineal)', color: '--sci-angle', x: a, y: r },
        { id: 'lin', label: 'Ángulo pequeño', color: '--sci-reference', x: a, y: one, dashed: true },
      ],
      markerX: amp !== null ? toDeg(amp) : undefined,
      note: 'La línea vertical marca la amplitud actual.',
    }];
  },
  diagnostics(s, p) {
    const out: Diagnostic[] = [{ id: 'dt', level: 'info', message: `RK4 con Δt = ${formatNumber(pendulumDt(p) * 1000)} ms (${Math.round(smallAnglePeriod(p) / pendulumDt(p))} pasos por periodo).` }];
    if (p.b === 0 && p.kAir === 0 && p.driveA === 0 && s.E0 > 0) {
      const drift = Math.abs(energy(p, s.y[0]!, s.y[1]!) - s.E0) / s.E0;
      out.push({ id: 'drift', level: drift > 1e-4 ? 'warning' : 'info', message: `Conservación de la energía: |ΔE/E₀| = ${drift.toExponential(2)}.` });
    }
    if (Math.abs(p.theta0) > 170 && p.omega0 === 0) out.push({ id: 'near-top', level: 'warning', message: 'Cerca de 180° el equilibrio superior es inestable: el periodo es enorme y muy sensible a las condiciones iniciales.' });
    if (p.driveA > 0) out.push({ id: 'drive', level: 'info', message: 'Con excitación externa la energía no se conserva y el movimiento puede volverse caótico.' });
    return out;
  },
  summarize(s, p) {
    const T = measuredPeriod(s.crossTimes);
    return {
      measuredPeriod: T ?? NaN,
      amplitudeDeg: toDeg(s.maxAbsTheta),
      energyRatio: s.E0 > 0 ? energy(p, s.y[0]!, s.y[1]!) / s.E0 : 1,
      smallAnglePeriod: smallAnglePeriod(p),
      exactPeriod: exactPeriod(p) ?? NaN,
    };
  },
  summaryLabels: { amplitudeDeg: { label: 'Amplitud', unit: '°' }, measuredPeriod: { label: 'T medido', unit: 's' }, exactPeriod: { label: 'T exacto', unit: 's' }, energyRatio: { label: 'E/E₀' } },
  experiments,
  learning: {
    intro: 'Un péndulo simple es una masa puntual colgada de un hilo sin masa. Para oscilaciones pequeñas se comporta como un oscilador armónico; para amplitudes grandes, su ecuación es no lineal y el periodo depende de la amplitud.',
    concepts: [
      { title: 'Fuerza recuperadora', body: 'La componente tangencial del peso, −mg sin θ, empuja la masa hacia el equilibrio. Para θ pequeño, sin θ ≈ θ y la ecuación se vuelve lineal.' },
      { title: 'Isocronía (aproximada)', body: 'En la aproximación lineal el periodo no depende de la amplitud. En el péndulo real sí: a 90° es un 18 % mayor.' },
      { title: 'La masa no importa', body: 'La masa aparece en la fuerza y en la inercia y se cancela: dos péndulos de igual longitud y distinta masa oscilan igual. Sí importa para la energía y en modelos con rozamiento real que no escale con m.' },
      { title: 'Amortiguamiento', body: 'El término bθ′ representa un rozamiento viscoso. Disipa energía: la amplitud decae exponencialmente.' },
    ],
    equations: [
      { id: 'eq', title: 'Ecuación del movimiento', tex: '\\ddot\\theta + b\\,\\dot\\theta + \\frac{g}{L}\\sin\\theta = A\\cos(\\omega_d t)', level: 'explore', description: 'Con b = 0 y A = 0 es el péndulo simple ideal.' },
      { id: 't0', title: 'Aproximación de ángulo pequeño', tex: 'T_0 = 2\\pi\\sqrt{\\frac{L}{g}}', level: 'explore', live: (p) => `T_0 = 2\\pi\\sqrt{\\frac{${f(p.L, 2)}}{${f(p.g, 2)}}} = ${f(smallAnglePeriod(p), 4)}\\,\\mathrm{s}` },
      { id: 'texact', title: 'Periodo exacto', tex: 'T = 4\\sqrt{\\frac{L}{g}}\\;K\\!\\left(\\sin\\frac{\\theta_{max}}{2}\\right)', level: 'learn', description: 'K es la integral elíptica completa de primera especie.', live: (p) => { const T = exactPeriod(p); return T === null ? '\\text{El péndulo da vueltas completas}' : `T = ${f(T, 4)}\\,\\mathrm{s}\\;(${f((T / smallAnglePeriod(p) - 1) * 100, 2)}\\%\\text{ sobre }T_0)`; } },
      { id: 'energy', title: 'Energía mecánica', tex: 'E = \\tfrac12 mL^2\\dot\\theta^2 + mgL(1-\\cos\\theta)', level: 'learn', live: (p, s) => `E = ${f(energy(p, s.y[0]!, s.y[1]!), 4)}\\,\\mathrm{J}` },
      { id: 'diss', title: 'Disipación', tex: '\\frac{dE}{dt} = -b\\,mL^2\\dot\\theta^2 \\le 0', level: 'advanced' },
      { id: 'agm', title: 'Cálculo de K (media aritmético-geométrica)', tex: 'K(k) = \\frac{\\pi}{2\\,\\mathrm{AGM}(1, \\sqrt{1-k^2})}', level: 'advanced' },
    ],
    variables: [
      { symbol: '\\theta', meaning: 'Ángulo respecto a la vertical (positivo a la derecha)', unit: 'rad' },
      { symbol: 'L', meaning: 'Longitud del hilo', unit: 'm' },
      { symbol: 'g', meaning: 'Gravedad', unit: 'm/s²' },
      { symbol: 'b', meaning: 'Coeficiente de amortiguamiento (par viscoso / mL²)', unit: '1/s' },
      { symbol: 'A,\\ \\omega_d', meaning: 'Amplitud y frecuencia de la excitación (aceleración angular)', unit: 'rad/s², rad/s' },
      { symbol: 'm', meaning: 'Masa (solo afecta a la energía)', unit: 'kg' },
    ],
    questions: [
      { id: 'q1', prompt: 'Si cuadruplicas la longitud de un péndulo, su periodo (ángulo pequeño)…', options: ['Se cuadruplica', 'Se duplica', 'No cambia', 'Se reduce a la mitad'], correct: 1, feedback: 'T ∝ √L, así que √4 = 2.' },
      { id: 'q2', prompt: 'Un péndulo con el doble de masa (misma L)…', options: ['Oscila más rápido', 'Oscila más lento', 'Tiene el mismo periodo', 'No oscila'], correct: 2, feedback: 'La masa se cancela en la ecuación del péndulo simple.' },
      { id: 'q3', prompt: 'Al aumentar la amplitud a 90°, el periodo real comparado con 2π√(L/g) es…', options: ['Menor', 'Igual', 'Mayor', 'Cero'], correct: 2, feedback: 'sin θ < θ: la fuerza recuperadora es menor que la lineal y el péndulo tarda más (≈18 % a 90°).' },
    ],
    assumptions: ['Hilo inextensible y sin masa; masa puntual.', 'Pivote sin rozamiento salvo el término viscoso bθ′.', 'Gravedad uniforme; resistencia del aire opcional, cuadrática (F = k v²).', 'El movimiento está en un plano.'],
    limitations: ['Un hilo real se destensa si la masa pasa por encima del pivote con poca velocidad; aquí se modela como una barra rígida sin masa.', 'El rozamiento real suele combinar términos viscosos y secos (de Coulomb).', 'Con excitación fuerte el sistema puede ser caótico: pequeñas diferencias iniciales crecen rápidamente.'],
    numerics: [
      { title: 'Integrador', body: 'RK4 con paso fijo de ≤ 1 ms (al menos 4000 pasos por periodo). La conservación de la energía se comprueba en el panel de diagnóstico.' },
      { title: 'Periodo medido', body: 'Se detectan los cruces de θ = 0 en sentido positivo y su instante exacto se localiza con interpolación de Hermite; el periodo es la diferencia entre cruces consecutivos.' },
      { title: 'Referencia exacta', body: 'El periodo exacto sin rozamiento se calcula con la integral elíptica K mediante la media aritmético-geométrica (convergencia cuadrática).' },
    ],
  },
};
