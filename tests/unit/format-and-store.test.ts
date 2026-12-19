import { describe, expect, it } from 'vitest';
import { formatDuration, formatFixed, formatNumber, relativeTime, superscript } from '../../src/utilities/format';
import { createPersistentStore, createStore, setStorageBackend } from '../../src/persistence/store';
import { SeriesRecorder } from '../../src/simulations/core/recorder';
import { validateScalars } from '../../src/simulations/core/validation';
import type { ParamSpec } from '../../src/simulations/core/types';

describe('format', () => {
  it('formats numbers with significant digits and scientific notation', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(3.14159, 3)).toBe('3.14');
    expect(formatNumber(-2.5)).toBe('−2.5');
    expect(formatNumber(5.9722e24, 4)).toBe('5.972×10²⁴');
    expect(formatNumber(1.6e-19, 2)).toBe('1.6×10⁻¹⁹');
    expect(formatNumber(NaN)).toBe('—');
    expect(formatNumber(Infinity)).toBe('∞');
    expect(formatNumber(null)).toBe('—');
  });
  it('formats fixed decimals', () => {
    expect(formatFixed(2, 2)).toBe('2.00');
    expect(formatFixed(-0.5, 1)).toBe('−0.5');
  });
  it('formats durations and relative times', () => {
    expect(formatDuration(30)).toBe('30 s');
    expect(formatDuration(600)).toBe('10 min');
    expect(formatDuration(5400 * 2)).toBe('3 h');
    expect(formatDuration(86400 * 27.3)).toBe('27.3 d');
    const now = Date.parse('2026-01-01T12:00:00Z');
    expect(relativeTime('2026-01-01T11:58:00Z', now)).toBe('hace 2 min');
    expect(relativeTime('not a date', now)).toBe('');
  });
  it('superscripts exponents', () => {
    expect(superscript(-12)).toBe('⁻¹²');
  });
});

describe('stores', () => {
  it('notifies subscribers', () => {
    const s = createStore({ n: 1 });
    let seen = 0;
    const off = s.subscribe(() => seen++);
    s.set({ n: 2 });
    s.set((v) => ({ n: v.n + 1 }));
    off();
    s.set({ n: 10 });
    expect(seen).toBe(2);
    expect(s.get().n).toBe(10);
  });

  it('persists, revives and survives corrupt storage', () => {
    const mem = new Map<string, string>();
    setStorageBackend({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) });
    const revive = (raw: unknown) => (typeof raw === 'object' && raw && typeof (raw as { n?: unknown }).n === 'number' ? (raw as { n: number }) : { n: 0 });
    const a = createPersistentStore('t.v1', { n: 0 }, revive);
    a.set({ n: 7 });
    expect(JSON.parse(mem.get('t.v1')!)).toEqual({ n: 7 });
    const b = createPersistentStore('t.v1', { n: 0 }, revive);
    expect(b.get().n).toBe(7);
    mem.set('t.v1', '{corrupt');
    const c = createPersistentStore('t.v1', { n: 0 }, revive);
    expect(c.get().n).toBe(0);
  });
});

describe('SeriesRecorder', () => {
  it('decimates when full and keeps the latest sample', () => {
    const r = new SeriesRecorder(['t', 'y'], 64);
    for (let i = 0; i < 1000; i++) r.offer([i, i * 2], false);
    r.offer([1000, 2000], true); // the engine forces the final sample of a run
    expect(r.length).toBeLessThanOrEqual(64);
    expect(r.length).toBeGreaterThan(16);
    const t = r.get('t');
    for (let i = 1; i < r.length; i++) expect(t[i]!).toBeGreaterThan(t[i - 1]!);
    expect(r.last('t')).toBe(1000);
  });
});

describe('validateScalars', () => {
  const specs: ParamSpec[] = [
    { key: 'a', kind: 'number', label: 'A', min: 0, max: 10, step: 1, level: 'explore' },
    { key: 'b', kind: 'boolean', label: 'B', level: 'explore' },
    { key: 'c', kind: 'select', label: 'C', options: [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }], level: 'explore' },
  ] as never;
  const defaults = { a: 5, b: false, c: 'x' };
  it('clamps, falls back and reports', () => {
    const r = validateScalars({ a: 99, b: 'yes', c: 'z' }, specs, defaults);
    expect(r.params).toEqual({ a: 10, b: false, c: 'x' });
    expect(r.issues.map((i) => i.key).sort()).toEqual(['a', 'b', 'c']);
  });
  it('accepts valid values untouched', () => {
    const r = validateScalars({ a: 3, b: true, c: 'y' }, specs, defaults);
    expect(r.params).toEqual({ a: 3, b: true, c: 'y' });
    expect(r.issues).toEqual([]);
  });
  it('handles non-object input', () => {
    expect(validateScalars(null, specs, defaults).params).toEqual(defaults);
  });
});
