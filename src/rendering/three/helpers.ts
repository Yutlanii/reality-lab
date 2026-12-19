import { BufferAttribute, BufferGeometry, Color, Line, LineBasicMaterial, LineDashedMaterial, Vector3 } from 'three';
import { cssVar } from '../theme';

/** A CSS custom property as a three.js colour (falls back to grey). */
export function cssColor(name: string, fallback = '#888888'): Color {
  let v = cssVar(name).trim() || fallback;
  // three.js ignores alpha: drop it instead of warning.
  if (/^#[0-9a-f]{8}$/i.test(v)) v = v.slice(0, 7);
  const m = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i);
  if (m) v = `rgb(${Math.round(+m[1]!)}, ${Math.round(+m[2]!)}, ${Math.round(+m[3]!)})`;
  try { return new Color(v); } catch { return new Color(fallback); }
}

/** A polyline whose points can be replaced every frame without reallocating. */
export class DynamicLine {
  readonly line: Line;
  private positions: Float32Array;
  private geometry: BufferGeometry;

  constructor(capacity: number, material: LineBasicMaterial | LineDashedMaterial) {
    this.positions = new Float32Array(capacity * 3);
    this.geometry = new BufferGeometry();
    this.geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    this.geometry.setDrawRange(0, 0);
    this.line = new Line(this.geometry, material);
    this.line.frustumCulled = false;
  }

  /** Set points from parallel arrays (map converts model → scene coordinates). */
  set(n: number, at: (i: number, out: Vector3) => void): void {
    const cap = this.positions.length / 3;
    const count = Math.min(n, cap);
    const stride = n > cap ? n / cap : 1;
    const v = new Vector3();
    for (let i = 0; i < count; i++) {
      at(Math.min(n - 1, Math.floor(i * stride)), v);
      this.positions[i * 3] = v.x; this.positions[i * 3 + 1] = v.y; this.positions[i * 3 + 2] = v.z;
    }
    this.geometry.setDrawRange(0, count);
    (this.geometry.attributes.position as BufferAttribute).needsUpdate = true;
    if (this.line.material instanceof LineDashedMaterial) this.line.computeLineDistances();
  }
}

/** Deterministic value noise in [0, 1] for procedural textures. */
export function makeNoise(seed: number) {
  const hash = (x: number, y: number) => {
    let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
    h = (h ^ (h >>> 13)) * 1274126177;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const value = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = smooth(x - xi), yf = smooth(y - yi);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
  return (x: number, y: number, octaves = 4) => {
    let amp = 0.5, f = 1, sum = 0, norm = 0;
    for (let o = 0; o < octaves; o++) { sum += amp * value(x * f, y * f); norm += amp; amp *= 0.5; f *= 2; }
    return sum / norm;
  };
}
