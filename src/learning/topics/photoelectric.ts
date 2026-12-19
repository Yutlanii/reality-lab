import { formatNumber } from '../../utilities/format';
/** Photoelectric effect: Resolver problems and the Academia course. */
import type { AnyModel } from '../../simulations/core/types';
import { HC_EV_NM, METALS, photoModel, workFunction, type KnownMetal, type PhotoParams, type PhotoState } from '../../simulations/photoelectric/model';
import { tn, type Problem, type ProblemInput } from '../problem-kit';
import { fromExperiment, type Course } from '../course-kit';
import type { TopicModule } from './index';

const model = photoModel as AnyModel;
const H_EVS = 4.135667696e-15;

function simulate(patch: Partial<PhotoParams>, until?: (s: PhotoState) => boolean): { s: PhotoState; p: PhotoParams } {
  const { params: p } = photoModel.validate({ ...photoModel.defaults, ...patch });
  const s = photoModel.createState(p);
  while (!s.done && !(until?.(s) ?? false)) photoModel.step(s, p, photoModel.dt(p));
  return { s, p };
}
/** The lab's plate for a work function: a named metal if it matches, otherwise a custom one. */
const plateFor = (phi: number): Pick<PhotoParams, 'metal' | 'phi'> => {
  const known = (Object.keys(METALS) as KnownMetal[]).find((k) => Math.abs(METALS[k].phi - phi) < 1e-6);
  return known ? { metal: known, phi: METALS[known].phi } : { metal: 'custom', phi };
};

const PHI_IN: ProblemInput = { key: 'phi', label: 'Función de trabajo del metal', symbol: '\\varphi', unit: 'eV', value: 2.28, min: 0.1, max: 20, step: 0.01 };

const problems: Problem[] = [
  {
    id: 'photon-kmax',
    topic: 'photoelectric',
    title: 'Energía de los fotoelectrones',
    summary: 'E = hc/λ, K_max = E − φ y potencial de frenado.',
    statement: (v) => `Se ilumina un metal con función de trabajo ${v.phi} eV con luz de ${v.lam} nm. ¿Qué energía tiene cada fotón? ¿Con qué energía cinética máxima salen los electrones? ¿Qué tensión hace falta para frenarlos?`,
    inputs: [{ key: 'lam', label: 'Longitud de onda', symbol: '\\lambda', unit: 'nm', value: 400, min: 10, max: 1e7, step: 1 }, PHI_IN],
    presets: [{ label: 'Violeta sobre sodio', values: { lam: 400, phi: 2.28 } }, { label: 'UV sobre zinc', values: { lam: 200, phi: 4.33 } }, { label: 'Verde sobre cesio', values: { lam: 520, phi: 2.14 } }],
    solve: (v) => {
      const E = HC_EV_NM / v.lam, K = E - v.phi;
      const steps = [
        { title: 'Energía de un fotón', tex: String.raw`E = \frac{hc}{\lambda} = \frac{1240\ \mathrm{eV\,nm}}{${tn(v.lam)}\ \mathrm{nm}} = ${tn(E)}\ \mathrm{eV}`, note: 'hc = 6.626·10⁻³⁴ · 3·10⁸ J·m = 1240 eV·nm.' },
        { title: 'Ecuación de Einstein', tex: String.raw`K_{max} = E - \varphi = ${tn(E)} - ${tn(v.phi)} = ${tn(K)}\ \mathrm{eV}` },
      ];
      if (K <= 0) return { steps, results: [{ id: 'E', label: 'Energía del fotón', symbol: 'E', value: E, unit: 'eV' }], impossible: 'El fotón no tiene energía suficiente: no sale ningún electrón (K_max sería negativa).' };
      steps.push({ title: 'Potencial de frenado', tex: String.raw`eV_0 = K_{max} \;\Rightarrow\; V_0 = ${tn(K)}\ \mathrm{V}`, note: 'Un electronvoltio es la energía que gana un electrón al atravesar 1 V.' });
      return { steps, results: [
        { id: 'E', label: 'Energía del fotón', symbol: 'E', value: E, unit: 'eV' },
        { id: 'K', label: 'Energía cinética máxima', symbol: 'K_{max}', value: K, unit: 'eV' },
        { id: 'V0', label: 'Potencial de frenado', symbol: 'V_0', value: K, unit: 'V' },
      ] };
    },
    sim: (v) => ({ ...plateFor(v.phi), lambda: v.lam, power: 40, V: 0 }),
    verify: (v) => {
      const { s } = simulate({ ...plateFor(v.phi), lambda: v.lam, power: 40, V: 0, seed: 1 });
      if (s.emitted === 0) return { how: 'El laboratorio iluminó la placa: no salió ningún electrón.', values: {} as Record<string, number> };
      return { how: `El laboratorio arrancó ${s.emitted} electrones; el más rápido salió con ${formatNumber(s.fastest)} eV (los demás, con menos).`, values: { K: s.fastest, V0: s.fastest } };
    },
  },
  {
    id: 'photo-threshold',
    topic: 'photoelectric',
    title: 'Umbral fotoeléctrico',
    summary: 'Frecuencia y longitud de onda mínimas.',
    statement: (v) => `Un metal tiene una función de trabajo de ${v.phi} eV. ¿Cuál es la frecuencia mínima de la luz que arranca electrones? ¿Y la longitud de onda máxima?`,
    inputs: [PHI_IN],
    presets: [{ label: 'Cesio', values: { phi: 2.14 } }, { label: 'Zinc', values: { phi: 4.33 } }, { label: 'Platino', values: { phi: 5.65 } }],
    solve: (v) => {
      const f0 = v.phi / H_EVS, l0 = HC_EV_NM / v.phi;
      return {
        steps: [
          { title: 'El fotón debe aportar al menos φ', tex: String.raw`hf_0 = \varphi \;\Rightarrow\; f_0 = \frac{\varphi}{h} = \frac{${tn(v.phi)}\ \mathrm{eV}}{4.136\times10^{-15}\ \mathrm{eV\,s}} = ${tn(f0)}\ \mathrm{Hz}` },
          { title: 'Longitud de onda umbral', tex: String.raw`\lambda_0 = \frac{c}{f_0} = \frac{hc}{\varphi} = \frac{1240}{${tn(v.phi)}} = ${tn(l0)}\ \mathrm{nm}`, note: 'Con luz de longitud de onda mayor no sale ningún electrón.' },
        ],
        results: [
          { id: 'f0', label: 'Frecuencia umbral', symbol: 'f_0', value: f0, unit: 'Hz' },
          { id: 'l0', label: 'Longitud de onda umbral', symbol: '\\lambda_0', value: l0, unit: 'nm' },
        ],
      };
    },
    sim: (v) => ({ ...plateFor(v.phi), lambda: Number((0.98 * HC_EV_NM / v.phi).toPrecision(4)), power: 20, V: 1 }),
    verify: (v) => {
      const plate = plateFor(v.phi);
      // Bisection on the wavelength: does the plate emit electrons?
      const emits = (l: number) => simulate({ ...plate, lambda: l, power: 40, V: 1 }, (s) => s.emitted > 0 || s.t > 50).s.emitted > 0;
      let lo = Math.max(10, HC_EV_NM / v.phi / 2), hi = Math.min(1e7, (2 * HC_EV_NM) / v.phi);
      if (!emits(lo) || emits(hi)) return null;
      for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (emits(mid)) lo = mid; else hi = mid; }
      return { how: `El laboratorio probó luz de distintas longitudes de onda (búsqueda por bisección): emite electrones hasta ${formatNumber(lo, 5)} nm y no a partir de ahí.`, values: { l0: lo, f0: (HC_EV_NM / lo) / H_EVS } };
    },
  },
];

const course: Course = {
  id: 'fotones',
  labId: 'photoelectric',
  title: 'La luz son partículas',
  description: 'El efecto fotoeléctrico y el nacimiento de la física cuántica.',
  lessons: [
    {
      id: 'fotoelectrico',
      title: 'El efecto fotoeléctrico',
      summary: 'Fotones, umbral y la ecuación de Einstein.',
      minutes: 10,
      steps: [
        {
          kind: 'read',
          title: 'Paquetes de luz',
          body: 'Si la luz fuera solo una onda, cualquier color debería acabar arrancando electrones si es lo bastante intensa. No es así: la luz roja no lo consigue nunca. Einstein explicó que la luz llega en fotones de energía E = hf, y cada fotón arranca como mucho un electrón.',
          tex: String.raw`E = hf = \frac{hc}{\lambda} \qquad K_{max} = hf - \varphi`,
        },
        fromExperiment(model, 'threshold', ['lambda']),
        {
          kind: 'predict',
          title: 'Predice la energía',
          body: 'Luz violeta de 400 nm sobre sodio (φ = 2.28 eV).',
          question: '¿Cuál es la energía cinética máxima de los electrones, en eV?',
          unit: 'eV',
          answer: (p: PhotoParams) => HC_EV_NM / p.lambda - workFunction(p),
          tolerance: 0.03,
          measure: (ctx) => (ctx.state.done && ctx.state.emitted > 0 ? ctx.state.fastest : null),
          explain: 'E = 1240/400 = 3.10 eV; K_max = 3.10 − 2.28 = 0.82 eV. El laboratorio muestra el electrón más rápido que ha salido.',
          setup: { metal: 'sodium', lambda: 400, power: 40, V: 0 },
          controls: [],
        },
        fromExperiment(model, 'intensity', ['power']),
        fromExperiment(model, 'stopping', ['V']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'Las placas solares funcionan con un efecto parecido. ¿Qué luz aprovechan mejor por fotón?',
          options: ['La azul/violeta, de fotones más energéticos', 'La roja, porque es más intensa', 'Todas igual'],
          correct: 0,
          explain: 'Cada fotón aporta hf: los de mayor frecuencia llevan más energía (aunque la que sobra por encima del umbral acaba como calor).',
        },
      ],
    },
  ],
};

export const photoTopic: TopicModule = {
  topic: { id: 'photoelectric', title: 'Efecto fotoeléctrico', blurb: 'Fotones, función de trabajo, umbral y potencial de frenado.' },
  model,
  problems,
  course,
};
