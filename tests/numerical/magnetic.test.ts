import { describe, expect, it } from 'vitest';
import {
  cyclotronPeriod, gyroRadius, magneticModel, measuredPeriod, measuredRadius, pitch, PARTICLES, type MagneticParams,
} from '../../src/simulations/magnetic-field/model';

function run(patch: Partial<MagneticParams>, dtFactor = 1) {
  const { params: p } = magneticModel.validate({ ...magneticModel.defaults, ...patch });
  const s = magneticModel.createState(p);
  const dt = magneticModel.dt(p) * dtFactor;
  let n = 0;
  while (!s.done && n++ < 1e6) magneticModel.step(s, p, dt);
  return { s, p };
}

describe('magnetic field (Boris pusher)', () => {
  it('a proton orbits with r = mv/(qB) and T = 2πm/(qB)', () => {
    const { s, p } = run({ particle: 'proton', qE: 1, mU: PARTICLES.proton.mU, v: 1e6, B: 0.1, angle: 90, E: 0 });
    expect(gyroRadius(p)).toBeCloseTo(0.10439, 4);
    expect(measuredRadius(s, p)! / gyroRadius(p)).toBeCloseTo(1, 4);
    expect(measuredPeriod(s)! / cyclotronPeriod(p)).toBeCloseTo(1, 6);
    expect(s.revTimes.length).toBeGreaterThanOrEqual(3);
  });

  it('conserves the speed to round-off and the period is exact even with a coarse step', () => {
    const { s, p } = run({ v: 3e6, B: 0.5, angle: 90, E: 0 }, 20); // only 36 steps per turn
    expect(Math.hypot(s.u[0]!, s.u[1]!, s.u[2]!) / p.v).toBeCloseTo(1, 12);
    expect(measuredPeriod(s)! / cyclotronPeriod(p)).toBeCloseTo(1, 3);
  });

  it('the period does not depend on the speed', () => {
    const a = run({ v: 2e5, B: 0.2, angle: 90, E: 0 });
    const b = run({ v: 2e6, B: 0.2, angle: 90, E: 0 });
    expect(measuredPeriod(b.s)! / measuredPeriod(a.s)!).toBeCloseTo(1, 6);
    expect(measuredRadius(b.s, b.p)! / measuredRadius(a.s, a.p)!).toBeCloseTo(10, 3);
  });

  it('electrons turn the other way, in a much smaller circle', () => {
    const pr = run({ particle: 'proton', qE: 1, mU: PARTICLES.proton.mU, v: 1e6, B: 0.1, angle: 90, E: 0 });
    const el = run({ particle: 'electron', qE: -1, mU: PARTICLES.electron.mU, v: 1e6, B: 0.1, angle: 90, E: 0 });
    // Proton (q > 0, B out of the screen) curves clockwise: y goes negative first.
    expect(pr.s.ymin).toBeLessThan(0);
    expect(pr.s.ymax).toBeCloseTo(0, 12);
    expect(el.s.ymax).toBeGreaterThan(0);
    expect(measuredRadius(pr.s, pr.p)! / measuredRadius(el.s, el.p)!).toBeCloseTo(1836.15, 0);
  });

  it('with E = vB the particle goes straight (velocity selector)', () => {
    const { s, p } = run({ v: 1e6, B: 0.1, angle: 90, E: 1e5 });
    expect(Math.abs(s.r[1]!)).toBeLessThan(1e-9 * s.r[0]!);
    expect(s.r[0]! / (p.v * s.t)).toBeCloseTo(1, 10);
  });

  it('crossed fields make the orbit drift at E/B', () => {
    const { s, p } = run({ v: 1e6, B: 0.1, angle: 90, E: 4e4 });
    // After whole periods the particle is back to the same phase, displaced by v_d·t.
    const T = cyclotronPeriod(p);
    expect(s.t / T).toBeCloseTo(4, 6);
    expect(s.r[0]! / ((p.E / p.B) * s.t)).toBeCloseTo(1, 3);
  });

  it('a velocity at an angle to B gives a helix with pitch v∥T', () => {
    const { s, p } = run({ v: 1e6, B: 0.1, angle: 60, E: 0 });
    expect(measuredRadius(s, p)! / gyroRadius(p)).toBeCloseTo(1, 4);
    const zAfterOne = s.r[2]! * (s.revTimes[0]! / s.t);
    expect(zAfterOne / pitch(p)).toBeCloseTo(1, 6);
  });

  it('selecting a particle sets its charge and mass; editing them makes it custom', () => {
    const p = magneticModel.applyChange!(magneticModel.defaults, 'particle', 'alpha');
    expect(p.qE).toBe(2);
    expect(magneticModel.applyChange!(p, 'mU', 7).particle).toBe('custom');
    expect(magneticModel.inactiveParams!(p)).toEqual(['qE', 'mU']);
    expect(magneticModel.validate({ ...magneticModel.defaults, qE: 0 }).params.qE).toBe(1);
  });
});
