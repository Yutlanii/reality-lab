import { formatNumber, texNumber } from '../../utilities/format';
import { hermite, hermiteCrossing, RK4, solveQuadratic, toDeg, toRad } from '../core/numerics';
import type { ExperimentContext, GuidedExperiment, Measurement, ParamSpec, ProfileSeries, RunRecord, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

/* ------------------------------------------------------------------ params */

export type Planet = 'earth' | 'moon' | 'mars' | 'custom';

export interface ProjectileParams {
  v0: number; // m/s
  angle: number; // degrees above horizontal
  h0: number; // launch height, m
  hf: number; // landing level, m
  planet: Planet;
  g: number; // m/s²
  drag: boolean;
  mass: number; // kg
  diameter: number; // m (sphere → frontal area π d²/4)
  cd: number; // drag coefficient
  rho: number; // air density kg/m³ (at y = 0 with the exponential atmosphere)
  wind: number; // horizontal wind, m/s (+ = in the launch direction)
  thinning: boolean; // exponential atmosphere: ρ(y) = ρ₀ e^(−y/H)
  showVelocity: boolean;
  showAcceleration: boolean;
  showComponents: boolean;
  showPrediction: boolean;
}

export const PLANETS: Record<Exclude<Planet, 'custom'>, { label: string; g: number; rho: number }> = {
  earth: { label: 'Tierra', g: 9.80665, rho: 1.225 },
  moon: { label: 'Luna', g: 1.625, rho: 0 },
  mars: { label: 'Marte', g: 3.721, rho: 0.02 },
};

const defaults: ProjectileParams = {
  v0: 25,
  angle: 50,
  h0: 0,
  hf: 0,
  planet: 'earth',
  g: PLANETS.earth.g,
  drag: false,
  mass: 0.145,
  diameter: 0.074,
  cd: 0.47,
  rho: 1.225,
  wind: 0,
  thinning: false,
  showVelocity: true,
  showAcceleration: false,
  showComponents: false,
  showPrediction: true,
};

const params: ParamSpec[] = [
  { kind: 'number', key: 'v0', label: 'Velocidad inicial', symbol: 'v₀', unit: 'm/s', min: 0, max: 120, limits: [0, 1e5], step: 0.5, precision: 1, group: 'launch', level: 'explore' },
  { kind: 'number', key: 'angle', label: 'Ángulo de lanzamiento', symbol: 'θ', unit: '°', min: -90, max: 90, step: 0.5, precision: 1, group: 'launch', level: 'explore' },
  { kind: 'number', key: 'h0', label: 'Altura inicial', symbol: 'y₀', unit: 'm', min: 0, max: 200, limits: [0, 1e6], step: 0.5, precision: 1, group: 'launch', level: 'explore' },
  { kind: 'number', key: 'hf', label: 'Nivel de aterrizaje', symbol: 'y_f', unit: 'm', min: -100, max: 200, limits: [-1e6, 1e6], step: 0.5, precision: 1, group: 'launch', level: 'learn', description: 'Altura del terreno donde termina el vuelo (puede ser distinta de la altura de lanzamiento).' },
  {
    kind: 'select', key: 'planet', label: 'Entorno', group: 'environment', level: 'explore',
    options: [
      { value: 'earth', label: 'Tierra · 9.81 m/s²' },
      { value: 'moon', label: 'Luna · 1.62 m/s²' },
      { value: 'mars', label: 'Marte · 3.72 m/s²' },
      { value: 'custom', label: 'Personalizado' },
    ],
  },
  { kind: 'number', key: 'g', label: 'Gravedad', symbol: 'g', unit: 'm/s²', min: 0, max: 30, limits: [0, 1e4], step: 0.01, precision: 2, group: 'environment', level: 'explore' },
  { kind: 'boolean', key: 'drag', label: 'Resistencia del aire', group: 'environment', level: 'explore', description: 'Arrastre cuadrático F = ½ρC_dA|v|v, integrado con RK4.' },
  { kind: 'number', key: 'mass', label: 'Masa', symbol: 'm', unit: 'kg', min: 0.001, max: 100, limits: [1e-6, 1e6], step: 0.001, scale: 'log', precision: 3, group: 'drag', level: 'advanced' },
  { kind: 'number', key: 'diameter', label: 'Diámetro (esfera)', symbol: 'd', unit: 'm', min: 0.005, max: 2, limits: [1e-4, 100], step: 0.001, scale: 'log', precision: 3, group: 'drag', level: 'advanced' },
  { kind: 'number', key: 'cd', label: 'Coef. de arrastre', symbol: 'C_d', unit: '', min: 0.05, max: 2, limits: [0.01, 10], step: 0.01, precision: 2, group: 'drag', level: 'advanced' },
  { kind: 'number', key: 'rho', label: 'Densidad del aire', symbol: 'ρ', unit: 'kg/m³', min: 0, max: 5, limits: [0, 2000], step: 0.001, precision: 3, group: 'drag', level: 'advanced' },
  { kind: 'number', key: 'wind', label: 'Viento horizontal', symbol: 'w', unit: 'm/s', min: -30, max: 30, limits: [-1e4, 1e4], step: 0.5, precision: 1, group: 'environment', level: 'learn', description: 'Positivo: a favor del lanzamiento; negativo: en contra. El arrastre depende de la velocidad respecto al aire, v − w.' },
  { kind: 'boolean', key: 'thinning', label: 'El aire se enrarece con la altura', group: 'drag', level: 'advanced', description: 'Atmósfera exponencial: ρ(y) = ρ₀·e^(−y/H) con H = 8.5 km. Importa en vuelos de varios kilómetros.' },
  { kind: 'boolean', key: 'showVelocity', label: 'Vector velocidad', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showComponents', label: 'Componentes vₓ, v_y', group: 'display', level: 'learn', resets: false },
  { kind: 'boolean', key: 'showAcceleration', label: 'Vector aceleración', group: 'display', level: 'explore', resets: false },
  { kind: 'boolean', key: 'showPrediction', label: 'Trayectoria prevista', group: 'display', level: 'explore', resets: false },
];

/* ------------------------------------------------------------------ physics */

export interface ProjectileState {
  t: number;
  y: Float64Array; // [x, y, vx, vy]
  apex: { t: number; x: number; y: number } | null;
  impact: { t: number; x: number; y: number; vx: number; vy: number } | null;
  /** The projectile never reached the landing level from above (stopped at apex). */
  shortOfLevel: boolean;
  maxY: number;
}

export function dragFactor(p: ProjectileParams): number {
  if (!p.drag) return 0;
  const area = (Math.PI * p.diameter * p.diameter) / 4;
  return (0.5 * p.rho * p.cd * area) / p.mass; // 1/m
}

/** Scale height of the exponential atmosphere (m). */
export const SCALE_HEIGHT = 8500;

/** Air density relative to ρ₀ at height y (1 unless the atmosphere thins with height). */
export function densityRatio(p: ProjectileParams, y: number): number {
  return p.thinning ? Math.exp(-Math.max(y, -5 * SCALE_HEIGHT) / SCALE_HEIGHT) : 1;
}

/** Acceleration for velocity (vx, vy) at height y: gravity plus drag against the air (which moves at w). */
export function accelAt(p: ProjectileParams, y: number, vx: number, vy: number): [number, number] {
  const k = dragFactor(p);
  if (k === 0) return [0, -p.g];
  const kk = k * densityRatio(p, y);
  const rx = vx - p.wind, ry = vy;
  const sp = Math.hypot(rx, ry);
  return [-kk * sp * rx, -p.g - kk * sp * ry];
}

/** Derivative of [x, y, vx, vy]. */
export function makeDerivative(p: ProjectileParams) {
  return (_t: number, s: Float64Array, out: Float64Array): void => {
    const [ax, ay] = accelAt(p, s[1]!, s[2]!, s[3]!);
    out[0] = s[2]!;
    out[1] = s[3]!;
    out[2] = ax;
    out[3] = ay;
  };
}

function accel(p: ProjectileParams, vx: number, vy: number, y = 0): [number, number] {
  return accelAt(p, y, vx, vy);
}

export function createState(p: ProjectileParams): ProjectileState {
  const th = toRad(p.angle);
  const y = new Float64Array([0, p.h0, p.v0 * Math.cos(th), p.v0 * Math.sin(th)]);
  return { t: 0, y, apex: null, impact: null, shortOfLevel: false, maxY: p.h0 };
}

const rkCache = new WeakMap<object, RK4>();
const derivCache = new WeakMap<object, ReturnType<typeof makeDerivative>>();
function integratorFor(p: ProjectileParams) {
  let rk = rkCache.get(p);
  if (!rk) {
    rk = new RK4(4);
    rkCache.set(p, rk);
  }
  let f = derivCache.get(p);
  if (!f) {
    f = makeDerivative(p);
    derivCache.set(p, f);
  }
  return { rk, f };
}

const prevBuf = new Float64Array(4);

export function step(s: ProjectileState, p: ProjectileParams, dt: number): void {
  // Strong drag (fast or light projectiles) changes the velocity within a step: substep so
  // that each substep lasts at most 5 % of the drag time 1/(k|v|).
  const k = dragFactor(p);
  if (k === 0) return stepOnce(s, p, dt);
  let left = dt;
  for (let i = 0; i < 200_000 && left > 0 && !s.impact && !s.shortOfLevel; i++) {
    // Each substep lasts at most 5 % of the drag time 1/(k|v_rel|) and of the relaxation
    // time to the terminal speed, v_t/g = 1/√(kg) (which matters when starting from rest).
    const kk = k * densityRatio(p, s.y[1]!);
    const sp = Math.hypot(s.y[2]! - p.wind, s.y[3]!);
    const tRelax = p.g > 0 ? 1 / Math.sqrt(kk * p.g) : Infinity;
    const h = Math.min(left, sp > 0 ? 0.05 / (kk * sp) : left, 0.05 * tRelax);
    stepOnce(s, p, h < left * 1e-9 ? left : h);
    left -= h;
  }
}

function stepOnce(s: ProjectileState, p: ProjectileParams, dt: number): void {
  if (s.impact || s.shortOfLevel) return;
  const { rk, f } = integratorFor(p);
  prevBuf.set(s.y);
  const t0 = s.t;
  rk.step(f, t0, s.y, dt);
  s.t = t0 + dt;
  const [x0, y0, vx0, vy0] = prevBuf as unknown as [number, number, number, number];
  const x1 = s.y[0]!;
  const y1 = s.y[1]!;
  const vx1 = s.y[2]!;
  const vy1 = s.y[3]!;
  s.maxY = Math.max(s.maxY, y1);

  // Apex: vy changes sign from + to − (dense output with Hermite on vy using ay).
  if (!s.apex && vy0 > 0 && vy1 <= 0) {
    const ay0 = accel(p, vx0, vy0, y0)[1];
    const ay1 = accel(p, vx1, vy1, y1)[1];
    const sFrac = hermiteCrossing(vy0, ay0, vy1, ay1, dt, 0);
    const ax = hermite(x0, vx0, x1, vx1, dt, sFrac);
    const ay = hermite(y0, vy0, y1, vy1, dt, sFrac);
    s.apex = { t: t0 + sFrac * dt, x: ax, y: ay };
    s.maxY = Math.max(s.maxY, ay);
  }
  // A launch straight down or horizontal has its apex at the start.
  if (!s.apex && vy0 <= 0 && t0 === 0) s.apex = { t: 0, x: 0, y: y0 };

  // Impact with the landing level, only while descending through it from above.
  if ((y0 > p.hf || (t0 === 0 && y0 === p.hf)) && y1 <= p.hf && !(t0 === 0 && y0 === p.hf && y1 === p.hf)) {
    const sFrac = hermiteCrossing(y0, vy0, y1, vy1, dt, p.hf);
    const ix = hermite(x0, vx0, x1, vx1, dt, sFrac);
    // Velocity at impact from linear interpolation of the (smooth) velocity – error O(dt²) on a ~1 ms step.
    const ivx = vx0 + (vx1 - vx0) * sFrac;
    const ivy = vy0 + (vy1 - vy0) * sFrac;
    s.impact = { t: t0 + sFrac * dt, x: ix, y: p.hf, vx: ivx, vy: ivy };
    s.t = s.impact.t;
    s.y[0] = ix;
    s.y[1] = p.hf;
    s.y[2] = ivx;
    s.y[3] = ivy;
    return;
  }
  // Launched below the landing level and starting to fall before reaching it.
  if (y1 <= p.hf && vy1 <= 0 && s.y[1]! < p.hf && t0 > 0) {
    s.shortOfLevel = true;
    return;
  }
  // Safety: zero gravity with no drag would fly forever.
  if (s.t > maxFlightTime(p)) s.shortOfLevel = true;
}

/* ------------------------------------------------------------------ analytic (ideal) */

export interface IdealSolution {
  tApex: number;
  hMax: number;
  xApex: number;
  tFlight: number | null;
  range: number | null;
  impactSpeed: number | null;
  impactAngle: number | null; // degrees below horizontal (positive = descending)
}

/** Closed-form solution without drag, for arbitrary launch and landing heights. */
export function idealSolution(p: ProjectileParams): IdealSolution {
  const th = toRad(p.angle);
  const vx = p.v0 * Math.cos(th);
  const vy = p.v0 * Math.sin(th);
  const g = p.g;
  if (g <= 0) {
    return { tApex: vy > 0 ? Infinity : 0, hMax: vy > 0 ? Infinity : p.h0, xApex: 0, tFlight: null, range: null, impactSpeed: null, impactAngle: null };
  }
  const tApex = Math.max(0, vy / g);
  const hMax = p.h0 + (vy > 0 ? (vy * vy) / (2 * g) : 0);
  const xApex = vx * tApex;
  // y(t) = h0 + vy t − ½ g t² = hf  →  −½g t² + vy t + (h0 − hf) = 0
  const roots = solveQuadratic(-0.5 * g, vy, p.h0 - p.hf).filter((t) => t > 1e-12);
  // The physical landing is the last root, and only if the projectile reaches the level from above.
  const tFlight = roots.length > 0 && hMax >= p.hf ? roots[roots.length - 1]! : null;
  if (tFlight === null) return { tApex, hMax, xApex, tFlight: null, range: null, impactSpeed: null, impactAngle: null };
  const vyI = vy - g * tFlight;
  return {
    tApex,
    hMax,
    xApex,
    tFlight,
    range: vx * tFlight,
    impactSpeed: Math.hypot(vx, vyI),
    impactAngle: toDeg(Math.atan2(-vyI, Math.abs(vx))),
  };
}

/** Run a full trajectory instantly (used for the predicted path and for the drag case). */
export function predictTrajectory(p: ProjectileParams, maxPoints = 600): { points: [number, number][]; state: ProjectileState } {
  const s = createState(p);
  const dt = projectileDt(p);
  const pts: [number, number][] = [[s.y[0]!, s.y[1]!]];
  const maxSteps = 2_000_000;
  let n = 0;
  // Estimate stride from ideal flight time to keep ~maxPoints points.
  const ideal = idealSolution(p);
  const est = ideal.tFlight ?? 60;
  const stride = Math.max(1, Math.floor(est / dt / maxPoints));
  while (!s.impact && !s.shortOfLevel && n < maxSteps) {
    step(s, p, dt);
    n++;
    if (n % stride === 0) pts.push([s.y[0]!, s.y[1]!]);
  }
  pts.push([s.y[0]!, s.y[1]!]);
  return { points: pts, state: s };
}

/**
 * Expected duration of the flight (s), used to choose the step and the playback speed.
 * With drag, a long fall at terminal speed can last much longer than the ideal flight.
 */
export function flightEstimate(p: ProjectileParams): number {
  const ideal = idealSolution(p);
  let t = ideal.tFlight ?? (Number.isFinite(ideal.tApex) && ideal.tApex > 0 ? ideal.tApex : 20);
  const k = dragFactor(p);
  if (k > 0 && p.g > 0) {
    const vt = Math.sqrt(p.g / k);
    const drop = (Number.isFinite(ideal.hMax) ? ideal.hMax : p.h0) - p.hf;
    if (drop > 0) t = Math.max(t, drop / vt + vt / p.g);
  }
  return Math.max(t, 1e-6);
}

/** The run stops after this time if the projectile has not landed (g = 0, for example). */
export function maxFlightTime(p: ProjectileParams): number {
  return Math.max(3600, 20 * flightEstimate(p));
}

export function projectileDt(p: ProjectileParams): number {
  // ~0.5 ms for everyday throws; about 8000 steps per flight for long ones and
  // at least 400 for very short ones.
  const t = flightEstimate(p);
  return Math.max(Math.min(1 / 2000, t / 400), t / 8000);
}

/** Playback speed: real time for everyday throws, about 8 s for long flights. */
export function projectileSpeed(p: ProjectileParams): number {
  const t = flightEstimate(p);
  return t > 8 ? t / 8 : t < 0.05 ? Math.max(t / 2, 1e-6) : 1;
}

/* ------------------------------------------------------------------ experiments */

type Ctx = ExperimentContext<ProjectileParams, ProjectileState>;
const finishedRuns = (ctx: Ctx): RunRecord<ProjectileParams>[] => ctx.runs.filter((r) => r.finished && r.summary.landed === 1);

const experiments: GuidedExperiment<ProjectileParams, ProjectileState>[] = [
  {
    id: 'max-range',
    title: 'El ángulo de máximo alcance',
    objective: 'Encuentra el ángulo que da el mayor alcance cuando el lanzamiento y el aterrizaje están a la misma altura y no hay aire.',
    setup: { v0: 20, angle: 30, h0: 0, hf: 0, planet: 'earth', g: PLANETS.earth.g, drag: false },
    instructions: [
      'Lanza con varios ángulos distintos sin cambiar la velocidad.',
      'Observa el alcance de cada lanzamiento en la tabla de ejecuciones.',
      'Consigue un lanzamiento que alcance al menos el 99.9 % del alcance máximo teórico.',
    ],
    hints: ['Prueba ángulos simétricos, como 30° y 60°: ¿qué alcance tienen?', 'El alcance ideal es R = v₀² sin(2θ)/g. ¿Cuándo vale 1 el seno?'],
    explanation:
      'Con y₀ = y_f y sin resistencia, R = v₀²·sin(2θ)/g es máximo cuando sin(2θ) = 1, es decir θ = 45°. Este resultado solo es válido en esas condiciones ideales: si lanzas desde una altura mayor que la de aterrizaje el ángulo óptimo es menor que 45°, y con resistencia del aire también suele ser menor.',
    scoreLabel: 'Mejor fracción del alcance máximo',
    scoreUnit: '%',
    scoreBetter: 'max',
    check: (ctx) => {
      const runs = finishedRuns(ctx).filter((r) => !r.params.drag && Math.abs(r.params.h0 - r.params.hf) < 1e-9);
      if (runs.length === 0) return { done: false, progress: 'Lanza el proyectil (sin arrastre, y₀ = y_f).' };
      let best = 0;
      for (const r of runs) {
        const rmax = (r.params.v0 * r.params.v0) / r.params.g;
        if (rmax > 0) best = Math.max(best, r.summary.range! / rmax);
      }
      const angles = new Set(runs.map((r) => r.params.angle));
      const done = best >= 0.999 && angles.size >= 2;
      return {
        done,
        score: best * 100,
        progress: angles.size < 2 ? `Has probado ${angles.size} ángulo. Compara al menos dos.` : `Mejor: ${(best * 100).toFixed(2)} % del máximo teórico.`,
      };
    },
  },
  {
    id: 'hit-target',
    title: 'Desafío: alcanza el objetivo',
    objective: 'Haz que la trayectoria atraviese el objetivo situado a 60 m de distancia y 12 m de altura.',
    setup: { v0: 20, angle: 35, h0: 0, hf: 0, planet: 'earth', g: PLANETS.earth.g, drag: false },
    targets: [{ x: 60, y: 12, radius: 1.5, label: 'Objetivo' }],
    instructions: ['Ajusta la velocidad y el ángulo (puedes arrastrar el vector de lanzamiento en la escena).', 'Lanza y observa si la trayectoria entra en la zona marcada.'],
    hints: [
      'Para llegar más lejos necesitas más velocidad o un ángulo más cercano al óptimo.',
      'Hay infinitas combinaciones válidas: a cada velocidad suficiente le corresponden dos ángulos (uno tenso y otro elevado).',
    ],
    explanation:
      'Fijado el objetivo (x, y), la ecuación de la trayectoria y = x·tanθ − g·x²/(2v₀²cos²θ) da, para cada v₀ suficientemente grande, dos ángulos posibles. Por debajo de cierta velocidad mínima ningún ángulo alcanza el objetivo.',
    scoreLabel: 'Menor velocidad usada',
    scoreUnit: 'm/s',
    scoreBetter: 'min',
    check: (ctx) => {
      const tgt = { x: 60, y: 12, r: 1.5 };
      let bestV: number | undefined;
      for (const r of ctx.runs) {
        const xs = r.data.x;
        const ys = r.data.y;
        if (!xs || !ys) continue;
        for (let i = 1; i < xs.length; i++) {
          // Distance from target to segment i-1 → i.
          const ax = xs[i - 1]!, ay = ys[i - 1]!, bx = xs[i]!, by = ys[i]!;
          const dx = bx - ax, dy = by - ay;
          const len2 = dx * dx + dy * dy;
          const u = len2 > 0 ? Math.max(0, Math.min(1, ((tgt.x - ax) * dx + (tgt.y - ay) * dy) / len2)) : 0;
          const d = Math.hypot(ax + u * dx - tgt.x, ay + u * dy - tgt.y);
          if (d <= tgt.r) {
            bestV = bestV === undefined ? r.params.v0 : Math.min(bestV, r.params.v0);
            break;
          }
        }
      }
      return bestV !== undefined
        ? { done: true, score: bestV }
        : { done: false, progress: ctx.runs.length ? 'Aún no has atravesado el objetivo.' : 'Lanza para intentarlo.' };
    },
  },
  {
    id: 'earth-moon',
    title: 'La Tierra frente a la Luna',
    objective: 'Lanza con la misma velocidad y ángulo en la Tierra y en la Luna y compara los alcances.',
    setup: { v0: 15, angle: 45, h0: 0, hf: 0, planet: 'earth', g: PLANETS.earth.g, drag: false },
    instructions: ['Lanza en la Tierra.', 'Cambia el entorno a Luna sin modificar v₀ ni θ y vuelve a lanzar.', 'Compara las dos trayectorias superpuestas.'],
    hints: ['El alcance ideal es inversamente proporcional a g.'],
    explanation:
      'Sin aire, todas las longitudes de la trayectoria escalan como 1/g y los tiempos como 1/g. Como g_Tierra/g_Luna ≈ 6.03, en la Luna el alcance y la altura máxima son unas 6 veces mayores y el vuelo dura unas 6 veces más.',
    scoreLabel: 'Cociente de alcances Luna/Tierra',
    scoreBetter: 'max',
    check: (ctx) => {
      const runs = finishedRuns(ctx);
      for (const e of runs.filter((r) => r.params.planet === 'earth')) {
        const m = runs.find(
          (r) => r.params.planet === 'moon' && r.params.v0 === e.params.v0 && r.params.angle === e.params.angle && r.params.drag === e.params.drag,
        );
        if (m && e.summary.range! > 0) return { done: true, score: m.summary.range! / e.summary.range! };
      }
      const hasEarth = runs.some((r) => r.params.planet === 'earth');
      return { done: false, progress: hasEarth ? 'Ahora cambia a la Luna y lanza con los mismos v₀ y θ.' : 'Empieza lanzando en la Tierra.' };
    },
  },
  {
    id: 'drag-vs-ideal',
    title: 'Ideal frente a resistencia del aire',
    objective: 'Compara el mismo lanzamiento con y sin resistencia del aire.',
    setup: { v0: 40, angle: 45, h0: 0, hf: 0, planet: 'earth', g: PLANETS.earth.g, drag: false, mass: 0.145, diameter: 0.074, cd: 0.47, rho: 1.225 },
    instructions: ['Lanza sin resistencia del aire.', 'Activa la resistencia del aire y lanza con los mismos v₀ y θ.', 'Fíjate en la forma de la trayectoria: ¿sigue siendo simétrica?'],
    hints: ['Con arrastre la bajada es más empinada que la subida.', 'En el modo Advanced puedes cambiar la masa: una bola más pesada se ve menos afectada.'],
    explanation:
      'El arrastre cuadrático se opone a la velocidad y crece con v². Reduce el alcance y la altura y rompe la simetría de la parábola: el proyectil baja con más inclinación de la que subió. A diferencia del caso ideal, la masa y el tamaño sí importan, a través del cociente ρC_dA/(2m).',
    scoreLabel: 'Pérdida de alcance por arrastre',
    scoreUnit: '%',
    scoreBetter: 'max',
    check: (ctx) => {
      const runs = finishedRuns(ctx);
      for (const a of runs.filter((r) => !r.params.drag)) {
        const b = runs.find((r) => r.params.drag && r.params.rho > 0 && r.params.v0 === a.params.v0 && r.params.angle === a.params.angle && r.params.g === a.params.g);
        if (b && a.summary.range! > 0) return { done: true, score: (1 - b.summary.range! / a.summary.range!) * 100 };
      }
      return { done: false, progress: 'Necesitas un lanzamiento sin arrastre y otro con arrastre, con los mismos v₀ y θ.' };
    },
  },
];

/* ------------------------------------------------------------------ model */

const fmt = (v: number, d = 2) => texNumber(v, d);

export const projectileModel: SimulationModel<ProjectileParams, ProjectileState> = {
  id: 'projectile-motion',
  version: 1,
  meta: {
    title: 'Tiro parabólico',
    shortTitle: 'Proyectiles',
    area: 'Mecánica',
    summary: 'Lanza objetos con distintas velocidades, ángulos y alturas; compara el vuelo ideal con el vuelo con resistencia del aire.',
    difficulty: 'Inicial',
    durationMin: 10,
    objectives: [
      'Relacionar velocidad inicial y ángulo con alcance, altura y tiempo de vuelo.',
      'Distinguir el modelo ideal del modelo con arrastre cuadrático.',
      'Entender cuándo (y cuándo no) 45° maximiza el alcance.',
    ],
    accent: '--lab-projectile',
  },
  groups: [
    { id: 'launch', label: 'Lanzamiento' },
    { id: 'environment', label: 'Entorno' },
    { id: 'drag', label: 'Parámetros de arrastre', collapsed: true },
    { id: 'display', label: 'Visualización' },
  ],
  params,
  defaults,
  presets: [
    { id: 'classic', label: 'Lanzamiento clásico', description: '25 m/s a 50°, Tierra, sin aire.', params: { v0: 25, angle: 50, h0: 0, hf: 0, planet: 'earth', g: PLANETS.earth.g, drag: false, wind: 0, thinning: false } },
    { id: 'cliff', label: 'Desde un acantilado', description: 'Lanzamiento horizontal desde 40 m.', params: { v0: 15, angle: 0, h0: 40, hf: 0, planet: 'earth', g: PLANETS.earth.g, drag: false, wind: 0, thinning: false } },
    { id: 'baseball', label: 'Pelota de béisbol', description: '40 m/s, 35°, con arrastre.', params: { v0: 40, angle: 35, h0: 1, hf: 0, planet: 'earth', g: PLANETS.earth.g, drag: true, mass: 0.145, diameter: 0.074, cd: 0.35, rho: 1.225, wind: 0, thinning: false } },
    { id: 'headwind', label: 'Contra el viento', description: 'Balón de fútbol a 25 m/s con 10 m/s de viento en contra.', params: { v0: 25, angle: 40, h0: 0, hf: 0, planet: 'earth', g: PLANETS.earth.g, drag: true, mass: 0.43, diameter: 0.22, cd: 0.25, rho: 1.225, wind: -10, thinning: false } },
    { id: 'skydiver', label: 'Caída de un paracaidista', description: 'Cae desde 3000 m sin abrir el paracaídas: llega a su velocidad límite.', params: { v0: 0, angle: -90, h0: 3000, hf: 0, planet: 'earth', g: PLANETS.earth.g, drag: true, mass: 80, diameter: 0.6, cd: 1.0, rho: 1.225, wind: 0, thinning: true } },
    { id: 'moon-golf', label: 'Golf lunar', description: '30 m/s, 30°, en la Luna.', params: { v0: 30, angle: 30, h0: 0, hf: 0, planet: 'moon', g: PLANETS.moon.g, drag: false, wind: 0, thinning: false } },
    { id: 'uphill', label: 'Hacia una meseta', description: 'Aterriza 15 m por encima del lanzamiento.', params: { v0: 28, angle: 55, h0: 0, hf: 15, planet: 'earth', g: PLANETS.earth.g, drag: false, wind: 0, thinning: false } },
  ],
  validate(raw) {
    const r = validateScalars<ProjectileParams>(raw, params, defaults);
    const p = r.params;
    if (p.drag && p.rho === 0) {
      r.issues.push({ key: 'rho', message: 'La densidad del aire es 0: el arrastre no tiene efecto (como en la Luna).', severity: 'corrected' });
    }
    if (p.g === 0 && !p.drag) {
      r.issues.push({ key: 'g', message: 'Con g = 0 y sin arrastre el proyectil se mueve en línea recta y no aterriza; la simulación se detiene a los 3600 s.', severity: 'corrected' });
    }
    return r;
  },
  inactiveParams: (p) => (p.drag ? [] : ['wind', 'thinning', 'mass', 'diameter', 'cd', 'rho']),
  applyChange(p, key, value) {
    const next = { ...p, [key]: value } as ProjectileParams;
    if (key === 'planet' && value !== 'custom') {
      const pl = PLANETS[value as Exclude<Planet, 'custom'>];
      if (pl) {
        next.g = pl.g;
        next.rho = pl.rho;
      }
    }
    if (key === 'g') {
      const match = (Object.keys(PLANETS) as (keyof typeof PLANETS)[]).find((k) => Math.abs(PLANETS[k].g - Number(value)) < 1e-9);
      next.planet = match ?? 'custom';
    }
    return next;
  },
  createState,
  cloneState: (s) => ({ ...s, y: new Float64Array(s.y), apex: s.apex && { ...s.apex }, impact: s.impact && { ...s.impact } }),
  step,
  dt: projectileDt,
  stepQuantum: () => 0.05,
  defaultSpeed: projectileSpeed,
  time: (s) => s.t,
  status(s, p) {
    if (s.impact) return { finished: true, outcome: `Impacto a x = ${formatNumber(s.impact.x)} m tras ${formatNumber(s.impact.t)} s` };
    if (s.shortOfLevel) return { finished: true, outcome: s.t > maxFlightTime(p) ? `Vuelo detenido a los ${formatNumber(maxFlightTime(p))} s (sin aterrizaje).` : 'No alcanza el nivel de aterrizaje: el proyectil cae antes de llegar a él.' };
    return { finished: false };
  },
  measurements(s, p) {
    const [x, y, vx, vy] = s.y as unknown as [number, number, number, number];
    const ideal = idealSolution(p);
    const [ax, ay] = accel(p, vx, vy, y);
    const m: Measurement[] = [
      { id: 't', label: 'Tiempo', symbol: 't', value: s.t, unit: 's', precision: 2, level: 'explore', kind: 'live' },
      { id: 'x', label: 'Posición x', symbol: 'x', value: x, unit: 'm', precision: 2, level: 'explore', kind: 'live' },
      { id: 'y', label: 'Altura y', symbol: 'y', value: y, unit: 'm', precision: 2, level: 'explore', kind: 'live' },
      { id: 'speed', label: 'Rapidez', symbol: '|v|', value: Math.hypot(vx, vy), unit: 'm/s', precision: 2, level: 'explore', kind: 'live' },
      { id: 'vx', label: 'Velocidad horizontal', symbol: 'vₓ', value: vx, unit: 'm/s', precision: 2, level: 'learn', kind: 'live' },
      { id: 'vy', label: 'Velocidad vertical', symbol: 'v_y', value: vy, unit: 'm/s', precision: 2, level: 'learn', kind: 'live' },
      { id: 'a', label: 'Aceleración', symbol: '|a|', value: Math.hypot(ax, ay), unit: 'm/s²', precision: 2, level: 'advanced', kind: 'live' },
      { id: 'hmax', label: 'Altura máxima', symbol: 'y_max', value: s.apex ? s.apex.y : null, unit: 'm', precision: 2, level: 'explore', kind: 'result' },
      { id: 'range', label: 'Alcance', symbol: 'R', value: s.impact ? s.impact.x : null, unit: 'm', precision: 2, level: 'explore', kind: 'result' },
      { id: 'tflight', label: 'Tiempo de vuelo', symbol: 't_v', value: s.impact ? s.impact.t : null, unit: 's', precision: 3, level: 'learn', kind: 'result' },
      { id: 'vimpact', label: 'Velocidad de impacto', symbol: 'v_i', value: s.impact ? Math.hypot(s.impact.vx, s.impact.vy) : null, unit: 'm/s', precision: 2, level: 'learn', kind: 'result' },
      { id: 'aimpact', label: 'Ángulo de impacto', symbol: 'θ_i', value: s.impact ? toDeg(Math.atan2(-s.impact.vy, Math.abs(s.impact.vx))) : null, unit: '°', precision: 1, level: 'learn', kind: 'result', note: 'Bajo la horizontal' },
    ];
    if (!p.drag || dragFactor(p) === 0) {
      m.push(
        { id: 'p-tapex', label: 'Tiempo hasta la altura máx.', symbol: 't_max', value: ideal.tApex, unit: 's', precision: 3, level: 'learn', kind: 'predicted' },
        { id: 'p-hmax', label: 'Altura máxima', symbol: 'y_max', value: ideal.hMax, unit: 'm', precision: 2, level: 'explore', kind: 'predicted' },
        { id: 'p-range', label: 'Alcance', symbol: 'R', value: ideal.range, unit: 'm', precision: 2, level: 'explore', kind: 'predicted', note: ideal.range === null ? 'No alcanza el nivel de aterrizaje' : undefined },
        { id: 'p-tflight', label: 'Tiempo de vuelo', symbol: 't_v', value: ideal.tFlight, unit: 's', precision: 3, level: 'learn', kind: 'predicted' },
        { id: 'p-vimpact', label: 'Velocidad de impacto', symbol: 'v_i', value: ideal.impactSpeed, unit: 'm/s', precision: 2, level: 'learn', kind: 'predicted' },
        { id: 'p-aimpact', label: 'Ángulo de impacto', symbol: 'θ_i', value: ideal.impactAngle, unit: '°', precision: 1, level: 'learn', kind: 'predicted' },
      );
    } else {
      m.push(
        { id: 'k', label: 'Factor de arrastre', symbol: 'k = ρC_dA/2m', value: dragFactor(p), unit: '1/m', precision: 5, level: 'advanced', kind: 'predicted' },
        { id: 'vterm', label: 'Velocidad terminal', symbol: 'v_t = √(g/k)', value: Math.sqrt(p.g / dragFactor(p)), unit: 'm/s', precision: 2, level: 'learn', kind: 'predicted' },
        { id: 'p-range-ideal', label: 'Alcance si no hubiera aire', symbol: 'R_ideal', value: ideal.range, unit: 'm', precision: 2, level: 'learn', kind: 'predicted' },
      );
    }
    return m;
  },
  series: [
    { id: 'x', label: 'x', unit: 'm', color: '--sci-position-x', sample: (s) => s.y[0]! },
    { id: 'y', label: 'y', unit: 'm', color: '--sci-position', sample: (s) => s.y[1]! },
    { id: 'vx', label: 'vₓ', unit: 'm/s', color: '--sci-velocity-x', sample: (s) => s.y[2]! },
    { id: 'vy', label: 'v_y', unit: 'm/s', color: '--sci-velocity', sample: (s) => s.y[3]! },
    { id: 'speed', label: '|v|', unit: 'm/s', color: '--sci-speed', sample: (s) => Math.hypot(s.y[2]!, s.y[3]!) },
  ],
  charts: [
    { id: 'traj', title: 'Trayectoria y(x)', x: 'x', y: ['y'], level: 'explore' },
    { id: 'height', title: 'Altura y(t)', x: 't', y: ['y'], level: 'explore' },
    { id: 'xpos', title: 'Posición horizontal x(t)', x: 't', y: ['x'], level: 'learn' },
    { id: 'vel', title: 'Velocidades vₓ(t), v_y(t)', x: 't', y: ['vx', 'vy'], level: 'learn', symmetric: true },
    { id: 'speed', title: 'Rapidez |v|(t)', x: 't', y: ['speed'], level: 'explore' },
  ],
  defaultCharts: ['traj', 'speed'],
  profiles(p) {
    const n = 91;
    const ang = new Float64Array(n), ideal = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      ang[i] = i;
      ideal[i] = idealSolution({ ...p, angle: i }).range ?? NaN;
    }
    const series: ProfileSeries[] = [{ id: 'ideal', label: 'Sin aire (analítico)', color: '--sci-reference', x: ang, y: ideal, dashed: p.drag && dragFactor(p) > 0 }];
    if (p.drag && dragFactor(p) > 0) {
      const m = 46;
      const a2 = new Float64Array(m), r2 = new Float64Array(m);
      for (let i = 0; i < m; i++) {
        a2[i] = i * 2;
        const st = predictTrajectory({ ...p, angle: i * 2 }, 2).state;
        r2[i] = st.impact ? st.impact.x : NaN;
      }
      series.push({ id: 'drag', label: 'Con arrastre (RK4)', color: '--sci-position-x', x: a2, y: r2 });
    }
    return [{ id: 'range-angle', title: 'Alcance frente al ángulo', level: 'learn', xLabel: 'θ', xUnit: '°', yUnit: 'm', series, markerX: p.angle, note: 'Cada punto es un lanzamiento completo con los parámetros actuales salvo el ángulo.' }];
  },
  diagnostics(s, p) {
    const out: { id: string; level: 'info' | 'warning' | 'critical'; message: string }[] = [];
    if (!p.drag || dragFactor(p) === 0) {
      // Compare numerical with analytic solution at the current time.
      const th = toRad(p.angle);
      const xa = p.v0 * Math.cos(th) * s.t;
      const ya = p.h0 + p.v0 * Math.sin(th) * s.t - 0.5 * p.g * s.t * s.t;
      const err = Math.hypot(s.y[0]! - xa, s.y[1]! - ya);
      out.push({ id: 'err', level: err > 1e-6 ? 'warning' : 'info', message: `Desviación numérico–analítico: ${err.toExponential(2)} m (RK4 es exacto para aceleración constante salvo redondeo).` });
    } else {
      out.push({ id: 'drag', level: 'info', message: 'Con arrastre no hay solución cerrada general; la trayectoria se integra con RK4 y los eventos (cumbre, impacto) se localizan con interpolación de Hermite.' });
      const vt = Math.sqrt(p.g / dragFactor(p));
      if (p.v0 > 3 * vt) out.push({ id: 'fast', level: 'warning', message: `v₀ supera 3× la velocidad terminal (${formatNumber(vt)} m/s): a esa rapidez C_d puede variar con el número de Reynolds o de Mach, y el modelo de C_d constante pierde fiabilidad.` });
    }
    out.push({ id: 'dt', level: 'info', message: `Paso de integración Δt = ${formatNumber(projectileDt(p) * 1000)} ms.` });
    return out;
  },
  summarize(s) {
    return {
      range: s.impact ? s.impact.x : s.y[0]!,
      hMax: s.apex ? s.apex.y : s.maxY,
      tFlight: s.impact ? s.impact.t : s.t,
      landed: s.impact ? 1 : 0,
    };
  },
  summaryLabels: { range: { label: 'Alcance', unit: 'm' }, hMax: { label: 'Altura máx.', unit: 'm' }, tFlight: { label: 'Tiempo', unit: 's' } },
  experiments,
  learning: {
    intro:
      'Un proyectil es cualquier objeto que, una vez lanzado, solo está sometido a la gravedad (y, si lo activas, al aire). Su movimiento se descompone en dos movimientos independientes: uniforme en horizontal y uniformemente acelerado en vertical.',
    concepts: [
      { title: 'Independencia de los ejes', body: 'Sin aire, la gravedad solo actúa en vertical: vₓ permanece constante mientras v_y disminuye a ritmo g. Por eso la trayectoria es una parábola.' },
      { title: 'Alturas distintas', body: 'El tiempo de vuelo se obtiene resolviendo y(t) = y_f. Si aterrizas más abajo de donde lanzas, el vuelo dura más y el ángulo óptimo baja de 45°.' },
      { title: 'Resistencia del aire', body: 'El arrastre cuadrático depende de la rapidez al cuadrado y se opone a la velocidad. Acopla los ejes: la componente horizontal ya no es constante.' },
      { title: 'La masa', body: 'En el modelo ideal la masa no aparece: todos los cuerpos caen igual. Con aire, la aceleración de arrastre es F/m, así que los objetos ligeros y grandes se frenan más.' },
    ],
    equations: [
      { id: 'ax', title: 'Aceleración (ideal)', tex: 'a_x = 0,\\qquad a_y = -g', level: 'explore' },
      { id: 'v0', title: 'Componentes de la velocidad inicial', tex: 'v_{x0} = v_0\\cos\\theta,\\qquad v_{y0} = v_0\\sin\\theta', level: 'explore',
        live: (p) => `v_{x0} = ${fmt(p.v0, 1)}\\cos ${fmt(p.angle, 1)}^\\circ = ${fmt(p.v0 * Math.cos(toRad(p.angle)))}\\,\\mathrm{m/s},\\quad v_{y0} = ${fmt(p.v0 * Math.sin(toRad(p.angle)))}\\,\\mathrm{m/s}` },
      { id: 'pos', title: 'Posición', tex: 'x(t) = x_0 + v_{x0}t,\\qquad y(t) = y_0 + v_{y0}t - \\tfrac{1}{2}gt^2', level: 'explore' },
      { id: 'tmax', title: 'Altura máxima', tex: 't_{max} = \\frac{v_{y0}}{g},\\qquad y_{max} = y_0 + \\frac{v_{y0}^2}{2g}', level: 'learn',
        live: (p) => { const i = idealSolution(p); return `y_{max} = ${fmt(p.h0, 1)} + \\frac{${fmt(p.v0 * Math.sin(toRad(p.angle)))}^2}{2\\cdot ${fmt(p.g)}} = ${fmt(i.hMax)}\\,\\mathrm{m}`; } },
      { id: 'tf', title: 'Tiempo de vuelo (y₀ ≠ y_f)', tex: 't_v = \\frac{v_{y0} + \\sqrt{v_{y0}^2 + 2g\\,(y_0 - y_f)}}{g}', level: 'learn',
        live: (p) => { const i = idealSolution(p); return i.tFlight === null ? '\\text{No alcanza el nivel } y_f' : `t_v = ${fmt(i.tFlight, 3)}\\,\\mathrm{s},\\quad R = v_{x0}\\,t_v = ${fmt(i.range!)}\\,\\mathrm{m}`; } },
      { id: 'range', title: 'Alcance con y₀ = y_f', tex: 'R = \\frac{v_0^2\\sin 2\\theta}{g}', level: 'learn' },
      { id: 'drag', title: 'Arrastre cuadrático', tex: '\\vec F_d = -\\tfrac{1}{2}\\rho C_d A\\,|\\vec v|\\,\\vec v,\\qquad \\vec a = \\vec g + \\frac{\\vec F_d}{m}', level: 'learn',
        live: (p) => (p.drag ? `k = \\frac{\\rho C_d A}{2m} = ${dragFactor(p).toExponential(3)}\\,\\mathrm{m^{-1}}` : null) },
      { id: 'vt', title: 'Velocidad terminal', tex: 'v_t = \\sqrt{\\frac{2mg}{\\rho C_d A}} = \\sqrt{g/k}', level: 'advanced' },
      { id: 'rk4', title: 'Integración numérica (RK4)', tex: '\\mathbf{y}_{n+1} = \\mathbf{y}_n + \\tfrac{\\Delta t}{6}(\\mathbf{k}_1 + 2\\mathbf{k}_2 + 2\\mathbf{k}_3 + \\mathbf{k}_4)', level: 'advanced' },
    ],
    variables: [
      { symbol: 'v_0', meaning: 'Rapidez de lanzamiento', unit: 'm/s' },
      { symbol: '\\theta', meaning: 'Ángulo sobre la horizontal', unit: '°' },
      { symbol: 'y_0,\\ y_f', meaning: 'Altura de lanzamiento y nivel de aterrizaje', unit: 'm' },
      { symbol: 'g', meaning: 'Aceleración de la gravedad', unit: 'm/s²' },
      { symbol: '\\rho', meaning: 'Densidad del aire', unit: 'kg/m³' },
      { symbol: 'C_d', meaning: 'Coeficiente de arrastre (adimensional)', unit: '—' },
      { symbol: 'A', meaning: 'Área frontal = πd²/4', unit: 'm²' },
      { symbol: 'm', meaning: 'Masa del proyectil', unit: 'kg' },
    ],
    questions: [
      { id: 'q1', prompt: 'Sin aire, ¿qué le ocurre a la velocidad horizontal durante el vuelo?', options: ['Disminuye poco a poco', 'Permanece constante', 'Aumenta al bajar', 'Se anula en la cumbre'], correct: 1, feedback: 'No hay fuerza horizontal, así que vₓ es constante. Lo que se anula en la cumbre es v_y.' },
      { id: 'q2', prompt: 'Lanzando desde un acantilado alto (y₀ > y_f), sin aire, el ángulo de máximo alcance es…', options: ['Exactamente 45°', 'Mayor que 45°', 'Menor que 45°', '90°'], correct: 2, feedback: 'El tiempo extra de caída favorece lanzar más horizontal: el óptimo baja de 45°.' },
      { id: 'q3', prompt: '¿Qué ángulos dan el mismo alcance ideal que 30° (y₀ = y_f)?', options: ['45°', '60°', '15°', '75°'], correct: 1, feedback: 'sin(2·30°) = sin(2·60°): los ángulos complementarios dan el mismo alcance.' },
    ],
    assumptions: [
      'Tierra plana y gravedad uniforme (sin curvatura ni variación con la altura).',
      'El proyectil es una masa puntual; la forma solo entra a través de C_d y A.',
      'Sin viento, sin rotación (efecto Magnus) y C_d constante.',
      'Marco de referencia inercial (se ignora la rotación terrestre).',
    ],
    limitations: [
      'Para velocidades cercanas a la del sonido, C_d cambia mucho y el modelo deja de ser realista.',
      'A grandes alcances (cientos de km) la curvatura terrestre y la variación de g y ρ con la altura importan.',
      'El terreno es un nivel horizontal; no hay obstáculos ni rebotes.',
    ],
    numerics: [
      { title: 'Integrador', body: 'Runge–Kutta clásico de orden 4 con paso fijo (≈1–5 ms, ajustado al tiempo de vuelo). Sin arrastre la aceleración es constante y RK4 reproduce la solución exacta salvo redondeo; con arrastre el error local es O(Δt⁵).' },
      { title: 'Detección de eventos', body: 'La cumbre (v_y = 0) y el impacto (y = y_f) se localizan dentro del paso con interpolación cúbica de Hermite y bisección, de modo que el alcance no depende del paso de integración ni de los FPS.' },
      { title: 'Predicción', body: 'La trayectoria prevista (línea discontinua) se calcula integrando por adelantado el mismo modelo, no con una curva dibujada a mano.' },
    ],
  },
};
