/** Geometric optics: Resolver problems and the Academia course. */
import type { AnyModel } from '../../simulations/core/types';
import { measuredImage, measuredRefraction, opticsModel, type OpticsParams, type OpticsState } from '../../simulations/optics/model';
import { DEG, tn, type Problem, type ProblemInput } from '../problem-kit';
import { fromExperiment, type Course } from '../course-kit';
import type { TopicModule } from './index';

const model = opticsModel as AnyModel;

function simulate(patch: Partial<OpticsParams>): { s: OpticsState; p: OpticsParams } {
  const { params: p } = opticsModel.validate({ ...opticsModel.defaults, ...patch });
  const s = opticsModel.createState(p);
  const dt = opticsModel.dt(p);
  while (!s.done) opticsModel.step(s, p, dt);
  return { s, p };
}

const N1_IN: ProblemInput = { key: 'n1', label: 'Índice del primer medio', symbol: 'n_1', unit: '', value: 1, min: 1, max: 10, step: 0.01 };
const N2_IN: ProblemInput = { key: 'n2', label: 'Índice del segundo medio', symbol: 'n_2', unit: '', value: 1.5, min: 1, max: 10, step: 0.01 };
const F_IN: ProblemInput = { key: 'f', label: 'Distancia focal', symbol: 'f', unit: 'cm', value: 10, min: 0.01, max: 1e5, step: 0.5 };
const DO_IN: ProblemInput = { key: 'dO', label: 'Distancia del objeto', symbol: 'd_o', unit: 'cm', value: 30, min: 1e-3, max: 1e7, step: 0.5 };
const HO_IN: ProblemInput = { key: 'hO', label: 'Altura del objeto', symbol: 'h_o', unit: 'cm', value: 3, min: 1e-4, max: 1e6, step: 0.5 };

function lensSteps(v: Record<string, number>, sign: 1 | -1, what: string) {
  const f = sign * v.f!;
  const di = 1 / (1 / f - 1 / v.dO!), m = -di / v.dO!;
  return {
    di, m,
    steps: [
      { title: `Ecuación de ${what}`, tex: String.raw`\frac{1}{d_i} = \frac{1}{f} - \frac{1}{d_o} = \frac{1}{${tn(f)}} - \frac{1}{${tn(v.dO!)}} = ${tn(1 / di)}\ \mathrm{cm^{-1}}`, note: sign < 0 ? 'En un elemento divergente la distancia focal es negativa.' : undefined },
      { title: 'Distancia de la imagen', tex: String.raw`d_i = ${tn(di)}\ \mathrm{cm}`, note: di > 0 ? 'Positiva: imagen real.' : 'Negativa: imagen virtual.' },
      { title: 'Aumento y tamaño', tex: String.raw`m = -\frac{d_i}{d_o} = ${tn(m)} \qquad h_i = m\,h_o = ${tn(m * v.hO!)}\ \mathrm{cm}`, note: m < 0 ? 'Negativo: imagen invertida.' : 'Positivo: imagen derecha.' },
    ],
  };
}

const problems: Problem[] = [
  {
    id: 'snell-refraction',
    topic: 'optics',
    title: 'Ley de Snell',
    summary: 'Ángulo de refracción y ángulo límite.',
    statement: (v) => `Un rayo de luz pasa de un medio con n = ${v.n1} a otro con n = ${v.n2} formando ${v.theta}° con la normal. ¿Con qué ángulo se refracta?${v.n1 > v.n2 ? ' ¿Cuál es el ángulo límite?' : ''}`,
    inputs: [N1_IN, N2_IN, { key: 'theta', label: 'Ángulo de incidencia', symbol: '\\theta_1', unit: '°', value: 40, min: 0, max: 89, step: 0.5 }],
    presets: [{ label: 'Aire → agua', values: { n1: 1, n2: 1.33 } }, { label: 'Vidrio → aire', values: { n1: 1.5, n2: 1, theta: 30 } }],
    solve: (v) => {
      const s = (v.n1 / v.n2) * Math.sin(v.theta * DEG);
      const crit = v.n1 > v.n2 ? Math.asin(v.n2 / v.n1) / DEG : null;
      const steps = [{ title: 'Ley de Snell', tex: String.raw`n_1\sin\theta_1 = n_2\sin\theta_2 \;\Rightarrow\; \sin\theta_2 = \frac{${tn(v.n1)}\cdot\sin ${tn(v.theta)}^\circ}{${tn(v.n2)}} = ${tn(s)}` }];
      if (crit !== null) steps.push({ title: 'Ángulo límite (θ₂ = 90°)', tex: String.raw`\sin\theta_c = \frac{n_2}{n_1} = ${tn(v.n2 / v.n1)} \;\Rightarrow\; \theta_c = ${tn(crit)}^\circ` });
      if (s > 1) {
        steps.push({ title: 'No hay refracción', tex: String.raw`\sin\theta_2 > 1 \;\Rightarrow\; \text{reflexión total}` });
        return { steps, results: crit !== null ? [{ id: 'crit', label: 'Ángulo límite', symbol: '\\theta_c', value: crit, unit: '°' }] : [] };
      }
      const t2 = Math.asin(s) / DEG;
      steps.push({ title: 'Ángulo de refracción', tex: String.raw`\theta_2 = \arcsin(${tn(s)}) = ${tn(t2)}^\circ` });
      return { steps, results: [{ id: 'theta2', label: 'Ángulo de refracción', symbol: '\\theta_2', value: t2, unit: '°' }, ...(crit !== null ? [{ id: 'crit', label: 'Ángulo límite', symbol: '\\theta_c', value: crit, unit: '°' }] : [])] };
    },
    sim: (v) => ({ setup: 'snell', n1: v.n1, n2: v.n2, theta1: v.theta }),
    verify: (v) => {
      const { s } = simulate({ setup: 'snell', n1: v.n1, n2: v.n2, theta1: v.theta });
      const t2 = measuredRefraction(s);
      const values = {} as Record<string, number>;
      if (t2 !== null) values.theta2 = t2;
      // Critical angle: a ray just below it still refracts, one just above is totally reflected.
      let critNote = '';
      if (v.n1 > v.n2) {
        const crit = Math.asin(v.n2 / v.n1) / DEG;
        const below = measuredRefraction(simulate({ setup: 'snell', n1: v.n1, n2: v.n2, theta1: crit * (1 - 1e-4) }).s);
        const above = crit * (1 + 1e-4) <= 89.99 ? measuredRefraction(simulate({ setup: 'snell', n1: v.n1, n2: v.n2, theta1: crit * (1 + 1e-4) }).s) : null;
        if (below !== null && above === null) { values.crit = crit; critNote = ` Un rayo un 0.01 % por debajo de ${tn(crit)}° todavía se refracta y uno un 0.01 % por encima se refleja entero.`; }
      }
      const main = t2 === null ? 'El laboratorio trazó el rayo: toda la luz se refleja (no hay rayo refractado).' : 'El laboratorio trazó el rayo con la ley de Snell vectorial y midió el ángulo del rayo refractado.';
      return { how: main + critNote, values };
    },
  },
  {
    id: 'thin-lens',
    topic: 'optics',
    title: 'Imagen en una lente',
    summary: 'Dónde se forma la imagen, de qué tamaño y cómo es.',
    statement: (v) => `Un objeto de ${v.hO} cm está a ${v.dO} cm de una lente convergente de distancia focal ${v.f} cm. ¿Dónde se forma la imagen? ¿Qué tamaño tiene? ¿Es real o virtual, derecha o invertida?`,
    inputs: [F_IN, DO_IN, HO_IN],
    presets: [{ label: 'Lejos (cámara)', values: { dO: 60 } }, { label: 'Entre f y 2f', values: { dO: 15 } }, { label: 'Lupa', values: { dO: 6 } }],
    solve: (v) => {
      const r = lensSteps(v as unknown as Record<string, number>, 1, 'las lentes');
      return { steps: r.steps, results: [
        { id: 'di', label: 'Distancia de la imagen', symbol: 'd_i', value: r.di, unit: 'cm' },
        { id: 'm', label: 'Aumento', symbol: 'm', value: r.m, unit: '' },
        { id: 'hi', label: 'Altura de la imagen', symbol: 'h_i', value: r.m * v.hO, unit: 'cm' },
      ] };
    },
    sim: (v) => ({ setup: 'lens', shape: 'converging', focal: v.f, dObj: v.dO, hObj: v.hO }),
    verify: (v) => {
      const { s, p } = simulate({ setup: 'lens', shape: 'converging', focal: v.f, dObj: v.dO, hObj: v.hO });
      const im = measuredImage(s, p);
      if (!im) return null;
      return { how: 'El laboratorio trazó los rayos desde la punta del objeto y localizó dónde se cruzan.', values: { di: im.di, m: im.m, hi: im.hi } };
    },
  },
  {
    id: 'spherical-mirror',
    topic: 'optics',
    title: 'Espejo cóncavo y convexo',
    summary: 'La misma ecuación para los espejos.',
    statement: (v) => `Un objeto de ${v.hO} cm está a ${v.dO} cm de un espejo convexo con distancia focal de ${v.f} cm (como un retrovisor). ¿Dónde se ve la imagen y de qué tamaño?`,
    inputs: [{ ...F_IN, value: 20 }, { ...DO_IN, value: 60 }, HO_IN],
    solve: (v) => {
      const r = lensSteps(v as unknown as Record<string, number>, -1, 'los espejos');
      return { steps: r.steps, results: [
        { id: 'di', label: 'Distancia de la imagen', symbol: 'd_i', value: r.di, unit: 'cm' },
        { id: 'm', label: 'Aumento', symbol: 'm', value: r.m, unit: '' },
      ] };
    },
    sim: (v) => ({ setup: 'mirror', shape: 'diverging', focal: v.f, dObj: v.dO, hObj: v.hO }),
    verify: (v) => {
      const { s, p } = simulate({ setup: 'mirror', shape: 'diverging', focal: v.f, dObj: v.dO, hObj: v.hO });
      const im = measuredImage(s, p);
      if (!im) return null;
      return { how: 'El laboratorio reflejó los rayos en el espejo y prolongó los reflejados hacia atrás hasta su punto de cruce.', values: { di: im.di, m: im.m } };
    },
  },
];

const course: Course = {
  id: 'optica',
  labId: 'optics',
  title: 'Luz y óptica',
  description: 'Por qué una pajita parece rota en el agua y cómo forman imágenes las lentes.',
  lessons: [
    {
      id: 'refraccion',
      title: 'Refracción',
      summary: 'La ley de Snell y la reflexión total.',
      minutes: 8,
      steps: [
        {
          kind: 'read',
          title: 'La luz cambia de velocidad',
          body: 'En el agua o el vidrio la luz va más despacio que en el aire. Al cruzar la superficie inclinada, un lado del haz se frena antes que el otro y el rayo gira: es la refracción. El índice n mide cuánto se frena la luz.',
          tex: String.raw`n = \frac{c}{v} \qquad n_1\sin\theta_1 = n_2\sin\theta_2`,
        },
        {
          kind: 'predict',
          title: 'Predice el ángulo',
          body: 'Un rayo pasa del aire (n = 1) al agua (n = 1.33) con 45° de incidencia.',
          question: '¿Qué ángulo formará con la normal dentro del agua?',
          unit: '°',
          answer: (p: OpticsParams) => Math.asin((p.n1 / p.n2) * Math.sin(p.theta1 * DEG)) / DEG,
          tolerance: 0.02,
          measure: (ctx) => (ctx.state.done ? measuredRefraction(ctx.state) : null),
          explain: 'sen θ₂ = sen 45° / 1.33 = 0.532 → θ₂ = 32.1°. Se acerca a la normal.',
          setup: { setup: 'snell', n1: 1, n2: 1.33, theta1: 45 },
          controls: [],
        },
        fromExperiment(model, 'snell-angle', ['theta1']),
        fromExperiment(model, 'critical', ['theta1']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: '¿Por qué una piscina parece menos profunda de lo que es?',
          options: ['La luz del fondo se refracta al salir del agua y parece venir de más arriba', 'El agua comprime la imagen', 'Por la reflexión total'],
          correct: 0,
          explain: 'Al salir al aire los rayos se alejan de la normal; tu cerebro los prolonga en línea recta y ve el fondo más cerca.',
        },
      ],
    },
    {
      id: 'lentes',
      title: 'Lentes y espejos',
      summary: 'Rayos principales, imágenes reales y virtuales.',
      minutes: 10,
      steps: [
        {
          kind: 'read',
          title: 'Tres rayos bastan',
          body: 'Una lente convergente desvía los rayos hacia el eje. Para encontrar la imagen basta con tres rayos: el que llega paralelo al eje sale por el foco; el que pasa por el centro no se desvía; el que pasa por el foco sale paralelo. Donde se cruzan está la imagen.',
          tex: String.raw`\frac{1}{f} = \frac{1}{d_o} + \frac{1}{d_i} \qquad m = -\frac{d_i}{d_o}`,
        },
        {
          kind: 'predict',
          title: 'Predice la imagen',
          body: 'Lente convergente de f = 10 cm, objeto a 30 cm.',
          question: '¿A cuántos centímetros de la lente se formará la imagen?',
          unit: 'cm',
          answer: (p: OpticsParams) => 1 / (1 / p.focal - 1 / p.dObj),
          tolerance: 0.02,
          measure: (ctx) => measuredImage(ctx.state, ctx.params)?.di ?? null,
          explain: '1/d_i = 1/10 − 1/30 = 2/30 → d_i = 15 cm, real e invertida, de la mitad de tamaño.',
          setup: { setup: 'lens', shape: 'converging', focal: 10, dObj: 30, hObj: 3 },
          controls: [],
        },
        fromExperiment(model, 'same-size', ['dObj']),
        fromExperiment(model, 'magnifier', ['dObj']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'Los retrovisores de los coches usan espejos convexos. ¿Por qué?',
          options: ['Dan imágenes más pequeñas pero abarcan un campo más amplio', 'Aumentan los objetos', 'Forman imágenes reales'],
          correct: 0,
          explain: 'Un espejo convexo siempre da imágenes virtuales, derechas y menores: cabe más en el mismo espejo («los objetos están más cerca de lo que parecen»).',
        },
      ],
    },
  ],
};

export const opticsTopic: TopicModule = {
  topic: { id: 'optics', title: 'Óptica', blurb: 'Ley de Snell, reflexión total, lentes, espejos e imágenes.' },
  model,
  problems,
  course,
};
