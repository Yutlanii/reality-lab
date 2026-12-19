/** Reads design tokens (CSS custom properties) for canvas drawing, with a cache invalidated on theme change. */

let cache = new Map<string, string>();
let themeVersion = 0;
const listeners = new Set<() => void>();

export function cssVar(name: string, fallback = '#888'): string {
  const hit = cache.get(name);
  if (hit !== undefined) return hit;
  let v = fallback;
  if (typeof document !== 'undefined') {
    const read = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (read) v = read;
  }
  cache.set(name, v);
  return v;
}

/** Resolve a series color spec (a CSS variable name like "--sci-velocity" or a literal color). */
export function color(spec: string): string {
  return spec.startsWith('--') ? cssVar(spec) : spec;
}

export function invalidateTheme(): void {
  cache = new Map();
  themeVersion++;
  for (const fn of listeners) fn();
}

export function onThemeChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getThemeVersion(): number {
  return themeVersion;
}

/** Parse #rgb/#rrggbb/rgb()/rgba() into [r,g,b,a]. */
export function parseColor(c: string): [number, number, number, number] {
  const s = c.trim();
  if (s.startsWith('#')) {
    const h = s.slice(1);
    const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
    const n = parseInt(full.slice(0, 6), 16);
    const a = full.length >= 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
  }
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1]!.split(',').map((x) => parseFloat(x));
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
  }
  return [128, 128, 128, 1];
}

export function withAlpha(c: string, alpha: number): string {
  const [r, g, b] = parseColor(c);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function mix(a: string, b: string, t: number): [number, number, number] {
  const ca = parseColor(a);
  const cb = parseColor(b);
  return [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t];
}
