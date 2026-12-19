import { useEffect, useRef, useState } from 'react';
import type { SimulationEngine } from '../../simulations/core/engine';
import type { ExperimentContext } from '../../simulations/core/types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEngine = SimulationEngine<any, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ctx = ExperimentContext<any, any>;

export interface CheckResult { done: boolean; progress?: string; score?: number }

/**
 * Evaluates `check` against the live engine (on every change and ~4 times per
 * second while running). Once done it stays done; `onDone` fires once per `key`.
 */
export function useCheck(engine: AnyEngine, check: ((ctx: Ctx) => CheckResult) | null, key: string, onDone?: (r: CheckResult) => void): CheckResult {
  const [result, setResult] = useState<CheckResult>({ done: false });
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    doneRef.current = false;
    setResult({ done: false });
    if (!check) return;
    const evaluate = () => {
      let r: CheckResult;
      try {
        r = check({ params: engine.params, state: engine.state, runs: engine.runs });
      } catch {
        r = { done: false, progress: 'No se pudo evaluar con el estado actual.' };
      }
      setResult((prev) => (prev.done && !r.done ? prev : r));
      if (r.done && !doneRef.current) {
        doneRef.current = true;
        onDoneRef.current?.(r);
      }
    };
    evaluate();
    let last = 0;
    const offF = engine.onFrame(() => { const now = performance.now(); if (now - last > 250) { last = now; evaluate(); } });
    const offC = engine.onChange(evaluate);
    return () => { offF(); offC(); };
  }, [engine, check, key]);

  return result;
}
