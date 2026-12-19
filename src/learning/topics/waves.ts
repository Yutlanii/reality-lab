/** Waves on a string: Resolver problems and the Academia course. */
import type { AnyModel } from '../../simulations/core/types';
import { measuredPeriod, measuredSpeed, waveSpeed, wavesModel, type WaveParams, type WaveState } from '../../simulations/waves/model';
import { tn, type Problem, type ProblemInput } from '../problem-kit';
import { fromExperiment, type Course } from '../course-kit';
import type { TopicModule } from './index';

const model = wavesModel as AnyModel;

function simulate(patch: Partial<WaveParams>): { s: WaveState; p: WaveParams } {
  const { params: p } = wavesModel.validate({ ...wavesModel.defaults, ...patch });
  const s = wavesModel.createState(p);
  const dt = wavesModel.dt(p);
  while (!s.done) wavesModel.step(s, p, dt);
  return { s, p };
}

const T_IN: ProblemInput = { key: 'T', label: 'Tensión', symbol: 'T', unit: 'N', value: 16, min: 1e-6, max: 1e12, step: 1 };
const MU_IN: ProblemInput = { key: 'lin', label: 'Densidad lineal', symbol: '\\mu', unit: 'g/m', value: 10, min: 1e-3, max: 1e6, step: 0.5 };
const L_IN: ProblemInput = { key: 'L', label: 'Longitud de la cuerda', symbol: 'L', unit: 'm', value: 2, min: 1e-3, max: 1e5, step: 0.1 };
const speed = (T: number, lin: number) => Math.sqrt(T / (lin / 1000));

const problems: Problem[] = [
  {
    id: 'wave-speed',
    topic: 'waves',
    title: 'Velocidad y longitud de onda',
    summary: 'De la tensión y la densidad a v = √(T/μ) y λ = v/f.',
    statement: (v) => `Una cuerda de ${v.lin} g/m está tensada con ${v.T} N. Un vibrador la hace oscilar a ${v.f} Hz. ¿A qué velocidad viajan las ondas y cuál es su longitud de onda?`,
    inputs: [T_IN, MU_IN, { key: 'f', label: 'Frecuencia', symbol: 'f', unit: 'Hz', value: 20, min: 1e-3, max: 1e9, step: 0.5 }],
    presets: [{ label: 'Cuerda de guitarra', values: { T: 70, lin: 1.2, f: 82 } }],
    solve: (v) => {
      const c = speed(v.T, v.lin);
      return {
        steps: [
          { title: 'Pasa la densidad a kg/m', tex: String.raw`\mu = ${tn(v.lin)}\ \mathrm{g/m} = ${tn(v.lin / 1000)}\ \mathrm{kg/m}` },
          { title: 'Velocidad en la cuerda', tex: String.raw`v = \sqrt{\frac{T}{\mu}} = \sqrt{\frac{${tn(v.T)}}{${tn(v.lin / 1000)}}} = ${tn(c)}\ \mathrm{m/s}`, note: 'Solo depende de la cuerda, no del vibrador.' },
          { title: 'Longitud de onda', tex: String.raw`\lambda = \frac{v}{f} = \frac{${tn(c)}}{${tn(v.f)}} = ${tn(c / v.f)}\ \mathrm{m}` },
        ],
        results: [
          { id: 'v', label: 'Velocidad', symbol: 'v', value: c, unit: 'm/s' },
          { id: 'lambda', label: 'Longitud de onda', symbol: '\\lambda', value: c / v.f, unit: 'm' },
        ],
      };
    },
    sim: (v) => ({ source: 'driver', T: v.T, mu: v.lin, f: v.f, L: 2, end: 'open', gamma: 0 }),
    verify: (v) => {
      const { s, p } = simulate({ source: 'pulse', T: v.T, mu: v.lin, L: 2, A: 2, end: 'fixed', gamma: 0 });
      const c = measuredSpeed(s, p);
      if (c === null) return null;
      return { how: 'El laboratorio lanzó un pulso por esa cuerda y cronometró su paso entre dos marcas separadas 1 m.', values: { v: c, lambda: c / v.f } };
    },
  },
  {
    id: 'string-harmonics',
    topic: 'waves',
    title: 'Armónicos de una cuerda',
    summary: 'Frecuencias de las ondas estacionarias con los dos extremos fijos.',
    statement: (v) => `Una cuerda de ${v.L} m y ${v.lin} g/m, sujeta por los dos extremos, está tensada con ${v.T} N. ¿Cuál es su frecuencia fundamental? ¿Y la del armónico n = ${v.n} y su longitud de onda?`,
    inputs: [L_IN, T_IN, MU_IN, { key: 'n', label: 'Armónico', symbol: 'n', unit: '', value: 3, min: 1, max: 40, step: 1 }],
    solve: (v) => {
      const c = speed(v.T, v.lin), f1 = c / (2 * v.L);
      return {
        steps: [
          { title: 'Velocidad de la onda', tex: String.raw`v = \sqrt{T/\mu} = ${tn(c)}\ \mathrm{m/s}` },
          { title: 'En la cuerda caben n medias ondas', tex: String.raw`L = n\,\frac{\lambda_n}{2} \;\Rightarrow\; \lambda_${v.n} = \frac{2L}{${v.n}} = ${tn((2 * v.L) / v.n)}\ \mathrm{m}`, note: 'Los extremos fijos tienen que ser nodos.' },
          { title: 'Fundamental (n = 1)', tex: String.raw`f_1 = \frac{v}{2L} = ${tn(f1)}\ \mathrm{Hz}` },
          { title: `Armónico n = ${v.n}`, tex: String.raw`f_${v.n} = ${v.n}\,f_1 = ${tn(v.n * f1)}\ \mathrm{Hz}` },
        ],
        results: [
          { id: 'f1', label: 'Frecuencia fundamental', symbol: 'f_1', value: f1, unit: 'Hz' },
          { id: 'fn', label: `Frecuencia del armónico ${v.n}`, symbol: 'f_n', value: v.n * f1, unit: 'Hz' },
          { id: 'lambda', label: 'Longitud de onda', symbol: '\\lambda_n', value: (2 * v.L) / v.n, unit: 'm' },
        ],
      };
    },
    sim: (v) => ({ source: 'mode', L: v.L, T: v.T, mu: v.lin, n: v.n, gamma: 0 }),
    verify: (v) => {
      const one = simulate({ source: 'mode', L: v.L, T: v.T, mu: v.lin, n: 1, gamma: 0 });
      const nth = simulate({ source: 'mode', L: v.L, T: v.T, mu: v.lin, n: v.n, gamma: 0 });
      const T1 = measuredPeriod(one.s), Tn = measuredPeriod(nth.s);
      if (!T1 || !Tn) return null;
      return { how: `Se pulsó la cuerda con la forma del armónico 1 y del armónico ${v.n} y se cronometraron sus oscilaciones.`, values: { f1: 1 / T1, fn: 1 / Tn, lambda: waveSpeed(nth.p) * Tn } };
    },
  },
  {
    id: 'string-tuning',
    topic: 'waves',
    title: 'Afinar una cuerda',
    summary: 'Qué tensión da una nota: T = μ(2Lf)².',
    statement: (v) => `Una cuerda de ${v.L} m y ${v.lin} g/m debe sonar a ${v.f} Hz (fundamental). ¿Con qué tensión hay que tensarla?`,
    inputs: [{ ...L_IN, value: 0.65 }, { ...MU_IN, value: 4 }, { key: 'f', label: 'Nota (frecuencia)', symbol: 'f_1', unit: 'Hz', value: 110, min: 1e-3, max: 1e6, step: 1 }],
    presets: [{ label: 'La (110 Hz)', values: { f: 110 } }, { label: 'Mi agudo (330 Hz)', values: { f: 330, lin: 0.4 } }],
    solve: (v) => {
      const c = 2 * v.L * v.f, T = (v.lin / 1000) * c * c;
      return {
        steps: [
          { title: 'Velocidad necesaria', tex: String.raw`f_1 = \frac{v}{2L} \;\Rightarrow\; v = 2Lf_1 = 2\cdot ${tn(v.L)}\cdot ${tn(v.f)} = ${tn(c)}\ \mathrm{m/s}` },
          { title: 'Tensión', tex: String.raw`v = \sqrt{T/\mu} \;\Rightarrow\; T = \mu v^2 = ${tn(v.lin / 1000)}\cdot ${tn(c)}^2 = ${tn(T)}\ \mathrm{N}`, note: 'Para subir una octava (doble frecuencia) hace falta 4 veces más tensión.' },
        ],
        results: [{ id: 'T', label: 'Tensión', symbol: 'T', value: T, unit: 'N' }],
      };
    },
    sim: (v) => ({ source: 'mode', L: v.L, mu: v.lin, T: (v.lin / 1000) * (2 * v.L * v.f) ** 2, n: 1, gamma: 0 }),
    verify: (v, sol) => {
      const T = sol.results[0]!.value;
      const { s } = simulate({ source: 'mode', L: v.L, mu: v.lin, T, n: 1, gamma: 0 });
      const P = measuredPeriod(s);
      if (!P) return null;
      return { how: `Con ${tn(T)} N la cuerda del laboratorio vibró a ${tn(1 / P)} Hz.`, values: { T: Math.abs(1 / P - v.f) / v.f < 1e-6 ? T : NaN } };
    },
  },
];

const course: Course = {
  id: 'ondas',
  labId: 'waves',
  title: 'Ondas',
  description: 'Cómo viaja una perturbación, cómo rebota y cómo se forman las notas de una cuerda.',
  lessons: [
    {
      id: 'que-es-una-onda',
      title: 'Qué es una onda',
      summary: 'Velocidad, reflexión y la relación v = λf.',
      minutes: 8,
      steps: [
        {
          kind: 'read',
          title: 'Energía que viaja',
          body: 'Si sacudes el extremo de una cuerda, cada trozo sube y baja en su sitio, pero la forma avanza. Lo que viaja es la perturbación (y su energía), no la cuerda. La velocidad la decide la cuerda: más tensa, más rápida; más pesada, más lenta.',
          tex: String.raw`v = \sqrt{\frac{T}{\mu}} \qquad v = \lambda f`,
        },
        {
          kind: 'predict',
          title: 'Predice la velocidad',
          body: 'Cuerda con T = 16 N y μ = 10 g/m (0.01 kg/m).',
          question: '¿A cuántos m/s viajará el pulso?',
          unit: 'm/s',
          answer: (p: WaveParams) => waveSpeed(p),
          tolerance: 0.02,
          measure: (ctx) => measuredSpeed(ctx.state, ctx.params),
          explain: 'v = √(16/0.01) = √1600 = 40 m/s.',
          setup: { source: 'pulse', T: 16, mu: 10, L: 2, A: 2, end: 'fixed', gamma: 0 },
          controls: [],
        },
        fromExperiment(model, 'tension', ['T']),
        fromExperiment(model, 'reflection', ['end']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'En un estadio, el público hace "la ola". ¿Qué se mueve alrededor del estadio?',
          options: ['Las personas', 'La perturbación: cada persona solo se levanta y se sienta', 'El aire'],
          correct: 1,
          explain: 'Igual que en la cuerda: cada persona oscila en su sitio y lo que recorre el estadio es la forma de la ola.',
        },
      ],
    },
    {
      id: 'estacionarias',
      title: 'Superposición y armónicos',
      summary: 'Ondas que se suman y las notas de una cuerda.',
      minutes: 10,
      steps: [
        {
          kind: 'read',
          title: 'Las ondas se suman',
          body: 'Cuando dos ondas se cruzan, el desplazamiento de la cuerda es la suma de los dos. Después, cada una sigue su camino como si nada.',
          tex: String.raw`y = y_1 + y_2`,
        },
        fromExperiment(model, 'cancel', ['inverted']),
        {
          kind: 'read',
          title: 'Ondas estacionarias',
          body: 'En una cuerda sujeta por los dos extremos, la onda que va y la que vuelve se superponen. Solo a ciertas frecuencias encajan: cuando en la cuerda caben n medias longitudes de onda. Aparecen nodos que no se mueven y vientres que oscilan mucho. Son los armónicos, las notas que puede dar la cuerda.',
          tex: String.raw`L = n\,\frac{\lambda}{2} \;\Rightarrow\; f_n = n\,\frac{v}{2L}`,
        },
        {
          kind: 'predict',
          title: 'Predice el segundo armónico',
          body: 'Cuerda de 2 m, T = 16 N y μ = 10 g/m, pulsada con la forma del 2.º armónico.',
          question: '¿A qué frecuencia oscila?',
          unit: 'Hz',
          answer: (p: WaveParams) => (p.n * waveSpeed(p)) / (2 * p.L),
          tolerance: 0.02,
          measure: (ctx) => { const T = measuredPeriod(ctx.state); return T ? 1 / T : null; },
          explain: 'v = 40 m/s, f₁ = 40/(2·2) = 10 Hz y f₂ = 2·f₁ = 20 Hz.',
          setup: { source: 'mode', T: 16, mu: 10, L: 2, n: 2, A: 1, gamma: 0 },
          controls: [],
        },
        fromExperiment(model, 'third-harmonic', ['f']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'Al pisar una cuerda de guitarra en un traste, la parte que vibra es más corta. La nota…',
          options: ['Baja', 'Sube', 'No cambia'],
          correct: 1,
          explain: 'f₁ = v/(2L): con L menor la frecuencia sube y la nota es más aguda.',
        },
      ],
    },
  ],
};

export const wavesTopic: TopicModule = {
  topic: { id: 'waves', title: 'Ondas', blurb: 'Velocidad de las ondas, reflexión, superposición y armónicos de una cuerda.' },
  model,
  problems,
  course,
};
