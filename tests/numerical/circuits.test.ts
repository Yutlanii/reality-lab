import { describe, expect, it } from 'vitest';
import { capacitorVoltage, circuitModel, currents, tau, type CircuitParams } from '../../src/simulations/circuits/model';

function at(patch: Partial<CircuitParams>, t: number, dt?: number) {
  const { params: p } = circuitModel.validate({ ...circuitModel.defaults, ...patch });
  const s = circuitModel.createState(p);
  const h = dt ?? circuitModel.dt(p);
  while (s.t < t - 1e-15 && !s.done) circuitModel.step(s, p, Math.min(h, t - s.t));
  return { s, p };
}

describe('circuits', () => {
  it('RC charge follows V(1 − e^(−t/RC)) exactly, for any step', () => {
    for (const dt of [0.3, 0.001]) {
      const { s, p } = at({ circuit: 'rc', phase: 'charge', V: 9, R1: 1000, C: 1000 }, 2.5, dt);
      expect(capacitorVoltage(p, s)).toBeCloseTo(9 * (1 - Math.exp(-2.5)), 12);
      expect(currents(p, s)[0]).toBeCloseTo((9 / 1000) * Math.exp(-2.5), 14);
      expect(s.t63).toBeCloseTo(tau(p), 12);
    }
  });

  it('RC discharge halves in τ ln 2', () => {
    const { s, p } = at({ circuit: 'rc', phase: 'discharge', V: 12, R1: 2200, C: 470 }, 3);
    expect(s.t50).toBeCloseTo(2200 * 470e-6 * Math.LN2, 12);
    expect(capacitorVoltage(p, s)).toBeCloseTo(12 * Math.exp(-3 / (2200 * 470e-6)), 10);
  });

  it('Ohm’s law in series and parallel', () => {
    const se = at({ circuit: 'series', V: 9, R1: 300, R2: 600 }, 0.5);
    expect(currents(se.p, se.s)).toEqual([0.01, 0.01]);
    const pa = at({ circuit: 'parallel', V: 12, R1: 100, R2: 300 }, 0.5);
    const [I1, I2] = currents(pa.p, pa.s);
    expect(I1).toBeCloseTo(0.12, 14);
    expect(I2).toBeCloseTo(0.04, 14);
  });

  it('stops after 8τ with the capacitor charged to 1 − e^(−8)', () => {
    const { s, p } = at({ circuit: 'rc', phase: 'charge', V: 10, R1: 100, C: 100 }, 0.1); // asks for 10τ
    expect(s.done).toBe(true);
    expect(s.t / tau(p)).toBeGreaterThanOrEqual(8);
    expect(s.t / tau(p)).toBeLessThan(8.01);
    expect(capacitorVoltage(p, s)).toBeCloseTo(10 * (1 - Math.exp(-s.t / tau(p))), 12);
  });
});
