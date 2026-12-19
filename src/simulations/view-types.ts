import type { ComponentType } from 'react';
import type { SimulationEngine } from './core/engine';
import type { AnyModel, ExperienceLevel, GuidedExperiment } from './core/types';
import type { Store } from '../persistence/store';

export type WorkspaceUI = Store<Record<string, unknown>>;

export interface LabViewProps<P extends object = any, S = any> { // eslint-disable-line @typescript-eslint/no-explicit-any
  engine: SimulationEngine<P, S>;
  level: ExperienceLevel;
  experiment: GuidedExperiment<P, S> | null;
  ui: WorkspaceUI;
}

export interface LabDefinition {
  model: AnyModel;
  Scene: ComponentType<LabViewProps>;
  /** Optional three.js view of the same simulation (2D/3D toggle). */
  Scene3D?: ComponentType<LabViewProps>;
  /** Extra controls rendered above the generic parameter panel. */
  Controls?: ComponentType<LabViewProps>;
  /** Parameter keys the generic panel should not render (handled by custom controls). */
  hiddenParams?: string[];
  Thumbnail: ComponentType<{ className?: string }>;
  /** Playback is not meaningful in some states (e.g. no test charge). Returns a reason to disable it. */
  playbackDisabled?: (params: any) => string | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** How the time scale is described in the playback bar. */
  describeSpeed?: (simSecondsPerSecond: number) => string;
}
