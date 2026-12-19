import { describe, expect, it } from 'vitest';
import {
  HC_EV_NM, kMax, measuredCurrent, photoModel, predictedCurrent, saturationCurrent, stoppingVoltage, thresholdWavelength, type PhotoParams,
} from '../../src/simulations/photoelectric/model';
import {
  MUONS, gamma, relativityModel, shipTime, survivalRelativistic, tripTime, type RelParams,
} from '../../src/simulations/relativity/model';

function runPhoto(patch: Partial<PhotoParams>) {
  const { params: p } = photoModel.validate({ ...photoModel.defaults, ...patch });
  const s = photoModel.createState(p);
  while (!s.done) photoModel.step(s, p, photoModel.dt(p));
  return { s, p };
}
function runRel(patch: Partial<RelParams>) {
  const { params: p } = relativityModel.validate({ ...relativityModel.defaults, ...patch });
  const s = relativityModel.createState(p);
  while (!s.done) relativityModel.step(s, p, relativityModel.dt(p));
  return { s, p };
}

describe('photoelectric effect', () => {
  it('photon energy, threshold and K_max', () => {
    const p = { ...photoModel.defaults, metal: 'zinc' as const, lambda: 200 };
    expect(HC_EV_NM / 200).toBeCloseTo(6.199, 3);
    expect(thresholdWavelength(p)).toBeCloseTo(286.3, 1);
    expect(kMax(p)).toBeCloseTo(6.199 - 4.33, 3);
  });

  it('below the threshold no electron is emitted, however intense the light', () => {
    const { s, p } = runPhoto({ metal: 'sodium', lambda: 650, power: 40, V: 3 });
    expect(s.emitted).toBe(0);
    expect(measuredCurrent(s, p)).toBe(0);
  });

  it('the measured current matches the saturation current at positive voltage', () => {
    const { s, p } = runPhoto({ metal: 'sodium', lambda: 400, power: 20, V: 3 });
    expect(s.emitted).toBeGreaterThan(300);
    expect(measuredCurrent(s, p)! / saturationCurrent(p)).toBeGreaterThan(0.88);
    expect(measuredCurrent(s, p)! / saturationCurrent(p)).toBeLessThan(1.12);
  });

  it('a braking voltage beyond V₀ stops every electron; just below lets a few through', () => {
    const V0 = stoppingVoltage({ ...photoModel.defaults, metal: 'sodium', lambda: 400 });
    expect(runPhoto({ lambda: 400, power: 20, V: -V0 - 0.005 }).s.arrived).toBe(0);
    const near = runPhoto({ lambda: 400, power: 20, V: -V0 + 0.1 });
    expect(near.s.arrived).toBeGreaterThan(0);
    expect(near.s.arrived).toBeLessThan(0.25 * near.s.emitted);
  });

  it('the fastest electron approaches K_max and the I–V curve is linear in the braking region', () => {
    const { s, p } = runPhoto({ lambda: 400, power: 40, V: 0 });
    expect(s.fastest / kMax(p)).toBeGreaterThan(0.99);
    expect(s.fastest).toBeLessThanOrEqual(kMax(p));
    const half = { ...p, V: -kMax(p) / 2 };
    expect(predictedCurrent(half) / saturationCurrent(p)).toBeCloseTo(0.5, 12);
  });
});

describe('special relativity', () => {
  it('γ and the twin trip', () => {
    expect(gamma({ ...relativityModel.defaults, v: 60 })).toBeCloseTo(1.25, 12);
    const { s, p } = runRel({ scenario: 'trip', v: 80, D: 4 });
    expect(s.t).toBeCloseTo(10, 10);
    expect(s.tau).toBeCloseTo(6, 10);
    expect(s.t).toBeCloseTo(tripTime(p), 10);
    expect(s.tau).toBeCloseTo(shipTime(p), 10);
    expect(s.x).toBe(0);
  });

  it('muon survival follows exp(−t/γτ) within the statistics of 1000 muons', () => {
    for (const v of [99, 99.8, 99.95]) {
      const { s, p } = runRel({ scenario: 'muons', v, h: 15 });
      const expected = survivalRelativistic(p) * MUONS;
      expect(Math.abs(s.alive - expected)).toBeLessThan(4 * Math.sqrt(expected * (1 - expected / MUONS)) + 1);
    }
  });
});
