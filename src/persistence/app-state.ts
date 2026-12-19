import type { ExperienceLevel } from '../simulations/core/types';
import type { ExperimentFile } from './experiment-file';
import { createPersistentStore, storage } from './store';

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(v: unknown, opts: readonly T[], fb: T): T => (opts.includes(v as T) ? (v as T) : fb);

/* ---------------------------------------------------------------- settings */

export type Accent = 'magenta' | 'blue' | 'green' | 'orange' | 'violet';
export type Goal = 'homework' | 'exam' | 'learn' | 'teach';
export const ACCENTS: { value: Accent; label: string; swatch: string }[] = [
  { value: 'magenta', label: 'Magenta', swatch: '#e0115f' },
  { value: 'blue', label: 'Azul', swatch: '#2563eb' },
  { value: 'green', label: 'Verde', swatch: '#0f8a5f' },
  { value: 'orange', label: 'Naranja', swatch: '#e8590c' },
  { value: 'violet', label: 'Violeta', swatch: '#7048e8' },
];
export const GOALS: { value: Goal; label: string; description: string; icon: string }[] = [
  { value: 'homework', label: 'Resolver mis ejercicios', description: 'Meto los datos de un problema y veo la solución paso a paso, comprobada con la simulación.', icon: 'calculator' },
  { value: 'exam', label: 'Preparar un examen', description: 'Repaso los temas con lecciones cortas y mini-tests.', icon: 'target' },
  { value: 'learn', label: 'Entender cómo funciona', description: 'Aprendo un tema desde cero, a mi ritmo y experimentando.', icon: 'book' },
  { value: 'teach', label: 'Enseñar en clase', description: 'Preparo demostraciones y retos para compartir con mis alumnos.', icon: 'users' },
];

/** Limits of the lab side panel width (px). */
export const PANEL_MIN = 300;
export const PANEL_MAX = 1000;
export const PANEL_DEFAULT = 360;

export interface Settings {
  theme: 'light' | 'dark' | 'system';
  accent: Accent;
  textSize: 'normal' | 'large';
  motion: 'system' | 'reduced' | 'full';
  quality: 'high' | 'low';
  name: string;
  goal: Goal;
  /** Expert mode: every parameter, chart and equation; numerics diagnostics. */
  expert: boolean;
  onboarded: boolean;
  /** Guided tours already shown (e.g. "workspace"). */
  toursSeen: string[];
  /** Side panel of the lab workspace. */
  panelOpen: boolean;
  /** Width of the lab side panel in px (null = default). */
  panelWidth: number | null;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'light',
  accent: 'magenta',
  textSize: 'normal',
  motion: 'system',
  quality: 'high',
  name: '',
  goal: 'homework',
  expert: false,
  onboarded: false,
  toursSeen: [],
  panelOpen: true,
  panelWidth: null,
};

export function reviveSettings(raw: unknown): Settings {
  const r = isRecord(raw) ? raw : {};
  const d = DEFAULT_SETTINGS;
  return {
    theme: oneOf(r.theme, ['light', 'dark', 'system'] as const, d.theme),
    accent: oneOf(r.accent, ['magenta', 'blue', 'green', 'orange', 'violet'] as const, d.accent),
    textSize: oneOf(r.textSize, ['normal', 'large'] as const, d.textSize),
    motion: oneOf(r.motion, ['system', 'reduced', 'full'] as const, d.motion),
    quality: oneOf(r.quality, ['high', 'low'] as const, d.quality),
    name: typeof r.name === 'string' ? r.name.slice(0, 40) : d.name,
    goal: oneOf(r.goal, ['homework', 'exam', 'learn', 'teach'] as const, d.goal),
    expert: typeof r.expert === 'boolean' ? r.expert : d.expert,
    onboarded: typeof r.onboarded === 'boolean' ? r.onboarded : d.onboarded,
    toursSeen: Array.isArray(r.toursSeen) ? r.toursSeen.filter((x): x is string => typeof x === 'string').slice(0, 20) : [],
    panelOpen: typeof r.panelOpen === 'boolean' ? r.panelOpen : d.panelOpen,
    panelWidth: typeof r.panelWidth === 'number' && Number.isFinite(r.panelWidth) ? Math.round(Math.min(PANEL_MAX, Math.max(PANEL_MIN, r.panelWidth))) : null,
  };
}

export const settingsStore = createPersistentStore<Settings>('rl.settings.v2', DEFAULT_SETTINGS, reviveSettings);

export function updateSettings(patch: Partial<Settings>): void {
  settingsStore.set((s) => ({ ...s, ...patch }));
}

export function markTourSeen(id: string): void {
  settingsStore.set((s) => (s.toursSeen.includes(id) ? s : { ...s, toursSeen: [...s.toursSeen, id] }));
}

/** Theme actually shown ('system' resolved). */
export function resolvedTheme(s: Settings): 'light' | 'dark' {
  if (s.theme !== 'system') return s.theme;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/* ---------------------------------------------------------------- progress */

export interface ExperimentProgress {
  completedAt: string;
  bestScore?: number;
}

export interface Progress {
  /** key: `${simId}/${experimentId}` */
  completed: Record<string, ExperimentProgress>;
  /** key: `${simId}/${questionId}` → answered correctly */
  questions: Record<string, boolean>;
  recents: { simId: string; at: string }[];
  favorites: string[];
  /** Academy lessons finished: key `${courseId}/${lessonId}` → ISO date. */
  lessons: Record<string, string>;
  /** Solver problems worked through: problem id → times solved. */
  solved: Record<string, number>;
  /** Last place to resume ("#/academy/…" or "#/solve/…"). */
  resume: { href: string; title: string } | null;
}

export const EMPTY_PROGRESS: Progress = { completed: {}, questions: {}, recents: [], favorites: [], lessons: {}, solved: {}, resume: null };

export function reviveProgress(raw: unknown): Progress {
  const r = isRecord(raw) ? raw : {};
  const completed: Progress['completed'] = {};
  if (isRecord(r.completed)) {
    for (const [k, v] of Object.entries(r.completed)) {
      if (isRecord(v) && typeof v.completedAt === 'string') {
        completed[k] = { completedAt: v.completedAt, ...(typeof v.bestScore === 'number' && Number.isFinite(v.bestScore) ? { bestScore: v.bestScore } : {}) };
      }
    }
  }
  const questions: Progress['questions'] = {};
  if (isRecord(r.questions)) for (const [k, v] of Object.entries(r.questions)) if (typeof v === 'boolean') questions[k] = v;
  const recents = Array.isArray(r.recents)
    ? r.recents.filter((x): x is { simId: string; at: string } => isRecord(x) && typeof x.simId === 'string' && typeof x.at === 'string').slice(0, 12)
    : [];
  const favorites = Array.isArray(r.favorites) ? r.favorites.filter((x): x is string => typeof x === 'string') : [];
  const lessons: Progress['lessons'] = {};
  if (isRecord(r.lessons)) for (const [k, v] of Object.entries(r.lessons)) if (typeof v === 'string') lessons[k] = v;
  const solved: Progress['solved'] = {};
  if (isRecord(r.solved)) for (const [k, v] of Object.entries(r.solved)) if (typeof v === 'number' && Number.isFinite(v)) solved[k] = v;
  const resume = isRecord(r.resume) && typeof r.resume.href === 'string' && r.resume.href.startsWith('#/') && typeof r.resume.title === 'string'
    ? { href: r.resume.href, title: r.resume.title.slice(0, 120) } : null;
  return { completed, questions, recents, favorites, lessons, solved, resume };
}

export const progressStore = createPersistentStore<Progress>('rl.progress.v1', EMPTY_PROGRESS, reviveProgress);

export function markVisited(simId: string): void {
  progressStore.set((p) => ({ ...p, recents: [{ simId, at: new Date().toISOString() }, ...p.recents.filter((r) => r.simId !== simId)].slice(0, 12) }));
}

export function toggleFavorite(simId: string): void {
  progressStore.set((p) => ({ ...p, favorites: p.favorites.includes(simId) ? p.favorites.filter((f) => f !== simId) : [...p.favorites, simId] }));
}

export function recordCompletion(simId: string, expId: string, score: number | undefined, better: 'max' | 'min' = 'max'): boolean {
  const key = `${simId}/${expId}`;
  let changed = false;
  progressStore.set((p) => {
    const prev = p.completed[key];
    let best = prev?.bestScore;
    if (score !== undefined && Number.isFinite(score)) {
      if (best === undefined || (better === 'max' ? score > best : score < best)) best = score;
    }
    if (prev && prev.bestScore === best) return p;
    changed = true;
    return { ...p, completed: { ...p.completed, [key]: { completedAt: prev?.completedAt ?? new Date().toISOString(), ...(best !== undefined ? { bestScore: best } : {}) } } };
  });
  return changed;
}

export function recordAnswer(simId: string, qid: string, correct: boolean): void {
  progressStore.set((p) => ({ ...p, questions: { ...p.questions, [`${simId}/${qid}`]: correct || p.questions[`${simId}/${qid}`] === true } }));
}

export function recordLesson(courseId: string, lessonId: string): void {
  const key = `${courseId}/${lessonId}`;
  progressStore.set((p) => (p.lessons[key] ? p : { ...p, lessons: { ...p.lessons, [key]: new Date().toISOString() } }));
}

export function recordSolved(problemId: string): void {
  progressStore.set((p) => ({ ...p, solved: { ...p.solved, [problemId]: (p.solved[problemId] ?? 0) + 1 } }));
}

export function setResume(href: string, title: string): void {
  progressStore.set((p) => (p.resume?.href === href ? p : { ...p, resume: { href, title } }));
}

export function resetProgress(): void {
  progressStore.set(EMPTY_PROGRESS);
}

/* ---------------------------------------------------------------- saved experiments */

function reviveSaved(raw: unknown): ExperimentFile[] {
  // Deep validation against the simulation modules happens in the library view (validateExperiment);
  // here we only keep structurally plausible entries.
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is ExperimentFile => isRecord(x) && typeof x.id === 'string' && typeof x.simulationId === 'string' && isRecord(x.params));
}

export const savedStore = createPersistentStore<ExperimentFile[]>('rl.experiments.v1', [], reviveSaved);

/* ---------------------------------------------------------------- last session per lab */

const SESSION_PREFIX = 'rl.session.v1.';
export function loadSession(simId: string): { params: unknown; level?: ExperienceLevel } | null {
  try {
    const raw = storage().getItem(SESSION_PREFIX + simId);
    if (!raw) return null;
    const v = JSON.parse(raw) as unknown;
    if (!isRecord(v)) return null;
    return { params: v.params, level: oneOf(v.level, ['explore', 'learn', 'advanced'] as const, 'explore') };
  } catch {
    return null;
  }
}
export function saveSession(simId: string, params: unknown, level: ExperienceLevel): void {
  try {
    storage().setItem(SESSION_PREFIX + simId, JSON.stringify({ params, level }));
  } catch {
    /* ignore */
  }
}
export function clearSessions(ids: string[]): void {
  for (const id of ids) storage().removeItem(SESSION_PREFIX + id);
}
