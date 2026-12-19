import { describe, expect, it } from 'vitest';
import { contourLevels, contourSegments, fieldAt, K_COULOMB, MICRO, potentialGrid, traceFieldLines, type Charge } from '../../src/simulations/electric-field/field';
import { createState, electricModel, step, testEnergy, type ElectricParams } from '../../src/simulations/electric-field/model';

const q = (id: string, x: number, y: number, qq: number): Charge => ({ id, x, y, q: qq });
const base = (o: Partial<ElectricParams> = {}): ElectricParams => electricModel.validate({ ...electricModel.defaults, ...o }).params;

describe('Electric field — point charge', () => {
  it('matches Coulomb: |E| = k|q|/r², V = kq/r, pointing away from + charges', () => {
    const f = fieldAt([q('a', 0, 0, 2)], 2, 0);
    expect(f.Ex).toBeCloseTo((K_COULOMB * 2e-6) / 4, 6);
    expect(f.Ey).toBeCloseTo(0, 12);
    expect(f.V).toBeCloseTo((K_COULOMB * 2e-6) / 2, 6);
  });

  it('reversing the sign reverses the field and the potential', () => {
    const p = fieldAt([q('a', 0.3, -0.2, 3)], 1.1, 0.7);
    const n = fieldAt([q('a', 0.3, -0.2, -3)], 1.1, 0.7);
    expect(n.Ex).toBeCloseTo(-p.Ex, 9);
    expect(n.Ey).toBeCloseTo(-p.Ey, 9);
    expect(n.V).toBeCloseTo(-p.V, 9);
  });

  it('inverse-square law: doubling distance divides |E| by 4 and V by 2', () => {
    const c = [q('a', 0, 0, 1)];
    const a = fieldAt(c, 0.7, 0.7), b = fieldAt(c, 1.4, 1.4);
    expect(Math.hypot(a.Ex, a.Ey) / Math.hypot(b.Ex, b.Ey)).toBeCloseTo(4, 10);
    expect(a.V / b.V).toBeCloseTo(2, 10);
  });

  it('respects rotational symmetry', () => {
    const c = [q('a', 0, 0, 1)];
    const m = (x: number, y: number) => { const f = fieldAt(c, x, y); return Math.hypot(f.Ex, f.Ey); };
    expect(m(1, 0)).toBeCloseTo(m(0, 1), 9);
    expect(m(1, 0)).toBeCloseTo(m(Math.SQRT1_2, -Math.SQRT1_2), 9);
  });

  it('masks evaluations at the singularity', () => {
    expect(fieldAt([q('a', 0, 0, 1)], 0.01, 0).masked).toBe(true);
    expect(Number.isNaN(fieldAt([q('a', 0, 0, 1)], 0, 0).Ex)).toBe(true);
  });
});

describe('Electric field — superposition', () => {
  it('field of several charges is the vector sum', () => {
    const cs = [q('a', -1, 0, 2), q('b', 1, 0.5, -1), q('c', 0, 2, 0.5)];
    const total = fieldAt(cs, 0.3, -0.4);
    let Ex = 0, Ey = 0, V = 0;
    for (const c of cs) { const f = fieldAt([c], 0.3, -0.4); Ex += f.Ex; Ey += f.Ey; V += f.V; }
    expect(total.Ex).toBeCloseTo(Ex, 9);
    expect(total.Ey).toBeCloseTo(Ey, 9);
    expect(total.V).toBeCloseTo(V, 9);
  });

  it('null point midway between equal positive charges; V there is not zero', () => {
    const f = fieldAt([q('a', -1, 0, 2), q('b', 1, 0, 2)], 0, 0);
    expect(Math.hypot(f.Ex, f.Ey)).toBeLessThan(1e-9);
    expect(f.V).toBeCloseTo((2 * K_COULOMB * 2 * MICRO) / 1, 6);
  });

  it('dipole: V = 0 on the perpendicular bisector, field parallel to the axis there', () => {
    const f = fieldAt([q('a', -1, 0, 2), q('b', 1, 0, -2)], 0, 1.3);
    expect(f.V).toBeCloseTo(0, 6);
    expect(Math.abs(f.Ey)).toBeLessThan(1e-9 * Math.abs(f.Ex));
    expect(f.Ex).toBeGreaterThan(0); // from + (left) towards − (right)
  });
});

describe('Electric field — lines and equipotentials', () => {
  const bounds = { xmin: -4, xmax: 4, ymin: -3, ymax: 3 };

  it('dipole field lines leave + and end on −, and follow the field direction', () => {
    const cs = [q('p', -1, 0, 2), q('n', 1, 0, -2)];
    const lines = traceFieldLines(cs, { linesPerMicroC: 6, bounds });
    expect(lines.length).toBeGreaterThan(0);
    const fromP = lines.filter((l) => l.originId === 'p');
    // Lines from − are only kept if they do not end on + (no duplicates).
    expect(lines.filter((l) => l.originId === 'n').every((l) => l.endsOn !== 'p')).toBe(true);
    expect(fromP.length).toBe(12);
    expect(fromP.filter((l) => l.endsOn === 'n').length).toBeGreaterThan(fromP.length * 0.6);
    // Check tangency on a sample segment of one line.
    const pts = lines[0]!.points;
    const i = 20;
    const dx = pts[2 * i + 2]! - pts[2 * i]!, dy = pts[2 * i + 3]! - pts[2 * i + 1]!;
    const f = fieldAt(cs, (pts[2 * i]! + pts[2 * i + 2]!) / 2, (pts[2 * i + 1]! + pts[2 * i + 3]!) / 2);
    const cos = (dx * f.Ex + dy * f.Ey) / (Math.hypot(dx, dy) * Math.hypot(f.Ex, f.Ey));
    expect(cos).toBeGreaterThan(0.999);
  });

  it('number of lines is proportional to |q|', () => {
    const l1 = traceFieldLines([q('a', 0, 0, 1)], { linesPerMicroC: 8, bounds });
    const l2 = traceFieldLines([q('a', 0, 0, 2)], { linesPerMicroC: 8, bounds });
    expect(l2.length).toBe(2 * l1.length);
  });

  it('equipotential segments lie on the requested level and are perpendicular to E', () => {
    const cs = [q('a', -1, 0, 2), q('b', 1, 0, -1)];
    const grid = potentialGrid(cs, bounds, 161, 121);
    const level = 5000;
    const segs = contourSegments(grid, level);
    expect(segs.length).toBeGreaterThan(40);
    for (let i = 0; i < segs.length; i += 40) {
      const x = (segs[i]! + segs[i + 2]!) / 2, y = (segs[i + 1]! + segs[i + 3]!) / 2;
      expect(Math.abs(fieldAt(cs, x, y).V - level) / level).toBeLessThan(0.05);
    }
    const s = 4 * 10;
    const tx = segs[s + 2]! - segs[s]!, ty = segs[s + 3]! - segs[s + 1]!;
    const f = fieldAt(cs, (segs[s]! + segs[s + 2]!) / 2, (segs[s + 1]! + segs[s + 3]!) / 2);
    expect(Math.abs(tx * f.Ex + ty * f.Ey) / (Math.hypot(tx, ty) * Math.hypot(f.Ex, f.Ey))).toBeLessThan(0.1);
  });

  it('contour levels follow 1-2-5 steps and include 0 when V changes sign', () => {
    const lv = contourLevels(-3000, 20000);
    expect(lv).toContain(0);
    expect(lv).toContain(10000);
    expect(lv).toContain(-2000);
    expect(lv).not.toContain(-5000);
  });
});

describe('Electric field — test charge dynamics', () => {
  it('a positive test charge is repelled by a positive source; energy is conserved', () => {
    const p = base({ charges: [q('a', 0, 0, 2)], testEnabled: true, testX: 0.5, testY: 0, testQ: 0.05, testMass: 1 });
    const s = createState(p);
    for (let i = 0; i < 240 * 3; i++) step(s, p, 1 / 240);
    expect(s.y[0]).toBeGreaterThan(0.5);
    expect(Math.abs(s.y[1]!)).toBeLessThan(1e-12);
    const E = testEnergy(p, s.y);
    expect(Math.abs(E - s.E0) / Math.abs(s.E0)).toBeLessThan(1e-6);
  });

  it('an attracted test charge collides with the source and stops', () => {
    const p = base({ charges: [q('a', 0, 0, 2)], testEnabled: true, testX: 1, testY: 0, testQ: -0.05, testMass: 1 });
    const s = createState(p);
    for (let i = 0; i < 240 * 20 && !s.collided; i++) step(s, p, 1 / 240);
    expect(s.collided).toBe('a');
    expect(electricModel.status(s, p).finished).toBe(true);
  });

  it('validation sanitises the charge list', () => {
    const r = electricModel.validate({ charges: [{ id: 'a', x: 0, y: 0, q: 5000 }, { x: 'bad' }, { id: 'a', x: 100, y: 0, q: 1 }] });
    expect(r.params.charges.length).toBe(2);
    expect(r.params.charges[0]!.q).toBe(1000); // ±1000 of the chosen charge unit
    expect(r.params.charges[1]!.x).toBe(20);
    expect(r.params.charges[1]!.id).not.toBe('a');
  });

  it('units: an electron circles a proton at 15 pm with the Coulomb period', () => {
    const me = 9.1093837015e-31, e = 1.602176634e-19, r = 15e-12;
    const v = Math.sqrt((K_COULOMB * e * e) / (me * r));
    const p: ElectricParams = electricModel.validate({
      ...electricModel.defaults, lengthUnit: 'pm', chargeUnit: 'e',
      charges: [{ id: 'p', x: 0, y: 0, q: 1 }],
      testEnabled: true, testQ: -1, testMass: me * 1000, testX: 15, testY: 0, testVx: 0, testVy: v,
    }).params;
    expect(p.testMass).toBeCloseTo(me * 1000, 40);
    // The field 15 pm from a proton, in N/C.
    expect(electricModel.measurements(createState(p), p).length).toBeGreaterThan(0);
    const dt = electricModel.dt(p);
    const speed = electricModel.defaultSpeed(p);
    expect(speed / dt).toBeLessThan(2000); // playable
    const s = createState(p);
    const T = (2 * Math.PI * r) / v;
    let rMin = Infinity, rMax = 0;
    while (s.t < T) {
      step(s, p, dt);
      const rr = Math.hypot(s.y[0]!, s.y[1]!);
      rMin = Math.min(rMin, rr); rMax = Math.max(rMax, rr);
    }
    // One full turn: back near the start, at a constant radius of 15 pm.
    expect(rMin).toBeGreaterThan(14.9);
    expect(rMax).toBeLessThan(15.1);
    expect(Math.hypot(s.y[0]! - 15, s.y[1]!)).toBeLessThan(0.2);
    expect(Math.abs(testEnergy(p, s.y) - s.E0) / Math.abs(s.E0)).toBeLessThan(1e-6);
  });

  it('units: the field and the potential scale with the chosen units', () => {
    const base = electricModel.validate({ ...electricModel.defaults, charges: [{ id: 'a', x: 0, y: 0, q: 1 }], probeA: { x: 2, y: 0 } }).params;
    const read = (p: ElectricParams) => Object.fromEntries(electricModel.measurements(createState(p), p).map((m) => [m.id, m.value as number]));
    const si = read(base);
    // 1 nC at 2 mm: k·1e-9/(2e-3)² = 2.247e6 N/C, V = 4494 V.
    const small = read({ ...base, lengthUnit: 'mm', chargeUnit: 'nC' });
    expect(small.EA).toBeCloseTo((K_COULOMB * 1e-9) / 4e-6, -1);
    expect(small.VA).toBeCloseTo((K_COULOMB * 1e-9) / 2e-3, 3);
    expect(si.EA).toBeCloseTo((K_COULOMB * MICRO) / 4, 6);
  });
});
