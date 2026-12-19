import { formatNumber, texNumber } from '../../utilities/format';
import { RK4 } from '../core/numerics';
import type { Diagnostic, ExperimentContext, GuidedExperiment, Measurement, ParamSpec, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

export const G_SI = 6.6743e-11; // CODATA 2018, m³ kg⁻¹ s⁻²

export type CentralBody = 'earth' | 'moon' | 'mars' | 'jupiter' | 'sun' | 'custom';
export type Integrator = 'verlet' | 'rk4' | 'euler';

export const BODIES: Record<Exclude<CentralBody, 'custom'>, { label: string; M: number; R: number }> = {
  earth: { label: 'Tierra', M: 5.9722e24, R: 6371 },
  moon: { label: 'Luna', M: 7.342e22, R: 1737.4 },
  mars: { label: 'Marte', M: 6.4171e23, R: 3389.5 },
  jupiter: { label: 'Júpiter', M: 1.89813e27, R: 69911 },
  sun: { label: 'Sol', M: 1.98847e30, R: 695700 },
};

export interface OrbitParams {
  body: CentralBody;
  M: number; // kg
  R: number; // km (central body radius, for collisions)
  m: number; // kg (orbiter)
  r0: number; // km
  vt: number; // m/s (tangential, counter-clockwise positive)
  vr: number; // m/s (radial, outward positive)
  gScale: number; // multiplier of G
  integrator: Integrator;
  dt: number; // s
  trail: number; // number of recorded samples drawn
  showVelocity: boolean;
  showAcceleration: boolean;
  showPrediction: boolean;
  showApsides: boolean;
}

const defaults: OrbitParams = {
  body: 'earth',
  M: BODIES.earth.M,
  R: BODIES.earth.R,
  m: 1000,
  r0: 10000,
  vt: 5800,
  vr: 0,
  gScale: 1,
  integrator: 'verlet',
  dt: 2,
  trail: 4096,
  showVelocity: true,
  showAcceleration: false,
  showPrediction: true,
  showApsides: true,
};

const params: ParamSpec[] = [
  {
    kind: 'select', key: 'body', label: 'Cuerpo central', group: 'central', level: 'explore',
    options: [
      { value: 'earth', label: 'Tierra' },
      { value: 'moon', label: 'Luna' },
      { value: 'mars', label: 'Marte' },
      { value: 'jupiter', label: 'Júpiter' },
      { value: 'sun', label: 'Sol' },
      { value: 'custom', label: 'Personalizado' },
    ],
  },
  { kind: 'number', key: 'M', label: 'Masa central', symbol: 'M', unit: 'kg', min: 1e20, max: 1e31, limits: [1e3, 1e40], step: 1e20, scale: 'log', precision: 4, group: 'central', level: 'explore' },
  { kind: 'number', key: 'R', label: 'Radio central', symbol: 'R', unit: 'km', min: 1, max: 1e6, limits: [1e-3, 1e9], step: 1, scale: 'log', precision: 1, group: 'central', level: 'learn' },
  { kind: 'number', key: 'r0', label: 'Distancia inicial', symbol: 'r₀', unit: 'km', min: 100, max: 5e8, limits: [1e-3, 1e13], step: 10, scale: 'log', precision: 0, group: 'orbiter', level: 'explore' },
  { kind: 'number', key: 'vt', label: 'Velocidad tangencial', symbol: 'v_t', unit: 'm/s', min: -100000, max: 100000, limits: [-3e8, 3e8], step: 1, precision: 0, group: 'orbiter', level: 'explore' },
  { kind: 'number', key: 'vr', label: 'Velocidad radial', symbol: 'v_r', unit: 'm/s', min: -50000, max: 50000, limits: [-3e8, 3e8], step: 1, precision: 0, group: 'orbiter', level: 'learn' },
  { kind: 'number', key: 'm', label: 'Masa del satélite', symbol: 'm', unit: 'kg', min: 1, max: 1e9, limits: [1e-3, 1e30], step: 1, scale: 'log', precision: 0, group: 'orbiter', level: 'learn', description: 'No cambia la trayectoria (M ≫ m); sí las energías y el momento angular.' },
  { kind: 'number', key: 'gScale', label: 'Multiplicador de G', symbol: 'G/G₀', unit: '×', min: 0.1, max: 10, step: 0.01, scale: 'log', precision: 2, group: 'numerics', level: 'advanced' },
  {
    kind: 'select', key: 'integrator', label: 'Integrador', group: 'numerics', level: 'advanced',
    options: [
      { value: 'verlet', label: 'Velocity Verlet (simpléctico)' },
      { value: 'rk4', label: 'Runge–Kutta 4' },
      { value: 'euler', label: 'Euler explícito' },
    ],
  },
  { kind: 'number', key: 'dt', label: 'Paso de integración', symbol: 'Δt', unit: 's', min: 0.05, max: 3600, limits: [1e-6, 1e16], step: 0.05, scale: 'log', precision: 2, group: 'numerics', level: 'advanced' },
  { kind: 'number', key: 'trail', label: 'Longitud de la estela', unit: 'muestras', min: 50, max: 4096, step: 1, precision: 0, group: 'display', level: 'learn', resets: false },
  { kind: 'boolean', key: 'showVelocity', label: 'Vector velocidad', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showAcceleration', label: 'Vector aceleración', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showPrediction', label: 'Órbita analítica (Kepler)', group: 'display', level: 'learn', resets: false },
  { kind: 'boolean', key: 'showApsides', label: 'Periapsis y apoapsis', group: 'display', level: 'learn', resets: false },
];

/* ------------------------------------------------------------------ physics */

export const mu = (p: OrbitParams): number => G_SI * p.gScale * p.M;

export interface OrbitState {
  t: number;
  /** [x, y, vx, vy] in m and m/s, origin at the central body. */
  y: Float64Array;
  /** Cached acceleration for Velocity Verlet. */
  a: Float64Array;
  collided: { t: number; x: number; y: number } | null;
  escaped: boolean;
  E0: number; // specific energy at t = 0
  L0: number; // specific angular momentum at t = 0
  cumAngle: number;
  prevAngle: number;
  revolutions: number;
  revTimes: number[];
  minR: number;
  maxR: number;
  maxDrift: number;
}

function accelInto(muv: number, x: number, y: number, out: Float64Array, offset = 0): void {
  const r2 = x * x + y * y;
  const r = Math.sqrt(r2);
  const k = -muv / (r2 * r);
  out[offset] = k * x;
  out[offset + 1] = k * y;
}

export function specificEnergy(muv: number, s: Float64Array): number {
  const r = Math.hypot(s[0]!, s[1]!);
  return 0.5 * (s[2]! * s[2]! + s[3]! * s[3]!) - muv / r;
}
export function specificAngMom(s: Float64Array): number {
  return s[0]! * s[3]! - s[1]! * s[2]!;
}

export function createState(p: OrbitParams): OrbitState {
  const r0 = p.r0 * 1000;
  // Start on the +x axis; tangential velocity along +y (counter-clockwise).
  const y = new Float64Array([r0, 0, p.vr, p.vt]);
  const a = new Float64Array(2);
  const m = mu(p);
  accelInto(m, r0, 0, a);
  return {
    t: 0, y, a, collided: null, escaped: false,
    E0: specificEnergy(m, y), L0: specificAngMom(y),
    cumAngle: 0, prevAngle: 0, revolutions: 0, revTimes: [], minR: r0, maxR: r0, maxDrift: 0,
  };
}

const rk = new RK4(4);
const prev = new Float64Array(4);

export function step(s: OrbitState, p: OrbitParams, dt: number): void {
  if (s.collided || s.escaped) return;
  const m = mu(p);
  const st = s.y;
  prev.set(st);
  switch (p.integrator) {
    case 'verlet': {
      // Velocity Verlet (kick-drift-kick equivalent): symplectic, 2nd order, time-reversible.
      const ax = s.a[0]!, ay = s.a[1]!;
      st[0] = st[0]! + st[2]! * dt + 0.5 * ax * dt * dt;
      st[1] = st[1]! + st[3]! * dt + 0.5 * ay * dt * dt;
      accelInto(m, st[0]!, st[1]!, s.a);
      st[2] = st[2]! + 0.5 * (ax + s.a[0]!) * dt;
      st[3] = st[3]! + 0.5 * (ay + s.a[1]!) * dt;
      break;
    }
    case 'rk4': {
      rk.step((_t, yy, out) => {
        out[0] = yy[2]!;
        out[1] = yy[3]!;
        accelInto(m, yy[0]!, yy[1]!, out, 2);
      }, s.t, st, dt);
      accelInto(m, st[0]!, st[1]!, s.a);
      break;
    }
    case 'euler': {
      const ax = s.a[0]!, ay = s.a[1]!;
      st[0] = st[0]! + st[2]! * dt;
      st[1] = st[1]! + st[3]! * dt;
      st[2] = st[2]! + ax * dt;
      st[3] = st[3]! + ay * dt;
      accelInto(m, st[0]!, st[1]!, s.a);
      break;
    }
  }
  const t0 = s.t;
  s.t = t0 + dt;
  const r = Math.hypot(st[0]!, st[1]!);
  const Rm = p.R * 1000;

  // Collision with the central body: locate the crossing of r = R along the step (linear in position).
  if (r <= Rm) {
    const r0 = Math.hypot(prev[0]!, prev[1]!);
    const f = r0 - r > 0 ? Math.min(1, Math.max(0, (r0 - Rm) / (r0 - r))) : 1;
    const cx = prev[0]! + (st[0]! - prev[0]!) * f;
    const cy = prev[1]! + (st[1]! - prev[1]!) * f;
    const cr = Math.hypot(cx, cy) || 1;
    s.collided = { t: t0 + f * dt, x: (cx / cr) * Rm, y: (cy / cr) * Rm };
    st[0] = s.collided.x;
    st[1] = s.collided.y;
    s.t = s.collided.t;
    return;
  }
  s.minR = Math.min(s.minR, r);
  s.maxR = Math.max(s.maxR, r);

  // Revolutions: unwrap the polar angle; count full turns in the direction of motion.
  const ang = Math.atan2(st[1]!, st[0]!);
  let d = ang - s.prevAngle;
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  const before = s.cumAngle;
  s.cumAngle += d;
  s.prevAngle = ang;
  const turnsBefore = Math.floor(Math.abs(before) / (2 * Math.PI));
  const turnsAfter = Math.floor(Math.abs(s.cumAngle) / (2 * Math.PI));
  if (turnsAfter > turnsBefore && Math.abs(d) > 0) {
    const target = turnsAfter * 2 * Math.PI;
    const f = (target - Math.abs(before)) / Math.abs(d);
    s.revTimes.push(t0 + Math.min(1, Math.max(0, f)) * dt);
    s.revolutions = turnsAfter;
  }

  const E = specificEnergy(m, st);
  if (s.E0 !== 0) s.maxDrift = Math.max(s.maxDrift, Math.abs((E - s.E0) / s.E0));
  if (E >= 0 && r > 60 * p.r0 * 1000 && st[0]! * st[2]! + st[1]! * st[3]! > 0) s.escaped = true;
}

/* ------------------------------------------------------------------ analytic (Kepler) */

export interface OrbitalElements {
  energy: number; // J/kg
  h: number; // m²/s
  e: number;
  ex: number;
  ey: number;
  a: number | null; // m (null for parabolic)
  p: number; // semi-latus rectum, m
  rp: number; // periapsis, m
  ra: number | null; // apoapsis, m
  period: number | null; // s
  omega: number; // argument of periapsis, rad
  type: 'circular' | 'elliptical' | 'parabolic' | 'hyperbolic' | 'radial';
  vCirc: number;
  vEsc: number;
}

export function elementsFrom(muv: number, s: Float64Array): OrbitalElements {
  const x = s[0]!, y = s[1]!, vx = s[2]!, vy = s[3]!;
  const r = Math.hypot(x, y);
  const v2 = vx * vx + vy * vy;
  const energy = 0.5 * v2 - muv / r;
  const h = x * vy - y * vx;
  const rv = x * vx + y * vy;
  const ex = ((v2 - muv / r) * x - rv * vx) / muv;
  const ey = ((v2 - muv / r) * y - rv * vy) / muv;
  const e = Math.hypot(ex, ey);
  const p = (h * h) / muv;
  const a = Math.abs(energy) < 1e-12 * (muv / r) ? null : -muv / (2 * energy);
  const rp = p / (1 + e);
  const ra = e < 1 ? p / (1 - e) : null;
  const period = a !== null && a > 0 ? 2 * Math.PI * Math.sqrt((a * a * a) / muv) : null;
  let type: OrbitalElements['type'];
  if (Math.abs(h) < 1e-9 * r * Math.sqrt(muv / r)) type = 'radial';
  else if (e < 1e-3) type = 'circular';
  else if (e < 1 - 1e-6) type = 'elliptical';
  else if (e <= 1 + 1e-6) type = 'parabolic';
  else type = 'hyperbolic';
  return { energy, h, e, ex, ey, a, p, rp, ra, period, omega: Math.atan2(ey, ex), type, vCirc: Math.sqrt(muv / r), vEsc: Math.sqrt((2 * muv) / r) };
}

export const initialElements = (p: OrbitParams): OrbitalElements => elementsFrom(mu(p), createState(p).y);

/** Characteristic time of the motion (s): the period, or the circular period at r₀ for open orbits. */
export function orbitTimescale(p: OrbitParams): number {
  const el = initialElements(p);
  return el.period ?? 2 * Math.PI * Math.sqrt(Math.pow(p.r0 * 1000, 3) / mu(p));
}

/** About 4000 steps per orbit, rounded to two significant digits. */
export function suggestedDt(p: OrbitParams): number {
  return Math.max(1e-6, Math.min(1e16, Number((orbitTimescale(p) / 4000).toPrecision(2))));
}

/** Points of the Keplerian conic, for drawing. */
export function conicPoints(el: OrbitalElements, maxR: number, n = 360): [number, number][] {
  const pts: [number, number][] = [];
  if (el.type === 'radial') return pts;
  const sign = el.h >= 0 ? 1 : -1;
  let nuMax = Math.PI;
  if (el.e >= 1) {
    const lim = Math.acos(Math.max(-1, Math.min(1, -1 / el.e)));
    // Clip at maxR as well.
    const cosAtMax = (el.p / maxR - 1) / el.e;
    nuMax = Math.min(lim - 1e-3, Math.acos(Math.max(-1, Math.min(1, cosAtMax))));
  }
  for (let i = 0; i <= n; i++) {
    const nu = -nuMax + (2 * nuMax * i) / n;
    const r = el.p / (1 + el.e * Math.cos(nu));
    if (!(r > 0) || r > maxR * 1.01) continue;
    const ang = el.omega + sign * nu;
    pts.push([r * Math.cos(ang), r * Math.sin(ang)]);
  }
  return pts;
}

/* ------------------------------------------------------------------ experiments */

type Ctx = ExperimentContext<OrbitParams, OrbitState>;

const experiments: GuidedExperiment<OrbitParams, OrbitState>[] = [
  {
    id: 'circular',
    title: 'Encuentra la velocidad circular',
    objective: 'Ajusta la velocidad tangencial para que el satélite describa una órbita circular (excentricidad < 0.01) y complete una vuelta.',
    setup: { body: 'earth', M: BODIES.earth.M, R: BODIES.earth.R, r0: 10000, vt: 5200, vr: 0, gScale: 1, integrator: 'verlet', dt: 2 },
    instructions: ['Observa la forma de la órbita prevista con la velocidad actual.', 'Cambia v_t hasta que la órbita sea una circunferencia.', 'Ejecuta la simulación hasta completar una vuelta.'],
    hints: ['En una órbita circular la gravedad proporciona exactamente la fuerza centrípeta: GMm/r² = mv²/r.', 'v_circ = √(GM/r). Para r = 10 000 km alrededor de la Tierra son unos 6.3 km/s.'],
    explanation:
      'Igualando la atracción gravitatoria con la fuerza centrípeta se obtiene v_circ = √(GM/r). Con menos velocidad la órbita se vuelve una elipse con el punto inicial como apoapsis; con más, el punto inicial pasa a ser la periapsis.',
    scoreLabel: 'Excentricidad conseguida',
    scoreBetter: 'min',
    check: (ctx: Ctx) => {
      const el = initialElements(ctx.params);
      if (el.e < 0.01 && ctx.state.revolutions >= 1) return { done: true, score: el.e };
      if (el.e < 0.01) return { done: false, progress: `e = ${el.e.toFixed(4)}: ¡casi! Ejecuta hasta completar una vuelta.` };
      return { done: false, progress: `Excentricidad actual: ${el.e.toFixed(3)}.` };
    },
  },
  {
    id: 'collision',
    title: 'Provoca una colisión',
    objective: 'Reduce la velocidad tangencial hasta que la trayectoria choque con el cuerpo central.',
    setup: { body: 'earth', M: BODIES.earth.M, R: BODIES.earth.R, r0: 10000, vt: 6300, vr: 0, gScale: 1, integrator: 'verlet', dt: 2 },
    instructions: ['Parte de una órbita casi circular.', 'Disminuye v_t poco a poco y observa cómo baja la periapsis.', 'Ejecuta hasta que el satélite impacte.'],
    hints: ['La periapsis r_p = h²/(μ(1+e)) disminuye con la velocidad.', 'Habrá colisión cuando r_p < R (radio del cuerpo central).'],
    explanation:
      'Al reducir v_t el punto inicial se convierte en la apoapsis y la periapsis se acerca al centro. Cuando r_p es menor que el radio del cuerpo central, la elipse lo atraviesa y se produce el impacto.',
    check: (ctx: Ctx) => {
      if (ctx.state.collided || ctx.runs.some((r) => r.summary.collided === 1)) return { done: true };
      const el = initialElements(ctx.params);
      return { done: false, progress: `Periapsis prevista: ${(el.rp / 1000).toFixed(0)} km (radio central ${ctx.params.R.toFixed(0)} km).` };
    },
  },
  {
    id: 'escape',
    title: 'Velocidad de escape',
    objective: 'Aumenta la velocidad hasta que el satélite escape del campo gravitatorio (energía mecánica ≥ 0).',
    setup: { body: 'earth', M: BODIES.earth.M, R: BODIES.earth.R, r0: 10000, vt: 7000, vr: 0, gScale: 1, integrator: 'verlet', dt: 5 },
    instructions: ['Aumenta v_t y mira la energía mecánica total en las mediciones.', 'Cuando E ≥ 0 la órbita deja de ser cerrada.', 'Ejecuta hasta que el satélite se aleje definitivamente.'],
    hints: ['v_esc = √(2GM/r) = √2 · v_circ.', 'Puedes subir la velocidad de simulación para verlo antes.'],
    explanation:
      'La energía mecánica específica ε = v²/2 − GM/r decide el tipo de trayectoria: ε < 0 elipse (ligada), ε = 0 parábola, ε > 0 hipérbola. La velocidad de escape es √2 veces la velocidad circular a esa misma distancia.',
    check: (ctx: Ctx) => {
      if (ctx.state.escaped || ctx.runs.some((r) => r.summary.escaped === 1)) return { done: true };
      const el = initialElements(ctx.params);
      const r = Math.hypot(ctx.state.y[0]!, ctx.state.y[1]!);
      if (el.energy >= 0 && r > 10 * ctx.params.r0 * 1000) return { done: true };
      return { done: false, progress: el.energy >= 0 ? 'Trayectoria abierta: ejecuta y observa cómo se aleja.' : `Te faltan ${(el.vEsc - Math.hypot(ctx.params.vt, ctx.params.vr)).toFixed(0)} m/s.` };
    },
  },
  {
    id: 'compare',
    title: 'Compara órbitas',
    objective: 'Guarda al menos tres órbitas ligadas con distintas velocidades desde la misma distancia y compara sus periodos.',
    setup: { body: 'earth', M: BODIES.earth.M, R: BODIES.earth.R, r0: 12000, vt: 5000, vr: 0, gScale: 1, integrator: 'verlet', dt: 2 },
    instructions: ['Ejecuta una órbita y pulsa “Fijar ejecución” para conservarla.', 'Cambia v_t (manteniendo r₀) y repite al menos tres veces.', 'Compara los periodos de la tabla de ejecuciones con la tercera ley de Kepler.'],
    hints: ['T² ∝ a³: el periodo depende solo del semieje mayor.'],
    explanation:
      'Todas las órbitas parten del mismo punto, pero su semieje mayor a = −GM/(2ε) cambia con la energía. La tercera ley de Kepler, T = 2π√(a³/GM), relaciona el periodo con ese semieje: órbitas más energéticas son más grandes y lentas en completarse.',
    check: (ctx: Ctx) => {
      const bound = ctx.runs.filter((r) => r.summary.energy! < 0 && r.summary.collided !== 1 && r.params.r0 === ctx.runs[0]?.params.r0);
      const speeds = new Set(bound.map((r) => r.params.vt));
      return speeds.size >= 3 ? { done: true, score: speeds.size } : { done: false, progress: `${speeds.size}/3 órbitas ligadas guardadas con el mismo r₀.` };
    },
  },
  {
    id: 'integrator',
    title: 'El paso de integración y la energía',
    objective: 'Comprueba cómo el integrador y el paso Δt afectan a la conservación de la energía.',
    setup: { body: 'earth', M: BODIES.earth.M, R: BODIES.earth.R, r0: 10000, vt: 7000, vr: 0, gScale: 1, integrator: 'euler', dt: 60 },
    instructions: [
      'Activa el modo Advanced. Ejecuta con Euler explícito y Δt = 60 s al menos una vuelta, y fija la ejecución.',
      'Cambia a Velocity Verlet (mismo Δt), ejecuta otra vuelta y fíjala.',
      'Compara la deriva de energía |ΔE/E₀| de ambas.',
    ],
    hints: ['Euler explícito añade energía en cada vuelta: la órbita se “abre” en espiral.', 'Verlet no conserva E exactamente, pero su error oscila sin crecer.'],
    explanation:
      'El método de Euler explícito no es simpléctico: su error en la energía crece de forma sistemática y la órbita se deforma. Velocity Verlet es simpléctico y reversible: conserva una energía “modificada” muy cercana a la real, por lo que el error queda acotado durante muchas órbitas. RK4 tiene mayor orden pero no es simpléctico: su deriva es pequeña pero acumulativa.',
    scoreLabel: 'Cociente de derivas Euler/Verlet',
    scoreBetter: 'max',
    check: (ctx: Ctx) => {
      const done = ctx.runs.filter((r) => r.summary.revolutions! >= 1);
      const e = done.filter((r) => r.params.integrator === 'euler');
      const v = done.filter((r) => r.params.integrator === 'verlet');
      for (const a of e) for (const b of v) {
        if (b.summary.drift! > 0 && a.summary.drift! / b.summary.drift! > 10) return { done: true, score: a.summary.drift! / b.summary.drift! };
      }
      return { done: false, progress: `Ejecuciones fijadas con ≥1 vuelta: Euler ${e.length}, Verlet ${v.length}.` };
    },
  },
];

/* ------------------------------------------------------------------ model */

const f = (v: number, d = 2) => texNumber(v, d);
const sci = (v: number, d = 3) => (Number.isFinite(v) ? v.toExponential(d).replace(/e\+?(-?\d+)/, '\\times 10^{$1}') : '—');

export const orbitModel: SimulationModel<OrbitParams, OrbitState> = {
  id: 'gravity-orbits',
  version: 1,
  meta: {
    title: 'Gravedad y órbitas',
    shortTitle: 'Órbitas',
    area: 'Gravitación',
    summary: 'Pon satélites en órbita alrededor de planetas y estrellas: órbitas circulares, elípticas, escapes y colisiones, con energías y leyes de Kepler.',
    difficulty: 'Intermedio',
    durationMin: 15,
    objectives: ['Relacionar velocidad y distancia con el tipo de órbita.', 'Usar la energía mecánica para clasificar trayectorias.', 'Comprobar la tercera ley de Kepler y la conservación del momento angular.', 'Ver cómo el método numérico afecta a la conservación de la energía.'],
    accent: '--lab-orbits',
  },
  groups: [
    { id: 'central', label: 'Cuerpo central' },
    { id: 'orbiter', label: 'Satélite' },
    { id: 'numerics', label: 'Método numérico', collapsed: true },
    { id: 'display', label: 'Visualización' },
  ],
  params,
  defaults,
  presets: [
    { id: 'circular', label: 'Órbita circular', description: 'v_t = √(GM/r) a 10 000 km de la Tierra.', params: { body: 'earth', M: BODIES.earth.M, R: BODIES.earth.R, r0: 10000, vt: Math.round(Math.sqrt((G_SI * BODIES.earth.M) / 1e7)), vr: 0, gScale: 1, dt: 2 } },
    { id: 'elliptical', label: 'Órbita elíptica', description: 'Más rápido que la velocidad circular.', params: { body: 'earth', M: BODIES.earth.M, R: BODIES.earth.R, r0: 8000, vt: 8600, vr: 0, gScale: 1, dt: 2 } },
    { id: 'escape', label: 'Velocidad de escape', description: 'v = √(2GM/r): trayectoria parabólica.', params: { body: 'earth', M: BODIES.earth.M, R: BODIES.earth.R, r0: 10000, vt: Math.ceil(Math.sqrt((2 * G_SI * BODIES.earth.M) / 1e7)), vr: 0, gScale: 1, dt: 5 } },
    { id: 'collision', label: 'Colisión', description: 'Demasiado lento: la periapsis queda bajo la superficie.', params: { body: 'earth', M: BODIES.earth.M, R: BODIES.earth.R, r0: 12000, vt: 3000, vr: 0, gScale: 1, dt: 2 } },
    { id: 'moon', label: 'La Luna real', description: 'Distancia media y velocidad orbital de la Luna.', params: { body: 'earth', M: BODIES.earth.M, R: BODIES.earth.R, r0: 384400, vt: 1022, vr: 0, gScale: 1, dt: 600 } },
    { id: 'earth-sun', label: 'La Tierra y el Sol', description: '1 UA y 29.78 km/s: periodo ≈ 1 año.', params: { body: 'sun', M: BODIES.sun.M, R: BODIES.sun.R, r0: 149597871, vt: 29780, vr: 0, gScale: 1, dt: 3600 } },
  ],
  validate(raw) {
    const r = validateScalars<OrbitParams>(raw, params, defaults);
    const p = r.params;
    if (p.r0 <= p.R) {
      r.issues.push({ key: 'r0', message: `La distancia inicial (${p.r0} km) debe ser mayor que el radio del cuerpo central (${p.R} km). Se ajusta a 1.1·R.`, severity: 'corrected' });
      p.r0 = p.R * 1.1;
    }
    return r;
  },
  applyChange(p, key, value) {
    const next = { ...p, [key]: value } as OrbitParams;
    if (key === 'body' && value !== 'custom') {
      const b = BODIES[value as Exclude<CentralBody, 'custom'>];
      if (b) {
        next.M = b.M;
        next.R = b.R;
        // Keep the same relative distance and set a circular speed, so switching bodies always gives a sensible start.
        next.r0 = Math.round(b.R * (p.r0 / p.R));
        next.vt = Math.round(Math.sqrt((G_SI * p.gScale * b.M) / (next.r0 * 1000)));
        next.vr = 0;
        next.dt = suggestedDt(next);
      }
    }
    if (key === 'M' || key === 'R') next.body = 'custom';
    if (key === 'R' && next.r0 <= next.R) next.r0 = next.R * 1.1;
    // Any change of scale (mass, distance, speed) keeps ~4000 steps per orbit.
    if (['M', 'R', 'r0', 'vt', 'vr', 'gScale'].includes(key)) next.dt = suggestedDt(next);
    return next;
  },
  createState,
  cloneState: (s) => ({ ...s, y: new Float64Array(s.y), a: new Float64Array(s.a), revTimes: s.revTimes.slice(), collided: s.collided && { ...s.collided } }),
  step,
  dt: (p) => p.dt,
  stepQuantum: (p) => p.dt * 10,
  defaultSpeed: (p) => {
    // About 12 s of real time per orbit (slow motion for orbits shorter than that),
    // and slower still if a tiny step was typed, so the computer keeps up.
    return Math.min(orbitTimescale(p) / 12, p.dt * 20_000);
  },
  time: (s) => s.t,
  status(s) {
    if (s.collided) return { finished: true, outcome: `Colisión con el cuerpo central en t = ${formatNumber(s.collided.t / 60)} min` };
    if (s.escaped) return { finished: true, outcome: 'Escape: el satélite abandona el campo gravitatorio' };
    return { finished: false };
  },
  measurements(s, p) {
    const m = mu(p);
    const r = Math.hypot(s.y[0]!, s.y[1]!);
    const v = Math.hypot(s.y[2]!, s.y[3]!);
    const el = initialElements(p);
    const E = specificEnergy(m, s.y);
    const L = specificAngMom(s.y);
    const measuredT = s.revTimes.length >= 2 ? s.revTimes[s.revTimes.length - 1]! - s.revTimes[s.revTimes.length - 2]! : s.revTimes.length === 1 ? s.revTimes[0]! : null;
    const typeLabel: Record<OrbitalElements['type'], string> = { circular: 'Circular', elliptical: 'Elíptica', parabolic: 'Parabólica (escape justo)', hyperbolic: 'Hiperbólica (escape)', radial: 'Radial (caída directa)' };
    const out: Measurement[] = [
      { id: 't', label: 'Tiempo', symbol: 't', value: s.t / 60, unit: 'min', precision: 1, level: 'explore', kind: 'live' },
      { id: 'r', label: 'Distancia al centro', symbol: 'r', value: r / 1000, unit: 'km', precision: 0, level: 'explore', kind: 'live' },
      { id: 'alt', label: 'Altitud', symbol: 'r − R', value: r / 1000 - p.R, unit: 'km', precision: 0, level: 'explore', kind: 'live' },
      { id: 'v', label: 'Velocidad', symbol: 'v', value: v, unit: 'm/s', precision: 0, level: 'explore', kind: 'live' },
      { id: 'K', label: 'Energía cinética', symbol: 'K', value: 0.5 * p.m * v * v, unit: 'J', precision: 4, level: 'learn', kind: 'live' },
      { id: 'U', label: 'Energía potencial', symbol: 'U', value: (-m * p.m) / r, unit: 'J', precision: 4, level: 'learn', kind: 'live' },
      { id: 'E', label: 'Energía mecánica', symbol: 'E', value: E * p.m, unit: 'J', precision: 4, level: 'explore', kind: 'live' },
      { id: 'L', label: 'Momento angular', symbol: 'L', value: L * p.m, unit: 'kg·m²/s', precision: 4, level: 'learn', kind: 'live' },
      { id: 'revs', label: 'Vueltas completadas', value: s.revolutions, precision: 0, level: 'learn', kind: 'live' },
      { id: 'type', label: `Tipo: ${typeLabel[el.type]}`, symbol: 'e', value: el.e, precision: 4, level: 'explore', kind: 'predicted', note: 'Excentricidad' },
      { id: 'vc', label: 'Velocidad circular en r₀', symbol: 'v_circ', value: el.vCirc, unit: 'm/s', precision: 0, level: 'explore', kind: 'predicted' },
      { id: 've', label: 'Velocidad de escape en r₀', symbol: 'v_esc', value: el.vEsc, unit: 'm/s', precision: 0, level: 'explore', kind: 'predicted' },
      { id: 'a', label: 'Semieje mayor', symbol: 'a', value: el.a !== null ? el.a / 1000 : null, unit: 'km', precision: 0, level: 'learn', kind: 'predicted' },
      { id: 'rp', label: 'Periapsis', symbol: 'r_p', value: el.rp / 1000, unit: 'km', precision: 0, level: 'learn', kind: 'predicted' },
      { id: 'ra', label: 'Apoapsis', symbol: 'r_a', value: el.ra !== null ? el.ra / 1000 : null, unit: 'km', precision: 0, level: 'learn', kind: 'predicted' },
      { id: 'T', label: 'Periodo (Kepler)', symbol: 'T', value: el.period !== null ? el.period / 60 : null, unit: 'min', precision: 2, level: 'explore', kind: 'predicted' },
      { id: 'Tm', label: 'Periodo medido', symbol: 'T_med', value: measuredT !== null ? measuredT / 60 : null, unit: 'min', precision: 2, level: 'learn', kind: 'result', note: 'Tiempo entre vueltas completas de 360°' },
      { id: 'drift', label: 'Deriva de energía', symbol: '|ΔE/E₀|', value: Math.abs(s.E0) > 0 ? Math.abs((E - s.E0) / s.E0) : null, precision: 3, level: 'advanced', kind: 'live' },
      { id: 'ldrift', label: 'Deriva de momento angular', symbol: '|ΔL/L₀|', value: Math.abs(s.L0) > 0 ? Math.abs((L - s.L0) / s.L0) : null, precision: 3, level: 'advanced', kind: 'live' },
    ];
    return out;
  },
  series: [
    { id: 'x', label: 'x', unit: 'km', color: '--sci-position-x', sample: (s) => s.y[0]! / 1000 },
    { id: 'y', label: 'y', unit: 'km', color: '--sci-position', sample: (s) => s.y[1]! / 1000 },
    { id: 'r', label: 'r', unit: 'km', color: '--sci-position', sample: (s) => Math.hypot(s.y[0]!, s.y[1]!) / 1000 },
    { id: 'v', label: 'v', unit: 'm/s', color: '--sci-velocity', sample: (s) => Math.hypot(s.y[2]!, s.y[3]!) },
    { id: 'K', label: 'K', unit: 'J', color: '--sci-kinetic', sample: (s, p) => 0.5 * p.m * (s.y[2]! * s.y[2]! + s.y[3]! * s.y[3]!) },
    { id: 'U', label: 'U', unit: 'J', color: '--sci-potential', sample: (s, p) => (-mu(p) * p.m) / Math.hypot(s.y[0]!, s.y[1]!) },
    { id: 'E', label: 'E', unit: 'J', color: '--sci-energy', sample: (s, p) => specificEnergy(mu(p), s.y) * p.m },
    { id: 'L', label: 'L', unit: 'kg·m²/s', color: '--sci-momentum', sample: (s, p) => specificAngMom(s.y) * p.m },
    { id: 'drift', label: '|ΔE/E₀|', unit: '', color: '--sci-error', sample: (s, p) => (s.E0 !== 0 ? Math.abs((specificEnergy(mu(p), s.y) - s.E0) / s.E0) : 0) },
  ],
  charts: [
    { id: 'r', title: 'Distancia r(t)', x: 't', y: ['r'], level: 'explore' },
    { id: 'v', title: 'Velocidad v(t)', x: 't', y: ['v'], level: 'explore' },
    { id: 'energy', title: 'Energías K, U, E', x: 't', y: ['K', 'U', 'E'], level: 'learn' },
    { id: 'L', title: 'Momento angular L(t)', x: 't', y: ['L'], level: 'learn' },
    { id: 'drift', title: 'Deriva relativa de energía', x: 't', y: ['drift'], level: 'advanced' },
  ],
  profiles(p) {
    const el = initialElements(p);
    const m = mu(p);
    const r0 = p.r0 * 1000;
    const rMin = Math.max(p.R * 1000 * 0.5, Math.min(el.rp, r0) * 0.4);
    const rMax = el.ra !== null ? Math.max(el.ra, r0) * 1.8 : r0 * 5;
    const n = 300;
    const rs = new Float64Array(n), ueff = new Float64Array(n), eline = new Float64Array(n), u = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const r = rMin + ((rMax - rMin) * i) / (n - 1);
      rs[i] = r / 1000;
      ueff[i] = (-m / r + (el.h * el.h) / (2 * r * r)) / 1e6;
      u[i] = -m / r / 1e6;
      eline[i] = el.energy / 1e6;
    }
    return [{
      id: 'ueff', title: 'Potencial efectivo', level: 'advanced', xLabel: 'r', xUnit: 'km', yUnit: 'MJ/kg',
      series: [
        { id: 'ueff', label: 'U_ef = −μ/r + h²/2r²', color: '--sci-potential', x: rs, y: ueff },
        { id: 'u', label: 'U = −μ/r', color: '--sci-reference', x: rs, y: u, dashed: true },
        { id: 'e', label: 'Energía ε', color: '--sci-energy', x: rs, y: eline },
      ],
      markerX: p.r0,
      note: 'El satélite solo puede estar donde ε ≥ U_ef: los cortes de la línea de energía con la curva son la periapsis y la apoapsis.',
    }];
  },
  diagnostics(s, p) {
    const out: Diagnostic[] = [];
    const m = mu(p);
    const r = Math.hypot(s.y[0]!, s.y[1]!);
    const tLocal = Math.sqrt((r * r * r) / m); // local dynamical time (1 rad of a circular orbit)
    const stepsPerRad = tLocal / p.dt;
    const el = initialElements(p);
    out.push({ id: 'dt', level: 'info', message: `Δt = ${formatNumber(p.dt)} s · ${p.integrator === 'verlet' ? 'Velocity Verlet' : p.integrator === 'rk4' ? 'RK4' : 'Euler explícito'} · ${stepsPerRad.toFixed(0)} pasos por radián en la posición actual.` });
    if (stepsPerRad < 20) out.push({ id: 'coarse', level: 'critical', message: 'Paso demasiado grande frente a la escala de tiempo local (<20 pasos por radián): el resultado numérico no es fiable. Reduce Δt.' });
    else if (stepsPerRad < 80) out.push({ id: 'coarse', level: 'warning', message: 'Aproximación cercana: pocos pasos por radián. Considera reducir Δt para mayor precisión.' });
    if (s.E0 !== 0) {
      const drift = Math.abs((specificEnergy(m, s.y) - s.E0) / s.E0);
      if (drift > 1e-2) out.push({ id: 'drift', level: 'critical', message: `La energía ha cambiado un ${(drift * 100).toFixed(1)} %: error numérico importante.` });
      else if (drift > 1e-4) out.push({ id: 'drift', level: 'warning', message: `Deriva de energía ${drift.toExponential(1)}: aceptable para visualizar, mejorable reduciendo Δt.` });
    }
    if (el.type !== 'radial' && el.rp < p.R * 1000 && !s.collided) out.push({ id: 'willhit', level: 'info', message: 'La órbita prevista corta la superficie del cuerpo central: habrá colisión.' });
    out.push({ id: 'scale', level: 'info', message: 'El cuerpo central y las distancias están a la misma escala. El satélite se dibuja con un tamaño fijo en pantalla (no a escala).' });
    return out;
  },
  summarize(s, p) {
    const el = initialElements(p);
    const m = mu(p);
    return {
      energy: el.energy,
      e: el.e,
      period: el.period ?? NaN,
      measuredPeriod: s.revTimes.length ? s.revTimes[0]! : NaN,
      revolutions: s.revolutions,
      drift: s.E0 !== 0 ? Math.abs((specificEnergy(m, s.y) - s.E0) / s.E0) : 0,
      maxDrift: s.maxDrift,
      collided: s.collided ? 1 : 0,
      escaped: s.escaped ? 1 : 0,
    };
  },
  summaryLabels: { e: { label: 'e' }, period: { label: 'T Kepler', unit: 's' }, revolutions: { label: 'Vueltas' }, drift: { label: '|ΔE/E₀|' } },
  experiments,
  learning: {
    intro:
      'Un satélite en órbita está en caída libre permanente: cae hacia el cuerpo central, pero se mueve tan rápido de lado que “falla” continuamente. La forma de la trayectoria depende solo de su posición y velocidad iniciales.',
    concepts: [
      { title: 'Gravitación universal', body: 'La fuerza es proporcional a las masas e inversamente proporcional al cuadrado de la distancia. Al ser central, conserva el momento angular: el satélite barre áreas iguales en tiempos iguales (2ª ley de Kepler).' },
      { title: 'Energía y tipo de órbita', body: 'Con energía mecánica negativa la órbita está ligada (elipse); con energía cero o positiva el satélite escapa (parábola o hipérbola).' },
      { title: 'Tercera ley de Kepler', body: 'El periodo solo depende del semieje mayor: T² = 4π²a³/(GM). No depende de la masa del satélite.' },
      { title: 'Escalas', body: 'Aquí el cuerpo central y la órbita están a la misma escala; el satélite no (sería invisible). La escala se indica en la barra inferior.' },
    ],
    equations: [
      { id: 'acc', title: 'Aceleración gravitatoria', tex: '\\vec a = -\\frac{GM}{|\\vec r|^3}\\,\\vec r', level: 'explore', description: 'r⃗ apunta del cuerpo central al satélite; el signo menos hace que la aceleración apunte hacia el centro.' },
      { id: 'vc', title: 'Velocidad circular y de escape', tex: 'v_{circ} = \\sqrt{\\frac{GM}{r}},\\qquad v_{esc} = \\sqrt{\\frac{2GM}{r}}', level: 'explore',
        live: (p) => { const el = initialElements(p); return `v_{circ}(r_0) = ${f(el.vCirc, 0)}\\,\\mathrm{m/s},\\quad v_{esc}(r_0) = ${f(el.vEsc, 0)}\\,\\mathrm{m/s}`; } },
      { id: 'energy', title: 'Energía mecánica', tex: 'E = \\tfrac{1}{2}mv^2 - \\frac{GMm}{r}', level: 'learn',
        live: (p, s) => `E = ${sci(specificEnergy(mu(p), s.y) * p.m)}\\,\\mathrm{J}` },
      { id: 'L', title: 'Momento angular', tex: 'L = m\\,(x v_y - y v_x) = \\text{constante}', level: 'learn' },
      { id: 'kepler', title: 'Tercera ley de Kepler', tex: 'T = 2\\pi\\sqrt{\\frac{a^3}{GM}},\\qquad a = -\\frac{GMm}{2E}', level: 'learn',
        live: (p) => { const el = initialElements(p); return el.period ? `a = ${f(el.a! / 1000, 0)}\\,\\mathrm{km},\\quad T = ${f(el.period / 60, 2)}\\,\\mathrm{min}` : '\\text{Órbita abierta: no hay periodo}'; } },
      { id: 'ecc', title: 'Vector excentricidad', tex: '\\vec e = \\frac{(v^2 - \\mu/r)\\,\\vec r - (\\vec r\\cdot\\vec v)\\,\\vec v}{\\mu},\\qquad \\mu = GM', level: 'advanced' },
      { id: 'verlet', title: 'Velocity Verlet', tex: '\\begin{aligned}\\vec r_{n+1} &= \\vec r_n + \\vec v_n\\Delta t + \\tfrac12\\vec a_n\\Delta t^2\\\\ \\vec v_{n+1} &= \\vec v_n + \\tfrac12(\\vec a_n + \\vec a_{n+1})\\Delta t\\end{aligned}', level: 'advanced' },
    ],
    variables: [
      { symbol: 'G', meaning: 'Constante de gravitación (6.6743×10⁻¹¹)', unit: 'm³/(kg·s²)' },
      { symbol: 'M', meaning: 'Masa del cuerpo central', unit: 'kg' },
      { symbol: 'm', meaning: 'Masa del satélite', unit: 'kg' },
      { symbol: '\\vec r', meaning: 'Posición del satélite respecto al centro', unit: 'm' },
      { symbol: 'v_t,\\ v_r', meaning: 'Componentes tangencial y radial de la velocidad inicial', unit: 'm/s' },
      { symbol: 'e', meaning: 'Excentricidad (0 círculo, <1 elipse, 1 parábola, >1 hipérbola)', unit: '—' },
      { symbol: 'a', meaning: 'Semieje mayor', unit: 'm' },
    ],
    questions: [
      { id: 'q1', prompt: 'Si duplicas la masa del satélite, su órbita…', options: ['Se hace el doble de grande', 'No cambia', 'Se hace más pequeña', 'Pasa a ser de escape'], correct: 1, feedback: 'La aceleración GM/r² no depende de m: la trayectoria es la misma (las energías sí se duplican).' },
      { id: 'q2', prompt: '¿Cuánto mayor es la velocidad de escape que la circular a la misma distancia?', options: ['2 veces', '√2 veces', 'Igual', '4 veces'], correct: 1, feedback: 'v_esc/v_circ = √(2GM/r)/√(GM/r) = √2 ≈ 1.414.' },
      { id: 'q3', prompt: 'En una órbita elíptica, ¿dónde se mueve más rápido el satélite?', options: ['En la apoapsis', 'En la periapsis', 'Igual en todas partes', 'En el punto medio'], correct: 1, feedback: 'Por conservación del momento angular (L = m r v_⊥), a menor distancia, mayor velocidad.' },
    ],
    assumptions: [
      'Problema de un cuerpo: el cuerpo central está fijo (M ≫ m) y es esféricamente simétrico.',
      'Mecánica newtoniana: sin efectos relativistas.',
      'Sin atmósfera, sin presión de radiación ni otros cuerpos.',
      'Movimiento en un plano (el momento angular fija el plano).',
    ],
    limitations: [
      'Para masas comparables habría que resolver el problema de dos cuerpos (movimiento del centro de masas).',
      'Las órbitas muy rasantes atravesarían la atmósfera real, que aquí no se modela.',
      'Pasos de integración grandes cerca de la periapsis producen errores; el panel de diagnóstico lo advierte.',
    ],
    numerics: [
      { title: 'Velocity Verlet', body: 'Integrador simpléctico de 2º orden y paso fijo. No conserva la energía exactamente, pero su error queda acotado y oscila, por lo que las órbitas cerradas siguen cerradas durante miles de vueltas. Es el método por defecto.' },
      { title: 'RK4 y Euler', body: 'Disponibles en modo Advanced para comparar: RK4 es de 4º orden pero acumula deriva secular; Euler explícito, de 1er orden, inyecta energía y la órbita se abre en espiral.' },
      { title: 'Eventos', body: 'La colisión se detecta cuando r ≤ R y el punto de impacto se interpola dentro del paso. Las vueltas se cuentan desenrollando el ángulo polar, con interpolación del instante de cada vuelta.' },
      { title: 'Paso fijo', body: 'El paso Δt es independiente de los FPS: la escala temporal solo cambia cuántos pasos se dan por fotograma.' },
    ],
  },
};
