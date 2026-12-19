import { formatNumber, texNumber } from '../../utilities/format';
/**
 * One-dimensional collision of two carts on a frictionless track.
 *
 * Between collisions the carts move at constant velocity, so positions are
 * advanced exactly; the contact instant is computed analytically and the
 * velocities after the impact follow from conservation of momentum and the
 * coefficient of restitution e (e = 1 elastic, e = 0 perfectly inelastic).
 */
import type { Diagnostic, ExperimentContext, GuidedExperiment, Measurement, ParamSpec, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

export interface CollisionParams {
  m1: number; v1: number; x1: number;
  m2: number; v2: number; x2: number;
  e: number;
  showMomentum: boolean;
  showVelocity: boolean;
}

/** Physical length of each cart (m) and of the track. */
export const CART = 0.8;
export const TRACK = 12;

const defaults: CollisionParams = { m1: 2, v1: 3, x1: 2, m2: 1, v2: 0, x2: 7, e: 1, showMomentum: true, showVelocity: true };

const params: ParamSpec[] = [
  { kind: 'number', key: 'm1', label: 'Masa del carro 1', symbol: 'm₁', unit: 'kg', min: 0.1, max: 20, limits: [1e-6, 1e9], step: 0.1, precision: 1, group: 'cart1', level: 'explore' },
  { kind: 'number', key: 'v1', label: 'Velocidad del carro 1', symbol: 'v₁', unit: 'm/s', min: -10, max: 10, limits: [-1e5, 1e5], step: 0.1, precision: 1, group: 'cart1', level: 'explore', description: 'Positiva hacia la derecha.' },
  { kind: 'number', key: 'm2', label: 'Masa del carro 2', symbol: 'm₂', unit: 'kg', min: 0.1, max: 20, limits: [1e-6, 1e9], step: 0.1, precision: 1, group: 'cart2', level: 'explore' },
  { kind: 'number', key: 'v2', label: 'Velocidad del carro 2', symbol: 'v₂', unit: 'm/s', min: -10, max: 10, limits: [-1e5, 1e5], step: 0.1, precision: 1, group: 'cart2', level: 'explore' },
  { kind: 'number', key: 'e', label: 'Coeficiente de restitución', symbol: 'e', min: 0, max: 1, step: 0.01, precision: 2, group: 'impact', level: 'explore', description: '1: choque elástico (rebotan sin perder energía). 0: perfectamente inelástico (quedan unidos).' },
  { kind: 'number', key: 'x1', label: 'Posición inicial del carro 1', symbol: 'x₁', unit: 'm', min: 0.5, max: 11.5, step: 0.1, precision: 1, group: 'cart1', level: 'advanced' },
  { kind: 'number', key: 'x2', label: 'Posición inicial del carro 2', symbol: 'x₂', unit: 'm', min: 0.5, max: 11.5, step: 0.1, precision: 1, group: 'cart2', level: 'advanced' },
  { kind: 'boolean', key: 'showMomentum', label: 'Barras de momento', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showVelocity', label: 'Vectores velocidad', group: 'display', level: 'explore', resets: false },
];

/* ------------------------------------------------------------------ physics */

export interface CollisionOutcome { t: number; x: number; u1: number; u2: number; w1: number; w2: number }

export interface CollisionState {
  t: number;
  x1: number; x2: number;
  v1: number; v2: number;
  /** First impact (velocities before u, after w). */
  impact: CollisionOutcome | null;
  /** Number of impacts (> 1 only with e = 0 resting contact; kept for safety). */
  impacts: number;
  finished: boolean;
}

/** Velocities after a 1D impact with restitution e. */
export function afterImpact(m1: number, u1: number, m2: number, u2: number, e: number): { w1: number; w2: number } {
  const P = m1 * u1 + m2 * u2, M = m1 + m2;
  return { w1: (P + m2 * e * (u2 - u1)) / M, w2: (P + m1 * e * (u1 - u2)) / M };
}

export const momentum = (p: CollisionParams, v1: number, v2: number): number => p.m1 * v1 + p.m2 * v2;
export const kinetic = (p: CollisionParams, v1: number, v2: number): number => 0.5 * p.m1 * v1 * v1 + 0.5 * p.m2 * v2 * v2;

export function createState(p: CollisionParams): CollisionState {
  return { t: 0, x1: p.x1, x2: p.x2, v1: p.v1, v2: p.v2, impact: null, impacts: 0, finished: false };
}

/** Will the carts meet (given their order on the track)? */
function approaching(s: CollisionState): boolean {
  return s.x1 < s.x2 ? s.v1 > s.v2 : s.v2 > s.v1;
}

/**
 * Playback scale: real time for everyday carts; slow motion when they cross the
 * track in under half a second, fast forward when they take more than 30 s.
 */
export function collisionSpeed(p: CollisionParams): number {
  const v = Math.max(Math.abs(p.v1), Math.abs(p.v2));
  const tau = v > 0 ? TRACK / v : 4;
  return tau > 30 ? tau / 30 : tau < 0.5 ? tau / 0.5 : 1;
}

export function step(s: CollisionState, p: CollisionParams, dt: number): void {
  if (s.finished) return;
  let left = dt;
  for (let guard = 0; guard < 4 && left > 0; guard++) {
    const leftCart = s.x1 < s.x2 ? 1 : 2;
    const gap = Math.abs(s.x2 - s.x1) - CART;
    const closing = approaching(s) ? Math.abs(s.v1 - s.v2) : 0;
    const tHit = closing > 0 ? Math.max(0, gap / closing) : Infinity;
    if (tHit <= left) {
      s.x1 += s.v1 * tHit;
      s.x2 += s.v2 * tHit;
      s.t += tHit;
      left -= tHit;
      const { w1, w2 } = afterImpact(p.m1, s.v1, p.m2, s.v2, p.e);
      if (!s.impact) s.impact = { t: s.t, x: (leftCart === 1 ? s.x1 : s.x2) + CART / 2, u1: s.v1, u2: s.v2, w1, w2 };
      s.impacts++;
      s.v1 = w1;
      s.v2 = w2;
      // Remove round-off overlap so the carts never interpenetrate.
      const g = Math.abs(s.x2 - s.x1) - CART;
      if (g < 0) { if (leftCart === 1) s.x1 += g; else s.x2 += g; }
      continue;
    }
    s.x1 += s.v1 * left;
    s.x2 += s.v2 * left;
    s.t += left;
    left = 0;
  }
  // Done when nothing else can happen: no impact pending and either both carts
  // left the track or enough time passed after the impact / start.
  if (!approaching(s)) {
    const out = (x: number) => x < -CART || x > TRACK + CART;
    const tRef = s.impact ? s.impact.t : 0;
    if ((out(s.x1) && out(s.x2)) || s.t >= tRef + 3 * collisionSpeed(p)) s.finished = true;
  }
  if (s.t >= 60 * collisionSpeed(p)) s.finished = true;
}

/* ------------------------------------------------------------------ experiments */

type Ctx = ExperimentContext<CollisionParams, CollisionState>;
const imp = (ctx: Ctx) => ctx.state.impact;

const experiments: GuidedExperiment<CollisionParams, CollisionState>[] = [
  {
    id: 'conservation',
    title: 'El momento total se conserva',
    objective: 'Haz chocar dos carros de masas distintas con un choque que no sea elástico (e < 1) y compara el momento antes y después.',
    setup: { m1: 2, v1: 3, m2: 2, v2: 0, x1: 2, x2: 7, e: 1 },
    instructions: ['Cambia una de las masas para que sean distintas.', 'Baja el coeficiente de restitución (por ejemplo a 0.5).', 'Ejecuta y compara el momento total antes y después en Datos.'],
    hints: ['p = m·v. El momento total es la suma de los dos, con signo.'],
    explanation: 'En el choque cada carro empuja al otro con la misma fuerza y durante el mismo tiempo (tercera ley de Newton): lo que gana uno lo pierde el otro. Por eso el momento total m₁v₁ + m₂v₂ es el mismo antes y después, aunque se pierda energía cinética.',
    scoreLabel: 'Cambio del momento total',
    scoreUnit: 'kg·m/s',
    scoreBetter: 'min',
    check: (ctx) => {
      const i = imp(ctx), p = ctx.params;
      if (i && p.m1 !== p.m2 && p.e < 1) return { done: true, score: Math.abs(momentum(p, i.w1, i.w2) - momentum(p, i.u1, i.u2)) };
      return { done: false, progress: p.m1 === p.m2 ? 'Usa masas distintas.' : p.e >= 1 ? 'Usa e < 1.' : 'Ejecuta hasta el choque.' };
    },
  },
  {
    id: 'swap',
    title: 'Intercambio de velocidades',
    objective: 'Consigue que el carro 1 se quede completamente parado tras chocar con el carro 2 en reposo.',
    setup: { m1: 2, v1: 3, m2: 1, v2: 0, x1: 2, x2: 7, e: 0.6 },
    instructions: ['Prueba distintas masas y coeficientes de restitución.', 'El carro 2 debe empezar en reposo.', 'Ejecuta hasta el choque.'],
    hints: ['Piensa en las bolas de billar.', 'Necesitas masas iguales y un choque elástico.'],
    explanation: 'Con masas iguales y choque elástico (e = 1), las ecuaciones dan v₁′ = v₂ y v₂′ = v₁: los carros se intercambian las velocidades. Es lo que pasa en el billar o en el péndulo de Newton.',
    check: (ctx) => {
      const i = imp(ctx), p = ctx.params;
      if (i && p.v2 === 0 && Math.abs(i.w1) < 1e-9 && p.v1 !== 0) return { done: true };
      return { done: false, progress: i ? `Tras el choque v₁′ = ${i.w1.toFixed(2)} m/s.` : 'Ejecuta hasta el choque.' };
    },
  },
  {
    id: 'stick',
    title: 'Quedarse pegados',
    objective: 'Haz un choque perfectamente inelástico y mide qué fracción de la energía cinética se pierde.',
    setup: { m1: 2, v1: 3, m2: 1, v2: 0, x1: 2, x2: 7, e: 1 },
    instructions: ['Pon el coeficiente de restitución a 0.', 'Ejecuta hasta el choque.', 'Compara la energía cinética antes y después.'],
    hints: ['Con e = 0 los carros siguen juntos con v = (m₁v₁ + m₂v₂)/(m₁ + m₂).'],
    explanation: 'Con e = 0 los carros quedan unidos. El momento se conserva, pero se pierde toda la energía cinética que no es necesaria para mover el conjunto: con m₁ = 2 kg, m₂ = 1 kg y v₂ = 0 se pierde un tercio. Esa energía se va en deformación, calor y sonido.',
    scoreLabel: 'Energía cinética perdida',
    scoreUnit: '%',
    scoreBetter: 'max',
    check: (ctx) => {
      const i = imp(ctx), p = ctx.params;
      if (i && p.e === 0) return { done: true, score: (1 - kinetic(p, i.w1, i.w2) / kinetic(p, i.u1, i.u2)) * 100 };
      return { done: false, progress: p.e !== 0 ? 'Pon e = 0.' : 'Ejecuta hasta el choque.' };
    },
  },
  {
    id: 'bounce',
    title: 'Rebotar hacia atrás',
    objective: 'Consigue que el carro 1 rebote (salga hacia la izquierda) al chocar contra el carro 2 en reposo.',
    setup: { m1: 2, v1: 3, m2: 1, v2: 0, x1: 2, x2: 7, e: 1 },
    instructions: ['Con m₁ > m₂ el carro 1 sigue adelante.', 'Cambia las masas y ejecuta de nuevo.'],
    hints: ['Un balón rebota contra una pared; un camión no rebota contra un balón.'],
    explanation: 'En un choque elástico contra un carro en reposo, v₁′ = (m₁ − m₂)/(m₁ + m₂)·v₁: si m₂ > m₁ la velocidad cambia de signo y el carro 1 rebota. Cuanto más pesado es el obstáculo, más se parece a rebotar contra una pared (v₁′ → −v₁).',
    scoreLabel: 'Relación de masas m₂/m₁',
    scoreBetter: 'max',
    check: (ctx) => {
      const i = imp(ctx), p = ctx.params;
      if (i && p.v2 === 0 && p.v1 > 0 && i.w1 < 0) return { done: true, score: p.m2 / p.m1 };
      return { done: false, progress: i ? `v₁′ = ${i.w1.toFixed(2)} m/s: todavía no rebota.` : 'Ejecuta hasta el choque.' };
    },
  },
];

/* ------------------------------------------------------------------ model */

const f = (v: number, d = 3) => texNumber(v, d);

export const collisionModel: SimulationModel<CollisionParams, CollisionState> = {
  id: 'collisions',
  version: 1,
  meta: {
    title: 'Choques y momento',
    shortTitle: 'Choques',
    area: 'Mecánica',
    summary: 'Dos carros chocan en una pista sin rozamiento: conservación del momento, choques elásticos e inelásticos.',
    difficulty: 'Inicial',
    durationMin: 10,
    objectives: ['Aplicar la conservación del momento lineal.', 'Distinguir choques elásticos e inelásticos.', 'Calcular la energía perdida en un choque.'],
    accent: '--lab-collisions',
  },
  groups: [
    { id: 'cart1', label: 'Carro 1' },
    { id: 'cart2', label: 'Carro 2' },
    { id: 'impact', label: 'Choque' },
    { id: 'display', label: 'Visualización' },
  ],
  params,
  defaults,
  presets: [
    { id: 'billiard', label: 'Billar', description: 'Masas iguales, elástico: intercambian velocidades.', params: { m1: 1, m2: 1, v1: 3, v2: 0, e: 1 } },
    { id: 'stick', label: 'Se quedan pegados', description: 'e = 0.', params: { m1: 2, m2: 1, v1: 3, v2: 0, e: 0 } },
    { id: 'wall', label: 'Contra algo pesado', description: 'El carro ligero rebota.', params: { m1: 0.5, m2: 15, v1: 3, v2: 0, e: 1 } },
    { id: 'head-on', label: 'Frontal', description: 'Los dos carros se acercan.', params: { m1: 1, m2: 1, v1: 2, v2: -2, e: 1 } },
    { id: 'truck', label: 'Camión y coche', description: 'Masa grande contra masa pequeña, inelástico.', params: { m1: 15, m2: 1, v1: 2, v2: 0, e: 0.2 } },
  ],
  validate(raw) {
    const r = validateScalars<CollisionParams>(raw, params, defaults);
    const P = r.params;
    if (Math.abs(P.x2 - P.x1) < CART) {
      r.issues.push({ key: 'x2', message: 'Los carros se solapaban: se ha separado el carro 2.', severity: 'corrected' });
      P.x2 = Math.min(11.5, P.x1 + CART + 0.1);
      if (Math.abs(P.x2 - P.x1) < CART) P.x1 = P.x2 - CART - 0.1;
    }
    return r;
  },
  createState,
  cloneState: (s) => ({ ...s, impact: s.impact ? { ...s.impact } : null }),
  step,
  dt: (p) => collisionSpeed(p) / 120,
  stepQuantum: (p) => 0.05 * collisionSpeed(p),
  defaultSpeed: collisionSpeed,
  time: (s) => s.t,
  status: (s) => ({
    finished: s.finished,
    outcome: s.finished ? (s.impact ? `Tras el choque: v₁′ = ${formatNumber(s.impact.w1)} m/s, v₂′ = ${formatNumber(s.impact.w2)} m/s` : 'Los carros no llegan a chocar') : undefined,
  }),
  measurements(s, p) {
    const i = s.impact;
    const K0 = kinetic(p, p.v1, p.v2);
    const pred = afterImpact(p.m1, p.v1, p.m2, p.v2, p.e);
    const willHit = p.x1 < p.x2 ? p.v1 > p.v2 : p.v2 > p.v1;
    const m: Measurement[] = [
      { id: 't', label: 'Tiempo', symbol: 't', value: s.t, unit: 's', precision: 2, level: 'explore', kind: 'live' },
      { id: 'v1', label: 'Velocidad carro 1', symbol: 'v₁', value: s.v1, unit: 'm/s', precision: 3, level: 'explore', kind: 'live' },
      { id: 'v2', label: 'Velocidad carro 2', symbol: 'v₂', value: s.v2, unit: 'm/s', precision: 3, level: 'explore', kind: 'live' },
      { id: 'p', label: 'Momento total', symbol: 'p', value: momentum(p, s.v1, s.v2), unit: 'kg·m/s', precision: 3, level: 'explore', kind: 'live' },
      { id: 'K', label: 'Energía cinética total', symbol: 'K', value: kinetic(p, s.v1, s.v2), unit: 'J', precision: 3, level: 'learn', kind: 'live' },
      { id: 'w1', label: 'v₁ después del choque', symbol: 'v₁′', value: i ? i.w1 : null, unit: 'm/s', precision: 4, level: 'explore', kind: 'result' },
      { id: 'w2', label: 'v₂ después del choque', symbol: 'v₂′', value: i ? i.w2 : null, unit: 'm/s', precision: 4, level: 'explore', kind: 'result' },
      { id: 'Kloss', label: 'Energía perdida en el choque', symbol: 'ΔK', value: i ? kinetic(p, i.u1, i.u2) - kinetic(p, i.w1, i.w2) : null, unit: 'J', precision: 4, level: 'learn', kind: 'result' },
      { id: 'J', label: 'Impulso sobre el carro 2', symbol: 'J = Δp₂', value: i ? p.m2 * (i.w2 - i.u2) : null, unit: 'N·s', precision: 4, level: 'learn', kind: 'result' },
      { id: 'p0', label: 'Momento total inicial', symbol: 'm₁v₁ + m₂v₂', value: momentum(p, p.v1, p.v2), unit: 'kg·m/s', precision: 3, level: 'explore', kind: 'predicted' },
      { id: 'K0', label: 'Energía cinética inicial', symbol: 'K₀', value: K0, unit: 'J', precision: 3, level: 'learn', kind: 'predicted' },
      { id: 'pw1', label: 'v₁′ (fórmula)', symbol: 'v₁′', value: willHit ? pred.w1 : null, unit: 'm/s', precision: 4, level: 'learn', kind: 'predicted', note: willHit ? undefined : 'No chocan' },
      { id: 'pw2', label: 'v₂′ (fórmula)', symbol: 'v₂′', value: willHit ? pred.w2 : null, unit: 'm/s', precision: 4, level: 'learn', kind: 'predicted' },
      { id: 'vcm', label: 'Velocidad del centro de masas', symbol: 'v_cm', value: momentum(p, p.v1, p.v2) / (p.m1 + p.m2), unit: 'm/s', precision: 4, level: 'advanced', kind: 'predicted' },
    ];
    return m;
  },
  series: [
    { id: 'v1', label: 'v₁', unit: 'm/s', color: '--sci-position', sample: (s) => s.v1 },
    { id: 'v2', label: 'v₂', unit: 'm/s', color: '--sci-velocity', sample: (s) => s.v2 },
    { id: 'p1', label: 'p₁', unit: 'kg·m/s', color: '--sci-position', sample: (s, p) => p.m1 * s.v1 },
    { id: 'p2', label: 'p₂', unit: 'kg·m/s', color: '--sci-velocity', sample: (s, p) => p.m2 * s.v2 },
    { id: 'p', label: 'p total', unit: 'kg·m/s', color: '--sci-momentum', sample: (s, p) => momentum(p, s.v1, s.v2) },
    { id: 'K1', label: 'K₁', unit: 'J', color: '--sci-position', sample: (s, p) => 0.5 * p.m1 * s.v1 * s.v1 },
    { id: 'K2', label: 'K₂', unit: 'J', color: '--sci-velocity', sample: (s, p) => 0.5 * p.m2 * s.v2 * s.v2 },
    { id: 'K', label: 'K total', unit: 'J', color: '--sci-energy', sample: (s, p) => kinetic(p, s.v1, s.v2) },
    { id: 'x1', label: 'x₁', unit: 'm', color: '--sci-position', sample: (s) => s.x1 },
    { id: 'x2', label: 'x₂', unit: 'm', color: '--sci-velocity', sample: (s) => s.x2 },
  ],
  charts: [
    { id: 'v', title: 'Velocidades', x: 't', y: ['v1', 'v2'], level: 'explore', symmetric: true },
    { id: 'p', title: 'Momentos', x: 't', y: ['p1', 'p2', 'p'], level: 'explore', symmetric: true },
    { id: 'K', title: 'Energía cinética', x: 't', y: ['K1', 'K2', 'K'], level: 'learn' },
    { id: 'x', title: 'Posiciones', x: 't', y: ['x1', 'x2'], level: 'learn' },
  ],
  defaultCharts: ['v', 'p'],
  diagnostics(s, p) {
    const out: Diagnostic[] = [{ id: 'exact', level: 'info', message: 'Movimiento uniforme entre choques (exacto) y choque instantáneo calculado con conservación del momento y el coeficiente de restitución.' }];
    if (s.impact) {
      const dp = momentum(p, s.impact.w1, s.impact.w2) - momentum(p, s.impact.u1, s.impact.u2);
      out.push({ id: 'dp', level: Math.abs(dp) > 1e-9 ? 'warning' : 'info', message: `Variación del momento total en el choque: ${dp.toExponential(2)} kg·m/s.` });
    }
    return out;
  },
  summarize: (s, p) => ({
    w1: s.impact ? s.impact.w1 : NaN,
    w2: s.impact ? s.impact.w2 : NaN,
    pTotal: momentum(p, p.v1, p.v2),
    lossPct: s.impact ? (1 - kinetic(p, s.impact.w1, s.impact.w2) / kinetic(p, s.impact.u1, s.impact.u2)) * 100 : NaN,
  }),
  summaryLabels: { w1: { label: 'v₁′', unit: 'm/s' }, w2: { label: 'v₂′', unit: 'm/s' }, pTotal: { label: 'p total', unit: 'kg·m/s' }, lossPct: { label: 'K perdida', unit: '%' } },
  experiments,
  learning: {
    intro: 'Cuando dos objetos chocan, las fuerzas entre ellos son enormes y muy breves, pero iguales y opuestas. Gracias a eso hay algo que no cambia: el momento lineal total. Con él, y con lo "elástico" que sea el choque, se calcula cómo salen los dos objetos.',
    concepts: [
      { title: 'Momento lineal', body: 'p = m·v, con signo según el sentido. El momento total de un sistema aislado se conserva en cualquier choque.' },
      { title: 'Choque elástico', body: 'Además del momento se conserva la energía cinética (e = 1). Los objetos rebotan sin deformarse permanentemente.' },
      { title: 'Choque inelástico', body: 'Parte de la energía cinética se convierte en deformación, calor o sonido (e < 1). Si quedan unidos (e = 0) es perfectamente inelástico y se pierde la máxima energía posible.' },
      { title: 'Coeficiente de restitución', body: 'e = (v₂′ − v₁′)/(v₁ − v₂): la velocidad con la que se separan dividida entre la velocidad con la que se acercan.' },
    ],
    equations: [
      { id: 'p', title: 'Conservación del momento', tex: 'm_1 v_1 + m_2 v_2 = m_1 v_1\' + m_2 v_2\'', level: 'explore', live: (p) => `p = ${f(p.m1, 2)}\\cdot ${f(p.v1, 2)} + ${f(p.m2, 2)}\\cdot ${f(p.v2, 2)} = ${f(momentum(p, p.v1, p.v2), 3)}\\,\\mathrm{kg\\,m/s}` },
      { id: 'e', title: 'Coeficiente de restitución', tex: 'v_2\' - v_1\' = e\\,(v_1 - v_2)', level: 'explore' },
      { id: 'w', title: 'Velocidades después', tex: 'v_1\' = \\frac{m_1 v_1 + m_2 v_2 + m_2 e (v_2 - v_1)}{m_1 + m_2}', level: 'learn', live: (p) => { const w = afterImpact(p.m1, p.v1, p.m2, p.v2, p.e); return `v_1' = ${f(w.w1, 4)},\\quad v_2' = ${f(w.w2, 4)}\\ \\mathrm{m/s}`; } },
      { id: 'inel', title: 'Perfectamente inelástico (e = 0)', tex: 'v\' = \\frac{m_1 v_1 + m_2 v_2}{m_1 + m_2}', level: 'explore' },
      { id: 'J', title: 'Impulso', tex: 'J = \\Delta p_2 = -\\Delta p_1 = \\int F\\,dt', level: 'learn' },
    ],
    variables: [
      { symbol: 'm_1,\\ m_2', meaning: 'Masas de los carros', unit: 'kg' },
      { symbol: 'v_1,\\ v_2', meaning: 'Velocidades antes del choque (+ hacia la derecha)', unit: 'm/s' },
      { symbol: "v_1',\\ v_2'", meaning: 'Velocidades después del choque', unit: 'm/s' },
      { symbol: 'e', meaning: 'Coeficiente de restitución', unit: '—' },
      { symbol: 'p', meaning: 'Momento lineal', unit: 'kg·m/s' },
    ],
    questions: [
      { id: 'q1', prompt: 'En un choque perfectamente inelástico se conserva…', options: ['Solo la energía cinética', 'Solo el momento', 'Las dos', 'Ninguna'], correct: 1, feedback: 'El momento se conserva siempre (sistema aislado); la energía cinética no.' },
      { id: 'q2', prompt: 'Una bola de billar choca de frente y elásticamente con otra igual en reposo. Después…', options: ['Las dos se mueven a la mitad de velocidad', 'La primera se para y la segunda sale con la velocidad de la primera', 'Las dos rebotan'], correct: 1, feedback: 'Masas iguales y e = 1: intercambian velocidades.' },
      { id: 'q3', prompt: 'Un camión choca con un mosquito. ¿Quién sufre una fuerza mayor?', options: ['El camión', 'El mosquito', 'Los dos la misma'], correct: 2, feedback: 'Tercera ley: las fuerzas son iguales y opuestas. Lo que cambia es la aceleración (F/m).' },
    ],
    assumptions: ['Pista horizontal sin rozamiento.', 'Choque instantáneo y frontal (una dimensión).', 'Carros rígidos de 0.8 m de longitud.'],
    limitations: ['En un choque real la fuerza dura un tiempo finito y su forma depende de los materiales.', 'El coeficiente de restitución real depende de la velocidad del impacto.'],
    numerics: [{ title: 'Solución exacta', body: 'Entre choques las velocidades son constantes, así que las posiciones se calculan sin error. El instante del contacto se obtiene resolviendo hueco/velocidad de acercamiento, independientemente del paso de tiempo.' }],
  },
};
