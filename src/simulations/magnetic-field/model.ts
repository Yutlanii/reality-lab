import { formatNumber, texNumber } from '../../utilities/format';
/**
 * Charged particle in uniform magnetic (and optional electric) fields:
 *
 *   m dv/dt = q (E + v × B),   B = B ẑ,  E = E ŷ
 *
 * Integrated with the Boris pusher (the standard method in plasma physics).
 * The magnetic rotation uses tan(ω_c Δt/2), which makes the gyration exact for
 * any step: the speed is conserved to round-off and the period is exact.
 */
import type { Diagnostic, ExperimentContext, GuidedExperiment, Measurement, ParamSpec, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

export const E_CHARGE = 1.602176634e-19; // C
export const U_MASS = 1.66053906660e-27; // kg
export const C_LIGHT = 299792458;

export type ParticleKind = 'proton' | 'electron' | 'alpha' | 'custom';
export const PARTICLES: Record<Exclude<ParticleKind, 'custom'>, { label: string; qE: number; mU: number }> = {
  proton: { label: 'Protón', qE: 1, mU: 1.007276466621 },
  electron: { label: 'Electrón', qE: -1, mU: 5.48579909065e-4 },
  alpha: { label: 'Partícula alfa', qE: 2, mU: 4.001506179127 },
};

export interface MagneticParams {
  particle: ParticleKind;
  qE: number; // charge in units of e
  mU: number; // mass in atomic mass units
  v: number; // m/s
  angle: number; // degrees between v and B
  B: number; // T
  E: number; // V/m (along +y)
  showVelocity: boolean;
  showForce: boolean;
}

const defaults: MagneticParams = { particle: 'proton', qE: 1, mU: 1.007276466621, v: 1e6, angle: 90, B: 0.1, E: 0, showVelocity: true, showForce: true };

const params: ParamSpec[] = [
  {
    kind: 'select', key: 'particle', label: 'Partícula', group: 'particle', level: 'explore',
    options: [
      { value: 'proton', label: 'Protón (+e, 1 u)' },
      { value: 'electron', label: 'Electrón (−e, 1/1836 u)' },
      { value: 'alpha', label: 'Partícula alfa (+2e, 4 u)' },
      { value: 'custom', label: 'Personalizada' },
    ],
  },
  { kind: 'number', key: 'v', label: 'Velocidad', symbol: 'v', unit: 'm/s', min: 1000, max: 3e7, limits: [1e-3, 2.99e8], step: 1000, scale: 'log', precision: 0, group: 'particle', level: 'explore' },
  { kind: 'number', key: 'B', label: 'Campo magnético', symbol: 'B', unit: 'T', min: 0.001, max: 5, limits: [1e-9, 1e6], step: 0.001, scale: 'log', precision: 3, group: 'fields', level: 'explore', description: 'Perpendicular a la pantalla, hacia fuera (puntos ⊙).' },
  { kind: 'number', key: 'angle', label: 'Ángulo entre v y B', symbol: 'α', unit: '°', min: 0, max: 90, step: 1, precision: 0, group: 'particle', level: 'learn', description: 'Con 90° la trayectoria es una circunferencia; con menos, una hélice (mírala en 3D).' },
  { kind: 'number', key: 'E', label: 'Campo eléctrico (hacia arriba)', symbol: 'E', unit: 'V/m', min: 0, max: 3e6, limits: [0, 1e13], step: 100, precision: 0, group: 'fields', level: 'learn', description: 'Campos cruzados: con E = vB la partícula pasa recta (selector de velocidades).' },
  { kind: 'number', key: 'qE', label: 'Carga', symbol: 'q', unit: 'e', min: -10, max: 10, limits: [-1e3, 1e3], step: 1, precision: 0, group: 'particle', level: 'advanced' },
  { kind: 'number', key: 'mU', label: 'Masa', symbol: 'm', unit: 'u', min: 0.0005, max: 250, limits: [1e-4, 1e12], step: 0.0001, scale: 'log', precision: 4, group: 'particle', level: 'advanced' },
  { kind: 'boolean', key: 'showVelocity', label: 'Vector velocidad', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showForce', label: 'Fuerza magnética', group: 'display', level: 'explore', resets: false },
];

/* ------------------------------------------------------------------ physics */

export interface MagneticState {
  t: number;
  r: Float64Array; // x, y, z (m)
  u: Float64Array; // vx, vy, vz (m/s)
  /** Unwrapped angle of the perpendicular velocity (rad). */
  phase: number;
  revTimes: number[];
  ymin: number; ymax: number;
  done: boolean;
}

export const charge = (p: MagneticParams): number => p.qE * E_CHARGE;
export const mass = (p: MagneticParams): number => p.mU * U_MASS;
/** Signed cyclotron angular frequency qB/m (rad/s). */
export const cyclotronOmega = (p: MagneticParams): number => (charge(p) * p.B) / mass(p);
export const cyclotronPeriod = (p: MagneticParams): number => (2 * Math.PI) / Math.abs(cyclotronOmega(p));
export const vPerp = (p: MagneticParams): number => p.v * Math.sin((p.angle * Math.PI) / 180);
export const vPar = (p: MagneticParams): number => p.v * Math.cos((p.angle * Math.PI) / 180);
export const gyroRadius = (p: MagneticParams): number => (mass(p) * vPerp(p)) / Math.abs(charge(p) * p.B);
export const pitch = (p: MagneticParams): number => vPar(p) * cyclotronPeriod(p);
export const driftSpeed = (p: MagneticParams): number => p.E / p.B;

export function createState(p: MagneticParams): MagneticState {
  // Starts at the origin moving along +x (perpendicular part) and +z (parallel part).
  return { t: 0, r: new Float64Array(3), u: Float64Array.of(vPerp(p), 0, vPar(p)), phase: 0, revTimes: [], ymin: 0, ymax: 0, done: false };
}

const vm = new Float64Array(3), vp = new Float64Array(3);

export function step(s: MagneticState, p: MagneticParams, dt: number): void {
  if (s.done) return;
  const qm = charge(p) / mass(p);
  const half = 0.5 * dt;
  // Exact magnetic rotation about z by −ω_c Δt.
  const t = Math.tan(qm * p.B * half);
  // Half electric kick (E along y), scaled by the same tan(θ/2)/(θ/2) factor so
  // the E × B drift is exact too (for uniform fields the motion is then exact).
  const kick = p.B !== 0 ? (p.E * t) / p.B : qm * p.E * half;
  vm[0] = s.u[0]!; vm[1] = s.u[1]! + kick; vm[2] = s.u[2]!;
  const sf = (2 * t) / (1 + t * t);
  // v' = v⁻ + v⁻ × t (t along z): (vy t, −vx t, 0)
  vp[0] = vm[0]! + vm[1]! * t;
  vp[1] = vm[1]! - vm[0]! * t;
  const nx = vm[0]! + vp[1]! * sf;
  const ny = vm[1]! - vp[0]! * sf;
  const oldAngle = Math.atan2(s.u[1]!, s.u[0]!);
  s.u[0] = nx;
  s.u[1] = ny + kick;
  s.u[2] = vm[2]!;
  s.r[0] = s.r[0]! + s.u[0] * dt;
  s.r[1] = s.r[1]! + s.u[1] * dt;
  s.r[2] = s.r[2]! + s.u[2]! * dt;
  s.t += dt;
  // Track revolutions by unwrapping the direction of the perpendicular velocity.
  let dAng = Math.atan2(s.u[1], s.u[0]) - oldAngle;
  if (dAng > Math.PI) dAng -= 2 * Math.PI;
  if (dAng < -Math.PI) dAng += 2 * Math.PI;
  const before = Math.floor(Math.abs(s.phase) / (2 * Math.PI));
  s.phase += dAng;
  const after = Math.floor(Math.abs(s.phase) / (2 * Math.PI));
  if (after > before) {
    // Interpolate the exact instant at which |phase| crossed the multiple of 2π.
    const target = after * 2 * Math.PI;
    const frac = Math.abs(dAng) > 0 ? (target - (Math.abs(s.phase) - Math.abs(dAng))) / Math.abs(dAng) : 1;
    s.revTimes.push(s.t - dt + frac * dt);
  }
  if (s.revTimes.length === 0) {
    s.ymin = Math.min(s.ymin, s.r[1]);
    s.ymax = Math.max(s.ymax, s.r[1]);
  }
  if (s.t >= 4 * cyclotronPeriod(p) - 1e-12 * cyclotronPeriod(p)) s.done = true;
}

export function measuredPeriod(s: MagneticState): number | null {
  return s.revTimes.length >= 1 ? (s.revTimes.length >= 2 ? s.revTimes[1]! - s.revTimes[0]! : s.revTimes[0]!) : null;
}
/** Radius from the vertical extent of the first revolution (only meaningful with E = 0). */
export function measuredRadius(s: MagneticState, p: MagneticParams): number | null {
  if (s.revTimes.length === 0 || p.E !== 0) return null;
  return (s.ymax - s.ymin) / 2;
}

/* ------------------------------------------------------------------ experiments */

type Ctx = ExperimentContext<MagneticParams, MagneticState>;
interface Obs { particle: string; v: number; B: number; r: number; T: number; sense: number }
function observations(ctx: Ctx): Obs[] {
  const out: Obs[] = [];
  for (const r of ctx.runs) if (r.params.E === 0 && r.params.angle === 90 && Number.isFinite(r.summary.radius)) out.push({ particle: r.params.particle, v: r.params.v, B: r.params.B, r: r.summary.radius!, T: r.summary.period!, sense: r.summary.sense! });
  const p = ctx.params, s = ctx.state;
  const R = measuredRadius(s, p), T = measuredPeriod(s);
  if (R !== null && T !== null && p.angle === 90) out.push({ particle: p.particle, v: p.v, B: p.B, r: R, T, sense: Math.sign(cyclotronOmega(p)) });
  return out;
}

const experiments: GuidedExperiment<MagneticParams, MagneticState>[] = [
  {
    id: 'radius-speed',
    title: 'Más rápido, círculo más grande',
    objective: 'Mide el radio de la órbita de un protón con una velocidad y con otra al menos el doble (mismo B).',
    setup: { particle: 'proton', qE: 1, mU: 1.007276466621, v: 1e6, angle: 90, B: 0.1, E: 0 },
    instructions: ['Ejecuta hasta completar una vuelta: el radio medido aparece en Datos.', 'Fija la ejecución o deja que termine.', 'Duplica la velocidad y vuelve a medir.'],
    hints: ['r = mv/(qB): el radio es proporcional a la velocidad.'],
    explanation: 'La fuerza magnética qvB hace de fuerza centrípeta mv²/r, así que r = mv/(qB). Con el doble de velocidad, el doble de radio. Así funcionan los espectrómetros de masas: partículas con distinto m/q curvan distinto.',
    scoreLabel: 'Cociente de radios',
    scoreBetter: 'max',
    check: (ctx) => {
      const o = observations(ctx).filter((x) => x.particle === 'proton');
      for (const a of o) for (const b of o) if (a.B === b.B && b.v >= 2 * a.v) return { done: true, score: b.r / a.r };
      return { done: false, progress: o.length ? 'Ahora con al menos el doble de velocidad.' : 'Completa una vuelta con la primera velocidad.' };
    },
  },
  {
    id: 'period-speed',
    title: 'El periodo no depende de la velocidad',
    objective: 'Mide el tiempo de una vuelta con dos velocidades muy distintas (una al menos 3 veces la otra).',
    setup: { particle: 'proton', qE: 1, mU: 1.007276466621, v: 5e5, angle: 90, B: 0.1, E: 0 },
    instructions: ['Completa una vuelta y fija la ejecución.', 'Triplica la velocidad y mide otra vuelta.', 'Compara los periodos.'],
    hints: ['Una partícula más rápida recorre un círculo más grande…'],
    explanation: 'T = 2πr/v = 2πm/(qB): el radio crece con v, pero la longitud del círculo y la velocidad crecen igual, así que el tiempo por vuelta no cambia. Es el principio del ciclotrón: se puede acelerar la partícula con un campo eléctrico que alterna siempre a la misma frecuencia.',
    scoreLabel: 'Diferencia de periodos',
    scoreUnit: '%',
    scoreBetter: 'min',
    check: (ctx) => {
      const o = observations(ctx);
      for (const a of o) for (const b of o) if (a.particle === b.particle && a.B === b.B && b.v >= 3 * a.v) return { done: true, score: (Math.abs(b.T - a.T) / a.T) * 100 };
      return { done: false, progress: o.length ? 'Ahora con al menos el triple de velocidad.' : 'Completa una vuelta.' };
    },
  },
  {
    id: 'electron-proton',
    title: 'Electrón frente a protón',
    objective: 'Lanza un protón y un electrón con la misma velocidad en el mismo campo. Compara el sentido de giro y el radio.',
    setup: { particle: 'proton', qE: 1, mU: 1.007276466621, v: 1e6, angle: 90, B: 0.1, E: 0 },
    instructions: ['Completa una vuelta con el protón y fija la ejecución.', 'Cambia a electrón y ejecuta otra vez.'],
    hints: ['Cargas opuestas sienten fuerzas opuestas.', 'El electrón tiene 1836 veces menos masa.'],
    explanation: 'El electrón gira en sentido contrario (carga negativa) y en un círculo 1836 veces más pequeño (r = mv/(|q|B) con la misma |q| y mucha menos masa). Así se distinguen partículas en las cámaras de burbujas: por el sentido y la curvatura de su traza.',
    scoreLabel: 'r(protón) / r(electrón)',
    scoreBetter: 'max',
    check: (ctx) => {
      const o = observations(ctx);
      const pr = o.find((x) => x.particle === 'proton');
      const el = o.find((x) => x.particle === 'electron' && pr && x.v === pr.v && x.B === pr.B);
      if (pr && el) return { done: true, score: pr.r / el.r };
      return { done: false, progress: pr ? 'Ahora con el electrón (misma v y B).' : 'Mide primero la vuelta del protón.' };
    },
  },
  {
    id: 'selector',
    title: 'Selector de velocidades',
    objective: 'Añade un campo eléctrico para que el protón atraviese los campos en línea recta (±1 %).',
    setup: { particle: 'proton', qE: 1, mU: 1.007276466621, v: 1e6, angle: 90, B: 0.1, E: 0 },
    instructions: ['Sube el campo eléctrico E (hacia arriba).', 'Busca el valor con el que la trayectoria es recta.', 'Ejecuta para comprobarlo.'],
    hints: ['La fuerza eléctrica qE debe compensar a la magnética qvB.', 'E = vB.'],
    explanation: 'Con E = vB las fuerzas eléctrica y magnética se anulan y solo pasan rectas las partículas con v = E/B, sea cual sea su masa o su carga. Es el filtro de velocidades de los espectrómetros de masas.',
    scoreLabel: 'E / (vB)',
    check: (ctx) => {
      const p = ctx.params;
      const ratio = p.E / (p.v * p.B);
      if (p.angle === 90 && Math.abs(ratio - 1) <= 0.01 && ctx.state.t >= 0.5 * cyclotronPeriod(p)) return { done: true, score: ratio };
      return { done: false, progress: p.E === 0 ? 'Añade un campo eléctrico.' : `E es el ${(ratio * 100).toFixed(1)} % de vB.` };
    },
  },
];

/* ------------------------------------------------------------------ model */

const f = (v: number, d = 3) => texNumber(v, Math.max(0, d - 1 - Math.floor(Math.log10(Math.abs(v) || 1))));

export const magneticModel: SimulationModel<MagneticParams, MagneticState> = {
  id: 'magnetic-field',
  version: 1,
  meta: {
    title: 'Campo magnético',
    shortTitle: 'Campo magnético',
    area: 'Electromagnetismo',
    summary: 'Una carga en un campo magnético: fuerza de Lorentz, órbitas circulares, hélices, ciclotrón y selector de velocidades.',
    difficulty: 'Intermedio',
    durationMin: 12,
    objectives: ['Aplicar la fuerza de Lorentz F = qv × B.', 'Calcular el radio y el periodo de la órbita.', 'Entender el selector de velocidades.'],
    accent: '--lab-magnetic',
  },
  groups: [{ id: 'particle', label: 'Partícula' }, { id: 'fields', label: 'Campos' }, { id: 'display', label: 'Visualización' }],
  params,
  defaults,
  presets: [
    { id: 'proton', label: 'Protón', params: { particle: 'proton', qE: 1, mU: PARTICLES.proton.mU, v: 1e6, B: 0.1, E: 0, angle: 90 } },
    { id: 'electron', label: 'Electrón', params: { particle: 'electron', qE: -1, mU: PARTICLES.electron.mU, v: 1e6, B: 0.001, E: 0, angle: 90 } },
    { id: 'helix', label: 'Hélice', description: 'Velocidad inclinada respecto a B: ábrela en 3D.', params: { angle: 60, E: 0 } },
    { id: 'selector', label: 'Selector de velocidades', description: 'E = vB: pasa recto.', params: { particle: 'proton', qE: 1, mU: PARTICLES.proton.mU, v: 1e6, B: 0.1, E: 1e5, angle: 90 } },
    { id: 'drift', label: 'Deriva E × B', description: 'Campos cruzados con E < vB.', params: { particle: 'proton', qE: 1, mU: PARTICLES.proton.mU, v: 1e6, B: 0.1, E: 4e4, angle: 90 } },
  ],
  validate(raw) {
    const r = validateScalars<MagneticParams>(raw, params, defaults);
    if (r.params.qE === 0) {
      r.issues.push({ key: 'qE', message: 'Una partícula sin carga no siente el campo magnético: se ha puesto q = +1e.', severity: 'corrected' });
      r.params.qE = 1;
    }
    return r;
  },
  applyChange(p, key, value) {
    const next = { ...p, [key]: value } as MagneticParams;
    if (key === 'particle' && value !== 'custom') {
      const pt = PARTICLES[value as Exclude<ParticleKind, 'custom'>];
      if (pt) { next.qE = pt.qE; next.mU = pt.mU; }
    }
    if (key === 'qE' || key === 'mU') {
      const match = (Object.keys(PARTICLES) as (keyof typeof PARTICLES)[]).find((k) => PARTICLES[k].qE === next.qE && Math.abs(PARTICLES[k].mU - next.mU) < 1e-12);
      next.particle = match ?? 'custom';
    }
    return next;
  },
  inactiveParams: (p) => (p.particle === 'custom' ? [] : ['qE', 'mU']),
  createState,
  cloneState: (s) => ({ ...s, r: s.r.slice(), u: s.u.slice(), revTimes: s.revTimes.slice() }),
  step,
  dt: (p) => cyclotronPeriod(p) / 720,
  stepQuantum: (p) => cyclotronPeriod(p) / 36,
  defaultSpeed: (p) => cyclotronPeriod(p) / 3,
  time: (s) => s.t,
  status: (s, p) => {
    if (!s.done) return { finished: false };
    const R = measuredRadius(s, p), T = measuredPeriod(s);
    return { finished: true, outcome: R !== null && T !== null ? `4 vueltas: r = ${formatNumber(R)} m, T = ${formatNumber(T)} s` : `Terminado tras 4 periodos ciclotrónicos` };
  },
  measurements(s, p) {
    const speed = Math.hypot(s.u[0]!, s.u[1]!, s.u[2]!);
    const R = measuredRadius(s, p), T = measuredPeriod(s);
    const F = Math.abs(charge(p)) * Math.hypot(s.u[0]!, s.u[1]!) * p.B;
    const m: Measurement[] = [
      { id: 't', label: 'Tiempo', symbol: 't', value: s.t, unit: 's', precision: 4, level: 'explore', kind: 'live' },
      { id: 'speed', label: 'Rapidez', symbol: '|v|', value: speed, unit: 'm/s', precision: 0, level: 'explore', kind: 'live' },
      { id: 'F', label: 'Fuerza magnética', symbol: 'qvB', value: F, unit: 'N', precision: 4, level: 'explore', kind: 'live' },
      { id: 'turns', label: 'Vueltas', symbol: 'n', value: s.revTimes.length, precision: 0, level: 'explore', kind: 'live' },
      { id: 'r', label: 'Radio medido', symbol: 'r_med', value: R, unit: 'm', precision: 5, level: 'explore', kind: 'result', note: p.E !== 0 ? 'Con E ≠ 0 la trayectoria no es un círculo' : R === null ? 'Completa una vuelta' : undefined },
      { id: 'T', label: 'Periodo medido', symbol: 'T_med', value: T, unit: 's', precision: 5, level: 'explore', kind: 'result' },
      { id: 'rp', label: 'Radio r = mv⊥/(|q|B)', symbol: 'r', value: gyroRadius(p), unit: 'm', precision: 5, level: 'explore', kind: 'predicted' },
      { id: 'Tp', label: 'Periodo T = 2πm/(|q|B)', symbol: 'T', value: cyclotronPeriod(p), unit: 's', precision: 5, level: 'explore', kind: 'predicted' },
      { id: 'fc', label: 'Frecuencia ciclotrónica', symbol: 'f', value: 1 / cyclotronPeriod(p), unit: 'Hz', precision: 4, level: 'learn', kind: 'predicted' },
      { id: 'pitch', label: 'Paso de la hélice', symbol: 'v∥T', value: p.angle < 90 ? pitch(p) : null, unit: 'm', precision: 4, level: 'learn', kind: 'predicted', note: p.angle >= 90 ? 'Solo con α < 90°' : undefined },
      { id: 'vd', label: 'Velocidad de deriva E/B', symbol: 'v_d', value: p.E > 0 ? driftSpeed(p) : null, unit: 'm/s', precision: 4, level: 'learn', kind: 'predicted' },
      { id: 'beta', label: 'Fracción de la velocidad de la luz', symbol: 'v/c', value: p.v / C_LIGHT, precision: 4, level: 'advanced', kind: 'predicted' },
    ];
    return m;
  },
  series: [
    { id: 'x', label: 'x', unit: 'm', color: '--sci-position', sample: (s) => s.r[0]! },
    { id: 'y', label: 'y', unit: 'm', color: '--sci-position-x', sample: (s) => s.r[1]! },
    { id: 'z', label: 'z', unit: 'm', color: '--sci-angle', sample: (s) => s.r[2]! },
    { id: 'vx', label: 'v_x', unit: 'm/s', color: '--sci-velocity', sample: (s) => s.u[0]! },
    { id: 'vy', label: 'v_y', unit: 'm/s', color: '--sci-velocity-x', sample: (s) => s.u[1]! },
    { id: 'speed', label: '|v|', unit: 'm/s', color: '--sci-speed', sample: (s) => Math.hypot(s.u[0]!, s.u[1]!, s.u[2]!) },
  ],
  charts: [
    { id: 'v', title: 'Componentes de la velocidad', x: 't', y: ['vx', 'vy'], level: 'explore', symmetric: true },
    { id: 'speed', title: 'Rapidez |v| (constante con E = 0)', x: 't', y: ['speed'], level: 'learn' },
    { id: 'xy', title: 'Trayectoria y(x)', x: 'x', y: ['y'], level: 'learn' },
    { id: 'pos', title: 'Posición', x: 't', y: ['x', 'y', 'z'], level: 'advanced' },
  ],
  defaultCharts: ['v', 'speed'],
  diagnostics(s, p) {
    const out: Diagnostic[] = [{ id: 'boris', level: 'info', message: `Método de Boris con rotación exacta, ${Math.round(cyclotronPeriod(p) / (cyclotronPeriod(p) / 720))} pasos por vuelta.` }];
    if (p.E === 0) {
      const sp = Math.hypot(s.u[0]!, s.u[1]!, s.u[2]!);
      out.push({ id: 'speed', level: Math.abs(sp - p.v) / p.v > 1e-9 ? 'warning' : 'info', message: `Conservación de la rapidez: |Δv/v| = ${(Math.abs(sp - p.v) / p.v).toExponential(2)}.` });
    }
    if (p.v > 0.1 * C_LIGHT) out.push({ id: 'rel', level: 'warning', message: `v = ${(p.v / C_LIGHT).toFixed(2)}c: a esta velocidad los efectos relativistas ya no son despreciables (el modelo es clásico).` });
    return out;
  },
  summarize: (s, p) => ({ radius: measuredRadius(s, p) ?? NaN, period: measuredPeriod(s) ?? NaN, sense: Math.sign(cyclotronOmega(p)), v: p.v }),
  summaryLabels: { radius: { label: 'Radio', unit: 'm' }, period: { label: 'Periodo', unit: 's' } },
  experiments,
  learning: {
    intro: 'Un campo magnético no empuja a las cargas en reposo ni en la dirección en que se mueven: las desvía de lado. Por eso una partícula cargada describe círculos (o hélices) sin ganar ni perder velocidad. Es la física de los ciclotrones, los espectrómetros de masas y las auroras.',
    concepts: [
      { title: 'Fuerza de Lorentz', body: 'F = q(E + v × B). La parte magnética es perpendicular a la velocidad y al campo: cambia la dirección del movimiento, no la rapidez, y no realiza trabajo.' },
      { title: 'Órbita circular', body: 'Si v es perpendicular a B, la fuerza qvB actúa como fuerza centrípeta: r = mv/(qB).' },
      { title: 'Frecuencia ciclotrónica', body: 'T = 2πm/(qB) no depende de la velocidad: todas las partículas iguales tardan lo mismo en dar una vuelta.' },
      { title: 'Hélices y campos cruzados', body: 'La componente de la velocidad paralela a B no cambia: la trayectoria es una hélice. Con un campo eléctrico perpendicular, la órbita deriva con velocidad E/B.' },
    ],
    equations: [
      { id: 'lorentz', title: 'Fuerza de Lorentz', tex: '\\vec F = q\\,(\\vec E + \\vec v\\times\\vec B)', level: 'explore' },
      { id: 'r', title: 'Radio de la órbita', tex: 'qvB = \\frac{mv^2}{r} \\;\\Rightarrow\\; r = \\frac{mv}{|q|B}', level: 'explore', live: (p) => `r = \\frac{${f(mass(p), 4)}\\cdot ${f(vPerp(p), 4)}}{${f(Math.abs(charge(p)), 4)}\\cdot ${f(p.B, 3)}} = ${f(gyroRadius(p), 4)}\\,\\mathrm{m}` },
      { id: 'T', title: 'Periodo (ciclotrón)', tex: 'T = \\frac{2\\pi m}{|q|B}', level: 'explore', live: (p) => `T = ${f(cyclotronPeriod(p), 4)}\\,\\mathrm{s}` },
      { id: 'pitch', title: 'Paso de la hélice', tex: 'p = v_{\\parallel}\\,T = v\\cos\\alpha\\,\\frac{2\\pi m}{|q|B}', level: 'learn' },
      { id: 'selector', title: 'Selector de velocidades', tex: 'qE = qvB \\;\\Rightarrow\\; v = \\frac{E}{B}', level: 'learn', live: (p) => `vB = ${f(p.v * p.B, 4)}\\,\\mathrm{V/m}` },
    ],
    variables: [
      { symbol: 'q', meaning: 'Carga de la partícula (e = 1.602·10⁻¹⁹ C)', unit: 'C' },
      { symbol: 'm', meaning: 'Masa (u = 1.661·10⁻²⁷ kg)', unit: 'kg' },
      { symbol: '\\vec B', meaning: 'Campo magnético (hacia fuera de la pantalla, eje z)', unit: 'T' },
      { symbol: '\\vec E', meaning: 'Campo eléctrico (hacia arriba, eje y)', unit: 'V/m' },
      { symbol: '\\alpha', meaning: 'Ángulo entre la velocidad y el campo B', unit: '°' },
    ],
    questions: [
      { id: 'q1', prompt: 'Un campo magnético, ¿cambia la rapidez de una carga?', options: ['Sí, la aumenta', 'Sí, la reduce', 'No, solo cambia su dirección'], correct: 2, feedback: 'La fuerza magnética es siempre perpendicular a la velocidad: no hace trabajo.' },
      { id: 'q2', prompt: 'Si duplicas el campo B, el radio de la órbita…', options: ['Se duplica', 'Se reduce a la mitad', 'No cambia'], correct: 1, feedback: 'r = mv/(qB).' },
      { id: 'q3', prompt: 'Una carga se mueve paralela al campo magnético. La fuerza magnética es…', options: ['Máxima', 'Cero', 'Igual a qvB'], correct: 1, feedback: 'v × B = 0 si son paralelos.' },
    ],
    assumptions: ['Campos uniformes y constantes; B a lo largo del eje z y E a lo largo del eje y.', 'Mecánica clásica (no relativista).', 'Se desprecia la radiación de la carga acelerada y la gravedad.'],
    limitations: ['A velocidades cercanas a la de la luz el radio real es γ veces mayor.', 'Una carga acelerada radia energía (radiación ciclotrón), sobre todo los electrones.'],
    numerics: [{ title: 'Método de Boris', body: 'El estándar en física de plasmas. Separa la aceleración eléctrica en dos medios pasos y aplica la rotación magnética exacta (con tan(ω_cΔt/2)), de modo que la rapidez se conserva y el periodo es exacto sea cual sea el paso. Los impulsos eléctricos se corrigen con el mismo factor para que la deriva E/B también sea exacta.' }],
  },
};
