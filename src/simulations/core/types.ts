/**
 * Simulation contract.
 *
 * Every laboratory is split into a pure *model* (this file's `SimulationModel`)
 * that can be tested without a DOM, and a *view* (React scene + optional custom
 * controls) registered separately in `src/simulations/registry.ts`.
 *
 * Units: SI internally unless a parameter's `unit` says otherwise (for example
 * angles are exposed in degrees for usability and converted inside the model).
 */

export type ExperienceLevel = 'explore' | 'learn' | 'advanced';
export const LEVEL_ORDER: Record<ExperienceLevel, number> = { explore: 0, learn: 1, advanced: 2 };
export function levelVisible(item: ExperienceLevel, current: ExperienceLevel): boolean {
  return LEVEL_ORDER[item] <= LEVEL_ORDER[current];
}

interface ParamSpecBase {
  key: string;
  label: string;
  group: string;
  level: ExperienceLevel;
  description?: string;
  /** When false, changing the parameter does not restart the run (display options). Default true. */
  resets?: boolean;
}

export interface NumberParamSpec extends ParamSpecBase {
  kind: 'number';
  unit?: string;
  /** Unit that depends on other parameters (e.g. the chosen charge unit). Overrides `unit` in the panel. */
  unitFor?: (params: any) => string;
  /** Slider range: the comfortable, typical values. */
  min: number;
  max: number;
  /**
   * Values accepted when typed (and in saved files or links), if wider than the
   * slider. Leave it out for quantities bounded by physics or by the setup
   * (angles, coefficients, v < c…). The model must stay correct, framed and
   * playable across the whole range (tests/numerical/limits.test.ts).
   */
  limits?: [number, number];
  step: number;
  /** Logarithmic slider mapping (for values spanning orders of magnitude). */
  scale?: 'linear' | 'log';
  /** Digits shown in the numeric field. */
  precision?: number;
  /** Optional symbol shown next to the label (plain text, e.g. "v₀"). */
  symbol?: string;
}

export interface BooleanParamSpec extends ParamSpecBase {
  kind: 'boolean';
}

export interface SelectParamSpec extends ParamSpecBase {
  kind: 'select';
  options: { value: string; label: string }[];
}

export type ParamSpec = NumberParamSpec | BooleanParamSpec | SelectParamSpec;

export interface ParamGroup {
  id: string;
  label: string;
  /** Collapsed by default (advanced groups). */
  collapsed?: boolean;
}

export interface ValidationIssue {
  key: string;
  message: string;
  /** corrected: the value was clamped/replaced; rejected: the value was ignored. */
  severity: 'corrected' | 'rejected';
}

export interface ValidationResult<P> {
  params: P;
  issues: ValidationIssue[];
}

export interface Measurement {
  id: string;
  label: string;
  symbol?: string;
  value: number | null;
  unit?: string;
  precision?: number;
  level: ExperienceLevel;
  /** live: changes with time; predicted: analytic/precomputed; result: final outcome of a run. */
  kind: 'live' | 'predicted' | 'result';
  note?: string;
}

export interface SeriesSpec<P, S> {
  id: string;
  label: string;
  unit: string;
  /** CSS custom property name holding the series color, e.g. "--sci-velocity". */
  color: string;
  sample: (s: S, p: P) => number;
}

export interface ChartSpec {
  id: string;
  title: string;
  /** Series id for the x axis ("t" = time). */
  x: string;
  y: string[];
  level: ExperienceLevel;
  /** Share a symmetric range around zero (for signed quantities). */
  symmetric?: boolean;
}

export interface ProfileSeries {
  id: string;
  label: string;
  color: string;
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  /** Draw as markers instead of a line. */
  markers?: boolean;
  dashed?: boolean;
}

export interface ProfileChart {
  id: string;
  title: string;
  level: ExperienceLevel;
  xLabel: string;
  xUnit: string;
  yUnit: string;
  logY?: boolean;
  series: ProfileSeries[];
  /** Vertical marker (e.g. the current parameter value). */
  markerX?: number;
  note?: string;
}

export interface Diagnostic {
  id: string;
  level: 'info' | 'warning' | 'critical';
  message: string;
}

export type RunPhase = 'ready' | 'running' | 'finished';

export interface RunStatus {
  finished: boolean;
  /** Short human-readable outcome when finished (e.g. "Impacto en x = 40.8 m"). */
  outcome?: string;
}

export interface Preset<P> {
  id: string;
  label: string;
  description?: string;
  params: Partial<P>;
}

/** Archived run, used for comparisons in scenes and charts and for experiment checks. */
export interface RunRecord<P> {
  id: number;
  label: string;
  params: P;
  summary: Record<string, number>;
  finished: boolean;
  outcome?: string;
  /** Series data keyed by series id (same length for all keys). */
  data: Record<string, Float64Array>;
}

export interface ExperimentContext<P, S> {
  params: P;
  state: S;
  runs: RunRecord<P>[];
}

export interface ExperimentCheck {
  done: boolean;
  /** Short progress hint shown while not done. */
  progress?: string;
  /** A numeric result worth remembering as "best result" (lower or higher is better per experiment). */
  score?: number;
}

export interface SceneTarget {
  x: number;
  y: number;
  radius: number;
  label?: string;
}

export interface GuidedExperiment<P, S> {
  id: string;
  title: string;
  objective: string;
  /** Applied over the model defaults when the experiment starts. */
  setup: Partial<P>;
  instructions: string[];
  hints: string[];
  /** Shown once the success condition is met. */
  explanation: string;
  check: (ctx: ExperimentContext<P, S>) => ExperimentCheck;
  scoreLabel?: string;
  scoreUnit?: string;
  /** 'max' or 'min' decides which score counts as best. */
  scoreBetter?: 'max' | 'min';
  /** Overlays the scene should draw (e.g. targets). */
  targets?: SceneTarget[];
}

export interface EquationBlock<P, S> {
  id: string;
  title: string;
  tex: string;
  level: ExperienceLevel;
  description?: string;
  /** Equation with the current values substituted (TeX). */
  live?: (p: P, s: S) => string | null;
}

export interface VariableDoc {
  symbol: string; // TeX
  meaning: string;
  unit: string;
}

export interface ConceptQuestion {
  id: string;
  prompt: string;
  options: string[];
  correct: number;
  feedback: string;
}

export interface LearningContent<P, S> {
  intro: string;
  concepts: { title: string; body: string }[];
  equations: EquationBlock<P, S>[];
  variables: VariableDoc[];
  questions: ConceptQuestion[];
  assumptions: string[];
  limitations: string[];
  numerics: { title: string; body: string }[];
}

export interface SimulationMeta {
  title: string;
  shortTitle: string;
  area: string;
  summary: string;
  difficulty: 'Inicial' | 'Intermedio' | 'Avanzado';
  durationMin: number;
  objectives: string[];
  /** CSS custom property for the lab accent. */
  accent: string;
}

export interface SimulationModel<P extends object, S> {
  id: string;
  /** Module version, stored in saved experiments. Increase when params change shape. */
  version: number;
  meta: SimulationMeta;
  groups: ParamGroup[];
  params: ParamSpec[];
  defaults: P;
  presets: Preset<P>[];
  /** Structured (non-scalar) parameter keys whose change must not restart the run. */
  nonResettingKeys?: string[];
  /** Optional static charts computed from the parameters (not from the time series). */
  profiles?: (p: P, s: S) => ProfileChart[];
  /** Unit of the model's time, shown on chart axes (default 's'). */
  timeUnit?: string | ((p: P) => string);
  /** Profiles depend on the state: refresh them while the simulation runs. */
  liveProfiles?: boolean;
  validate: (raw: unknown) => ValidationResult<P>;
  /** Parameter keys that do not apply to the current configuration; the panel hides them. */
  inactiveParams?: (p: P) => string[];
  /** Optional coupling between parameters (e.g. choosing a planet sets g). Returns raw params, validated afterwards. */
  applyChange?: (p: P, key: string, value: unknown) => P;
  /** Migrate params saved by an older module version. */
  migrate?: (raw: unknown, fromVersion: number) => unknown;
  createState: (p: P) => S;
  cloneState: (s: S) => S;
  /** Advance the state by exactly dt seconds. Must be deterministic. Mutates `s`. */
  step: (s: S, p: P, dt: number) => void;
  /** Fixed integration step in seconds for the given parameters. */
  dt: (p: P) => number;
  /** Simulated seconds advanced by the "step" button. */
  stepQuantum: (p: P) => number;
  /** Default simulation speed (simulated seconds per real second). */
  defaultSpeed: (p: P) => number;
  time: (s: S) => number;
  status: (s: S, p: P) => RunStatus;
  measurements: (s: S, p: P) => Measurement[];
  series: SeriesSpec<P, S>[];
  charts: ChartSpec[];
  /** Chart/profile ids selected when the analysis panel opens (default: the first two). */
  defaultCharts?: string[];
  diagnostics: (s: S, p: P) => Diagnostic[];
  summarize: (s: S, p: P) => Record<string, number>;
  /** Human labels for the summary keys shown in the runs table (keys not listed are hidden). */
  summaryLabels?: Record<string, { label: string; unit?: string }>;
  experiments: GuidedExperiment<P, S>[];
  learning: LearningContent<P, S>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyModel = SimulationModel<any, any>;

/** The range a number parameter accepts: its `limits`, or the slider range. */
export function paramRange(spec: NumberParamSpec): [number, number] {
  return spec.limits ?? [spec.min, spec.max];
}

/** The spec as shown for the current parameters (resolves `unitFor`). */
export function shownSpec(spec: NumberParamSpec, params: unknown): NumberParamSpec {
  return spec.unitFor ? { ...spec, unit: spec.unitFor(params) } : spec;
}
