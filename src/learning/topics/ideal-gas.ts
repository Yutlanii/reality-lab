/** Ideal gas: Resolver problems and the Academia course. */
import type { AnyModel } from '../../simulations/core/types';
import { GASES, KB, R_GAS, U_KG, gasModel, idealPressure, meanSquareComponent, measuredPressure, volume, type KnownGas, type GasParams, type GasState } from '../../simulations/ideal-gas/model';
import { tn, type Problem, type ProblemInput } from '../problem-kit';
import { fromExperiment, type Course } from '../course-kit';
import type { TopicModule } from './index';

const model = gasModel as AnyModel;

function simulate(patch: Partial<GasParams>): { s: GasState; p: GasParams } {
  const { params: p } = gasModel.validate({ ...gasModel.defaults, ...patch });
  const s = gasModel.createState(p);
  const dt = gasModel.dt(p);
  while (!s.done) gasModel.step(s, p, dt);
  return { s, p };
}
/** Lab gas with this molar mass (g/mol), if any. */
/** The lab's gas for a molar mass: a named one if it matches, otherwise a custom gas with that mass. */
const gasFor = (M: number): Pick<GasParams, 'gas' | 'mass'> => {
  const known = (Object.keys(GASES) as KnownGas[]).find((k) => Math.abs(GASES[k].mass - M) < 0.05);
  return known ? { gas: known, mass: GASES[known].mass } : { gas: 'custom', mass: M };
};

const T_IN: ProblemInput = { key: 'T', label: 'Temperatura', symbol: 'T', unit: 'K', value: 300, min: 1e-3, max: 1e9, step: 1 };

const problems: Problem[] = [
  {
    id: 'gas-pressure',
    topic: 'ideal-gas',
    title: 'Ecuación de los gases ideales',
    summary: 'Presión de un gas y energía de sus moléculas.',
    statement: (v) => `Un recipiente de ${v.VL} L contiene ${v.nmol} mol de gas a ${v.T} K. ¿Qué presión ejerce? ¿Cuál es la energía cinética media de cada molécula?`,
    inputs: [{ key: 'nmol', label: 'Cantidad de gas', symbol: 'n', unit: 'mol', value: 1, min: 1e-12, max: 1e9, step: 0.001 }, { key: 'VL', label: 'Volumen', symbol: 'V', unit: 'L', value: 22.4, min: 1e-9, max: 1e12, step: 0.1 }, { ...T_IN, value: 273 }],
    presets: [{ label: 'Condiciones normales', values: { nmol: 1, VL: 22.4, T: 273 } }, { label: 'Rueda de bici', values: { nmol: 0.5, VL: 2, T: 293 } }],
    solve: (v) => {
      const P = (v.nmol * R_GAS * v.T) / (v.VL / 1000), E = 1.5 * KB * v.T;
      return {
        steps: [
          { title: 'Pasa el volumen a m³', tex: String.raw`V = ${tn(v.VL)}\ \mathrm{L} = ${tn(v.VL / 1000)}\ \mathrm{m^3}` },
          { title: 'Ecuación de estado', tex: String.raw`P = \frac{nRT}{V} = \frac{${tn(v.nmol)}\cdot 8.314\cdot ${tn(v.T)}}{${tn(v.VL / 1000)}} = ${tn(P)}\ \mathrm{Pa} = ${tn(P / 1000)}\ \mathrm{kPa}` },
          { title: 'Energía cinética media (3 direcciones de movimiento)', tex: String.raw`\langle E_c \rangle = \tfrac32 kT = 1.5\cdot 1.381\times10^{-23}\cdot ${tn(v.T)} = ${tn(E)}\ \mathrm{J}`, note: 'Cada dirección del espacio aporta ½kT.' },
        ],
        results: [
          { id: 'P', label: 'Presión', symbol: 'P', value: P / 1000, unit: 'kPa' },
          { id: 'E', label: 'Energía cinética media', symbol: '\\langle E_c\\rangle', value: E, unit: 'J' },
        ],
      };
    },
    sim: (v) => ({ gas: 'argon', N: 150, T: v.T, W: 50 }),
    verify: (v) => {
      const { s, p } = simulate({ gas: 'argon', N: 150, T: v.T, W: 50 });
      const ex = 0.5 * GASES.argon.mass * U_KG * meanSquareComponent(s, p);
      const Z = (measuredPressure(s, p)! * volume(p)) / (p.N * KB * p.T);
      return {
        how: `El laboratorio midió ⟨½mvₓ²⟩ = ${tn(ex)} J por dirección (×3 en el espacio) y, contando choques con las paredes, PV/(NkT) = ${Z.toFixed(3)}: el gas simulado cumple la ecuación de estado (con el ruido estadístico de ${p.N} moléculas).`,
        values: { E: 3 * ex },
      };
    },
  },
  {
    id: 'gas-rms-speed',
    topic: 'ideal-gas',
    title: 'Rapidez de las moléculas',
    summary: 'Rapidez cuadrática media v = √(3RT/M).',
    statement: (v) => `¿A qué rapidez media (cuadrática) se mueven las moléculas de un gas de masa molar ${v.Mg} g/mol a ${v.T} K?`,
    inputs: [{ key: 'Mg', label: 'Masa molar', symbol: 'M', unit: 'g/mol', value: 39.95, min: 1e-3, max: 1e9, step: 0.01 }, T_IN],
    presets: [{ label: 'Helio', values: { Mg: 4.0026 } }, { label: 'Argón', values: { Mg: 39.95 } }, { label: 'Xenón', values: { Mg: 131.29 } }, { label: 'Neón', values: { Mg: 20.18 } }],
    solve: (v) => {
      const M = v.Mg / 1000, vrms = Math.sqrt((3 * R_GAS * v.T) / M);
      return {
        steps: [
          { title: 'Energía cinética media', tex: String.raw`\tfrac12 m\langle v^2\rangle = \tfrac32 kT \;\Rightarrow\; v_{rms} = \sqrt{\frac{3kT}{m}} = \sqrt{\frac{3RT}{M}}`, note: 'Con la masa molar en kg/mol.' },
          { title: 'Sustituye', tex: String.raw`v_{rms} = \sqrt{\frac{3\cdot 8.314\cdot ${tn(v.T)}}{${tn(M)}}} = ${tn(vrms)}\ \mathrm{m/s}` },
        ],
        results: [{ id: 'v', label: 'Rapidez cuadrática media', symbol: 'v_{rms}', value: vrms, unit: 'm/s' }],
      };
    },
    sim: (v) => ({ ...gasFor(v.Mg), N: 150, T: v.T, W: 50 }),
    verify: (v) => {
      const gas = gasFor(v.Mg);
      const { s, p } = simulate({ ...gas, N: 150, T: v.T, W: 50 });
      const vx2 = meanSquareComponent(s, p);
      return { how: `El laboratorio simuló ${gas.gas === 'custom' ? `un gas de ${tn(v.Mg)} u` : GASES[gas.gas].label.toLowerCase()} a ${v.T} K y midió ⟨vₓ²⟩ = ${tn(vx2)} m²/s² en cada dirección; en el espacio v²_rms = 3⟨vₓ²⟩.`, values: { v: Math.sqrt(3 * vx2) } };
    },
  },
  {
    id: 'gas-heating',
    topic: 'ideal-gas',
    title: 'Calentar un gas en un recipiente cerrado',
    summary: 'Ley de Gay-Lussac: P/T constante.',
    statement: (v) => `Una bombona cerrada tiene gas a ${v.P1} kPa y ${v.T1} K. Se calienta hasta ${v.T2} K. ¿Qué presión alcanza?`,
    inputs: [{ key: 'P1', label: 'Presión inicial', symbol: 'P_1', unit: 'kPa', value: 200, min: 1e-9, max: 1e12, step: 1 }, { key: 'T1', label: 'Temperatura inicial', symbol: 'T_1', unit: 'K', value: 293, min: 1e-3, max: 1e9, step: 1 }, { key: 'T2', label: 'Temperatura final', symbol: 'T_2', unit: 'K', value: 586, min: 1e-3, max: 1e9, step: 1 }],
    presets: [{ label: 'Al sol', values: { T1: 293, T2: 333 } }],
    solve: (v) => {
      const P2 = (v.P1 * v.T2) / v.T1;
      return {
        steps: [
          { title: 'Volumen constante', tex: String.raw`\frac{P_1}{T_1} = \frac{P_2}{T_2}`, note: 'Las temperaturas siempre en kelvin.' },
          { title: 'Despeja', tex: String.raw`P_2 = P_1\,\frac{T_2}{T_1} = ${tn(v.P1)}\cdot\frac{${tn(v.T2)}}{${tn(v.T1)}} = ${tn(P2)}\ \mathrm{kPa}` },
        ],
        results: [{ id: 'P2', label: 'Presión final', symbol: 'P_2', value: P2, unit: 'kPa' }],
      };
    },
    sim: (v) => ({ gas: 'argon', N: 100, T: v.T2, W: 50 }),
    verify: (v) => {
      const a = v.T1, b = v.T2;
      const one = simulate({ gas: 'argon', N: 100, T: a, W: 50, seed: 3 });
      const two = simulate({ gas: 'argon', N: 100, T: b, W: 50, seed: 3 });
      const ratio = measuredPressure(two.s, two.p)! / measuredPressure(one.s, one.p)!;
      return { how: `El laboratorio midió la presión del mismo gas a ${tn(a)} K y a ${tn(b)} K (mismas moléculas y volumen) contando sus choques con las paredes: P₂/P₁ = ${ratio.toFixed(4)}.`, values: { P2: v.P1 * ratio } };
    },
  },
];

const course: Course = {
  id: 'gases',
  labId: 'ideal-gas',
  title: 'Los gases por dentro',
  description: 'La presión y la temperatura explicadas con moléculas que chocan.',
  lessons: [
    {
      id: 'presion',
      title: 'Presión y temperatura',
      summary: 'De los choques a PV = NkT.',
      minutes: 9,
      steps: [
        {
          kind: 'read',
          title: 'Golpes contra las paredes',
          body: 'Las moléculas de un gas se mueven en todas direcciones. Cada vez que una rebota en una pared le da un pequeño empujón; billones de empujones por segundo se notan como una fuerza constante: la presión. Cuanto más rápidas (más calientes) y más numerosas sean, más presión.',
          tex: String.raw`PV = NkT = nRT`,
        },
        {
          kind: 'predict',
          title: 'Predice la presión',
          body: `100 moléculas de argón a 300 K en una caja de 50 × 40 × 2 nm (V = 4000 nm³ = 4·10⁻²⁴ m³).`,
          question: '¿Qué presión medirá el laboratorio, en kPa?',
          unit: 'kPa',
          answer: (p: GasParams) => idealPressure(p) / 1000,
          tolerance: 0.07,
          measure: (ctx) => (ctx.state.done ? measuredPressure(ctx.state, ctx.params)! / 1000 : null),
          explain: 'P = NkT/V = 100 · 1.381·10⁻²³ · 300 / 4·10⁻²⁴ ≈ 104 kPa: más o menos la presión atmosférica. La medida tiene algo de ruido porque son pocas moléculas.',
          setup: { gas: 'argon', N: 100, T: 300, W: 50 },
          controls: [],
        },
        fromExperiment(model, 'boyle', ['W']),
        fromExperiment(model, 'gay-lussac', ['T']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: '¿Por qué conviene medir la presión de las ruedas en frío?',
          options: ['Al rodar se calientan y la presión sube aunque no cambie el aire de dentro', 'Porque el aire frío pesa más', 'Da igual'],
          correct: 0,
          explain: 'A volumen casi constante, P ∝ T: unos grados más suben la presión un pequeño porcentaje.',
        },
      ],
    },
    {
      id: 'maxwell',
      title: 'Moléculas rápidas y lentas',
      summary: 'Distribución de Maxwell y masa de las moléculas.',
      minutes: 8,
      steps: [
        {
          kind: 'read',
          title: 'La temperatura es energía cinética',
          body: 'A la misma temperatura, todas las moléculas tienen en promedio la misma energía cinética, sean del gas que sean. Las pesadas van más despacio y las ligeras más rápido. Pero no todas van igual: los choques reparten la energía y aparecen moléculas rápidas y lentas.',
          tex: String.raw`\langle\tfrac12 mv^2\rangle = \tfrac32 kT`,
        },
        fromExperiment(model, 'maxwell', []),
        fromExperiment(model, 'mass', ['gas']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'El helio escapa de la atmósfera terrestre y el nitrógeno no. ¿Por qué?',
          options: ['Sus moléculas son mucho más ligeras y algunas superan la velocidad de escape', 'Porque es un gas noble', 'Porque reacciona con el oxígeno'],
          correct: 0,
          explain: 'A la misma temperatura, el helio va unas 2.6 veces más rápido que el nitrógeno, y la cola de moléculas rápidas de la distribución de Maxwell alcanza la velocidad de escape.',
        },
      ],
    },
  ],
};

export const gasTopic: TopicModule = {
  topic: { id: 'ideal-gas', title: 'Gases', blurb: 'Presión, temperatura y la ecuación de los gases ideales, desde las moléculas.' },
  model,
  problems,
  course,
};
