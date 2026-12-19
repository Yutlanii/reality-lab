import { describe, expect, it } from 'vitest';
import {
  BOX_H, KB, MAXWELL_SPREAD_2D, gasModel, idealPressure, measuredPressure, measuredTemperature, meanSquareComponent, speedSpread, type GasParams,
} from '../../src/simulations/ideal-gas/model';

function run(patch: Partial<GasParams>) {
  const { params: p } = gasModel.validate({ ...gasModel.defaults, ...patch });
  const s = gasModel.createState(p);
  const dt = gasModel.dt(p);
  while (!s.done) gasModel.step(s, p, dt);
  return { s, p };
}

describe('ideal gas (hard-disk molecular dynamics)', () => {
  it('starts without overlaps and inside the box', () => {
    const { params: p } = gasModel.validate({ ...gasModel.defaults, N: 400, W: 20 });
    const s = gasModel.createState(p);
    const r = 0.19;
    for (let i = 0; i < 400; i++) {
      expect(s.x[i]!).toBeGreaterThanOrEqual(r);
      expect(s.x[i]!).toBeLessThanOrEqual(p.W - r);
      expect(s.y[i]!).toBeLessThanOrEqual(BOX_H - r);
      for (let j = 0; j < i; j++) expect(Math.hypot(s.x[i]! - s.x[j]!, s.y[i]! - s.y[j]!)).toBeGreaterThanOrEqual(2 * r);
    }
  });

  it('the temperature measured from the kinetic energy is the set one, and collisions conserve it', () => {
    const { s, p } = run({ N: 150, T: 450 });
    expect(s.collisions).toBeGreaterThan(500);
    expect(measuredTemperature(s, p) / 450).toBeCloseTo(1, 10);
    // ⟨vₓ²⟩ = kT/m, independent of the dimension
    expect(meanSquareComponent(s, p) / ((KB * 450) / (39.95 * 1.66053906660e-27))).toBeCloseTo(1, 10);
  });

  it('the pressure from wall collisions follows PV = NkT within a few per cent', () => {
    for (const patch of [{}, { T: 900 }, { W: 25 }, { gas: 'helium' as const }]) {
      const { s, p } = run({ N: 150, ...patch });
      const z = measuredPressure(s, p)! / idealPressure(p);
      expect(z).toBeGreaterThan(0.95);
      expect(z).toBeLessThan(1.07);
    }
  });

  it('collisions spread the speeds into the Maxwell distribution', () => {
    const { params: p } = gasModel.validate({ ...gasModel.defaults, N: 200 });
    const s0 = gasModel.createState(p);
    expect(speedSpread(s0)).toBeLessThan(1e-6);
    const { s } = run({ N: 200 });
    expect(speedSpread(s)).toBeGreaterThan(0.85 * MAXWELL_SPREAD_2D);
    expect(speedSpread(s)).toBeLessThan(1.15 * MAXWELL_SPREAD_2D);
    const h = gasModel.profiles!(p, s)[0]!;
    expect(h.series[0]!.x.length).toBe(16);
  });

  it('a hotter gas follows the same trajectory faster: P₂/P₁ = T₂/T₁ to round-off', () => {
    const a = run({ N: 80, T: 200, seed: 3 }), b = run({ N: 80, T: 700, seed: 3 });
    expect(b.s.collisions).toBe(a.s.collisions);
    expect((measuredPressure(b.s, b.p)! / measuredPressure(a.s, a.p)!) / (700 / 200)).toBeCloseTo(1, 9);
  });

  it('is deterministic for a given seed', () => {
    const a = run({ N: 60, seed: 5 }), b = run({ N: 60, seed: 5 });
    expect(measuredPressure(a.s, a.p)).toBe(measuredPressure(b.s, b.p));
    const c = run({ N: 60, seed: 6 });
    expect(measuredPressure(c.s, c.p)).not.toBe(measuredPressure(a.s, a.p));
  });
});
