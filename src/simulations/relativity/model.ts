import { formatNumber, texNumber } from '../../utilities/format';
/**
 * Special relativity: time dilation and length contraction.
 *
 *  - Trip: a ship flies to a star at speed v and comes back (twin paradox).
 *    The Earth clock advances dt; the ship's clock advances dτ = dt/γ.
 *  - Muons: unstable particles created high in the atmosphere fall at speed v.
 *    Each one has its own (random, seeded) lifetime measured in ITS clock; it
 *    reaches the ground only if its proper time on the way is shorter.
 *
 * Simplifications (shown in the lab): instantaneous acceleration and turn-around
 * for the ship (the time spent accelerating is neglected); muons fall
 * vertically at constant speed.
 */
import type { Diagnostic, ExperimentContext, GuidedExperiment, Measurement, ParamSpec, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

export const C_KM_US = 0.299792458; // km/µs
export const MUON_TAU = 2.1969811; // µs (mean lifetime at rest)
export const MUONS = 1000;

export type Scenario = 'trip' | 'muons';

export interface RelParams {
  scenario: Scenario;
  v: number; // % of c
  D: number; // light-years (trip)
  h: number; // km (muons)
  seed: number;
}

const defaults: RelParams = { scenario: 'trip', v: 80, D: 4.37, h: 15, seed: 1 };

const params: ParamSpec[] = [
  {
    kind: 'select', key: 'scenario', label: 'Experimento', group: 'scenario', level: 'explore',
    options: [
      { value: 'trip', label: 'Viaje a una estrella (gemelos)' },
      { value: 'muons', label: 'Muones de los rayos cósmicos' },
    ],
  },
  { kind: 'number', key: 'v', label: 'Velocidad (porcentaje de c)', symbol: 'v', unit: '% c', min: 1, max: 99.99, limits: [1e-6, 99.9999], step: 0.01, precision: 2, group: 'scenario', level: 'explore', description: 'Nada con masa puede alcanzar la velocidad de la luz.' },
  { kind: 'number', key: 'D', label: 'Distancia a la estrella', symbol: 'D', unit: 'años luz', min: 0.5, max: 30, limits: [1e-6, 1e10], step: 0.01, precision: 2, group: 'scenario', level: 'explore', description: 'Alfa Centauri: 4.37 años luz.' },
  { kind: 'number', key: 'h', label: 'Altura donde se crean', symbol: 'h', unit: 'km', min: 1, max: 30, limits: [1e-3, 1e3], step: 0.5, precision: 1, group: 'scenario', level: 'explore' },
  { kind: 'number', key: 'seed', label: 'Semilla aleatoria', min: 1, max: 999, step: 1, precision: 0, group: 'scenario', level: 'advanced' },
];

/* ------------------------------------------------------------------ physics */

export const beta = (p: RelParams): number => p.v / 100;
export const gamma = (p: RelParams): number => 1 / Math.sqrt(1 - beta(p) ** 2);
/** Earth-frame duration of the round trip (years). */
export const tripTime = (p: RelParams): number => (2 * p.D) / beta(p);
/** Ship clock for the round trip (years). */
export const shipTime = (p: RelParams): number => tripTime(p) / gamma(p);
/** Earth-frame time for a muon to reach the ground (µs). */
export const fallTime = (p: RelParams): number => p.h / (beta(p) * C_KM_US);
/** Expected fraction reaching the ground, with and without time dilation. */
export const survivalRelativistic = (p: RelParams): number => Math.exp(-fallTime(p) / gamma(p) / MUON_TAU);
export const survivalClassical = (p: RelParams): number => Math.exp(-fallTime(p) / MUON_TAU);

export interface RelState {
  t: number; // years (trip) or µs (muons), Earth frame
  tau: number; // proper time of the ship / muons
  x: number; // ship distance from Earth (ly) or muon altitude (km)
  back: boolean;
  /** Proper lifetimes of the muons (µs), and which are still alive. */
  life: Float64Array;
  alive: number;
  /** Horizontal positions of the muons (0–1) for the drawing. */
  lane: Float64Array;
  done: boolean;
}

function mulberry32(a: number): () => number {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createState(p: RelParams): RelState {
  const life = new Float64Array(p.scenario === 'muons' ? MUONS : 0);
  const lane = new Float64Array(life.length);
  const rnd = mulberry32(p.seed * 4001 + 7);
  for (let i = 0; i < life.length; i++) { life[i] = -MUON_TAU * Math.log(1 - rnd()); lane[i] = rnd(); }
  return { t: 0, tau: 0, x: p.scenario === 'muons' ? p.h : 0, back: false, life, alive: life.length, lane, done: false };
}

const duration = (p: RelParams): number => (p.scenario === 'trip' ? tripTime(p) : fallTime(p));

export function step(s: RelState, p: RelParams, dt: number): void {
  if (s.done) return;
  const T = duration(p);
  const h = Math.min(dt, T - s.t);
  s.t += h;
  s.tau += h / gamma(p);
  if (p.scenario === 'trip') {
    const half = T / 2;
    s.back = s.t > half;
    s.x = s.t <= half ? beta(p) * s.t : p.D - beta(p) * (s.t - half);
  } else {
    s.x = p.h - beta(p) * C_KM_US * s.t;
    let alive = 0;
    for (let i = 0; i < s.life.length; i++) if (s.life[i]! > s.tau) alive++;
    s.alive = alive;
  }
  if (s.t >= T * (1 - 1e-12)) { s.t = T; s.x = p.scenario === 'trip' ? 0 : 0; s.done = true; }
}

/* ------------------------------------------------------------------ experiments */

type Ctx = ExperimentContext<RelParams, RelState>;

const experiments: GuidedExperiment<RelParams, RelState>[] = [
  {
    id: 'twin',
    title: 'La paradoja de los gemelos',
    objective: 'Viaja a Alfa Centauri (4.37 años luz) y vuelve de modo que el viajero envejezca como mucho la mitad que su gemelo de la Tierra.',
    setup: { scenario: 'trip', v: 50, D: 4.37 },
    instructions: ['Elige una velocidad y haz el viaje completo.', 'Compara los dos relojes al volver.'],
    hints: ['Hace falta γ ≥ 2.', 'γ = 1/√(1 − v²/c²) = 2 cuando v = 0.866c.'],
    explanation: 'Para quien se mueve, el tiempo transcurre más despacio: Δτ = Δt/γ. Con v = 0.866c, γ = 2: en la Tierra pasan 10.1 años y en la nave solo 5.0. No es una ilusión: los relojes atómicos en aviones y satélites lo confirman (el GPS tiene que corregirlo).',
    scoreLabel: 'τ / t',
    scoreBetter: 'min',
    check: (ctx: Ctx) => {
      const p = ctx.params, s = ctx.state;
      if (p.scenario !== 'trip' || Math.abs(p.D - 4.37) > 0.01) return { done: false, progress: 'Usa el viaje a Alfa Centauri (4.37 años luz).' };
      if (!s.done) return { done: false, progress: 'Completa el viaje de ida y vuelta.' };
      const r = s.tau / s.t;
      if (r <= 0.5 + 1e-9) return { done: true, score: r };
      return { done: false, progress: `El viajero envejeció el ${Math.round(r * 100)} % que su gemelo: ve más rápido.` };
    },
  },
  {
    id: 'everyday',
    title: 'A velocidades normales no se nota',
    objective: 'Haz un viaje al 10 % de la velocidad de la luz (o menos) y comprueba que los relojes casi coinciden.',
    setup: { scenario: 'trip', v: 80, D: 4.37 },
    instructions: ['Baja la velocidad al 10 % o menos.', 'Haz el viaje completo.'],
    hints: ['Aun al 10 % de c (30 000 km/s) γ apenas pasa de 1.'],
    explanation: 'γ = 1/√(1 − 0.01) = 1.005: la diferencia es del 0.5 %. A velocidades cotidianas (un avión va al 0.0001 % de c) es de milmillonésimas: por eso la mecánica de Newton funciona tan bien en la vida diaria.',
    scoreLabel: 'Diferencia',
    scoreUnit: '%',
    scoreBetter: 'min',
    check: (ctx: Ctx) => {
      const p = ctx.params, s = ctx.state;
      if (p.scenario !== 'trip' || p.v > 10) return { done: false, progress: 'Viaja al 10 % de c o menos.' };
      if (!s.done) return { done: false, progress: 'Completa el viaje.' };
      return { done: true, score: (1 - s.tau / s.t) * 100 };
    },
  },
  {
    id: 'muons',
    title: 'Muones que no deberían llegar',
    objective: 'Los muones creados a 15 km viven unos 2.2 µs. Consigue que al menos el 25 % llegue al suelo.',
    setup: { scenario: 'muons', v: 99, h: 15 },
    instructions: ['Lanza los muones y cuenta cuántos llegan.', 'Sube la velocidad (muy cerca de c).'],
    hints: ['Sin relatividad, en 2.2 µs la luz solo recorre 660 m.', 'Hace falta γ ≈ 16: v ≈ 99.8 % de c.'],
    explanation: 'Sin dilatación del tiempo, prácticamente ningún muon llegaría al suelo (tardan 50 µs en caer 15 km). Pero su reloj interno va γ veces más despacio: a 0.998c solo envejecen unos 3 µs durante la caída. Que los detectemos en el suelo es una prueba diaria de la relatividad.',
    scoreLabel: 'Llegan al suelo',
    scoreUnit: '%',
    scoreBetter: 'max',
    check: (ctx: Ctx) => {
      const p = ctx.params, s = ctx.state;
      if (p.scenario !== 'muons' || p.h < 15) return { done: false, progress: 'Usa los muones creados a 15 km (o más).' };
      if (!s.done) return { done: false, progress: 'Deja que lleguen al suelo.' };
      const f = s.alive / MUONS;
      if (f >= 0.25) return { done: true, score: f * 100 };
      return { done: false, progress: `Solo llegó el ${(f * 100).toFixed(1)} %: más rápido.` };
    },
  },
  {
    id: 'contraction',
    title: 'La estrella se acerca',
    objective: 'Para la tripulación, la distancia hasta la estrella se contrae. Consigue que Alfa Centauri quede a menos de 1 año luz para ellos.',
    setup: { scenario: 'trip', v: 50, D: 4.37 },
    instructions: ['Sube la velocidad.', 'Mira la distancia medida desde la nave en Datos y ejecuta.'],
    hints: ['L = L₀/γ: hace falta γ ≥ 4.37.'],
    explanation: 'Así se resuelve el aparente conflicto: para la Tierra, el reloj de la nave va lento; para la tripulación, su reloj va normal pero la distancia a recorrer es más corta (L = L₀/γ). Ambos coinciden en lo que marca el reloj de la nave al llegar.',
    scoreLabel: 'Distancia vista desde la nave',
    scoreUnit: 'años luz',
    scoreBetter: 'min',
    check: (ctx: Ctx) => {
      const p = ctx.params, s = ctx.state;
      if (p.scenario !== 'trip' || Math.abs(p.D - 4.37) > 0.01) return { done: false, progress: 'Usa el viaje a Alfa Centauri (4.37 años luz).' };
      const L = p.D / gamma(p);
      if (L <= 1 && s.t > 0) return { done: true, score: L };
      return { done: false, progress: s.t > 0 ? `Para la tripulación está a ${L.toFixed(2)} años luz.` : 'Ejecuta el viaje.' };
    },
  },
];

/* ------------------------------------------------------------------ model */

export const relativityModel: SimulationModel<RelParams, RelState> = {
  id: 'relativity',
  version: 1,
  meta: {
    title: 'Relatividad especial',
    shortTitle: 'Relatividad',
    area: 'Física moderna',
    summary: 'Viaja cerca de la velocidad de la luz: relojes que van más lentos, distancias que se acortan y muones que llegan al suelo.',
    difficulty: 'Intermedio',
    durationMin: 10,
    objectives: ['Calcular el factor de Lorentz γ.', 'Aplicar la dilatación del tiempo y la contracción de longitudes.', 'Interpretar la paradoja de los gemelos y los muones.'],
    accent: '--lab-modern',
  },
  groups: [{ id: 'scenario', label: 'Experimento' }],
  params,
  defaults,
  presets: [
    { id: 'alpha', label: 'Alfa Centauri al 80 %', params: { scenario: 'trip', v: 80, D: 4.37 } },
    { id: 'gamma2', label: 'γ = 2', params: { scenario: 'trip', v: 86.6, D: 4.37 } },
    { id: 'fast', label: 'Al 99.5 %', params: { scenario: 'trip', v: 99.5, D: 10 } },
    { id: 'muons', label: 'Muones reales (0.998c)', params: { scenario: 'muons', v: 99.8, h: 15 } },
  ],
  validate(raw) {
    const r = validateScalars<RelParams>(raw, params, defaults);
    r.params.seed = Math.round(r.params.seed);
    return r;
  },
  inactiveParams: (p) => (p.scenario === 'trip' ? ['h', 'seed'] : ['D']),
  createState,
  cloneState: (s) => ({ ...s }),
  step,
  dt: (p) => duration(p) / 600,
  stepQuantum: (p) => duration(p) / 60,
  defaultSpeed: (p) => duration(p) / 10,
  timeUnit: (p) => (p.scenario === 'trip' ? 'años' : 'µs'),
  time: (s) => s.t,
  status: (s, p) => {
    if (!s.done) return { finished: false };
    if (p.scenario === 'trip') return { finished: true, outcome: `Tierra: ${formatNumber(s.t)} años · nave: ${formatNumber(s.tau)} años` };
    return { finished: true, outcome: `Llegaron al suelo ${s.alive} de ${MUONS} muones (${((s.alive / MUONS) * 100).toFixed(1)} %)` };
  },
  measurements(s, p) {
    const g = gamma(p);
    const m: Measurement[] = [{ id: 'gamma', label: 'Factor de Lorentz', symbol: 'γ', value: g, precision: 4, level: 'explore', kind: 'predicted' }];
    if (p.scenario === 'trip') {
      m.push(
        { id: 't', label: 'Reloj de la Tierra', symbol: 't', value: s.t, unit: 'años', precision: 3, level: 'explore', kind: 'live' },
        { id: 'tau', label: 'Reloj de la nave', symbol: 'τ', value: s.tau, unit: 'años', precision: 3, level: 'explore', kind: 'live' },
        { id: 'diff', label: 'Diferencia de edad', symbol: 't − τ', value: s.t - s.tau, unit: 'años', precision: 3, level: 'explore', kind: 'live' },
        { id: 'tp', label: 'Duración en la Tierra 2D/v', symbol: 't', value: tripTime(p), unit: 'años', precision: 3, level: 'learn', kind: 'predicted' },
        { id: 'taup', label: 'Duración en la nave t/γ', symbol: 'τ', value: shipTime(p), unit: 'años', precision: 3, level: 'learn', kind: 'predicted' },
        { id: 'L', label: 'Distancia medida desde la nave', symbol: 'D/γ', value: p.D / g, unit: 'años luz', precision: 3, level: 'explore', kind: 'predicted' },
        { id: 'x', label: 'Distancia a la Tierra', symbol: 'x', value: s.x, unit: 'años luz', precision: 3, level: 'learn', kind: 'live' },
      );
    } else {
      m.push(
        { id: 't', label: 'Tiempo (Tierra)', symbol: 't', value: s.t, unit: 'µs', precision: 2, level: 'explore', kind: 'live' },
        { id: 'tau', label: 'Tiempo propio de los muones', symbol: 'τ', value: s.tau, unit: 'µs', precision: 3, level: 'explore', kind: 'live' },
        { id: 'alive', label: 'Muones vivos', symbol: 'N', value: s.alive, precision: 0, level: 'explore', kind: 'live', note: `de ${MUONS}` },
        { id: 'frac', label: 'Fracción que llega al suelo', symbol: 'N/N₀', value: s.done ? s.alive / MUONS : null, precision: 3, level: 'explore', kind: 'result' },
        { id: 'pred', label: 'Con relatividad e^(−t/γτ)', symbol: 'N/N₀', value: survivalRelativistic(p), precision: 3, level: 'explore', kind: 'predicted' },
        { id: 'class', label: 'Sin relatividad e^(−t/τ)', symbol: 'N/N₀', value: survivalClassical(p), precision: 3, level: 'learn', kind: 'predicted' },
        { id: 'hc', label: 'Altura vista por el muon', symbol: 'h/γ', value: p.h / g, unit: 'km', precision: 3, level: 'learn', kind: 'predicted' },
      );
    }
    return m;
  },
  series: [
    { id: 't', label: 'Reloj de la Tierra', unit: '', color: '--sci-position', sample: (s) => s.t },
    { id: 'tau', label: 'Reloj propio', unit: '', color: '--lab-modern', sample: (s) => s.tau },
    { id: 'alive', label: 'Muones vivos', unit: '', color: '--sci-energy', sample: (s) => s.alive },
  ],
  charts: [
    { id: 'clocks', title: 'Los dos relojes', x: 't', y: ['t', 'tau'], level: 'explore' },
    { id: 'alive', title: 'Muones vivos', x: 't', y: ['alive'], level: 'explore' },
  ],
  defaultCharts: ['clocks', 'alive'],
  diagnostics(_s, p) {
    const out: Diagnostic[] = [{ id: 'exact', level: 'info', message: 'Fórmulas exactas de la relatividad especial; los muones tienen vidas aleatorias (semilla fija).' }];
    if (p.scenario === 'trip') out.push({ id: 'acc', level: 'info', message: 'Simplificación: aceleración y giro instantáneos (no se cuenta el tiempo acelerando).' });
    return out;
  },
  summarize: (s, p) => ({ t: s.t, tau: s.tau, frac: p.scenario === 'muons' ? s.alive / MUONS : NaN }),
  summaryLabels: { t: { label: 't (Tierra)' }, tau: { label: 'τ (propio)' } },
  experiments,
  learning: {
    intro: 'En 1905 Einstein partió de una idea sencilla: la velocidad de la luz es la misma para todos los observadores. La consecuencia es sorprendente: el tiempo y el espacio dependen de cómo te muevas. Los efectos son enormes cerca de la velocidad de la luz e inapreciables en la vida diaria.',
    concepts: [
      { title: 'Factor de Lorentz', body: 'γ = 1/√(1 − v²/c²). Vale 1 en reposo y crece sin límite al acercarse a c.' },
      { title: 'Dilatación del tiempo', body: 'Un reloj en movimiento marca Δτ = Δt/γ: va más despacio visto desde fuera.' },
      { title: 'Contracción de longitudes', body: 'Una distancia en la dirección del movimiento se mide L = L₀/γ desde el sistema que se mueve.' },
      { title: 'Gemelos', body: 'El gemelo que viaja y vuelve es más joven. No es simétrico: él cambia de sistema de referencia al dar la vuelta.' },
    ],
    equations: [
      { id: 'g', title: 'Factor de Lorentz', tex: '\\gamma = \\frac{1}{\\sqrt{1 - v^2/c^2}}', level: 'explore', live: (p) => `\\gamma = \\frac{1}{\\sqrt{1 - ${texNumber(beta(p), 4)}^2}} = ${texNumber(gamma(p), 4)}` },
      { id: 'td', title: 'Dilatación del tiempo', tex: '\\Delta t = \\gamma\\,\\Delta\\tau', level: 'explore' },
      { id: 'lc', title: 'Contracción de longitudes', tex: 'L = \\frac{L_0}{\\gamma}', level: 'explore' },
      { id: 'E', title: 'Energía', tex: 'E = \\gamma m c^2 \\qquad E_0 = mc^2', level: 'learn' },
    ],
    variables: [
      { symbol: 'c', meaning: 'Velocidad de la luz, 299 792 km/s (1 año luz por año)', unit: 'm/s' },
      { symbol: '\\Delta\\tau', meaning: 'Tiempo propio (el que marca el reloj que se mueve)', unit: 's' },
      { symbol: 'L_0', meaning: 'Longitud propia (medida en reposo)', unit: 'm' },
    ],
    questions: [
      { id: 'q1', prompt: 'A v = 0.6c, el factor γ vale…', options: ['1.25', '1.6', '0.8'], correct: 0, feedback: '1/√(1 − 0.36) = 1/0.8 = 1.25.' },
      { id: 'q2', prompt: 'Un astronauta vuelve de un viaje a gran velocidad. Comparado con su gemelo…', options: ['Es más joven', 'Es más viejo', 'Tienen la misma edad'], correct: 0, feedback: 'Su reloj marcó menos tiempo: Δτ = Δt/γ.' },
      { id: 'q3', prompt: '¿Por qué no notamos estos efectos en un coche?', options: ['Porque v ≪ c y γ ≈ 1', 'Porque solo afectan a la luz', 'Porque el coche no es un reloj'], correct: 0, feedback: 'A 100 km/h, γ − 1 ≈ 4·10⁻¹⁵.' },
    ],
    assumptions: ['Velocidades constantes; aceleración y giro instantáneos en el viaje.', 'Vida media del muon en reposo: 2.197 µs.'],
    limitations: ['Un viaje real necesitaría acelerar durante meses; la relatividad general describe esas fases.', 'No se modela la pérdida de energía de los muones en el aire.'],
    numerics: [{ title: 'Relojes', body: 'Se integra el tiempo de la Tierra con pasos fijos y el tiempo propio con dτ = dt/γ (exacto para velocidad constante). Cada muon tiene una vida propia aleatoria con distribución exponencial.' }],
  },
};
