/**
 * Simulation registry: the single place where laboratories are registered.
 * To add a lab, implement a SimulationModel + a LabDefinition and append it here
 * (see docs/adding-a-simulation.md).
 */
import type { AnyModel } from './core/types';
import type { LabDefinition } from './view-types';
import { projectileLab } from './projectile-motion/view';
import { orbitLab } from './gravity-orbits/view';
import { pendulumLab } from './pendulum/view';
import { electricLab } from './electric-field/view';
import { inclineLab } from './inclined-plane/view';
import { springLab } from './spring/view';
import { collisionLab } from './collisions/view';
import { circuitLab } from './circuits/view';
import { magneticLab } from './magnetic-field/view';
import { wavesLab } from './waves/view';
import { opticsLab } from './optics/view';
import { gasLab } from './ideal-gas/view';
import { photoLab } from './photoelectric/view';
import { relativityLab } from './relativity/view';
import { lazy } from 'react';

// three.js views load on demand (only when the user switches to 3D).
const Projectile3D = lazy(() => import('./projectile-motion/view3d').then((m) => ({ default: m.Projectile3D as LabDefinition['Scene'] })));
const Orbit3D = lazy(() => import('./gravity-orbits/view3d').then((m) => ({ default: m.Orbit3D as LabDefinition['Scene'] })));
const Magnetic3D = lazy(() => import('./magnetic-field/view3d').then((m) => ({ default: m.Magnetic3D as LabDefinition['Scene'] })));
const Pendulum3D = lazy(() => import('./pendulum/view3d').then((m) => ({ default: m.Pendulum3D as LabDefinition['Scene'] })));
const Incline3D = lazy(() => import('./inclined-plane/view3d').then((m) => ({ default: m.Incline3D as LabDefinition['Scene'] })));
const Spring3D = lazy(() => import('./spring/view3d').then((m) => ({ default: m.Spring3D as LabDefinition['Scene'] })));
const Collisions3D = lazy(() => import('./collisions/view3d').then((m) => ({ default: m.Collisions3D as LabDefinition['Scene'] })));

export const LABS: LabDefinition[] = [
  { ...projectileLab, Scene3D: Projectile3D },
  { ...orbitLab, Scene3D: Orbit3D },
  { ...pendulumLab, Scene3D: Pendulum3D },
  electricLab,
  { ...inclineLab, Scene3D: Incline3D },
  { ...springLab, Scene3D: Spring3D },
  { ...collisionLab, Scene3D: Collisions3D },
  circuitLab,
  { ...magneticLab, Scene3D: Magnetic3D },
  wavesLab,
  opticsLab,
  gasLab,
  photoLab,
  relativityLab,
];

export const MODELS = new Map<string, AnyModel>(LABS.map((l) => [l.model.id, l.model]));

export function getLab(id: string): LabDefinition | undefined {
  return LABS.find((l) => l.model.id === id);
}
