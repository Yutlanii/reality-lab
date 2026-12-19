/**
 * Topic modules: each new laboratory contributes its Resolver problems and its
 * Academia course from one file (see docs/adding-a-simulation.md).
 */
import type { AnyModel } from '../../simulations/core/types';
import type { Problem } from '../problem-kit';
import type { Course } from '../course-kit';
import { inclinedPlaneTopic } from './inclined-plane';
import { springTopic } from './spring';
import { collisionsTopic } from './collisions';
import { circuitsTopic } from './circuits';
import { magneticTopic } from './magnetic-field';
import { wavesTopic } from './waves';
import { opticsTopic } from './optics';
import { gasTopic } from './ideal-gas';
import { photoTopic } from './photoelectric';
import { relativityTopic } from './relativity';

export interface TopicModule {
  topic: { id: string; title: string; blurb: string };
  model: AnyModel;
  problems: Problem[];
  course: Course;
}

export const TOPIC_MODULES: TopicModule[] = [
  inclinedPlaneTopic,
  springTopic,
  collisionsTopic,
  circuitsTopic,
  magneticTopic,
  wavesTopic,
  opticsTopic,
  gasTopic,
  photoTopic,
  relativityTopic,
];
