import { formatNumber, texNumber } from '../../utilities/format';
/**
 * DC circuits: Ohm's law with two resistors (series or parallel) and the RC
 * circuit (charging and discharging a capacitor through a resistor).
 *
 * RC: R dq/dt + q/C = V (charge) or R dq/dt + q/C = 0 (discharge). The exact
 * exponential update q(t+h) = q∞ + (q − q∞)·e^(−h/τ) is used, so the result does
 * not depend on the time step.
 *
 * The battery may have an internal resistance r (in series with it): it lowers the
 * terminal voltage under load and slows the charge, τ = (R + r)C.
 */
import type { Diagnostic, GuidedExperiment, Measurement, ParamSpec, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

export type CircuitKind = 'rc' | 'series' | 'parallel';
export type RcPhase = 'charge' | 'discharge';

export interface CircuitParams {
  circuit: CircuitKind;
  V: number; // V (emf of the battery)
  r: number; // Ω, internal resistance of the battery
  R1: number; // Ω
  R2: number; // Ω
  C: number; // µF
  phase: RcPhase;
  showCurrent: boolean;
}

const defaults: CircuitParams = { circuit: 'rc', V: 9, r: 0, R1: 1000, R2: 2000, C: 1000, phase: 'charge', showCurrent: true };

const params: ParamSpec[] = [
  {
    kind: 'select', key: 'circuit', label: 'Circuito', group: 'circuit', level: 'explore',
    options: [
      { value: 'rc', label: 'Condensador y resistencia (RC)' },
      { value: 'series', label: 'Dos resistencias en serie' },
      { value: 'parallel', label: 'Dos resistencias en paralelo' },
    ],
  },
  { kind: 'number', key: 'V', label: 'Tensión de la pila', symbol: 'V', unit: 'V', min: 0.5, max: 24, limits: [1e-6, 1e6], step: 0.5, precision: 1, group: 'circuit', level: 'explore' },
  { kind: 'number', key: 'r', label: 'Resistencia interna de la pila', symbol: 'r', unit: 'Ω', min: 0, max: 100, limits: [0, 1e12], step: 0.1, precision: 1, group: 'circuit', level: 'learn', description: 'Las pilas reales tienen una pequeña resistencia propia (una pila AA nueva ≈ 0.2 Ω, gastada varios Ω): con corriente, la tensión en bornes baja a V − I·r. 0 = pila ideal.' },
  { kind: 'number', key: 'R1', label: 'Resistencia R₁', symbol: 'R₁', unit: 'Ω', min: 1, max: 100000, limits: [1e-6, 1e12], step: 1, scale: 'log', precision: 0, group: 'circuit', level: 'explore' },
  { kind: 'number', key: 'R2', label: 'Resistencia R₂', symbol: 'R₂', unit: 'Ω', min: 1, max: 100000, limits: [1e-6, 1e12], step: 1, scale: 'log', precision: 0, group: 'circuit', level: 'explore', },
  { kind: 'number', key: 'C', label: 'Capacidad', symbol: 'C', unit: 'µF', min: 1, max: 10000, limits: [1e-6, 1e9], step: 1, scale: 'log', precision: 0, group: 'circuit', level: 'explore', },
  {
    kind: 'select', key: 'phase', label: 'Interruptor (RC)', group: 'circuit', level: 'explore',
    options: [{ value: 'charge', label: 'Cargar: conectar la pila' }, { value: 'discharge', label: 'Descargar: quitar la pila' }],
  },
  { kind: 'boolean', key: 'showCurrent', label: 'Animar la corriente', group: 'display', level: 'explore', resets: false },
];

export const MICRO = 1e-6;

/* ------------------------------------------------------------------ physics */

export interface CircuitState {
  t: number;
  /** Charge on the capacitor (C). */
  q: number;
  /** Charge that has flowed through the battery / R1 branch (for the animation), in units of I·s. */
  flow1: number;
  flow2: number;
  /** Times at which V_C crossed 63.2 % (charging) or 50 % (discharging) — null until then. */
  t63: number | null;
  t50: number | null;
  done: boolean;
}

/** Time constant: the battery (and its internal resistance) is only in the loop while charging. */
export const tau = (p: CircuitParams): number => (p.R1 + (p.phase === 'charge' ? p.r : 0)) * p.C * MICRO;
/** Equivalent resistance of the external circuit (without the internal resistance). */
export const equivalentResistance = (p: CircuitParams): number => (p.circuit === 'series' ? p.R1 + p.R2 : p.circuit === 'parallel' ? (p.R1 * p.R2) / (p.R1 + p.R2) : p.R1);
/** Current through the battery for the resistor circuits: I = V/(R_eq + r). */
export const batteryCurrent = (p: CircuitParams): number => p.V / (equivalentResistance(p) + p.r);
/** Terminal voltage of the battery with the resistor circuits: V − I·r. */
export const terminalVoltage = (p: CircuitParams): number => p.V - batteryCurrent(p) * p.r;
const ONE_MINUS_INV_E = 1 - Math.exp(-1);

/** Branch currents (A): RC → [I, 0]; series → [I, I]; parallel → [I1, I2]. */
export function currents(p: CircuitParams, s: CircuitState): [number, number] {
  if (p.circuit === 'series') { const I = batteryCurrent(p); return [I, I]; }
  if (p.circuit === 'parallel') { const Vt = terminalVoltage(p); return [Vt / p.R1, Vt / p.R2]; }
  const Vc = s.q / (p.C * MICRO);
  return [p.phase === 'charge' ? (p.V - Vc) / (p.R1 + p.r) : -Vc / p.R1, 0];
}
export const capacitorVoltage = (p: CircuitParams, s: CircuitState): number => s.q / (p.C * MICRO);

export function createState(p: CircuitParams): CircuitState {
  return { t: 0, q: p.circuit === 'rc' && p.phase === 'discharge' ? p.C * MICRO * p.V : 0, flow1: 0, flow2: 0, t63: null, t50: null, done: false };
}

export function step(s: CircuitState, p: CircuitParams, dt: number): void {
  if (s.done) return;
  if (p.circuit !== 'rc') {
    const [I1, I2] = currents(p, s);
    s.flow1 += I1 * dt;
    s.flow2 += I2 * dt;
    s.t += dt;
    return;
  }
  const T = tau(p);
  const Q = p.C * MICRO * p.V;
  const qInf = p.phase === 'charge' ? Q : 0;
  const q0 = s.q;
  const q1 = qInf + (q0 - qInf) * Math.exp(-dt / T);
  // Exact crossing instants of the reference levels within the step.
  const cross = (level: number): number | null => {
    if ((q0 - level) * (q1 - level) > 0 || q0 === level) return null;
    return s.t - T * Math.log((level - qInf) / (q0 - qInf));
  };
  if (p.phase === 'charge' && s.t63 === null) s.t63 = cross(ONE_MINUS_INV_E * Q);
  if (p.phase === 'discharge' && s.t50 === null) s.t50 = cross(0.5 * Q);
  s.flow1 += q1 - q0;
  s.q = q1;
  s.t += dt;
  if (s.t >= 8 * T) s.done = true;
}

/* ------------------------------------------------------------------ experiments */


const experiments: GuidedExperiment<CircuitParams, CircuitState>[] = [
  {
    id: 'time-constant',
    title: 'La constante de tiempo',
    objective: 'Carga el condensador y mide cuánto tarda en llegar al 63 % de la tensión de la pila. Compáralo con τ = RC.',
    setup: { circuit: 'rc', phase: 'charge', V: 9, R1: 1000, C: 1000 },
    instructions: ['Pulsa reproducir para cargar el condensador.', 'Espera a que la tensión del condensador supere el 63 % de la pila.', 'Mira en Datos el tiempo medido y τ = RC.'],
    hints: ['Con R = 1 kΩ y C = 1000 µF, τ = 1000 · 0.001 = 1 s.'],
    explanation: 'En un tiempo τ = RC el condensador alcanza el 1 − 1/e ≈ 63.2 % de su carga final. Tras 5τ está cargado al 99.3 %: en la práctica, "cargado". La constante de tiempo depende solo de R y C, no de la tensión de la pila.',
    scoreLabel: 't₆₃ / RC',
    check: (ctx) => {
      const p = ctx.params;
      if (p.circuit !== 'rc' || p.phase !== 'charge') return { done: false, progress: 'Usa el circuito RC en modo carga.' };
      if (ctx.state.t63 !== null) return { done: true, score: ctx.state.t63 / tau(p) };
      return { done: false, progress: `V_C = ${((capacitorVoltage(p, ctx.state) / p.V) * 100).toFixed(0)} % de la pila.` };
    },
  },
  {
    id: 'double-r',
    title: 'Más resistencia, carga más lenta',
    objective: 'Mide el tiempo de carga al 63 % con una resistencia y con otra al menos el doble.',
    setup: { circuit: 'rc', phase: 'charge', V: 9, R1: 500, C: 1000 },
    instructions: ['Carga el condensador con R₁ = 500 Ω y deja que termine (o pulsa “Fijar ejecución”).', 'Duplica R₁ (1000 Ω o más) y vuelve a cargar.', 'Compara los tiempos en la tabla de Datos.'],
    hints: ['τ = RC es proporcional a R.'],
    explanation: 'La resistencia limita la corriente: con el doble de resistencia la corriente inicial V/R es la mitad y el condensador tarda el doble en cargarse. τ = RC crece en proporción a R (y a C).',
    scoreLabel: 'Cociente de tiempos',
    scoreBetter: 'max',
    check: (ctx) => {
      const obs = ctx.runs.filter((r) => r.params.circuit === 'rc' && r.params.phase === 'charge' && Number.isFinite(r.summary.t63)).map((r) => ({ R: r.params.R1, C: r.params.C, t: r.summary.t63! }));
      if (ctx.state.t63 !== null && ctx.params.circuit === 'rc') obs.push({ R: ctx.params.R1, C: ctx.params.C, t: ctx.state.t63 });
      for (const a of obs) for (const b of obs) if (a.C === b.C && b.R >= 2 * a.R) return { done: true, score: b.t / a.t };
      return { done: false, progress: obs.length ? 'Ahora carga con al menos el doble de resistencia.' : 'Carga primero con 500 Ω.' };
    },
  },
  {
    id: 'discharge',
    title: 'Vida media de la descarga',
    objective: 'Descarga el condensador y mide cuándo le queda la mitad de la tensión.',
    setup: { circuit: 'rc', phase: 'charge', V: 9, R1: 2000, C: 500 },
    instructions: ['Cambia el interruptor a "Descargar".', 'Ejecuta y espera a que la tensión baje a la mitad.', 'Compara el tiempo con τ·ln 2.'],
    hints: ['V(t) = V₀ e^(−t/τ) = V₀/2 cuando t = τ ln 2 ≈ 0.69 τ.'],
    explanation: 'La descarga es exponencial: en cada intervalo τ·ln 2 la tensión se reduce a la mitad, sin importar cuánta carga quede. Es la misma ley que la desintegración radiactiva o el enfriamiento de un café.',
    scoreLabel: 't₅₀ / (τ ln 2)',
    check: (ctx) => {
      const p = ctx.params;
      if (p.circuit !== 'rc' || p.phase !== 'discharge') return { done: false, progress: 'Pon el interruptor en "Descargar".' };
      if (ctx.state.t50 !== null) return { done: true, score: ctx.state.t50 / (tau(p) * Math.LN2) };
      return { done: false, progress: 'Ejecuta la descarga.' };
    },
  },
  {
    id: 'ohm',
    title: 'Ajustar una corriente',
    objective: 'En el circuito en serie con una pila de 9 V y R₁ = 300 Ω, elige R₂ para que circulen exactamente 10 mA (±1 %).',
    setup: { circuit: 'series', V: 9, R1: 300, R2: 100 },
    instructions: ['Mira la corriente medida en Datos.', 'Cambia R₂ hasta que la corriente sea 10 mA.'],
    hints: ['Ley de Ohm: R_total = V/I = 9/0.01 = 900 Ω.', 'En serie las resistencias se suman.'],
    explanation: 'Con la ley de Ohm, la resistencia total necesaria es V/I = 900 Ω. En serie R_total = R₁ + R₂, así que R₂ = 600 Ω. Las dos resistencias se reparten la tensión en proporción a su valor: 3 V en R₁ y 6 V en R₂.',
    scoreLabel: 'Corriente',
    scoreUnit: 'mA',
    check: (ctx) => {
      const p = ctx.params;
      if (p.circuit !== 'series') return { done: false, progress: 'Usa el circuito en serie.' };
      const I = currents(p, ctx.state)[0];
      if (p.V === 9 && p.R1 === 300 && Math.abs(I - 0.01) <= 0.0001) return { done: true, score: I * 1000 };
      return { done: false, progress: `Corriente actual: ${(I * 1000).toFixed(2)} mA.` };
    },
  },
  {
    id: 'max-power',
    title: 'Máxima potencia de una pila real',
    objective: 'Una pila de 9 V con resistencia interna r = 5 Ω alimenta dos resistencias en serie. Elige R₁ y R₂ para que les llegue la mayor potencia posible.',
    setup: { circuit: 'series', V: 9, r: 5, R1: 20, R2: 20 },
    instructions: ['Mira en Datos la potencia que reciben las resistencias.', 'Cambia R₁ y R₂ (por ejemplo, bájalas) y observa cómo cambia esa potencia.', 'Busca el máximo.'],
    hints: ['Con R muy grande casi no pasa corriente; con R muy pequeña casi toda la potencia se queda en la pila.', 'El máximo está cuando la resistencia externa es igual a la interna: R₁ + R₂ = r.'],
    explanation: 'La potencia en la carga es P = ε²R/(R + r)², que es máxima cuando R = r (teorema de máxima transferencia de potencia): P_max = ε²/(4r) ≈ 4.05 W. En ese punto la pila pierde dentro tanta potencia como entrega, así que el rendimiento es solo del 50 %. Por eso se usa para adaptar señales (antenas, altavoces) y no para alimentar aparatos.',
    scoreLabel: 'Potencia en las resistencias',
    scoreUnit: 'W',
    scoreBetter: 'max',
    check: (ctx) => {
      const p = ctx.params;
      if (p.circuit !== 'series') return { done: false, progress: 'Usa el circuito en serie.' };
      if (!(p.r > 0)) return { done: false, progress: 'La pila debe tener resistencia interna.' };
      const R = p.R1 + p.R2;
      const P = (p.V * p.V * R) / (R + p.r) ** 2;
      if (Math.abs(R - p.r) <= 0.05 * p.r) return { done: true, score: P };
      return { done: false, progress: `Ahora llegan ${formatNumber(P)} W a las resistencias (R₁ + R₂ = ${formatNumber(R)} Ω).` };
    },
  },
];

/* ------------------------------------------------------------------ model */

const f = (v: number, d = 3) => texNumber(v, d);
const mA = (I: number) => I * 1000;

export const circuitModel: SimulationModel<CircuitParams, CircuitState> = {
  id: 'circuits',
  version: 1,
  meta: {
    title: 'Circuitos eléctricos',
    shortTitle: 'Circuitos',
    area: 'Electromagnetismo',
    summary: 'Ley de Ohm, resistencias en serie y en paralelo, y la carga y descarga de un condensador.',
    difficulty: 'Inicial',
    durationMin: 10,
    objectives: ['Aplicar la ley de Ohm.', 'Calcular resistencias equivalentes.', 'Entender la constante de tiempo τ = RC.'],
    accent: '--lab-circuits',
  },
  groups: [{ id: 'circuit', label: 'Circuito' }, { id: 'display', label: 'Visualización' }],
  params,
  defaults,
  presets: [
    { id: 'rc-1s', label: 'RC de 1 s', description: '1 kΩ y 1000 µF.', params: { circuit: 'rc', phase: 'charge', R1: 1000, C: 1000, r: 0 } },
    { id: 'rc-slow', label: 'Carga lenta', description: 'τ = 10 s.', params: { circuit: 'rc', phase: 'charge', R1: 10000, C: 1000, r: 0 } },
    { id: 'discharge', label: 'Descarga', params: { circuit: 'rc', phase: 'discharge', R1: 1000, C: 1000, r: 0 } },
    { id: 'series', label: 'Serie', description: '300 Ω + 600 Ω.', params: { circuit: 'series', V: 9, R1: 300, R2: 600, r: 0 } },
    { id: 'parallel', label: 'Paralelo', description: 'Dos resistencias iguales.', params: { circuit: 'parallel', V: 12, R1: 100, R2: 100, r: 0 } },
    { id: 'worn', label: 'Pila gastada', description: 'Pila de 9 V con 30 Ω internos alimentando 100 Ω: la tensión en bornes cae.', params: { circuit: 'series', V: 9, r: 30, R1: 50, R2: 50 } },
  ],
  validate: (raw) => validateScalars<CircuitParams>(raw, params, defaults),
  inactiveParams: (p) => (p.circuit === 'rc' ? ['R2'] : ['C', 'phase']),
  createState,
  cloneState: (s) => ({ ...s }),
  step,
  dt: (p) => (p.circuit === 'rc' ? tau(p) / 400 : 1 / 60),
  stepQuantum: (p) => (p.circuit === 'rc' ? tau(p) / 10 : 0.1),
  defaultSpeed: (p) => (p.circuit === 'rc' ? tau(p) / 1.5 : 1),
  time: (s) => s.t,
  status: (s, p) => ({
    finished: s.done,
    outcome: s.done ? (p.phase === 'charge' ? `Cargado: V_C = ${formatNumber(capacitorVoltage(p, s))} V tras 8τ` : `Descargado: V_C = ${formatNumber(capacitorVoltage(p, s), 3)} V tras 8τ`) : undefined,
  }),
  measurements(s, p) {
    const [I1, I2] = currents(p, s);
    const Req = equivalentResistance(p);
    if (p.circuit === 'rc') {
      const Vc = capacitorVoltage(p, s);
      const m: Measurement[] = [
        { id: 't', label: 'Tiempo', symbol: 't', value: s.t, unit: 's', precision: 3, level: 'explore', kind: 'live' },
        { id: 'Vc', label: 'Tensión del condensador', symbol: 'V_C', value: Vc, unit: 'V', precision: 3, level: 'explore', kind: 'live' },
        { id: 'I', label: 'Corriente', symbol: 'I', value: mA(I1), unit: 'mA', precision: 3, level: 'explore', kind: 'live' },
        { id: 'pct', label: 'Carga respecto a la máxima', symbol: 'q/CV', value: (Vc / p.V) * 100, unit: '%', precision: 1, level: 'explore', kind: 'live' },
        { id: 'VR', label: 'Tensión en la resistencia', symbol: 'V_R = IR', value: I1 * p.R1, unit: 'V', precision: 3, level: 'learn', kind: 'live' },
        { id: 'q', label: 'Carga', symbol: 'q', value: s.q * 1e6, unit: 'µC', precision: 1, level: 'learn', kind: 'live' },
        { id: 'U', label: 'Energía en el condensador', symbol: '½CV_C²', value: 0.5 * p.C * MICRO * Vc * Vc, unit: 'J', precision: 4, level: 'learn', kind: 'live' },
        { id: 't63', label: 'Tiempo hasta el 63 %', symbol: 't₆₃', value: s.t63, unit: 's', precision: 4, level: 'explore', kind: 'result', note: p.phase === 'discharge' ? 'Solo en la carga' : undefined },
        { id: 't50', label: 'Tiempo hasta la mitad', symbol: 't₅₀', value: s.t50, unit: 's', precision: 4, level: 'explore', kind: 'result', note: p.phase === 'charge' ? 'Solo en la descarga' : undefined },
        { id: 'tau', label: 'Constante de tiempo', symbol: p.r > 0 && p.phase === 'charge' ? 'τ = (R + r)C' : 'τ = RC', value: tau(p), unit: 's', precision: 4, level: 'explore', kind: 'predicted' },
        { id: 'I0', label: 'Corriente inicial', symbol: p.r > 0 && p.phase === 'charge' ? 'V/(R + r)' : 'V/R', value: mA(p.V / (p.R1 + (p.phase === 'charge' ? p.r : 0))), unit: 'mA', precision: 3, level: 'explore', kind: 'predicted' },
        { id: 'Q', label: 'Carga máxima', symbol: 'Q = CV', value: p.C * p.V, unit: 'µC', precision: 1, level: 'learn', kind: 'predicted' },
        { id: 'thalf', label: 'Vida media', symbol: 'τ ln 2', value: tau(p) * Math.LN2, unit: 's', precision: 4, level: 'learn', kind: 'predicted' },
      ];
      return m;
    }
    const m: Measurement[] = [
      { id: 'I', label: 'Corriente total', symbol: p.r > 0 ? 'I = V/(R_eq + r)' : 'I', value: mA(batteryCurrent(p)), unit: 'mA', precision: 3, level: 'explore', kind: 'live' },
      { id: 'Req', label: 'Resistencia equivalente', symbol: 'R_eq', value: Req, unit: 'Ω', precision: 1, level: 'explore', kind: 'live' },
      { id: 'V1', label: 'Tensión en R₁', symbol: 'V₁', value: p.circuit === 'series' ? I1 * p.R1 : terminalVoltage(p), unit: 'V', precision: 3, level: 'explore', kind: 'live' },
      { id: 'V2', label: 'Tensión en R₂', symbol: 'V₂', value: p.circuit === 'series' ? I2 * p.R2 : terminalVoltage(p), unit: 'V', precision: 3, level: 'explore', kind: 'live' },
      { id: 'I1', label: 'Corriente por R₁', symbol: 'I₁', value: mA(I1), unit: 'mA', precision: 3, level: 'learn', kind: 'live' },
      { id: 'I2', label: 'Corriente por R₂', symbol: 'I₂', value: mA(I2), unit: 'mA', precision: 3, level: 'learn', kind: 'live' },
      { id: 'P', label: 'Potencia de la pila', symbol: 'P = VI', value: p.V * batteryCurrent(p), unit: 'W', precision: 4, level: 'learn', kind: 'live' },
      ...(p.r > 0 ? [
        { id: 'Vt', label: 'Tensión en bornes de la pila', symbol: 'V − I·r', value: terminalVoltage(p), unit: 'V', precision: 4, level: 'explore', kind: 'live' } as Measurement,
        { id: 'Pr', label: 'Potencia perdida dentro de la pila', symbol: 'I²r', value: batteryCurrent(p) ** 2 * p.r, unit: 'W', precision: 4, level: 'learn', kind: 'live' } as Measurement,
        { id: 'Icc', label: 'Corriente de cortocircuito', symbol: 'V/r', value: mA(p.V / p.r), unit: 'mA', precision: 3, level: 'learn', kind: 'predicted' } as Measurement,
      ] : []),
    ];
    return m;
  },
  series: [
    { id: 'Vc', label: 'V_C', unit: 'V', color: '--sci-potential', sample: (s, p) => (p.circuit === 'rc' ? capacitorVoltage(p, s) : NaN) },
    { id: 'VR', label: 'V_R', unit: 'V', color: '--sci-velocity', sample: (s, p) => currents(p, s)[0] * p.R1 },
    { id: 'I', label: 'I', unit: 'mA', color: '--sci-field', sample: (s, p) => mA(currents(p, s)[0]) },
    { id: 'U', label: 'Energía', unit: 'J', color: '--sci-energy', sample: (s, p) => (p.circuit === 'rc' ? 0.5 * p.C * MICRO * capacitorVoltage(p, s) ** 2 : NaN) },
  ],
  charts: [
    { id: 'V', title: 'Tensiones V_C y V_R', x: 't', y: ['Vc', 'VR'], level: 'explore' },
    { id: 'I', title: 'Corriente I(t)', x: 't', y: ['I'], level: 'explore', symmetric: true },
    { id: 'U', title: 'Energía almacenada', x: 't', y: ['U'], level: 'learn' },
  ],
  defaultCharts: ['V', 'I'],
  diagnostics: () => [{ id: 'exact', level: 'info', message: 'Solución exacta: la carga se actualiza con la exponencial q∞ + (q − q∞)·e^(−Δt/τ) y los tiempos de 63 % y 50 % se calculan analíticamente dentro de cada paso.' }] as Diagnostic[],
  summarize: (s, p) => ({ t63: s.t63 ?? NaN, t50: s.t50 ?? NaN, tau: tau(p), I: mA(currents(p, s)[0]) }),
  summaryLabels: { t63: { label: 't₆₃', unit: 's' }, t50: { label: 't₅₀', unit: 's' }, tau: { label: 'τ', unit: 's' } },
  experiments,
  learning: {
    intro: 'Un circuito es un camino cerrado por el que circulan cargas empujadas por una pila. La ley de Ohm relaciona tensión, corriente y resistencia; y un condensador, que almacena carga, introduce el tiempo: se carga y descarga de forma exponencial.',
    concepts: [
      { title: 'Ley de Ohm', body: 'La corriente que atraviesa una resistencia es proporcional a la tensión entre sus extremos: I = V/R. Se mide en amperios (A); 1 mA = 0,001 A.' },
      { title: 'Serie y paralelo', body: 'En serie la corriente es la misma y las tensiones se suman: R_eq = R₁ + R₂. En paralelo la tensión es la misma y las corrientes se suman: 1/R_eq = 1/R₁ + 1/R₂ (siempre menor que la menor).' },
      { title: 'Condensador', body: 'Dos placas que almacenan carga: q = C·V_C. Al cargarse, su tensión se opone a la de la pila y la corriente disminuye hasta anularse.' },
      { title: 'Constante de tiempo', body: 'τ = RC marca el ritmo: en un tiempo τ el condensador llega al 63 % de la carga; en 5τ está prácticamente cargado.' },
    ],
    equations: [
      { id: 'ohm', title: 'Ley de Ohm', tex: 'V = I\\,R', level: 'explore', live: (p) => (p.circuit === 'rc' ? null : `I = \\frac{${f(p.V, 1)}}{${f(equivalentResistance(p), 1)}${p.r > 0 ? ` + ${f(p.r, 2)}` : ''}} = ${f(mA(batteryCurrent(p)), 3)}\\,\\mathrm{mA}`) },
      { id: 'internal', title: 'Pila con resistencia interna', tex: 'I = \\frac{\\varepsilon}{R_{eq} + r},\\qquad V_{bornes} = \\varepsilon - I\\,r', level: 'learn', live: (p) => (p.r > 0 && p.circuit !== 'rc' ? `V_{bornes} = ${f(p.V, 2)} - ${f(batteryCurrent(p), 4)}\\cdot ${f(p.r, 2)} = ${f(terminalVoltage(p), 4)}\\,\\mathrm{V}` : null) },
      { id: 'series', title: 'Resistencias en serie', tex: 'R_{eq} = R_1 + R_2', level: 'explore' },
      { id: 'parallel', title: 'Resistencias en paralelo', tex: '\\frac{1}{R_{eq}} = \\frac{1}{R_1} + \\frac{1}{R_2}', level: 'explore' },
      { id: 'charge', title: 'Carga del condensador', tex: 'V_C(t) = V\\left(1 - e^{-t/RC}\\right)', level: 'explore', live: (p) => `\\tau = RC = ${f(p.R1, 0)}\\,\\Omega\\cdot ${f(p.C, 0)}\\,\\mu\\mathrm{F} = ${f(tau(p), 4)}\\,\\mathrm{s}` },
      { id: 'discharge', title: 'Descarga', tex: 'V_C(t) = V_0\\,e^{-t/RC}', level: 'learn' },
      { id: 'current', title: 'Corriente al cargar', tex: 'I(t) = \\frac{V}{R}\\,e^{-t/RC}', level: 'learn' },
      { id: 'energy', title: 'Energía del condensador', tex: 'U = \\tfrac12 C V_C^2', level: 'learn' },
    ],
    variables: [
      { symbol: 'V', meaning: 'Tensión de la pila', unit: 'V' },
      { symbol: 'I', meaning: 'Corriente', unit: 'A' },
      { symbol: 'R', meaning: 'Resistencia', unit: 'Ω' },
      { symbol: 'C', meaning: 'Capacidad del condensador', unit: 'F (µF = 10⁻⁶ F)' },
      { symbol: '\\tau', meaning: 'Constante de tiempo RC', unit: 's' },
    ],
    questions: [
      { id: 'q1', prompt: 'Dos resistencias de 100 Ω en paralelo equivalen a…', options: ['200 Ω', '100 Ω', '50 Ω'], correct: 2, feedback: '1/R = 1/100 + 1/100 ⇒ R = 50 Ω.' },
      { id: 'q2', prompt: 'Al conectar un condensador descargado a una pila, la corriente es máxima…', options: ['Al principio', 'Al final', 'Siempre igual'], correct: 0, feedback: 'Al principio el condensador no se opone (V_C = 0) y la corriente vale V/R; después decae exponencialmente.' },
      { id: 'q3', prompt: 'Si duplicas la capacidad, el tiempo de carga…', options: ['Se duplica', 'Se reduce a la mitad', 'No cambia'], correct: 0, feedback: 'τ = RC.' },
    ],
    assumptions: ['Pila ideal (sin resistencia interna) y cables sin resistencia.', 'Componentes ideales y lineales.', 'El interruptor cambia instantáneamente.'],
    limitations: ['Las pilas reales tienen resistencia interna y su tensión baja con la corriente.', 'Los condensadores reales tienen fugas y una tensión máxima.'],
    numerics: [{ title: 'Solución exacta', body: 'La ecuación del RC es lineal y se integra con su solución exponencial exacta, así que no hay error de paso. La animación de la corriente desplaza los puntos en proporción a la carga que ha circulado.' }],
  },
};
