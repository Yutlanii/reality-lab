/**
 * Minimal observable store with optional localStorage persistence.
 * Works in the browser, in the Tauri webview and in tests (falls back to memory).
 */

type Listener = () => void;

export interface Store<T> {
  get: () => T;
  set: (next: T | ((prev: T) => T)) => void;
  subscribe: (fn: Listener) => () => void;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

class MemoryStorage implements KeyValueStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

let backend: KeyValueStorage | null = null;
export function storage(): KeyValueStorage {
  if (backend) return backend;
  try {
    const ls = globalThis.localStorage;
    const probe = '__rl_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    backend = ls;
  } catch {
    backend = new MemoryStorage();
  }
  return backend;
}
/** For tests. */
export function setStorageBackend(s: KeyValueStorage): void {
  backend = s;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => value,
    set(next) {
      const v = typeof next === 'function' ? (next as (p: T) => T)(value) : next;
      if (Object.is(v, value)) return;
      value = v;
      for (const fn of listeners) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/**
 * Store persisted as JSON under `key`. `revive` must validate untrusted stored
 * data and return a well-formed value (falling back to defaults).
 */
export function createPersistentStore<T>(key: string, fallback: T, revive: (raw: unknown) => T): Store<T> {
  let initial = fallback;
  try {
    const raw = storage().getItem(key);
    if (raw !== null) initial = revive(JSON.parse(raw));
  } catch {
    initial = fallback;
  }
  const store = createStore<T>(initial);
  store.subscribe(() => {
    try {
      storage().setItem(key, JSON.stringify(store.get()));
    } catch {
      // Quota exceeded or storage unavailable: keep working in memory.
    }
  });
  return store;
}
