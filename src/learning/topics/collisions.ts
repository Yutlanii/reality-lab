/** Collisions and momentum: Resolver problems and the Academia course. */
import type { AnyModel } from '../../simulations/core/types';
import { CART, collisionModel, G_TRACK as G, type CollisionParams, type CollisionState } from '../../simulations/collisions/model';
import { runModel, tn, type Problem, type ProblemInput, type V } from '../problem-kit';
import { fromExperiment, type Course } from '../course-kit';
import type { TopicModule } from './index';

const model = collisionModel as AnyModel;

function simulate(patch: Partial<CollisionParams>): CollisionState {
  return runModel<CollisionParams, CollisionState>(collisionModel, { ...collisionModel.defaults, x1: 2, x2: 7, ...patch }, () => false, 100_000).s;
}

const INPUTS: ProblemInput[] = [
  { key: 'm1', label: 'Masa 1', symbol: 'm_1', unit: 'kg', value: 2, min: 1e-6, max: 1e9, step: 0.1 },
  { key: 'v1', label: 'Velocidad 1', symbol: 'v_1', unit: 'm/s', value: 3, min: -1e5, max: 1e5, step: 0.1 },
  { key: 'm2', label: 'Masa 2', symbol: 'm_2', unit: 'kg', value: 1, min: 1e-6, max: 1e9, step: 0.1 },
  { key: 'v2', label: 'Velocidad 2', symbol: 'v_2', unit: 'm/s', value: 0, min: -1e5, max: 1e5, step: 0.1 },
];
const approaching = (v: V) => v.v1 > v.v2;
const NO_HIT = 'Con esas velocidades el cuerpo 1 (a la izquierda) no alcanza al 2: no hay choque.';

const problems: Problem[] = [
  {
    id: 'collision-inelastic',
    topic: 'collisions',
    title: 'Choque en el que quedan unidos',
    summary: 'Velocidad común y energía perdida (perfectamente inelástico).',
    statement: (v) => `Un vagón de ${v.m1} kg que va a ${v.v1} m/s choca con otro de ${v.m2} kg que va a ${v.v2} m/s y quedan enganchados. ¿A qué velocidad se mueven juntos? ¿Cuánta energía cinética se pierde?`,
    inputs: INPUTS,
    presets: [{ label: 'Uno parado', values: { v2: 0 } }, { label: 'Frontal', values: { m1: 1, m2: 1, v1: 2, v2: -2 } }],
    solve: (v) => {
      const P = v.m1 * v.v1 + v.m2 * v.v2, M = v.m1 + v.m2, vf = P / M;
      const K0 = 0.5 * v.m1 * v.v1 ** 2 + 0.5 * v.m2 * v.v2 ** 2, Kf = 0.5 * M * vf * vf;
      const steps = [
        { title: 'Momento total antes', tex: String.raw`p = m_1 v_1 + m_2 v_2 = ${tn(v.m1)}\cdot ${tn(v.v1)} + ${tn(v.m2)}\cdot (${tn(v.v2)}) = ${tn(P)}\ \mathrm{kg\,m/s}` },
        { title: 'Después van juntos: el momento se conserva', tex: String.raw`(m_1 + m_2)\,v' = p \;\Rightarrow\; v' = \frac{${tn(P)}}{${tn(M)}} = ${tn(vf)}\ \mathrm{m/s}` },
        { title: 'Energía cinética antes y después', tex: String.raw`K_0 = ${tn(K0)}\ \mathrm{J} \qquad K' = \tfrac12 (m_1 + m_2) v'^2 = ${tn(Kf)}\ \mathrm{J}` },
        { title: 'Energía perdida', tex: String.raw`\Delta K = K_0 - K' = ${tn(K0 - Kf)}\ \mathrm{J}\ (${tn(((K0 - Kf) / K0) * 100, 3)}\,\%)`, note: 'Se convierte en deformación, calor y sonido.' },
      ];
      return {
        steps,
        results: [
          { id: 'vf', label: 'Velocidad común', symbol: "v'", value: vf, unit: 'm/s' },
          { id: 'dK', label: 'Energía perdida', symbol: '\\Delta K', value: K0 - Kf, unit: 'J' },
        ],
        impossible: approaching(v) ? undefined : NO_HIT,
      };
    },
    sim: (v) => ({ m1: v.m1, v1: v.v1, m2: v.m2, v2: v.v2, e: 0, x1: 2, x2: 7 }),
    verify: (v, s) => {
      if (s.impossible) return null;
      const st = simulate({ m1: v.m1, v1: v.v1, m2: v.m2, v2: v.v2, e: 0 });
      const i = st.impact;
      if (!i) return null;
      const K = (a: number, b: number) => 0.5 * v.m1 * a * a + 0.5 * v.m2 * b * b;
      return { how: 'Se lanzaron los dos carros por la pista con e = 0 y se midieron sus velocidades tras el choque.', values: { vf: i.w1, dK: K(i.u1, i.u2) - K(i.w1, i.w2) } };
    },
  },
  {
    id: 'collision-elastic',
    topic: 'collisions',
    title: 'Choque elástico',
    summary: 'Velocidades de salida conservando momento y energía.',
    statement: (v) => `Una bola de ${v.m1} kg a ${v.v1} m/s choca frontal y elásticamente con otra de ${v.m2} kg que va a ${v.v2} m/s. ¿Con qué velocidades salen?`,
    inputs: INPUTS,
    presets: [{ label: 'Billar', values: { m1: 0.17, m2: 0.17, v1: 2, v2: 0 } }, { label: 'Contra algo pesado', values: { m1: 0.5, m2: 15, v1: 3, v2: 0 } }],
    solve: (v) => {
      const M = v.m1 + v.m2;
      const w1 = ((v.m1 - v.m2) * v.v1 + 2 * v.m2 * v.v2) / M;
      const w2 = ((v.m2 - v.m1) * v.v2 + 2 * v.m1 * v.v1) / M;
      return {
        steps: [
          { title: 'Dos leyes de conservación', tex: String.raw`m_1 v_1 + m_2 v_2 = m_1 v_1' + m_2 v_2' \qquad \tfrac12 m_1 v_1^2 + \tfrac12 m_2 v_2^2 = \tfrac12 m_1 v_1'^2 + \tfrac12 m_2 v_2'^2`, note: 'Combinándolas sale v₂′ − v₁′ = v₁ − v₂ (se separan tan rápido como se acercaban).' },
          { title: 'Velocidad final del cuerpo 1', tex: String.raw`v_1' = \frac{(m_1 - m_2)v_1 + 2 m_2 v_2}{m_1 + m_2} = ${tn(w1)}\ \mathrm{m/s}` },
          { title: 'Velocidad final del cuerpo 2', tex: String.raw`v_2' = \frac{(m_2 - m_1)v_2 + 2 m_1 v_1}{m_1 + m_2} = ${tn(w2)}\ \mathrm{m/s}`, note: w1 < 0 ? 'v₁′ < 0: el primer cuerpo rebota hacia atrás.' : undefined },
        ],
        results: [
          { id: 'w1', label: 'Velocidad final 1', symbol: "v_1'", value: w1, unit: 'm/s' },
          { id: 'w2', label: 'Velocidad final 2', symbol: "v_2'", value: w2, unit: 'm/s' },
        ],
        impossible: approaching(v) ? undefined : NO_HIT,
      };
    },
    sim: (v) => ({ m1: v.m1, v1: v.v1, m2: v.m2, v2: v.v2, e: 1, x1: 2, x2: 7 }),
    verify: (v, s) => {
      if (s.impossible) return null;
      const i = simulate({ m1: v.m1, v1: v.v1, m2: v.m2, v2: v.v2, e: 1 }).impact;
      return i ? { how: 'Se simuló el choque con e = 1 y se midieron las velocidades de salida.', values: { w1: i.w1, w2: i.w2 } } : null;
    },
  },
  {
    id: 'collision-impulse',
    topic: 'collisions',
    title: 'Impulso y fuerza media',
    summary: 'Impulso = cambio de momento; fuerza media = impulso / tiempo de contacto.',
    statement: (v) => `Un carro de ${v.m1} kg a ${v.v1} m/s choca con otro de ${v.m2} kg en reposo (coeficiente de restitución e = ${v.e}). El contacto dura ${v.dt} s. ¿Qué impulso recibe el segundo carro y qué fuerza media actúa?`,
    inputs: [INPUTS[0]!, INPUTS[1]!, INPUTS[2]!, { key: 'e', label: 'Coeficiente de restitución', symbol: 'e', unit: '', value: 0.5, min: 0, max: 1, step: 0.01 }, { key: 'dt', label: 'Duración del contacto', symbol: '\\Delta t', unit: 's', value: 0.05, min: 1e-9, max: 1e3, step: 0.001 }],
    solve: (v) => {
      const w2 = (v.m1 * v.v1 * (1 + v.e)) / (v.m1 + v.m2);
      const J = v.m2 * w2, F = J / v.dt;
      return {
        steps: [
          { title: 'Velocidad del carro 2 después (momento + restitución)', tex: String.raw`v_2' = \frac{m_1 v_1 (1 + e)}{m_1 + m_2} = \frac{${tn(v.m1)}\cdot ${tn(v.v1)}\cdot ${tn(1 + v.e)}}{${tn(v.m1 + v.m2)}} = ${tn(w2)}\ \mathrm{m/s}` },
          { title: 'Impulso = cambio de momento', tex: String.raw`J = m_2 (v_2' - 0) = ${tn(v.m2)}\cdot ${tn(w2)} = ${tn(J)}\ \mathrm{N\,s}`, note: 'El carro 1 recibe el mismo impulso con signo contrario.' },
          { title: 'Fuerza media', tex: String.raw`\bar F = \frac{J}{\Delta t} = \frac{${tn(J)}}{${tn(v.dt)}} = ${tn(F)}\ \mathrm{N}`, note: 'Un contacto más largo (algo blando, un airbag) reduce la fuerza con el mismo impulso.' },
        ],
        results: [
          { id: 'J', label: 'Impulso', symbol: 'J', value: J, unit: 'N·s' },
          { id: 'F', label: 'Fuerza media', symbol: '\\bar F', value: F, unit: 'N' },
        ],
        impossible: v.v1 > 0 ? undefined : 'El carro 1 tiene que moverse hacia el 2 (v₁ > 0).',
      };
    },
    sim: (v) => ({ m1: v.m1, v1: v.v1, m2: v.m2, v2: 0, e: v.e, x1: 2, x2: 7 }),
    verify: (v, s) => {
      if (s.impossible) return null;
      const i = simulate({ m1: v.m1, v1: v.v1, m2: v.m2, v2: 0, e: v.e }).impact;
      if (!i) return null;
      const J = v.m2 * (i.w2 - i.u2);
      return { how: 'Se simuló el choque y se midió el cambio de momento del carro 2.', values: { J, F: J / v.dt } };
    },
  },
  {
    id: 'collision-friction',
    topic: 'collisions',
    title: 'Choque y frenado posterior con rozamiento',
    summary: 'Quedan unidos (momento) y luego el rozamiento los para (energía).',
    statement: (v) => `Un bloque de ${v.m1} kg que desliza a ${v.v1} m/s choca con otro de ${v.m2} kg en reposo y quedan unidos. El coeficiente de rozamiento con el suelo es μ = ${v.mu} (g = 9.81 m/s²). ¿A qué velocidad salen justo después del choque y qué distancia recorren juntos hasta pararse?`,
    inputs: [
      { key: 'm1', label: 'Masa del bloque que llega', symbol: 'm_1', unit: 'kg', value: 2, min: 1e-6, max: 1e9, step: 0.1 },
      { key: 'v1', label: 'Su velocidad', symbol: 'v_1', unit: 'm/s', value: 4, min: 1e-3, max: 1e5, step: 0.1 },
      { key: 'm2', label: 'Masa del bloque en reposo', symbol: 'm_2', unit: 'kg', value: 3, min: 1e-6, max: 1e9, step: 0.1 },
      { key: 'mu', label: 'Rozamiento con el suelo', symbol: '\\mu', unit: '', value: 0.2, min: 1e-4, max: 100, step: 0.01 },
    ],
    presets: [
      { label: 'Bala y bloque', values: { m1: 0.01, v1: 400, m2: 2, mu: 0.4 } },
      { label: 'Coches que se enganchan', values: { m1: 1200, v1: 15, m2: 900, mu: 0.7 } },
      { label: 'Discos de hockey', values: { m1: 0.17, v1: 8, m2: 0.17, mu: 0.05 } },
    ],
    solve: (v) => {
      const P = v.m1 * v.v1, M = v.m1 + v.m2;
      const w = P / M;
      const a = v.mu * G;
      const d = (w * w) / (2 * a);
      const Kloss = 0.5 * v.m1 * v.v1 * v.v1 - 0.5 * M * w * w;
      return {
        steps: [
          { title: '1) Choque: se conserva el momento', tex: String.raw`m_1 v_1 = (m_1 + m_2)\,v' \;\Rightarrow\; v' = \frac{${tn(v.m1)}\cdot ${tn(v.v1)}}{${tn(M)}} = ${tn(w)}\ \mathrm{m/s}`, note: 'El choque dura muy poco: durante él el rozamiento apenas actúa y el momento se conserva.' },
          { title: 'Energía perdida en el choque', tex: String.raw`\Delta K = \tfrac12 m_1 v_1^2 - \tfrac12 (m_1+m_2) v'^2 = ${tn(Kloss)}\ \mathrm{J}`, note: 'Al quedar unidos es un choque perfectamente inelástico.' },
          { title: '2) Frenado: el rozamiento gasta la energía cinética', tex: String.raw`\tfrac12 (m_1+m_2) v'^2 = \mu (m_1+m_2) g\, d \;\Rightarrow\; d = \frac{v'^2}{2\mu g} = \frac{${tn(w)}^2}{2\cdot ${tn(v.mu)}\cdot 9.81} = ${tn(d)}\ \mathrm{m}` },
        ],
        results: [
          { id: 'w', label: 'Velocidad tras el choque', symbol: "v'", value: w, unit: 'm/s' },
          { id: 'd', label: 'Distancia hasta pararse', symbol: 'd', value: d, unit: 'm' },
          { id: 'Kloss', label: 'Energía perdida en el choque', symbol: '\\Delta K', value: Kloss, unit: 'J' },
        ],
      };
    },
    sim: (v) => ({ m1: v.m1, v1: v.v1, m2: v.m2, v2: 0, e: 0, mu: v.mu, x1: 1, x2: 1 + CART + 1e-9 }),
    verify: (v) => {
      // Friction steps are exact pieces, so frames may be long: about 2000 of them until it stops.
      const { params: p } = collisionModel.validate({ ...collisionModel.defaults, m1: v.m1, v1: v.v1, m2: v.m2, v2: 0, e: 0, mu: v.mu, x1: 1, x2: 1 + CART + 1e-9 });
      const st = collisionModel.createState(p);
      const dt = Math.max(collisionModel.dt(p), v.v1 / (v.mu * G) / 2000);
      for (let i = 0; i < 100_000 && !st.finished; i++) collisionModel.step(st, p, dt);
      if (!st.impact || !st.finished) return null;
      return { how: 'Se hicieron chocar los dos bloques en la pista con rozamiento (e = 0) y se midió su velocidad tras el choque y cuánto avanzaron hasta pararse.', values: { w: st.impact.w2, d: st.x2 - st.impact.x2 } };
    },
  },
];

const course: Course = {
  id: 'choques',
  labId: 'collisions',
  title: 'Choques y momento',
  description: 'Qué se conserva cuando dos cosas chocan y cómo predecir cómo salen.',
  lessons: [
    {
      id: 'momento',
      title: 'Lo que no cambia en un choque',
      summary: 'Conservación del momento lineal.',
      minutes: 6,
      steps: [
        {
          kind: 'read',
          title: 'El momento lineal',
          body: 'El momento es masa por velocidad, p = m·v. En un choque cada objeto empuja al otro con la misma fuerza y durante el mismo tiempo, así que lo que gana uno lo pierde el otro: el momento total es el mismo antes y después.',
          tex: String.raw`m_1 v_1 + m_2 v_2 = m_1 v_1' + m_2 v_2'`,
        },
        {
          kind: 'predict',
          title: 'Predice la velocidad común',
          body: 'Un carro de 2 kg a 3 m/s choca con otro de 1 kg en reposo y quedan unidos (e = 0).',
          question: '¿A qué velocidad se mueven juntos?',
          unit: 'm/s',
          answer: (p) => (p.m1 * p.v1 + p.m2 * p.v2) / (p.m1 + p.m2),
          tolerance: 0.03,
          measure: (ctx) => ctx.state.impact?.w1 ?? null,
          explain: 'v′ = (2·3 + 1·0)/(2 + 1) = 2 m/s.',
          setup: { m1: 2, v1: 3, m2: 1, v2: 0, x1: 2, x2: 7, e: 0 },
          controls: [],
        },
        fromExperiment(model, 'conservation', ['m2', 'e']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'Al disparar, un rifle retrocede. ¿Por qué?',
          options: ['Por la explosión del aire', 'Porque el momento total (bala + rifle) era cero y debe seguir siéndolo', 'Por el rozamiento de la bala'],
          correct: 1,
          explain: 'Antes del disparo todo está en reposo (p = 0). La bala sale con momento hacia delante, así que el rifle debe tener el mismo momento hacia atrás.',
        },
      ],
    },
    {
      id: 'elasticos',
      title: 'Rebotar o quedarse pegados',
      summary: 'Choques elásticos e inelásticos.',
      minutes: 8,
      steps: [
        {
          kind: 'read',
          title: '¿Qué pasa con la energía?',
          body: 'En un choque elástico (e = 1) también se conserva la energía cinética y los cuerpos rebotan. En uno inelástico parte de la energía se transforma en calor o deformación; si quedan unidos (e = 0) se pierde la máxima posible.',
        },
        {
          kind: 'predict',
          title: 'Predice el rebote',
          body: 'Choque elástico: un carro de 1 kg a 4 m/s contra otro de 3 kg en reposo.',
          question: '¿Con qué velocidad sale el carro de 1 kg? (negativa si rebota)',
          unit: 'm/s',
          answer: (p) => ((p.m1 - p.m2) * p.v1 + 2 * p.m2 * p.v2) / (p.m1 + p.m2),
          tolerance: 0.03,
          measure: (ctx) => ctx.state.impact?.w1 ?? null,
          explain: 'v₁′ = (1 − 3)/(1 + 3)·4 = −2 m/s: rebota a 2 m/s.',
          setup: { m1: 1, v1: 4, m2: 3, v2: 0, x1: 2, x2: 7, e: 1 },
          controls: [],
        },
        fromExperiment(model, 'swap', ['m1', 'm2', 'e']),
        fromExperiment(model, 'stick', ['e']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: '¿Por qué los coches se diseñan para deformarse en un accidente?',
          options: ['Para que el choque sea elástico', 'Para alargar el tiempo del choque y reducir la fuerza sobre los ocupantes', 'Para conservar la energía cinética'],
          correct: 1,
          explain: 'El impulso (cambio de momento) es el mismo; si el choque dura más, la fuerza media F = J/Δt es menor.',
        },
      ],
    },
  ],
};

export const collisionsTopic: TopicModule = {
  topic: { id: 'collisions', title: 'Choques y momento', blurb: 'Conservación del momento, choques elásticos e inelásticos, impulso.' },
  model,
  problems,
  course,
};
