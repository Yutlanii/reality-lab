/**
 * Building blocks of the Academia: lesson step types and helpers shared by
 * every course. Pure TypeScript (no UI).
 */
import type { AnyModel, ExperimentContext, GuidedExperiment } from '../simulations/core/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Ctx = ExperimentContext<any, any>;

export type LessonStep =
  | { kind: 'read'; title: string; body: string; tex?: string }
  | {
      kind: 'predict';
      title: string;
      body: string;
      question: string;
      unit: string;
      /** Correct value for the current parameters. */
      answer: (params: any) => number;
      /** Accepted relative error (0.05 = ±5 %). */
      tolerance: number;
      /** Value measured in the simulation (null while not available). */
      measure: (ctx: Ctx) => number | null;
      explain: string;
      setup?: Record<string, unknown>;
      controls?: string[];
    }
  | {
      kind: 'try';
      title: string;
      body: string;
      task: string;
      check: (ctx: Ctx) => { done: boolean; progress?: string };
      hint?: string;
      explain?: string;
      setup?: Record<string, unknown>;
      /** Parameter keys to expose; ['*'] = the lab's full simple panel. */
      controls?: string[];
      /** Source experiment (its scene overlays, e.g. targets, are shown). */
      experiment?: GuidedExperiment<any, any>;
    }
  | { kind: 'quiz'; title: string; question: string; options: string[]; correct: number; explain: string };

export interface Lesson {
  id: string;
  title: string;
  summary: string;
  minutes: number;
  steps: LessonStep[];
}

export interface Course {
  id: string;
  labId: string;
  title: string;
  description: string;
  lessons: Lesson[];
}

/** Turn one of the lab's guided experiments into a "try" step. */
export function fromExperiment(model: AnyModel, id: string, controls: string[], body?: string): LessonStep {
  const e = model.experiments.find((x) => x.id === id);
  if (!e) throw new Error(`experiment ${id} not found`);
  return {
    kind: 'try',
    title: e.title,
    body: body ?? e.objective,
    task: e.instructions.join(' '),
    check: (ctx) => { const c = e.check(ctx); return { done: c.done, progress: c.progress }; },
    hint: e.hints[0],
    explain: e.explanation,
    setup: e.setup as Record<string, unknown>,
    controls,
    experiment: e,
  };
}

export const lastRun = (ctx: Ctx) => ctx.runs.length ? ctx.runs[ctx.runs.length - 1]! : null;
