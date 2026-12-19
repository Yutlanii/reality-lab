import { useEffect, useReducer, useSyncExternalStore } from 'react';
import type { SimulationEngine } from '../simulations/core/engine';
import type { Store } from '../persistence/store';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEngine = SimulationEngine<any, any>;

/** Re-render on structural engine changes (params, phase, runs). */
export function useEngineRevision(engine: AnyEngine): number {
  return useSyncExternalStore(
    (fn) => engine.onChange(fn),
    () => engine.revision,
    () => engine.revision,
  );
}

/** Re-render at most `hz` times per second while the state advances (for numeric readouts). */
export function useEngineFrames(engine: AnyEngine, hz = 12): number {
  const [tick, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    let last = 0;
    let pending = 0;
    const period = 1000 / hz;
    const fire = () => {
      pending = 0;
      last = performance.now();
      bump();
    };
    const off = engine.onFrame(() => {
      const now = performance.now();
      if (now - last >= period) fire();
      else if (!pending) pending = window.setTimeout(fire, period - (now - last));
    });
    const offC = engine.onChange(() => bump());
    return () => {
      off();
      offC();
      if (pending) clearTimeout(pending);
    };
  }, [engine, hz]);
  return tick;
}

/** Drive the engine from requestAnimationFrame while it is running. */
export function useSimulationLoop(engine: AnyEngine): void {
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      const dt = last ? (now - last) / 1000 : 0;
      last = now;
      engine.tick(dt);
      raf = engine.isRunning ? requestAnimationFrame(loop) : 0;
      if (!raf) last = 0;
    };
    const sync = () => {
      if (engine.isRunning && !raf) {
        last = 0;
        raf = requestAnimationFrame(loop);
      }
    };
    const off = engine.onChange(sync);
    sync();
    // Pause the clock when the window is hidden (no catch-up burst on return).
    const vis = () => { last = 0; };
    document.addEventListener('visibilitychange', vis);
    return () => {
      off();
      document.removeEventListener('visibilitychange', vis);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [engine]);
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
