import { formatNumber } from '../../utilities/format';
/** Inclined plane: Resolver problems and the Academia course "Fuerzas y rozamiento". */
import type { AnyModel } from '../../simulations/core/types';
import { inclineModel, predictFromRest, type InclineParams, type InclineState } from '../../simulations/inclined-plane/model';
import { DEG, G_INPUT, G_PRESETS, runModel, tn, type Problem } from '../problem-kit';
import { fromExperiment, type Course } from '../course-kit';
import type { TopicModule } from './index';

const model = inclineModel as AnyModel;

function simulate(patch: Partial<InclineParams>): InclineState {
  return runModel<InclineParams, InclineState>(inclineModel, { ...inclineModel.defaults, ...patch }, () => false, 200_000).s;
}

const ANGLE = (value: number) => ({ key: 'angle', label: 'Inclinación', symbol: '\\theta', unit: '°', value, min: 0.1, max: 89.9, step: 0.5 });
const MU = (value: number, label = 'Coeficiente de rozamiento') => ({ key: 'mu', label, symbol: '\\mu', unit: '', value, min: 0, max: 100, step: 0.01 });

const problems: Problem[] = [
  {
    id: 'incline-slide',
    topic: 'inclined-plane',
    title: 'Bloque que desliza por una rampa',
    summary: 'Aceleración, tiempo y velocidad al llegar abajo, con rozamiento.',
    statement: (v) => `Un bloque se suelta desde lo alto de una rampa de ${v.L} m inclinada ${v.angle}°. El coeficiente de rozamiento es μ = ${v.mu} (g = ${v.g} m/s²). ¿Con qué aceleración baja, cuánto tarda y a qué velocidad llega abajo?`,
    inputs: [ANGLE(30), MU(0.2), { key: 'L', label: 'Longitud de la rampa', symbol: 'L', unit: 'm', value: 5, min: 1e-3, max: 1e6, step: 0.1 }, G_INPUT],
    presets: [{ label: 'Sin rozamiento', values: { mu: 0 } }, { label: 'Madera', values: { mu: 0.3, angle: 35 } }, { label: 'Hielo', values: { mu: 0.03, angle: 10 } }],
    solve: (v) => {
      const th = v.angle * DEG;
      const along = v.g * Math.sin(th), fr = v.mu * v.g * Math.cos(th);
      const steps = [
        { title: 'Fuerzas a lo largo de la rampa', tex: String.raw`m a = m g \sin\theta - \mu\, m g\cos\theta`, note: 'La normal vale N = mg cos θ y el rozamiento μN se opone al movimiento (hacia arriba).' },
        { title: '¿Desliza?', tex: String.raw`\tan\theta = ${tn(Math.tan(th))} ${Math.tan(th) > v.mu ? '>' : '\\le'} \mu = ${tn(v.mu)}` },
      ];
      if (Math.tan(th) <= v.mu) {
        return { steps, results: [{ id: 'a', label: 'Aceleración', symbol: 'a', value: 0, unit: 'm/s²' }], impossible: 'El rozamiento sujeta el bloque: no desliza (tan θ ≤ μ).' };
      }
      const a = along - fr;
      const t = Math.sqrt((2 * v.L) / a);
      const vel = a * t;
      steps.push(
        { title: 'Aceleración (la masa se cancela)', tex: String.raw`a = g(\sin\theta - \mu\cos\theta) = ${tn(v.g)}\,(${tn(Math.sin(th))} - ${tn(v.mu)}\cdot ${tn(Math.cos(th))}) = ${tn(a)}\ \mathrm{m/s^2}` },
        { title: 'Tiempo en recorrer la rampa', tex: String.raw`L = \tfrac12 a t^2 \;\Rightarrow\; t = \sqrt{\frac{2L}{a}} = \sqrt{\frac{2\cdot ${tn(v.L)}}{${tn(a)}}} = ${tn(t)}\ \mathrm{s}` },
        { title: 'Velocidad al llegar', tex: String.raw`v = a\,t = ${tn(a)}\cdot ${tn(t)} = ${tn(vel)}\ \mathrm{m/s}` },
      );
      return {
        steps,
        results: [
          { id: 'a', label: 'Aceleración', symbol: 'a', value: a, unit: 'm/s²' },
          { id: 't', label: 'Tiempo', symbol: 't', value: t, unit: 's' },
          { id: 'v', label: 'Velocidad final', symbol: 'v', value: vel, unit: 'm/s' },
        ],
      };
    },
    sim: (v) => ({ angle: v.angle, muS: v.mu, muK: v.mu, L: v.L, s0: v.L, v0: 0, F: 0, g: v.g, m: 2, showForces: true }),
    verify: (v, s) => {
      if (s.impossible) return null;
      const st = simulate({ angle: v.angle, muS: v.mu, muK: v.mu, L: v.L, s0: v.L, v0: 0, F: 0, g: v.g, m: 2 });
      if (st.end !== 'bottom') return null;
      return { how: 'Se soltó el bloque desde lo alto en el laboratorio y se midió cuándo y a qué velocidad llega abajo.', values: { a: Math.abs(st.aMeasured ?? NaN), t: st.tEnd, v: Math.abs(st.vEnd) } };
    },
  },
  {
    id: 'incline-push',
    topic: 'inclined-plane',
    title: 'Fuerza para subir a velocidad constante',
    summary: 'Primera ley de Newton: fuerza neta nula.',
    statement: (v) => `¿Qué fuerza paralela a la rampa hay que hacer para subir una caja de ${v.m} kg a velocidad constante por una rampa de ${v.angle}° con coeficiente de rozamiento μ = ${v.mu}? (g = ${v.g} m/s²)`,
    inputs: [{ key: 'm', label: 'Masa', symbol: 'm', unit: 'kg', value: 10, min: 1e-6, max: 1e9, step: 0.1 }, ANGLE(20), MU(0.3), G_INPUT],
    presets: G_PRESETS,
    solve: (v) => {
      const th = v.angle * DEG;
      const W = v.m * v.g, Wx = W * Math.sin(th), N = W * Math.cos(th), fr = v.mu * N, F = Wx + fr;
      return {
        steps: [
          { title: 'Velocidad constante ⇒ fuerza neta nula', tex: String.raw`F - m g\sin\theta - \mu N = 0`, note: 'Mientras sube, el rozamiento apunta hacia abajo de la rampa.' },
          { title: 'Componente del peso y normal', tex: String.raw`mg\sin\theta = ${tn(W)}\cdot ${tn(Math.sin(th))} = ${tn(Wx)}\ \mathrm{N} \qquad N = mg\cos\theta = ${tn(N)}\ \mathrm{N}` },
          { title: 'Rozamiento', tex: String.raw`f_r = \mu N = ${tn(v.mu)}\cdot ${tn(N)} = ${tn(fr)}\ \mathrm{N}` },
          { title: 'Fuerza necesaria', tex: String.raw`F = mg\sin\theta + \mu N = ${tn(Wx)} + ${tn(fr)} = ${tn(F)}\ \mathrm{N}` },
        ],
        results: [
          { id: 'F', label: 'Fuerza', symbol: 'F', value: F, unit: 'N' },
          { id: 'N', label: 'Normal', symbol: 'N', value: N, unit: 'N' },
        ],
      };
    },
    sim: (v, s) => ({ m: v.m, angle: v.angle, muS: v.mu, muK: v.mu, F: s.results[0]!.value, v0: 1, s0: 0.5, L: 8, g: v.g, showForces: true }),
    verify: (v, s) => {
      const F = s.results[0]!.value;
      const st = simulate({ m: v.m, angle: v.angle, muS: v.mu, muK: v.mu, F, v0: 1, s0: 0.5, L: 8, g: v.g });
      const constant = st.end === 'top' && Math.abs(st.vEnd - 1) < 1e-6;
      return { how: `Se empujó la caja con F = ${formatNumber(F)} N partiendo a 1 m/s: llegó arriba a ${formatNumber(st.vEnd, 6)} m/s, sin acelerar ni frenar.`, values: { F: constant ? F : NaN } };
    },
  },
  {
    id: 'incline-critical',
    topic: 'inclined-plane',
    title: 'Ángulo a partir del cual desliza',
    summary: 'Rozamiento estático: tan θ = μₑ.',
    statement: (v) => `Un libro descansa sobre una tabla. El coeficiente de rozamiento estático es μₑ = ${v.muS}. ¿A partir de qué inclinación empieza a deslizar?`,
    inputs: [{ key: 'muS', label: 'Rozamiento estático', symbol: '\\mu_e', unit: '', value: 0.4, min: 1e-3, max: 100, step: 0.01 }],
    solve: (v) => {
      const th = Math.atan(v.muS) / DEG;
      return {
        steps: [
          { title: 'Justo antes de deslizar', tex: String.raw`m g\sin\theta = \mu_e\, m g\cos\theta`, note: 'La componente del peso iguala al rozamiento estático máximo.' },
          { title: 'Despeja el ángulo', tex: String.raw`\tan\theta_c = \mu_e \;\Rightarrow\; \theta_c = \arctan ${tn(v.muS)} = ${tn(th)}^\circ`, note: 'No depende de la masa ni de la gravedad.' },
        ],
        results: [{ id: 'th', label: 'Ángulo crítico', symbol: '\\theta_c', value: th, unit: '°' }],
        impossible: th > 60 ? 'El laboratorio llega hasta 60°.' : undefined,
      };
    },
    sim: (v, s) => ({ angle: Math.min(60, Math.round(s.results[0]!.value * 2) / 2 + 0.5), muS: v.muS, muK: v.muS * 0.8, F: 0, v0: 0, s0: 5, L: 5 }),
    verify: (v, s) => {
      if (s.impossible) return null;
      const th = s.results[0]!.value;
      const below = simulate({ angle: th - 0.2, muS: v.muS, muK: v.muS * 0.8, F: 0, v0: 0, s0: 5, L: 5 }).end;
      const above = simulate({ angle: th + 0.2, muS: v.muS, muK: v.muS * 0.8, F: 0, v0: 0, s0: 5, L: 5 }).end;
      return { how: `Se probó la rampa a ${(th - 0.2).toFixed(1)}° (el libro ${below === 'rest' ? 'no se mueve' : 'desliza'}) y a ${(th + 0.2).toFixed(1)}° (${above === 'bottom' ? 'desliza' : 'no se mueve'}).`, values: { th: below === 'rest' && above === 'bottom' ? th : NaN } };
    },
  },
];

const course: Course = {
  id: 'fuerzas',
  labId: 'inclined-plane',
  title: 'Fuerzas y rozamiento',
  description: 'Las leyes de Newton con el problema más típico: un bloque en una rampa.',
  lessons: [
    {
      id: 'descomponer-el-peso',
      title: 'Descomponer el peso',
      summary: 'Qué parte del peso empuja el bloque rampa abajo.',
      minutes: 6,
      steps: [
        {
          kind: 'read',
          title: 'Dos componentes',
          body: 'En una rampa conviene usar ejes paralelo y perpendicular a la superficie. El peso se reparte: la componente paralela mg sen θ tira del bloque hacia abajo, y la perpendicular mg cos θ la compensa la normal. Sin rozamiento, la aceleración solo depende del ángulo.',
          tex: String.raw`a = g\sin\theta \qquad N = m g\cos\theta`,
        },
        {
          kind: 'predict',
          title: 'Predice la aceleración',
          body: 'Rampa de 30° sin rozamiento, en la Tierra (g = 9.81 m/s²).',
          question: '¿Con qué aceleración baja el bloque?',
          unit: 'm/s²',
          answer: (p) => p.g * Math.sin(p.angle * DEG),
          tolerance: 0.03,
          measure: (ctx) => (ctx.state.aMeasured === null ? null : Math.abs(ctx.state.aMeasured)),
          explain: 'a = g sen 30° = 9.81 · 0.5 ≈ 4.9 m/s²: la mitad de la caída libre.',
          setup: { angle: 30, L: 5, s0: 5, v0: 0, m: 2, muS: 0, muK: 0, F: 0, g: 9.81, showComponents: true },
          controls: [],
        },
        fromExperiment(model, 'same-time', ['m']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'Si la rampa se pone vertical (90°), sin rozamiento, la aceleración es…',
          options: ['Cero', 'g', 'Infinita'],
          correct: 1,
          explain: 'sen 90° = 1: es caída libre. Y con 0° (horizontal), sen 0° = 0 y no acelera.',
        },
      ],
    },
    {
      id: 'rozamiento',
      title: 'Estático y dinámico',
      summary: 'Por qué cuesta más arrancar que seguir deslizando.',
      minutes: 7,
      steps: [
        {
          kind: 'read',
          title: 'Dos rozamientos',
          body: 'Mientras el bloque está quieto, el rozamiento estático vale justo lo necesario para sujetarlo, hasta un máximo μₑN. Cuando desliza, el rozamiento dinámico vale μ_d·N y se opone al movimiento. Con rozamiento, la aceleración baja a g(sen θ − μ_d cos θ).',
          tex: String.raw`f_e \le \mu_e N \qquad f_d = \mu_d N`,
        },
        {
          kind: 'predict',
          title: 'Predice el tiempo',
          body: 'Rampa de 4 m inclinada 40°, μₑ = 0.3 y μ_d = 0.2, g = 9.81 m/s². El bloque se suelta desde arriba.',
          question: '¿Cuántos segundos tarda en llegar abajo?',
          unit: 's',
          answer: (p) => predictFromRest(p as InclineParams)?.t ?? NaN,
          tolerance: 0.04,
          measure: (ctx) => (ctx.state.end === 'bottom' ? ctx.state.tEnd : null),
          explain: 'a = 9.81(sen 40° − 0.2 cos 40°) ≈ 4.80 m/s², y t = √(2L/a) = √(8/4.80) ≈ 1.29 s.',
          setup: { angle: 40, L: 4, s0: 4, v0: 0, m: 2, muS: 0.3, muK: 0.2, F: 0, g: 9.81 },
          controls: [],
        },
        fromExperiment(model, 'critical-angle', ['angle']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'Un armario no se mueve cuando lo empujas un poco. ¿Cuánto vale el rozamiento en ese momento?',
          options: ['μₑ·N', 'Lo mismo que tu empuje', 'Cero'],
          correct: 1,
          explain: 'El rozamiento estático iguala a tu fuerza mientras no supere su máximo μₑN. Por eso el armario sigue quieto.',
        },
      ],
    },
    {
      id: 'equilibrio',
      title: 'Fuerza neta cero',
      summary: 'Primera ley: moverse sin acelerar.',
      minutes: 6,
      steps: [
        {
          kind: 'read',
          title: 'La primera ley de Newton',
          body: 'Si la fuerza neta sobre un cuerpo es cero, su velocidad no cambia: o sigue quieto, o sigue moviéndose en línea recta a la misma velocidad. Para subir una caja a velocidad constante no hace falta "ganarle" a las fuerzas, solo igualarlas.',
          tex: String.raw`\sum \vec F = 0 \;\Leftrightarrow\; \vec v = \text{cte}`,
        },
        fromExperiment(model, 'constant-speed', ['F']),
        {
          kind: 'quiz',
          title: 'Para pensar',
          question: 'Subes la caja a velocidad constante y de repente empujas un poco más fuerte. La caja…',
          options: ['Sigue a la misma velocidad', 'Acelera mientras empujes más', 'Se para'],
          correct: 1,
          explain: 'Ahora la fuerza neta apunta hacia arriba: la caja acelera (segunda ley) mientras mantengas ese empuje extra.',
        },
      ],
    },
  ],
};

export const inclinedPlaneTopic: TopicModule = {
  topic: { id: 'inclined-plane', title: 'Fuerzas y plano inclinado', blurb: 'Leyes de Newton, descomposición del peso, rozamiento estático y dinámico.' },
  model,
  problems,
  course,
};

