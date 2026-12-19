import { describe, expect, it } from 'vitest';
import { BODIES, createState, elementsFrom, G_SI, initialElements, mu, orbitModel, specificAngMom, specificEnergy, step, type OrbitParams } from '../../src/simulations/gravity-orbits/model';

const base = (o: Partial<OrbitParams> = {}): OrbitParams => orbitModel.validate({ ...orbitModel.defaults, ...o }).params;
const vCirc = (rKm: number, M = BODIES.earth.M) => Math.sqrt((G_SI * M) / (rKm * 1000));

function run(p: OrbitParams, seconds: number) {
  const s = createState(p);
  const n = Math.round(seconds / p.dt);
  for (let i = 0; i < n && !s.collided && !s.escaped; i++) step(s, p, p.dt);
  return s;
}

describe('Orbits — circular orbit stability', () => {
  it('stays circular within 1e-6 relative radius over 10 orbits (Verlet, dt = 2 s)', () => {
    const p = base({ r0: 10000, vt: vCirc(10000), integrator: 'verlet', dt: 2 });
    const T = initialElements(p).period!;
    const s = run(p, 10 * T);
    expect(s.collided).toBeNull();
    expect((s.maxR - s.minR) / (p.r0 * 1000)).toBeLessThan(1e-6);
    expect(s.revolutions).toBe(10);
  });

  it('measured period matches Kepler’s third law', () => {
    const p = base({ r0: 9000, vt: 7500, integrator: 'verlet', dt: 1 });
    const el = initialElements(p);
    expect(el.type).toBe('elliptical');
    const s = run(p, 2.2 * el.period!);
    const measured = s.revTimes[1]! - s.revTimes[0]!;
    // Revolution timing is interpolated; error dominated by O(dt²) phase error.
    expect(Math.abs(measured - el.period!) / el.period!).toBeLessThan(1e-4);
  });
});

describe('Orbits — conservation laws and integrators', () => {
  it('Verlet keeps bounded energy error; Euler drifts', () => {
    const common = { r0: 10000, vt: 7000, dt: 30 } as const;
    const pv = base({ ...common, integrator: 'verlet' });
    const pe = base({ ...common, integrator: 'euler' });
    const T = initialElements(pv).period!;
    const sv = run(pv, 3 * T);
    const se = run(pe, 3 * T);
    const drift = (p: OrbitParams, s: ReturnType<typeof run>) => Math.abs((specificEnergy(mu(p), s.y) - s.E0) / s.E0);
    expect(sv.maxDrift).toBeLessThan(5e-3);
    expect(drift(pe, se)).toBeGreaterThan(10 * drift(pv, sv));
  });

  it('angular momentum is conserved to round-off by Verlet (central force)', () => {
    const p = base({ r0: 8000, vt: 8600, integrator: 'verlet', dt: 2 });
    const s = run(p, 20000);
    expect(Math.abs((specificAngMom(s.y) - s.L0) / s.L0)).toBeLessThan(1e-10);
  });

  it('RK4 energy error shrinks as dt⁴', () => {
    const errAt = (dt: number) => {
      const p = base({ r0: 8000, vt: 8600, integrator: 'rk4', dt });
      const s = run(p, 6000);
      return Math.abs((specificEnergy(mu(p), s.y) - s.E0) / s.E0);
    };
    const e1 = errAt(20), e2 = errAt(10);
    expect(e1 / e2).toBeGreaterThan(10); // ideally 16 (some orders of magnitude from round-off)
  });
});

describe('Orbits — trajectory classes', () => {
  it('escape speed gives E ≥ 0 and the satellite escapes', () => {
    const p = base({ r0: 10000, vt: Math.sqrt(2) * vCirc(10000) * 1.05, dt: 20 });
    const el = initialElements(p);
    expect(el.energy).toBeGreaterThan(0);
    expect(el.type).toBe('hyperbolic');
    const s = run(p, 3e6);
    expect(s.escaped).toBe(true);
  });

  it('too slow → collision with the surface, detected at r = R', () => {
    const p = base({ r0: 12000, vt: 3000, dt: 2 });
    expect(initialElements(p).rp).toBeLessThan(p.R * 1000);
    const s = run(p, 1e5);
    expect(s.collided).not.toBeNull();
    expect(Math.hypot(s.collided!.x, s.collided!.y)).toBeCloseTo(p.R * 1000, 3);
  });

  it('orbiter mass does not change the trajectory', () => {
    const a = run(base({ m: 1, vt: 6000 }), 5000);
    const b = run(base({ m: 1e8, vt: 6000 }), 5000);
    expect(a.y[0]).toBe(b.y[0]);
    expect(a.y[1]).toBe(b.y[1]);
  });

  it('orbital elements: circular speed gives e ≈ 0 and rp = ra = r0', () => {
    const p = base({ r0: 20000, vt: vCirc(20000) });
    const el = elementsFrom(mu(p), createState(p).y);
    expect(el.e).toBeLessThan(1e-9);
    expect(el.rp / 1000).toBeCloseTo(20000, 3);
    expect(el.ra! / 1000).toBeCloseTo(20000, 3);
  });

  it('validation keeps r0 outside the central body', () => {
    const r = orbitModel.validate({ ...orbitModel.defaults, r0: 1000 });
    expect(r.params.r0).toBeGreaterThan(r.params.R);
    expect(r.issues.some((i) => i.key === 'r0')).toBe(true);
  });
});
