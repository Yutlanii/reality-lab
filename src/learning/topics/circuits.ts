import { formatNumber } from '../../utilities/format';
/** DC circuits: Resolver problems and the Academia course. */
import type { AnyModel } from '../../simulations/core/types';
import { capacitorVoltage, circuitModel, currents, type CircuitParams, type CircuitState } from '../../simulations/circuits/model';
import { tn, type Problem, type ProblemInput } from '../problem-kit';
import { fromExperiment, type Course } from '../course-kit';
import type { TopicModule } from './index';

const model = circuitModel as AnyModel;

/** Advance the circuit exactly to time `t` (the RC update is exact for any step). */
function simulateTo(patch: Partial<CircuitParams>, t: number): { s: CircuitState; p: CircuitParams } {
  const { params: p } = circuitModel.validate({ ...circuitModel.defaults, ...patch });
  const s = circuitModel.createState(p);
  const dt = circuitModel.dt(p);
  while (s.t < t - 1e-15 && !s.done) circuitModel.step(s, p, Math.min(dt, t - s.t));
  return { s, p };
}

const V_IN: ProblemInput = { key: 'V', label: 'Tensión de la pila', symbol: 'V', unit: 'V', value: 9, min: 1e-6, max: 1e6, step: 0.5 };
const R1_IN: ProblemInput = { key: 'R1', label: 'Resistencia R₁', symbol: 'R_1', unit: 'Ω', value: 300, min: 1e-6, max: 1e12, step: 1 };
const R2_IN: ProblemInput = { key: 'R2', label: 'Resistencia R₂', symbol: 'R_2', unit: 'Ω', value: 600, min: 1e-6, max: 1e12, step: 1 };
const C_IN: ProblemInput = { key: 'C', label: 'Capacidad', symbol: 'C', unit: 'µF', value: 1000, min: 1e-6, max: 1e9, step: 1 };
const mA = (I: number) => I * 1000;

const problems: Problem[] = [
  {
    id: 'ohm-series',
    topic: 'circuits',
    title: 'Resistencias en serie',
    summary: 'Resistencia equivalente, corriente y tensión en cada resistencia.',
    statement: (v) => `Una pila de ${v.V} V alimenta dos resistencias en serie de ${v.R1} Ω y ${v.R2} Ω. Calcula la resistencia equivalente, la corriente y la tensión en cada resistencia.`,
    inputs: [V_IN, R1_IN, R2_IN],
    presets: [{ label: 'Iguales', values: { R1: 100, R2: 100 } }, { label: 'Muy distintas', values: { R1: 10, R2: 10000 } }],
    solve: (v) => {
      const R = v.R1 + v.R2, I = v.V / R;
      return {
        steps: [
          { title: 'En serie las resistencias se suman', tex: String.raw`R_{eq} = R_1 + R_2 = ${tn(v.R1)} + ${tn(v.R2)} = ${tn(R)}\ \Omega` },
          { title: 'Ley de Ohm para todo el circuito', tex: String.raw`I = \frac{V}{R_{eq}} = \frac{${tn(v.V)}}{${tn(R)}} = ${tn(I)}\ \mathrm{A} = ${tn(mA(I))}\ \mathrm{mA}`, note: 'La misma corriente atraviesa las dos resistencias.' },
          { title: 'Tensión en cada resistencia', tex: String.raw`V_1 = I R_1 = ${tn(I * v.R1)}\ \mathrm{V} \qquad V_2 = I R_2 = ${tn(I * v.R2)}\ \mathrm{V}`, note: 'Suman la tensión de la pila.' },
        ],
        results: [
          { id: 'R', label: 'Resistencia equivalente', symbol: 'R_{eq}', value: R, unit: 'Ω' },
          { id: 'I', label: 'Corriente', symbol: 'I', value: mA(I), unit: 'mA' },
          { id: 'V1', label: 'Tensión en R₁', symbol: 'V_1', value: I * v.R1, unit: 'V' },
          { id: 'V2', label: 'Tensión en R₂', symbol: 'V_2', value: I * v.R2, unit: 'V' },
        ],
      };
    },
    sim: (v) => ({ circuit: 'series', V: v.V, R1: v.R1, R2: v.R2 }),
    verify: (v) => {
      const { s, p } = simulateTo({ circuit: 'series', V: v.V, R1: v.R1, R2: v.R2 }, 0.1);
      const [I] = currents(p, s);
      return { how: 'El laboratorio de circuitos resolvió el circuito en serie (medida de la corriente y las caídas de tensión).', values: { I: mA(I), V1: I * v.R1, V2: I * v.R2, R: v.V / I } };
    },
  },
  {
    id: 'ohm-parallel',
    topic: 'circuits',
    title: 'Resistencias en paralelo',
    summary: 'Corriente por cada rama y corriente total.',
    statement: (v) => `Una pila de ${v.V} V alimenta dos resistencias en paralelo de ${v.R1} Ω y ${v.R2} Ω. ¿Cuál es la resistencia equivalente? ¿Qué corriente pasa por cada una y cuánta da la pila?`,
    inputs: [{ ...V_IN, value: 12 }, { ...R1_IN, value: 100 }, { ...R2_IN, value: 300 }],
    presets: [{ label: 'Iguales', values: { R1: 100, R2: 100 } }],
    solve: (v) => {
      const R = (v.R1 * v.R2) / (v.R1 + v.R2), I1 = v.V / v.R1, I2 = v.V / v.R2;
      return {
        steps: [
          { title: 'En paralelo la tensión es la misma', tex: String.raw`V_1 = V_2 = V = ${tn(v.V)}\ \mathrm{V}` },
          { title: 'Corriente por cada rama', tex: String.raw`I_1 = \frac{V}{R_1} = ${tn(mA(I1))}\ \mathrm{mA} \qquad I_2 = \frac{V}{R_2} = ${tn(mA(I2))}\ \mathrm{mA}` },
          { title: 'Corriente total (se suman)', tex: String.raw`I = I_1 + I_2 = ${tn(mA(I1 + I2))}\ \mathrm{mA}` },
          { title: 'Resistencia equivalente', tex: String.raw`\frac{1}{R_{eq}} = \frac{1}{R_1} + \frac{1}{R_2} \;\Rightarrow\; R_{eq} = \frac{R_1 R_2}{R_1 + R_2} = ${tn(R)}\ \Omega`, note: 'Siempre menor que la menor de las dos.' },
        ],
        results: [
          { id: 'R', label: 'Resistencia equivalente', symbol: 'R_{eq}', value: R, unit: 'Ω' },
          { id: 'I1', label: 'Corriente por R₁', symbol: 'I_1', value: mA(I1), unit: 'mA' },
          { id: 'I2', label: 'Corriente por R₂', symbol: 'I_2', value: mA(I2), unit: 'mA' },
          { id: 'I', label: 'Corriente total', symbol: 'I', value: mA(I1 + I2), unit: 'mA' },
        ],
      };
    },
    sim: (v) => ({ circuit: 'parallel', V: v.V, R1: v.R1, R2: v.R2 }),
    verify: (v) => {
      const { s, p } = simulateTo({ circuit: 'parallel', V: v.V, R1: v.R1, R2: v.R2 }, 0.1);
      const [I1, I2] = currents(p, s);
      return { how: 'El laboratorio resolvió el circuito en paralelo y midió la corriente de cada rama.', values: { I1: mA(I1), I2: mA(I2), I: mA(I1 + I2), R: v.V / (I1 + I2) } };
    },
  },
  {
    id: 'rc-charge',
    topic: 'circuits',
    title: 'Carga de un condensador',
    summary: 'Constante de tiempo, tensión y corriente en un instante.',
    statement: (v) => `Un condensador de ${v.C} µF descargado se conecta a una pila de ${v.V} V a través de una resistencia de ${v.R1} Ω. Calcula la constante de tiempo, la tensión del condensador y la corriente al cabo de ${v.t} s.`,
    inputs: [{ ...V_IN }, { ...R1_IN, value: 1000 }, C_IN, { key: 't', label: 'Instante', symbol: 't', unit: 's', value: 2, min: 0, max: 1e15, step: 0.01 }],
    solve: (v) => {
      const tau = v.R1 * v.C * 1e-6;
      const x = Math.exp(-v.t / tau);
      const Vc = v.V * (1 - x), I = (v.V / v.R1) * x;
      return {
        steps: [
          { title: 'Constante de tiempo', tex: String.raw`\tau = RC = ${tn(v.R1)}\ \Omega \cdot ${tn(v.C * 1e-6)}\ \mathrm{F} = ${tn(tau)}\ \mathrm{s}`, note: 'Pasa los microfaradios a faradios: 1 µF = 10⁻⁶ F.' },
          { title: 'Tensión del condensador', tex: String.raw`V_C = V\left(1 - e^{-t/\tau}\right) = ${tn(v.V)}\left(1 - e^{-${tn(v.t)}/${tn(tau)}}\right) = ${tn(Vc)}\ \mathrm{V}` },
          { title: 'Corriente', tex: String.raw`I = \frac{V}{R} e^{-t/\tau} = ${tn(mA(I))}\ \mathrm{mA}`, note: 'La tensión que no tiene el condensador está en la resistencia: V − V_C = I·R.' },
        ],
        results: [
          { id: 'tau', label: 'Constante de tiempo', symbol: '\\tau', value: tau, unit: 's' },
          { id: 'Vc', label: 'Tensión del condensador', symbol: 'V_C', value: Vc, unit: 'V' },
          { id: 'I', label: 'Corriente', symbol: 'I', value: mA(I), unit: 'mA' },
        ],
      };
    },
    sim: (v) => ({ circuit: 'rc', phase: 'charge', V: v.V, R1: v.R1, C: v.C }),
    verify: (v) => {
      const tau = v.R1 * v.C * 1e-6;
      if (v.t > 8 * tau) {
        return { how: `t es mayor que 8τ: el condensador está cargado (la simulación se detiene ahí, con V_C = ${formatNumber(v.V * (1 - Math.exp(-8)))} V).`, values: { Vc: v.V * (1 - Math.exp(-8)) } };
      }
      const { s, p } = simulateTo({ circuit: 'rc', phase: 'charge', V: v.V, R1: v.R1, C: v.C }, v.t);
      return { how: `Se cargó el condensador en el laboratorio hasta t = ${v.t} s y se midieron V_C y la corriente.`, values: { Vc: capacitorVoltage(p, s), I: mA(currents(p, s)[0]), ...(s.t63 !== null ? { tau: s.t63 } : {}) } };
    },
  },
  {
    id: 'rc-time',
    topic: 'circuits',
    title: 'Tiempo para alcanzar una carga',
    summary: 'Despejar t con logaritmos.',
    statement: (v) => `Un condensador de ${v.C} µF se carga a través de una resistencia de ${v.R1} Ω. ¿Cuánto tarda en alcanzar el ${v.frac} % de la tensión de la pila?`,
    inputs: [{ ...R1_IN, value: 1000 }, C_IN, { key: 'frac', label: 'Porcentaje de carga', symbol: '\\%', unit: '%', value: 90, min: 0.01, max: 99.9, step: 0.1 }],
    solve: (v) => {
      const tau = v.R1 * v.C * 1e-6, f = v.frac / 100, t = -tau * Math.log(1 - f);
      return {
        steps: [
          { title: 'Constante de tiempo', tex: String.raw`\tau = RC = ${tn(tau)}\ \mathrm{s}` },
          { title: 'Condición', tex: String.raw`\frac{V_C}{V} = 1 - e^{-t/\tau} = ${tn(f)} \;\Rightarrow\; e^{-t/\tau} = ${tn(1 - f)}` },
          { title: 'Toma logaritmos', tex: String.raw`t = -\tau \ln(1 - ${tn(f)}) = ${tn(tau)}\cdot ${tn(-Math.log(1 - f))} = ${tn(t)}\ \mathrm{s}`, note: 'No depende de la tensión de la pila.' },
        ],
        results: [{ id: 't', label: 'Tiempo', symbol: 't', value: t, unit: 's' }],
      };
    },
    sim: (v) => ({ circuit: 'rc', phase: 'charge', V: 9, R1: v.R1, C: v.C }),
    verify: (v, s) => {
      const t = s.results[0]!.value;
      const sim = simulateTo({ circuit: 'rc', phase: 'charge', V: 9, R1: v.R1, C: v.C }, t);
      const pct = (capacitorVoltage(sim.p, sim.s) / 9) * 100;
      return { how: `Se cargó el condensador durante ${formatNumber(t)} s: llegó al ${pct.toFixed(3)} % de la tensión de la pila.`, values: { t: Math.abs(pct - v.frac) < 1e-6 ? t : NaN } };
    },
  },
  {
    id: 'internal-resistance',
    topic: 'circuits',
    title: 'Pila real con resistencia interna',
    summary: 'Corriente, tensión en bornes y potencia perdida dentro de la pila.',
    statement: (v) => `Una pila de fuerza electromotriz ε = ${v.V} V y resistencia interna r = ${v.r} Ω alimenta una resistencia de ${v.R1} Ω. ¿Qué corriente circula, qué tensión hay en los bornes de la pila y qué potencia se pierde dentro de ella?`,
    inputs: [
      { ...V_IN, label: 'Fuerza electromotriz', symbol: '\\varepsilon' },
      { key: 'r', label: 'Resistencia interna', symbol: 'r', unit: 'Ω', value: 2, min: 1e-6, max: 1e12, step: 0.1 },
      { ...R1_IN, label: 'Resistencia externa', symbol: 'R', value: 10, min: 2e-6 },
    ],
    presets: [
      { label: 'Pila AA nueva', values: { V: 1.5, r: 0.2, R1: 10 } },
      { label: 'Pila de 9 V gastada', values: { V: 9, r: 30, R1: 100 } },
      { label: 'Batería de coche arrancando', values: { V: 12.6, r: 0.02, R1: 0.1 } },
    ],
    solve: (v) => {
      const I = v.V / (v.R1 + v.r);
      const Vt = v.V - I * v.r;
      const Pr = I * I * v.r;
      const eta = v.R1 / (v.R1 + v.r);
      return {
        steps: [
          { title: 'Ley de Ohm en todo el circuito', tex: String.raw`I = \frac{\varepsilon}{R + r} = \frac{${tn(v.V)}}{${tn(v.R1)} + ${tn(v.r)}} = ${tn(I)}\ \mathrm{A}`, note: 'La resistencia interna está en serie con la externa: la corriente atraviesa las dos.' },
          { title: 'Tensión en bornes', tex: String.raw`V = \varepsilon - I r = ${tn(v.V)} - ${tn(I)}\cdot ${tn(v.r)} = ${tn(Vt)}\ \mathrm{V}`, note: 'Es lo que marcaría un voltímetro conectado a la pila mientras da corriente; sin carga marcaría ε.' },
          { title: 'Potencia perdida dentro de la pila', tex: String.raw`P_r = I^2 r = ${tn(Pr)}\ \mathrm{W}`, note: 'Esta energía calienta la pila.' },
          { title: 'Rendimiento', tex: String.raw`\eta = \frac{P_R}{P_{total}} = \frac{R}{R + r} = ${tn(eta * 100, 4)}\,\%` },
        ],
        results: [
          { id: 'I', label: 'Corriente', symbol: 'I', value: mA(I), unit: 'mA' },
          { id: 'Vt', label: 'Tensión en bornes', symbol: 'V', value: Vt, unit: 'V' },
          { id: 'Pr', label: 'Potencia perdida en la pila', symbol: 'P_r', value: Pr, unit: 'W' },
          { id: 'eta', label: 'Rendimiento', symbol: '\\eta', value: eta * 100, unit: '%' },
        ],
      };
    },
    sim: (v) => ({ circuit: 'series', V: v.V, r: v.r, R1: v.R1 / 2, R2: v.R1 / 2 }),
    verify: (v) => {
      const { s, p } = simulateTo({ circuit: 'series', V: v.V, r: v.r, R1: v.R1 / 2, R2: v.R1 / 2 }, 0.1);
      const [I] = currents(p, s);
      return { how: 'Se montó el circuito en el laboratorio (la resistencia externa como dos mitades en serie) y se midió la corriente y la tensión en las resistencias, que es la de los bornes de la pila.', values: { I: mA(I), Vt: I * (p.R1 + p.R2), Pr: I * I * p.r, eta: ((I * (p.R1 + p.R2)) / v.V) * 100 } };
    },
  },
];

const course: Course = {
  id: 'circuitos',
  labId: 'circuits',
  title: 'Circuitos eléctricos',
  description: 'De la ley de Ohm al condensador: lo que pasa dentro de cualquier aparato.',
  lessons: [
    {
      id: 'ley-de-ohm',
      title: 'La ley de Ohm',
      summary: 'Tensión, corriente y resistencia; serie y paralelo.',
      minutes: 7,
      steps: [
        {
          kind: 'read',
          title: 'Empuje, flujo y freno',
          body: 'La pila "empuja" las cargas (tensión, en voltios), las cargas circulan (corriente, en amperios) y la resistencia las frena (en ohmios). Las tres se relacionan con la ley de Ohm. En serie las resistencias se suman; en paralelo la corriente encuentra más caminos y la resistencia total baja.',
          tex: String.raw`V = I R \qquad R_{serie} = R_1 + R_2 \qquad \frac{1}{R_{par}} = \frac{1}{R_1} + \frac{1}{R_2}`,
        },
        {
          kind: 'predict',
          title: 'Predice la corriente',
          body: 'Pila de 9 V con dos resistencias en serie de 300 Ω y 600 Ω.',
          question: '¿Cuántos miliamperios circulan?',
          unit: 'mA',
          answer: (p) => (p.V / (p.R1 + p.R2)) * 1000,
          tolerance: 0.02,
          measure: (ctx) => (ctx.state.t > 0 ? currents(ctx.params, ctx.state)[0] * 1000 : null),
          explain: 'R = 900 Ω, I = 9/900 = 0.01 A = 10 mA.',
          setup: { circuit: 'series', V: 9, R1: 300, R2: 600 },
          controls: [],
        },
        fromExperiment(model, 'ohm', ['R2']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'En casa, los enchufes están en paralelo. ¿Qué pasa con la corriente total al enchufar más aparatos?',
          options: ['Baja', 'Sube', 'No cambia'],
          correct: 1,
          explain: 'Cada aparato es un camino más: la resistencia equivalente baja y la corriente total sube. Por eso saltan los plomos si enchufas demasiado.',
        },
      ],
    },
    {
      id: 'condensador',
      title: 'Cargar un condensador',
      summary: 'La constante de tiempo τ = RC.',
      minutes: 8,
      steps: [
        {
          kind: 'read',
          title: 'Un depósito de carga',
          body: 'Un condensador almacena carga. Al conectarlo a una pila a través de una resistencia, la corriente empieza siendo V/R y va bajando a medida que el condensador se llena. La tensión sube de forma exponencial, con un ritmo marcado por τ = RC.',
          tex: String.raw`V_C(t) = V\left(1 - e^{-t/RC}\right)`,
        },
        {
          kind: 'predict',
          title: 'Predice el 63 %',
          body: 'R = 1 kΩ y C = 1000 µF (= 0.001 F).',
          question: '¿Cuántos segundos tarda el condensador en llegar al 63 % de la tensión de la pila?',
          unit: 's',
          answer: (p) => p.R1 * p.C * 1e-6,
          tolerance: 0.03,
          measure: (ctx) => ctx.state.t63,
          explain: 'τ = RC = 1000 · 0.001 = 1 s.',
          setup: { circuit: 'rc', phase: 'charge', V: 9, R1: 1000, C: 1000 },
          controls: [],
        },
        fromExperiment(model, 'double-r', ['R1']),
        fromExperiment(model, 'discharge', ['phase']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'El flash de una cámara se carga despacio y se descarga de golpe. ¿Por qué?',
          options: ['Se carga con una resistencia grande y se descarga por una muy pequeña', 'Porque la pila se gasta', 'Porque el condensador cambia de capacidad'],
          correct: 0,
          explain: 'Con la misma C, τ = RC depende de la resistencia del camino: la carga pasa por una R grande (lento) y la descarga por la lámpara, de R muy pequeña (un destello).',
        },
      ],
    },
  ],
};

export const circuitsTopic: TopicModule = {
  topic: { id: 'circuits', title: 'Circuitos eléctricos', blurb: 'Ley de Ohm, serie y paralelo, carga y descarga de un condensador.' },
  model,
  problems,
  course,
};
