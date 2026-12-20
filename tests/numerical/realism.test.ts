/**
 * Realistic effects added in 0.4: wind and thinning air (projectile), air resistance on the
 * incline, rolling friction (collisions), dry friction (spring), air drag (pendulum) and the
 * internal resistance of the battery (circuits). Each is compared with a closed-form result.
 */
import { describe, expect, it } from 'vitest';
import type { AnyModel } from '../../src/simulations/core/types';
import { dragFactor, projectileModel, type ProjectileParams } from '../../src/simulations/projectile-motion/model';
import { inclineModel, terminalSpeed, type InclineParams } from '../../src/simulations/inclined-plane/model';
import { afterImpact, CART, collisionModel, G_TRACK, type CollisionParams, type CollisionState } from '../../src/simulations/collisions/model';
import { deadZone, period, springModel, type SpringParams, type SpringState } from '../../src/simulations/spring/model';
import { airFactor, pendulumModel, type PendulumParams, type PendulumState } from '../../src/simulations/pendulum/model';
import { batteryCurrent, circuitModel, tau, terminalVoltage, type CircuitParams, type CircuitState } from '../../src/simulations/circuits/model';

const DEG = Math.PI / 180;

/** Validate (expecting no corrections) and run until finished or maxT. */
function runModel<P, S>(model: AnyModel, patch: Partial<P>, maxT: number, each?: (s: S, p: P) => void): { s: S; p: P } {
  const { params: p, issues } = model.validate({ ...model.defaults, ...patch });
  expect(issues).toEqual([]);
  const s = model.createState(p) as S;
  const dt = model.dt(p);
  let n = 0;
  while (!model.status(s, p).finished && model.time(s) < maxT && n++ < 5_000_000) {
    model.step(s, p, dt);
    each?.(s, p as P);
  }
  return { s, p: p as P };
}

describe('projectile: wind and atmosphere', () => {
  it('moving with the wind there is no horizontal drag: x = vx·t exactly', () => {
    const v0 = 30, angle = 40;
    const vx = v0 * Math.cos(angle * DEG);
    const { s } = runModel<ProjectileParams, { t: number; y: Float64Array; impact: { x: number; t: number } | null }>(
      projectileModel as AnyModel, { v0, angle, drag: true, wind: vx, mass: 0.1, diameter: 0.1, cd: 0.5, rho: 1.225 }, 60);
    expect(s.impact).not.toBeNull();
    expect(s.impact!.x).toBeCloseTo(vx * s.impact!.t, 6);
  });

  it('a headwind shortens the range and a tailwind lengthens it', () => {
    const base = { v0: 25, angle: 40, drag: true, mass: 0.43, diameter: 0.22, cd: 0.25, rho: 1.225 };
    const range = (wind: number) => runModel<ProjectileParams, { impact: { x: number } | null }>(projectileModel as AnyModel, { ...base, wind }, 60).s.impact!.x;
    expect(range(-10)).toBeLessThan(range(0));
    expect(range(10)).toBeGreaterThan(range(0));
  });

  it('a long fall reaches the terminal speed √(g/k); thinner air above gives the same speed at the ground', () => {
    const p0 = { v0: 0, angle: -90, h0: 3000, hf: 0, drag: true, mass: 80, diameter: 0.6, cd: 1, rho: 1.225 };
    const flat = runModel<ProjectileParams, { y: Float64Array; impact: { vy: number } | null }>(projectileModel as AnyModel, { ...p0, thinning: false }, 600);
    const vt = Math.sqrt(flat.p.g / dragFactor(flat.p));
    expect(Math.abs(flat.s.impact!.vy) / vt).toBeCloseTo(1, 4);
    const thin = runModel<ProjectileParams, { impact: { vy: number; t: number } | null }>(projectileModel as AnyModel, { ...p0, thinning: true }, 600);
    expect(Math.abs(thin.s.impact!.vy) / vt).toBeGreaterThan(0.99);
    expect(Math.abs(thin.s.impact!.vy) / vt).toBeLessThan(1.02);
    // Faster through the thin upper air: it lands sooner.
    expect(thin.s.impact!.t).toBeLessThan((flat.s as unknown as { impact: { t: number } }).impact.t);
  });
});

describe('incline: air resistance', () => {
  it('from rest, v² = v_t²(1 − e^(−2kd/m)) at the bottom', () => {
    const patch = { angle: 20, L: 200, s0: 200, v0: 0, m: 80, muS: 0.1, muK: 0.05, F: 0, kAir: 0.3 };
    const { s, p } = runModel<InclineParams, { end: string | null; vEnd: number; tEnd: number; Wf: number; Wa: number; E0: number; s: number; v: number }>(inclineModel as AnyModel, patch, 600);
    expect(s.end).toBe('bottom');
    const vt = terminalSpeed(p, -1)!;
    expect(vt).toBeCloseTo(Math.sqrt((p.m * p.g * (Math.sin(20 * DEG) - 0.05 * Math.cos(20 * DEG))) / 0.3), 10);
    const v = vt * Math.sqrt(1 - Math.exp((-2 * p.kAir * p.L) / p.m));
    expect(Math.abs(s.vEnd) / v).toBeCloseTo(1, 5);
    // Energy balance closes: K_end = U_0 − W_friction − W_air.
    const K = 0.5 * p.m * s.vEnd * s.vEnd;
    expect(K + s.Wf + s.Wa).toBeCloseTo(s.E0, 3);
  });

  it('thrown up the slope with air it stops lower than without air', () => {
    const base = { angle: 10, L: 50, s0: 0.5, v0: 8, m: 5, muS: 0.3, muK: 0.2, F: 0 };
    let top0 = 0, top1 = 0;
    runModel<InclineParams, { s: number }>(inclineModel as AnyModel, { ...base, kAir: 0 }, 60, (s) => { top0 = Math.max(top0, s.s); });
    runModel<InclineParams, { s: number }>(inclineModel as AnyModel, { ...base, kAir: 0.5 }, 60, (s) => { top1 = Math.max(top1, s.s); });
    expect(top1).toBeLessThan(top0);
    expect(top1).toBeGreaterThan(0.5);
  });
});

describe('collisions: rolling friction', () => {
  it('slows the cart before the impact, then the struck cart slides d = v₂′²/(2μg)', () => {
    const patch = { m1: 2, m2: 1, v1: 4, v2: 0, x1: 2, x2: 7, e: 0.6, mu: 0.08 };
    const { s, p } = runModel<CollisionParams, CollisionState>(collisionModel as AnyModel, patch, 600);
    const a = p.mu * G_TRACK;
    const gap = p.x2 - p.x1 - CART;
    const u1 = Math.sqrt(p.v1 * p.v1 - 2 * a * gap);
    expect(s.impact).not.toBeNull();
    expect(s.impact!.u1).toBeCloseTo(u1, 10);
    expect(s.impact!.t).toBeCloseTo((p.v1 - u1) / a, 10);
    const { w1, w2 } = afterImpact(p.m1, u1, p.m2, 0, p.e);
    expect(s.impact!.w2).toBeCloseTo(w2, 10);
    expect(s.v1).toBe(0);
    expect(s.v2).toBe(0);
    expect(s.x2 - s.impact!.x2).toBeCloseTo((w2 * w2) / (2 * a), 9);
    expect(s.x1 - s.impact!.x1).toBeCloseTo((w1 * w1) / (2 * a), 9);
    // Energy: initial kinetic = loss in the impact + work of friction.
    const lossImpact = 0.5 * p.m1 * u1 * u1 - (0.5 * p.m1 * w1 * w1 + 0.5 * p.m2 * w2 * w2);
    expect(s.Wr + lossImpact).toBeCloseTo(0.5 * p.m1 * p.v1 * p.v1, 8);
  });

  it('a cart that stops before reaching the other never collides', () => {
    const { s } = runModel<CollisionParams, CollisionState>(collisionModel as AnyModel, { m1: 1, m2: 1, v1: 1, v2: 0, x1: 2, x2: 9, e: 1, mu: 0.1 }, 600);
    expect(s.impact).toBeNull();
    expect(s.finished).toBe(true);
    expect(s.x1 - 2).toBeCloseTo(1 / (2 * 0.1 * G_TRACK), 10);
  });
});

describe('spring: dry friction with the floor', () => {
  it('each half-oscillation loses 2μmg/k of amplitude, keeps the period and stops inside the dead zone', () => {
    const patch = { orientation: 'horizontal' as const, k: 20, m: 1, x0: 0.4, v0: 0, b: 0, F0: 0, mu: 0.05 };
    const times: number[] = [];
    let nTurns = 0;
    const { s, p } = runModel<SpringParams, SpringState>(springModel as AnyModel, patch, 200, (st) => { if (st.turns.length > nTurns) { nTurns = st.turns.length; times.push(st.t); } });
    const d = deadZone(p);
    expect(d).toBeCloseTo((0.05 * 1 * p.g) / 20, 12);
    // Turning points alternate in sign and shrink by 2d each time.
    let A = 0.4;
    for (let i = 0; i < s.turns.length; i++) {
      A -= 2 * d;
      expect(Math.abs(s.turns[i]!)).toBeCloseTo(A, 6);
      expect(Math.sign(s.turns[i]!)).toBe(i % 2 === 0 ? -1 : 1);
    }
    // Half a period between turning points (dry friction does not change the period).
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeCloseTo(period(p) / 2, 3);
    expect(s.stuck).toBe(true);
    expect(Math.abs(s.y[0]!)).toBeLessThanOrEqual(d + 1e-9);
    expect(s.turns.length).toBe(Math.ceil((0.4 - d) / (2 * d)));
    // Energy balance: ½kx₀² = ½kx_f² + W_friction.
    expect(0.5 * p.k * s.y[0]! ** 2 + s.Wfr).toBeCloseTo(0.5 * p.k * 0.16, 6);
  });

  it('does not move at all when released inside the dead zone', () => {
    const { s } = runModel<SpringParams, SpringState>(springModel as AnyModel, { orientation: 'horizontal' as const, k: 20, m: 1, x0: 0.02, v0: 0, b: 0, F0: 0, mu: 0.05 }, 10);
    expect(s.stuck).toBe(true);
    expect(s.y[0]).toBe(0.02);
  });
});

describe('pendulum: air drag', () => {
  it('small oscillations lose ≈ (8/3)(kL/m)A² of amplitude per cycle', () => {
    const patch = { L: 1, theta0: 10, omega0: 0, m: 1, b: 0, kAir: 0.01, driveA: 0 };
    let done = false;
    const { s, p } = runModel<PendulumParams, PendulumState>(pendulumModel as AnyModel, patch, 30, (st) => { done = st.peaks.length >= 4; });
    void done;
    const A0 = 10 * DEG;
    const lossPerCycle = (8 / 3) * airFactor(p) * A0 * A0;
    // peaks[1] is one full cycle after the start (peaks[0] is the first turning point, half a cycle).
    const measured = A0 - s.peaks[1]!;
    expect(measured / lossPerCycle).toBeGreaterThan(0.9);
    expect(measured / lossPerCycle).toBeLessThan(1.1);
    // The amplitude keeps decreasing.
    for (let i = 1; i < s.peaks.length; i++) expect(s.peaks[i]!).toBeLessThan(s.peaks[i - 1]!);
  });
});

describe('circuits: internal resistance', () => {
  it('lowers the current and the terminal voltage; the RC charge is slower', () => {
    const series = circuitModel.validate({ ...circuitModel.defaults, circuit: 'series', V: 9, r: 30, R1: 50, R2: 50 }).params as CircuitParams;
    expect(batteryCurrent(series)).toBeCloseTo(9 / 130, 12);
    expect(terminalVoltage(series)).toBeCloseTo(9 - (9 / 130) * 30, 12);
    const rc = { ...circuitModel.defaults, circuit: 'rc' as const, phase: 'charge' as const, V: 9, r: 250, R1: 750, C: 1000 };
    const { s, p } = runModel<CircuitParams, CircuitState>(circuitModel as AnyModel, rc, 100);
    expect(tau(p)).toBeCloseTo(1, 12);
    expect(s.t63!).toBeCloseTo(1, 9);
  });
});
