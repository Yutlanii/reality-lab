/**
 * Resolver: typical textbook problems. Each one takes the data of a statement,
 * returns the worked solution (formula → substitution → result, with units) and
 * can be checked by running the actual simulation with the same data.
 *
 * All values in SI unless the input says otherwise. Pure TypeScript (no UI).
 */
import type { AnyModel } from '../simulations/core/types';
import { DEG, G_INPUT, G_PRESETS, runModel, tn, trim, type Problem, type ProblemInput, type SolutionStep, type Topic, type V, type Verification } from './problem-kit';
import { TOPIC_MODULES } from './topics';
import { dragFactor, idealSolution, predictTrajectory, projectileModel, type ProjectileParams, type ProjectileState } from '../simulations/projectile-motion/model';
import { orbitModel, G_SI, BODIES, elementsFrom, suggestedDt, type OrbitParams, type OrbitState } from '../simulations/gravity-orbits/model';
import { pendulumModel, measuredPeriod, type PendulumParams, type PendulumState } from '../simulations/pendulum/model';
import { electricModel } from '../simulations/electric-field/model';
import { K_COULOMB, MICRO, type Charge } from '../simulations/electric-field/field';
import { coulombsPer, metresPer, physicalField, unitsFor } from '../simulations/electric-field/units';


export * from './problem-kit';

export interface TopicInfo { id: Topic; title: string; blurb: string }

const CORE_TOPICS: TopicInfo[] = [
  { id: 'projectile-motion', title: 'Tiro y caída libre', blurb: 'Tiro horizontal, oblicuo, desde una altura, ángulo para un alcance.' },
  { id: 'gravity-orbits', title: 'Gravitación y satélites', blurb: 'Velocidad orbital, periodo, velocidad de escape, órbita geoestacionaria.' },
  { id: 'pendulum', title: 'Péndulo y oscilaciones', blurb: 'Periodo, longitud necesaria, velocidad en el punto más bajo.' },
  { id: 'electric-field', title: 'Campo eléctrico', blurb: 'Ley de Coulomb, campo y potencial de dos cargas.' },
];

const projectileBase = (v: V, angle: number): Partial<ProjectileParams> => ({
  v0: v.v0, angle, h0: Number.isFinite(v.h) ? v.h : 0, hf: 0, planet: 'custom', g: v.g, drag: false, showPrediction: true, showVelocity: true,
});

function projectileVerify(v: V, angle: number): Verification {
  const { s } = runModel<ProjectileParams, ProjectileState>(projectileModel, { ...projectileModel.defaults, ...projectileBase(v, angle) }, () => false);
  const values: Record<string, number> = {};
  if (s.impact) {
    values.t = s.impact.t;
    values.x = s.impact.x;
    values.v = Math.hypot(s.impact.vx, s.impact.vy);
  }
  values.hmax = s.apex ? s.apex.y : s.maxY;
  return { how: `Integración RK4 del movimiento con v₀ = ${v.v0} m/s y θ = ${trim(angle.toFixed(2))}°, hasta el impacto.`, values };
}

function dragParams(v: V): ProjectileParams {
  return projectileModel.validate({ ...projectileModel.defaults, v0: v.v0, angle: v.angle, h0: 0, hf: 0, planet: 'custom', g: v.g, drag: true, mass: v.m, diameter: v.d, cd: v.cd, rho: v.rho, wind: v.w, thinning: false }).params;
}

/** The `sim` of a problem by id (lets a verify reuse its own simulation set-up). */
function problemsSim(id: string): Problem['sim'] {
  return (v, s) => PROBLEMS.find((p) => p.id === id)!.sim(v, s);
}

const BODY_PRESETS = [
  { label: 'Tierra', values: { M: BODIES.earth.M, R: BODIES.earth.R } },
  { label: 'Luna', values: { M: BODIES.moon.M, R: BODIES.moon.R } },
  { label: 'Marte', values: { M: BODIES.mars.M, R: BODIES.mars.R } },
  { label: 'Júpiter', values: { M: BODIES.jupiter.M, R: BODIES.jupiter.R } },
];
const M_INPUT: ProblemInput = { key: 'M', label: 'Masa del planeta', symbol: 'M', unit: 'kg', value: BODIES.earth.M, min: 1e3, max: 1e40, step: 1e20 };
const R_INPUT: ProblemInput = { key: 'R', label: 'Radio del planeta', symbol: 'R', unit: 'km', value: BODIES.earth.R, min: 1e-3, max: 1e9, step: 1 };

const C_LIGHT = 299_792_458;
const FASTER_THAN_LIGHT = 'La velocidad saldría mayor que la de la luz: con una masa tan concentrada la gravitación de Newton deja de valer (es un agujero negro o casi; haría falta la relatividad general).';

function orbitParams(v: V, r0km: number, vt: number, period: number | null): Partial<OrbitParams> {
  // Step: ~3000 per orbit (Velocity Verlet); for open orbits, the model's own choice.
  const p: OrbitParams = { ...orbitModel.defaults, body: 'custom', M: v.M!, R: v.R!, r0: r0km, vt, vr: 0, gScale: 1, integrator: 'verlet', showPrediction: true, showVelocity: true };
  const dt = period ? Math.min(1e16, Math.max(1e-6, period / 3000)) : suggestedDt(p);
  return { body: 'custom', M: v.M, R: v.R, r0: r0km, vt, vr: 0, gScale: 1, integrator: 'verlet', dt, showPrediction: true, showVelocity: true };
}

function measureOrbitPeriod(v: V, r0km: number, vt: number, T: number): number | undefined {
  const { s } = runModel<OrbitParams, OrbitState>(orbitModel, { ...orbitModel.defaults, ...orbitParams(v, r0km, vt, T) }, (st) => st.revTimes.length > 0, 20_000);
  return s.revTimes[0];
}

function pendulumMeasure(L: number, g: number, theta0: number): { T: number | null; vmax: number } {
  let vmax = 0;
  const { s } = runModel<PendulumParams, PendulumState>(
    pendulumModel,
    { ...pendulumModel.defaults, L, g, planet: 'custom', theta0, omega0: 0, b: 0, driveA: 0 },
    (st) => { vmax = Math.max(vmax, Math.abs(st.y[1]!) * L); return st.crossTimes.length >= 3; },
    3_000_000,
  );
  return { T: measuredPeriod(s.crossTimes), vmax };
}

/* ---------------------------------------------------------------- problems */

export const PROBLEMS: Problem[] = [
  /* ----------------------------------------- projectile */
  {
    id: 'horizontal-launch',
    topic: 'projectile-motion',
    title: 'Tiro horizontal desde una altura',
    summary: 'Tiempo de caída, alcance y velocidad al llegar al suelo.',
    statement: (v) => `Desde lo alto de un edificio de ${v.h} m se lanza una pelota horizontalmente a ${v.v0} m/s (g = ${v.g} m/s²). ¿Cuánto tarda en caer, a qué distancia toca el suelo y con qué velocidad llega?`,
    inputs: [
      { key: 'h', label: 'Altura', symbol: 'h', unit: 'm', value: 20, min: 0.001, max: 1e6, step: 0.5 },
      { key: 'v0', label: 'Velocidad horizontal', symbol: 'v_0', unit: 'm/s', value: 10, min: 0.01, max: 1e5, step: 0.5 },
      G_INPUT,
    ],
    presets: G_PRESETS,
    solve: (v) => {
      const t = Math.sqrt((2 * v.h) / v.g);
      const x = v.v0 * t;
      const vy = v.g * t;
      const vf = Math.hypot(v.v0, vy);
      const ang = Math.atan2(vy, v.v0) / DEG;
      return {
        steps: [
          { title: 'Separa los dos movimientos', tex: String.raw`x = v_0\,t \qquad y = h - \tfrac12 g t^2`, note: 'En horizontal no hay aceleración; en vertical cae con aceleración g, partiendo de velocidad vertical cero.' },
          { title: 'Tiempo de caída (y = 0)', tex: String.raw`t = \sqrt{\frac{2h}{g}} = \sqrt{\frac{2\cdot ${tn(v.h)}}{${tn(v.g)}}} = ${tn(t)}\ \mathrm{s}` },
          { title: 'Alcance', tex: String.raw`x = v_0\,t = ${tn(v.v0)}\cdot ${tn(t)} = ${tn(x)}\ \mathrm{m}` },
          { title: 'Velocidad vertical al llegar', tex: String.raw`v_y = g\,t = ${tn(v.g)}\cdot ${tn(t)} = ${tn(vy)}\ \mathrm{m/s}` },
          { title: 'Velocidad total y ángulo', tex: String.raw`v = \sqrt{v_0^2 + v_y^2} = ${tn(vf)}\ \mathrm{m/s},\qquad \alpha = \arctan\frac{v_y}{v_0} = ${tn(ang, 3)}^\circ`, note: 'El ángulo se mide por debajo de la horizontal.' },
        ],
        results: [
          { id: 't', label: 'Tiempo de caída', symbol: 't', value: t, unit: 's' },
          { id: 'x', label: 'Alcance', symbol: 'x', value: x, unit: 'm' },
          { id: 'v', label: 'Velocidad al llegar', symbol: 'v', value: vf, unit: 'm/s' },
        ],
      };
    },
    sim: (v) => projectileBase(v, 0),
    verify: (v) => projectileVerify(v, 0),
  },
  {
    id: 'oblique-launch',
    topic: 'projectile-motion',
    title: 'Tiro oblicuo desde el suelo',
    summary: 'Tiempo de vuelo, altura máxima y alcance.',
    statement: (v) => `Un balón sale del suelo a ${v.v0} m/s formando ${v.angle}° con la horizontal (g = ${v.g} m/s²). Calcula el tiempo de vuelo, la altura máxima y el alcance.`,
    inputs: [
      { key: 'v0', label: 'Velocidad inicial', symbol: 'v_0', unit: 'm/s', value: 20, min: 0.01, max: 1e5, step: 0.5 },
      { key: 'angle', label: 'Ángulo', symbol: '\\theta', unit: '°', value: 40, min: 1, max: 89, step: 0.5 },
      G_INPUT,
    ],
    presets: G_PRESETS,
    solve: (v) => {
      const th = v.angle * DEG;
      const vx = v.v0 * Math.cos(th), vy = v.v0 * Math.sin(th);
      const t = (2 * vy) / v.g;
      const hmax = (vy * vy) / (2 * v.g);
      const x = vx * t;
      return {
        steps: [
          { title: 'Descompón la velocidad', tex: String.raw`v_x = v_0\cos\theta = ${tn(vx)}\ \mathrm{m/s} \qquad v_y = v_0\sin\theta = ${tn(vy)}\ \mathrm{m/s}` },
          { title: 'Tiempo de vuelo (vuelve a y = 0)', tex: String.raw`t = \frac{2 v_y}{g} = \frac{2\cdot ${tn(vy)}}{${tn(v.g)}} = ${tn(t)}\ \mathrm{s}` },
          { title: 'Altura máxima (velocidad vertical nula)', tex: String.raw`h_{max} = \frac{v_y^2}{2g} = \frac{${tn(vy)}^2}{2\cdot ${tn(v.g)}} = ${tn(hmax)}\ \mathrm{m}` },
          { title: 'Alcance', tex: String.raw`x = v_x\,t = ${tn(vx)}\cdot ${tn(t)} = ${tn(x)}\ \mathrm{m}`, note: 'Equivale a R = v₀² sin(2θ)/g: el máximo se da a 45°.' },
        ],
        results: [
          { id: 't', label: 'Tiempo de vuelo', symbol: 't', value: t, unit: 's' },
          { id: 'hmax', label: 'Altura máxima', symbol: 'h_{max}', value: hmax, unit: 'm' },
          { id: 'x', label: 'Alcance', symbol: 'x', value: x, unit: 'm' },
        ],
      };
    },
    sim: (v) => projectileBase(v, v.angle!),
    verify: (v) => projectileVerify(v, v.angle!),
  },
  {
    id: 'launch-from-height',
    topic: 'projectile-motion',
    title: 'Tiro oblicuo desde una altura',
    summary: 'Ecuación de segundo grado para el tiempo; alcance y altura máxima.',
    statement: (v) => `Desde un acantilado de ${v.h} m se lanza una piedra a ${v.v0} m/s con un ángulo de ${v.angle}° sobre la horizontal (g = ${v.g} m/s²). ¿Cuánto tiempo está en el aire, a qué distancia cae y qué altura máxima alcanza sobre el mar?`,
    inputs: [
      { key: 'h', label: 'Altura inicial', symbol: 'h', unit: 'm', value: 30, min: 0, max: 1e6, step: 0.5 },
      { key: 'v0', label: 'Velocidad inicial', symbol: 'v_0', unit: 'm/s', value: 15, min: 0.01, max: 1e5, step: 0.5 },
      { key: 'angle', label: 'Ángulo', symbol: '\\theta', unit: '°', value: 30, min: -80, max: 89, step: 0.5 },
      G_INPUT,
    ],
    presets: G_PRESETS,
    solve: (v) => {
      const th = v.angle! * DEG;
      const vx = v.v0! * Math.cos(th), vy = v.v0! * Math.sin(th);
      const disc = vy * vy + 2 * v.g! * v.h!;
      const t = (vy + Math.sqrt(disc)) / v.g!;
      const x = vx * t;
      const hmax = vy > 0 ? v.h! + (vy * vy) / (2 * v.g!) : v.h!;
      return {
        steps: [
          { title: 'Ecuaciones del movimiento', tex: String.raw`x = v_0\cos\theta\, t \qquad y = h + v_0\sin\theta\, t - \tfrac12 g t^2` },
          { title: 'Componentes', tex: String.raw`v_x = ${tn(vx)}\ \mathrm{m/s} \qquad v_y = ${tn(vy)}\ \mathrm{m/s}` },
          { title: 'Llega al suelo cuando y = 0', tex: String.raw`\tfrac12 g t^2 - v_y t - h = 0 \;\Rightarrow\; t = \frac{v_y + \sqrt{v_y^2 + 2gh}}{g} = \frac{${tn(vy)} + \sqrt{${tn(disc)}}}{${tn(v.g!)}} = ${tn(t)}\ \mathrm{s}`, note: 'La otra raíz es negativa y no tiene sentido físico.' },
          { title: 'Alcance horizontal', tex: String.raw`x = v_x\,t = ${tn(vx)}\cdot ${tn(t)} = ${tn(x)}\ \mathrm{m}` },
          { title: 'Altura máxima', tex: vy > 0 ? String.raw`h_{max} = h + \frac{v_y^2}{2g} = ${tn(v.h!)} + \frac{${tn(vy)}^2}{2\cdot ${tn(v.g!)}} = ${tn(hmax)}\ \mathrm{m}` : String.raw`v_y \le 0 \Rightarrow h_{max} = h = ${tn(hmax)}\ \mathrm{m}` },
        ],
        results: [
          { id: 't', label: 'Tiempo en el aire', symbol: 't', value: t, unit: 's' },
          { id: 'x', label: 'Alcance', symbol: 'x', value: x, unit: 'm' },
          { id: 'hmax', label: 'Altura máxima', symbol: 'h_{max}', value: hmax, unit: 'm' },
        ],
      };
    },
    sim: (v) => projectileBase(v, v.angle!),
    verify: (v) => projectileVerify(v, v.angle!),
  },
  {
    id: 'angle-for-range',
    topic: 'projectile-motion',
    title: 'Ángulo para llegar a una distancia',
    summary: 'Dos ángulos posibles (tenso y bombeado), o ninguno.',
    statement: (v) => `Un jugador chuta a ${v.v0} m/s y quiere que el balón caiga a ${v.R} m (g = ${v.g} m/s²). ¿Con qué ángulo debe chutar?`,
    inputs: [
      { key: 'v0', label: 'Velocidad inicial', symbol: 'v_0', unit: 'm/s', value: 20, min: 0.01, max: 1e5, step: 0.5 },
      { key: 'R', label: 'Distancia', symbol: 'R', unit: 'm', value: 30, min: 0.001, max: 1e9, step: 0.5 },
      G_INPUT,
    ],
    presets: G_PRESETS,
    solve: (v) => {
      const s2 = (v.g! * v.R!) / (v.v0! * v.v0!);
      const steps: SolutionStep[] = [
        { title: 'Alcance a igual altura', tex: String.raw`R = \frac{v_0^2 \sin 2\theta}{g} \;\Rightarrow\; \sin 2\theta = \frac{gR}{v_0^2} = \frac{${tn(v.g!)}\cdot ${tn(v.R!)}}{${tn(v.v0!)}^2} = ${tn(s2)}` },
      ];
      if (s2 > 1) {
        const Rmax = (v.v0! * v.v0!) / v.g!;
        steps.push({ title: 'No hay solución', tex: String.raw`\sin 2\theta > 1 \;\Rightarrow\; R_{max} = \frac{v_0^2}{g} = ${tn(Rmax)}\ \mathrm{m} < R`, note: 'Ni siquiera a 45° llega tan lejos: hace falta más velocidad.' });
        return { steps, results: [{ id: 'Rmax', label: 'Alcance máximo posible', symbol: 'R_{max}', value: Rmax, unit: 'm' }], impossible: `Con ${v.v0} m/s el alcance máximo es ${tn(Rmax).replace(/\\times 10\^\{(-?\d+)\}/, 'e$1')} m.` };
      }
      const a1 = Math.asin(s2) / 2 / DEG;
      const a2 = 90 - a1;
      steps.push({ title: 'Dos ángulos complementarios', tex: String.raw`\theta_1 = \tfrac12 \arcsin(${tn(s2)}) = ${tn(a1)}^\circ \qquad \theta_2 = 90^\circ - \theta_1 = ${tn(a2)}^\circ`, note: 'Ambos llegan al mismo sitio: el tenso tarda menos, el bombeado sube más.' });
      return {
        steps,
        results: [
          { id: 'a1', label: 'Ángulo tenso', symbol: '\\theta_1', value: a1, unit: '°' },
          { id: 'a2', label: 'Ángulo bombeado', symbol: '\\theta_2', value: a2, unit: '°' },
        ],
      };
    },
    sim: (v, s) => projectileBase(v, s.impossible ? 45 : s.results[0]!.value),
    verify: (v, s) => {
      if (s.impossible) return null;
      const a = projectileVerify(v, s.results[0]!.value);
      const b = projectileVerify(v, s.results[1]!.value);
      return { how: `Se lanzó dos veces con v₀ = ${v.v0} m/s, una con cada ángulo, y se midió dónde cae (alcances simulados: ${trim(a.values.x!.toFixed(2))} m y ${trim(b.values.x!.toFixed(2))} m).`, values: { a1: Math.abs(a.values.x! - v.R!) < 0.01 * v.R! + 0.01 ? s.results[0]!.value : NaN, a2: Math.abs(b.values.x! - v.R!) < 0.01 * v.R! + 0.01 ? s.results[1]!.value : NaN } };
    },
  },

  /* ----------------------------------------- orbits */
  {
    id: 'terminal-velocity',
    topic: 'projectile-motion',
    title: 'Velocidad límite al caer con aire',
    summary: 'Arrastre cuadrático: peso = rozamiento del aire.',
    statement: (v) => `Un objeto de ${v.m} kg con forma aproximada de esfera de ${v.d} m de diámetro (C_d = ${v.cd}) cae en el aire (ρ = ${v.rho} kg/m³, g = ${v.g} m/s²). ¿Qué velocidad límite alcanza y cuánto tarda en llegar al 99 % de ella?`,
    inputs: [
      { key: 'm', label: 'Masa', symbol: 'm', unit: 'kg', value: 80, min: 1e-6, max: 1e4, step: 0.1 },
      { key: 'd', label: 'Diámetro', symbol: 'd', unit: 'm', value: 0.6, min: 0.05, max: 100, step: 0.01 },
      { key: 'cd', label: 'Coeficiente de arrastre', symbol: 'C_d', unit: '', value: 1, min: 0.01, max: 10, step: 0.01 },
      { key: 'rho', label: 'Densidad del aire', symbol: '\\rho', unit: 'kg/m³', value: 1.225, min: 0.01, max: 2000, step: 0.001 },
      G_INPUT,
    ],
    presets: [
      { label: 'Paracaidista', values: { m: 80, d: 0.6, cd: 1, rho: 1.225 } },
      { label: 'Gota de lluvia (2 mm)', values: { m: 4.2e-6, d: 0.002, cd: 0.5, rho: 1.225 } },
      { label: 'Pelota de ping-pong', values: { m: 0.0027, d: 0.04, cd: 0.5, rho: 1.225 } },
      { label: 'Canica en agua', values: { m: 0.005, d: 0.016, cd: 0.47, rho: 1000 } },
    ],
    solve: (v) => {
      const A = (Math.PI * v.d * v.d) / 4;
      const vt = Math.sqrt((2 * v.m * v.g) / (v.rho * v.cd * A));
      const t99 = (vt / v.g) * Math.atanh(0.99);
      const y99 = ((vt * vt) / v.g) * Math.log(Math.cosh(Math.atanh(0.99)));
      return {
        steps: [
          { title: 'Fuerzas al caer', tex: String.raw`m\frac{dv}{dt} = m g - \tfrac12 \rho C_d A\, v^2`, note: 'El aire empuja hacia arriba con una fuerza que crece con v²; cuando iguala al peso, la velocidad deja de crecer.' },
          { title: 'Área frontal de la esfera', tex: String.raw`A = \frac{\pi d^2}{4} = \frac{\pi\cdot ${tn(v.d)}^2}{4} = ${tn(A)}\ \mathrm{m^2}` },
          { title: 'Velocidad límite (aceleración nula)', tex: String.raw`m g = \tfrac12\rho C_d A\, v_t^2 \;\Rightarrow\; v_t = \sqrt{\frac{2 m g}{\rho C_d A}} = \sqrt{\frac{2\cdot ${tn(v.m)}\cdot ${tn(v.g)}}{${tn(v.rho)}\cdot ${tn(v.cd)}\cdot ${tn(A)}}} = ${tn(vt)}\ \mathrm{m/s}` },
          { title: 'Cómo se acerca a ella', tex: String.raw`v(t) = v_t \tanh\!\left(\frac{g t}{v_t}\right) \;\Rightarrow\; t_{99} = \frac{v_t}{g}\,\mathrm{artanh}(0.99) = ${tn(t99)}\ \mathrm{s}`, note: 'Solución exacta de la ecuación anterior partiendo del reposo.' },
          { title: 'Altura que ha caído entonces', tex: String.raw`y = \frac{v_t^2}{g}\ln\cosh\!\left(\frac{g t}{v_t}\right) = ${tn(y99)}\ \mathrm{m}` },
        ],
        results: [
          { id: 'vt', label: 'Velocidad límite', symbol: 'v_t', value: vt, unit: 'm/s' },
          { id: 't99', label: 'Tiempo hasta el 99 %', symbol: 't_{99}', value: t99, unit: 's' },
          { id: 'y99', label: 'Caída hasta el 99 %', symbol: 'y_{99}', value: y99, unit: 'm' },
        ],
      };
    },
    sim: (v, s) => {
      const vt = s.results[0]!.value;
      return { v0: 0, angle: -90, h0: Math.min(1e6, Math.max(1e-9, (6 * vt * vt) / v.g)), hf: 0, planet: 'custom', g: v.g, drag: true, mass: v.m, diameter: v.d, cd: v.cd, rho: v.rho, wind: 0, thinning: false };
    },
    verify: (v, s) => {
      const vt = s.results[0]!.value;
      const p = { ...projectileModel.defaults, ...(problemsSim('terminal-velocity')(v, s) as Partial<ProjectileParams>) };
      let t99 = NaN, y99 = NaN;
      // Frames short compared with v_t/g, so the 99 % instant is resolved for any size of object.
      const { params } = projectileModel.validate(p);
      const st = projectileModel.createState(params);
      const dt = Math.min(projectileModel.dt(params), vt / v.g / 400);
      for (let i = 0; i < 2_000_000 && !st.impact; i++) {
        const prevV = Math.abs(st.y[3]!), prevT = st.t, prevY = st.y[1]!;
        projectileModel.step(st, params, dt);
        if (Number.isNaN(t99) && Math.abs(st.y[3]!) >= 0.99 * vt) {
          const f = (0.99 * vt - prevV) / (Math.abs(st.y[3]!) - prevV);
          t99 = prevT + f * (st.t - prevT);
          y99 = params.h0 - (prevY + f * (st.y[1]! - prevY));
        }
      }
      if (!st.impact) return null;
      return { how: `Se dejó caer el objeto desde ${tn(p.h0).replace(/\\times 10\^\{(-?\d+)\}/, 'e$1')} m con arrastre (RK4): se midió la velocidad al llegar al suelo y cuándo alcanzó el 99 % de v_t.`, values: { vt: Math.abs(st.impact.vy), t99, y99 } };
    },
  },
  {
    id: 'drag-range',
    topic: 'projectile-motion',
    title: 'Alcance con resistencia del aire y viento',
    summary: 'Sin fórmula cerrada: se resuelve numéricamente y se compara con el caso ideal.',
    statement: (v) => `Se lanza una pelota de ${v.m} kg y ${v.d} m de diámetro (C_d = ${v.cd}) a ${v.v0} m/s con ${v.angle}° de inclinación, con un viento horizontal de ${v.w} m/s (positivo a favor; ρ = ${v.rho} kg/m³, g = ${v.g} m/s²). ¿Hasta dónde llega? ¿Cuánto le quita el aire respecto al tiro ideal?`,
    inputs: [
      { key: 'v0', label: 'Velocidad inicial', symbol: 'v_0', unit: 'm/s', value: 25, min: 0.01, max: 1e4, step: 0.5 },
      { key: 'angle', label: 'Ángulo', symbol: '\\theta', unit: '°', value: 40, min: 1, max: 89, step: 0.5 },
      { key: 'm', label: 'Masa', symbol: 'm', unit: 'kg', value: 0.43, min: 1e-6, max: 1e6, step: 0.01 },
      { key: 'd', label: 'Diámetro', symbol: 'd', unit: 'm', value: 0.22, min: 1e-4, max: 100, step: 0.01 },
      { key: 'cd', label: 'Coeficiente de arrastre', symbol: 'C_d', unit: '', value: 0.25, min: 0.01, max: 10, step: 0.01 },
      { key: 'w', label: 'Viento (+ a favor)', symbol: 'w', unit: 'm/s', value: 0, min: -1e3, max: 1e3, step: 0.5 },
      { key: 'rho', label: 'Densidad del aire', symbol: '\\rho', unit: 'kg/m³', value: 1.225, min: 0.01, max: 2000, step: 0.001 },
      G_INPUT,
    ],
    presets: [
      { label: 'Balón de fútbol', values: { v0: 25, angle: 40, m: 0.43, d: 0.22, cd: 0.25, w: 0 } },
      { label: 'Contra el viento', values: { v0: 25, angle: 40, m: 0.43, d: 0.22, cd: 0.25, w: -10 } },
      { label: 'Pelota de golf', values: { v0: 70, angle: 15, m: 0.046, d: 0.043, cd: 0.25, w: 0 } },
      { label: 'Volante de bádminton', values: { v0: 50, angle: 30, m: 0.005, d: 0.06, cd: 0.6, w: 0 } },
    ],
    solve: (v) => {
      const p = dragParams(v);
      const ideal = idealSolution(p);
      const { state } = predictTrajectory(p, 50);
      const k = dragFactor(p);
      const R = state.impact ? state.impact.x : NaN;
      const T = state.impact ? state.impact.t : NaN;
      const H = state.apex ? state.apex.y : state.maxY;
      const Ri = ideal.range ?? NaN;
      return {
        steps: [
          { title: 'Ecuaciones con arrastre cuadrático', tex: String.raw`\frac{d\vec v}{dt} = \vec g - k\,|\vec v - \vec w|\,(\vec v - \vec w),\qquad k = \frac{\rho C_d A}{2m}`, note: 'El aire frena según la velocidad relativa al aire (v − w). Las dos componentes quedan acopladas: no hay una fórmula cerrada para el alcance.' },
          { title: 'Factor de arrastre', tex: String.raw`A = \frac{\pi d^2}{4} = ${tn((Math.PI * v.d * v.d) / 4)}\ \mathrm{m^2} \qquad k = ${tn(k)}\ \mathrm{m^{-1}}` },
          { title: 'Sin aire (referencia)', tex: String.raw`R_{ideal} = \frac{v_0^2\sin 2\theta}{g} = ${tn(Ri)}\ \mathrm{m}` },
          { title: 'Integración numérica (RK4)', tex: String.raw`R = ${tn(R)}\ \mathrm{m}\qquad t = ${tn(T)}\ \mathrm{s}\qquad h_{max} = ${tn(H)}\ \mathrm{m}`, note: 'Se avanza la trayectoria en pasos pequeños con el método de Runge-Kutta de orden 4 y el impacto se localiza con interpolación de Hermite (el mismo cálculo que el laboratorio).' },
          { title: 'Efecto del aire', tex: String.raw`\frac{R}{R_{ideal}} = ${tn(R / Ri)}\;\Rightarrow\; \text{el aire le quita un } ${tn(Math.max(0, (1 - R / Ri) * 100), 3)}\,\%` },
        ],
        results: [
          { id: 'x', label: 'Alcance', symbol: 'R', value: R, unit: 'm' },
          { id: 't', label: 'Tiempo de vuelo', symbol: 't', value: T, unit: 's' },
          { id: 'hmax', label: 'Altura máxima', symbol: 'h_{max}', value: H, unit: 'm' },
          { id: 'Ri', label: 'Alcance sin aire', symbol: 'R_{ideal}', value: Ri, unit: 'm' },
        ],
      };
    },
    sim: (v) => ({ ...dragParams(v) }),
    verify: (v) => {
      const { s } = runModel<ProjectileParams, ProjectileState>(projectileModel, dragParams(v), () => false);
      if (!s.impact) return null;
      return { how: 'Se lanzó la pelota en el laboratorio, con arrastre y viento, y se midió dónde y cuándo cae y su altura máxima.', values: { x: s.impact.x, t: s.impact.t, hmax: s.apex ? s.apex.y : s.maxY } };
    },
  },
  {
    id: 'circular-orbit',
    topic: 'gravity-orbits',
    title: 'Satélite en órbita circular',
    summary: 'Velocidad orbital y periodo a una altura dada.',
    statement: (v) => `Un satélite describe una órbita circular a ${v.alt} km de altura sobre un planeta de masa ${tn(v.M!).replace(/\\times 10\^\{(-?\d+)\}/, '·10^$1')} kg y radio ${v.R} km. Calcula su velocidad y su periodo.`,
    inputs: [{ key: 'alt', label: 'Altura sobre la superficie', symbol: 'h', unit: 'km', value: 400, min: 1e-3, max: 1e12, step: 1 }, M_INPUT, R_INPUT],
    presets: BODY_PRESETS,
    solve: (v) => {
      const r = (v.R! + v.alt!) * 1000;
      const GM = G_SI * v.M!;
      const vel = Math.sqrt(GM / r);
      const T = (2 * Math.PI * r) / vel;
      return {
        steps: [
          { title: 'Radio de la órbita', tex: String.raw`r = R + h = ${tn(v.R!)} + ${tn(v.alt!)} = ${tn(v.R! + v.alt!)}\ \mathrm{km} = ${tn(r)}\ \mathrm{m}` },
          { title: 'La gravedad hace de fuerza centrípeta', tex: String.raw`\frac{GMm}{r^2} = \frac{m v^2}{r} \;\Rightarrow\; v = \sqrt{\frac{GM}{r}} = \sqrt{\frac{${tn(G_SI)}\cdot ${tn(v.M!)}}{${tn(r)}}} = ${tn(vel)}\ \mathrm{m/s}`, note: 'La masa del satélite se cancela: no influye.' },
          { title: 'Periodo', tex: String.raw`T = \frac{2\pi r}{v} = ${tn(T)}\ \mathrm{s} = ${tn(T / 60)}\ \mathrm{min}` },
        ],
        results: [
          { id: 'v', label: 'Velocidad orbital', symbol: 'v', value: vel, unit: 'm/s' },
          { id: 'T', label: 'Periodo', symbol: 'T', value: T, unit: 's' },
        ],
        impossible: vel >= C_LIGHT ? FASTER_THAN_LIGHT : undefined,
      };
    },
    sim: (v, s) => orbitParams(v, v.R! + v.alt!, s.results[0]!.value, s.results[1]!.value),
    verify: (v, s) => {
      const T = measureOrbitPeriod(v, v.R! + v.alt!, s.results[0]!.value, s.results[1]!.value);
      return T === undefined ? null : { how: 'Se lanzó el satélite con esa velocidad y se integró la órbita (Velocity Verlet) hasta completar una vuelta.', values: { T, v: s.results[0]!.value } };
    },
  },
  {
    id: 'escape-velocity',
    topic: 'gravity-orbits',
    title: 'Velocidad de escape',
    summary: 'Velocidad mínima para no volver nunca.',
    statement: (v) => `¿Con qué velocidad mínima hay que lanzar un objeto desde ${v.alt} km de altura para que escape de la gravedad de un planeta de masa ${tn(v.M!).replace(/\\times 10\^\{(-?\d+)\}/, '·10^$1')} kg y radio ${v.R} km?`,
    inputs: [{ key: 'alt', label: 'Altura de lanzamiento', symbol: 'h', unit: 'km', value: 0, min: 0, max: 1e12, step: 1 }, M_INPUT, R_INPUT],
    presets: BODY_PRESETS,
    solve: (v) => {
      const r = (v.R! + v.alt!) * 1000;
      const GM = G_SI * v.M!;
      const ve = Math.sqrt((2 * GM) / r);
      return {
        steps: [
          { title: 'Condición de escape: energía total cero', tex: String.raw`E = \tfrac12 m v^2 - \frac{GMm}{r} = 0` },
          { title: 'Despeja v', tex: String.raw`v_{esc} = \sqrt{\frac{2GM}{r}} = \sqrt{\frac{2\cdot ${tn(G_SI)}\cdot ${tn(v.M!)}}{${tn(r)}}} = ${tn(ve)}\ \mathrm{m/s}`, note: 'Es √2 veces la velocidad de una órbita circular a esa distancia, y no depende de la dirección de lanzamiento (sin atmósfera).' },
        ],
        results: [{ id: 'vesc', label: 'Velocidad de escape', symbol: 'v_{esc}', value: ve, unit: 'm/s' }],
        impossible: ve >= C_LIGHT ? FASTER_THAN_LIGHT : undefined,
      };
    },
    sim: (v, s) => orbitParams(v, Math.max(v.R! * 1.001, v.R! + v.alt!), s.results[0]!.value * 1.001, null),
    verify: (v, s) => {
      const r = (v.R! + v.alt!) * 1000;
      const el = elementsFrom(G_SI * v.M!, Float64Array.of(r, 0, 0, s.results[0]!.value));
      return { how: `Con esa velocidad, la órbita que calcula el simulador tiene excentricidad e = ${el.e.toFixed(4)} (parabólica: justo en el límite entre volver y escapar).`, values: { vesc: Math.abs(el.e - 1) < 1e-3 ? s.results[0]!.value : NaN } };
    },
  },
  {
    id: 'geostationary',
    topic: 'gravity-orbits',
    title: 'Órbita con un periodo dado',
    summary: 'Tercera ley de Kepler: radio y altura para un periodo (p. ej. geoestacionaria).',
    statement: (v) => `¿A qué altura debe orbitar un satélite para dar una vuelta cada ${v.Th} horas alrededor de un planeta de masa ${tn(v.M!).replace(/\\times 10\^\{(-?\d+)\}/, '·10^$1')} kg y radio ${v.R} km?`,
    inputs: [{ key: 'Th', label: 'Periodo', symbol: 'T', unit: 'h', value: 23.93, min: 1e-3, max: 1e9, step: 0.01 }, M_INPUT, R_INPUT],
    presets: BODY_PRESETS,
    solve: (v) => {
      const T = v.Th! * 3600;
      const GM = G_SI * v.M!;
      const r = Math.cbrt((GM * T * T) / (4 * Math.PI * Math.PI));
      const h = r / 1000 - v.R!;
      const vel = (2 * Math.PI * r) / T;
      return {
        steps: [
          { title: 'Tercera ley de Kepler (órbita circular)', tex: String.raw`T^2 = \frac{4\pi^2}{GM} r^3 \;\Rightarrow\; r = \sqrt[3]{\frac{GM\,T^2}{4\pi^2}}` },
          { title: 'Sustituye (T en segundos)', tex: String.raw`r = \sqrt[3]{\frac{${tn(G_SI)}\cdot ${tn(v.M!)}\cdot (${tn(T)})^2}{4\pi^2}} = ${tn(r)}\ \mathrm{m}` },
          { title: 'Altura sobre la superficie', tex: String.raw`h = r - R = ${tn(r / 1000)} - ${tn(v.R!)} = ${tn(h)}\ \mathrm{km}`, note: h < 0 ? 'La órbita quedaría bajo la superficie: ese periodo es imposible para este planeta.' : undefined },
          { title: 'Velocidad orbital', tex: String.raw`v = \frac{2\pi r}{T} = ${tn(vel)}\ \mathrm{m/s}` },
        ],
        results: [
          { id: 'h', label: 'Altura', symbol: 'h', value: h, unit: 'km' },
          { id: 'v', label: 'Velocidad', symbol: 'v', value: vel, unit: 'm/s' },
          { id: 'T', label: 'Periodo (comprobación)', symbol: 'T', value: T, unit: 's' },
        ],
        impossible: h < 0 ? 'Ese periodo exigiría orbitar por debajo de la superficie.' : vel >= C_LIGHT ? FASTER_THAN_LIGHT : undefined,
      };
    },
    sim: (v, s) => orbitParams(v, Math.max(v.R! * 1.01, v.R! + s.results[0]!.value), s.results[1]!.value, s.results[2]!.value),
    verify: (v, s) => {
      if (s.impossible) return null;
      const T = measureOrbitPeriod(v, v.R! + s.results[0]!.value, s.results[1]!.value, s.results[2]!.value);
      return T === undefined ? null : { how: 'Se colocó el satélite a esa altura con esa velocidad y se midió cuánto tarda en dar una vuelta.', values: { T } };
    },
  },

  /* ----------------------------------------- pendulum */
  {
    id: 'pendulum-period',
    topic: 'pendulum',
    title: 'Periodo de un péndulo',
    summary: 'Periodo y frecuencia para oscilaciones pequeñas.',
    statement: (v) => `Un péndulo simple de ${v.L} m oscila con amplitud pequeña en un lugar donde g = ${v.g} m/s². ¿Cuál es su periodo y su frecuencia?`,
    inputs: [{ key: 'L', label: 'Longitud', symbol: 'L', unit: 'm', value: 1, min: 1e-3, max: 1e6, step: 0.01 }, G_INPUT],
    presets: G_PRESETS,
    solve: (v) => {
      const T = 2 * Math.PI * Math.sqrt(v.L! / v.g!);
      return {
        steps: [
          { title: 'Fórmula de oscilaciones pequeñas', tex: String.raw`T = 2\pi\sqrt{\frac{L}{g}} = 2\pi\sqrt{\frac{${tn(v.L!)}}{${tn(v.g!)}}} = ${tn(T)}\ \mathrm{s}`, note: 'Válida si la amplitud es pequeña (menos de unos 15°). No depende de la masa.' },
          { title: 'Frecuencia', tex: String.raw`f = \frac{1}{T} = ${tn(1 / T)}\ \mathrm{Hz}` },
        ],
        results: [
          { id: 'T', label: 'Periodo', symbol: 'T', value: T, unit: 's' },
          { id: 'f', label: 'Frecuencia', symbol: 'f', value: 1 / T, unit: 'Hz' },
        ],
      };
    },
    sim: (v) => ({ L: v.L, g: v.g, planet: 'custom', theta0: 5, omega0: 0, b: 0, driveA: 0, showSmallAngle: false }),
    verify: (v) => {
      const { T } = pendulumMeasure(v.L!, v.g!, 5);
      return T === null ? null : { how: 'Se soltó el péndulo desde 5° y se cronometró el tiempo entre pasos por la vertical (ecuación no lineal completa, RK4).', values: { T, f: 1 / T } };
    },
  },
  {
    id: 'pendulum-length',
    topic: 'pendulum',
    title: 'Longitud para un periodo dado',
    summary: 'Despejar L de la fórmula del periodo.',
    statement: (v) => `¿Qué longitud debe tener un péndulo para que su periodo sea de ${v.T} s, si g = ${v.g} m/s²?`,
    inputs: [{ key: 'T', label: 'Periodo deseado', symbol: 'T', unit: 's', value: 2, min: 1e-3, max: 1e5, step: 0.01 }, G_INPUT],
    presets: G_PRESETS,
    solve: (v) => {
      const L = (v.g! * v.T! * v.T!) / (4 * Math.PI * Math.PI);
      return {
        steps: [
          { title: 'Despeja L', tex: String.raw`T = 2\pi\sqrt{\frac{L}{g}} \;\Rightarrow\; L = \frac{g\,T^2}{4\pi^2}` },
          { title: 'Sustituye', tex: String.raw`L = \frac{${tn(v.g!)}\cdot ${tn(v.T!)}^2}{4\pi^2} = ${tn(L)}\ \mathrm{m}`, note: 'Un péndulo de periodo 2 s en la Tierra (el "péndulo que bate segundos") mide casi 1 m.' },
        ],
        results: [{ id: 'L', label: 'Longitud', symbol: 'L', value: L, unit: 'm' }],
        impossible: L < 0.1 || L > 10 ? 'El simulador admite longitudes de 0.1 a 10 m.' : undefined,
      };
    },
    sim: (v, s) => ({ L: Math.min(10, Math.max(0.1, s.results[0]!.value)), g: v.g, planet: 'custom', theta0: 5, omega0: 0, b: 0, driveA: 0 }),
    verify: (v, s) => {
      if (s.impossible) return null;
      const { T } = pendulumMeasure(s.results[0]!.value, v.g!, 5);
      return T === null ? null : { how: `Se simuló un péndulo de ${s.results[0]!.value.toFixed(3)} m y se midió su periodo: ${T.toFixed(4)} s (objetivo ${v.T} s).`, values: { L: Math.abs(T - v.T!) / v.T! < 0.002 ? s.results[0]!.value : NaN } };
    },
  },
  {
    id: 'pendulum-speed',
    topic: 'pendulum',
    title: 'Velocidad en el punto más bajo',
    summary: 'Conservación de la energía mecánica.',
    statement: (v) => `Se suelta un péndulo de ${v.L} m desde ${v.theta}° respecto a la vertical (g = ${v.g} m/s²). ¿Con qué velocidad pasa por el punto más bajo?`,
    inputs: [
      { key: 'L', label: 'Longitud', symbol: 'L', unit: 'm', value: 1.5, min: 1e-3, max: 1e6, step: 0.01 },
      { key: 'theta', label: 'Ángulo inicial', symbol: '\\theta_0', unit: '°', value: 40, min: 1, max: 179, step: 0.5 },
      G_INPUT,
    ],
    presets: G_PRESETS,
    solve: (v) => {
      const dh = v.L! * (1 - Math.cos(v.theta! * DEG));
      const vel = Math.sqrt(2 * v.g! * dh);
      return {
        steps: [
          { title: 'Altura que baja la masa', tex: String.raw`\Delta h = L(1 - \cos\theta_0) = ${tn(v.L!)}\,(1 - \cos ${tn(v.theta!)}^\circ) = ${tn(dh)}\ \mathrm{m}` },
          { title: 'La energía potencial se convierte en cinética', tex: String.raw`m g \Delta h = \tfrac12 m v^2 \;\Rightarrow\; v = \sqrt{2 g \Delta h} = \sqrt{2\cdot ${tn(v.g!)}\cdot ${tn(dh)}} = ${tn(vel)}\ \mathrm{m/s}`, note: 'Vale para cualquier amplitud (no necesita la aproximación de ángulo pequeño) si no hay rozamiento.' },
        ],
        results: [{ id: 'v', label: 'Velocidad máxima', symbol: 'v_{max}', value: vel, unit: 'm/s' }],
      };
    },
    sim: (v) => ({ L: v.L, g: v.g, planet: 'custom', theta0: v.theta, omega0: 0, b: 0, driveA: 0, showVelocity: true }),
    verify: (v) => {
      const { vmax } = pendulumMeasure(v.L!, v.g!, v.theta!);
      return { how: 'Se integró el movimiento y se registró la mayor velocidad lineal de la masa (ω·L).', values: { v: vmax } };
    },
  },

  /* ----------------------------------------- electric */
  {
    id: 'coulomb-force',
    topic: 'electric-field',
    title: 'Fuerza entre dos cargas',
    summary: 'Ley de Coulomb: módulo y si se atraen o se repelen.',
    statement: (v) => `Dos cargas puntuales de ${v.q1} µC y ${v.q2} µC están separadas ${v.d} m en el vacío. ¿Con qué fuerza interaccionan? ¿Se atraen o se repelen?`,
    inputs: [
      { key: 'q1', label: 'Carga 1', symbol: 'q_1', unit: 'µC', value: 3, min: -1e8, max: 1e8, step: 0.1 },
      { key: 'q2', label: 'Carga 2', symbol: 'q_2', unit: 'µC', value: -2, min: -1e8, max: 1e8, step: 0.1 },
      { key: 'd', label: 'Distancia', symbol: 'd', unit: 'm', value: 0.5, min: 1e-15, max: 1e7, step: 0.01 },
    ],
    solve: (v) => {
      const q1 = v.q1! * MICRO, q2 = v.q2! * MICRO;
      const F = (K_COULOMB * Math.abs(q1 * q2)) / (v.d! * v.d!);
      const kind = q1 * q2 > 0 ? 'Se repelen (mismo signo)' : q1 * q2 < 0 ? 'Se atraen (signos opuestos)' : 'No hay fuerza (una carga es nula)';
      return {
        steps: [
          { title: 'Pasa las cargas a culombios', tex: String.raw`q_1 = ${tn(q1)}\ \mathrm{C} \qquad q_2 = ${tn(q2)}\ \mathrm{C}` },
          { title: 'Ley de Coulomb', tex: String.raw`F = k\,\frac{|q_1 q_2|}{d^2} = ${tn(K_COULOMB)}\cdot\frac{|${tn(q1)}\cdot ${tn(q2)}|}{${tn(v.d!)}^2} = ${tn(F)}\ \mathrm{N}` },
          { title: 'Sentido', tex: String.raw`\text{${kind}}` },
        ],
        results: [{ id: 'F', label: 'Fuerza', symbol: 'F', value: F, unit: 'N' }],
      };
    },
    sim: (v) => {
      const u = unitsFor([v.d! / 2], [v.q1!, v.q2!]);
      const L = metresPer(u), Q = coulombsPer(u) / MICRO;
      return {
        ...u,
        charges: [{ id: 'q1', x: -v.d! / 2 / L, y: 0, q: v.q1! / Q }, { id: 'q2', x: v.d! / 2 / L, y: 0, q: v.q2! / Q }],
          probeB: null, testEnabled: false, showLines: true, showVectors: true, showEquipotentials: false, showPotential: false,
      };
    },
    verify: (v, s) => {
      // The lab's own scene (in the units it chose), with q₂ removed: the field of q₁ where q₂ sits.
      const lab = PROBLEMS.find((x) => x.id === 'coulomb-force')!.sim(v, s) as unknown as { charges: Charge[] } & ReturnType<typeof unitsFor>;
      const [c1, c2] = lab.charges as [Charge, Charge];
      const E = physicalField({ ...lab, charges: [c1] }, c2.x, c2.y, 0);
      return { how: `El simulador (en ${lab.lengthUnit} y ${lab.chargeUnit}) calculó el campo que crea q₁ en la posición de q₂ y lo multiplicó por q₂ (F = q₂·E).`, values: { F: Math.abs(E.Ex * v.q2! * MICRO) } };
    },
  },
  {
    id: 'field-two-charges',
    topic: 'electric-field',
    title: 'Campo y potencial de dos cargas',
    summary: 'Superposición: componentes de E, módulo y potencial en un punto.',
    statement: (v) => `Una carga de ${v.q1} µC está en (${v.x1}, 0) m y otra de ${v.q2} µC en (${v.x2}, 0) m. Calcula el campo eléctrico y el potencial en el punto P(${v.px}, ${v.py}) m.`,
    inputs: [
      { key: 'q1', label: 'Carga 1', symbol: 'q_1', unit: 'µC', value: 2, min: -1e8, max: 1e8, step: 0.1 },
      { key: 'x1', label: 'Posición de q₁ (x)', symbol: 'x_1', unit: 'm', value: -1, min: -1e7, max: 1e7, step: 0.1 },
      { key: 'q2', label: 'Carga 2', symbol: 'q_2', unit: 'µC', value: -2, min: -1e8, max: 1e8, step: 0.1 },
      { key: 'x2', label: 'Posición de q₂ (x)', symbol: 'x_2', unit: 'm', value: 1, min: -1e7, max: 1e7, step: 0.1 },
      { key: 'px', label: 'Punto P (x)', symbol: 'P_x', unit: 'm', value: 0, min: -1e7, max: 1e7, step: 0.1 },
      { key: 'py', label: 'Punto P (y)', symbol: 'P_y', unit: 'm', value: 1, min: -1e7, max: 1e7, step: 0.1 },
    ],
    solve: (v) => {
      const parts = [{ q: v.q1!, x: v.x1! }, { q: v.q2!, x: v.x2! }].map(({ q, x }) => {
        const dx = v.px! - x, dy = v.py!;
        const r = Math.hypot(dx, dy);
        const E = (K_COULOMB * q * MICRO) / (r * r);
        return { r, dx, dy, E, Ex: (E * dx) / r, Ey: (E * dy) / r, V: (K_COULOMB * q * MICRO) / r };
      });
      const [a, b] = parts as [typeof parts[0], typeof parts[0]];
      const Ex = a.Ex + b.Ex, Ey = a.Ey + b.Ey, E = Math.hypot(Ex, Ey), V = a.V + b.V;
      const zero = a.r < 1e-9 || b.r < 1e-9;
      return {
        steps: [
          { title: 'Distancias de cada carga a P', tex: String.raw`r_1 = \sqrt{(${tn(a.dx)})^2 + (${tn(a.dy)})^2} = ${tn(a.r)}\ \mathrm{m} \qquad r_2 = ${tn(b.r)}\ \mathrm{m}` },
          { title: 'Campo de cada carga (con signo, dirección r̂ desde la carga hacia P)', tex: String.raw`E_i = k\frac{q_i}{r_i^2}:\quad E_1 = ${tn(a.E)}\ \mathrm{N/C} \qquad E_2 = ${tn(b.E)}\ \mathrm{N/C}` },
          { title: 'Componentes y suma vectorial', tex: String.raw`E_x = E_1\frac{\Delta x_1}{r_1} + E_2\frac{\Delta x_2}{r_2} = ${tn(Ex)} \qquad E_y = ${tn(Ey)}\ \mathrm{N/C}` },
          { title: 'Módulo', tex: String.raw`|\vec E| = \sqrt{E_x^2 + E_y^2} = ${tn(E)}\ \mathrm{N/C}` },
          { title: 'Potencial (escalar: se suman sin vectores)', tex: String.raw`V = k\frac{q_1}{r_1} + k\frac{q_2}{r_2} = ${tn(a.V)} + (${tn(b.V)}) = ${tn(V)}\ \mathrm{V}` },
        ],
        results: [
          { id: 'Ex', label: 'Componente x', symbol: 'E_x', value: Ex, unit: 'N/C' },
          { id: 'Ey', label: 'Componente y', symbol: 'E_y', value: Ey, unit: 'N/C' },
          { id: 'E', label: 'Módulo del campo', symbol: '|\\vec E|', value: E, unit: 'N/C' },
          { id: 'V', label: 'Potencial', symbol: 'V', value: V, unit: 'V' },
        ],
        impossible: zero ? 'El punto P coincide con una carga: el campo no está definido ahí.' : undefined,
      };
    },
    sim: (v) => {
      const u = unitsFor([v.x1!, v.x2!, v.px!, v.py!], [v.q1!, v.q2!]);
      const L = metresPer(u), Q = coulombsPer(u) / MICRO;
      return {
        ...u,
        charges: [{ id: 'q1', x: v.x1! / L, y: 0, q: v.q1! / Q }, { id: 'q2', x: v.x2! / L, y: 0, q: v.q2! / Q }].filter((c) => c.q !== 0),
        probeA: { x: v.px! / L, y: v.py! / L }, probeB: null, testEnabled: false, showLines: true, showVectors: false, showEquipotentials: true, showPotential: true,
      };
    },
    verify: (v, s) => {
      if (s.impossible) return null;
      const lab = PROBLEMS.find((x) => x.id === 'field-two-charges')!.sim(v, s) as unknown as { charges: Charge[]; probeA: { x: number; y: number } } & ReturnType<typeof unitsFor>;
      const f = physicalField(lab, lab.probeA.x, lab.probeA.y, 0);
      return { how: `El laboratorio de campo eléctrico (en ${lab.lengthUnit} y ${lab.chargeUnit}) evaluó la superposición en P (la sonda A de la escena).`, values: { Ex: f.Ex, Ey: f.Ey, E: Math.hypot(f.Ex, f.Ey), V: f.V } };
    },
  },
];

export const TOPICS: TopicInfo[] = [...CORE_TOPICS, ...TOPIC_MODULES.map((m) => m.topic)];
PROBLEMS.push(...TOPIC_MODULES.flatMap((m) => m.problems));

export function getProblem(id: string): Problem | undefined {
  return PROBLEMS.find((p) => p.id === id);
}

export function defaultValues(p: Problem): V {
  return Object.fromEntries(p.inputs.map((i) => [i.key, i.value])) as unknown as V;
}

/** Clamp user values to each input's range; non-numbers fall back to the default. */
export function sanitizeValues(p: Problem, raw: Record<string, unknown>): V {
  const out: Record<string, number> = {};
  for (const i of p.inputs) {
    const n = typeof raw[i.key] === 'number' ? (raw[i.key] as number) : Number(raw[i.key]);
    out[i.key] = Number.isFinite(n) ? Math.min(i.max, Math.max(i.min, n)) : i.value;
  }
  return out as unknown as V;
}

export const PROBLEM_MODELS: Record<Topic, AnyModel> = {
  'projectile-motion': projectileModel as AnyModel,
  'gravity-orbits': orbitModel as AnyModel,
  pendulum: pendulumModel as AnyModel,
  'electric-field': electricModel as AnyModel,
  ...Object.fromEntries(TOPIC_MODULES.map((m) => [m.topic.id, m.model])),
};

/** Encode lab parameters for the `?p=` route parameter. */
export function encodeParams(params: Record<string, unknown>): string {
  return JSON.stringify(params);
}
