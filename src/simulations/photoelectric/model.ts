import { formatNumber, texNumber } from '../../utilities/format';
/**
 * Photoelectric effect (Einstein, 1905).
 *
 * Light of wavelength λ hits a metal plate (cathode). Each photon carries
 * E = hc/λ; if E exceeds the work function φ an electron may leave with a
 * kinetic energy between 0 and K_max = E − φ. A voltage V between the plates
 * accelerates (V > 0) or brakes (V < 0) the electrons; the current is the rate
 * at which they reach the other plate (anode).
 *
 * Electrons are emitted one by one (seeded Poisson process) and each one moves
 * exactly in the uniform field between the plates. The current is counted
 * from the arrivals, not from a formula.
 *
 * Simplifications (shown in the lab): electrons leave perpendicular to the
 * plate, with kinetic energies spread uniformly in [0, K_max]; a fixed quantum
 * efficiency (1 electron per 100 photons); each simulated electron stands for
 * many real ones.
 */
import type { Diagnostic, ExperimentContext, GuidedExperiment, Measurement, ParamSpec, ProfileChart, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

export const HC_EV_NM = 1239.84198; // eV·nm
export const H = 6.62607015e-34;
export const E_CH = 1.602176634e-19;
export const ME = 9.1093837015e-31;
export const C = 299792458;
/** Gap between the plates (m). */
export const GAP = 0.01;
/** Quantum efficiency (electrons per photon). */
export const EFFICIENCY = 0.01;
/** Simulated electrons per ns per µW of light. */
const SIM_RATE = 0.06;

export type Metal = 'cesium' | 'sodium' | 'zinc' | 'copper' | 'platinum' | 'custom';
export type KnownMetal = Exclude<Metal, 'custom'>;
export const METALS: Record<KnownMetal, { label: string; phi: number; color: string }> = {
  cesium: { label: 'Cesio', phi: 2.14, color: '#d4b24c' },
  sodium: { label: 'Sodio', phi: 2.28, color: '#b9b9c4' },
  zinc: { label: 'Zinc', phi: 4.33, color: '#8f9bab' },
  copper: { label: 'Cobre', phi: 4.7, color: '#c27a4a' },
  platinum: { label: 'Platino', phi: 5.65, color: '#c9ccd3' },
};

/** Label, work function and colour of the plate (a custom one uses the typed φ). */
export function metalInfo(p: { metal: Metal; phi: number }): { label: string; phi: number; color: string } {
  return p.metal === 'custom' ? { label: 'Otro metal', phi: p.phi, color: '#a7adb8' } : METALS[p.metal];
}

export interface PhotoParams {
  metal: Metal;
  /** Work function (eV); set by the metal, free with 'custom'. */
  phi: number;
  lambda: number; // nm
  power: number; // µW
  V: number; // anode − cathode (V)
  seed: number;
}

const defaults: PhotoParams = { metal: 'sodium', phi: 2.28, lambda: 400, power: 10, V: 0, seed: 1 };

const params: ParamSpec[] = [
  {
    kind: 'select', key: 'metal', label: 'Metal de la placa', group: 'plate', level: 'explore',
    options: [
      ...(Object.keys(METALS) as KnownMetal[]).map((k) => ({ value: k, label: `${METALS[k].label} (φ = ${METALS[k].phi.toFixed(2)} eV)` })),
      { value: 'custom', label: 'Otro material (elige φ)' },
    ],
  },
  { kind: 'number', key: 'phi', label: 'Función de trabajo', symbol: 'φ', unit: 'eV', min: 1, max: 6, limits: [0.1, 20], step: 0.01, precision: 2, group: 'plate', level: 'learn', description: 'Energía mínima para arrancar un electrón. Cambiarla convierte la placa en «otro material».' },
  { kind: 'number', key: 'lambda', label: 'Longitud de onda de la luz', symbol: 'λ', unit: 'nm', min: 100, max: 800, limits: [10, 1e7], step: 1, precision: 0, group: 'light', level: 'explore', description: 'Visible: 380 (violeta) – 750 nm (rojo). Por debajo, ultravioleta.' },
  { kind: 'number', key: 'power', label: 'Intensidad (potencia de la luz)', symbol: 'P', unit: 'µW', min: 0, max: 40, limits: [0, 1e9], step: 0.5, precision: 1, group: 'light', level: 'explore' },
  { kind: 'number', key: 'V', label: 'Tensión entre placas', symbol: 'V', unit: 'V', min: -6, max: 6, limits: [-1e4, 1e4], step: 0.01, precision: 2, group: 'plate', level: 'explore', description: 'Positiva: acelera los electrones hacia el ánodo. Negativa: los frena.' },
  { kind: 'number', key: 'seed', label: 'Semilla aleatoria', min: 1, max: 999, step: 1, precision: 0, group: 'plate', level: 'advanced' },
];

/* ------------------------------------------------------------------ physics */

export const photonEnergy = (p: PhotoParams): number => HC_EV_NM / p.lambda; // eV
export const frequency = (p: PhotoParams): number => C / (p.lambda * 1e-9);
export const workFunction = (p: PhotoParams): number => metalInfo(p).phi;
export const kMax = (p: PhotoParams): number => photonEnergy(p) - workFunction(p); // eV (negative: no emission)
export const thresholdWavelength = (p: PhotoParams): number => HC_EV_NM / workFunction(p);
export const stoppingVoltage = (p: PhotoParams): number => Math.max(0, kMax(p));
/** Saturation current (A) if every emitted electron reached the anode. */
export const saturationCurrent = (p: PhotoParams): number => (kMax(p) > 0 ? (EFFICIENCY * (p.power * 1e-6) / (photonEnergy(p) * E_CH)) * E_CH : 0);
/** Predicted current (A) with the uniform energy spread. */
export function predictedCurrent(p: PhotoParams): number {
  const K = kMax(p);
  if (K <= 0) return 0;
  const frac = p.V >= 0 ? 1 : Math.max(0, 1 + p.V / K);
  return saturationCurrent(p) * frac;
}
/** Run length (ns). */
export const RUN_NS = 400;

interface Electron { t0: number; v0: number; arrive: number | null; back: number }

export interface PhotoState {
  t: number; // ns
  nextEmit: number;
  active: Electron[];
  emitted: number;
  arrived: number;
  /** Arrivals inside the measurement window (second half of the run). */
  windowArrivals: number;
  fastest: number; // largest kinetic energy emitted (eV)
  rnd: number; // RNG state
  done: boolean;
}

function rng(s: PhotoState): number {
  let t = (s.rnd = (s.rnd + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createState(p: PhotoParams): PhotoState {
  const s: PhotoState = { t: 0, nextEmit: 0, active: [], emitted: 0, arrived: 0, windowArrivals: 0, fastest: 0, rnd: p.seed * 977 + 13, done: false };
  s.nextEmit = nextGap(s, p);
  return s;
}
// Beyond 40 µW the number of simulated electrons stays the same and each one stands for more real ones.
const simRate = (p: PhotoParams) => SIM_RATE * Math.min(p.power, 40); // electrons per ns
function nextGap(s: PhotoState, p: PhotoParams): number {
  const r = simRate(p);
  return r > 0 && kMax(p) > 0 ? -Math.log(1 - rng(s)) / r : Infinity;
}
/** Acceleration of an electron towards the anode (m/ns²). */
const accel = (p: PhotoParams) => ((E_CH * p.V) / (ME * GAP)) * 1e-18;

/** Exact motion: arrival time at the anode, or time back at the cathode (ns). */
function launch(p: PhotoParams, t0: number, K: number): Electron {
  const v0 = Math.sqrt((2 * K * E_CH) / ME) * 1e-9; // m/ns
  const a = accel(p);
  let arrive: number | null = null;
  let back = Infinity;
  if (Math.abs(a) < 1e-30) arrive = v0 > 0 ? GAP / v0 : null;
  else {
    const disc = v0 * v0 + 2 * a * GAP;
    if (disc >= 0) arrive = (-v0 + Math.sqrt(disc)) / a;
    if (a < 0) back = (-2 * v0) / a;
    if (arrive !== null && arrive > back) arrive = null;
  }
  return { t0, v0, arrive: arrive === null ? null : t0 + arrive, back: t0 + back };
}

export function electronPosition(e: Electron, p: PhotoParams, t: number): number {
  const dt = t - e.t0;
  return e.v0 * dt + 0.5 * accel(p) * dt * dt;
}

export function step(s: PhotoState, p: PhotoParams, dt: number): void {
  if (s.done) return;
  const t1 = s.t + dt;
  const K = kMax(p);
  while (s.nextEmit <= t1) {
    const k = rng(s) * K;
    s.fastest = Math.max(s.fastest, k);
    s.active.push(launch(p, s.nextEmit, k));
    s.emitted++;
    s.nextEmit += nextGap(s, p);
  }
  const keep: Electron[] = [];
  for (const e of s.active) {
    if (e.arrive !== null && e.arrive <= t1) {
      s.arrived++;
      if (e.arrive >= RUN_NS / 2) s.windowArrivals++;
    } else if (e.back <= t1) {
      // returned to the cathode
    } else keep.push(e);
  }
  s.active = keep;
  s.t = t1;
  if (s.t >= RUN_NS - 1e-9) s.done = true;
}

/** Each simulated electron stands for this many real ones. */
export const weight = (p: PhotoParams): number => (simRate(p) > 0 ? (EFFICIENCY * (p.power * 1e-6) / (photonEnergy(p) * E_CH)) / (simRate(p) * 1e9) : 0);
/** Measured current (A): arrivals in the second half of the run. */
export function measuredCurrent(s: PhotoState, p: PhotoParams): number | null {
  if (s.t < RUN_NS / 2 + 1) return null;
  return (s.windowArrivals * weight(p) * E_CH) / ((s.t - RUN_NS / 2) * 1e-9);
}

/* ------------------------------------------------------------------ experiments */

type Ctx = ExperimentContext<PhotoParams, PhotoState>;
const done = (ctx: Ctx) => {
  const out = ctx.runs.filter((r) => r.finished).map((r) => ({ p: r.params, I: r.summary.I! }));
  if (ctx.state.done) out.push({ p: ctx.params, I: measuredCurrent(ctx.state, ctx.params) ?? 0 });
  return out;
};

const experiments: GuidedExperiment<PhotoParams, PhotoState>[] = [
  {
    id: 'threshold',
    title: 'La luz roja no basta',
    objective: 'Con zinc, busca la longitud de onda más larga que todavía arranca electrones (hasta un 3 % por debajo del umbral).',
    setup: { metal: 'zinc', lambda: 500, power: 20, V: 1 },
    instructions: ['Con luz visible no pasa nada, aunque subas la intensidad.', 'Baja la longitud de onda hasta que aparezca corriente.', 'Ajusta para quedarte justo por debajo del umbral.'],
    hints: ['Un fotón debe tener al menos la energía φ = 4.33 eV.', 'λ₀ = hc/φ = 1240 eV·nm / 4.33 eV.'],
    explanation: 'Por mucha luz roja que pongas, cada fotón tiene poca energía (E = hc/λ) y ninguno puede arrancar un electrón. Solo los fotones con E > φ lo consiguen: para el zinc, λ < 286 nm (ultravioleta). Esto no tenía explicación con la luz como onda: Einstein propuso que la luz llega en paquetes (fotones).',
    scoreLabel: 'λ',
    scoreUnit: 'nm',
    scoreBetter: 'max',
    check: (ctx) => {
      const p = ctx.params, s = ctx.state;
      if (p.metal !== 'zinc') return { done: false, progress: 'Usa la placa de zinc.' };
      const l0 = thresholdWavelength(p);
      if (s.emitted > 0 && p.lambda >= 0.97 * l0) return { done: true, score: p.lambda };
      return { done: false, progress: s.emitted > 0 ? `Hay corriente con ${p.lambda} nm: prueba a acercarte más al umbral.` : s.t > 50 ? `Con ${p.lambda} nm no sale ningún electrón.` : 'Ejecuta para ver si salen electrones.' };
    },
  },
  {
    id: 'intensity',
    title: 'Más luz, más electrones (no más rápidos)',
    objective: 'Mide la corriente con una intensidad y con el doble o más, misma luz y misma tensión positiva.',
    setup: { metal: 'sodium', lambda: 400, power: 10, V: 2 },
    instructions: ['Ejecuta hasta el final y anota la corriente.', 'Duplica la intensidad y repite.'],
    hints: ['Cada fotón arranca como mucho un electrón.'],
    explanation: 'La corriente crece en proporción a la intensidad (más fotones por segundo → más electrones), pero la energía máxima de los electrones no cambia: depende solo del color de la luz. Es justo lo contrario de lo que esperaría la física clásica.',
    scoreLabel: 'I₂/I₁ ÷ P₂/P₁',
    check: (ctx) => {
      const r = done(ctx).filter((x) => x.p.V > 0 && x.I > 0);
      for (const a of r) for (const b of r) if (a.p.metal === b.p.metal && a.p.lambda === b.p.lambda && b.p.power >= 2 * a.p.power) {
        const ratio = (b.I / a.I) / (b.p.power / a.p.power);
        if (Math.abs(ratio - 1) < 0.25) return { done: true, score: ratio };
      }
      return { done: false, progress: r.length ? 'Ahora con el doble de intensidad.' : 'Completa una medida con tensión positiva.' };
    },
  },
  {
    id: 'stopping',
    title: 'Potencial de frenado',
    objective: 'Frena los electrones con una tensión negativa hasta que ninguno llegue al ánodo, pero sin pasarte más de 0.1 V.',
    setup: { metal: 'sodium', lambda: 400, power: 20, V: 0 },
    instructions: ['Baja la tensión por debajo de cero: los electrones lentos se dan la vuelta.', 'Encuentra la tensión justa a la que la corriente se anula.'],
    hints: ['Los más rápidos tienen K_max = hc/λ − φ.', 'Se paran cuando e|V| = K_max.'],
    explanation: 'El potencial de frenado mide directamente la energía de los electrones más rápidos: eV₀ = K_max = hf − φ. Midiéndolo para varias frecuencias, Millikan obtuvo la constante de Planck (la pendiente de la recta).',
    scoreLabel: 'V',
    scoreUnit: 'V',
    check: (ctx) => {
      const p = ctx.params, s = ctx.state;
      const V0 = stoppingVoltage(p);
      if (!s.done) return { done: false, progress: 'Ejecuta hasta el final para medir la corriente.' };
      if (s.arrived === 0 && s.emitted > 0 && p.V >= -V0 - 0.1) return { done: true, score: p.V };
      return { done: false, progress: s.arrived > 0 ? 'Todavía llegan electrones: frena más.' : 'No llega ninguno, pero te has pasado: sube un poco la tensión.' };
    },
  },
];

/* ------------------------------------------------------------------ model */

function wavelengthName(l: number): string {
  if (l < 380) return 'ultravioleta';
  if (l < 450) return 'violeta';
  if (l < 495) return 'azul';
  if (l < 570) return 'verde';
  if (l < 590) return 'amarillo';
  if (l < 620) return 'naranja';
  if (l <= 750) return 'rojo';
  return 'infrarrojo';
}
export { wavelengthName };

export const photoModel: SimulationModel<PhotoParams, PhotoState> = {
  id: 'photoelectric',
  version: 1,
  meta: {
    title: 'Efecto fotoeléctrico',
    shortTitle: 'Fotoeléctrico',
    area: 'Física moderna',
    summary: 'La luz arranca electrones de un metal… o no. Descubre por qué la luz se comporta como partículas (fotones).',
    difficulty: 'Intermedio',
    durationMin: 10,
    objectives: ['Calcular la energía de un fotón E = hf.', 'Usar la ecuación de Einstein K_max = hf − φ.', 'Medir el potencial de frenado.'],
    accent: '--lab-modern',
  },
  groups: [{ id: 'light', label: 'Luz' }, { id: 'plate', label: 'Placas' }],
  params,
  defaults,
  presets: [
    { id: 'violet', label: 'Violeta sobre sodio', params: { metal: 'sodium', lambda: 400, power: 10, V: 0 } },
    { id: 'red', label: 'Rojo sobre sodio', description: 'No sale ningún electrón.', params: { metal: 'sodium', lambda: 650, power: 40, V: 2 } },
    { id: 'uv-zinc', label: 'UV sobre zinc', params: { metal: 'zinc', lambda: 200, power: 10, V: 0 } },
    { id: 'brake', label: 'Frenando', params: { metal: 'sodium', lambda: 400, power: 20, V: -0.6 } },
  ],
  validate(raw) {
    const r = validateScalars<PhotoParams>(raw, params, defaults);
    r.params.seed = Math.round(r.params.seed);
    if (r.params.metal !== 'custom') r.params.phi = METALS[r.params.metal].phi;
    return r;
  },
  applyChange(p, key, value) {
    const next = { ...p, [key]: value } as PhotoParams;
    if (key === 'metal' && value !== 'custom') next.phi = METALS[value as KnownMetal].phi;
    if (key === 'phi') next.metal = (Object.keys(METALS) as KnownMetal[]).find((k) => Math.abs(METALS[k].phi - Number(value)) < 1e-9) ?? 'custom';
    return next;
  },
  createState,
  cloneState: (s) => ({ ...s, active: s.active.slice() }),
  step,
  dt: () => 0.2,
  stepQuantum: () => 5,
  defaultSpeed: () => RUN_NS / 12,
  timeUnit: 'ns',
  time: (s) => s.t,
  status: (s, p) => {
    if (!s.done) return { finished: false };
    if (s.emitted === 0) return { finished: true, outcome: 'Ningún electrón: los fotones no tienen energía suficiente' };
    const I = measuredCurrent(s, p);
    return { finished: true, outcome: `Corriente ${I === null ? '—' : formatNumber(I * 1e9)} nA (${s.arrived} de ${s.emitted} electrones llegaron)` };
  },
  measurements(s, p) {
    const I = measuredCurrent(s, p);
    const m: Measurement[] = [
      { id: 't', label: 'Tiempo', symbol: 't', value: s.t, unit: 'ns', precision: 0, level: 'explore', kind: 'live' },
      { id: 'E', label: 'Energía de cada fotón', symbol: 'E = hc/λ', value: photonEnergy(p), unit: 'eV', precision: 3, level: 'explore', kind: 'predicted' },
      { id: 'I', label: 'Corriente medida', symbol: 'I', value: I === null ? null : I * 1e9, unit: 'nA', precision: 3, level: 'explore', kind: 'result', note: I === null ? 'Se mide en la segunda mitad' : undefined },
      { id: 'n', label: 'Electrones emitidos / llegados', symbol: 'n', value: s.emitted, precision: 0, level: 'explore', kind: 'live', note: `${s.arrived} llegaron al ánodo` },
      { id: 'kmax', label: 'K_max = hf − φ', symbol: 'K_max', value: kMax(p) > 0 ? kMax(p) : null, unit: 'eV', precision: 3, level: 'explore', kind: 'predicted', note: kMax(p) <= 0 ? 'hf < φ: no hay emisión' : undefined },
      { id: 'fast', label: 'Electrón más rápido observado', symbol: 'K', value: s.emitted ? s.fastest : null, unit: 'eV', precision: 3, level: 'learn', kind: 'result' },
      { id: 'V0', label: 'Potencial de frenado', symbol: 'V₀', value: kMax(p) > 0 ? stoppingVoltage(p) : null, unit: 'V', precision: 3, level: 'explore', kind: 'predicted' },
      { id: 'l0', label: 'Longitud de onda umbral', symbol: 'λ₀ = hc/φ', value: thresholdWavelength(p), unit: 'nm', precision: 0, level: 'explore', kind: 'predicted' },
      { id: 'Ip', label: 'Corriente esperada', symbol: 'I', value: predictedCurrent(p) * 1e9, unit: 'nA', precision: 3, level: 'learn', kind: 'predicted' },
      { id: 'f', label: 'Frecuencia de la luz', symbol: 'f', value: frequency(p), unit: 'Hz', precision: 4, level: 'learn', kind: 'predicted' },
      { id: 'rate', label: 'Fotones por segundo', symbol: 'P/E', value: (p.power * 1e-6) / (photonEnergy(p) * E_CH), unit: '1/s', precision: 3, level: 'advanced', kind: 'predicted' },
    ];
    return m;
  },
  series: [
    { id: 'arr', label: 'Electrones llegados', unit: '', color: '--lab-modern', sample: (s) => s.arrived },
    { id: 'emit', label: 'Electrones emitidos', unit: '', color: '--sci-reference', sample: (s) => s.emitted },
  ],
  charts: [{ id: 'count', title: 'Electrones emitidos y llegados', x: 't', y: ['emit', 'arr'], level: 'explore' }],
  defaultCharts: ['iv', 'einstein'],
  profiles(p) {
    const K = kMax(p);
    const vx: number[] = [], iy: number[] = [];
    for (let k = 0; k <= 120; k++) { const V = -6 + (12 * k) / 120; vx.push(V); iy.push(predictedCurrent({ ...p, V }) * 1e9); }
    const fx: number[] = [], ky: number[] = [];
    const phi = workFunction(p);
    for (let k = 0; k <= 60; k++) { const f = (k / 60) * 3e15; fx.push(f / 1e14); ky.push(Math.max(0, (H * f) / E_CH - phi)); }
    const charts: ProfileChart[] = [
      { id: 'iv', title: 'Corriente frente a tensión', level: 'explore', xLabel: 'tensión', xUnit: 'V', yUnit: 'nA', series: [{ id: 'I', label: 'Esperada', color: '--lab-modern', x: vx, y: iy }], markerX: p.V, note: K > 0 ? `Se anula en −V₀ = ${(-K).toFixed(2)} V.` : 'Sin emisión: la corriente es cero para cualquier tensión.' },
      { id: 'einstein', title: 'Recta de Einstein: K_max frente a f', level: 'learn', xLabel: 'frecuencia', xUnit: '×10¹⁴ Hz', yUnit: 'eV', series: [{ id: 'K', label: `K_max (${metalInfo(p).label})`, color: '--sci-energy', x: fx, y: ky }], markerX: frequency(p) / 1e14, note: `Pendiente h; corta el eje en la frecuencia umbral f₀ = φ/h = ${((phi * E_CH) / H / 1e14).toFixed(2)}×10¹⁴ Hz.` },
    ];
    return charts;
  },
  diagnostics(s, p) {
    const out: Diagnostic[] = [{ id: 'model', level: 'info', message: 'Cada electrón se mueve de forma exacta en el campo uniforme; la corriente se cuenta con los que llegan.' }];
    out.push({ id: 'simpl', level: 'info', message: `Simplificaciones: electrones perpendiculares a la placa, energías repartidas uniformemente entre 0 y K_max, 1 electrón por cada ${Math.round(1 / EFFICIENCY)} fotones. Cada punto representa ${s.emitted ? (weight(p)).toExponential(1) : '—'} electrones reales.` });
    return out;
  },
  summarize: (s, p) => ({ I: measuredCurrent(s, p) ?? NaN, InA: (measuredCurrent(s, p) ?? NaN) * 1e9, fast: s.fastest }),
  summaryLabels: { InA: { label: 'Corriente', unit: 'nA' }, fast: { label: 'K más rápido', unit: 'eV' } },
  experiments,
  learning: {
    intro: 'A finales del siglo XIX se vio que la luz ultravioleta arranca electrones de los metales, pero la luz roja no, por intensa que sea. La física clásica no podía explicarlo. Einstein lo resolvió en 1905: la luz llega en paquetes de energía, los fotones. Le valió el Nobel.',
    concepts: [
      { title: 'Fotones', body: 'La energía de la luz llega en paquetes E = hf = hc/λ. La luz azul o ultravioleta tiene fotones más energéticos que la roja.' },
      { title: 'Función de trabajo', body: 'φ es la energía mínima para sacar un electrón del metal. Si hf < φ no sale ninguno, haya la intensidad que haya.' },
      { title: 'Ecuación de Einstein', body: 'La energía del fotón que sobra se la lleva el electrón: K_max = hf − φ.' },
      { title: 'Intensidad', body: 'Más intensidad = más fotones por segundo = más electrones (más corriente), pero no más rápidos.' },
    ],
    equations: [
      { id: 'E', title: 'Energía de un fotón', tex: 'E = hf = \\frac{hc}{\\lambda}', level: 'explore', live: (p) => `E = \\frac{1240\\ \\mathrm{eV\\,nm}}{${p.lambda}\\ \\mathrm{nm}} = ${texNumber(photonEnergy(p), 3)}\\ \\mathrm{eV}` },
      { id: 'K', title: 'Ecuación de Einstein', tex: 'K_{max} = hf - \\varphi', level: 'explore', live: (p) => `K_{max} = ${texNumber(photonEnergy(p), 3)} - ${texNumber(workFunction(p), 2)} = ${texNumber(kMax(p), 3)}\\ \\mathrm{eV}` },
      { id: 'V0', title: 'Potencial de frenado', tex: 'eV_0 = K_{max}', level: 'explore' },
      { id: 'l0', title: 'Umbral', tex: 'f_0 = \\frac{\\varphi}{h} \\qquad \\lambda_0 = \\frac{hc}{\\varphi}', level: 'learn' },
    ],
    variables: [
      { symbol: 'h', meaning: 'Constante de Planck, 6.626·10⁻³⁴ J·s = 4.136·10⁻¹⁵ eV·s', unit: 'J·s' },
      { symbol: 'f, \\lambda', meaning: 'Frecuencia y longitud de onda de la luz (c = λf)', unit: 'Hz, m' },
      { symbol: '\\varphi', meaning: 'Función de trabajo del metal', unit: 'eV' },
      { symbol: 'K_{max}', meaning: 'Energía cinética máxima de los electrones (1 eV = 1.602·10⁻¹⁹ J)', unit: 'eV' },
    ],
    questions: [
      { id: 'q1', prompt: 'Si duplicas la intensidad de una luz que ya arranca electrones…', options: ['Salen el doble de electrones, igual de rápidos', 'Salen igual número, el doble de rápidos', 'No cambia nada'], correct: 0, feedback: 'Más fotones, cada uno con la misma energía.' },
      { id: 'q2', prompt: 'Con luz roja muy intensa sobre zinc…', options: ['No sale ningún electrón', 'Salen electrones lentos', 'Salen muchos electrones'], correct: 0, feedback: 'Cada fotón rojo (~1.9 eV) tiene menos energía que φ (4.33 eV).' },
      { id: 'q3', prompt: 'Un fotón de 400 nm tiene una energía de unos…', options: ['0.3 eV', '3.1 eV', '31 eV'], correct: 1, feedback: 'E = 1240/400 ≈ 3.1 eV.' },
    ],
    assumptions: ['Funciones de trabajo típicas (dependen del estado de la superficie).', 'Los electrones salen perpendiculares a la placa con energías repartidas uniformemente entre 0 y K_max (simplificación).', 'Eficiencia cuántica fija del 1 %.'],
    limitations: ['En un metal real la distribución de energías depende de la estructura electrónica y de la temperatura.', 'No se modela la carga espacial entre placas.'],
    numerics: [{ title: 'Emisión aleatoria reproducible', body: 'Los electrones se emiten según un proceso de Poisson con semilla fija; cada uno se mueve con la solución exacta del movimiento uniformemente acelerado. La corriente se mide contando llegadas en la segunda mitad de la ejecución.' }],
  },
};
