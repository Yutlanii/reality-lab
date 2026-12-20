/**
 * Building blocks of the Resolver problems: types, the TeX number formatter
 * and a headless runner for verifying solutions with the simulation models.
 * Pure TypeScript (no UI).
 */
import type { SimulationModel } from '../simulations/core/types';

/** Lab id of the topic (one topic per laboratory). */
export type Topic = string;

export interface ProblemInput {
  key: string;
  label: string;
  symbol: string; // TeX
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
}

export interface SolutionStep {
  title: string;
  tex: string;
  note?: string;
}

export interface ProblemResult {
  id: string;
  label: string;
  symbol: string; // TeX
  value: number;
  unit: string;
  sig?: number;
}

export interface Solution {
  steps: SolutionStep[];
  results: ProblemResult[];
  /** The data have no physical solution (e.g. target out of reach). */
  impossible?: string;
}

export interface Verification {
  /** Short description of what was simulated. */
  how: string;
  /** Simulated value per result id (only those that can be measured). */
  values: Record<string, number>;
}

/** Values of a statement. Each problem only uses the keys of its own inputs. */
export interface V {
  h: number; v0: number; g: number; angle: number; R: number; alt: number; M: number; Th: number;
  L: number; T: number; theta: number; q1: number; q2: number; d: number; x1: number; x2: number; px: number; py: number;
  m: number; mu: number; muS: number; F: number; k: number; A: number; m1: number; m2: number; v1: number; v2: number; e: number; dt: number; V: number; R1: number; R2: number; C: number; t: number; frac: number;
  B: number; E: number; f: number; n: number; lin: number; n1: number; n2: number; dO: number; hO: number; nmol: number; VL: number; P1: number; T1: number; T2: number; Mg: number; lam: number; phi: number; vc: number; Dly: number; hkm: number; ty: number;
  cd: number; rho: number; w: number; kA: number; r: number;
}

export interface Problem {
  id: string;
  topic: Topic;
  title: string;
  summary: string;
  statement: (v: V) => string;
  inputs: ProblemInput[];
  presets?: { label: string; values: Partial<V> }[];
  solve: (v: V) => Solution;
  /** Parameters to open the problem in its laboratory. */
  sim: (v: V, s: Solution) => Record<string, unknown>;
  /** Run the simulation headless and measure the same quantities. */
  verify?: (v: V, s: Solution) => Verification | null;
}

/* ---------------------------------------------------------------- helpers */

/** Number for TeX: up to `sig` significant digits, scientific notation when large/small. */
export function tn(v: number, sig = 4): string {
  if (!Number.isFinite(v)) return '\\infty';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e5 || a < 1e-3) {
    const e = Math.floor(Math.log10(a));
    const m = v / 10 ** e;
    return `${trim(m.toPrecision(sig))}\\times 10^{${e}}`;
  }
  return trim(v.toPrecision(sig));
}
export function trim(s: string): string {
  return s.includes('.') && !s.includes('e') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}
export const DEG = Math.PI / 180;

/** Advance a model without the engine until `stop` returns true, the run finishes or `maxSteps`. */
export function runModel<P extends object, S>(model: SimulationModel<P, S>, raw: object, stop: (s: S, p: P) => boolean, maxSteps = 2_000_000): { s: S; p: P } {
  const { params: p } = model.validate(raw);
  const s = model.createState(p);
  const dt = model.dt(p);
  for (let i = 0; i < maxSteps; i++) {
    if (stop(s, p) || model.status(s, p).finished) break;
    model.step(s, p, dt);
  }
  return { s, p };
}


export const G_INPUT: ProblemInput = { key: 'g', label: 'Gravedad', symbol: 'g', unit: 'm/s²', value: 9.81, min: 0.01, max: 1e4, step: 0.01 };
export const G_PRESETS = [
  { label: 'Tierra', values: { g: 9.81 } },
  { label: 'Luna', values: { g: 1.62 } },
  { label: 'Marte', values: { g: 3.71 } },
];

