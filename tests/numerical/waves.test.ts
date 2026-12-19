import { describe, expect, it } from 'vitest';
import {
  CELLS, envelopeMax, envelopeNodes, harmonic, measuredPeriod, measuredSpeed, reflectedSign, waveSpeed, wavesModel, type WaveParams,
} from '../../src/simulations/waves/model';

function run(patch: Partial<WaveParams>, until?: number) {
  const { params: p } = wavesModel.validate({ ...wavesModel.defaults, ...patch });
  const s = wavesModel.createState(p);
  const dt = wavesModel.dt(p);
  while (!s.done && (until === undefined || s.t < until - dt / 2)) wavesModel.step(s, p, dt);
  return { s, p };
}

describe('waves on a string (leapfrog, Courant 1)', () => {
  it('a pulse travels at v = √(T/μ)', () => {
    for (const T of [4, 16, 100]) {
      const { s, p } = run({ source: 'pulse', T, mu: 10, L: 2, A: 2, gamma: 0 });
      expect(measuredSpeed(s, p)! / waveSpeed(p)).toBeCloseTo(1, 9);
    }
    expect(waveSpeed({ ...wavesModel.defaults, T: 16, mu: 10 })).toBeCloseTo(40, 12);
  });

  it('reflects inverted at a fixed end, upright at a free end, and not at all at an open end', () => {
    const base = { source: 'pulse' as const, A: 2, gamma: 0 };
    const a = run({ ...base, end: 'fixed' }), b = run({ ...base, end: 'free' }), c = run({ ...base, end: 'open' });
    expect(reflectedSign(a.s, a.p)).toBe(-1);
    expect(reflectedSign(b.s, b.p)).toBe(1);
    expect(reflectedSign(c.s, c.p)).toBe(0);
    // Without damping the reflected pulse keeps its full height.
    expect(-a.s.backMin / 0.02).toBeCloseTo(1, 2);
    expect(b.s.backMax / 0.02).toBeCloseTo(1, 2);
  });

  it('two opposite pulses cancel exactly when they meet; equal ones double', () => {
    const inv = run({ source: 'two-pulses', A: 2, inverted: true, gamma: 0 });
    expect(inv.s.minPeak).toBeLessThan(1e-12);
    const same = run({ source: 'two-pulses', A: 2, inverted: false, gamma: 0 });
    expect(same.s.peak / 0.02).toBeCloseTo(2, 3);
  });

  it('a released mode oscillates at f_n = n v / 2L', () => {
    for (const n of [1, 2, 3]) {
      const { s, p } = run({ source: 'mode', n, A: 1, gamma: 0 });
      expect((1 / measuredPeriod(s)!) / harmonic(p, n, 'fixed')!).toBeCloseTo(1, 6);
    }
  });

  it('energy is conserved without damping and decays with it', () => {
    const dt = (p: WaveParams) => p.L / (CELLS * waveSpeed(p));
    const { s: s0, p } = run({ source: 'mode', n: 2, gamma: 0 }, 0.001);
    const E0 = wavesModel.measurements(s0, p).find((m) => m.id === 'E')!.value!;
    const { s: s1 } = run({ source: 'mode', n: 2, gamma: 0 }, 0.2);
    const E1 = wavesModel.measurements(s1, p).find((m) => m.id === 'E')!.value!;
    expect(E1 / E0).toBeCloseTo(1, 2);
    expect(dt(p)).toBeGreaterThan(0);
    const d = run({ source: 'mode', n: 2, gamma: 2 }, 0.2);
    const Ed = wavesModel.measurements(d.s, d.p).find((m) => m.id === 'E')!.value!;
    expect(Ed / E0).toBeLessThan(0.75);
  });

  it('driving at a harmonic builds a standing wave with n − 1 interior nodes', () => {
    for (const n of [1, 2, 3]) {
      const { s, p } = run({ source: 'driver', f: n * 10, A: 1, gamma: 0.5, end: 'fixed' });
      expect(envelopeNodes(s)).toBe(n - 1);
      expect(envelopeMax(s) / (p.A / 100)).toBeGreaterThan(5);
    }
    const off = run({ source: 'driver', f: 15, A: 1, gamma: 0.5, end: 'fixed' });
    expect(envelopeMax(off.s) / 0.01).toBeLessThan(3);
  });

  it('a fixed–free string resonates at odd multiples of v/4L', () => {
    const p = { ...wavesModel.defaults, end: 'free' as const };
    expect(harmonic(p, 1)).toBeCloseTo(5, 12);
    expect(harmonic(p, 2)).toBeCloseTo(15, 12);
    const { s } = run({ source: 'driver', f: 15, A: 1, gamma: 0.5, end: 'free' });
    expect(envelopeMax(s) / 0.01).toBeGreaterThan(5);
  });
});
