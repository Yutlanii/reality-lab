import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../../src/simulations/core/engine';
import { createState, idealSolution, predictTrajectory, projectileDt, projectileModel, step, type ProjectileParams } from '../../src/simulations/projectile-motion/model';

const base = (o: Partial<ProjectileParams> = {}): ProjectileParams => projectileModel.validate({ ...projectileModel.defaults, ...o }).params;

function runToEnd(p: ProjectileParams) {
  const s = createState(p);
  const dt = projectileDt(p);
  for (let i = 0; i < 5_000_000 && !s.impact && !s.shortOfLevel; i++) step(s, p, dt);
  return s;
}

describe('Projectile — ideal model vs analytic solution', () => {
  // Tolerance: RK4 is exact for constant acceleration; impact location uses Hermite interpolation (exact for cubics).
  const TOL = 1e-6;

  it.each([
    [20, 45, 0, 0],
    [25, 50, 0, 0],
    [15, 0, 40, 0],
    [28, 55, 0, 15],
    [30, 30, 10, -20],
    [10, -30, 50, 0],
  ])('v0=%d θ=%d y0=%d yf=%d', (v0, angle, h0, hf) => {
    const p = base({ v0, angle, h0, hf, drag: false });
    const ideal = idealSolution(p);
    const s = runToEnd(p);
    expect(s.impact).not.toBeNull();
    expect(Math.abs(s.impact!.x - ideal.range!)).toBeLessThan(TOL * Math.max(1, ideal.range!));
    expect(Math.abs(s.impact!.t - ideal.tFlight!)).toBeLessThan(TOL * Math.max(1, ideal.tFlight!));
    expect(Math.abs(Math.hypot(s.impact!.vx, s.impact!.vy) - ideal.impactSpeed!)).toBeLessThan(1e-4);
    if (angle > 0) {
      expect(Math.abs(s.apex!.y - ideal.hMax)).toBeLessThan(TOL * Math.max(1, ideal.hMax));
      expect(Math.abs(s.apex!.t - ideal.tApex)).toBeLessThan(TOL);
    }
  });

  it('R = v0² sin(2θ)/g at equal heights and 45° is optimal', () => {
    const g = 9.80665;
    const p = base({ v0: 20, angle: 45, drag: false });
    expect(idealSolution(p).range!).toBeCloseTo((20 * 20) / g, 9);
    const r44 = idealSolution(base({ v0: 20, angle: 44, drag: false })).range!;
    const r46 = idealSolution(base({ v0: 20, angle: 46, drag: false })).range!;
    expect(r44).toBeLessThan(idealSolution(p).range!);
    expect(r46).toBeLessThan(idealSolution(p).range!);
    expect(r44).toBeCloseTo(r46, 9);
  });

  it('changing gravity scales the trajectory as 1/g', () => {
    const e = idealSolution(base({ v0: 15, angle: 45, planet: 'earth', g: 9.80665 }));
    const m = idealSolution(base({ v0: 15, angle: 45, planet: 'moon', g: 1.625 }));
    expect(m.range! / e.range!).toBeCloseTo(9.80665 / 1.625, 9);
    expect(m.hMax / e.hMax).toBeCloseTo(9.80665 / 1.625, 9);
  });

  it('launching from a cliff: optimal angle is below 45°', () => {
    let best = 0, bestAngle = 0;
    for (let a = 20; a <= 50; a += 0.5) {
      const r = idealSolution(base({ v0: 15, angle: a, h0: 30, hf: 0 })).range!;
      if (r > best) { best = r; bestAngle = a; }
    }
    expect(bestAngle).toBeLessThan(45);
  });

  it('zero initial velocity is handled (falls straight down or ends at once)', () => {
    const atGround = runToEnd(base({ v0: 0, angle: 30, h0: 0, hf: 0 }));
    expect(atGround.impact).not.toBeNull();
    expect(atGround.impact!.x).toBe(0);
    const fall = runToEnd(base({ v0: 0, angle: 30, h0: 20, hf: 0 }));
    expect(fall.impact!.t).toBeCloseTo(Math.sqrt((2 * 20) / 9.80665), 6);
    expect(fall.impact!.x).toBeCloseTo(0, 12);
  });

  it('landing level above the apex is reported, not crashed', () => {
    const p = base({ v0: 10, angle: 45, h0: 0, hf: 50 });
    expect(idealSolution(p).range).toBeNull();
    const s = runToEnd(p);
    expect(s.impact).toBeNull();
    expect(s.shortOfLevel).toBe(true);
    expect(projectileModel.status(s, p).finished).toBe(true);
  });
});

describe('Projectile — drag model', () => {
  it('drag reduces range and height, and breaks the symmetry', () => {
    const ideal = runToEnd(base({ v0: 40, angle: 45, drag: false }));
    const d = runToEnd(base({ v0: 40, angle: 45, drag: true }));
    expect(d.impact!.x).toBeLessThan(ideal.impact!.x);
    expect(d.apex!.y).toBeLessThan(ideal.apex!.y);
    // Descent steeper than ascent: impact angle > launch angle.
    const impactAngle = Math.atan2(-d.impact!.vy, d.impact!.vx) * 180 / Math.PI;
    expect(impactAngle).toBeGreaterThan(45);
    // Apex lies beyond the midpoint of the range.
    expect(d.apex!.x).toBeGreaterThan(d.impact!.x / 2);
  });

  it('drag result converges as the step is refined (RK4)', () => {
    const p = base({ v0: 40, angle: 35, drag: true });
    const run = (dt: number) => { const s = createState(p); while (!s.impact) step(s, p, dt); return s.impact.x; };
    const r1 = run(1 / 100), r2 = run(1 / 400), r3 = run(1 / 1600);
    expect(Math.abs(r2 - r3)).toBeLessThan(1e-5);
    expect(Math.abs(r1 - r3)).toBeLessThan(1e-3);
  });

  it('a falling object approaches terminal velocity √(g/k)', () => {
    // 300 m fall: v(t) = v_t·tanh(g t / v_t) reaches > 99 % of v_t before impact.
    const p = base({ v0: 0, angle: -90, h0: 200, hf: -100, drag: true, mass: 0.145, diameter: 0.074, cd: 0.47, rho: 1.225 });
    const s = runToEnd(p);
    const k = (0.5 * p.rho * p.cd * Math.PI * p.diameter ** 2 / 4) / p.mass;
    const vt = Math.sqrt(p.g / k);
    expect(Math.abs(s.impact!.vy)).toBeLessThan(vt);
    expect(Math.abs(s.impact!.vy) / vt).toBeGreaterThan(0.99);
    // Analytic check of the speed at the time of impact.
    expect(Math.abs(s.impact!.vy)).toBeCloseTo(vt * Math.tanh((p.g * s.impact!.t) / vt), 4);
  });
});

describe('Projectile — validation and engine', () => {
  it('rejects or clamps invalid params explicitly', () => {
    const r = projectileModel.validate({ v0: -5, angle: 'abc', g: 1e9, planet: 'pluto' });
    expect(r.params.v0).toBe(0);
    expect(r.params.angle).toBe(projectileModel.defaults.angle);
    expect(r.params.g).toBe(1e4); // clamped to the typed range, not the slider
    expect(r.params.planet).toBe('earth');
    expect(r.issues.length).toBeGreaterThanOrEqual(4);
  });

  it('choosing a planet sets g; editing g sets "custom"', () => {
    const e = new SimulationEngine(projectileModel);
    e.update('planet', 'moon');
    expect(e.params.g).toBeCloseTo(1.625);
    e.update('g', 5);
    expect(e.params.planet).toBe('custom');
  });

  it('result does not depend on the frame rate', () => {
    const run = (fps: number) => {
      const e = new SimulationEngine(projectileModel, { ...projectileModel.defaults, v0: 30, angle: 40 });
      e.play();
      for (let i = 0; i < fps * 30 && e.phase === 'running'; i++) e.tick(1 / fps);
      return e.state.impact!.x;
    };
    expect(run(30)).toBeCloseTo(run(144), 9);
  });

  it('prediction matches the simulated run', () => {
    const p = base({ v0: 35, angle: 40, drag: true });
    const pred = predictTrajectory(p).state;
    const s = runToEnd(p);
    expect(pred.impact!.x).toBeCloseTo(s.impact!.x, 9);
  });
});
