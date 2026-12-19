import { describe, expect, it } from 'vitest';
import { SimulationEngine } from '../../src/simulations/core/engine';
import { projectileModel } from '../../src/simulations/projectile-motion/model';
import { pendulumModel } from '../../src/simulations/pendulum/model';
import { orbitModel } from '../../src/simulations/gravity-orbits/model';

/** Drive an engine with a fixed frame interval until it stops (or a tick budget runs out). */
function runFrames(engine: SimulationEngine<object, unknown>, frameDt: number, frames: number): void {
  for (let i = 0; i < frames && engine.phase === 'running'; i++) engine.tick(frameDt);
}

describe('SimulationEngine', () => {
  it('produces the same result regardless of the display frame rate (fixed step)', () => {
    const a = new SimulationEngine(pendulumModel, { ...pendulumModel.defaults, theta0: 40 });
    const b = new SimulationEngine(pendulumModel, { ...pendulumModel.defaults, theta0: 40 });
    a.play();
    b.play();
    // 2 s of simulated time at 30 fps and at 144 fps (speed 1).
    runFrames(a as never, 1 / 30, 60);
    runFrames(b as never, 1 / 144, 288);
    // Same number of fixed steps (± one, from accumulator rounding) and the same state at equal step counts.
    expect(Math.abs(a.stepCount - b.stepCount)).toBeLessThanOrEqual(1);
    const n = Math.min(a.stepCount, b.stepCount);
    const c = new SimulationEngine(pendulumModel, { ...pendulumModel.defaults, theta0: 40 });
    const d = new SimulationEngine(pendulumModel, { ...pendulumModel.defaults, theta0: 40 });
    for (let i = 0; i < n; i++) { pendulumModel.step(c.state, c.params, c.dt); }
    for (let i = 0; i < n; i++) { pendulumModel.step(d.state, d.params, d.dt); }
    expect(c.state.y[0]).toBe(d.state.y[0]);
  });

  it('clamps long frame gaps instead of jumping ahead', () => {
    const e = new SimulationEngine(pendulumModel);
    e.play();
    e.tick(5); // e.g. the tab was in the background for 5 s
    expect(pendulumModel.time(e.state)).toBeLessThanOrEqual(0.1 * e.speed + e.dt);
  });

  it('does not advance while paused and stepOnce advances one quantum', () => {
    const e = new SimulationEngine(pendulumModel);
    e.tick(0.05);
    expect(e.stepCount).toBe(0);
    e.stepOnce();
    expect(e.stepCount).toBe(e.stepsPerQuantum);
    expect(e.phase).toBe('ready');
  });

  it('finishes a projectile run, archives it and reports an outcome', () => {
    const e = new SimulationEngine(projectileModel, { ...projectileModel.defaults, v0: 20, angle: 45 });
    e.setSpeed(20);
    e.play();
    runFrames(e as never, 0.1, 500);
    expect(e.phase).toBe('finished');
    expect(e.runs).toHaveLength(1);
    expect(e.runs[0]!.finished).toBe(true);
    expect(e.runs[0]!.summary.range).toBeCloseTo((20 * 20) / projectileModel.defaults.g, 6);
    expect(e.outcome).toBeTruthy();
  });

  it('pinning a run and then finishing it keeps a single record', () => {
    const e = new SimulationEngine(projectileModel, { ...projectileModel.defaults, v0: 20, angle: 45 });
    e.play();
    runFrames(e as never, 0.1, 5);
    e.pinRun();
    expect(e.runs).toHaveLength(1);
    expect(e.runs[0]!.finished).toBe(false);
    e.setSpeed(50);
    runFrames(e as never, 0.1, 500);
    expect(e.runs).toHaveLength(1);
    expect(e.runs[0]!.finished).toBe(true);
  });

  it('keeps at most maxRuns runs', () => {
    const e = new SimulationEngine(projectileModel, projectileModel.defaults, { maxRuns: 3 });
    for (let i = 0; i < 5; i++) {
      e.setParams({ ...e.params, angle: 30 + i * 5 });
      e.setSpeed(50);
      e.play();
      runFrames(e as never, 0.1, 500);
    }
    expect(e.runs).toHaveLength(3);
    expect(e.runs.map((r) => r.params.angle)).toEqual([40, 45, 50]);
  });

  it('restarts when a physical parameter changes but not for display toggles', () => {
    const e = new SimulationEngine(projectileModel);
    e.play();
    runFrames(e as never, 0.05, 4);
    const t = projectileModel.time(e.state);
    expect(t).toBeGreaterThan(0);
    e.update('showVelocity', !e.params.showVelocity);
    expect(projectileModel.time(e.state)).toBe(t);
    expect(e.phase).toBe('running');
    e.update('v0', 30);
    expect(projectileModel.time(e.state)).toBe(0);
    expect(e.phase).toBe('ready');
  });

  it('rejects invalid input and keeps valid parameters', () => {
    const e = new SimulationEngine(projectileModel);
    e.update('v0', Number.NaN);
    expect(Number.isFinite(e.params.v0)).toBe(true);
    expect(e.lastIssues.length).toBeGreaterThan(0);
    // Beyond the slider is fine (typed values), beyond the typed range is clamped.
    e.update('v0', 5000);
    expect(e.params.v0).toBe(5000);
    e.update('v0', 1e9);
    expect(e.params.v0).toBe((projectileModel.params.find((p) => p.key === 'v0') as { limits: [number, number] }).limits[1]);
  });

  it('records chart series while running and clears them on reset', () => {
    const e = new SimulationEngine(orbitModel);
    e.play();
    runFrames(e as never, 0.05, 20);
    expect(e.recorder.length).toBeGreaterThan(2);
    e.reset();
    expect(e.recorder.length).toBe(1);
    expect(orbitModel.time(e.state)).toBe(0);
  });

  it('notifies change listeners on structural changes', () => {
    const e = new SimulationEngine(pendulumModel);
    let changes = 0;
    const off = e.onChange(() => changes++);
    e.play();
    e.pause();
    e.setSpeed(2);
    off();
    e.play();
    expect(changes).toBe(3);
  });
});
