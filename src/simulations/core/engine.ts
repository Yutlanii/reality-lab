import { SeriesRecorder } from './recorder';
import type { RunPhase, RunRecord, SimulationModel, ValidationIssue } from './types';

type Listener = () => void;

export interface EngineOptions {
  /** Largest real-time gap (s) accepted per tick; longer gaps (tab switch, debugger) are clamped. */
  maxFrameDt?: number;
  /** Integration steps allowed per tick before the engine drops backlog and reports lag. */
  maxStepsPerTick?: number;
  maxRuns?: number;
  recorderCapacity?: number;
}

/**
 * Fixed-step simulation engine (the "accumulator" pattern).
 *
 * Real elapsed time from the render loop is scaled by `speed` and accumulated;
 * the model is advanced in whole steps of `model.dt(params)`, so results do not
 * depend on the display frame rate. `alpha` (0–1) is the leftover fraction of a
 * step, available to views for interpolation between `prevState` and `state`.
 */
export class SimulationEngine<P extends object, S> {
  readonly model: SimulationModel<P, S>;
  params: P;
  state: S;
  prevState: S | null = null;
  alpha = 0;
  phase: RunPhase = 'ready';
  speed: number;
  stepCount = 0;
  lagging = false;
  error: string | null = null;
  outcome: string | undefined;
  lastIssues: ValidationIssue[] = [];
  runs: RunRecord<P>[] = [];
  readonly recorder: SeriesRecorder;
  /** Incremented on structural changes (params, phase, runs). */
  revision = 0;
  /** Incremented whenever the state advances or resets. */
  frame = 0;

  private accumulator = 0;
  private runCounter = 0;
  private currentRunId: number | null = null;
  private changeListeners = new Set<Listener>();
  private frameListeners = new Set<Listener>();
  private readonly opts: Required<EngineOptions>;
  private readonly seriesKeys: string[];

  constructor(model: SimulationModel<P, S>, params?: unknown, options: EngineOptions = {}) {
    this.model = model;
    this.opts = { maxFrameDt: 0.1, maxStepsPerTick: 5000, maxRuns: 6, recorderCapacity: 4096, ...options };
    const v = model.validate(params ?? model.defaults);
    this.params = v.params;
    this.lastIssues = v.issues;
    this.seriesKeys = ['t', ...model.series.map((s) => s.id)];
    this.recorder = new SeriesRecorder(this.seriesKeys, this.opts.recorderCapacity);
    this.speed = model.defaultSpeed(this.params);
    this.state = model.createState(this.params);
    this.recordSample(true);
  }

  // ---------------------------------------------------------------- events
  onChange(fn: Listener): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }
  onFrame(fn: Listener): () => void {
    this.frameListeners.add(fn);
    return () => this.frameListeners.delete(fn);
  }
  private emitChange(): void {
    this.revision++;
    for (const fn of this.changeListeners) fn();
  }
  private emitFrame(): void {
    this.frame++;
    for (const fn of this.frameListeners) fn();
  }

  // ---------------------------------------------------------------- time
  get dt(): number {
    return this.model.dt(this.params);
  }
  get time(): number {
    return this.model.time(this.state);
  }

  /** Advance by a real-time interval (seconds). Returns the number of integration steps taken. */
  tick(realDt: number): number {
    if (this.phase !== 'running') return 0;
    const dt = this.dt;
    const clamped = Math.min(Math.max(realDt, 0), this.opts.maxFrameDt);
    this.accumulator += clamped * this.speed;
    let n = Math.floor(this.accumulator / dt);
    this.lagging = false;
    if (n > this.opts.maxStepsPerTick) {
      n = this.opts.maxStepsPerTick;
      this.accumulator = n * dt; // drop the backlog instead of spiralling
      this.lagging = true;
    }
    let taken = 0;
    for (let i = 0; i < n; i++) {
      if (i === n - 1) this.prevState = this.model.cloneState(this.state);
      if (!this.advance(dt)) break;
      taken++;
    }
    this.accumulator -= taken * dt;
    if (this.phase !== 'running') this.accumulator = 0;
    this.alpha = this.phase === 'running' ? Math.min(1, Math.max(0, this.accumulator / dt)) : 1;
    if (taken > 0) this.emitFrame();
    return taken;
  }

  /** One integration step. Returns false when the run stopped (finished or error). */
  private advance(dt: number): boolean {
    try {
      this.model.step(this.state, this.params, dt);
    } catch (e) {
      this.fail(`Error numérico durante la integración: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
    this.stepCount++;
    const st = this.model.status(this.state, this.params);
    if (!Number.isFinite(this.model.time(this.state))) {
      this.fail('El estado dejó de ser finito (NaN/Infinity). La simulación se detuvo.');
      return false;
    }
    if (st.finished) {
      this.recordSample(true);
      this.finish(st.outcome);
      return false;
    }
    this.recordSample(false);
    return true;
  }

  private fail(message: string): void {
    this.error = message;
    this.phase = 'finished';
    this.outcome = 'Detenida por un estado numérico inválido';
    this.emitChange();
  }

  private finish(outcome?: string): void {
    this.phase = 'finished';
    this.outcome = outcome;
    this.archive(true);
    this.emitChange();
  }

  private recordSample(force: boolean): void {
    const s = this.state;
    const p = this.params;
    const values = [this.model.time(s), ...this.model.series.map((spec) => spec.sample(s, p))];
    this.recorder.offer(values, force);
  }

  // ---------------------------------------------------------------- controls
  play(): void {
    if (this.phase === 'finished') this.reset(false);
    this.phase = 'running';
    this.accumulator = 0;
    this.emitChange();
  }

  pause(): void {
    if (this.phase !== 'running') return;
    this.phase = 'ready';
    this.alpha = 1;
    this.emitChange();
  }

  toggle(): void {
    if (this.phase === 'running') this.pause();
    else this.play();
  }

  get isRunning(): boolean {
    return this.phase === 'running';
  }

  /** Advance by the model's step quantum while paused. */
  stepOnce(): void {
    if (this.phase === 'running') this.pause();
    if (this.phase === 'finished') return;
    const dt = this.dt;
    const n = Math.max(1, Math.round(this.model.stepQuantum(this.params) / dt));
    for (let i = 0; i < n; i++) if (!this.advance(dt)) break;
    this.alpha = 1;
    this.prevState = null;
    this.emitFrame();
    this.emitChange();
  }

  /** Number of integration steps a single "step" press performs. */
  get stepsPerQuantum(): number {
    return Math.max(1, Math.round(this.model.stepQuantum(this.params) / this.dt));
  }

  reset(emit = true): void {
    this.state = this.model.createState(this.params);
    this.prevState = null;
    this.accumulator = 0;
    this.alpha = 1;
    this.phase = 'ready';
    this.stepCount = 0;
    this.error = null;
    this.outcome = undefined;
    this.lagging = false;
    this.currentRunId = null;
    this.recorder.clear();
    this.recordSample(true);
    this.emitFrame();
    if (emit) this.emitChange();
  }

  setSpeed(speed: number): void {
    if (!Number.isFinite(speed) || speed <= 0) return;
    this.speed = speed;
    this.emitChange();
  }

  // ---------------------------------------------------------------- params
  /** Change one parameter (with model coupling and validation). */
  update(key: string, value: unknown): void {
    const base = this.model.applyChange
      ? this.model.applyChange(this.params, key, value)
      : ({ ...this.params, [key]: value } as P);
    this.setParams(base);
  }

  /** Replace the parameters. Restarts the run if any restarting parameter changed. */
  setParams(raw: unknown, forceReset = false): void {
    const { params, issues } = this.model.validate(raw);
    this.lastIssues = issues;
    const prev = this.params as Record<string, unknown>;
    const next = params as Record<string, unknown>;
    let restart = forceReset;
    if (!restart) {
      const specByKey = new Map(this.model.params.map((s) => [s.key, s]));
      for (const key of new Set([...Object.keys(prev), ...Object.keys(next)])) {
        if (JSON.stringify(prev[key]) === JSON.stringify(next[key])) continue;
        if (this.model.nonResettingKeys?.includes(key)) continue;
        const spec = specByKey.get(key);
        if (!spec || spec.resets !== false) {
          restart = true;
          break;
        }
      }
    }
    this.params = params;
    if (restart) this.reset(false);
    else this.emitFrame();
    this.emitChange();
  }

  // ---------------------------------------------------------------- runs
  private archive(finished: boolean): RunRecord<P> | null {
    if (this.recorder.length < 2) return null;
    // A run pinned earlier and now finishing (or pinned again) replaces its own record.
    const existing = this.currentRunId !== null ? this.runs.find((r) => r.id === this.currentRunId) : undefined;
    const id = existing ? existing.id : ++this.runCounter;
    this.currentRunId = id;
    const rec: RunRecord<P> = {
      id,
      label: existing ? existing.label : `Ejecución ${id}`,
      params: structuredClone(this.params),
      summary: this.model.summarize(this.state, this.params),
      finished,
      outcome: this.outcome,
      data: this.recorder.snapshot(),
    };
    this.runs = existing
      ? this.runs.map((r) => (r.id === id ? rec : r))
      : [...this.runs, rec].slice(-this.opts.maxRuns);
    return rec;
  }

  /** Keep the current (possibly unfinished) run for comparison. */
  pinRun(): void {
    if (this.archive(this.phase === 'finished')) this.emitChange();
  }

  removeRun(id: number): void {
    this.runs = this.runs.filter((r) => r.id !== id);
    this.emitChange();
  }

  clearRuns(): void {
    this.runs = [];
    this.emitChange();
  }
}
