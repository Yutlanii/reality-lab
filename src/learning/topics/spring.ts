/** Spring / simple harmonic motion: Resolver problems and the Academia course. */
import type { AnyModel } from '../../simulations/core/types';
import { measuredPeriod, springModel, type SpringParams, type SpringState } from '../../simulations/spring/model';
import { G_INPUT, G_PRESETS, runModel, tn, type Problem, type SolutionStep } from '../problem-kit';
import { fromExperiment, type Course } from '../course-kit';
import type { TopicModule } from './index';

const model = springModel as AnyModel;

/** Run the oscillator until `periods` full periods have been measured; also track max |v|. */
function simulate(patch: Partial<SpringParams>, periods = 2): SpringState {
  return runModel<SpringParams, SpringState>(springModel, { ...springModel.defaults, ...patch }, (s) => s.crossTimes.length >= periods + 1, 3_000_000).s;
}

const K_INPUT = { key: 'k', label: 'Constante elástica', symbol: 'k', unit: 'N/m', value: 20, min: 1e-3, max: 1e9, step: 0.5 };
const M_INPUT = { key: 'm', label: 'Masa', symbol: 'm', unit: 'kg', value: 0.5, min: 1e-6, max: 1e6, step: 0.01 };

const problems: Problem[] = [
  {
    id: 'spring-period',
    topic: 'spring',
    title: 'Periodo de un muelle',
    summary: 'Periodo, frecuencia y frecuencia angular del MAS.',
    statement: (v) => `Un bloque de ${v.m} kg unido a un muelle de constante ${v.k} N/m oscila sin rozamiento. Calcula el periodo, la frecuencia y la frecuencia angular.`,
    inputs: [M_INPUT, K_INPUT],
    presets: [{ label: 'Muelle blando', values: { k: 5 } }, { label: 'Muelle rígido', values: { k: 300, m: 2 } }],
    solve: (v) => {
      const w = Math.sqrt(v.k / v.m), T = (2 * Math.PI) / w;
      return {
        steps: [
          { title: 'Frecuencia angular', tex: String.raw`\omega = \sqrt{\frac{k}{m}} = \sqrt{\frac{${tn(v.k)}}{${tn(v.m)}}} = ${tn(w)}\ \mathrm{rad/s}`, note: 'Sale de m·a = −k·x, que da x(t) = A cos(ωt + φ).' },
          { title: 'Periodo', tex: String.raw`T = \frac{2\pi}{\omega} = 2\pi\sqrt{\frac{m}{k}} = ${tn(T)}\ \mathrm{s}`, note: 'No depende de la amplitud.' },
          { title: 'Frecuencia', tex: String.raw`f = \frac{1}{T} = ${tn(1 / T)}\ \mathrm{Hz}` },
        ],
        results: [
          { id: 'T', label: 'Periodo', symbol: 'T', value: T, unit: 's' },
          { id: 'f', label: 'Frecuencia', symbol: 'f', value: 1 / T, unit: 'Hz' },
          { id: 'w', label: 'Frecuencia angular', symbol: '\\omega', value: w, unit: 'rad/s' },
        ],
      };
    },
    sim: (v) => ({ k: v.k, m: v.m, x0: 0.3, v0: 0, b: 0, F0: 0, orientation: 'horizontal' }),
    verify: (v) => {
      const T = measuredPeriod(simulate({ k: v.k, m: v.m, x0: 0.3, v0: 0, b: 0, F0: 0 }).crossTimes);
      return T === null ? null : { how: 'Se soltó el bloque desde 0.3 m y se cronometró el tiempo entre dos pasos por el equilibrio en el mismo sentido.', values: { T, f: 1 / T, w: (2 * Math.PI) / T } };
    },
  },
  {
    id: 'spring-hanging',
    topic: 'spring',
    title: 'Constante a partir del estiramiento',
    summary: 'Una masa colgada estira el muelle: k = mg/Δl, y el periodo.',
    statement: (v) => `Al colgar una masa de ${v.m} kg de un muelle, este se estira ${v.d} m (g = ${v.g} m/s²). ¿Cuál es la constante del muelle? Si se le da un pequeño tirón, ¿con qué periodo oscila?`,
    inputs: [M_INPUT, { key: 'd', label: 'Estiramiento', symbol: '\\Delta l', unit: 'm', value: 0.1, min: 1e-6, max: 1e3, step: 0.005 }, G_INPUT],
    presets: G_PRESETS,
    solve: (v) => {
      const k = (v.m * v.g) / v.d, T = 2 * Math.PI * Math.sqrt(v.m / k);
      return {
        steps: [
          { title: 'Equilibrio: la fuerza del muelle iguala al peso', tex: String.raw`k\,\Delta l = m g \;\Rightarrow\; k = \frac{m g}{\Delta l} = \frac{${tn(v.m)}\cdot ${tn(v.g)}}{${tn(v.d)}} = ${tn(k)}\ \mathrm{N/m}` },
          { title: 'Periodo', tex: String.raw`T = 2\pi\sqrt{\frac{m}{k}} = 2\pi\sqrt{\frac{\Delta l}{g}} = ${tn(T)}\ \mathrm{s}`, note: 'La gravedad fija dónde está el equilibrio, pero el periodo es el mismo que en horizontal.' },
        ],
        results: [
          { id: 'k', label: 'Constante elástica', symbol: 'k', value: k, unit: 'N/m' },
          { id: 'T', label: 'Periodo', symbol: 'T', value: T, unit: 's' },
        ],
        impossible: k < 1 || k > 500 ? 'El laboratorio admite constantes entre 1 y 500 N/m.' : undefined,
      };
    },
    sim: (v, s) => ({ k: Math.min(500, Math.max(1, s.results[0]!.value)), m: v.m, g: v.g, orientation: 'vertical', x0: 0.1, v0: 0, b: 0, F0: 0 }),
    verify: (v, s) => {
      if (s.impossible) return null;
      const T = measuredPeriod(simulate({ k: s.results[0]!.value, m: v.m, g: v.g, orientation: 'vertical', x0: 0.1, v0: 0, b: 0, F0: 0 }).crossTimes);
      return T === null ? null : { how: 'Se colgó la masa de un muelle con esa constante, se le dio un tirón de 10 cm y se midió el periodo.', values: { T } };
    },
  },
  {
    id: 'spring-energy',
    topic: 'spring',
    title: 'Energía y velocidad máxima',
    summary: 'De energía elástica a cinética.',
    statement: (v) => `Se estira ${v.A} m un muelle de ${v.k} N/m con un bloque de ${v.m} kg y se suelta. ¿Cuánta energía tiene el oscilador y a qué velocidad pasa el bloque por el equilibrio?`,
    inputs: [{ key: 'A', label: 'Estiramiento inicial (amplitud)', symbol: 'A', unit: 'm', value: 0.2, min: 1e-6, max: 1e3, step: 0.01 }, K_INPUT, M_INPUT],
    solve: (v) => {
      const E = 0.5 * v.k * v.A * v.A, vmax = v.A * Math.sqrt(v.k / v.m);
      return {
        steps: [
          { title: 'Energía elástica inicial (toda la energía)', tex: String.raw`E = \tfrac12 k A^2 = \tfrac12\cdot ${tn(v.k)}\cdot ${tn(v.A)}^2 = ${tn(E)}\ \mathrm{J}` },
          { title: 'En el equilibrio toda es cinética', tex: String.raw`\tfrac12 m v_{max}^2 = E \;\Rightarrow\; v_{max} = A\sqrt{\frac{k}{m}} = ${tn(vmax)}\ \mathrm{m/s}` },
        ],
        results: [
          { id: 'E', label: 'Energía', symbol: 'E', value: E, unit: 'J' },
          { id: 'vmax', label: 'Velocidad máxima', symbol: 'v_{max}', value: vmax, unit: 'm/s' },
        ],
      };
    },
    sim: (v) => ({ k: v.k, m: v.m, x0: v.A, v0: 0, b: 0, F0: 0, orientation: 'horizontal', showVelocity: true }),
    verify: (v) => {
      const s = simulate({ k: v.k, m: v.m, x0: v.A, v0: 0, b: 0, F0: 0 }, 1);
      return { how: 'Se dejó oscilar el bloque una vuelta completa y se registró la mayor velocidad alcanzada.', values: { vmax: s.maxAbsV, E: 0.5 * v.m * s.maxAbsV ** 2 } };
    },
  },
  {
    id: 'spring-dry-friction',
    topic: 'spring',
    title: 'Muelle sobre el suelo con rozamiento',
    summary: 'Rozamiento seco: la amplitud baja lo mismo en cada oscilación y el bloque se para.',
    statement: (v) => `Un bloque de ${v.m} kg unido a un muelle de k = ${v.k} N/m se estira ${v.A} m sobre un suelo horizontal con coeficiente de rozamiento μ = ${v.mu} (g = ${v.g} m/s²) y se suelta. ¿Cuánta amplitud pierde en cada oscilación, cuántas veces se para momentáneamente y dónde se queda quieto al final?`,
    inputs: [
      K_INPUT,
      { ...M_INPUT, value: 1 },
      { key: 'A', label: 'Estiramiento inicial', symbol: 'x_0', unit: 'm', value: 0.4, min: 1e-9, max: 1e3, step: 0.01 },
      { key: 'mu', label: 'Rozamiento con el suelo', symbol: '\\mu', unit: '', value: 0.05, min: 1e-6, max: 100, step: 0.005 },
      G_INPUT,
    ],
    presets: [
      { label: 'Poco rozamiento', values: { k: 20, m: 1, A: 0.4, mu: 0.02 } },
      { label: 'Mucho rozamiento', values: { k: 20, m: 1, A: 0.4, mu: 0.2 } },
      { label: 'Muelle rígido', values: { k: 500, m: 2, A: 0.05, mu: 0.1 } },
    ],
    solve: (v) => {
      const delta = (v.mu * v.m * v.g) / v.k;
      const steps: SolutionStep[] = [
        { title: 'Fuerzas mientras desliza', tex: String.raw`m\ddot x = -k x \mp \mu m g`, note: 'El rozamiento seco tiene módulo constante μmg y cambia de sentido con la velocidad: en cada media oscilación el bloque oscila alrededor de x = ±μmg/k.' },
        { title: 'Desplazamiento del centro', tex: String.raw`\delta = \frac{\mu m g}{k} = \frac{${tn(v.mu)}\cdot ${tn(v.m)}\cdot ${tn(v.g)}}{${tn(v.k)}} = ${tn(delta)}\ \mathrm{m}` },
      ];
      if (v.A <= delta) {
        steps.push({ title: 'No llega a moverse', tex: String.raw`k x_0 = ${tn(v.k * v.A)}\ \mathrm{N} \le \mu m g = ${tn(v.mu * v.m * v.g)}\ \mathrm{N}`, note: 'El rozamiento estático aguanta la fuerza del muelle.' });
        return { steps, results: [{ id: 'dA', label: 'Pérdida de amplitud por oscilación', symbol: '4\\delta', value: 4 * delta, unit: 'm' }, { id: 'n', label: 'Paradas momentáneas', symbol: 'n', value: 0, unit: '' }, { id: 'xf', label: 'Posición final', symbol: 'x_f', value: v.A, unit: 'm' }] };
      }
      const n = Math.ceil((v.A - delta) / (2 * delta) - 1e-12);
      const xf = (n % 2 === 0 ? 1 : -1) * (v.A - 2 * n * delta);
      steps.push(
        { title: 'Pérdida en cada media oscilación', tex: String.raw`|x_{n+1}| = |x_n| - 2\delta \;\Rightarrow\; \text{por oscilación completa: } 4\delta = ${tn(4 * delta)}\ \mathrm{m}`, note: 'A diferencia del amortiguamiento viscoso (que reduce la amplitud en proporción), aquí baja siempre lo mismo: decae en línea recta. El periodo no cambia: 2π√(m/k).' },
        { title: '¿Cuándo se para del todo?', tex: String.raw`\text{Se queda quieto en cuanto } |x| \le \delta:\quad n = \left\lceil \frac{x_0 - \delta}{2\delta} \right\rceil = ${n}` },
        { title: 'Posición final', tex: String.raw`x_f = (-1)^n\,(x_0 - 2n\delta) = ${tn(xf)}\ \mathrm{m}`, note: 'Casi nunca se para justo en el equilibrio: se queda donde el muelle ya no vence al rozamiento estático.' },
      );
      return {
        steps,
        results: [
          { id: 'dA', label: 'Pérdida de amplitud por oscilación', symbol: '4\\delta', value: 4 * delta, unit: 'm' },
          { id: 'n', label: 'Paradas momentáneas', symbol: 'n', value: n, unit: '' },
          { id: 'xf', label: 'Posición final', symbol: 'x_f', value: xf, unit: 'm' },
        ],
      };
    },
    sim: (v) => ({ orientation: 'horizontal', k: v.k, m: v.m, x0: v.A, v0: 0, b: 0, F0: 0, mu: v.mu, g: v.g }),
    verify: (v, s) => {
      const n = s.results.find((r) => r.id === 'n')!.value;
      const raw = { ...springModel.defaults, orientation: 'horizontal', k: v.k, m: v.m, x0: v.A, v0: 0, b: 0, F0: 0, mu: v.mu, g: v.g };
      if (n > 300) {
        // Too many swings to wait for the end: measure the loss in the first oscillation.
        const { s: st } = runModel<SpringParams, SpringState>(springModel, raw, (q) => q.turns.length >= 2, 5_000_000);
        if (st.turns.length < 2) return null;
        return { how: 'Se soltó el bloque en el laboratorio con rozamiento seco y se midieron sus dos primeros puntos de parada (son demasiadas oscilaciones para esperar al final).', values: { dA: 2 * (Math.abs(st.turns[0]!) - Math.abs(st.turns[1]!)) } };
      }
      const { s: st } = runModel<SpringParams, SpringState>(springModel, raw, () => false, 5_000_000);
      if (!st.stuck) return null;
      const values: Record<string, number> = { n: st.turns.length, xf: st.y[0]! };
      if (st.turns.length >= 2) values.dA = 2 * (Math.abs(st.turns[0]!) - Math.abs(st.turns[1]!));
      return { how: 'Se soltó el bloque en el laboratorio con rozamiento seco y se registraron los puntos donde se para momentáneamente hasta que se queda quieto.', values };
    },
  },
];

const course: Course = {
  id: 'muelles',
  labId: 'spring',
  title: 'Muelles y oscilaciones',
  description: 'La ley de Hooke, el movimiento armónico simple y por qué los puentes pueden entrar en resonancia.',
  lessons: [
    {
      id: 'ley-de-hooke',
      title: 'La ley de Hooke',
      summary: 'Fuerza proporcional al estiramiento y periodo del muelle.',
      minutes: 6,
      steps: [
        {
          kind: 'read',
          title: 'Cuanto más estiras, más tira',
          body: 'Un muelle ejerce una fuerza proporcional a lo que se estira o se comprime, y en sentido contrario. Por eso el bloque oscila: el muelle siempre tira hacia el equilibrio, y el bloque se pasa por inercia.',
          tex: String.raw`F = -k\,x \qquad T = 2\pi\sqrt{\frac{m}{k}}`,
        },
        {
          kind: 'predict',
          title: 'Predice el periodo',
          body: 'Un bloque de 0.5 kg en un muelle de 20 N/m.',
          question: '¿Cuántos segundos dura una oscilación?',
          unit: 's',
          answer: (p) => 2 * Math.PI * Math.sqrt(p.m / p.k),
          tolerance: 0.03,
          measure: (ctx) => measuredPeriod(ctx.state.crossTimes ?? []),
          explain: 'T = 2π√(0.5/20) = 2π·0.158 ≈ 0.99 s.',
          setup: { k: 20, m: 0.5, x0: 0.3, v0: 0, b: 0, F0: 0, orientation: 'horizontal' },
          controls: [],
        },
        fromExperiment(model, 'mass-period', ['m']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'Llevas el mismo muelle con la misma masa a la Luna. Su periodo…',
          options: ['Aumenta', 'No cambia', 'Disminuye'],
          correct: 1,
          explain: 'T = 2π√(m/k) no contiene g. Un péndulo sí cambiaría; un muelle no.',
        },
      ],
    },
    {
      id: 'energia-del-muelle',
      title: 'La energía va y viene',
      summary: 'Energía elástica y cinética en el MAS.',
      minutes: 6,
      steps: [
        {
          kind: 'read',
          title: 'Un intercambio continuo',
          body: 'En los extremos el bloque se para y toda la energía está guardada en el muelle (½kx²). Al pasar por el equilibrio el muelle no está deformado y toda la energía es cinética (½mv²). Sin rozamiento la suma no cambia.',
          tex: String.raw`\tfrac12 k A^2 = \tfrac12 m v_{max}^2 \;\Rightarrow\; v_{max} = A\sqrt{k/m}`,
        },
        {
          kind: 'predict',
          title: 'Predice la velocidad máxima',
          body: 'Muelle de 20 N/m, bloque de 1 kg, estirado 0.3 m y soltado.',
          question: '¿Con qué velocidad pasa por el equilibrio?',
          unit: 'm/s',
          answer: (p) => Math.abs(p.x0) * Math.sqrt(p.k / p.m),
          tolerance: 0.03,
          measure: (ctx) => (ctx.state.t >= Math.PI * Math.sqrt(ctx.params.m / ctx.params.k) ? ctx.state.maxAbsV : null),
          explain: 'v = 0.3·√(20/1) ≈ 1.34 m/s.',
          setup: { k: 20, m: 1, x0: 0.3, v0: 0, b: 0, F0: 0, orientation: 'horizontal' },
          controls: [],
        },
        fromExperiment(model, 'amplitude', ['x0']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'Si duplicas la amplitud, la energía del oscilador…',
          options: ['Se duplica', 'Se cuadruplica', 'No cambia'],
          correct: 1,
          explain: 'E = ½kA²: depende del cuadrado de la amplitud.',
        },
      ],
    },
    {
      id: 'resonancia',
      title: 'Amortiguamiento y resonancia',
      summary: 'Frenar sin oscilar y empujar al ritmo justo.',
      minutes: 8,
      steps: [
        {
          kind: 'read',
          title: 'Rozamiento y empujones',
          body: 'Con una fuerza de rozamiento proporcional a la velocidad, las oscilaciones se apagan. Si en cambio empujas periódicamente, la amplitud depende del ritmo: es enorme cuando coincide con la frecuencia natural ω₀ = √(k/m).',
        },
        fromExperiment(model, 'critical', ['b']),
        fromExperiment(model, 'resonance', ['wd']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'Para que un columpio suba cada vez más, ¿cuándo hay que empujarlo?',
          options: ['Muy rápido, varias veces por oscilación', 'Una vez por oscilación, al ritmo del columpio', 'Da igual'],
          correct: 1,
          explain: 'Empujando a su frecuencia natural cada empujón suma energía: resonancia.',
        },
      ],
    },
  ],
};

export const springTopic: TopicModule = {
  topic: { id: 'spring', title: 'Muelles y MAS', blurb: 'Ley de Hooke, periodo, energía, amortiguamiento y resonancia.' },
  model,
  problems,
  course,
};
