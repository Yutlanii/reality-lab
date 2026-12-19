import { Suspense, useMemo, useState } from 'react';
import type { SimulationEngine } from '../../simulations/core/engine';
import type { ExperienceLevel, GuidedExperiment } from '../../simulations/core/types';
import type { LabDefinition } from '../../simulations/view-types';
import { useEngineRevision, useSimulationLoop } from '../../app/engine-hooks';
import { createStore } from '../../persistence/store';
import { Segmented } from '../../components/controls/controls';
import { PlaybackBar } from './PlaybackBar';
import { DiagnosticBanner, Hud } from './Workspace';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEngine = SimulationEngine<any, any>;

/**
 * A compact, embeddable simulation (scene + live readouts + playback) driven by
 * an engine owned by the page. Used by Resolver and the Academy.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function LiveScene({ engine, lab, level = 'learn', className = '', hudMax = 3, experiment = null }: { engine: AnyEngine; lab: LabDefinition; level?: ExperienceLevel; className?: string; hudMax?: number; experiment?: GuidedExperiment<any, any> | null }) {
  useSimulationLoop(engine);
  useEngineRevision(engine);
  const ui = useMemo(() => createStore<Record<string, unknown>>({}), [engine]);
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const SceneView = view === '3d' && lab.Scene3D ? lab.Scene3D : lab.Scene;
  return (
    <div className={`live-scene ${className}`} style={{ ['--lab-accent' as string]: `var(${lab.model.meta.accent})` }}>
      <div className="ws-stage live-scene__stage">
        <Suspense fallback={<p className="scene-note">Cargando la vista 3D…</p>}><SceneView engine={engine} level={level} experiment={experiment} ui={ui} /></Suspense>
        <Hud engine={engine} max={hudMax} />
        <DiagnosticBanner engine={engine} />
        <PlaybackBar engine={engine} lab={lab} />
        {engine.outcome && engine.phase === 'finished' && <div className="outcome" role="status">{engine.outcome}</div>}
        {lab.Scene3D && (
          <div className="live-scene__view">
            <Segmented label="Vista" size="sm" value={view} onChange={setView} options={[{ value: '2d', label: '2D' }, { value: '3d', label: '3D' }]} />
          </div>
        )}
      </div>
    </div>
  );
}
