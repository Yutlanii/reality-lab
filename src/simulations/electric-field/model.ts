import { RK4 } from '../core/numerics';
import type { Diagnostic, ExperimentContext, GuidedExperiment, Measurement, ParamSpec, ProfileChart, SimulationModel, ValidationIssue } from '../core/types';
import { validateScalars } from '../core/validation';
import { CORE_RADIUS, fieldAt, fieldInto, K_COULOMB, MICRO, type Charge } from './field';
import { CHARGE_UNITS, LENGTH_UNITS, coulombsPer, fieldScale, metresPer, physicalField, type ChargeUnit, type LengthUnit } from './units';

export interface Point {
  x: number;
  y: number;
}

export interface ElectricParams {
  /** Positions are in this unit (the scene spans ±20 of them). */
  lengthUnit: LengthUnit;
  /** Charges (sources and test charge) are in this unit. */
  chargeUnit: ChargeUnit;
  charges: Charge[];
  showVectors: boolean;
  showLines: boolean;
  showEquipotentials: boolean;
  showPotential: boolean;
  vectorDensity: number; // arrows across the view width
  lineDensity: number; // field lines per µC
  contourDensity: 'low' | 'normal' | 'high';
  testEnabled: boolean;
  testX: number; // m
  testY: number; // m
  testVx: number; // m/s
  testVy: number; // m/s
  testQ: number; // in chargeUnit
  testMass: number; // g
  probeA: Point | null;
  probeB: Point | null;
}

export const MAX_CHARGES = 12;
export const WORLD_LIMIT = 20; // |x|, |y| ≤ 20 scene units
export const COLLISION_RADIUS = 0.08; // scene units: test charge "hits" a source charge
/** Largest magnitude of a charge, in the chosen charge unit. */
export const MAX_Q = 1000;

const defaults: ElectricParams = {
  lengthUnit: 'm',
  chargeUnit: 'µC',
  charges: [
    { id: 'c1', x: -1, y: 0, q: 2 },
    { id: 'c2', x: 1, y: 0, q: -2 },
  ],
  showVectors: true,
  showLines: true,
  showEquipotentials: true,
  showPotential: true,
  vectorDensity: 22,
  lineDensity: 8,
  contourDensity: 'normal',
  testEnabled: false,
  testX: 0,
  testY: 1.2,
  testVx: 0,
  testVy: 0,
  testQ: 0.05,
  testMass: 1,
  probeA: null,
  probeB: null,
};

const params: ParamSpec[] = [
  {
    kind: 'select', key: 'lengthUnit', label: 'Unidad de longitud', group: 'units', level: 'explore',
    description: 'La escena mide ±20 unidades. Cambia la unidad para estudiar desde núcleos atómicos hasta tormentas.',
    options: (Object.keys(LENGTH_UNITS) as LengthUnit[]).map((u) => ({ value: u, label: LENGTH_UNITS[u].label })),
  },
  {
    kind: 'select', key: 'chargeUnit', label: 'Unidad de carga', group: 'units', level: 'explore',
    options: (Object.keys(CHARGE_UNITS) as ChargeUnit[]).map((u) => ({ value: u, label: CHARGE_UNITS[u].label })),
  },
  { kind: 'boolean', key: 'showLines', label: 'Líneas de campo', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showVectors', label: 'Vectores de campo', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showEquipotentials', label: 'Equipotenciales', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showPotential', label: 'Mapa de potencial', group: 'display', level: 'explore', resets: false },
  { kind: 'number', key: 'lineDensity', label: 'Líneas por unidad de carga', unit: '', min: 2, max: 16, step: 1, precision: 0, group: 'density', level: 'learn', resets: false },
  { kind: 'number', key: 'vectorDensity', label: 'Densidad de vectores', unit: 'flechas', min: 8, max: 40, step: 1, precision: 0, group: 'density', level: 'learn', resets: false },
  {
    kind: 'select', key: 'contourDensity', label: 'Equipotenciales por década', group: 'density', level: 'learn', resets: false,
    options: [
      { value: 'low', label: '1 (escasa)' },
      { value: 'normal', label: '3 (1–2–5)' },
      { value: 'high', label: '6 (densa)' },
    ],
  },
  { kind: 'boolean', key: 'testEnabled', label: 'Carga de prueba', group: 'test', level: 'explore', description: 'Una carga móvil que se mueve bajo la fuerza del campo (F = qE).' },
  { kind: 'number', key: 'testQ', label: 'Carga de prueba', symbol: 'q', unit: 'µC', unitFor: (p: ElectricParams) => p.chargeUnit, min: -2, max: 2, limits: [-MAX_Q, MAX_Q], step: 0.01, precision: 2, group: 'test', level: 'explore' },
  { kind: 'number', key: 'testMass', label: 'Masa de la carga de prueba', symbol: 'm', unit: 'g', min: 0.1, max: 100, limits: [1e-30, 1e9], step: 0.1, scale: 'log', precision: 1, group: 'test', description: 'Un electrón: 9.11e-28 g; un protón: 1.67e-24 g.', level: 'learn' },
  { kind: 'number', key: 'testX', label: 'Posición inicial x', symbol: 'x₀', unit: 'm', unitFor: (p: ElectricParams) => p.lengthUnit, min: -WORLD_LIMIT, max: WORLD_LIMIT, step: 0.01, precision: 2, group: 'test', level: 'advanced' },
  { kind: 'number', key: 'testY', label: 'Posición inicial y', symbol: 'y₀', unit: 'm', unitFor: (p: ElectricParams) => p.lengthUnit, min: -WORLD_LIMIT, max: WORLD_LIMIT, step: 0.01, precision: 2, group: 'test', level: 'advanced' },
  { kind: 'number', key: 'testVx', label: 'Velocidad inicial vₓ', symbol: 'vₓ₀', unit: 'm/s', min: -10, max: 10, limits: [-3e8, 3e8], step: 0.01, precision: 2, group: 'test', level: 'advanced' },
  { kind: 'number', key: 'testVy', label: 'Velocidad inicial v_y', symbol: 'v_y₀', unit: 'm/s', min: -10, max: 10, limits: [-3e8, 3e8], step: 0.01, precision: 2, group: 'test', level: 'advanced' },
];

/* ------------------------------------------------------------------ validation */

function isPoint(v: unknown): v is Point {
  return typeof v === 'object' && v !== null && Number.isFinite((v as Point).x) && Number.isFinite((v as Point).y);
}
const clampW = (v: number) => Math.max(-WORLD_LIMIT, Math.min(WORLD_LIMIT, v));

function validateCharges(raw: unknown, issues: ValidationIssue[]): Charge[] {
  if (!Array.isArray(raw)) {
    if (raw !== undefined) issues.push({ key: 'charges', message: 'La lista de cargas no es válida; se usa la configuración por defecto.', severity: 'rejected' });
    return defaults.charges.map((c) => ({ ...c }));
  }
  const out: Charge[] = [];
  const ids = new Set<string>();
  for (const item of raw) {
    if (out.length >= MAX_CHARGES) {
      issues.push({ key: 'charges', message: `Máximo ${MAX_CHARGES} cargas; se ignoran las demás.`, severity: 'rejected' });
      break;
    }
    const c = item as Partial<Charge>;
    if (typeof c !== 'object' || c === null || !Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.q)) {
      issues.push({ key: 'charges', message: 'Se ignoró una carga con datos no numéricos.', severity: 'rejected' });
      continue;
    }
    let id = typeof c.id === 'string' && c.id ? c.id : `c${out.length + 1}`;
    while (ids.has(id)) id = `${id}_`;
    ids.add(id);
    const q = Math.max(-MAX_Q, Math.min(MAX_Q, c.q!));
    if (q !== c.q) issues.push({ key: 'charges', message: `Carga ${id}: magnitud limitada a ±${MAX_Q} unidades (cambia la unidad de carga para valores mayores).`, severity: 'corrected' });
    out.push({ id, x: clampW(c.x!), y: clampW(c.y!), q });
  }
  return out;
}

/* ------------------------------------------------------------------ dynamics of the test charge */

export interface ElectricState {
  t: number;
  /** [x, y, vx, vy] of the test charge. */
  y: Float64Array;
  collided: string | null;
  escaped: boolean;
  E0: number; // initial total energy of the test charge (J)
}

/** Test charge in coulombs. */
export const testCharge = (p: ElectricParams): number => p.testQ * coulombsPer(p);

/** Potential energy (J) of the test charge at a point in scene units. */
export function testPotentialEnergy(p: ElectricParams, x: number, y: number): number {
  return testCharge(p) * physicalField(p, x, y, 0).V;
}

/** Speed of the test charge in m/s (the state stores scene units per second). */
export const testSpeed = (p: ElectricParams, s: Float64Array): number => Math.hypot(s[2]!, s[3]!) * metresPer(p);

export function testEnergy(p: ElectricParams, s: Float64Array): number {
  const m = p.testMass / 1000;
  const v = testSpeed(p, s);
  return 0.5 * m * v * v + testPotentialEnergy(p, s[0]!, s[1]!);
}

/**
 * Acceleration of the test charge in scene units/s² per unit of raw field (fieldAt with
 * metres and µC): a = (q/m)·E_phys / L.
 */
const accelScale = (p: ElectricParams): number => (testCharge(p) / (p.testMass / 1000)) * fieldScale(p) / metresPer(p);

/**
 * Time scale of the test charge's motion (s): the time to cross one scene unit, either
 * at its initial speed or pushed by the field of the strongest charge one unit away.
 * An electron near a nucleus moves in attoseconds, a charged ball in seconds.
 */
export function electricTimescale(p: ElectricParams): number {
  if (!p.testEnabled) return 1;
  const v = Math.hypot(p.testVx, p.testVy) / metresPer(p);
  const qmax = p.charges.reduce((m, c) => Math.max(m, Math.abs(c.q)), 0);
  const a = Math.abs(accelScale(p)) * K_COULOMB * MICRO * qmax;
  const tv = v > 0 ? 1 / v : Infinity;
  const ta = a > 0 ? 1 / Math.sqrt(a) : Infinity;
  const t = Math.min(tv, ta);
  return Number.isFinite(t) ? t : 1;
}

/** Real time for everyday charges; slow motion for fast ones, fast forward for slow ones. */
export function electricSpeed(p: ElectricParams): number {
  const t = electricTimescale(p);
  return t > 4 ? t / 4 : t < 0.25 ? t / 0.25 : 1;
}

export function createState(p: ElectricParams): ElectricState {
  const L = metresPer(p);
  const y = new Float64Array([p.testX, p.testY, p.testVx / L, p.testVy / L]);
  let collided: string | null = null;
  for (const c of p.charges) if (Math.hypot(p.testX - c.x, p.testY - c.y) < COLLISION_RADIUS) collided = c.id;
  return { t: 0, y, collided, escaped: false, E0: testEnergy(p, y) };
}

const rk = new RK4(4);
const fbuf = new Float64Array(3);
export const ELECTRIC_DT = 1 / 240;
/** Max displacement per sub-step (m): sub-stepping keeps close approaches accurate. */
const MAX_DISPLACEMENT = 0.004;

export function step(s: ElectricState, p: ElectricParams, dt: number): void {
  if (!p.testEnabled || s.collided || s.escaped) {
    s.t += dt;
    return;
  }
  const qm = accelScale(p); // scene units/s² per unit of raw field
  const f = (_t: number, y: Float64Array, out: Float64Array) => {
    fieldInto(p.charges, y[0]!, y[1]!, fbuf);
    out[0] = y[2]!;
    out[1] = y[3]!;
    out[2] = qm * fbuf[0]!;
    out[3] = qm * fbuf[1]!;
  };
  // Choose a sub-step count from the current speed and acceleration (deterministic given the state).
  const mag = fieldInto(p.charges, s.y[0]!, s.y[1]!, fbuf);
  const v = Math.hypot(s.y[2]!, s.y[3]!);
  const a = Math.abs(qm) * mag;
  const travel = v * dt + 0.5 * a * dt * dt;
  const n = Math.min(400, Math.max(1, Math.ceil(travel / MAX_DISPLACEMENT)));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    rk.step(f, s.t + i * h, s.y, h);
    for (const c of p.charges) {
      if (Math.hypot(s.y[0]! - c.x, s.y[1]! - c.y) < COLLISION_RADIUS) {
        s.collided = c.id;
        s.t += (i + 1) * h;
        return;
      }
    }
  }
  s.t += dt;
  if (Math.abs(s.y[0]!) > 3 * WORLD_LIMIT || Math.abs(s.y[1]!) > 3 * WORLD_LIMIT) s.escaped = true;
}

/* ------------------------------------------------------------------ experiments */

type Ctx = ExperimentContext<ElectricParams, ElectricState>;
const magAt = (p: ElectricParams, pt: Point) => {
  const f = fieldAt(p.charges, pt.x, pt.y);
  return Math.hypot(f.Ex, f.Ey);
};

const experiments: GuidedExperiment<ElectricParams, ElectricState>[] = [
  {
    id: 'sign',
    title: 'Carga positiva frente a negativa',
    objective: 'Compara el campo de una carga positiva con el de una negativa invirtiendo su signo.',
    setup: { lengthUnit: 'm', chargeUnit: 'µC', charges: [{ id: 'c1', x: 0, y: 0, q: 2 }], showLines: true, showVectors: true, probeA: null, probeB: null, testEnabled: false },
    instructions: ['Observa la dirección de las flechas y de las líneas de campo.', 'Selecciona la carga y pulsa “Invertir signo” (o pon q negativa).', 'Compara la nueva dirección del campo.'],
    hints: ['Las líneas de campo salen de las cargas positivas y entran en las negativas.'],
    explanation: 'El campo de una carga puntual es radial. Su sentido lo da el signo de q: hacia fuera si es positiva y hacia dentro si es negativa. La magnitud |E| = k|q|/r² es la misma en ambos casos, así que el dibujo es idéntico salvo por el sentido de las flechas.',
    check: (ctx: Ctx) => {
      const cs = ctx.params.charges;
      if (cs.length === 1 && cs[0]!.q < 0) return { done: true };
      return { done: false, progress: cs.length !== 1 ? 'Deja una sola carga en la escena.' : 'Invierte el signo de la carga.' };
    },
  },
  {
    id: 'dipole',
    title: 'Construye un dipolo',
    objective: 'Coloca una carga positiva y otra negativa de igual magnitud separadas entre 0.5 y 3 m.',
    setup: { lengthUnit: 'm', chargeUnit: 'µC', charges: [{ id: 'c1', x: -1, y: 0, q: 3 }], showLines: true, showEquipotentials: true, probeA: null, probeB: null, testEnabled: false },
    instructions: ['Añade una carga negativa con la herramienta “−”.', 'Iguala las magnitudes (por ejemplo, 3 µC y −3 µC).', 'Sepáralas entre 0.5 y 3 m.'],
    hints: ['Selecciona una carga para editar su magnitud en el panel.'],
    explanation: 'Un dipolo eléctrico son dos cargas opuestas e iguales. Todas las líneas que salen de la positiva terminan en la negativa, y el plano mediador es una equipotencial de V = 0. Lejos del dipolo, el campo decae como 1/r³, más rápido que el de una carga aislada.',
    check: (ctx: Ctx) => {
      const cs = ctx.params.charges;
      for (const a of cs) for (const b of cs) {
        if (a.q > 0 && b.q < 0 && Math.abs(a.q + b.q) <= 0.05 * a.q) {
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d >= 0.5 && d <= 3) return { done: true, score: d };
        }
      }
      return { done: false, progress: 'Necesitas un par +q, −q de igual magnitud (±5 %) separado entre 0.5 y 3 m.' };
    },
    scoreLabel: 'Separación',
    scoreUnit: 'm',
  },
  {
    id: 'null-point',
    title: 'El punto de campo nulo',
    objective: 'Con dos cargas positivas iguales, coloca la sonda A en el punto donde el campo se anula.',
    setup: { lengthUnit: 'm', chargeUnit: 'µC', charges: [{ id: 'c1', x: -1.2, y: 0, q: 2 }, { id: 'c2', x: 1.2, y: 0, q: 2 }], showLines: true, showVectors: true, probeA: null, probeB: null, testEnabled: false },
    instructions: ['Usa la herramienta “Sonda A” y haz clic en la escena.', 'Mueve la sonda (arrastrándola) observando |E|.', 'Consigue |E| menor que el 2 % del campo que crearía una sola carga a esa distancia.'],
    hints: ['Por simetría, el punto nulo está a medio camino entre las cargas.', 'Las líneas de campo se separan alrededor del punto nulo.'],
    explanation: 'En el punto medio, los campos de las dos cargas tienen igual magnitud y sentidos opuestos, así que su suma vectorial es cero (principio de superposición). El potencial, en cambio, no es cero allí: se suman dos valores positivos. Campo nulo no implica potencial nulo.',
    scoreLabel: '|E| conseguido',
    scoreUnit: 'N/C',
    scoreBetter: 'min',
    check: (ctx: Ctx) => {
      const a = ctx.params.probeA;
      const cs = ctx.params.charges;
      if (cs.length < 2) return { done: false, progress: 'Necesitas al menos dos cargas.' };
      if (!a) return { done: false, progress: 'Coloca la sonda A.' };
      const pos = cs.filter((c) => c.q > 0);
      if (pos.length < 2) return { done: false, progress: 'Usa dos cargas positivas.' };
      const d = Math.hypot(pos[0]!.x - pos[1]!.x, pos[0]!.y - pos[1]!.y) / 2;
      const ref = (K_COULOMB * pos[0]!.q * MICRO) / (d * d);
      const m = magAt(ctx.params, a);
      return m < 0.02 * ref ? { done: true, score: m } : { done: false, progress: `|E| en A = ${m.toExponential(2)} N/C (objetivo < ${(0.02 * ref).toExponential(2)}).` };
    },
  },
  {
    id: 'inverse-square',
    title: '¿Cómo disminuye el campo con la distancia?',
    objective: 'Con una sola carga, coloca la sonda B al doble de distancia que la sonda A y compara |E|.',
    setup: { lengthUnit: 'm', chargeUnit: 'µC', charges: [{ id: 'c1', x: 0, y: 0, q: 2 }], showLines: true, showVectors: false, showEquipotentials: true, probeA: { x: 1, y: 0 }, probeB: null, testEnabled: false },
    instructions: ['La sonda A está a 1 m de la carga.', 'Coloca la sonda B a 2 m de la carga (en cualquier dirección).', 'Compara |E| en ambos puntos en Mediciones, o mira el perfil A→B en Gráficas.'],
    hints: ['Si la distancia se duplica, ¿el campo se reduce a la mitad o a la cuarta parte?'],
    explanation: 'El campo de una carga puntual sigue la ley del inverso del cuadrado: |E| = k|q|/r². Al duplicar la distancia el campo se reduce a la cuarta parte, mientras que el potencial (∝ 1/r) se reduce a la mitad. La razón geométrica: el “flujo” se reparte sobre una superficie que crece como r².',
    scoreLabel: 'Cociente |E_A|/|E_B|',
    scoreBetter: 'max',
    check: (ctx: Ctx) => {
      const { probeA: a, probeB: b, charges } = ctx.params;
      if (charges.length !== 1) return { done: false, progress: 'Usa una sola carga.' };
      if (!a || !b) return { done: false, progress: 'Coloca las sondas A y B.' };
      const c = charges[0]!;
      const ra = Math.hypot(a.x - c.x, a.y - c.y);
      const rb = Math.hypot(b.x - c.x, b.y - c.y);
      const ratio = rb / ra;
      if (ratio > 1.9 && ratio < 2.1) return { done: true, score: magAt(ctx.params, a) / magAt(ctx.params, b) };
      return { done: false, progress: `r_B/r_A = ${ratio.toFixed(2)} (objetivo: 2).` };
    },
  },
  {
    id: 'equipotential',
    title: 'Líneas de campo y equipotenciales',
    objective: 'Coloca dos sondas separadas al menos 0.8 m sobre la misma equipotencial (|ΔV| < 2 % de V_A).',
    setup: { lengthUnit: 'm', chargeUnit: 'µC', charges: [{ id: 'c1', x: -1, y: 0, q: 2 }, { id: 'c2', x: 1, y: 0, q: -2 }], showLines: true, showEquipotentials: true, showPotential: true, showVectors: false, probeA: { x: -1, y: 0.8 }, probeB: null, testEnabled: false },
    instructions: ['Observa que las equipotenciales cortan las líneas de campo en ángulo recto.', 'Coloca la sonda B sobre la misma equipotencial que A, a 0.8 m o más.', 'Comprueba en Mediciones que ΔV ≈ 0.'],
    hints: ['Sigue la curva equipotencial que pasa por A.', 'Mover una carga a lo largo de una equipotencial no requiere trabajo.'],
    explanation: 'Las equipotenciales son perpendiculares al campo en cada punto, porque E = −∇V apunta en la dirección de máxima disminución del potencial. Desplazar una carga sobre una equipotencial no cuesta trabajo: W = −qΔV = 0.',
    scoreLabel: '|ΔV|/|V_A|',
    scoreUnit: '%',
    scoreBetter: 'min',
    check: (ctx: Ctx) => {
      const { probeA: a, probeB: b } = ctx.params;
      if (!a || !b) return { done: false, progress: 'Coloca las sondas A y B.' };
      const va = fieldAt(ctx.params.charges, a.x, a.y).V;
      const vb = fieldAt(ctx.params.charges, b.x, b.y).V;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const rel = Math.abs(vb - va) / Math.max(1e-9, Math.abs(va));
      if (d >= 0.8 && rel < 0.02 && Math.abs(va) > 1) return { done: true, score: rel * 100 };
      return { done: false, progress: `Separación ${d.toFixed(2)} m, |ΔV|/|V_A| = ${(rel * 100).toFixed(1)} %.` };
    },
  },
];

/* ------------------------------------------------------------------ model */

const eng = (v: number, unit: string) => {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a === 0) return `0\\,\\mathrm{${unit}}`;
  const e = Math.floor(Math.log10(a));
  if (e >= -2 && e < 4) return `${v.toFixed(Math.max(0, 2 - e))}\\,\\mathrm{${unit}}`;
  return `${(v / Math.pow(10, e)).toFixed(2)}\\times 10^{${e}}\\,\\mathrm{${unit}}`;
};

export const electricModel: SimulationModel<ElectricParams, ElectricState> = {
  id: 'electric-field',
  version: 1,
  meta: {
    title: 'Campo eléctrico',
    shortTitle: 'Campo eléctrico',
    area: 'Electromagnetismo',
    summary: 'Coloca y arrastra cargas, mira cómo se superponen sus campos y potenciales y suelta una carga de prueba para ver cómo se mueve.',
    difficulty: 'Intermedio',
    durationMin: 12,
    objectives: ['Visualizar campos y potenciales de cargas puntuales.', 'Aplicar el principio de superposición.', 'Relacionar líneas de campo y superficies equipotenciales.', 'Medir la fuerza sobre una carga de prueba y la diferencia de potencial.'],
    accent: '--lab-electric',
  },
  groups: [
    { id: 'units', label: 'Escala y unidades', collapsed: true },
    { id: 'display', label: 'Visualización' },
    { id: 'density', label: 'Densidad', collapsed: true },
    { id: 'test', label: 'Carga de prueba' },
  ],
  params,
  defaults,
  nonResettingKeys: ['probeA', 'probeB'],
  presets: [
    { id: 'single-pos', label: 'Una carga positiva', params: { charges: [{ id: 'c1', x: 0, y: 0, q: 2 }] } },
    { id: 'single-neg', label: 'Una carga negativa', params: { charges: [{ id: 'c1', x: 0, y: 0, q: -2 }] } },
    { id: 'dipole', label: 'Dipolo eléctrico', params: { charges: [{ id: 'c1', x: -1, y: 0, q: 2 }, { id: 'c2', x: 1, y: 0, q: -2 }] } },
    { id: 'two-pos', label: 'Dos cargas positivas', params: { charges: [{ id: 'c1', x: -1, y: 0, q: 2 }, { id: 'c2', x: 1, y: 0, q: 2 }] } },
    { id: 'two-neg', label: 'Dos cargas negativas', params: { charges: [{ id: 'c1', x: -1, y: 0, q: -2 }, { id: 'c2', x: 1, y: 0, q: -2 }] } },
    { id: 'quadrupole', label: 'Cuadrupolo', params: { charges: [{ id: 'c1', x: -0.9, y: 0.9, q: 2 }, { id: 'c2', x: 0.9, y: 0.9, q: -2 }, { id: 'c3', x: 0.9, y: -0.9, q: 2 }, { id: 'c4', x: -0.9, y: -0.9, q: -2 }] } },
    { id: 'capacitor', label: 'Placas paralelas (aprox.)', description: 'Dos filas de cargas opuestas: campo casi uniforme entre ellas.', params: { charges: [-1.5, -0.9, -0.3, 0.3, 0.9, 1.5].flatMap((x, i) => [{ id: `p${i}`, x, y: 0.8, q: 1 }, { id: `n${i}`, x, y: -0.8, q: -1 }]) } },
  ],
  validate(raw) {
    const r = validateScalars<ElectricParams>(raw, params, defaults);
    const src = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    r.params.charges = validateCharges(src.charges, r.issues);
    r.params.probeA = isPoint(src.probeA) ? { x: clampW(src.probeA.x), y: clampW(src.probeA.y) } : null;
    r.params.probeB = isPoint(src.probeB) ? { x: clampW(src.probeB.x), y: clampW(src.probeB.y) } : null;
    if (r.params.testEnabled && r.params.testQ === 0) r.issues.push({ key: 'testQ', message: 'La carga de prueba es 0: no sentirá ninguna fuerza.', severity: 'corrected' });
    return r;
  },
  createState,
  cloneState: (s) => ({ ...s, y: new Float64Array(s.y) }),
  step,
  dt: (p) => ELECTRIC_DT * electricSpeed(p),
  stepQuantum: (p) => 0.05 * electricSpeed(p),
  defaultSpeed: electricSpeed,
  time: (s) => s.t,
  status(s, p) {
    if (!p.testEnabled) return { finished: false };
    if (s.collided) return { finished: true, outcome: `La carga de prueba alcanzó la carga ${s.collided}` };
    if (s.escaped) return { finished: true, outcome: 'La carga de prueba salió de la región simulada' };
    return { finished: false };
  },
  measurements(s, p) {
    const out: Measurement[] = [];
    const net = p.charges.reduce((a, c) => a + c.q, 0);
    out.push({ id: 'n', label: 'Número de cargas', value: p.charges.length, precision: 0, level: 'explore', kind: 'predicted' });
    out.push({ id: 'net', label: 'Carga neta', symbol: 'Σq', value: net, unit: 'µC', precision: 2, level: 'learn', kind: 'predicted' });
    const probe = (pt: Point | null, name: 'A' | 'B') => {
      if (!pt) return;
      const f = physicalField(p, pt.x, pt.y);
      const note = f.masked ? 'Demasiado cerca de una carga: valor poco fiable' : undefined;
      out.push({ id: `E${name}`, label: `|E| en ${name}`, symbol: `|E_${name}|`, value: Math.hypot(f.Ex, f.Ey), unit: 'N/C', precision: 4, level: 'explore', kind: 'predicted', note });
      out.push({ id: `Ex${name}`, label: `Eₓ en ${name}`, symbol: 'Eₓ', value: f.Ex, unit: 'N/C', precision: 4, level: 'learn', kind: 'predicted' });
      out.push({ id: `Ey${name}`, label: `E_y en ${name}`, symbol: 'E_y', value: f.Ey, unit: 'N/C', precision: 4, level: 'learn', kind: 'predicted' });
      out.push({ id: `V${name}`, label: `Potencial en ${name}`, symbol: `V_${name}`, value: f.V, unit: 'V', precision: 4, level: 'explore', kind: 'predicted' });
      if (p.testEnabled) out.push({ id: `F${name}`, label: `Fuerza sobre q en ${name}`, symbol: '|F| = |q|·|E|', value: Math.abs(testCharge(p)) * Math.hypot(f.Ex, f.Ey), unit: 'N', precision: 4, level: 'learn', kind: 'predicted' });
    };
    probe(p.probeA, 'A');
    probe(p.probeB, 'B');
    if (p.probeA && p.probeB) {
      const va = physicalField(p, p.probeA.x, p.probeA.y).V;
      const vb = physicalField(p, p.probeB.x, p.probeB.y).V;
      out.push({ id: 'dV', label: 'Diferencia de potencial', symbol: 'ΔV = V_B − V_A', value: vb - va, unit: 'V', precision: 4, level: 'explore', kind: 'predicted' });
      out.push({ id: 'W', label: 'Trabajo del campo sobre q (A→B)', symbol: 'W = −qΔV', value: -testCharge(p) * (vb - va), unit: 'J', precision: 4, level: 'advanced', kind: 'predicted' });
    }
    if (p.testEnabled) {
      const f = physicalField(p, s.y[0]!, s.y[1]!);
      const m = p.testMass / 1000;
      const v = testSpeed(p, s.y);
      out.push(
        { id: 'tt', label: 'Tiempo', symbol: 't', value: s.t, unit: 's', precision: 2, level: 'explore', kind: 'live' },
        { id: 'tv', label: 'Rapidez de la carga de prueba', symbol: 'v', value: v, unit: 'm/s', precision: 3, level: 'explore', kind: 'live' },
        { id: 'tF', label: 'Fuerza sobre la carga de prueba', symbol: '|F|', value: Math.abs(testCharge(p)) * Math.hypot(f.Ex, f.Ey), unit: 'N', precision: 4, level: 'explore', kind: 'live' },
        { id: 'tK', label: 'Energía cinética', symbol: 'K', value: 0.5 * m * v * v, unit: 'J', precision: 4, level: 'learn', kind: 'live' },
        { id: 'tU', label: 'Energía potencial', symbol: 'U = qV', value: testCharge(p) * f.V, unit: 'J', precision: 4, level: 'learn', kind: 'live' },
        { id: 'tE', label: 'Energía total', symbol: 'K + U', value: testEnergy(p, s.y), unit: 'J', precision: 4, level: 'learn', kind: 'live' },
      );
    }
    return out;
  },
  series: [
    { id: 'speed', label: 'v', unit: 'm/s', color: '--sci-velocity', sample: (s, p) => (p.testEnabled ? testSpeed(p, s.y) : NaN) },
    { id: 'E', label: '|E|', unit: 'N/C', color: '--sci-field', sample: (s, p) => { if (!p.testEnabled) return NaN; const f = physicalField(p, s.y[0]!, s.y[1]!); return Math.hypot(f.Ex, f.Ey); } },
    { id: 'K', label: 'K', unit: 'J', color: '--sci-kinetic', sample: (s, p) => (p.testEnabled ? 0.5 * (p.testMass / 1000) * testSpeed(p, s.y) ** 2 : NaN) },
    { id: 'U', label: 'U', unit: 'J', color: '--sci-potential', sample: (s, p) => (p.testEnabled ? testPotentialEnergy(p, s.y[0]!, s.y[1]!) : NaN) },
    { id: 'Etot', label: 'K + U', unit: 'J', color: '--sci-energy', sample: (s, p) => (p.testEnabled ? testEnergy(p, s.y) : NaN) },
    { id: 'x', label: 'x', unit: 'm', color: '--sci-position-x', sample: (s, p) => s.y[0]! * metresPer(p) },
    { id: 'y', label: 'y', unit: 'm', color: '--sci-position', sample: (s, p) => s.y[1]! * metresPer(p) },
  ],
  charts: [
    { id: 'energy', title: 'Carga de prueba: energías', x: 't', y: ['K', 'U', 'Etot'], level: 'explore' },
    { id: 'speed', title: 'Carga de prueba: rapidez', x: 't', y: ['speed'], level: 'explore' },
    { id: 'field', title: 'Carga de prueba: |E| en su posición', x: 't', y: ['E'], level: 'learn' },
  ],
  defaultCharts: ['profE', 'energy'],
  profiles(p) {
    const a = p.probeA ?? { x: -3, y: 0 };
    const b = p.probeB ?? (p.probeA ? { x: p.probeA.x + 3, y: p.probeA.y } : { x: 3, y: 0 });
    const n = 240;
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const xs = new Float64Array(n), es = new Float64Array(n), vs = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const x = a.x + (b.x - a.x) * u, y = a.y + (b.y - a.y) * u;
      const f = physicalField(p, x, y);
      xs[i] = u * L;
      es[i] = f.masked ? NaN : Math.hypot(f.Ex, f.Ey);
      vs[i] = f.masked ? NaN : f.V;
    }
    const from = p.probeA && p.probeB ? 'A → B' : 'el eje y = 0 (coloca las sondas A y B para elegir otro tramo)';
    const charts: ProfileChart[] = [
      { id: 'profE', title: `|E| a lo largo de ${p.probeA && p.probeB ? 'A → B' : 'y = 0'}`, level: 'explore', xLabel: 'distancia', xUnit: p.lengthUnit, yUnit: 'N/C', logY: true, series: [{ id: 'E', label: '|E|', color: '--sci-field', x: xs, y: es }], note: `Perfil a lo largo de ${from}. Escala logarítmica.` },
      { id: 'profV', title: `Potencial a lo largo de ${p.probeA && p.probeB ? 'A → B' : 'y = 0'}`, level: 'learn', xLabel: 'distancia', xUnit: p.lengthUnit, yUnit: 'V', series: [{ id: 'V', label: 'V', color: '--sci-potential', x: xs, y: vs }] },
    ];
    return charts;
  },
  diagnostics(s, p) {
    const out: Diagnostic[] = [];
    out.push({ id: 'core', level: 'info', message: `Las evaluaciones a menos de ${CORE_RADIUS} ${p.lengthUnit} de una carga se enmascaran: allí el modelo de carga puntual diverge.` });
    if (p.testEnabled) {
      const E = testEnergy(p, s.y);
      const drift = Math.abs(E - s.E0) / Math.max(1e-30, Math.abs(s.E0) + Math.abs(testPotentialEnergy(p, p.testX, p.testY)));
      out.push({ id: 'drift', level: drift > 1e-3 ? 'warning' : 'info', message: `Conservación de la energía de la carga de prueba: |ΔE|/E ≈ ${drift.toExponential(2)} (RK4 con subpasos ≤ ${MAX_DISPLACEMENT} ${p.lengthUnit}).` });
      out.push({ id: 'static', level: 'info', message: 'Las cargas fuente se consideran fijas; la carga de prueba no modifica su campo. Se ignoran la gravedad y la radiación.' });
    }
    if (p.charges.length === 0) out.push({ id: 'empty', level: 'info', message: 'No hay cargas: el campo es nulo en todas partes.' });
    return out;
  },
  summarize(s, p) {
    return { charges: p.charges.length, collided: s.collided ? 1 : 0, escaped: s.escaped ? 1 : 0, energyDrift: Math.abs(testEnergy(p, s.y) - s.E0) };
  },
  summaryLabels: { charges: { label: 'Cargas' }, collided: { label: 'Choque (1 = sí)' }, energyDrift: { label: '|ΔE|', unit: 'J' } },
  experiments,
  learning: {
    intro: 'Una carga eléctrica modifica el espacio que la rodea: cualquier otra carga situada allí siente una fuerza. Ese efecto se describe con el campo eléctrico (un vector en cada punto) y el potencial (un número en cada punto).',
    concepts: [
      { title: 'Superposición', body: 'El campo de varias cargas es la suma vectorial de los campos de cada una; el potencial es la suma algebraica de sus potenciales.' },
      { title: 'Líneas de campo', body: 'Son curvas tangentes al campo en cada punto. Salen de las cargas positivas y entran en las negativas; su densidad indica la intensidad. Aquí se calculan integrando numéricamente la dirección del campo.' },
      { title: 'Equipotenciales', body: 'Curvas de potencial constante. Son perpendiculares a las líneas de campo; moverse por ellas no cuesta trabajo.' },
      { title: 'Cargas puntuales', body: 'Una carga puntual es una idealización: su campo diverge en r = 0. Por eso la simulación no evalúa el campo dentro de un pequeño radio alrededor de cada carga.' },
    ],
    equations: [
      { id: 'E', title: 'Campo de una carga puntual', tex: '\\vec E = k\\,\\frac{q\\,\\vec r}{|\\vec r|^3},\\qquad \\vec r = \\vec P - \\vec Q', level: 'explore', description: 'r⃗ apunta desde la carga (en Q) hasta el punto P donde se evalúa el campo.' },
      { id: 'V', title: 'Potencial', tex: 'V = k\\,\\frac{q}{|\\vec r|}', level: 'explore' },
      { id: 'sup', title: 'Superposición', tex: '\\vec E(\\vec P) = \\sum_i k\\,\\frac{q_i(\\vec P - \\vec Q_i)}{|\\vec P - \\vec Q_i|^3},\\qquad V(\\vec P) = \\sum_i \\frac{k\\,q_i}{|\\vec P - \\vec Q_i|}', level: 'learn',
        live: (p) => (p.probeA ? (() => { const f = physicalField(p, p.probeA!.x, p.probeA!.y); return `|\\vec E_A| = ${eng(Math.hypot(f.Ex, f.Ey), 'N/C')},\\quad V_A = ${eng(f.V, 'V')}`; })() : null) },
      { id: 'F', title: 'Fuerza sobre una carga de prueba', tex: '\\vec F = q\\,\\vec E,\\qquad \\vec a = \\frac{q}{m}\\vec E', level: 'learn' },
      { id: 'grad', title: 'Campo y potencial', tex: '\\vec E = -\\nabla V,\\qquad W_{A\\to B} = -q\\,(V_B - V_A)', level: 'learn',
        live: (p) => (p.probeA && p.probeB ? `\\Delta V = V_B - V_A = ${eng(physicalField(p, p.probeB.x, p.probeB.y).V - physicalField(p, p.probeA.x, p.probeA.y).V, 'V')}` : null) },
      { id: 'line', title: 'Trazado de líneas de campo', tex: '\\frac{d\\vec r}{ds} = \\frac{\\vec E(\\vec r)}{|\\vec E(\\vec r)|}', level: 'advanced', description: 'Integrado con RK4 en longitud de arco (paso 2 cm).' },
    ],
    variables: [
      { symbol: 'k', meaning: 'Constante de Coulomb, 8.988×10⁹', unit: 'N·m²/C²' },
      { symbol: 'q', meaning: 'Carga (la interfaz usa µC = 10⁻⁶ C)', unit: 'C' },
      { symbol: '\\vec r', meaning: 'Vector desde la carga hasta el punto', unit: 'm' },
      { symbol: '\\vec E', meaning: 'Campo eléctrico', unit: 'N/C = V/m' },
      { symbol: 'V', meaning: 'Potencial eléctrico (referencia V = 0 en el infinito)', unit: 'V' },
    ],
    questions: [
      { id: 'q1', prompt: 'Si duplicas la distancia a una carga puntual, el campo…', options: ['Se reduce a la mitad', 'Se reduce a la cuarta parte', 'No cambia', 'Se duplica'], correct: 1, feedback: '|E| ∝ 1/r²: (1/2)² = 1/4.' },
      { id: 'q2', prompt: 'En el punto medio entre dos cargas positivas iguales…', options: ['E = 0 y V = 0', 'E = 0 y V > 0', 'E > 0 y V = 0', 'E y V son máximos'], correct: 1, feedback: 'Los campos se cancelan (vectores opuestos) pero los potenciales positivos se suman.' },
      { id: 'q3', prompt: '¿Qué ángulo forman las líneas de campo con las equipotenciales?', options: ['0°', '45°', '90°', 'Depende de la carga'], correct: 2, feedback: 'E = −∇V es perpendicular a las curvas de V constante.' },
    ],
    assumptions: ['Cargas puntuales fijas en el vacío (permitividad ε₀).', 'Electrostática: sin campos magnéticos ni radiación.', 'Todo ocurre en un plano; los campos son los de cargas puntuales tridimensionales evaluados en ese plano (∝ 1/r²).'],
    limitations: ['El campo no se evalúa a menos de 3 cm de una carga (singularidad).', 'Las líneas de campo se dibujan con densidad proporcional a la carga; su número es una elección de visualización.', 'La carga de prueba no afecta al campo de las cargas fuente (aproximación de carga de prueba).'],
    numerics: [
      { title: 'Evaluación directa', body: 'El campo y el potencial se calculan sumando exactamente las contribuciones de cada carga (Coulomb). No hay malla ni aproximación en el cálculo puntual.' },
      { title: 'Líneas y equipotenciales', body: 'Las líneas de campo se integran con RK4 sobre la dirección del campo. Las equipotenciales se extraen con marching squares de una malla de potencial; los niveles siguen una escala 1–2–5 por década.' },
      { title: 'Carga de prueba', body: 'RK4 con paso de 1/240 s subdividido para que cada subpaso avance menos de 4 mm; se detiene si se acerca a menos de 8 cm de una carga fuente.' },
    ],
  },
};
