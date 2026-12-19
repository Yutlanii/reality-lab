/**
 * Geometric optics by ray tracing.
 *
 *  - Refraction at a flat interface: exact vector form of Snell's law, Fresnel
 *    reflectance (unpolarised light) and total internal reflection.
 *  - Thin lens / spherical mirror in the paraxial (ideal) approximation: each
 *    ray leaving height h is deflected by −h/f. The image is NOT taken from the
 *    lens equation: it is located by intersecting the traced rays.
 *
 * Light travels along the rays at c/n, so the scene shows the light front
 * advancing; time is in seconds (nanoseconds on screen). Lengths in cm.
 */
import type { Diagnostic, ExperimentContext, GuidedExperiment, Measurement, ParamSpec, SimulationModel } from '../core/types';
import { validateScalars } from '../core/validation';

export const C_CM = 2.99792458e10; // speed of light (cm/s)
const DEG = Math.PI / 180;

export type OpticsSetup = 'snell' | 'lens' | 'mirror';
export type OpticsShape = 'converging' | 'diverging';

export interface OpticsParams {
  setup: OpticsSetup;
  n1: number;
  n2: number;
  theta1: number; // degrees
  shape: OpticsShape;
  focal: number; // |f| in cm
  dObj: number; // object distance (cm)
  hObj: number; // object height (cm)
  fan: number; // extra rays from the object tip
  showPrincipal: boolean;
}

const defaults: OpticsParams = { setup: 'lens', n1: 1, n2: 1.5, theta1: 40, shape: 'converging', focal: 10, dObj: 25, hObj: 3, fan: 5, showPrincipal: true };

const params: ParamSpec[] = [
  {
    kind: 'select', key: 'setup', label: 'Experimento', group: 'setup', level: 'explore',
    options: [
      { value: 'lens', label: 'Lente delgada' },
      { value: 'mirror', label: 'Espejo esférico' },
      { value: 'snell', label: 'Refracción entre dos medios' },
    ],
  },
  {
    kind: 'select', key: 'shape', label: 'Tipo', group: 'element', level: 'explore',
    options: [
      { value: 'converging', label: 'Convergente (lente convexa / espejo cóncavo)' },
      { value: 'diverging', label: 'Divergente (lente cóncava / espejo convexo)' },
    ],
  },
  { kind: 'number', key: 'focal', label: 'Distancia focal', symbol: '|f|', unit: 'cm', min: 2, max: 50, limits: [0.01, 1e5], step: 0.5, precision: 1, group: 'element', level: 'explore' },
  { kind: 'number', key: 'dObj', label: 'Distancia del objeto', symbol: 'd_o', unit: 'cm', min: 1, max: 100, limits: [1e-3, 1e7], step: 0.5, precision: 1, group: 'element', level: 'explore', description: 'También puedes arrastrar el objeto en la escena.' },
  { kind: 'number', key: 'hObj', label: 'Altura del objeto', symbol: 'h_o', unit: 'cm', min: 0.5, max: 10, limits: [1e-4, 1e6], step: 0.5, precision: 1, group: 'element', level: 'learn' },
  { kind: 'number', key: 'theta1', label: 'Ángulo de incidencia', symbol: 'θ₁', unit: '°', min: 0, max: 89, limits: [0, 89.99], step: 0.5, precision: 1, group: 'media', level: 'explore', description: 'Medido desde la normal. También puedes arrastrar la fuente.' },
  { kind: 'number', key: 'n1', label: 'Índice del medio 1 (arriba)', symbol: 'n₁', min: 1, max: 2.5, limits: [1, 10], step: 0.01, precision: 2, group: 'media', level: 'explore', description: 'Aire 1.00 · agua 1.33 · vidrio 1.50 · diamante 2.42' },
  { kind: 'number', key: 'n2', label: 'Índice del medio 2 (abajo)', symbol: 'n₂', min: 1, max: 2.5, limits: [1, 10], step: 0.01, precision: 2, group: 'media', level: 'explore' },
  { kind: 'number', key: 'fan', label: 'Rayos adicionales', unit: 'rayos', min: 0, max: 15, step: 1, precision: 0, group: 'display', level: 'learn' },
  { kind: 'boolean', key: 'showPrincipal', label: 'Rayos principales', group: 'display', level: 'explore' },
];

/* ------------------------------------------------------------------ physics */

export type RayKind = 'incident' | 'refracted' | 'reflected' | 'parallel' | 'central' | 'focal' | 'fan';

export interface Ray {
  kind: RayKind;
  /** Vertices x0, y0, x1, y1, … (cm). */
  pts: number[];
  /** Refractive index of each segment. */
  n: number[];
  /** Arrival time of the light at each vertex (s). */
  times: number[];
  /** Relative intensity (Fresnel), 0–1. */
  weight: number;
  /** Backward extension of the outgoing ray towards a virtual image (x0, y0, x1, y1). */
  virtual?: [number, number, number, number];
}

export interface Image { x: number; y: number }

export interface OpticsState {
  t: number;
  rays: Ray[];
  /** Image of the object tip found by intersecting traced rays (null: at infinity / not applicable). */
  image: Image | null;
  /** Total time the light needs to cover every ray. */
  tEnd: number;
  done: boolean;
}

/** Signed focal length: + converging, − diverging. */
export const focalLength = (p: OpticsParams): number => (p.shape === 'converging' ? p.focal : -p.focal);

/** Lens/mirror equation (prediction): 1/f = 1/d_o + 1/d_i (d_i > 0: real image). */
export function predictedImage(p: OpticsParams): { di: number; m: number } | null {
  const f = focalLength(p);
  const inv = 1 / f - 1 / p.dObj;
  if (Math.abs(inv) < 1e-12) return null;
  const di = 1 / inv;
  return { di, m: -di / p.dObj };
}

/** Snell: refraction angle (degrees), or null for total internal reflection. */
export function refractionAngle(n1: number, n2: number, theta1Deg: number): number | null {
  const s = (n1 / n2) * Math.sin(theta1Deg * DEG);
  return Math.abs(s) > 1 ? null : Math.asin(s) / DEG;
}
export const criticalAngle = (n1: number, n2: number): number | null => (n1 > n2 ? Math.asin(n2 / n1) / DEG : null);

/** Fresnel reflectance for unpolarised light. */
export function reflectance(n1: number, n2: number, theta1Deg: number): number {
  const ci = Math.cos(theta1Deg * DEG);
  const st = (n1 / n2) * Math.sin(theta1Deg * DEG);
  if (st >= 1) return 1;
  const ct = Math.sqrt(1 - st * st);
  const rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct);
  const rp = (n2 * ci - n1 * ct) / (n2 * ci + n1 * ct);
  return 0.5 * (rs * rs + rp * rp);
}

/** Half-size of the snell scene (cm). */
export const SNELL_R = 10;

function finishRay(r: Omit<Ray, 'times'>): Ray {
  const times = [0];
  for (let i = 0; i + 3 < r.pts.length; i += 2) {
    const len = Math.hypot(r.pts[i + 2]! - r.pts[i]!, r.pts[i + 3]! - r.pts[i + 1]!);
    times.push(times[times.length - 1]! + (len * r.n[i / 2]!) / C_CM);
  }
  return { ...r, times };
}

function traceSnell(p: OpticsParams): Ray[] {
  const R = SNELL_R;
  const th = p.theta1 * DEG;
  // Incident ray from the upper-left, hitting the interface (y = 0) at the origin.
  const start = [-R * Math.sin(th), R * Math.cos(th)];
  const d = [Math.sin(th), -Math.cos(th)];
  const rays: Ray[] = [finishRay({ kind: 'incident', pts: [start[0]!, start[1]!, 0, 0], n: [p.n1], weight: 1 })];
  const tIn = (R * p.n1) / C_CM;
  // Vector Snell's law with normal N = (0, 1): t = η d + (η cos i − cos t) N
  const eta = p.n1 / p.n2;
  const cosi = -d[1]!; // = cos θ1
  const k = 1 - eta * eta * (1 - cosi * cosi);
  const Rf = reflectance(p.n1, p.n2, p.theta1);
  const reflected = finishRay({ kind: 'reflected', pts: [0, 0, R * d[0]!, R * -d[1]!], n: [p.n1], weight: Rf });
  reflected.times = reflected.times.map((x) => x + tIn);
  if (k >= 0) {
    const cost = Math.sqrt(k);
    const tx = eta * d[0]!, ty = eta * d[1]! + (eta * cosi - cost);
    const refr = finishRay({ kind: 'refracted', pts: [0, 0, R * tx, R * ty], n: [p.n2], weight: 1 - Rf });
    refr.times = refr.times.map((x) => x + tIn);
    rays.push(refr);
  }
  rays.push(reflected);
  return rays;
}

/** Scene extent along the axis for lens/mirror setups (cm). */
export function axisExtent(p: OpticsParams): { xmin: number; xmax: number } {
  const pred = predictedImage(p);
  const di = pred ? pred.di : Infinity;
  const far = Math.max(p.dObj * 1.15 + 3, p.focal * 1.3 + 3);
  const imgReach = Number.isFinite(di) ? Math.min(Math.abs(di), 3 * p.dObj + 10) * 1.12 + 3 : 0;
  if (p.setup === 'lens') {
    const right = Math.max(p.focal * 1.5 + 3, di > 0 ? imgReach : 0, p.dObj * 0.6);
    const left = Math.max(far, di < 0 ? imgReach : 0);
    return { xmin: -left, xmax: right };
  }
  // Mirror at x = 0, reflecting side x < 0; virtual images behind (x > 0).
  const left = Math.max(far, di > 0 ? imgReach : 0);
  const right = di < 0 ? Math.max(imgReach, 0.2 * left) : 0.2 * left;
  return { xmin: -left, xmax: right };
}

/** Half-aperture of the lens/mirror (cm). */
export const aperture = (p: OpticsParams): number => Math.max(2 * p.hObj, 0.5 * p.focal, 4);

function traceElement(p: OpticsParams): { rays: Ray[]; image: Image | null } {
  const f = focalLength(p);
  const x0 = -p.dObj, y0 = p.hObj;
  const { xmin, xmax } = axisExtent(p);
  const mirror = p.setup === 'mirror';
  const ap = aperture(p);
  // Each ray is defined by the height h at which it meets the element.
  const heights: { h: number; kind: RayKind }[] = [];
  if (p.showPrincipal) {
    heights.push({ h: y0, kind: 'parallel' }, { h: 0, kind: 'central' });
    // Ray through (or towards) the front focal point leaves parallel to the axis.
    if (Math.abs(p.dObj - f) > 1e-9) {
      const h = (y0 * f) / (f - p.dObj);
      if (Math.abs(h) <= 3 * ap) heights.push({ h, kind: 'focal' });
    }
  }
  for (let k = 0; k < p.fan; k++) heights.push({ h: -ap + ((k + 0.5) * 2 * ap) / p.fan, kind: 'fan' });

  const rays: Ray[] = [];
  const lines: { h: number; s: number }[] = []; // outgoing (unfolded) lines y = h + s·u, u ≥ 0
  for (const { h, kind } of heights) {
    const sIn = (h - y0) / -x0; // slope of the incoming ray
    const sOut = sIn - h / f; // thin-element deflection
    lines.push({ h, s: sOut });
    const uEnd = mirror ? -xmin : xmax;
    const pts = [x0, y0, 0, h, mirror ? -uEnd : uEnd, h + sOut * uEnd];
    const ray: Omit<Ray, 'times'> = { kind, pts, n: [1, 1], weight: 1 };
    rays.push(finishRay(ray));
  }
  // Image of the tip: intersection of the outgoing lines (ideal element → all meet at one point).
  let image: Image | null = null;
  let best: [number, number] | null = null;
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const ds = Math.abs(lines[i]!.s - lines[j]!.s);
    if (!best || ds > Math.abs(lines[best[0]]!.s - lines[best[1]]!.s)) best = [i, j];
  }
  if (!best) {
    // No principal rays and fewer than two fan rays: trace two auxiliary rays.
    const a = { h: 0, s: y0 / x0 }, b = { h: y0, s: -y0 / f };
    lines.push(a, b);
    best = [lines.length - 2, lines.length - 1];
  }
  const A = lines[best[0]]!, B = lines[best[1]]!;
  if (Math.abs(A.s - B.s) > 1e-12) {
    const u = (B.h - A.h) / (A.s - B.s);
    if (Math.abs(u) < 1e6) image = { x: mirror ? -u : u, y: A.h + A.s * u };
  }
  // Virtual image: extend the outgoing rays backwards to it.
  if (image && (mirror ? image.x > 0 : image.x < 0)) {
    for (const r of rays) {
      const ex = r.pts[4]!, ey = r.pts[5]!, hx = r.pts[2]!, hy = r.pts[3]!;
      // The backward extension starts at the element and reaches the image x.
      const u = mirror ? image.x : -image.x;
      const slope = (ey - hy) / Math.abs(ex - hx);
      r.virtual = [hx, hy, image.x, hy - slope * u];
    }
  }
  return { rays, image };
}

export function createState(p: OpticsParams): OpticsState {
  const { rays, image } = p.setup === 'snell' ? { rays: traceSnell(p), image: null } : traceElement(p);
  let tEnd = 0;
  for (const r of rays) tEnd = Math.max(tEnd, r.times[r.times.length - 1]!);
  return { t: 0, rays, image, tEnd, done: false };
}

const travelCache = new WeakMap<OpticsParams, number>();
/** Time the light needs to cover every ray (cached per parameter object). */
export function travelTime(p: OpticsParams): number {
  let t = travelCache.get(p);
  if (t === undefined) { t = createState(p).tEnd || 1e-9; travelCache.set(p, t); }
  return t;
}

export function step(s: OpticsState, _p: OpticsParams, dt: number): void {
  if (s.done) return;
  s.t += dt;
  if (s.t >= s.tEnd * (1 - 1e-12)) { s.t = s.tEnd; s.done = true; }
}

/** Measured refraction angle from the traced refracted ray (degrees), null if TIR. */
export function measuredRefraction(s: OpticsState): number | null {
  const r = s.rays.find((x) => x.kind === 'refracted');
  if (!r) return null;
  return Math.atan2(r.pts[2]!, -r.pts[3]!) / DEG;
}
/** Measured image distance (cm, + real) and magnification from the traced rays. */
export function measuredImage(s: OpticsState, p: OpticsParams): { di: number; m: number; hi: number } | null {
  if (!s.image || p.setup === 'snell') return null;
  const di = p.setup === 'mirror' ? -s.image.x : s.image.x;
  return { di, m: s.image.y / p.hObj, hi: s.image.y };
}
/** Has the light reached the image point? */
export function imageFormed(s: OpticsState): boolean {
  return s.done;
}

/* ------------------------------------------------------------------ experiments */

type Ctx = ExperimentContext<OpticsParams, OpticsState>;

const experiments: GuidedExperiment<OpticsParams, OpticsState>[] = [
  {
    id: 'snell-angle',
    title: 'Refracción a 30°',
    objective: 'La luz pasa del aire al vidrio (n = 1.5). Busca el ángulo de incidencia con el que el rayo refractado forma 30° con la normal (±0.3°).',
    setup: { setup: 'snell', n1: 1, n2: 1.5, theta1: 20 },
    instructions: ['Cambia el ángulo de incidencia (o arrastra la fuente de luz).', 'Mira el ángulo refractado en Datos.'],
    hints: ['n₁ sen θ₁ = n₂ sen θ₂.', 'sen θ₁ = 1.5 · sen 30° = 0.75.'],
    explanation: 'Al entrar en un medio más denso ópticamente la luz se frena y se acerca a la normal. Con la ley de Snell: sen θ₁ = 1.5 · 0.5 = 0.75, θ₁ = 48.6°.',
    scoreLabel: 'θ₁',
    scoreUnit: '°',
    check: (ctx: Ctx) => {
      const p = ctx.params;
      if (p.setup !== 'snell' || p.n1 !== 1 || Math.abs(p.n2 - 1.5) > 1e-9) return { done: false, progress: 'Usa aire (1.00) arriba y vidrio (1.50) abajo.' };
      const t2 = measuredRefraction(ctx.state);
      if (t2 !== null && Math.abs(t2 - 30) <= 0.3) return { done: true, score: p.theta1 };
      return { done: false, progress: t2 === null ? '' : `Ahora θ₂ = ${t2.toFixed(1)}°.` };
    },
  },
  {
    id: 'critical',
    title: 'Reflexión total',
    objective: 'La luz sale del vidrio al aire. Encuentra el ángulo a partir del cual ya no sale nada (como mucho 1° por encima del ángulo límite).',
    setup: { setup: 'snell', n1: 1.5, n2: 1, theta1: 20 },
    instructions: ['Sube poco a poco el ángulo de incidencia.', 'Observa cómo el rayo refractado se acerca a la superficie y desaparece.'],
    hints: ['sen θc = n₂/n₁.'],
    explanation: 'Al pasar a un medio menos denso la luz se aleja de la normal. Cuando el ángulo refractado llega a 90° (θc = arcsen(1/1.5) = 41.8°), toda la luz se refleja. Es el principio de la fibra óptica y del brillo de los diamantes.',
    scoreLabel: 'θ₁',
    scoreUnit: '°',
    check: (ctx: Ctx) => {
      const p = ctx.params;
      if (p.setup !== 'snell' || p.n1 <= p.n2) return { done: false, progress: 'La luz debe ir de un medio más denso a uno menos denso (n₁ > n₂).' };
      const c = criticalAngle(p.n1, p.n2)!;
      if (measuredRefraction(ctx.state) === null && p.theta1 - c <= 1) return { done: true, score: p.theta1 };
      return { done: false, progress: measuredRefraction(ctx.state) === null ? 'Hay reflexión total, pero estás lejos del límite: baja el ángulo.' : 'Todavía sale luz al aire.' };
    },
  },
  {
    id: 'same-size',
    title: 'Imagen del mismo tamaño',
    objective: 'Con una lente convergente, coloca el objeto para que su imagen sea real, invertida y del mismo tamaño (aumento −1 ± 3 %).',
    setup: { setup: 'lens', shape: 'converging', focal: 10, dObj: 30, hObj: 3 },
    instructions: ['Mueve el objeto (arrastrándolo o con el control).', 'Ejecuta para que la luz forme la imagen.'],
    hints: ['Prueba con el doble de la distancia focal.'],
    explanation: 'Con d_o = 2f, la ecuación de las lentes da d_i = 2f y el aumento m = −d_i/d_o = −1. Más lejos que 2f la imagen es más pequeña (cámaras, ojo); entre f y 2f, más grande (proyectores).',
    scoreLabel: 'Aumento',
    check: (ctx: Ctx) => {
      const p = ctx.params;
      if (p.setup !== 'lens' || p.shape !== 'converging') return { done: false, progress: 'Usa la lente convergente.' };
      const im = measuredImage(ctx.state, p);
      if (!ctx.state.done) return { done: false, progress: 'Ejecuta para formar la imagen.' };
      if (im && Math.abs(im.m + 1) <= 0.03) return { done: true, score: im.m };
      return { done: false, progress: im ? `Aumento ${im.m.toFixed(2)}.` : 'La imagen está en el infinito.' };
    },
  },
  {
    id: 'magnifier',
    title: 'Lupa',
    objective: 'Usa la lente convergente como lupa: consigue una imagen derecha y al menos 3 veces mayor.',
    setup: { setup: 'lens', shape: 'converging', focal: 10, dObj: 25, hObj: 2 },
    instructions: ['Acerca el objeto a la lente.', 'Ejecuta y observa dónde se cruzan las prolongaciones de los rayos.'],
    hints: ['El objeto debe estar más cerca que el foco.', 'Con d_o = 2/3·f el aumento es 3.'],
    explanation: 'Si el objeto está entre el foco y la lente, los rayos salen divergiendo y parecen venir de un punto detrás del objeto: una imagen virtual, derecha y mayor. Es lo que ves a través de una lupa.',
    scoreLabel: 'Aumento',
    scoreBetter: 'max',
    check: (ctx: Ctx) => {
      const p = ctx.params;
      if (p.setup !== 'lens' || p.shape !== 'converging') return { done: false, progress: 'Usa la lente convergente.' };
      const im = measuredImage(ctx.state, p);
      if (!ctx.state.done) return { done: false, progress: 'Ejecuta para formar la imagen.' };
      if (im && im.di < 0 && im.m >= 3) return { done: true, score: im.m };
      return { done: false, progress: im ? (im.di > 0 ? 'La imagen es real (invertida): acerca más el objeto.' : `Aumento ${im.m.toFixed(2)}: acércalo un poco más al foco.`) : 'Imagen en el infinito: acércalo un poco más.' };
    },
  },
];

/* ------------------------------------------------------------------ model */

const fx = (v: number, d = 3) => (Number.isFinite(v) ? Number(v.toPrecision(d)).toString() : '—');

export const opticsModel: SimulationModel<OpticsParams, OpticsState> = {
  id: 'optics',
  version: 1,
  meta: {
    title: 'Óptica geométrica',
    shortTitle: 'Óptica',
    area: 'Óptica',
    summary: 'Rayos de luz: refracción y ley de Snell, reflexión total, lentes y espejos. Forma imágenes y entiende por qué.',
    difficulty: 'Intermedio',
    durationMin: 12,
    objectives: ['Aplicar la ley de Snell y el ángulo límite.', 'Construir imágenes con los rayos principales.', 'Usar la ecuación de las lentes y el aumento.'],
    accent: '--lab-optics',
  },
  groups: [{ id: 'setup', label: 'Experimento' }, { id: 'element', label: 'Lente o espejo' }, { id: 'media', label: 'Medios' }, { id: 'display', label: 'Visualización' }],
  params,
  defaults,
  presets: [
    { id: 'camera', label: 'Cámara', description: 'Objeto lejano: imagen pequeña e invertida.', params: { setup: 'lens', shape: 'converging', focal: 10, dObj: 40 } },
    { id: 'projector', label: 'Proyector', description: 'Objeto entre f y 2f: imagen grande.', params: { setup: 'lens', shape: 'converging', focal: 10, dObj: 14 } },
    { id: 'magnifier', label: 'Lupa', params: { setup: 'lens', shape: 'converging', focal: 10, dObj: 6 } },
    { id: 'concave', label: 'Espejo cóncavo', params: { setup: 'mirror', shape: 'converging', focal: 10, dObj: 25 } },
    { id: 'water', label: 'Aire → agua', params: { setup: 'snell', n1: 1, n2: 1.33, theta1: 45 } },
    { id: 'fibre', label: 'Reflexión total', params: { setup: 'snell', n1: 1.5, n2: 1, theta1: 50 } },
  ],
  validate(raw) {
    return validateScalars<OpticsParams>(raw, params, defaults);
  },
  inactiveParams: (p) => (p.setup === 'snell' ? ['shape', 'focal', 'dObj', 'hObj', 'fan', 'showPrincipal'] : ['theta1', 'n1', 'n2']),
  createState,
  cloneState: (s) => ({ ...s }),
  step,
  dt: (p) => travelTime(p) / 400,
  stepQuantum: (p) => travelTime(p) / 40,
  defaultSpeed: (p) => travelTime(p) / 2.5,
  time: (s) => s.t,
  status: (s, p) => {
    if (!s.done) return { finished: false };
    if (p.setup === 'snell') {
      const t2 = measuredRefraction(s);
      return { finished: true, outcome: t2 === null ? 'Reflexión total: no sale luz al medio 2' : `Refractado a ${fx(t2, 4)}°` };
    }
    const im = measuredImage(s, p);
    if (!im) return { finished: true, outcome: 'Los rayos salen paralelos: imagen en el infinito' };
    return { finished: true, outcome: `Imagen ${im.di > 0 ? 'real' : 'virtual'}, ${im.m < 0 ? 'invertida' : 'derecha'}, aumento ${fx(im.m)}` };
  },
  measurements(s, p) {
    const m: Measurement[] = [{ id: 't', label: 'Tiempo', symbol: 't', value: s.t * 1e9, unit: 'ns', precision: 3, level: 'explore', kind: 'live' }];
    if (p.setup === 'snell') {
      const t2 = measuredRefraction(s), pred = refractionAngle(p.n1, p.n2, p.theta1), c = criticalAngle(p.n1, p.n2);
      m.push(
        { id: 'theta2', label: 'Ángulo refractado', symbol: 'θ₂', value: t2, unit: '°', precision: 2, level: 'explore', kind: 'result', note: t2 === null ? 'Reflexión total' : undefined },
        { id: 'theta2p', label: 'Snell: n₁ sen θ₁ = n₂ sen θ₂', symbol: 'θ₂', value: pred, unit: '°', precision: 2, level: 'explore', kind: 'predicted' },
        { id: 'R', label: 'Luz reflejada', symbol: 'R', value: reflectance(p.n1, p.n2, p.theta1) * 100, unit: '%', precision: 1, level: 'learn', kind: 'predicted' },
        { id: 'crit', label: 'Ángulo límite', symbol: 'θc', value: c, unit: '°', precision: 2, level: 'explore', kind: 'predicted', note: c === null ? 'Solo si n₁ > n₂' : undefined },
        { id: 'v2', label: 'Velocidad de la luz en el medio 2', symbol: 'c/n₂', value: C_CM / 100 / p.n2, unit: 'm/s', precision: 4, level: 'learn', kind: 'predicted' },
      );
    } else {
      const im = s.done ? measuredImage(s, p) : null;
      const pred = predictedImage(p);
      const f = focalLength(p);
      m.push(
        { id: 'di', label: 'Distancia de la imagen (rayos)', symbol: 'd_i', value: im?.di ?? null, unit: 'cm', precision: 2, level: 'explore', kind: 'result', note: !s.done ? 'Ejecuta para formar la imagen' : im === null ? 'En el infinito' : im.di > 0 ? 'Real' : 'Virtual' },
        { id: 'm', label: 'Aumento (rayos)', symbol: 'm', value: im?.m ?? null, precision: 3, level: 'explore', kind: 'result', note: im ? (im.m < 0 ? 'Invertida' : 'Derecha') : undefined },
        { id: 'dip', label: 'Ecuación: 1/f = 1/d_o + 1/d_i', symbol: 'd_i', value: pred?.di ?? null, unit: 'cm', precision: 2, level: 'explore', kind: 'predicted' },
        { id: 'mp', label: 'Aumento m = −d_i/d_o', symbol: 'm', value: pred?.m ?? null, precision: 3, level: 'learn', kind: 'predicted' },
        { id: 'P', label: 'Potencia', symbol: 'P = 1/f', value: 100 / f, unit: 'D', precision: 2, level: 'learn', kind: 'predicted' },
        { id: 'hi', label: 'Altura de la imagen', symbol: 'h_i', value: im?.hi ?? null, unit: 'cm', precision: 2, level: 'advanced', kind: 'result' },
      );
    }
    return m;
  },
  series: [
    { id: 'front', label: 'Frente de luz', unit: 'ns', color: '--sci-position', sample: (s) => s.t * 1e9 },
  ],
  charts: [],
  defaultCharts: [],
  diagnostics(s, p) {
    const out: Diagnostic[] = [];
    if (p.setup === 'snell') out.push({ id: 'snell', level: 'info', message: 'Ley de Snell en forma vectorial y reflectancia de Fresnel para luz no polarizada.' });
    else {
      out.push({ id: 'paraxial', level: 'info', message: 'Lente o espejo ideal (aproximación paraxial): la imagen se obtiene cruzando los rayos trazados.' });
      const ap = aperture(p);
      if (ap > 0.9 * p.focal) out.push({ id: 'aberr', level: 'warning', message: 'Rayos lejos del eje: en una lente real aparecería aberración esférica (aquí la lente es ideal).' });
      if (s.done && !s.image) out.push({ id: 'inf', level: 'info', message: 'El objeto está en el foco: los rayos salen paralelos y no forman imagen.' });
    }
    return out;
  },
  summarize: (s, p) => {
    const im = measuredImage(s, p);
    return { di: im?.di ?? NaN, m: im?.m ?? NaN, theta2: measuredRefraction(s) ?? NaN };
  },
  summaryLabels: { di: { label: 'd_i', unit: 'cm' }, m: { label: 'Aumento' }, theta2: { label: 'θ₂', unit: '°' } },
  experiments,
  learning: {
    intro: 'La luz viaja en línea recta mientras no cambia de medio. Al pasar de uno a otro cambia de velocidad y se desvía (refracción); las lentes y los espejos curvos usan esa desviación para formar imágenes: así funcionan el ojo, las gafas, las cámaras y los telescopios.',
    concepts: [
      { title: 'Índice de refracción', body: 'n = c/v: cuánto más lenta va la luz en un medio que en el vacío. Aire ≈ 1, agua 1.33, vidrio ≈ 1.5.' },
      { title: 'Ley de Snell', body: 'Al pasar a un medio con mayor n la luz se acerca a la normal; a uno con menor n, se aleja. Más allá del ángulo límite no sale: reflexión total.' },
      { title: 'Lentes y espejos', body: 'Una lente convergente concentra los rayos paralelos en el foco. Tres rayos fáciles de trazar (principales) bastan para encontrar la imagen.' },
      { title: 'Imágenes reales y virtuales', body: 'Real: los rayos se cruzan de verdad (se puede proyectar en una pantalla). Virtual: solo se cruzan sus prolongaciones (la ves a través de la lente o en el espejo).' },
    ],
    equations: [
      { id: 'snell', title: 'Ley de Snell', tex: 'n_1 \\sin\\theta_1 = n_2 \\sin\\theta_2', level: 'explore', live: (p) => { const t = refractionAngle(p.n1, p.n2, p.theta1); return t === null ? '\\text{reflexión total}' : `\\theta_2 = ${fx(t, 4)}^\\circ`; } },
      { id: 'crit', title: 'Ángulo límite', tex: '\\sin\\theta_c = \\frac{n_2}{n_1}', level: 'explore' },
      { id: 'lens', title: 'Ecuación de las lentes (y espejos)', tex: '\\frac{1}{f} = \\frac{1}{d_o} + \\frac{1}{d_i}', level: 'explore', live: (p) => { const q = predictedImage(p); return q ? `d_i = ${fx(q.di, 4)}\\,\\mathrm{cm}` : 'd_i = \\infty'; } },
      { id: 'mag', title: 'Aumento', tex: 'm = \\frac{h_i}{h_o} = -\\frac{d_i}{d_o}', level: 'explore' },
      { id: 'power', title: 'Potencia de una lente', tex: 'P = \\frac{1}{f}\\ (\\text{dioptrías, } f \\text{ en m})', level: 'learn' },
      { id: 'mirror', title: 'Espejo esférico', tex: 'f = \\frac{R}{2}', level: 'learn' },
    ],
    variables: [
      { symbol: 'n', meaning: 'Índice de refracción', unit: '' },
      { symbol: '\\theta', meaning: 'Ángulo con la normal', unit: '°' },
      { symbol: 'f', meaning: 'Distancia focal (+ convergente, − divergente)', unit: 'cm' },
      { symbol: 'd_o, d_i', meaning: 'Distancias del objeto y de la imagen (d_i > 0: real)', unit: 'cm' },
      { symbol: 'm', meaning: 'Aumento (negativo: imagen invertida)', unit: '' },
    ],
    questions: [
      { id: 'q1', prompt: 'Al pasar del aire al agua, un rayo de luz…', options: ['Se acerca a la normal', 'Se aleja de la normal', 'No se desvía'], correct: 0, feedback: 'n₂ > n₁ → θ₂ < θ₁.' },
      { id: 'q2', prompt: 'Una lente divergente forma siempre imágenes…', options: ['Reales e invertidas', 'Virtuales, derechas y menores', 'Del mismo tamaño'], correct: 1, feedback: 'Los rayos salen separándose: solo sus prolongaciones se cruzan.' },
      { id: 'q3', prompt: 'Un objeto a 30 cm de una lente de f = 10 cm forma su imagen a…', options: ['15 cm', '20 cm', '30 cm'], correct: 0, feedback: '1/d_i = 1/10 − 1/30 = 2/30 → d_i = 15 cm.' },
    ],
    assumptions: ['Óptica geométrica: la luz como rayos (objetos mucho mayores que la longitud de onda).', 'Lentes delgadas y espejos ideales (aproximación paraxial).', 'Medios homogéneos; el índice no depende del color (sin dispersión).'],
    limitations: ['Las lentes reales tienen aberraciones (esférica, cromática).', 'No se modelan difracción ni interferencia.'],
    numerics: [{ title: 'Trazado de rayos', body: 'Cada rayo se propaga en línea recta; en la superficie se aplica la ley de Snell en forma vectorial y, en las lentes ideales, la desviación −h/f. La imagen es el punto donde se cruzan los rayos trazados; la ecuación de las lentes se muestra solo como predicción.' }],
  },
};
