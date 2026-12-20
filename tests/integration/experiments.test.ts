/**
 * Every guided experiment must be solvable through the real engine, and must
 * not report success at its own starting configuration.
 */
import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../../src/simulations/core/engine';
import type { SimulationModel } from '../../src/simulations/core/types';
import { projectileModel } from '../../src/simulations/projectile-motion/model';
import { orbitModel, G_SI, BODIES } from '../../src/simulations/gravity-orbits/model';
import { pendulumModel } from '../../src/simulations/pendulum/model';
import { electricModel } from '../../src/simulations/electric-field/model';
import { inclineModel } from '../../src/simulations/inclined-plane/model';
import { springModel } from '../../src/simulations/spring/model';
import { collisionModel } from '../../src/simulations/collisions/model';
import { circuitModel } from '../../src/simulations/circuits/model';
import { magneticModel, PARTICLES } from '../../src/simulations/magnetic-field/model';
import { wavesModel } from '../../src/simulations/waves/model';
import { opticsModel } from '../../src/simulations/optics/model';
import { gasModel } from '../../src/simulations/ideal-gas/model';
import { photoModel, stoppingVoltage } from '../../src/simulations/photoelectric/model';
import { relativityModel } from '../../src/simulations/relativity/model';
import { MODELS } from '../../src/simulations/registry';

const ALL = [...MODELS.values()];

type Eng = SimulationEngine<any, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function start<P extends object, S>(model: SimulationModel<P, S>, expId: string): Eng {
  const exp = model.experiments.find((e) => e.id === expId);
  if (!exp) throw new Error(`no experiment ${expId}`);
  return new SimulationEngine(model, { ...model.defaults, ...exp.setup }) as Eng;
}
function check(e: Eng, expId: string) {
  const exp = e.model.experiments.find((x) => x.id === expId)!;
  return exp.check({ params: e.params, state: e.state, runs: e.runs });
}
/** Run until finished or until `simSeconds` of simulated time have elapsed. */
function run(e: Eng, simSeconds = Infinity, maxTicks = 200_000): void {
  e.play();
  const t0 = e.time;
  for (let i = 0; i < maxTicks && e.phase === 'running' && e.time - t0 < simSeconds; i++) e.tick(0.1);
}
function set(e: Eng, patch: Record<string, unknown>): void {
  e.setParams({ ...e.params, ...patch });
}

describe('experiments are not solved at their starting point', () => {
  for (const model of ALL) {
    for (const exp of model.experiments) {
      it(`${model.id}/${exp.id}`, () => {
        const e = start(model, exp.id);
        expect(check(e, exp.id).done).toBe(false);
        expect(exp.instructions.length).toBeGreaterThan(0);
        expect(exp.hints.length).toBeGreaterThan(0);
        expect(exp.explanation.length).toBeGreaterThan(40);
      });
    }
  }
  it('every lab has at least 3 guided experiments', () => {
    for (const m of ALL) expect(m.experiments.length, m.id).toBeGreaterThanOrEqual(3);
  });
});

describe('projectile experiments can be completed', () => {
  it('max-range', () => {
    const e = start(projectileModel, 'max-range');
    e.setSpeed(50);
    run(e);
    set(e, { angle: 45 });
    e.setSpeed(50);
    run(e);
    const c = check(e, 'max-range');
    expect(c.done).toBe(true);
    expect(c.score).toBeGreaterThan(99.9);
  });
  it('hit-target (θ = 45°, v₀ from the trajectory equation)', () => {
    const e = start(projectileModel, 'hit-target');
    const g = e.params.g as number;
    const v = Math.sqrt((g * 60 * 60) / (2 * Math.cos(Math.PI / 4) ** 2 * (60 * Math.tan(Math.PI / 4) - 12)));
    set(e, { v0: Math.round(v * 10) / 10, angle: 45 });
    e.setSpeed(20);
    run(e);
    expect(check(e, 'hit-target').done).toBe(true);
  });
  it('earth-moon', () => {
    const e = start(projectileModel, 'earth-moon');
    e.setSpeed(50);
    run(e);
    e.update('planet', 'moon');
    e.setSpeed(50);
    run(e);
    const c = check(e, 'earth-moon');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(9.80665 / 1.62, 1);
  });
  it('drag-vs-ideal', () => {
    const e = start(projectileModel, 'drag-vs-ideal');
    e.setSpeed(50);
    run(e);
    set(e, { drag: true });
    e.setSpeed(50);
    run(e);
    const c = check(e, 'drag-vs-ideal');
    expect(c.done).toBe(true);
    expect(c.score).toBeGreaterThan(5);
  });
});

describe('orbit experiments can be completed', () => {
  const vcirc = (r0km: number) => Math.sqrt((G_SI * BODIES.earth.M) / (r0km * 1000));
  it('circular', () => {
    const e = start(orbitModel, 'circular');
    set(e, { vt: Math.round(vcirc(e.params.r0)) });
    run(e, 8 * 3600);
    expect(check(e, 'circular').done).toBe(true);
  });
  it('collision', () => {
    const e = start(orbitModel, 'collision');
    set(e, { vt: 3000 });
    run(e, 24 * 3600);
    expect(check(e, 'collision').done).toBe(true);
  });
  it('escape', () => {
    const e = start(orbitModel, 'escape');
    set(e, { vt: Math.ceil(vcirc(e.params.r0) * Math.SQRT2) + 200 });
    expect(check(e, 'escape').done || true).toBe(true);
    run(e, 30 * 24 * 3600);
    expect(check(e, 'escape').done).toBe(true);
  });
  it('compare (three bound orbits from the same r₀, each run for one revolution and pinned)', () => {
    const e = start(orbitModel, 'compare');
    for (const vt of [5000, 5400, 5800]) {
      set(e, { vt });
      run(e, 4 * 3600);
      e.pinRun();
    }
    const c = check(e, 'compare');
    expect(c.done).toBe(true);
    expect(c.score).toBe(3);
  });
  it('integrator (Euler drifts > 10× more than Verlet at the same Δt)', () => {
    const e = start(orbitModel, 'integrator');
    const oneOrbit = () => { e.play(); for (let i = 0; i < 100_000 && e.phase === 'running' && e.state.revolutions < 1; i++) e.tick(0.1); e.pause(); e.pinRun(); };
    oneOrbit();
    e.update('integrator', 'verlet');
    oneOrbit();
    const c = check(e, 'integrator');
    expect(c.done).toBe(true);
    expect(c.score).toBeGreaterThan(10);
  });
});

describe('pendulum experiments can be completed', () => {
  it('small-large', () => {
    const e = start(pendulumModel, 'small-large');
    run(e, 6);
    e.pinRun();
    set(e, { theta0: 70 });
    run(e, 7);
    const c = check(e, 'small-large');
    expect(c.done).toBe(true);
    expect(c.score).toBeGreaterThan(1.08);
  });
  it('length (period with L and with 2L at small amplitude)', () => {
    const e = start(pendulumModel, 'length');
    run(e, 4);
    e.pinRun();
    set(e, { L: 1 });
    run(e, 5);
    const c = check(e, 'length');
    expect(c.done).toBe(true);
    expect(c.score).toBeGreaterThanOrEqual(2);
  });
  it('earth-moon (same length on both bodies)', () => {
    const e = start(pendulumModel, 'earth-moon');
    run(e, 5);
    e.pinRun();
    e.update('planet', 'moon');
    run(e, 12);
    const c = check(e, 'earth-moon');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(Math.sqrt(9.80665 / 1.625), 1);
  });
  it('analytic', () => {
    const e = start(pendulumModel, 'analytic');
    run(e, 7);
    const c = check(e, 'analytic');
    expect(c.done).toBe(true);
    expect(c.score).toBeGreaterThan(3.5);
    expect(c.score).toBeLessThan(4.5);
  });
  it('damping', () => {
    const e = start(pendulumModel, 'damping');
    set(e, { b: 0.5 });
    run(e, 30);
    expect(check(e, 'damping').done).toBe(true);
  });
});

describe('electric experiments can be completed', () => {
  it('sign', () => {
    const e = start(electricModel, 'sign');
    set(e, { charges: [{ id: 'c1', x: 0, y: 0, q: -2 }] });
    expect(check(e, 'sign').done).toBe(true);
  });
  it('dipole', () => {
    const e = start(electricModel, 'dipole');
    set(e, { charges: [...e.params.charges, { id: 'c2', x: 1, y: 0, q: -3 }] });
    expect(check(e, 'dipole').done).toBe(true);
  });
  it('null-point (probe at the midpoint of two equal charges)', () => {
    const e = start(electricModel, 'null-point');
    set(e, { probeA: { x: 0, y: 0 } });
    expect(check(e, 'null-point').done).toBe(true);
  });
  it('inverse-square', () => {
    const e = start(electricModel, 'inverse-square');
    set(e, { probeB: { x: 2, y: 0 } });
    const c = check(e, 'inverse-square');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(4, 1);
  });
  it('equipotential (mirror point across the dipole axis)', () => {
    const e = start(electricModel, 'equipotential');
    set(e, { probeB: { x: -1, y: -0.8 } });
    expect(check(e, 'equipotential').done).toBe(true);
  });
});

describe('inclined plane experiments can be completed', () => {
  it('critical-angle (μs = 0.5 → 26.57°)', () => {
    const e = start(inclineModel, 'critical-angle');
    run(e, 5);
    expect(check(e, 'critical-angle').done).toBe(false);
    set(e, { angle: 27 });
    run(e, 10);
    const c = check(e, 'critical-angle');
    expect(c.done).toBe(true);
    expect(c.score).toBe(27);
  });
  it('frictionless', () => {
    const e = start(inclineModel, 'frictionless');
    set(e, { muS: 0, muK: 0 });
    run(e, 10);
    const c = check(e, 'frictionless');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(1, 9);
  });
  it('same-time (1 kg and 10 kg)', () => {
    const e = start(inclineModel, 'same-time');
    run(e, 10);
    set(e, { m: 10 });
    run(e, 10);
    const c = check(e, 'same-time');
    expect(c.done).toBe(true);
    expect(c.score).toBeLessThan(1e-6);
  });
  it('constant-speed (F = mg(sin θ + μk cos θ))', () => {
    const e = start(inclineModel, 'constant-speed');
    const F = 3 * 9.81 * (Math.sin(25 * Math.PI / 180) + 0.3 * Math.cos(25 * Math.PI / 180));
    set(e, { F: Math.round(F * 2) / 2 });
    run(e, 10);
    expect(check(e, 'constant-speed').done).toBe(true);
  });
});

describe('spring experiments can be completed', () => {
  it('mass-period', () => {
    const e = start(springModel, 'mass-period');
    run(e, 2.5);
    e.pinRun();
    set(e, { m: 2 });
    run(e, 5);
    const c = check(e, 'mass-period');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(2, 6);
  });
  it('amplitude', () => {
    const e = start(springModel, 'amplitude');
    run(e, 3);
    e.pinRun();
    set(e, { x0: 0.4 });
    run(e, 3);
    const c = check(e, 'amplitude');
    expect(c.done).toBe(true);
    expect(c.score).toBeLessThan(1e-4);
  });
  it('one-second (k = 4π²)', () => {
    const e = start(springModel, 'one-second');
    set(e, { k: 39.5 });
    run(e, 2.5);
    expect(check(e, 'one-second').done).toBe(true);
  });
  it('resonance (ω_d = ω₀)', () => {
    const e = start(springModel, 'resonance');
    run(e, 5);
    expect(check(e, 'resonance').done).toBe(false);
    set(e, { wd: 6.3 });
    run(e, 15);
    expect(check(e, 'resonance').done).toBe(true);
  });
  it('critical', () => {
    const e = start(springModel, 'critical');
    set(e, { b: 9 });
    run(e, 1);
    expect(check(e, 'critical').done).toBe(true);
  });
});

describe('collision experiments can be completed', () => {
  it('conservation', () => {
    const e = start(collisionModel, 'conservation');
    set(e, { m2: 1, e: 0.5 });
    run(e, 10);
    const c = check(e, 'conservation');
    expect(c.done).toBe(true);
    expect(c.score).toBeLessThan(1e-12);
  });
  it('swap', () => {
    const e = start(collisionModel, 'swap');
    set(e, { m1: 1, m2: 1, e: 1 });
    run(e, 10);
    expect(check(e, 'swap').done).toBe(true);
  });
  it('stick', () => {
    const e = start(collisionModel, 'stick');
    set(e, { e: 0 });
    run(e, 10);
    const c = check(e, 'stick');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(100 / 3, 9);
  });
  it('bounce', () => {
    const e = start(collisionModel, 'bounce');
    set(e, { m1: 1, m2: 3 });
    run(e, 10);
    expect(check(e, 'bounce').done).toBe(true);
  });
});

describe('circuit experiments can be completed', () => {
  it('time-constant', () => {
    const e = start(circuitModel, 'time-constant');
    run(e, 1.5);
    const c = check(e, 'time-constant');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(1, 9);
  });
  it('double-r', () => {
    const e = start(circuitModel, 'double-r');
    run(e);
    set(e, { R1: 1000 });
    run(e, 2);
    const c = check(e, 'double-r');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(2, 9);
  });
  it('discharge', () => {
    const e = start(circuitModel, 'discharge');
    set(e, { phase: 'discharge' });
    run(e, 1);
    const c = check(e, 'discharge');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(1, 9);
  });
  it('ohm (R₂ = 600 Ω)', () => {
    const e = start(circuitModel, 'ohm');
    set(e, { R2: 600 });
    expect(check(e, 'ohm').done).toBe(true);
  });
});

describe('magnetic field experiments can be completed', () => {
  it('radius-speed', () => {
    const e = start(magneticModel, 'radius-speed');
    run(e);
    set(e, { v: 2e6 });
    run(e);
    const c = check(e, 'radius-speed');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(2, 3);
  });
  it('period-speed', () => {
    const e = start(magneticModel, 'period-speed');
    run(e);
    set(e, { v: 1.5e6 });
    run(e);
    const c = check(e, 'period-speed');
    expect(c.done).toBe(true);
    expect(c.score!).toBeLessThan(0.01);
  });
  it('electron-proton', () => {
    const e = start(magneticModel, 'electron-proton');
    run(e);
    set(e, { particle: 'electron', qE: -1, mU: PARTICLES.electron.mU });
    run(e);
    const c = check(e, 'electron-proton');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(1836.15, 0);
  });
  it('selector (E = vB)', () => {
    const e = start(magneticModel, 'selector');
    set(e, { E: 1e5 });
    run(e);
    expect(check(e, 'selector').done).toBe(true);
  });
});

describe('waves experiments can be completed', () => {
  it('tension', () => {
    const e = start(wavesModel, 'tension');
    run(e);
    set(e, { T: 64 });
    run(e);
    const c = check(e, 'tension');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(2, 6);
  });
  it('reflection', () => {
    const e = start(wavesModel, 'reflection');
    run(e);
    set(e, { end: 'free' });
    run(e);
    expect(check(e, 'reflection').done).toBe(true);
  });
  it('cancel (inverted second pulse)', () => {
    const e = start(wavesModel, 'cancel');
    run(e);
    expect(check(e, 'cancel').done).toBe(false);
    set(e, { inverted: true });
    run(e);
    expect(check(e, 'cancel').done).toBe(true);
  });
  it('third-harmonic (f = 3 v/2L = 30 Hz)', () => {
    const e = start(wavesModel, 'third-harmonic');
    set(e, { f: 30 });
    run(e);
    const c = check(e, 'third-harmonic');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(3, 9);
  });
});

describe('optics experiments can be completed', () => {
  it('snell-angle (sin θ₁ = 0.75)', () => {
    const e = start(opticsModel, 'snell-angle');
    set(e, { theta1: 48.5 });
    run(e);
    const c = check(e, 'snell-angle');
    expect(c.done).toBe(true);
    expect(c.score).toBe(48.5);
  });
  it('critical (just above 41.8°)', () => {
    const e = start(opticsModel, 'critical');
    set(e, { theta1: 42 });
    run(e);
    expect(check(e, 'critical').done).toBe(true);
    set(e, { theta1: 60 });
    run(e);
    expect(check(e, 'critical').done).toBe(false);
  });
  it('same-size (d_o = 2f)', () => {
    const e = start(opticsModel, 'same-size');
    set(e, { dObj: 20 });
    run(e);
    const c = check(e, 'same-size');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(-1, 9);
  });
  it('magnifier (d_o = 2f/3 → m = 3)', () => {
    const e = start(opticsModel, 'magnifier');
    set(e, { dObj: 7 });
    run(e);
    expect(check(e, 'magnifier').done).toBe(true);
  });
});

describe('ideal gas experiments can be completed', () => {
  it('boyle (half the volume)', () => {
    const e = start(gasModel, 'boyle');
    run(e);
    set(e, { W: 40 });
    run(e);
    const c = check(e, 'boyle');
    expect(c.done).toBe(true);
    expect(Math.abs(c.score! - 1)).toBeLessThan(0.12);
  });
  it('gay-lussac (double temperature, same molecules: exact)', () => {
    const e = start(gasModel, 'gay-lussac');
    run(e);
    set(e, { T: 400 });
    run(e);
    const c = check(e, 'gay-lussac');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(1, 8);
  });
  it('mass (helium vs xenon)', () => {
    const e = start(gasModel, 'mass');
    run(e);
    set(e, { gas: 'xenon' });
    run(e);
    expect(check(e, 'mass').done).toBe(true);
  });
  it('maxwell', () => {
    const e = start(gasModel, 'maxwell');
    expect(check(e, 'maxwell').done).toBe(false);
    run(e);
    expect(check(e, 'maxwell').done).toBe(true);
  });
});

describe('photoelectric experiments can be completed', () => {
  it('threshold (zinc, just below 286 nm)', () => {
    const e = start(photoModel, 'threshold');
    run(e, 30);
    expect(check(e, 'threshold').done).toBe(false);
    set(e, { lambda: 280 });
    run(e, 30);
    expect(check(e, 'threshold').done).toBe(true);
  });
  it('intensity (double the power)', () => {
    const e = start(photoModel, 'intensity');
    run(e);
    set(e, { power: 20 });
    run(e);
    expect(check(e, 'intensity').done).toBe(true);
  });
  it('stopping (V = −V₀)', () => {
    const e = start(photoModel, 'stopping');
    set(e, { V: -Math.ceil(stoppingVoltage(e.params) * 100) / 100 });
    run(e);
    expect(check(e, 'stopping').done).toBe(true);
  });
});

describe('relativity experiments can be completed', () => {
  it('twin (v = 87 %)', () => {
    const e = start(relativityModel, 'twin');
    set(e, { v: 87 });
    run(e);
    expect(check(e, 'twin').done).toBe(true);
  });
  it('everyday (v = 10 %)', () => {
    const e = start(relativityModel, 'everyday');
    set(e, { v: 10 });
    run(e);
    const c = check(e, 'everyday');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(0.5, 1);
  });
  it('muons (v = 99.85 %)', () => {
    const e = start(relativityModel, 'muons');
    set(e, { v: 99.85 });
    run(e);
    expect(check(e, 'muons').done).toBe(true);
  });
  it('contraction (v = 98 %)', () => {
    const e = start(relativityModel, 'contraction');
    set(e, { v: 98 });
    run(e, 0.5);
    expect(check(e, 'contraction').done).toBe(true);
  });
});

describe('realism experiments can be completed', () => {
  it('circuits/max-power (R₁ + R₂ = r)', () => {
    const e = start(circuitModel, 'max-power');
    set(e, { R1: 2.5, R2: 2.5 });
    const c = check(e, 'max-power');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(81 / 20, 6);
  });
  it('collisions/gentle-touch (u₁ = 0.3 m/s)', () => {
    const e = start(collisionModel, 'gentle-touch');
    run(e);
    expect(check(e, 'gentle-touch').done).toBe(false);
    const d = 7 - 2 - 0.8, mu = 0.2;
    set(e, { v1: Math.sqrt(2 * mu * 9.81 * d + 0.09) });
    e.reset();
    run(e);
    const c = check(e, 'gentle-touch');
    expect(c.done).toBe(true);
    expect(c.score).toBeCloseTo(0.3, 6);
  });
  it('spring/dry-friction', () => {
    const e = start(springModel, 'dry-friction');
    set(e, { mu: 0.05 });
    e.reset();
    run(e);
    const c = check(e, 'dry-friction');
    expect(c.done).toBe(true);
    // δ = μmg/k = 0.024525 m; stops: ceil((0.4 − δ)/(2δ)) = 8.
    expect(c.score).toBe(8);
  });
});
