import { formatNumber, texNumber } from '../../utilities/format';
/**
 * One-dimensional collision of two carts on a track, optionally with rolling friction.
 *
 * Between collisions each cart moves with constant velocity (or constant deceleration
 * μ_r·g until it stops), so positions are advanced exactly; the contact instant is
 * computed analytically (a quadratic in each interval) and the
 * velocities after the impact follow from conservation of momentum and the
 * coefficient of restitution e (e = 1 elastic, e = 0 perfectly inelastic).
 */
import type { Diagnostic, ExperimentContext, GuidedExperiment, Measurement, ParamSpec, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

export interface CollisionParams {
  m1: number; v1: number; x1: number;
  m2: number; v2: number; x2: number;
  e: number;
  /** Rolling friction coefficient between carts and track (0 = ideal track). */
  mu: number;
  showMomentum: boolean;
  showVelocity: boolean;
}

/** Physical length of each cart (m) and of the track. */
export const CART = 0.8;
export const TRACK = 12;
/** Gravity used for the rolling friction (m/s²). */
export const G_TRACK = 9.81;

const defaults: CollisionParams = { m1: 2, v1: 3, x1: 2, m2: 1, v2: 0, x2: 7, e: 1, mu: 0, showMomentum: true, showVelocity: true };

const params: ParamSpec[] = [
  { kind: 'number', key: 'm1', label: 'Masa del carro 1', symbol: 'm₁', unit: 'kg', min: 0.1, max: 20, limits: [1e-6, 1e9], step: 0.1, precision: 1, group: 'cart1', level: 'explore' },
  { kind: 'number', key: 'v1', label: 'Velocidad del carro 1', symbol: 'v₁', unit: 'm/s', min: -10, max: 10, limits: [-1e5, 1e5], step: 0.1, precision: 1, group: 'cart1', level: 'explore', description: 'Positiva hacia la derecha.' },
  { kind: 'number', key: 'm2', label: 'Masa del carro 2', symbol: 'm₂', unit: 'kg', min: 0.1, max: 20, limits: [1e-6, 1e9], step: 0.1, precision: 1, group: 'cart2', level: 'explore' },
  { kind: 'number', key: 'v2', label: 'Velocidad del carro 2', symbol: 'v₂', unit: 'm/s', min: -10, max: 10, limits: [-1e5, 1e5], step: 0.1, precision: 1, group: 'cart2', level: 'explore' },
  { kind: 'number', key: 'e', label: 'Coeficiente de restitución', symbol: 'e', min: 0, max: 1, step: 0.01, precision: 2, group: 'impact', level: 'explore', description: '1: choque elástico (rebotan sin perder energía). 0: perfectamente inelástico (quedan unidos).' },
  { kind: 'number', key: 'mu', label: 'Rozamiento con la pista', symbol: 'μ_r', min: 0, max: 0.5, limits: [0, 100], step: 0.005, precision: 3, group: 'impact', level: 'learn', description: 'Rozamiento de rodadura: cada carro frena con a = μ_r·g hasta pararse (ruedas de un carrito ≈ 0.01; un bloque deslizando sobre madera ≈ 0.3). 0 = pista ideal.' },
  { kind: 'number', key: 'x1', label: 'Posición inicial del carro 1', symbol: 'x₁', unit: 'm', min: 0.5, max: 11.5, step: 0.1, precision: 1, group: 'cart1', level: 'advanced' },
  { kind: 'number', key: 'x2', label: 'Posición inicial del carro 2', symbol: 'x₂', unit: 'm', min: 0.5, max: 11.5, step: 0.1, precision: 1, group: 'cart2', level: 'advanced' },
  { kind: 'boolean', key: 'showMomentum', label: 'Barras de momento', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showVelocity', label: 'Vectores velocidad', group: 'display', level: 'explore', resets: false },
];

/* ------------------------------------------------------------------ physics */

export interface CollisionOutcome { t: number; x: number; u1: number; u2: number; w1: number; w2: number; /** Positions of the carts at the impact. */ x1: number; x2: number }

export interface CollisionState {
  t: number;
  x1: number; x2: number;
  v1: number; v2: number;
  /** First impact (velocities before u, after w). */
  impact: CollisionOutcome | null;
  /** Number of impacts (> 1 only with e = 0 resting contact; kept for safety). */
  impacts: number;
  finished: boolean;
  /** Energy dissipated by friction with the track (J). */
  Wr: number;
}

/** Velocities after a 1D impact with restitution e. */
export function afterImpact(m1: number, u1: number, m2: number, u2: number, e: number): { w1: number; w2: number } {
  const P = m1 * u1 + m2 * u2, M = m1 + m2;
  return { w1: (P + m2 * e * (u2 - u1)) / M, w2: (P + m1 * e * (u1 - u2)) / M };
}

export const momentum = (p: CollisionParams, v1: number, v2: number): number => p.m1 * v1 + p.m2 * v2;
export const kinetic = (p: CollisionParams, v1: number, v2: number): number => 0.5 * p.m1 * v1 * v1 + 0.5 * p.m2 * v2 * v2;

export function createState(p: CollisionParams): CollisionState {
  return { t: 0, x1: p.x1, x2: p.x2, v1: p.v1, v2: p.v2, impact: null, impacts: 0, finished: false, Wr: 0 };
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
  let tau = v > 0 ? TRACK / v : 4;
  // With friction the carts may stop much sooner than they cross the track.
  if (p.mu > 0 && v > 0) tau = Math.min(tau, Math.max(v / (p.mu * G_TRACK), 1e-9));
  return tau > 30 ? tau / 30 : tau < 0.5 ? tau / 0.5 : 1;
}

/** Earliest t in (0, h] with c0 + c1 t + c2 t² = 0, or null. */
function firstRoot(c0: number, c1: number, c2: number, h: number): number | null {
  const roots: number[] = [];
  if (Math.abs(c2) < 1e-300) { if (c1 !== 0) roots.push(-c0 / c1); }
  else {
    const disc = c1 * c1 - 4 * c2 * c0;
    if (disc >= 0) { const r = Math.sqrt(disc); const q = -0.5 * (c1 + Math.sign(c1 || 1) * r); roots.push(q / c2); if (q !== 0) roots.push(c0 / q); }
  }
  let best: number | null = null;
  for (const t of roots) if (t >= 0 && t <= h && (best === null || t < best)) best = t;
  return best;
}

/** Step with rolling friction: piecewise-constant decelerations, exact positions and contact time. */
function stepWithFriction(s: CollisionState, p: CollisionParams, dt: number): void {
  const a = p.mu * G_TRACK;
  let left = dt;
  for (let guard = 0; guard < 12 && left > 0; guard++) {
    const a1 = s.v1 !== 0 ? -Math.sign(s.v1) * a : 0;
    const a2 = s.v2 !== 0 ? -Math.sign(s.v2) * a : 0;
    const ts1 = s.v1 !== 0 ? Math.abs(s.v1) / a : Infinity;
    const ts2 = s.v2 !== 0 ? Math.abs(s.v2) / a : Infinity;
    let h = Math.min(left, ts1, ts2);
    // Signed separation D = x2 − x1; contact when |D| = CART while closing.
    const D0 = s.x2 - s.x1, dv = s.v2 - s.v1, da = a2 - a1;
    const sgn = Math.sign(D0) || 1;
    let hit = false;
    if (approaching(s) || (sgn * da < 0)) {
      const tc = firstRoot(D0 - sgn * CART, dv, 0.5 * da, h);
      if (tc !== null && sgn * (dv + da * tc) < 0) { h = tc; hit = true; }
    }
    const move = (x: number, v: number, acc: number) => x + v * h + 0.5 * acc * h * h;
    const nx1 = move(s.x1, s.v1, a1), nx2 = move(s.x2, s.v2, a2);
    const nv1 = h === ts1 ? 0 : s.v1 + a1 * h, nv2 = h === ts2 ? 0 : s.v2 + a2 * h;
    s.Wr += p.m1 * a * Math.abs(nx1 - s.x1) + p.m2 * a * Math.abs(nx2 - s.x2);
    s.x1 = nx1; s.x2 = nx2; s.v1 = nv1; s.v2 = nv2;
    s.t += h;
    left -= h;
    if (hit) {
      const leftCart = s.x1 < s.x2 ? 1 : 2;
      const { w1, w2 } = afterImpact(p.m1, s.v1, p.m2, s.v2, p.e);
      if (!s.impact) s.impact = { t: s.t, x: (leftCart === 1 ? s.x1 : s.x2) + CART / 2, u1: s.v1, u2: s.v2, w1, w2, x1: s.x1, x2: s.x2 };
      s.impacts++;
      s.v1 = w1;
      s.v2 = w2;
      const g = Math.abs(s.x2 - s.x1) - CART;
      if (g < 0) { if (leftCart === 1) s.x1 += g; else s.x2 += g; }
    }
  }
  if (left > 0) s.t += left;
  // With friction everything stops in a finite time: the run ends when both carts are at rest
  // (even past the end of the drawn track), with a generous safety limit.
  if (s.v1 === 0 && s.v2 === 0) s.finished = true;
  const vmax = Math.max(Math.abs(p.v1), Math.abs(p.v2));
  if (s.t >= 60 * collisionSpeed(p) + (4 * vmax) / a) s.finished = true;
}

export function step(s: CollisionState, p: CollisionParams, dt: number): void {
  if (s.finished) return;
  if (p.mu > 0) return stepWithFriction(s, p, dt);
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
      if (!s.impact) s.impact = { t: s.t, x: (leftCart === 1 ? s.x1 : s.x2) + CART / 2, u1: s.v1, u2: s.v2, w1, w2, x1: s.x1, x2: s.x2 };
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
  {
    id: 'gentle-touch',
    title: 'Llegar justo',
    objective: 'Con rozamiento en la pista, lanza el carro 1 para que llegue al carro 2 a menos de 0.5 m/s, pero sin quedarse corto.',
    setup: { m1: 2, v1: 6, m2: 1, v2: 0, x1: 2, x2: 7, e: 0.6, mu: 0.2 },
    instructions: ['Ejecuta y mira en Datos la velocidad con la que llega al choque (u₁).', 'Baja v₁ poco a poco.', 'Si se para antes de chocar, súbela un poco.'],
    hints: ['El rozamiento frena con a = μg; hasta el otro carro hay 7 − 2 − 0.8 = 4.2 m.', 'Llega parado si v₁² = 2μg·d: v₁ = √(2 · 0.2 · 9.81 · 4.2) ≈ 4.06 m/s. Necesitas un poco más.'],
    explanation: 'Con deceleración constante μg, la velocidad al llegar cumple u₁² = v₁² − 2μg·d. Cerca del valor mínimo √(2μg·d), un pequeño cambio de v₁ cambia mucho u₁: es como frenar un coche justo antes de un obstáculo. Es la misma ecuación de la distancia de frenado d = v²/(2μg).',
    scoreLabel: 'Velocidad al llegar',
    scoreUnit: 'm/s',
    scoreBetter: 'min',
    check: (ctx) => {
      const i = imp(ctx), p = ctx.params;
      if (!(p.mu > 0)) return { done: false, progress: 'Deja el rozamiento con la pista activado.' };
      if (i && Math.abs(i.u1) < 0.5 && p.v2 === 0) return { done: true, score: Math.abs(i.u1) };
      if (i) return { done: false, progress: `Llega a ${formatNumber(Math.abs(i.u1))} m/s: lánzalo más despacio.` };
      if (ctx.state.finished) return { done: false, progress: 'Se paró antes de chocar: lánzalo un poco más rápido.' };
      return { done: false, progress: 'Ejecuta hasta el choque.' };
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
    { id: 'billiard', label: 'Billar', description: 'Masas iguales, elástico: intercambian velocidades.', params: { m1: 1, m2: 1, v1: 3, v2: 0, e: 1, mu: 0 } },
    { id: 'stick', label: 'Se quedan pegados', description: 'e = 0.', params: { m1: 2, m2: 1, v1: 3, v2: 0, e: 0, mu: 0 } },
    { id: 'wall', label: 'Contra algo pesado', description: 'El carro ligero rebota.', params: { m1: 0.5, m2: 15, v1: 3, v2: 0, e: 1, mu: 0 } },
    { id: 'head-on', label: 'Frontal', description: 'Los dos carros se acercan.', params: { m1: 1, m2: 1, v1: 2, v2: -2, e: 1, mu: 0 } },
    { id: 'friction', label: 'Con rozamiento', description: 'Bloques que deslizan: se frenan antes y después del choque.', params: { m1: 2, m2: 1, v1: 4, v2: 0, e: 0.6, mu: 0.08 } },
    { id: 'truck', label: 'Camión y coche', description: 'Masa grande contra masa pequeña, inelástico.', params: { m1: 15, m2: 1, v1: 2, v2: 0, e: 0.2, mu: 0 } },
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
    // With friction the velocities just before the impact are lower than the initial ones.
    const pred = p.mu > 0 ? (i ? afterImpact(p.m1, i.u1, p.m2, i.u2, p.e) : { w1: NaN, w2: NaN }) : afterImpact(p.m1, p.v1, p.m2, p.v2, p.e);
    const willHit = p.mu > 0 ? !!i : p.x1 < p.x2 ? p.v1 > p.v2 : p.v2 > p.v1;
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
      ...(p.mu > 0 ? [
        { id: 'u1', label: 'v₁ justo antes del choque', symbol: 'v₁', value: i ? i.u1 : null, unit: 'm/s', precision: 4, level: 'learn', kind: 'result', note: 'El rozamiento ya lo ha frenado' } as Measurement,
        { id: 'Wr', label: 'Energía disipada por la pista', symbol: 'W_r', value: s.Wr, unit: 'J', precision: 3, level: 'learn', kind: 'live' } as Measurement,
        { id: 'd2', label: 'Recorrido del carro 2 tras el choque', symbol: 'd₂', value: i && s.finished ? Math.abs(s.x2 - i.x2) : null, unit: 'm', precision: 4, level: 'learn', kind: 'result', note: 'Fórmula: d = v₂′²/(2μ_r g)' } as Measurement,
      ] : []),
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
    const out: Diagnostic[] = [{ id: 'exact', level: 'info', message: p.mu > 0
      ? 'Movimiento uniformemente decelerado (a = μ_r g) entre choques, con el instante de contacto exacto; el choque es instantáneo y conserva el momento.'
      : 'Movimiento uniforme entre choques (exacto) y choque instantáneo calculado con conservación del momento y el coeficiente de restitución.' }];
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
