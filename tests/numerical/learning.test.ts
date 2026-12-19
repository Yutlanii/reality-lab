/**
 * The learning content must agree with the physics engine:
 * - every Resolver problem: the analytic solution matches the headless simulation;
 * - every Academy "predict" step: the stated answer matches what the simulation measures;
 * - every lesson/experiment reference exists and every lab parameter set validates.
 */
import { describe, expect, it } from 'vitest';
import { PROBLEMS, PROBLEM_MODELS, defaultValues, sanitizeValues, tn, type V } from '../../src/learning/problems';
import { COURSES, getLesson, totalLessons } from '../../src/learning/academy';
import { SimulationEngine } from '../../src/simulations/core/engine';
import { MODELS } from '../../src/simulations/registry';

function checkAgreement(id: string, values: V) {
  const p = PROBLEMS.find((x) => x.id === id)!;
  const sol = p.solve(values);
  expect(sol.steps.length).toBeGreaterThan(0);
  expect(p.statement(values).length).toBeGreaterThan(20);
  for (const r of sol.results) expect(Number.isFinite(r.value)).toBe(true);
  // The parameters sent to the lab are valid as they are.
  const model = PROBLEM_MODELS[p.topic]!;
  expect(model, `model for topic ${p.topic}`).toBeTruthy();
  const { issues } = model.validate({ ...model.defaults, ...p.sim(values, sol) });
  expect(issues.map((i) => i.message)).toEqual([]);
  const v = p.verify?.(values, sol);
  if (sol.impossible) return;
  expect(v, `${id} has a verification`).toBeTruthy();
  let compared = 0;
  for (const r of sol.results) {
    const sim = v!.values[r.id];
    if (sim === undefined) continue;
    expect(Number.isFinite(sim), `${id}.${r.id} confirmed by the simulation`).toBe(true);
    expect(Math.abs(sim - r.value) / Math.max(Math.abs(r.value), 1e-9), `${id}.${r.id}: analytic ${r.value} vs simulated ${sim}`).toBeLessThan(0.01);
    compared++;
  }
  expect(compared).toBeGreaterThan(0);
}

describe('Resolver problems', () => {
  for (const p of PROBLEMS) {
    it(`${p.id}: default data — solution agrees with the simulation`, () => checkAgreement(p.id, defaultValues(p)));
    for (const preset of p.presets ?? []) {
      it(`${p.id}: preset ${preset.label}`, () => checkAgreement(p.id, sanitizeValues(p, { ...defaultValues(p), ...preset.values })));
    }
  }

  it('known textbook values', () => {
    const get = (id: string, vals: Partial<V>) => {
      const p = PROBLEMS.find((x) => x.id === id)!;
      return p.solve(sanitizeValues(p, { ...defaultValues(p), ...vals })).results;
    };
    // 20 m/s at 45°, g = 9.81 → R = 40.77 m
    expect(get('oblique-launch', { v0: 20, angle: 45, g: 9.81 }).find((r) => r.id === 'x')!.value).toBeCloseTo(40.775, 2);
    // ISS-like orbit at 400 km: v ≈ 7.67 km/s, T ≈ 92.6 min
    const iss = get('circular-orbit', { alt: 400 });
    expect(iss[0]!.value).toBeCloseTo(7669, -1);
    expect(iss[1]!.value / 60).toBeCloseTo(92.6, 0);
    // Earth's escape velocity ≈ 11.19 km/s
    expect(get('escape-velocity', { alt: 0 })[0]!.value).toBeCloseTo(11186, -1);
    // Geostationary altitude ≈ 35 786 km
    expect(get('geostationary', { Th: 23.9345 })[0]!.value).toBeCloseTo(35786, -2);
    // 1 m pendulum: T = 2.006 s
    expect(get('pendulum-period', { L: 1, g: 9.81 })[0]!.value).toBeCloseTo(2.006, 3);
    // 3 µC and −2 µC at 0.5 m → 0.2157 N
    expect(get('coulomb-force', { q1: 3, q2: -2, d: 0.5 })[0]!.value).toBeCloseTo(0.2157, 3);
  });

  it('impossible data is flagged, not invented', () => {
    const p = PROBLEMS.find((x) => x.id === 'angle-for-range')!;
    const sol = p.solve(sanitizeValues(p, { v0: 10, R: 100, g: 9.81 }));
    expect(sol.impossible).toMatch(/alcance máximo/);
    expect(p.verify!(sanitizeValues(p, { v0: 10, R: 100, g: 9.81 }), sol)).toBeNull();
  });

  it('sanitizeValues clamps to ranges and ignores garbage', () => {
    const p = PROBLEMS.find((x) => x.id === 'pendulum-period')!;
    const v = sanitizeValues(p, { L: 1e9, g: 'abc' });
    expect(v.L).toBe(1e6); // the widest length the Resolver accepts
    expect(v.g).toBe(9.81);
  });

  it('TeX number formatting', () => {
    expect(tn(1234.5678)).toBe('1235');
    expect(tn(0.5)).toBe('0.5');
    expect(tn(5.9722e24)).toBe('5.972\\times 10^{24}');
    expect(tn(-2e-6)).toBe('-2\\times 10^{-6}');
  });
});

describe('Academy', () => {
  it('has one course per lab, with lessons and steps', () => {
    expect(COURSES.length).toBe(MODELS.size);
    expect(totalLessons).toBeGreaterThanOrEqual(12);
    for (const c of COURSES) {
      expect(MODELS.has(c.labId)).toBe(true);
      for (const l of c.lessons) {
        expect(l.steps.length).toBeGreaterThanOrEqual(3);
        expect(getLesson(c.id, l.id)?.lesson).toBe(l);
        for (const s of l.steps) if (s.kind === 'quiz') expect(s.correct).toBeLessThan(s.options.length);
      }
    }
  });

  it('every step setup is a valid parameter set for its lab', () => {
    for (const c of COURSES) {
      const model = MODELS.get(c.labId)!;
      for (const l of c.lessons) for (const s of l.steps) {
        if ((s.kind === 'predict' || s.kind === 'try') && s.setup) {
          const { issues } = model.validate({ ...model.defaults, ...s.setup });
          expect(issues.map((i) => `${c.id}/${l.id}: ${i.message}`)).toEqual([]);
        }
        if (s.kind === 'try' && s.controls) for (const k of s.controls) if (k !== '*') expect(model.params.some((p) => p.key === k), `${l.id} control ${k}`).toBe(true);
      }
    }
  });

  for (const c of COURSES) for (const l of c.lessons) l.steps.forEach((s, i) => {
    if (s.kind !== 'predict') return;
    it(`${c.id}/${l.id} step ${i + 1}: the predicted answer matches the simulation`, () => {
      const model = MODELS.get(c.labId)!;
      const engine = new SimulationEngine(model, { ...model.defaults, ...s.setup });
      const answer = s.answer(engine.params);
      let measured: number | null = null;
      for (let k = 0; k < 200 && measured === null; k++) {
        engine.play();
        engine.tick(0.5); // advance in chunks of wall time × speed
        measured = s.measure({ params: engine.params, state: engine.state, runs: engine.runs });
        if (engine.phase === 'finished' && measured === null) break;
      }
      expect(measured, 'the simulation produced a measurement').not.toBeNull();
      expect(Math.abs(measured! - answer) / Math.abs(answer)).toBeLessThan(s.tolerance);
    });
  });
});
