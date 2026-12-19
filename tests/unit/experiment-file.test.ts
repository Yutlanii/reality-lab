import { describe, expect, it } from 'vitest';
import {
  BUNDLE_FORMAT, CURRENT_FORMAT_VERSION, EXPERIMENT_FORMAT, createExperiment, migrateFile, parseImport, safeFileName,
  serializeBundle, serializeExperiment,
} from '../../src/persistence/experiment-file';
import type { AnyModel } from '../../src/simulations/core/types';
import { projectileModel } from '../../src/simulations/projectile-motion/model';
import { electricModel } from '../../src/simulations/electric-field/model';

const models = new Map<string, AnyModel>([
  [projectileModel.id, projectileModel as AnyModel],
  [electricModel.id, electricModel as AnyModel],
]);

describe('experiment file format', () => {
  it('round-trips an experiment through serialize → parse', () => {
    const f = createExperiment(projectileModel as AnyModel, { ...projectileModel.defaults, v0: 33, angle: 52 }, '  Mi tiro  ', 'notas', { level: 'learn', speed: 2 });
    expect(f.format).toBe(EXPERIMENT_FORMAT);
    expect(f.formatVersion).toBe(CURRENT_FORMAT_VERSION);
    expect(f.title).toBe('Mi tiro');
    const res = parseImport(serializeExperiment(f), models);
    expect(res.errors).toEqual([]);
    expect(res.experiments).toHaveLength(1);
    const back = res.experiments[0]!;
    expect(back.params.v0).toBe(33);
    expect(back.params.angle).toBe(52);
    expect(back.view).toEqual({ level: 'learn', speed: 2 });
    expect(back.id).toBe(f.id);
  });

  it('round-trips a bundle with several simulations', () => {
    const a = createExperiment(projectileModel as AnyModel, projectileModel.defaults, 'A');
    const b = createExperiment(electricModel as AnyModel, electricModel.defaults, 'B');
    const text = serializeBundle([a, b]);
    expect(JSON.parse(text).format).toBe(BUNDLE_FORMAT);
    const res = parseImport(text, models);
    expect(res.errors).toEqual([]);
    expect(res.experiments.map((e) => e.simulationId)).toEqual([projectileModel.id, electricModel.id]);
  });

  it('migrates the legacy v0 layout', () => {
    const legacy = { sim: projectileModel.id, name: 'Antiguo', params: { v0: 12, angle: 20 } };
    const migrated = migrateFile(legacy);
    expect(migrated.formatVersion).toBe(1);
    expect(migrated.simulationId).toBe(projectileModel.id);
    const res = parseImport(JSON.stringify(legacy), models);
    expect(res.errors).toEqual([]);
    expect(res.experiments[0]!.title).toBe('Antiguo');
    expect(res.experiments[0]!.params.v0).toBe(12);
    // Missing parameters are filled from the defaults.
    expect(res.experiments[0]!.params.g).toBe(projectileModel.defaults.g);
  });

  it('refuses files from a newer format version', () => {
    const f = { ...createExperiment(projectileModel as AnyModel, projectileModel.defaults, 'X'), formatVersion: 99 };
    const res = parseImport(JSON.stringify(f), models);
    expect(res.experiments).toHaveLength(0);
    expect(res.errors[0]).toMatch(/más reciente/);
  });

  it('reports invalid JSON, unknown formats and unknown simulations without throwing', () => {
    expect(parseImport('{nope', models).errors[0]).toMatch(/JSON/);
    expect(parseImport(JSON.stringify({ format: 'otra-cosa' }), models).errors[0]).toMatch(/formato desconocido/);
    expect(parseImport(JSON.stringify({ format: EXPERIMENT_FORMAT, formatVersion: 1, simulationId: 'quantum', params: {} }), models).errors[0]).toMatch(/no existe/);
    expect(parseImport('[1,2]', models).errors[0]).toMatch(/objeto/);
    expect(parseImport(JSON.stringify({ format: BUNDLE_FORMAT, formatVersion: 1, experiments: [] }), models).errors[0]).toMatch(/no contiene/);
  });

  it('clamps out-of-range parameters and reports them as warnings', () => {
    const f = createExperiment(projectileModel as AnyModel, { ...projectileModel.defaults, v0: 1e7, angle: 'abc' }, 'Raro');
    const res = parseImport(serializeExperiment(f), models);
    expect(res.errors).toEqual([]);
    const p = res.experiments[0]!.params;
    expect(p.v0).toBe((projectileModel.params.find((s) => s.key === 'v0') as { limits: [number, number] }).limits[1]);
    expect(p.angle).toBe(projectileModel.defaults.angle);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('keeps valid items of a bundle when one item is broken', () => {
    const ok = createExperiment(projectileModel as AnyModel, projectileModel.defaults, 'Bueno');
    const text = JSON.stringify({ format: BUNDLE_FORMAT, formatVersion: 1, experiments: [ok, { format: EXPERIMENT_FORMAT, formatVersion: 1, simulationId: 'nada', params: {} }] });
    const res = parseImport(text, models);
    expect(res.experiments).toHaveLength(1);
    expect(res.errors).toHaveLength(1);
  });

  it('validates electric charges (shape and limits)', () => {
    const f = createExperiment(electricModel as AnyModel, { ...electricModel.defaults, charges: [{ id: 'a', x: 1, y: 0, q: 2 }, { x: 'bad' }, { id: 'c', x: 1e9, y: 0, q: 1 }] }, 'Cargas');
    const res = parseImport(serializeExperiment(f), models);
    const charges = res.experiments[0]!.params.charges as { x: number; y: number; q: number }[];
    expect(charges.length).toBeGreaterThanOrEqual(1);
    for (const c of charges) {
      expect(Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.q)).toBe(true);
      expect(Math.abs(c.x)).toBeLessThanOrEqual(20);
    }
  });

  it('makes safe file names', () => {
    expect(safeFileName('Órbita elíptica #2 / prueba')).toBe('orbita-eliptica-2-prueba');
    expect(safeFileName('***')).toBe('experimento');
  });
});
