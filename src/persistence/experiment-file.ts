/**
 * Versioned experiment file format ("reality-lab-experiment").
 *
 *  formatVersion 1 (current):
 *  {
 *    format: "reality-lab-experiment", formatVersion: 1,
 *    id, simulationId, moduleVersion, title, notes,
 *    createdAt, updatedAt (ISO 8601),
 *    params: {...},                // validated by the simulation module on load
 *    view: { level, speed }        // relevant display preferences
 *  }
 *
 *  formatVersion 0 (legacy, pre-release drafts): { sim, params, name } — migrated on import.
 *
 * A bundle groups several experiments: { format: "reality-lab-bundle", formatVersion: 1, experiments: [...] }.
 */
import type { AnyModel, ExperienceLevel, ValidationIssue } from '../simulations/core/types';

export const EXPERIMENT_FORMAT = 'reality-lab-experiment';
export const BUNDLE_FORMAT = 'reality-lab-bundle';
export const CURRENT_FORMAT_VERSION = 1;

export interface ExperimentFile {
  format: typeof EXPERIMENT_FORMAT;
  formatVersion: number;
  id: string;
  simulationId: string;
  moduleVersion: number;
  title: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  params: Record<string, unknown>;
  view: { level: ExperienceLevel; speed: number };
}

export interface ImportResult {
  experiments: ExperimentFile[];
  errors: string[];
  warnings: string[];
}

export function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const LEVELS: ExperienceLevel[] = ['explore', 'learn', 'advanced'];

export function createExperiment(model: AnyModel, params: object, title: string, notes = '', view?: Partial<ExperimentFile['view']>): ExperimentFile {
  const now = new Date().toISOString();
  return {
    format: EXPERIMENT_FORMAT,
    formatVersion: CURRENT_FORMAT_VERSION,
    id: newId(),
    simulationId: model.id,
    moduleVersion: model.version,
    title: title.trim() || 'Experimento sin título',
    notes,
    createdAt: now,
    updatedAt: now,
    params: structuredClone(params) as Record<string, unknown>,
    view: { level: view?.level ?? 'explore', speed: view?.speed ?? 1 },
  };
}

/** Upgrade older file layouts to the current one. Throws on unsupported input. */
export function migrateFile(raw: Record<string, unknown>): Record<string, unknown> {
  let doc = { ...raw };
  const version = typeof doc.formatVersion === 'number' ? doc.formatVersion : 0;
  if (version > CURRENT_FORMAT_VERSION) {
    throw new Error(`creado con una versión más reciente de Reality Lab (formato ${version}; esta versión entiende hasta ${CURRENT_FORMAT_VERSION}).`);
  }
  if (version === 0) {
    // Legacy draft layout: { sim, name, params }
    doc = {
      format: EXPERIMENT_FORMAT,
      formatVersion: 1,
      id: typeof doc.id === 'string' ? doc.id : newId(),
      simulationId: doc.simulationId ?? doc.sim,
      moduleVersion: typeof doc.moduleVersion === 'number' ? doc.moduleVersion : 1,
      title: doc.title ?? doc.name ?? 'Experimento importado',
      notes: doc.notes ?? '',
      createdAt: doc.createdAt ?? new Date().toISOString(),
      updatedAt: doc.updatedAt ?? new Date().toISOString(),
      params: doc.params,
      view: doc.view ?? { level: 'explore', speed: 1 },
    };
  }
  return doc;
}

/**
 * Validate one experiment document against the format and its simulation
 * module. Returns the normalised file and the parameter issues found.
 */
export function validateExperiment(raw: unknown, models: Map<string, AnyModel>): { file: ExperimentFile; issues: ValidationIssue[]; warnings: string[] } {
  if (!isRecord(raw)) throw new Error('el contenido no es un objeto JSON.');
  if (raw.format !== undefined && raw.format !== EXPERIMENT_FORMAT) throw new Error(`formato desconocido "${String(raw.format)}".`);
  const doc = migrateFile(raw);
  const warnings: string[] = [];
  const simId = doc.simulationId;
  if (typeof simId !== 'string') throw new Error('falta "simulationId".');
  const model = models.get(simId);
  if (!model) throw new Error(`la simulación "${simId}" no existe en esta versión.`);
  if (!isRecord(doc.params)) throw new Error('faltan los parámetros ("params").');

  let params: unknown = doc.params;
  const mv = typeof doc.moduleVersion === 'number' ? doc.moduleVersion : 1;
  if (mv < model.version) {
    if (model.migrate) params = model.migrate(params, mv);
    warnings.push(`"${String(doc.title)}": parámetros actualizados de la versión ${mv} a la ${model.version} del módulo.`);
  } else if (mv > model.version) {
    warnings.push(`"${String(doc.title)}": creado con una versión más reciente del módulo (${mv}); algunos parámetros podrían ignorarse.`);
  }
  const { params: validParams, issues } = model.validate(params);

  const str = (v: unknown, fb: string, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : fb);
  const date = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : new Date().toISOString());
  const view = isRecord(doc.view) ? doc.view : {};
  const file: ExperimentFile = {
    format: EXPERIMENT_FORMAT,
    formatVersion: CURRENT_FORMAT_VERSION,
    id: str(doc.id, newId(), 100) || newId(),
    simulationId: simId,
    moduleVersion: model.version,
    title: str(doc.title, 'Experimento importado', 200) || 'Experimento importado',
    notes: str(doc.notes, '', 20000),
    createdAt: date(doc.createdAt),
    updatedAt: date(doc.updatedAt),
    params: validParams as Record<string, unknown>,
    view: {
      level: LEVELS.includes(view.level as ExperienceLevel) ? (view.level as ExperienceLevel) : 'explore',
      speed: typeof view.speed === 'number' && view.speed > 0 && Number.isFinite(view.speed) ? view.speed : 1,
    },
  };
  return { file, issues, warnings };
}

/** Parse a JSON text containing an experiment or a bundle. Never throws. */
export function parseImport(text: string, models: Map<string, AnyModel>): ImportResult {
  const result: ImportResult = { experiments: [], errors: [], warnings: [] };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    result.errors.push('El archivo no es JSON válido.');
    return result;
  }
  let items: unknown[];
  if (isRecord(data) && data.format === BUNDLE_FORMAT) {
    if (typeof data.formatVersion === 'number' && data.formatVersion > CURRENT_FORMAT_VERSION) {
      result.errors.push('El paquete se creó con una versión más reciente de Reality Lab.');
      return result;
    }
    items = Array.isArray(data.experiments) ? data.experiments : [];
    if (items.length === 0) result.errors.push('El paquete no contiene experimentos.');
  } else {
    items = [data];
  }
  items.forEach((item, i) => {
    try {
      const { file, issues, warnings } = validateExperiment(item, models);
      result.experiments.push(file);
      result.warnings.push(...warnings);
      for (const iss of issues) result.warnings.push(`"${file.title}": ${iss.message}`);
    } catch (e) {
      result.errors.push(`Experimento ${i + 1}: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  return result;
}

export function serializeExperiment(file: ExperimentFile): string {
  return JSON.stringify(file, null, 2);
}

export function serializeBundle(files: ExperimentFile[]): string {
  return JSON.stringify({ format: BUNDLE_FORMAT, formatVersion: CURRENT_FORMAT_VERSION, exportedAt: new Date().toISOString(), experiments: files }, null, 2);
}

export function safeFileName(title: string): string {
  return (title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9-_ ]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'experimento').slice(0, 60);
}
