import { describe, expect, it } from 'vitest';
import { inclineModel, predictFromRest, type InclineParams, type InclineState } from '../../src/simulations/inclined-plane/model';

const DEG = Math.PI / 180;

function run(patch: Partial<InclineParams>, maxT = 60): { s: InclineState; p: InclineParams; smax: number } {
  const { params: p, issues } = inclineModel.validate({ ...inclineModel.defaults, ...patch });
  expect(issues).toEqual([]);
  const s = inclineModel.createState(p);
  const dt = inclineModel.dt(p);
  let smax = s.s;
  while (!inclineModel.status(s, p).finished && s.t < maxT) {
    inclineModel.step(s, p, dt);
    smax = Math.max(smax, s.s);
  }
  return { s, p, smax };
}

describe('inclined plane', () => {
  it('frictionless: a = g sin θ, time and speed at the bottom are exact', () => {
    const { s, p } = run({ angle: 30, L: 5, s0: 5, muS: 0, muK: 0, m: 2 });
    const a = p.g * Math.sin(30 * DEG);
    expect(s.end).toBe('bottom');
    expect(s.aMeasured).toBeCloseTo(-a, 12);
    expect(s.tEnd).toBeCloseTo(Math.sqrt((2 * 5) / a), 10);
    expect(Math.abs(s.vEnd)).toBeCloseTo(Math.sqrt(2 * a * 5), 10);
    // Energy conserved: v² = 2 g h
    expect(s.vEnd * s.vEnd).toBeCloseTo(2 * p.g * 5 * Math.sin(30 * DEG), 9);
  });

  it('kinetic friction: a = g(sin θ − μk cos θ) and the energy balance closes', () => {
    const { s, p } = run({ angle: 35, L: 4, s0: 4, muS: 0.4, muK: 0.25 });
    const a = p.g * (Math.sin(35 * DEG) - 0.25 * Math.cos(35 * DEG));
    const pred = predictFromRest(p)!;
    expect(pred.a).toBeCloseTo(-a, 12);
    expect(s.tEnd).toBeCloseTo(pred.t, 10);
    expect(Math.abs(s.vEnd)).toBeCloseTo(Math.abs(pred.v), 10);
    const Ef = 0.5 * p.m * s.vEnd * s.vEnd;
    expect(Ef + s.Wf).toBeCloseTo(s.E0, 9);
    expect(s.Wf).toBeCloseTo(0.25 * p.m * p.g * Math.cos(35 * DEG) * 4, 9);
  });

  it('static friction holds below the critical angle and lets go above it', () => {
    expect(run({ angle: 26, muS: 0.5, muK: 0.4 }).s.end).toBe('rest');
    expect(run({ angle: 27, muS: 0.5, muK: 0.4 }).s.end).toBe('bottom');
  });

  it('the mass does not change the motion', () => {
    const a = run({ angle: 40, m: 1 }).s;
    const b = run({ angle: 40, m: 25 }).s;
    expect(b.tEnd).toBeCloseTo(a.tEnd, 12);
  });

  it('thrown up the slope: stops at s0 + v0²/(2|a_up|), then slides back down', () => {
    const { s, p, smax } = run({ angle: 20, L: 10, s0: 0.5, v0: 5, muS: 0.3, muK: 0.2 });
    const aUp = p.g * (Math.sin(20 * DEG) + 0.2 * Math.cos(20 * DEG));
    expect(smax).toBeCloseTo(0.5 + (5 * 5) / (2 * aUp), 6);
    // tan 20° = 0.364 > μs = 0.3: it slides back to the bottom.
    expect(s.end).toBe('bottom');
  });

  it('thrown up a rough slope it stops and stays (static friction)', () => {
    const { s } = run({ angle: 15, L: 10, s0: 0.5, v0: 3, muS: 0.5, muK: 0.3 });
    expect(s.end).toBe('rest');
    expect(s.v).toBe(0);
  });

  it('F = mg(sin θ + μk cos θ) pushes it up at constant speed', () => {
    const m = 3, th = 25, mu = 0.3;
    const F = m * 9.81 * (Math.sin(th * DEG) + mu * Math.cos(th * DEG));
    const { s } = run({ angle: th, L: 6, s0: 0.5, v0: 2, m, muS: 0.4, muK: mu, F });
    expect(s.end).toBe('top');
    expect(s.vEnd).toBeCloseTo(2, 9);
    expect(s.tEnd).toBeCloseTo(5.5 / 2, 9);
  });

  it('the result does not depend on the time step (events are exact)', () => {
    const p = inclineModel.validate({ ...inclineModel.defaults, angle: 33, muS: 0.2, muK: 0.1 }).params;
    const go = (dt: number) => { const s = inclineModel.createState(p); while (!s.end) inclineModel.step(s, p, dt); return s.tEnd; };
    expect(go(1 / 30)).toBeCloseTo(go(1 / 1000), 12);
  });

  it('validation keeps μk ≤ μs and s0 ≤ L', () => {
    const r = inclineModel.validate({ ...inclineModel.defaults, muS: 0.2, muK: 0.5, L: 3, s0: 8 });
    expect(r.params.muK).toBe(0.2);
    expect(r.params.s0).toBe(3);
    expect(r.issues.length).toBe(2);
  });
});
