/** Magnetic field: Resolver problems and the Academia course. */
import type { AnyModel } from '../../simulations/core/types';
import { E_CHARGE, PARTICLES, U_MASS, magneticModel, measuredPeriod, measuredRadius, type MagneticParams, type MagneticState } from '../../simulations/magnetic-field/model';
import { tn, type Problem, type ProblemInput } from '../problem-kit';
import { fromExperiment, type Course } from '../course-kit';
import type { TopicModule } from './index';

const model = magneticModel as AnyModel;

/** Run the lab until it finishes (4 cyclotron periods), or until `stop` is true. */
function simulate(patch: Partial<MagneticParams>, stop?: (s: MagneticState) => boolean): { s: MagneticState; p: MagneticParams } {
  const { params: p } = magneticModel.validate({ ...magneticModel.defaults, ...patch });
  const s = magneticModel.createState(p);
  const dt = magneticModel.dt(p);
  while (!s.done && !(stop?.(s) ?? false)) magneticModel.step(s, p, dt);
  return { s, p };
}

const MP = PARTICLES.proton.mU * U_MASS;
const ME = PARTICLES.electron.mU * U_MASS;
const V_IN: ProblemInput = { key: 'v0', label: 'Velocidad', symbol: 'v', unit: 'm/s', value: 1e6, min: 1e-3, max: 2.99e8, step: 1000 };
const B_IN: ProblemInput = { key: 'B', label: 'Campo magnético', symbol: 'B', unit: 'T', value: 0.1, min: 1e-9, max: 1e6, step: 0.001 };
const mass = (m: number) => String.raw`${tn(m)}\ \mathrm{kg}`;

const problems: Problem[] = [
  {
    id: 'magnetic-proton',
    topic: 'magnetic-field',
    title: 'Protón en un campo magnético',
    summary: 'Radio de la órbita, periodo y frecuencia ciclotrónica.',
    statement: (v) => `Un protón entra a ${tn(v.v0)} m/s perpendicularmente a un campo magnético uniforme de ${v.B} T. Calcula el radio de su trayectoria, el periodo y la frecuencia del movimiento.`,
    inputs: [V_IN, B_IN],
    presets: [{ label: 'Ciclotrón', values: { v0: 2e7, B: 1.5 } }, { label: 'Campo débil', values: { v0: 1e5, B: 0.01 } }],
    solve: (v) => {
      const r = (MP * v.v0) / (E_CHARGE * v.B), T = (2 * Math.PI * MP) / (E_CHARGE * v.B);
      return {
        steps: [
          { title: 'La fuerza magnética es la fuerza centrípeta', tex: String.raw`qvB = \frac{mv^2}{r} \;\Rightarrow\; r = \frac{mv}{qB}`, note: `Datos del protón: m = ${tn(MP)} kg, q = ${tn(E_CHARGE)} C.` },
          { title: 'Radio', tex: String.raw`r = \frac{${mass(MP)}\cdot ${tn(v.v0)}}{${tn(E_CHARGE)}\cdot ${tn(v.B)}} = ${tn(r)}\ \mathrm{m}` },
          { title: 'Periodo: una vuelta, 2πr, a velocidad v', tex: String.raw`T = \frac{2\pi r}{v} = \frac{2\pi m}{qB} = ${tn(T)}\ \mathrm{s}`, note: 'No depende de la velocidad.' },
          { title: 'Frecuencia', tex: String.raw`f = \frac{1}{T} = ${tn(1 / T)}\ \mathrm{Hz}` },
        ],
        results: [
          { id: 'r', label: 'Radio', symbol: 'r', value: r, unit: 'm' },
          { id: 'T', label: 'Periodo', symbol: 'T', value: T, unit: 's' },
          { id: 'f', label: 'Frecuencia', symbol: 'f', value: 1 / T, unit: 'Hz' },
        ],
      };
    },
    sim: (v) => ({ particle: 'proton', qE: 1, mU: PARTICLES.proton.mU, v: v.v0, B: v.B, angle: 90, E: 0 }),
    verify: (v) => {
      const { s, p } = simulate({ particle: 'proton', qE: 1, mU: PARTICLES.proton.mU, v: v.v0, B: v.B, angle: 90, E: 0 });
      const T = measuredPeriod(s);
      return { how: 'El laboratorio lanzó el protón (método de Boris), midió el diámetro de la primera vuelta y el tiempo entre vueltas.', values: { r: measuredRadius(s, p) ?? NaN, T: T ?? NaN, f: T ? 1 / T : NaN } };
    },
  },
  {
    id: 'magnetic-electron',
    topic: 'magnetic-field',
    title: 'Electrón en un campo magnético',
    summary: 'El mismo cálculo con una partícula 1836 veces más ligera.',
    statement: (v) => `Un electrón se mueve a ${tn(v.v0)} m/s perpendicularmente a un campo magnético de ${v.B} T. ¿Qué radio tiene su órbita? ¿Cuántas vueltas da por segundo?`,
    inputs: [{ ...V_IN, value: 2e6 }, { ...B_IN, value: 0.001 }],
    solve: (v) => {
      const r = (ME * v.v0) / (E_CHARGE * v.B), T = (2 * Math.PI * ME) / (E_CHARGE * v.B);
      return {
        steps: [
          { title: 'Radio de la órbita', tex: String.raw`r = \frac{m_e v}{|q| B} = \frac{${mass(ME)}\cdot ${tn(v.v0)}}{${tn(E_CHARGE)}\cdot ${tn(v.B)}} = ${tn(r)}\ \mathrm{m}`, note: 'Gira en sentido contrario al protón: su carga es negativa.' },
          { title: 'Vueltas por segundo', tex: String.raw`f = \frac{|q|B}{2\pi m_e} = ${tn(1 / T)}\ \mathrm{Hz}` },
        ],
        results: [
          { id: 'r', label: 'Radio', symbol: 'r', value: r, unit: 'm' },
          { id: 'f', label: 'Frecuencia', symbol: 'f', value: 1 / T, unit: 'Hz' },
        ],
      };
    },
    sim: (v) => ({ particle: 'electron', qE: -1, mU: PARTICLES.electron.mU, v: v.v0, B: v.B, angle: 90, E: 0 }),
    verify: (v) => {
      const { s, p } = simulate({ particle: 'electron', qE: -1, mU: PARTICLES.electron.mU, v: v.v0, B: v.B, angle: 90, E: 0 });
      const T = measuredPeriod(s);
      return { how: 'El laboratorio lanzó el electrón y midió su órbita.', values: { r: measuredRadius(s, p) ?? NaN, f: T ? 1 / T : NaN } };
    },
  },
  {
    id: 'velocity-selector',
    topic: 'magnetic-field',
    title: 'Selector de velocidades',
    summary: 'Campos cruzados: qué campo eléctrico deja pasar recta una partícula.',
    statement: (v) => `En un selector de velocidades hay un campo magnético de ${v.B} T. ¿Qué campo eléctrico perpendicular hace falta para que pasen sin desviarse los iones a ${tn(v.v0)} m/s?`,
    inputs: [{ ...V_IN }, { ...B_IN }],
    solve: (v) => {
      const E = v.v0 * v.B;
      return {
        steps: [
          { title: 'Las dos fuerzas deben anularse', tex: String.raw`qE = qvB`, note: 'La carga se simplifica: sirve para cualquier ion.' },
          { title: 'Despeja E', tex: String.raw`E = vB = ${tn(v.v0)}\cdot ${tn(v.B)} = ${tn(E)}\ \mathrm{V/m}` },
        ],
        results: [{ id: 'E', label: 'Campo eléctrico', symbol: 'E', value: E, unit: 'V/m' }],
      };
    },
    sim: (v) => ({ particle: 'proton', qE: 1, mU: PARTICLES.proton.mU, v: v.v0, B: v.B, angle: 90, E: v.v0 * v.B }),
    verify: (v, sol) => {
      const E = sol.results[0]!.value;
      const { s } = simulate({ particle: 'proton', qE: 1, mU: PARTICLES.proton.mU, v: v.v0, B: v.B, angle: 90, E });
      const dev = Math.max(Math.abs(s.ymin), Math.abs(s.ymax), Math.abs(s.r[1]!));
      const straight = dev < 1e-6 * Math.max(1, Math.abs(s.r[0]!));
      return { how: `Con ese campo el protón recorrió ${tn(s.r[0]!)} m y se desvió solo ${tn(dev)} m de la recta.`, values: { E: straight ? E : NaN } };
    },
  },
  {
    id: 'magnetic-helix',
    topic: 'magnetic-field',
    title: 'Trayectoria en hélice',
    summary: 'Velocidad inclinada respecto al campo: radio y paso.',
    statement: (v) => `Un protón entra a ${tn(v.v0)} m/s formando ${v.angle}° con un campo magnético de ${v.B} T. Calcula el radio de la hélice y su paso (lo que avanza en cada vuelta).`,
    inputs: [V_IN, B_IN, { key: 'angle', label: 'Ángulo con B', symbol: '\\alpha', unit: '°', value: 60, min: 1, max: 89, step: 1 }],
    solve: (v) => {
      const a = (v.angle * Math.PI) / 180;
      const vp = v.v0 * Math.sin(a), vl = v.v0 * Math.cos(a);
      const T = (2 * Math.PI * MP) / (E_CHARGE * v.B);
      const r = (MP * vp) / (E_CHARGE * v.B);
      return {
        steps: [
          { title: 'Descompón la velocidad', tex: String.raw`v_\perp = v\sin\alpha = ${tn(vp)}\ \mathrm{m/s} \qquad v_\parallel = v\cos\alpha = ${tn(vl)}\ \mathrm{m/s}`, note: 'Solo la parte perpendicular a B siente fuerza.' },
          { title: 'Radio (con la parte perpendicular)', tex: String.raw`r = \frac{m v_\perp}{qB} = ${tn(r)}\ \mathrm{m}` },
          { title: 'Periodo', tex: String.raw`T = \frac{2\pi m}{qB} = ${tn(T)}\ \mathrm{s}` },
          { title: 'Paso: avance durante una vuelta', tex: String.raw`p = v_\parallel T = ${tn(vl * T)}\ \mathrm{m}` },
        ],
        results: [
          { id: 'r', label: 'Radio', symbol: 'r', value: r, unit: 'm' },
          { id: 'p', label: 'Paso', symbol: 'p', value: vl * T, unit: 'm' },
        ],
      };
    },
    sim: (v) => ({ particle: 'proton', qE: 1, mU: PARTICLES.proton.mU, v: v.v0, B: v.B, angle: v.angle, E: 0 }),
    verify: (v) => {
      const { s, p } = simulate({ particle: 'proton', qE: 1, mU: PARTICLES.proton.mU, v: v.v0, B: v.B, angle: v.angle, E: 0 }, (st) => st.revTimes.length >= 1);
      return { how: 'El laboratorio siguió al protón durante una vuelta: radio de la proyección y avance a lo largo de B.', values: { r: measuredRadius(s, p) ?? NaN, p: s.r[2]! - s.u[2]! * (s.t - s.revTimes[0]!) } };
    },
  },
];

const course: Course = {
  id: 'magnetismo',
  labId: 'magnetic-field',
  title: 'Cargas en campos magnéticos',
  description: 'Por qué los imanes curvan las partículas: ciclotrones, espectrómetros y auroras.',
  lessons: [
    {
      id: 'lorentz',
      title: 'La fuerza de Lorentz',
      summary: 'Una fuerza que desvía sin acelerar: órbitas circulares.',
      minutes: 8,
      steps: [
        {
          kind: 'read',
          title: 'Una fuerza de lado',
          body: 'Un campo magnético solo actúa sobre cargas en movimiento, y las empuja perpendicularmente a su velocidad. Como la fuerza nunca apunta hacia delante, no cambia la rapidez: solo curva la trayectoria. El resultado es un círculo cuyo radio sale de igualar la fuerza magnética con la centrípeta.',
          tex: String.raw`\vec F = q\,\vec v \times \vec B \qquad qvB = \frac{mv^2}{r} \;\Rightarrow\; r = \frac{mv}{qB}`,
        },
        {
          kind: 'predict',
          title: 'Predice el radio',
          body: 'Un protón a 1 000 000 m/s en un campo de 0.1 T (m = 1.67·10⁻²⁷ kg, q = 1.60·10⁻¹⁹ C).',
          question: '¿Qué radio tendrá su órbita, en centímetros?',
          unit: 'cm',
          answer: (p: MagneticParams) => ((p.mU * U_MASS * p.v) / (p.qE * E_CHARGE * p.B)) * 100,
          tolerance: 0.03,
          measure: (ctx) => { const r = measuredRadius(ctx.state, ctx.params); return r === null ? null : r * 100; },
          explain: 'r = (1.67·10⁻²⁷ · 10⁶) / (1.60·10⁻¹⁹ · 0.1) ≈ 0.104 m = 10.4 cm.',
          setup: { particle: 'proton', qE: 1, mU: PARTICLES.proton.mU, v: 1e6, B: 0.1, angle: 90, E: 0 },
          controls: [],
        },
        fromExperiment(model, 'radius-speed', ['v']),
        fromExperiment(model, 'electron-proton', ['particle']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: '¿Por qué el campo magnético no puede aumentar la energía cinética de una partícula?',
          options: ['Porque la fuerza es siempre perpendicular a la velocidad', 'Porque el campo es muy débil', 'Porque la partícula no tiene masa'],
          correct: 0,
          explain: 'Una fuerza perpendicular al movimiento no realiza trabajo: W = F·d·cos 90° = 0.',
        },
      ],
    },
    {
      id: 'ciclotron',
      title: 'Ciclotrón y selector',
      summary: 'El periodo que no depende de la velocidad, y cómo filtrar velocidades.',
      minutes: 9,
      steps: [
        {
          kind: 'read',
          title: 'El reloj del ciclotrón',
          body: 'El tiempo de una vuelta es T = 2πm/(qB). La velocidad se cancela: una partícula más rápida describe un círculo mayor y tarda lo mismo. El ciclotrón aprovecha esto para acelerar partículas con un campo eléctrico que cambia de sentido siempre al mismo ritmo.',
          tex: String.raw`T = \frac{2\pi r}{v} = \frac{2\pi m}{qB}`,
        },
        fromExperiment(model, 'period-speed', ['v']),
        {
          kind: 'read',
          title: 'Campos cruzados',
          body: 'Si además hay un campo eléctrico perpendicular, la fuerza eléctrica qE puede compensar a la magnética qvB. Solo las partículas con v = E/B siguen rectas: es un filtro de velocidades. Con otro valor, la órbita se desplaza lateralmente (deriva E × B).',
          tex: String.raw`qE = qvB \;\Rightarrow\; v = \frac{E}{B}`,
        },
        fromExperiment(model, 'selector', ['E']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'Las auroras aparecen cerca de los polos. ¿Por qué allí?',
          options: ['Las partículas del Sol siguen en hélice las líneas del campo terrestre, que bajan hacia la atmósfera en los polos', 'Porque hace más frío', 'Porque el campo magnético es nulo en los polos'],
          correct: 0,
          explain: 'La componente de la velocidad paralela a B no cambia: las partículas giran en hélice alrededor de las líneas de campo y estas entran en la atmósfera cerca de los polos magnéticos.',
        },
      ],
    },
  ],
};

export const magneticTopic: TopicModule = {
  topic: { id: 'magnetic-field', title: 'Campo magnético', blurb: 'Fuerza de Lorentz, órbitas, ciclotrón, hélices y selector de velocidades.' },
  model,
  problems,
  course,
};
