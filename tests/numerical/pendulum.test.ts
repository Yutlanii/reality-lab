import { describe, expect, it } from 'vitest';
import { ellipticK } from '../../src/simulations/core/numerics';
import { createState, energy, exactPeriod, measuredPeriod, pendulumDt, pendulumModel, smallAnglePeriod, step, type PendulumParams } from '../../src/simulations/pendulum/model';

const base = (o: Partial<PendulumParams> = {}): PendulumParams => pendulumModel.validate({ ...pendulumModel.defaults, ...o }).params;

function run(p: PendulumParams, seconds: number) {
  const s = createState(p);
  const dt = pendulumDt(p);
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) step(s, p, dt);
  return s;
}

describe('Pendulum — period', () => {
  it('small angles: simulated period → 2π√(L/g) (within 0.01 % at 2°)', () => {
    const p = base({ L: 1, theta0: 2 });
    const s = run(p, 3 * smallAnglePeriod(p));
    const T = measuredPeriod(s.crossTimes)!;
    expect(Math.abs(T / smallAnglePeriod(p) - 1)).toBeLessThan(1e-4);
  });

  it.each([30, 60, 90, 150])('θ0 = %d°: measured period equals the exact elliptic-integral period (1e-6)', (deg) => {
    const p = base({ L: 2, theta0: deg });
    const Tex = exactPeriod(p)!;
    const s = run(p, 2.5 * Tex);
    const T = measuredPeriod(s.crossTimes)!;
    expect(Math.abs(T - Tex) / Tex).toBeLessThan(1e-6);
  });

  it('exact period at 90° is ≈ 1.18034 × T0 (reference value)', () => {
    const p = base({ theta0: 90 });
    expect(exactPeriod(p)! / smallAnglePeriod(p)).toBeCloseTo(1.18034, 5);
  });

  it('K(k) matches reference values', () => {
    expect(ellipticK(0)).toBeCloseTo(Math.PI / 2, 14);
    expect(ellipticK(Math.SQRT1_2)).toBeCloseTo(1.854074677301372, 12);
  });

  it('longer pendulum → longer period; stronger gravity → shorter period', () => {
    const T = (o: Partial<PendulumParams>) => {
      const p = base({ theta0: 10, ...o });
      return measuredPeriod(run(p, 3 * smallAnglePeriod(p)).crossTimes)!;
    };
    expect(T({ L: 2 })).toBeGreaterThan(T({ L: 1 }));
    expect(T({ L: 4 }) / T({ L: 1 })).toBeCloseTo(2, 2);
    expect(T({ g: 24.79, planet: 'jupiter' })).toBeLessThan(T({ g: 9.80665 }));
  });

  it('mass does not change the motion', () => {
    const a = run(base({ m: 0.1, theta0: 70 }), 3);
    const b = run(base({ m: 10, theta0: 70 }), 3);
    expect(a.y[0]).toBe(b.y[0]);
  });
});

describe('Pendulum — energy', () => {
  it('undamped: energy conserved within 1e-8 over 20 s (θ0 = 120°)', () => {
    const p = base({ theta0: 120 });
    const s = run(p, 20);
    expect(s.maxDrift).toBeLessThan(1e-8);
  });

  it('damping decreases mechanical energy monotonically', () => {
    const p = base({ theta0: 60, b: 0.3 });
    const s = createState(p);
    const dt = pendulumDt(p);
    let prevE = energy(p, s.y[0]!, s.y[1]!);
    for (let i = 0; i < 10 / dt; i++) {
      step(s, p, dt);
      const E = energy(p, s.y[0]!, s.y[1]!);
      expect(E).toBeLessThanOrEqual(prevE + 1e-12);
      prevE = E;
    }
    expect(prevE / s.E0).toBeLessThan(0.1);
  });

  it('stable near 179° and when rotating over the top', () => {
    const near = run(base({ theta0: 179 }), 20);
    expect(Number.isFinite(near.y[0]!)).toBe(true);
    const p = base({ L: 1, theta0: 0, omega0: 400 });
    expect(exactPeriod(p)).toBeNull();
    const rot = run(p, 10);
    expect(Math.abs(rot.y[0]!)).toBeGreaterThan(2 * Math.PI);
    expect(rot.maxDrift).toBeLessThan(1e-7);
  });
});
