import { formatNumber } from '../../utilities/format';
/** Special relativity: Resolver problems and the Academia course. */
import type { AnyModel } from '../../simulations/core/types';
import { C_KM_US, MUONS, MUON_TAU, relativityModel, type RelParams, type RelState } from '../../simulations/relativity/model';
import { tn, type Problem, type ProblemInput } from '../problem-kit';
import { fromExperiment, type Course } from '../course-kit';
import type { TopicModule } from './index';

const model = relativityModel as AnyModel;

function simulate(patch: Partial<RelParams>, until?: (s: RelState) => boolean): { s: RelState; p: RelParams } {
  const { params: p } = relativityModel.validate({ ...relativityModel.defaults, ...patch });
  const s = relativityModel.createState(p);
  while (!s.done && !(until?.(s) ?? false)) relativityModel.step(s, p, relativityModel.dt(p));
  return { s, p };
}
const gammaOf = (vc: number) => 1 / Math.sqrt(1 - (vc / 100) ** 2);
const gTex = (vc: number) => String.raw`\gamma = \frac{1}{\sqrt{1 - ${tn(vc / 100)}^2}} = ${tn(gammaOf(vc))}`;

const V_IN: ProblemInput = { key: 'vc', label: 'Velocidad', symbol: 'v', unit: '% c', value: 80, min: 1e-6, max: 99.9999, step: 0.01 };

const problems: Problem[] = [
  {
    id: 'twin-trip',
    topic: 'relativity',
    title: 'Viaje de ida y vuelta',
    summary: 'Cuánto envejece el viajero y cuánto su gemelo.',
    statement: (v) => `Una nave viaja a una estrella situada a ${v.Dly} años luz al ${v.vc} % de la velocidad de la luz y vuelve. ¿Cuánto dura el viaje para la Tierra? ¿Cuánto envejecen los tripulantes?`,
    inputs: [{ key: 'Dly', label: 'Distancia a la estrella', symbol: 'D', unit: 'años luz', value: 4.37, min: 1e-6, max: 1e10, step: 0.01 }, V_IN],
    presets: [{ label: 'Alfa Centauri al 80 %', values: { Dly: 4.37, vc: 80 } }, { label: 'γ = 2', values: { Dly: 10, vc: 86.6 } }],
    solve: (v) => {
      const t = (2 * v.Dly) / (v.vc / 100), g = gammaOf(v.vc);
      return {
        steps: [
          { title: 'Tiempo en la Tierra', tex: String.raw`t = \frac{2D}{v} = \frac{2\cdot ${tn(v.Dly)}\ \mathrm{a.l.}}{${tn(v.vc / 100)}\,c} = ${tn(t)}\ \text{años}`, note: 'Un año luz es lo que recorre la luz en un año.' },
          { title: 'Factor de Lorentz', tex: gTex(v.vc) },
          { title: 'Reloj de la nave', tex: String.raw`\tau = \frac{t}{\gamma} = ${tn(t / g)}\ \text{años}`, note: `El viajero vuelve ${tn(t - t / g)} años más joven que su gemelo.` },
        ],
        results: [
          { id: 't', label: 'Duración para la Tierra', symbol: 't', value: t, unit: 'años' },
          { id: 'tau', label: 'Duración para la nave', symbol: '\\tau', value: t / g, unit: 'años' },
        ],
      };
    },
    sim: (v) => ({ scenario: 'trip', D: v.Dly, v: v.vc }),
    verify: (v) => {
      const { s } = simulate({ scenario: 'trip', D: v.Dly, v: v.vc });
      return { how: 'El laboratorio hizo el viaje con los dos relojes en marcha (el de la nave avanza dτ = dt/γ).', values: { t: s.t, tau: s.tau } };
    },
  },
  {
    id: 'length-contraction',
    topic: 'relativity',
    title: 'Contracción de longitudes',
    summary: 'La distancia que mide la tripulación.',
    statement: (v) => `Una estrella está a ${v.Dly} años luz de la Tierra. ¿Qué distancia mide hasta ella la tripulación de una nave que viaja al ${v.vc} % de c?`,
    inputs: [{ key: 'Dly', label: 'Distancia (medida desde la Tierra)', symbol: 'L_0', unit: 'años luz', value: 10, min: 1e-6, max: 1e10, step: 0.01 }, { ...V_IN, value: 95 }],
    solve: (v) => {
      const g = gammaOf(v.vc);
      return {
        steps: [
          { title: 'Factor de Lorentz', tex: gTex(v.vc) },
          { title: 'Longitud contraída', tex: String.raw`L = \frac{L_0}{\gamma} = \frac{${tn(v.Dly)}}{${tn(g)}} = ${tn(v.Dly / g)}\ \text{años luz}`, note: 'Solo se contrae la distancia en la dirección del movimiento.' },
        ],
        results: [{ id: 'L', label: 'Distancia para la tripulación', symbol: 'L', value: v.Dly / g, unit: 'años luz' }],
      };
    },
    sim: (v) => ({ scenario: 'trip', D: v.Dly, v: v.vc }),
    verify: (v) => {
      // The crew measures the distance as (their speed) × (their own travel time to the star).
      const { s, p } = simulate({ scenario: 'trip', D: v.Dly, v: v.vc }, (st) => st.back || st.done);
      const half = (2 * p.D) / (p.v / 100) / 2;
      const tauHalf = s.tau - (s.t - half) / gammaOf(p.v);
      return { how: `La tripulación llegó a la estrella cuando su reloj marcaba ${formatNumber(tauHalf, 5)} años; a ${p.v} % de c eso equivale a recorrer v·τ.`, values: { L: (p.v / 100) * tauHalf } };
    },
  },
  {
    id: 'muon-survival',
    topic: 'relativity',
    title: 'Muones atmosféricos',
    summary: 'Tiempo propio durante la caída y fracción que llega al suelo.',
    statement: (v) => `Se crean muones a ${v.hkm} km de altura que bajan al ${v.vc} % de c. Su vida media en reposo es 2.197 µs. ¿Cuánto tiempo pasa para ellos durante la caída? ¿Qué fracción llega al suelo?`,
    inputs: [{ key: 'hkm', label: 'Altura', symbol: 'h', unit: 'km', value: 15, min: 1e-3, max: 1e3, step: 0.5 }, { ...V_IN, value: 99.8 }],
    solve: (v) => {
      const t = v.hkm / ((v.vc / 100) * C_KM_US), g = gammaOf(v.vc), tau = t / g;
      return {
        steps: [
          { title: 'Tiempo de caída (Tierra)', tex: String.raw`t = \frac{h}{v} = \frac{${tn(v.hkm)}\ \mathrm{km}}{${tn(v.vc / 100)}\cdot 0.2998\ \mathrm{km/\mu s}} = ${tn(t)}\ \mathrm{\mu s}` },
          { title: 'Tiempo propio del muon', tex: String.raw`${gTex(v.vc)} \qquad \tau = \frac{t}{\gamma} = ${tn(tau)}\ \mathrm{\mu s}` },
          { title: 'Desintegración', tex: String.raw`\frac{N}{N_0} = e^{-\tau/\tau_0} = e^{-${tn(tau)}/2.197} = ${tn(Math.exp(-tau / MUON_TAU))}`, note: `Sin relatividad sería e^{-${tn(t)}/2.197} = ${tn(Math.exp(-t / MUON_TAU))}.` },
        ],
        results: [
          { id: 'tau', label: 'Tiempo propio de la caída', symbol: '\\tau', value: tau, unit: 'µs' },
          { id: 'frac', label: 'Fracción que llega', symbol: 'N/N_0', value: Math.exp(-tau / MUON_TAU), unit: '' },
        ],
      };
    },
    sim: (v) => ({ scenario: 'muons', h: v.hkm, v: v.vc }),
    verify: (v) => {
      const { s } = simulate({ scenario: 'muons', h: v.hkm, v: v.vc });
      return { how: `El laboratorio dejó caer ${MUONS} muones con vidas aleatorias: el reloj de los muones marcó ${formatNumber(s.tau, 5)} µs y llegaron ${s.alive} (${((s.alive / MUONS) * 100).toFixed(1)} %, con el ruido estadístico de ${MUONS} partículas).`, values: { tau: s.tau } };
    },
  },
];

const course: Course = {
  id: 'relatividad',
  labId: 'relativity',
  title: 'Relatividad especial',
  description: 'Qué le pasa al tiempo y al espacio cerca de la velocidad de la luz.',
  lessons: [
    {
      id: 'tiempo',
      title: 'El tiempo es relativo',
      summary: 'Factor de Lorentz, gemelos y muones.',
      minutes: 10,
      steps: [
        {
          kind: 'read',
          title: 'La luz manda',
          body: 'La velocidad de la luz es la misma para todos los observadores. Para que eso sea posible, un reloj en movimiento tiene que ir más despacio visto desde fuera, en un factor γ que solo se nota cerca de c.',
          tex: String.raw`\gamma = \frac{1}{\sqrt{1 - v^2/c^2}} \qquad \Delta\tau = \frac{\Delta t}{\gamma}`,
        },
        {
          kind: 'predict',
          title: 'Predice el reloj de la nave',
          body: 'Viaje de ida y vuelta a 4 años luz al 80 % de c: en la Tierra pasan 10 años.',
          question: '¿Cuántos años marcará el reloj de la nave al volver?',
          unit: 'años',
          answer: (p: RelParams) => ((2 * p.D) / (p.v / 100)) * Math.sqrt(1 - (p.v / 100) ** 2),
          tolerance: 0.02,
          measure: (ctx) => (ctx.state.done ? ctx.state.tau : null),
          explain: 'γ = 1/√(1 − 0.64) = 1/0.6 = 1.667 → τ = 10 / 1.667 = 6 años.',
          setup: { scenario: 'trip', v: 80, D: 4 },
          controls: [],
        },
        fromExperiment(model, 'twin', ['v']),
        fromExperiment(model, 'muons', ['v']),
        fromExperiment(model, 'contraction', ['v']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'Los satélites GPS llevan relojes atómicos que se mueven a 14 000 km/h. ¿Por qué hay que corregirlos?',
          options: ['Porque la relatividad hace que marquen un tiempo distinto que en tierra', 'Porque el espacio está frío', 'No hace falta corregirlos'],
          correct: 0,
          explain: 'Su velocidad los retrasa unos 7 µs al día (y la gravedad más débil los adelanta unos 45 µs). Sin corregirlo, el GPS acumularía errores de kilómetros cada día.',
        },
      ],
    },
  ],
};

export const relativityTopic: TopicModule = {
  topic: { id: 'relativity', title: 'Relatividad', blurb: 'Dilatación del tiempo, contracción de longitudes, gemelos y muones.' },
  model,
  problems,
  course,
};
