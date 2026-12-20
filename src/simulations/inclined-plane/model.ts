import { formatNumber, texNumber } from '../../utilities/format';
/**
 * Inclined plane with Coulomb friction (Newton's second law along the slope).
 *
 * Coordinates: s is the position along the incline measured from the bottom
 * (positive up the slope), v = ds/dt. The forces along the slope are constant
 * between events (start/stop, change of direction), so each step is integrated
 * exactly with constant acceleration; events are located analytically.
 * With air resistance (F = k·v², opposite to v) the step is integrated with RK4
 * in short substeps and the events are located by interpolation.
 */
import type { Diagnostic, GuidedExperiment, Measurement, ParamSpec, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

export interface InclineParams {
  angle: number; // degrees
  L: number; // m, length of the incline
  s0: number; // m, initial position along the incline (from the bottom)
  v0: number; // m/s, initial velocity along the incline (+ up)
  m: number; // kg
  muS: number; // static friction coefficient
  muK: number; // kinetic friction coefficient
  F: number; // N, applied force parallel to the incline (+ up)
  kAir: number; // kg/m, quadratic air resistance F = k v² (k = ½ρC_dA)
  g: number; // m/s²
  showForces: boolean;
  showComponents: boolean;
}

const defaults: InclineParams = {
  angle: 30, L: 5, s0: 5, v0: 0, m: 2, muS: 0.3, muK: 0.2, F: 0, kAir: 0, g: 9.81, showForces: true, showComponents: false,
};

const params: ParamSpec[] = [
  { kind: 'number', key: 'angle', label: 'Inclinación', symbol: 'θ', unit: '°', min: 0, max: 60, limits: [0, 90], step: 0.5, precision: 1, group: 'incline', level: 'explore', description: 'También puedes arrastrar el extremo superior de la rampa.' },
  { kind: 'number', key: 'm', label: 'Masa del bloque', symbol: 'm', unit: 'kg', min: 0.1, max: 50, limits: [1e-6, 1e9], step: 0.1, precision: 1, group: 'block', level: 'explore' },
  { kind: 'number', key: 'muS', label: 'Rozamiento estático', symbol: 'μₑ', min: 0, max: 1.5, limits: [0, 100], step: 0.01, precision: 2, group: 'friction', level: 'explore', description: 'Decide si el bloque empieza a moverse: lo sujeta mientras la fuerza neta sin rozamiento no supere μₑ·N.' },
  { kind: 'number', key: 'muK', label: 'Rozamiento dinámico', symbol: 'μ_d', min: 0, max: 1.5, limits: [0, 100], step: 0.01, precision: 2, group: 'friction', level: 'explore', description: 'Actúa mientras el bloque desliza. Siempre μ_d ≤ μₑ.' },
  { kind: 'number', key: 'kAir', label: 'Resistencia del aire', symbol: 'k', unit: 'kg/m', min: 0, max: 2, limits: [0, 1e6], step: 0.01, precision: 3, group: 'friction', level: 'learn', description: 'Fuerza del aire F = k·v², opuesta a la velocidad (k = ½ρC_dA; una persona en un trineo, k ≈ 0.3 kg/m). 0 = sin aire.' },
  { kind: 'number', key: 'F', label: 'Fuerza aplicada (paralela)', symbol: 'F', unit: 'N', min: -300, max: 300, limits: [-1e12, 1e12], step: 0.5, precision: 1, group: 'block', level: 'learn', description: 'Positiva hacia arriba de la rampa.' },
  { kind: 'number', key: 'v0', label: 'Velocidad inicial', symbol: 'v₀', unit: 'm/s', min: -20, max: 20, limits: [-1e5, 1e5], step: 0.1, precision: 1, group: 'block', level: 'learn', description: 'Positiva hacia arriba de la rampa.' },
  { kind: 'number', key: 's0', label: 'Posición inicial (desde abajo)', symbol: 's₀', unit: 'm', min: 0, max: 20, limits: [0, 1e6], step: 0.1, precision: 1, group: 'incline', level: 'learn' },
  { kind: 'number', key: 'L', label: 'Longitud de la rampa', symbol: 'L', unit: 'm', min: 1, max: 20, limits: [1e-3, 1e6], step: 0.1, precision: 1, group: 'incline', level: 'learn' },
  { kind: 'number', key: 'g', label: 'Gravedad', symbol: 'g', unit: 'm/s²', min: 0.1, max: 30, limits: [0.01, 1e4], step: 0.01, precision: 2, group: 'incline', level: 'learn' },
  { kind: 'boolean', key: 'showForces', label: 'Diagrama de fuerzas', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showComponents', label: 'Componentes del peso', group: 'display', level: 'explore', resets: false },
];

/* ------------------------------------------------------------------ physics */

export type InclineEnd = 'bottom' | 'top' | 'rest';

export interface InclineState {
  t: number;
  s: number;
  v: number;
  /** Acceleration during the last step (m/s²). */
  a: number;
  /** Friction force along the slope during the last step (N, signed). */
  friction: number;
  /** Energy dissipated by friction so far (J). */
  Wf: number;
  /** Work done by the applied force so far (J). */
  WF: number;
  /** Energy dissipated by air resistance so far (J). */
  Wa: number;
  E0: number;
  /** Acceleration measured while sliding in one direction (m/s²); null until it moves. */
  aMeasured: number | null;
  /** Largest |v| reached. */
  vmax: number;
  end: InclineEnd | null;
  tEnd: number;
  vEnd: number;
}

const DEG = Math.PI / 180;
const EPS_V = 1e-12;

export const normalForce = (p: InclineParams): number => p.m * p.g * Math.cos(p.angle * DEG);
export const weightAlong = (p: InclineParams): number => p.m * p.g * Math.sin(p.angle * DEG);
/** Net force along the slope without friction (N, + up). */
export const drivingForce = (p: InclineParams): number => p.F - weightAlong(p);
/** Critical angle: tan θc = μs (no applied force). */
export const criticalAngle = (muS: number): number => Math.atan(muS) / DEG;

/** Acceleration for a direction of motion dir (+1 up, −1 down). */
export function slidingAcceleration(p: InclineParams, dir: number): number {
  return (drivingForce(p) - dir * p.muK * normalForce(p)) / p.m;
}

/** Will a block at rest stay at rest? */
export function holdsAtRest(p: InclineParams): boolean {
  return Math.abs(drivingForce(p)) <= p.muS * normalForce(p) + 1e-12;
}

/** Acceleration of a block that starts from rest (0 if static friction holds). */
export function accelerationFromRest(p: InclineParams): number {
  if (holdsAtRest(p)) return 0;
  return slidingAcceleration(p, Math.sign(drivingForce(p)));
}

export const height = (p: InclineParams, s: number): number => s * Math.sin(p.angle * DEG);
export const mechanicalEnergy = (p: InclineParams, s: number, v: number): number => 0.5 * p.m * v * v + p.m * p.g * height(p, s);

/**
 * Expected duration of the motion (s): the time to cover the ramp at the initial speed
 * or with the largest sliding acceleration. The step and the playback speed follow it
 * (the motion itself is exact for any step).
 */
export function inclineTimescale(p: InclineParams): number {
  const a = Math.max(Math.abs(slidingAcceleration(p, 1)), Math.abs(slidingAcceleration(p, -1)));
  const ta = a > 0 ? Math.sqrt((2 * p.L) / a) : Infinity;
  const tv = p.v0 !== 0 ? p.L / Math.abs(p.v0) : Infinity;
  const t = Math.min(ta, tv);
  return Number.isFinite(t) && t > 0 ? t : 1;
}

/** Real time for everyday ramps; slow motion for very fast runs, fast forward for very slow ones. */
export function inclineSpeed(p: InclineParams): number {
  const t = inclineTimescale(p);
  return t > 4 ? t / 4 : t < 0.25 ? t / 0.25 : 1;
}

export function createState(p: InclineParams): InclineState {
  const s0 = Math.min(p.s0, p.L);
  return { t: 0, s: s0, v: p.v0, a: 0, friction: 0, Wf: 0, WF: 0, Wa: 0, E0: mechanicalEnergy(p, s0, p.v0), aMeasured: null, vmax: Math.abs(p.v0), end: null, tEnd: NaN, vEnd: NaN };
}

/** First time in (0, h] at which s + v t + a t²/2 reaches `target`, or null. */
function hitTime(s: number, v: number, a: number, target: number, h: number): number | null {
  const c = s - target;
  let best: number | null = null;
  const consider = (t: number) => { if (t > 1e-15 && t <= h && (best === null || t < best)) best = t; };
  if (Math.abs(a) < 1e-15) {
    if (Math.abs(v) > 0) consider(-c / v);
  } else {
    const disc = v * v - 2 * a * c;
    if (disc >= 0) {
      const r = Math.sqrt(disc);
      consider((-v - r) / a);
      consider((-v + r) / a);
    }
  }
  return best;
}

/**
 * Terminal speed for sliding in direction dir (+1 up, −1 down) with air resistance:
 * k v² balances the net force with kinetic friction. null without air or if the net force does not push that way.
 */
export function terminalSpeed(p: InclineParams, dir: number): number | null {
  if (!(p.kAir > 0)) return null;
  const net = dir * (drivingForce(p) - dir * p.muK * normalForce(p));
  return net > 0 ? Math.sqrt(net / p.kAir) : null;
}

/** Step with air resistance: RK4 on (s, v) with the direction of motion fixed within each substep. */
function stepWithAir(st: InclineState, p: InclineParams, dt: number): void {
  const kq = p.kAir / p.m;
  const hBase = Math.max(inclineTimescale(p) / 4000, 1e-12);
  let left = dt;
  for (let guard = 0; guard < 200_000 && left > 0 && !st.end; guard++) {
    let dir: number;
    if (Math.abs(st.v) < EPS_V) {
      st.v = 0;
      if (holdsAtRest(p)) {
        st.a = 0;
        st.friction = -drivingForce(p);
        st.end = 'rest';
        st.tEnd = st.t;
        st.vEnd = 0;
        return;
      }
      dir = Math.sign(drivingForce(p));
    } else dir = Math.sign(st.v);
    if ((st.s <= 0 && dir < 0) || (st.s >= p.L && dir > 0)) {
      st.end = dir < 0 ? 'bottom' : 'top';
      st.tEnd = st.t;
      st.vEnd = st.v;
      return;
    }
    const a0 = slidingAcceleration(p, dir);
    const acc = (v: number) => a0 - kq * v * Math.abs(v);
    const sp = Math.abs(st.v);
    // Also short compared with the time to approach the terminal speed, 1/√(k·|a₀|/m),
    // which is what matters when starting from rest.
    const tRelax = a0 !== 0 ? 1 / Math.sqrt(kq * Math.abs(a0)) : Infinity;
    const h = Math.min(left, hBase, sp > 0 ? 0.02 / (kq * sp) : hBase, 0.02 * tRelax);
    // RK4 for ds/dt = v, dv/dt = acc(v).
    const v0 = st.v, s0 = st.s;
    const k1v = acc(v0), k1s = v0;
    const k2v = acc(v0 + 0.5 * h * k1v), k2s = v0 + 0.5 * h * k1v;
    const k3v = acc(v0 + 0.5 * h * k2v), k3s = v0 + 0.5 * h * k2v;
    const k4v = acc(v0 + h * k3v), k4s = v0 + h * k3v;
    let v1 = v0 + (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
    let s1 = s0 + (h / 6) * (k1s + 2 * k2s + 2 * k3s + k4s);
    let used = h;
    let event: 'stop' | 'bottom' | 'top' | null = null;
    // Stop: the velocity would reverse within the substep (friction and air both oppose motion).
    if (Math.abs(v0) >= EPS_V && Math.sign(v1) !== dir) {
      const frac = v0 / (v0 - v1);
      used = h * frac;
      s1 = s0 + (s1 - s0) * frac;
      v1 = 0;
      event = 'stop';
    }
    if (s1 <= 0 && dir < 0) {
      const frac = s0 / (s0 - s1);
      used *= frac; v1 = v0 + (v1 - v0) * frac; s1 = 0; event = 'bottom';
    } else if (s1 >= p.L && dir > 0) {
      const frac = (p.L - s0) / (s1 - s0);
      used *= frac; v1 = v0 + (v1 - v0) * frac; s1 = p.L; event = 'top';
    }
    const ds = s1 - s0;
    const fr = -dir * p.muK * normalForce(p);
    st.Wf += Math.abs(fr * ds);
    st.WF += p.F * ds;
    // Air work from the energy balance of this substep (exact up to the RK4 error).
    const dE = 0.5 * p.m * (v1 * v1 - v0 * v0) + p.m * p.g * (height(p, s1) - height(p, s0));
    st.Wa += Math.max(0, p.F * ds - Math.abs(fr * ds) - dE);
    st.s = s1;
    st.v = v1;
    st.t += used;
    st.a = acc(v0);
    st.friction = fr;
    left -= used;
    if (Math.abs(st.v) > st.vmax) st.vmax = Math.abs(st.v);
    if (st.aMeasured === null && Math.abs(st.a) > 0) st.aMeasured = st.a;
    if (event === 'bottom' || event === 'top') {
      st.end = event;
      st.tEnd = st.t;
      st.vEnd = st.v;
    }
  }
  if (!st.end && left > 0) st.t += left;
}

export function step(st: InclineState, p: InclineParams, dt: number): void {
  if (st.end) return;
  if (p.kAir > 0) return stepWithAir(st, p, dt);
  let left = dt;
  for (let guard = 0; guard < 8 && left > 0 && !st.end; guard++) {
    let a: number;
    if (Math.abs(st.v) < EPS_V) {
      st.v = 0;
      if (holdsAtRest(p)) {
        // Static friction balances the other forces: it never moves again.
        st.a = 0;
        st.friction = -drivingForce(p);
        st.end = 'rest';
        st.tEnd = st.t;
        st.vEnd = 0;
        return;
      }
      a = slidingAcceleration(p, Math.sign(drivingForce(p)));
    } else {
      a = slidingAcceleration(p, Math.sign(st.v));
    }
    const dir = Math.abs(st.v) < EPS_V ? Math.sign(a) : Math.sign(st.v);
    // Already at an end and moving out of the ramp.
    if ((st.s <= 0 && dir < 0) || (st.s >= p.L && dir > 0)) {
      st.end = dir < 0 ? 'bottom' : 'top';
      st.tEnd = st.t;
      st.vEnd = st.v;
      return;
    }
    const fr = -dir * p.muK * normalForce(p);
    // Events within the remaining time: stop (v = 0), bottom (s = 0), top (s = L).
    let h = left;
    let event: 'stop' | 'bottom' | 'top' | null = null;
    if (Math.abs(st.v) >= EPS_V && Math.sign(a) === -Math.sign(st.v)) {
      const tStop = -st.v / a;
      if (tStop <= h) { h = tStop; event = 'stop'; }
    }
    const tb = hitTime(st.s, st.v, a, 0, h);
    if (tb !== null && st.v + a * tb <= 0) { h = tb; event = 'bottom'; }
    const tt = hitTime(st.s, st.v, a, p.L, h);
    if (tt !== null && st.v + a * tt >= 0) { h = tt; event = 'top'; }

    const ds = st.v * h + 0.5 * a * h * h;
    st.Wf += Math.abs(fr * ds);
    st.WF += p.F * ds;
    st.s += ds;
    st.v += a * h;
    st.t += h;
    st.a = a;
    st.friction = fr;
    left -= h;
    if (Math.abs(st.v) > st.vmax) st.vmax = Math.abs(st.v);
    if (Math.abs(a) > 0 && st.aMeasured === null) st.aMeasured = a;
    if (event === 'stop') { st.v = 0; continue; }
    if (event === 'bottom' || event === 'top') {
      st.s = event === 'bottom' ? 0 : p.L;
      st.end = event;
      st.tEnd = st.t;
      st.vEnd = st.v;
    }
  }
  if (!st.end && left > 0) st.t += left;
}

/** Closed-form predictions for a block released from rest at s0 (null when it does not slide). */
export function predictFromRest(p: InclineParams): { a: number; t: number; v: number; end: InclineEnd } | null {
  if (p.v0 !== 0) return null;
  const a = accelerationFromRest(p);
  if (a === 0) return null;
  const d = a < 0 ? Math.min(p.s0, p.L) : p.L - Math.min(p.s0, p.L);
  const t = Math.sqrt((2 * d) / Math.abs(a));
  return { a, t, v: a * t, end: a < 0 ? 'bottom' : 'top' };
}

/* ------------------------------------------------------------------ experiments */


const experiments: GuidedExperiment<InclineParams, InclineState>[] = [
  {
    id: 'critical-angle',
    title: 'El ángulo justo para deslizar',
    objective: 'Con μₑ = 0.5, encuentra el ángulo más pequeño con el que el bloque empieza a deslizar (como mucho 1.5° por encima del crítico).',
    setup: { angle: 15, L: 5, s0: 5, v0: 0, m: 2, muS: 0.5, muK: 0.4, F: 0, g: 9.81 },
    instructions: ['Pulsa reproducir: a 15° el bloque no se mueve.', 'Sube la inclinación poco a poco y vuelve a probar.', 'Busca el primer ángulo con el que desliza.'],
    hints: ['El bloque desliza cuando la componente del peso a lo largo de la rampa supera el rozamiento estático máximo: mg sen θ > μₑ mg cos θ.', 'Eso ocurre cuando tan θ > μₑ.'],
    explanation: 'El bloque empieza a deslizar cuando tan θ = μₑ: con μₑ = 0.5 el ángulo crítico es arctan 0.5 ≈ 26.6°. Fíjate en que no depende de la masa ni de la gravedad: las dos fuerzas que compiten son proporcionales a mg.',
    scoreLabel: 'Ángulo encontrado',
    scoreUnit: '°',
    scoreBetter: 'min',
    check: (ctx) => {
      const p = ctx.params;
      const th = criticalAngle(p.muS);
      const slides = ctx.state.end === 'bottom' || (ctx.state.end === null && Math.abs(ctx.state.v) > 0);
      if (p.F === 0 && p.v0 === 0 && slides && p.angle <= th + 1.5 && p.angle > th) return { done: true, score: p.angle };
      if (slides && p.angle > th + 1.5) return { done: false, progress: `Desliza a ${p.angle}°, pero puedes afinar más: prueba un ángulo menor.` };
      return { done: false, progress: ctx.state.end === 'rest' ? `A ${p.angle}° el rozamiento lo sujeta. Sube el ángulo.` : 'Pulsa reproducir para ver si desliza.' };
    },
  },
  {
    id: 'frictionless',
    title: 'Sin rozamiento: a = g sen θ',
    objective: 'Quita el rozamiento y deja caer el bloque hasta abajo. Compara su aceleración con g sen θ.',
    setup: { angle: 30, L: 5, s0: 5, v0: 0, m: 2, muS: 0.3, muK: 0.2, F: 0, g: 9.81 },
    instructions: ['Pon los dos coeficientes de rozamiento a 0.', 'Deja deslizar el bloque hasta el final de la rampa.', 'Mira la aceleración en Datos y compárala con g sen θ.'],
    hints: ['Sin rozamiento, la única fuerza a lo largo de la rampa es la componente del peso mg sen θ.'],
    explanation: 'Sin rozamiento la segunda ley de Newton a lo largo de la rampa da ma = mg sen θ, así que a = g sen θ: con 30° es exactamente la mitad de g. La masa se cancela: un bloque ligero y uno pesado bajan igual.',
    scoreLabel: 'a / (g sen θ)',
    scoreBetter: 'max',
    check: (ctx) => {
      const p = ctx.params;
      if (p.muS > 0 || p.muK > 0) return { done: false, progress: 'Pon μₑ y μ_d a 0.' };
      if (ctx.state.end === 'bottom' && ctx.state.aMeasured !== null && p.F === 0) return { done: true, score: Math.abs(ctx.state.aMeasured) / (p.g * Math.sin(p.angle * DEG)) };
      return { done: false, progress: 'Deja que el bloque llegue abajo.' };
    },
  },
  {
    id: 'same-time',
    title: '¿Baja antes el más pesado?',
    objective: 'Deja bajar dos bloques de masas distintas (una al menos el doble que la otra) por la misma rampa y compara sus tiempos.',
    setup: { angle: 35, L: 5, s0: 5, v0: 0, m: 1, muS: 0.3, muK: 0.2, F: 0, g: 9.81 },
    instructions: ['Deja bajar el bloque de 1 kg hasta abajo.', 'Cambia la masa (por ejemplo a 10 kg) sin tocar nada más y repítelo.', 'Compara los tiempos en la tabla de Datos.'],
    hints: ['Peso, normal y rozamiento son todos proporcionales a m.'],
    explanation: 'Todas las fuerzas (componente del peso y rozamiento μN) son proporcionales a la masa, así que la aceleración a = g(sen θ − μ cos θ) no depende de m. Los dos bloques tardan exactamente lo mismo, igual que en la caída libre sin aire.',
    scoreLabel: 'Diferencia de tiempos',
    scoreUnit: '%',
    scoreBetter: 'min',
    check: (ctx) => {
      const runs = ctx.runs.filter((r) => r.finished && r.summary.endBottom === 1);
      const all = [...runs.map((r) => ({ m: r.params.m, t: r.summary.tEnd!, key: `${r.params.angle}|${r.params.muK}|${r.params.muS}|${r.params.L}|${r.params.s0}|${r.params.g}|${r.params.F}` }))];
      if (ctx.state.end === 'bottom') { const p = ctx.params; all.push({ m: p.m, t: ctx.state.tEnd, key: `${p.angle}|${p.muK}|${p.muS}|${p.L}|${p.s0}|${p.g}|${p.F}` }); }
      for (const a of all) for (const b of all) if (a.key === b.key && b.m >= 2 * a.m) return { done: true, score: (Math.abs(b.t - a.t) / a.t) * 100 };
      return { done: false, progress: all.length ? 'Ahora repite con otra masa (al menos el doble).' : 'Deja bajar el primer bloque hasta abajo.' };
    },
  },
  {
    id: 'constant-speed',
    title: 'Subir a velocidad constante',
    objective: 'El bloque sube con 2 m/s. Ajusta la fuerza F para que llegue arriba sin acelerar ni frenar.',
    setup: { angle: 25, L: 6, s0: 0.5, v0: 2, m: 3, muS: 0.4, muK: 0.3, F: 0, g: 9.81 },
    instructions: ['Pulsa reproducir: sin fuerza, el bloque frena y vuelve a caer.', 'Aumenta F (fuerza paralela a la rampa, hacia arriba).', 'Busca la F con la que la aceleración es cero mientras sube.'],
    hints: ['Mientras sube, el rozamiento dinámico apunta hacia abajo de la rampa.', 'F = mg sen θ + μ_d mg cos θ.'],
    explanation: 'A velocidad constante la fuerza neta es cero (primera ley de Newton): F = mg sen θ + μ_d mg cos θ. Con m = 3 kg, θ = 25° y μ_d = 0.3, F ≈ 12.43 + 8.00 ≈ 20.4 N. Empujar más acelera el bloque; empujar menos lo frena.',
    scoreLabel: 'Aceleración residual',
    scoreUnit: 'm/s²',
    scoreBetter: 'min',
    check: (ctx) => {
      const p = ctx.params;
      if (p.v0 <= 0) return { done: false, progress: 'El bloque tiene que salir subiendo (v₀ > 0).' };
      const a = slidingAcceleration(p, 1);
      if (ctx.state.end === 'top' && Math.abs(a) < 0.05) return { done: true, score: Math.abs(a) };
      if (ctx.state.end === 'top') return { done: false, progress: `Llega arriba, pero acelerando (${a.toFixed(2)} m/s²). Reduce F.` };
      return { done: false, progress: p.F === 0 ? 'Aumenta la fuerza F.' : `Con F = ${p.F} N la aceleración subiendo es ${a.toFixed(2)} m/s².` };
    },
  },
];

/* ------------------------------------------------------------------ model */

const f = (v: number, d = 3) => texNumber(v, d);

export const inclineModel: SimulationModel<InclineParams, InclineState> = {
  id: 'inclined-plane',
  version: 1,
  meta: {
    title: 'Plano inclinado',
    shortTitle: 'Plano inclinado',
    area: 'Mecánica',
    summary: 'Leyes de Newton con rozamiento: descompón el peso, decide si el bloque desliza y calcula su aceleración.',
    difficulty: 'Inicial',
    durationMin: 10,
    objectives: ['Descomponer el peso en sus componentes.', 'Distinguir rozamiento estático y dinámico.', 'Aplicar la segunda ley de Newton a lo largo de la rampa.'],
    accent: '--lab-incline',
  },
  groups: [
    { id: 'incline', label: 'Rampa' },
    { id: 'block', label: 'Bloque' },
    { id: 'friction', label: 'Rozamiento' },
    { id: 'display', label: 'Visualización' },
  ],
  params,
  defaults,
  presets: [
    { id: 'ice', label: 'Hielo', description: 'Casi sin rozamiento.', params: { muS: 0.03, muK: 0.02, F: 0, v0: 0, kAir: 0 } },
    { id: 'wood', label: 'Madera', description: 'μₑ = 0.5, μ_d = 0.3.', params: { muS: 0.5, muK: 0.3, F: 0, v0: 0, kAir: 0 } },
    { id: 'rubber', label: 'Goma', description: 'Mucho rozamiento: no desliza.', params: { muS: 1, muK: 0.8, F: 0, v0: 0, kAir: 0 } },
    { id: 'push', label: 'Empujar hacia arriba', description: 'Una fuerza de 40 N lo sube.', params: { F: 40, s0: 0.5, v0: 0, muS: 0.3, muK: 0.2, kAir: 0 } },
    { id: 'sled', label: 'Trineo con aire', description: 'Rampa de nieve de 200 m: el aire limita la velocidad.', params: { angle: 20, L: 200, s0: 200, v0: 0, m: 80, muS: 0.1, muK: 0.05, F: 0, kAir: 0.3 } },
    { id: 'throw', label: 'Lanzado hacia arriba', description: 'Sube, frena y vuelve a bajar.', params: { s0: 0.2, v0: 6, F: 0, muS: 0.3, muK: 0.2, L: 8, kAir: 0 } },
  ],
  validate(raw) {
    const r = validateScalars<InclineParams>(raw, params, defaults);
    if (r.params.muK > r.params.muS) {
      r.issues.push({ key: 'muK', message: 'El rozamiento dinámico no puede superar al estático: se ha igualado μ_d a μₑ.', severity: 'corrected' });
      r.params.muK = r.params.muS;
    }
    if (r.params.s0 > r.params.L) {
      r.issues.push({ key: 's0', message: 'La posición inicial no puede estar más allá de la rampa: se ha colocado arriba.', severity: 'corrected' });
      r.params.s0 = r.params.L;
    }
    return r;
  },
  applyChange(p, key, value) {
    const next = { ...p, [key]: value } as InclineParams;
    // Keep μk ≤ μs while the user moves either slider.
    if (key === 'muS' && next.muK > Number(value)) next.muK = Number(value);
    if (key === 'muK' && Number(value) > next.muS) next.muS = Number(value);
    // A longer/shorter ramp keeps the block at the top if it was there.
    if (key === 'L' && p.s0 >= p.L) next.s0 = Number(value);
    if (key === 'L' && next.s0 > Number(value)) next.s0 = Number(value);
    return next;
  },
  createState,
  cloneState: (s) => ({ ...s }),
  step,
  dt: (p) => inclineSpeed(p) / 240,
  stepQuantum: (p) => 0.05 * inclineSpeed(p),
  defaultSpeed: inclineSpeed,
  time: (s) => s.t,
  status: (s) => ({
    finished: s.end !== null,
    outcome: s.end === 'rest' ? 'El rozamiento estático sujeta el bloque: no se mueve.'
      : s.end === 'bottom' ? `Llega abajo en t = ${formatNumber(s.tEnd)} s a ${formatNumber(Math.abs(s.vEnd))} m/s`
      : s.end === 'top' ? `Llega arriba en t = ${formatNumber(s.tEnd)} s a ${formatNumber(Math.abs(s.vEnd))} m/s` : undefined,
  }),
  measurements(s, p) {
    const N = normalForce(p);
    const pred = predictFromRest(p);
    const E = mechanicalEnergy(p, s.s, s.v);
    const m: Measurement[] = [
      { id: 't', label: 'Tiempo', symbol: 't', value: s.t, unit: 's', precision: 2, level: 'explore', kind: 'live' },
      { id: 'v', label: 'Velocidad', symbol: 'v', value: s.v, unit: 'm/s', precision: 3, level: 'explore', kind: 'live' },
      { id: 'a', label: 'Aceleración', symbol: 'a', value: s.a, unit: 'm/s²', precision: 3, level: 'explore', kind: 'live' },
      { id: 's', label: 'Posición en la rampa', symbol: 's', value: s.s, unit: 'm', precision: 3, level: 'explore', kind: 'live' },
      { id: 'fr', label: 'Rozamiento', symbol: 'f_r', value: s.friction, unit: 'N', precision: 2, level: 'learn', kind: 'live' },
      { id: 'E', label: 'Energía mecánica', symbol: 'E', value: E, unit: 'J', precision: 3, level: 'learn', kind: 'live' },
      { id: 'Wf', label: 'Energía disipada por rozamiento', symbol: 'W_r', value: s.Wf, unit: 'J', precision: 3, level: 'learn', kind: 'live' },
      ...(p.kAir > 0 ? [
        { id: 'Wa', label: 'Energía disipada por el aire', symbol: 'W_aire', value: s.Wa, unit: 'J', precision: 3, level: 'learn', kind: 'live' } as Measurement,
        { id: 'vt', label: 'Velocidad límite bajando', symbol: 'v_t', value: terminalSpeed(p, -1), unit: 'm/s', precision: 4, level: 'explore', kind: 'predicted', note: terminalSpeed(p, -1) === null ? 'No desliza hacia abajo' : 'k v_t² = mg(sen θ − μ_d cos θ) − F' } as Measurement,
      ] : []),
      { id: 'tEnd', label: 'Tiempo hasta el final', symbol: 't_f', value: s.end && s.end !== 'rest' ? s.tEnd : null, unit: 's', precision: 4, level: 'explore', kind: 'result', note: s.end === 'rest' ? 'No se mueve' : undefined },
      { id: 'vEnd', label: 'Velocidad final', symbol: 'v_f', value: s.end && s.end !== 'rest' ? Math.abs(s.vEnd) : null, unit: 'm/s', precision: 4, level: 'explore', kind: 'result' },
      { id: 'W', label: 'Peso', symbol: 'P = mg', value: p.m * p.g, unit: 'N', precision: 2, level: 'explore', kind: 'predicted' },
      { id: 'Wx', label: 'Componente del peso paralela', symbol: 'mg sen θ', value: weightAlong(p), unit: 'N', precision: 3, level: 'explore', kind: 'predicted' },
      { id: 'N', label: 'Normal', symbol: 'N = mg cos θ', value: N, unit: 'N', precision: 3, level: 'explore', kind: 'predicted' },
      { id: 'fmax', label: 'Rozamiento estático máximo', symbol: 'μₑN', value: p.muS * N, unit: 'N', precision: 3, level: 'learn', kind: 'predicted' },
      { id: 'apred', label: 'Aceleración (Newton)', symbol: 'a', value: pred ? pred.a : holdsAtRest(p) && p.v0 === 0 ? 0 : null, unit: 'm/s²', precision: 4, level: 'explore', kind: 'predicted', note: holdsAtRest(p) && p.v0 === 0 ? 'No desliza' : p.v0 !== 0 ? 'Con v₀ ≠ 0 depende del sentido' : undefined },
      { id: 'tpred', label: 'Tiempo hasta el final (fórmula)', symbol: 't', value: pred ? pred.t : null, unit: 's', precision: 4, level: 'learn', kind: 'predicted' },
      { id: 'thc', label: 'Ángulo crítico', symbol: 'θc = arctan μₑ', value: criticalAngle(p.muS), unit: '°', precision: 2, level: 'learn', kind: 'predicted' },
    ];
    return m;
  },
  series: [
    { id: 's', label: 's', unit: 'm', color: '--sci-position', sample: (s) => s.s },
    { id: 'v', label: 'v', unit: 'm/s', color: '--sci-velocity', sample: (s) => s.v },
    { id: 'a', label: 'a', unit: 'm/s²', color: '--sci-acceleration', sample: (s) => s.a },
    { id: 'K', label: 'K', unit: 'J', color: '--sci-kinetic', sample: (s, p) => 0.5 * p.m * s.v * s.v },
    { id: 'U', label: 'U', unit: 'J', color: '--sci-potential', sample: (s, p) => p.m * p.g * height(p, s.s) },
    { id: 'E', label: 'E', unit: 'J', color: '--sci-energy', sample: (s, p) => mechanicalEnergy(p, s.s, s.v) },
    { id: 'Wf', label: 'Disipada', unit: 'J', color: '--sci-reference', sample: (s) => s.Wf + s.Wa },
  ],
  charts: [
    { id: 'v', title: 'Velocidad v(t)', x: 't', y: ['v'], level: 'explore', symmetric: true },
    { id: 's', title: 'Posición s(t)', x: 't', y: ['s'], level: 'explore' },
    { id: 'a', title: 'Aceleración a(t)', x: 't', y: ['a'], level: 'learn', symmetric: true },
    { id: 'energy', title: 'Energías', x: 't', y: ['K', 'U', 'E', 'Wf'], level: 'learn' },
  ],
  defaultCharts: ['v', 'energy'],
  diagnostics(s, p) {
    const out: Diagnostic[] = [p.kAir > 0
      ? { id: 'rk4', level: 'info', message: 'Con resistencia del aire la aceleración depende de v: se integra con RK4 en pasos cortos y las paradas y llegadas se localizan por interpolación.' }
      : { id: 'exact', level: 'info', message: 'Integración exacta: entre eventos la aceleración es constante y los instantes de parada y llegada se calculan analíticamente.' }];
    const balance = mechanicalEnergy(p, s.s, s.v) + s.Wf + s.Wa - s.WF - s.E0;
    out.push({ id: 'balance', level: Math.abs(balance) > 1e-6 * Math.max(1, s.E0) ? 'warning' : 'info', message: `Balance de energía E + W_roz − W_F − E₀ = ${balance.toExponential(2)} J.` });
    return out;
  },
  summarize: (s, p) => ({
    tEnd: s.end && s.end !== 'rest' ? s.tEnd : NaN,
    vEnd: s.end && s.end !== 'rest' ? Math.abs(s.vEnd) : NaN,
    endBottom: s.end === 'bottom' ? 1 : 0,
    a: s.aMeasured ?? 0,
    angle: p.angle,
  }),
  summaryLabels: { tEnd: { label: 'Tiempo', unit: 's' }, vEnd: { label: 'Velocidad final', unit: 'm/s' }, a: { label: 'Aceleración', unit: 'm/s²' } },
  experiments,
  learning: {
    intro: 'Un bloque sobre una rampa es el ejemplo clásico de las leyes de Newton: hay que descomponer el peso, decidir si el rozamiento estático aguanta y, si el bloque desliza, aplicar F = ma a lo largo de la rampa.',
    concepts: [
      { title: 'Descomponer el peso', body: 'El peso mg apunta hacia abajo. Respecto a la rampa tiene una componente paralela mg sen θ, que tira del bloque hacia abajo, y otra perpendicular mg cos θ, que la rampa compensa con la normal N.' },
      { title: 'Rozamiento estático', body: 'Mientras el bloque está quieto, el rozamiento estático se ajusta a lo necesario para impedir el movimiento, hasta un máximo μₑN. Si hace falta más, el bloque empieza a deslizar.' },
      { title: 'Rozamiento dinámico', body: 'Cuando el bloque desliza, el rozamiento vale μ_d·N y siempre se opone al movimiento. Normalmente μ_d < μₑ: cuesta más arrancar que mantener el movimiento.' },
      { title: 'La masa no importa (para la aceleración)', body: 'Todas las fuerzas son proporcionales a m, así que a = g(sen θ ∓ μ cos θ) no depende de la masa.' },
    ],
    equations: [
      { id: 'newton', title: 'Segunda ley a lo largo de la rampa', tex: 'm a = F - m g \\sin\\theta \\mp \\mu_d\\, m g \\cos\\theta', level: 'explore', description: 'El signo del rozamiento es el contrario al de la velocidad.' },
      { id: 'normal', title: 'Normal', tex: 'N = m g \\cos\\theta', level: 'explore', live: (p) => `N = ${f(p.m, 2)}\\cdot ${f(p.g, 2)}\\cdot\\cos ${f(p.angle, 1)}^\\circ = ${f(normalForce(p), 3)}\\,\\mathrm{N}` },
      { id: 'slide', title: 'Aceleración al bajar (sin F)', tex: 'a = g(\\sin\\theta - \\mu_d\\cos\\theta)', level: 'explore', live: (p) => holdsAtRest(p) ? `\\tan ${f(p.angle, 1)}^\\circ = ${f(Math.tan(p.angle * DEG), 3)} \\le \\mu_e = ${f(p.muS, 2)}\\ \\Rightarrow\\ \\text{no desliza}` : `a = ${f(Math.abs(accelerationFromRest(p)), 4)}\\,\\mathrm{m/s^2}` },
      { id: 'critical', title: 'Condición para deslizar', tex: '\\tan\\theta > \\mu_e', level: 'learn', live: (p) => `\\theta_c = \\arctan ${f(p.muS, 2)} = ${f(criticalAngle(p.muS), 2)}^\\circ` },
      { id: 'air', title: 'Resistencia del aire y velocidad límite', tex: 'm a = F - m g\\sin\\theta \\mp \\mu_d m g\\cos\\theta \\mp k v^2,\\qquad v_t = \\sqrt{\\frac{m g(\\sin\\theta - \\mu_d\\cos\\theta) - F}{k}}', level: 'learn', live: (p) => { const vt = terminalSpeed(p, -1); return p.kAir > 0 ? (vt === null ? '\\text{No desliza hacia abajo}' : `v_t = ${f(vt, 3)}\\,\\mathrm{m/s}`) : null; } },
      { id: 'energy', title: 'Balance de energía', tex: '\\Delta K + \\Delta U = W_F - W_{roz}', level: 'learn', live: (_p, s) => `W_{roz} = ${f(s.Wf, 3)}\\,\\mathrm{J}` },
    ],
    variables: [
      { symbol: '\\theta', meaning: 'Inclinación de la rampa', unit: '°' },
      { symbol: 'm', meaning: 'Masa del bloque', unit: 'kg' },
      { symbol: 'N', meaning: 'Fuerza normal', unit: 'N' },
      { symbol: '\\mu_e,\\ \\mu_d', meaning: 'Coeficientes de rozamiento estático y dinámico', unit: '—' },
      { symbol: 'F', meaning: 'Fuerza aplicada paralela a la rampa (+ hacia arriba)', unit: 'N' },
      { symbol: 's,\\ v,\\ a', meaning: 'Posición, velocidad y aceleración a lo largo de la rampa (+ hacia arriba)', unit: 'm, m/s, m/s²' },
    ],
    questions: [
      { id: 'q1', prompt: 'Un bloque está quieto en una rampa. La fuerza de rozamiento estático que actúa sobre él vale…', options: ['μₑ·N siempre', 'Exactamente mg sen θ', 'Cero'], correct: 1, feedback: 'El rozamiento estático solo vale lo necesario para equilibrar: aquí, la componente del peso mg sen θ (siempre que no supere μₑN).' },
      { id: 'q2', prompt: 'Si duplicas la masa del bloque, su aceleración al deslizar…', options: ['Se duplica', 'Se reduce a la mitad', 'No cambia'], correct: 2, feedback: 'Todas las fuerzas crecen con m y se cancela en a = F/m.' },
      { id: 'q3', prompt: '¿Para qué ángulo empieza a deslizar un bloque con μₑ = 1?', options: ['30°', '45°', '60°'], correct: 1, feedback: 'tan θ = 1 ⇒ θ = 45°.' },
    ],
    assumptions: ['Bloque rígido que no vuelca ni rueda.', 'Rozamiento de Coulomb: estático hasta μₑN y dinámico constante μ_dN.', 'La fuerza aplicada es paralela a la rampa (no cambia la normal).', 'Resistencia del aire opcional, cuadrática (F = k v²) con k constante.'],
    limitations: ['Los coeficientes de rozamiento reales dependen de la velocidad, la temperatura y el estado de las superficies.', 'Al llegar al final de la rampa la simulación se detiene (no modela el tramo horizontal).'],
    numerics: [{ title: 'Solución exacta', body: 'Entre eventos las fuerzas son constantes, así que la posición se avanza con s = s₀ + vt + at²/2 sin error de integración. Los instantes de parada (v = 0) y de llegada a los extremos se calculan resolviendo la ecuación de segundo grado.' }],
  },
};
