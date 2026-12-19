import { describe, expect, it } from 'vitest';
import { criticalDamping, drivenAmplitude, energy, measuredPeriod, period, springModel, type SpringParams, type SpringState } from '../../src/simulations/spring/model';

function run(patch: Partial<SpringParams>, tEnd: number): { s: SpringState; p: SpringParams } {
  const { params: p, issues } = springModel.validate({ ...springModel.defaults, ...patch });
  expect(issues).toEqual([]);
  const s = springModel.createState(p);
  const dt = springModel.dt(p);
  while (s.t < tEnd - 1e-12) springModel.step(s, p, Math.min(dt, tEnd - s.t));
  return { s, p };
}

describe('mass–spring oscillator', () => {
  it('matches x(t) = x0 cos(ωt) and conserves energy', () => {
    const { s, p } = run({ k: 20, m: 0.5, x0: 0.3, v0: 0 }, 7.3);
    const w = Math.sqrt(20 / 0.5);
    expect(s.y[0]).toBeCloseTo(0.3 * Math.cos(w * 7.3), 9);
    expect(s.y[1]).toBeCloseTo(-0.3 * w * Math.sin(w * 7.3), 8);
    expect(Math.abs(energy(p, s.y[0]!, s.y[1]!) - s.E0) / s.E0).toBeLessThan(1e-10);
  });

  it('measured period = 2π√(m/k), independent of amplitude', () => {
    for (const x0 of [0.05, 0.8]) {
      const { s, p } = run({ k: 50, m: 2, x0 }, 5);
      expect(measuredPeriod(s.crossTimes)).toBeCloseTo(period(p), 8);
    }
  });

  it('vertical spring: same period as horizontal', () => {
    const a = run({ k: 30, m: 1.2, orientation: 'vertical' }, 4).s;
    const b = run({ k: 30, m: 1.2, orientation: 'horizontal' }, 4).s;
    expect(measuredPeriod(a.crossTimes)).toBeCloseTo(measuredPeriod(b.crossTimes)!, 12);
  });

  it('underdamped: the amplitude decays as e^(−bt/2m) and the period is 2π/ω_d', () => {
    const k = 20, m = 1, b = 0.6;
    const { s } = run({ k, m, b, x0: 0.4 }, 6);
    const g = b / (2 * m), wd = Math.sqrt(k / m - g * g);
    // Exact solution with x(0) = x0, v(0) = 0
    const exact = 0.4 * Math.exp(-g * 6) * (Math.cos(wd * 6) + (g / wd) * Math.sin(wd * 6));
    expect(s.y[0]).toBeCloseTo(exact, 8);
    expect(measuredPeriod(s.crossTimes)).toBeCloseTo((2 * Math.PI) / wd, 7);
  });

  it('critical damping: no oscillation (never crosses equilibrium)', () => {
    const p0 = { k: 20, m: 1, x0: 0.4 };
    const bc = criticalDamping({ ...springModel.defaults, ...p0 });
    const { s } = run({ ...p0, b: bc }, 10);
    expect(s.crossTimes.length).toBe(0);
    expect(Math.abs(s.y[0]!)).toBeLessThan(1e-6);
  });

  it('driven: steady-state amplitude matches the analytic formula', () => {
    const patch = { k: 20, m: 0.5, b: 1, F0: 1, wd: 5, x0: 0, v0: 0 };
    const { p } = run(patch, 0);
    const { s } = run(patch, 40); // transients decay as e^(−t)
    // Max |x| over the last few seconds
    const st = springModel.cloneState(s);
    let max = 0;
    while (st.t < 46) { springModel.step(st, p, springModel.dt(p)); max = Math.max(max, Math.abs(st.y[0]!)); }
    expect(max).toBeCloseTo(drivenAmplitude(p), 4);
  });
});
