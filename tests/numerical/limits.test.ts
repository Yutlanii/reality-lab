/**
 * Values far outside the sliders. Every number parameter accepts the range in its
 * `limits` when typed, and every Resolver input its [min, max]. At both ends of
 * those ranges (one parameter at a time, the rest at their defaults):
 * - the model stays finite and finishes (or keeps running) in a playable way:
 *   a sane number of integration steps per real second at the default speed, and a
 *   run that ends within a reasonable real time;
 * - every Resolver solution still agrees with the simulation.
 */
import { describe, expect, it } from 'vitest';
import { MODELS } from '../../src/simulations/registry';
import { paramRange, type AnyModel } from '../../src/simulations/core/types';
import { PROBLEMS, PROBLEM_MODELS, defaultValues, sanitizeValues, type V } from '../../src/learning/problems';

/** Integration steps per real second the engine can afford comfortably. */
const MAX_STEPS_PER_SECOND = 40_000;
/** Longest run (real seconds at the default speed) a finishing lab may take. */
const MAX_RUN_SECONDS = 90;
/** Hard cap on steps for one headless run. */
const MAX_STEPS = 400_000;

function paramsWith(model: AnyModel, key: string, value: number) {
  const changed = model.applyChange ? model.applyChange({ ...model.defaults }, key, value) : { ...model.defaults, [key]: value };
  return model.validate(changed).params;
}

function finiteState(model: AnyModel, s: unknown, p: unknown): string | null {
  if (!Number.isFinite(model.time(s))) return `time is ${model.time(s)}`;
  for (const m of model.measurements(s, p)) {
    if (m.value === null || m.value === undefined) continue;
    if (typeof m.value === 'number' && (Number.isNaN(m.value) || m.value === Infinity || m.value === -Infinity) && m.kind === 'live') return `${m.id} = ${m.value}`;
  }
  return null;
}

function exercise(model: AnyModel, p: unknown) {
  const dt = model.dt(p);
  const speed = model.defaultSpeed(p);
  expect(dt > 0 && Number.isFinite(dt), `dt = ${dt}`).toBe(true);
  expect(speed > 0 && Number.isFinite(speed), `speed = ${speed}`).toBe(true);
  expect(speed / dt, `steps per real second (dt = ${dt}, speed = ${speed})`).toBeLessThanOrEqual(MAX_STEPS_PER_SECOND);
  const s = model.createState(p);
  const horizon = MAX_RUN_SECONDS * speed;
  let n = 0;
  while (n < MAX_STEPS && model.time(s) < horizon && !model.status(s, p).finished) {
    model.step(s, p, dt);
    n++;
    if (n % 997 === 0) {
      const bad = finiteState(model, s, p);
      expect(bad, `state after ${n} steps`).toBeNull();
    }
  }
  expect(finiteState(model, s, p), 'final state').toBeNull();
  return { finished: model.status(s, p).finished, n };
}

describe('lab parameters at the ends of their typed range', () => {
  for (const model of MODELS.values()) {
    const wide = model.params.filter((q) => q.kind === 'number' && q.limits);
    if (!wide.length) continue;
    describe(model.id, () => {
      for (const spec of wide) {
        if (spec.kind !== 'number') continue;
        const [lo, hi] = paramRange(spec);
        for (const v of [lo, hi]) {
          it(`${spec.key} = ${v}`, () => {
            const p = paramsWith(model, spec.key, v);
            // Accepted as typed, unless it clashes with another parameter (e.g. an orbit
            // inside the planet), and then the validation says so.
            if ((p as Record<string, unknown>)[spec.key] !== v) {
              const changed = model.applyChange ? model.applyChange({ ...model.defaults }, spec.key, v) : { ...model.defaults, [spec.key]: v };
              expect(model.validate(changed).issues.some((i) => i.key === spec.key), `${spec.key} = ${v} changed without explanation`).toBe(true);
            }
            exercise(model, p);
          });
        }
      }
    });
  }
});

function agreement(id: string, values: V) {
  const prob = PROBLEMS.find((x) => x.id === id)!;
  const sol = prob.solve(values);
  for (const r of sol.results) expect(Number.isFinite(r.value), `${r.id} finite`).toBe(true);
  if (sol.impossible) return 'impossible';
  const model = PROBLEM_MODELS[prob.topic]!;
  const { issues } = model.validate({ ...model.defaults, ...prob.sim(values, sol) });
  expect(issues.map((i) => i.message), 'the lab accepts the problem data').toEqual([]);
  const v = prob.verify?.(values, sol);
  expect(v, 'has a verification').toBeTruthy();
  let compared = 0;
  for (const r of sol.results) {
    const sim = v!.values[r.id];
    if (sim === undefined) continue;
    expect(Math.abs(sim - r.value) / Math.max(Math.abs(r.value), 1e-12), `${r.id}: analytic ${r.value} vs simulated ${sim}`).toBeLessThan(0.01);
    compared++;
  }
  expect(compared).toBeGreaterThan(0);
  return 'ok';
}

describe('Resolver data at the ends of their range', () => {
  for (const prob of PROBLEMS) {
    describe(prob.id, () => {
      for (const input of prob.inputs) {
        for (const v of [input.min, input.max]) {
          it(`${input.key} = ${v}`, () => {
            const values = sanitizeValues(prob, { ...defaultValues(prob), [input.key]: v });
            agreement(prob.id, values);
          });
        }
      }
    });
  }
});
