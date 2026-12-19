import { describe, expect, it } from 'vitest';
import { afterImpact, collisionModel, kinetic, momentum, type CollisionParams, type CollisionState } from '../../src/simulations/collisions/model';

function run(patch: Partial<CollisionParams>, dt?: number): { s: CollisionState; p: CollisionParams } {
  const { params: p } = collisionModel.validate({ ...collisionModel.defaults, ...patch });
  const s = collisionModel.createState(p);
  const h = dt ?? collisionModel.dt(p);
  while (!collisionModel.status(s, p).finished) collisionModel.step(s, p, h);
  return { s, p };
}

describe('1D collisions', () => {
  it('conserve momentum for any restitution', () => {
    for (const e of [0, 0.3, 0.7, 1]) {
      const { s, p } = run({ m1: 3, v1: 2.5, m2: 1.7, v2: -1.2, e });
      expect(momentum(p, s.v1, s.v2)).toBeCloseTo(momentum(p, p.v1, p.v2), 12);
      // Relative velocity reverses scaled by e
      expect(s.impact!.w2 - s.impact!.w1).toBeCloseTo(e * (p.v1 - p.v2), 12);
    }
  });

  it('elastic collisions conserve kinetic energy; inelastic lose the textbook fraction', () => {
    const el = run({ m1: 2, v1: 3, m2: 5, v2: 0, e: 1 });
    expect(kinetic(el.p, el.s.v1, el.s.v2)).toBeCloseTo(kinetic(el.p, 3, 0), 12);
    const st = run({ m1: 2, v1: 3, m2: 1, v2: 0, e: 0 });
    expect(st.s.v1).toBeCloseTo(2, 12);
    expect(st.s.v2).toBeCloseTo(2, 12);
    expect(1 - kinetic(st.p, 2, 2) / kinetic(st.p, 3, 0)).toBeCloseTo(1 / 3, 12);
  });

  it('equal masses, elastic: velocities are exchanged', () => {
    const { s } = run({ m1: 1, v1: 4, m2: 1, v2: 0, e: 1 });
    expect(s.impact!.w1).toBeCloseTo(0, 14);
    expect(s.impact!.w2).toBeCloseTo(4, 14);
  });

  it('impact time is exact and independent of the time step', () => {
    // Gap = 7 − 2 − 0.8 = 4.2 m closing at 3 m/s → t = 1.4 s
    expect(run({}, 1 / 7).s.impact!.t).toBeCloseTo(1.4, 12);
    expect(run({}, 1 / 1000).s.impact!.t).toBeCloseTo(1.4, 12);
  });

  it('no impact when the carts separate', () => {
    const { s } = run({ v1: -1, v2: 1 });
    expect(s.impact).toBeNull();
    expect(afterImpact(1, 2, 1, 0, 1)).toEqual({ w1: 0, w2: 2 });
  });
});
