/**
 * Electrostatics of point charges in the plane (charges are idealised points;
 * the field is evaluated in the plane containing them, so it falls as 1/r²).
 *
 * Convention: r⃗ = P − Q points FROM the source charge (at Q) TO the field point P.
 * E⃗ = k q r⃗ / |r⃗|³ therefore points away from positive charges and towards
 * negative ones.
 */

export const K_COULOMB = 8.9875517923e9; // N·m²/C²
export const MICRO = 1e-6;
/** Field evaluations closer than this to a charge are masked (singularity). */
export const CORE_RADIUS = 0.03; // m

export interface Charge {
  id: string;
  x: number; // m
  y: number; // m
  q: number; // µC
}

export interface FieldSample {
  Ex: number; // N/C
  Ey: number; // N/C
  V: number; // V
  /** True if the point is inside the core radius of some charge (values unreliable). */
  masked: boolean;
}

export function fieldAt(charges: readonly Charge[], x: number, y: number, core = CORE_RADIUS): FieldSample {
  let Ex = 0, Ey = 0, V = 0;
  let masked = false;
  for (const c of charges) {
    const dx = x - c.x;
    const dy = y - c.y;
    const r2 = dx * dx + dy * dy;
    const r = Math.sqrt(r2);
    if (r < core) masked = true;
    if (r === 0) return { Ex: NaN, Ey: NaN, V: NaN, masked: true };
    const kq = K_COULOMB * c.q * MICRO;
    const inv3 = 1 / (r2 * r);
    Ex += kq * dx * inv3;
    Ey += kq * dy * inv3;
    V += kq / r;
  }
  return { Ex, Ey, V, masked };
}

/** Field and potential without allocation (hot loops). Returns |E|; writes into out[0..2] = Ex, Ey, V. */
export function fieldInto(charges: readonly Charge[], x: number, y: number, out: Float64Array): number {
  let Ex = 0, Ey = 0, V = 0;
  for (let i = 0; i < charges.length; i++) {
    const c = charges[i]!;
    const dx = x - c.x;
    const dy = y - c.y;
    const r2 = dx * dx + dy * dy;
    const r = Math.sqrt(r2);
    const kq = K_COULOMB * c.q * MICRO;
    const inv3 = 1 / (r2 * r);
    Ex += kq * dx * inv3;
    Ey += kq * dy * inv3;
    V += kq / r;
  }
  out[0] = Ex;
  out[1] = Ey;
  out[2] = V;
  return Math.hypot(Ex, Ey);
}

export interface Bounds {
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
}

export interface FieldLine {
  points: Float32Array; // x0,y0,x1,y1,…
  /** +1 if the points run along E (from + towards −), −1 if against it. */
  direction: 1 | -1;
  originId: string;
  endsOn: string | null;
}

export interface TraceOptions {
  linesPerMicroC: number;
  bounds: Bounds;
  step?: number; // m
  maxSteps?: number;
  startRadius?: number;
  endRadius?: number;
}

/**
 * Trace field lines by integrating dr/ds = ±E/|E| with RK4 in arc length.
 * Lines start on positive charges (n ∝ q); negative charges only emit the
 * lines that do not already arrive from a positive charge (so lines are not
 * drawn twice). Lines are therefore *computed* from the field.
 */
export function traceFieldLines(charges: readonly Charge[], opts: TraceOptions): FieldLine[] {
  const step = opts.step ?? 0.02;
  const maxSteps = opts.maxSteps ?? 1500;
  const r0 = opts.startRadius ?? 0.05;
  const rEnd = opts.endRadius ?? 0.04;
  const b = opts.bounds;
  const padX = (b.xmax - b.xmin) * 0.6;
  const padY = (b.ymax - b.ymin) * 0.6;
  const ext = { xmin: b.xmin - padX, xmax: b.xmax + padX, ymin: b.ymin - padY, ymax: b.ymax + padY };
  const lines: FieldLine[] = [];
  const hasPositive = charges.some((c) => c.q > 0);
  const buf = new Float64Array(3);

  const dir = (x: number, y: number, sign: number, out: [number, number]): boolean => {
    const m = fieldInto(charges, x, y, buf);
    if (!(m > 1e-9) || !Number.isFinite(m)) return false;
    out[0] = (sign * buf[0]!) / m;
    out[1] = (sign * buf[1]!) / m;
    return true;
  };

  const k1: [number, number] = [0, 0], k2: [number, number] = [0, 0], k3: [number, number] = [0, 0], k4: [number, number] = [0, 0];

  for (const src of charges) {
    if (src.q === 0) continue;
    const sign = src.q > 0 ? 1 : -1;
    const n = Math.max(4, Math.round(Math.abs(src.q) * opts.linesPerMicroC));
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * 2 * Math.PI;
      let x = src.x + r0 * Math.cos(a);
      let y = src.y + r0 * Math.sin(a);
      const pts: number[] = [src.x + 0.6 * r0 * Math.cos(a), src.y + 0.6 * r0 * Math.sin(a), x, y];
      let endsOn: string | null = null;
      let ok = true;
      for (let s = 0; s < maxSteps; s++) {
        if (!dir(x, y, sign, k1)) break;
        if (!dir(x + 0.5 * step * k1[0], y + 0.5 * step * k1[1], sign, k2)) break;
        if (!dir(x + 0.5 * step * k2[0], y + 0.5 * step * k2[1], sign, k3)) break;
        if (!dir(x + step * k3[0], y + step * k3[1], sign, k4)) break;
        x += (step / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
        y += (step / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
        pts.push(x, y);
        let hit: Charge | null = null;
        for (const c of charges) {
          if (c === src) continue;
          if (Math.hypot(x - c.x, y - c.y) < rEnd) {
            hit = c;
            break;
          }
        }
        if (hit) {
          endsOn = hit.id;
          pts.push(hit.x, hit.y);
          break;
        }
        if (x < ext.xmin || x > ext.xmax || y < ext.ymin || y > ext.ymax) break;
      }
      // A line from a negative charge that ends on a positive charge duplicates a line already traced from that positive charge.
      if (src.q < 0 && hasPositive && endsOn !== null) {
        const target = charges.find((c) => c.id === endsOn);
        if (target && target.q > 0) ok = false;
      }
      if (ok && pts.length >= 6) lines.push({ points: new Float32Array(pts), direction: sign as 1 | -1, originId: src.id, endsOn });
    }
  }
  return lines;
}

/* ---------------------------------------------------------------- potential grid & contours */

export interface ScalarGrid {
  nx: number;
  ny: number;
  bounds: Bounds;
  values: Float64Array; // row-major, j * nx + i; NaN where masked
  min: number;
  max: number;
}

export function potentialGrid(charges: readonly Charge[], bounds: Bounds, nx: number, ny: number, core = CORE_RADIUS): ScalarGrid {
  const values = new Float64Array(nx * ny);
  let min = Infinity, max = -Infinity;
  const dx = (bounds.xmax - bounds.xmin) / (nx - 1);
  const dy = (bounds.ymax - bounds.ymin) / (ny - 1);
  const core2 = core * core;
  for (let j = 0; j < ny; j++) {
    const y = bounds.ymin + j * dy;
    for (let i = 0; i < nx; i++) {
      const x = bounds.xmin + i * dx;
      let V = 0;
      let masked = false;
      for (let c = 0; c < charges.length; c++) {
        const ch = charges[c]!;
        const ddx = x - ch.x, ddy = y - ch.y;
        const r2 = ddx * ddx + ddy * ddy;
        if (r2 < core2) {
          masked = true;
          break;
        }
        V += (K_COULOMB * ch.q * MICRO) / Math.sqrt(r2);
      }
      const v = masked ? NaN : V;
      values[j * nx + i] = v;
      if (!masked) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
  }
  if (!Number.isFinite(min)) { min = 0; max = 0; }
  return { nx, ny, bounds, values, min, max };
}

/** Marching squares: line segments (x1,y1,x2,y2,…) of the iso-contour `level`. */
export function contourSegments(grid: ScalarGrid, level: number): Float32Array {
  const { nx, ny, values, bounds } = grid;
  const out: number[] = [];
  const dx = (bounds.xmax - bounds.xmin) / (nx - 1);
  const dy = (bounds.ymax - bounds.ymin) / (ny - 1);
  const lerp = (a: number, b: number) => (level - a) / (b - a);
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const v0 = values[j * nx + i]!; // bottom-left
      const v1 = values[j * nx + i + 1]!; // bottom-right
      const v2 = values[(j + 1) * nx + i + 1]!; // top-right
      const v3 = values[(j + 1) * nx + i]!; // top-left
      if (Number.isNaN(v0) || Number.isNaN(v1) || Number.isNaN(v2) || Number.isNaN(v3)) continue;
      let idx = 0;
      if (v0 > level) idx |= 1;
      if (v1 > level) idx |= 2;
      if (v2 > level) idx |= 4;
      if (v3 > level) idx |= 8;
      if (idx === 0 || idx === 15) continue;
      const x0 = bounds.xmin + i * dx;
      const y0 = bounds.ymin + j * dy;
      // Edge points: bottom (0-1), right (1-2), top (3-2), left (0-3)
      const eb = (): [number, number] => [x0 + lerp(v0, v1) * dx, y0];
      const er = (): [number, number] => [x0 + dx, y0 + lerp(v1, v2) * dy];
      const et = (): [number, number] => [x0 + lerp(v3, v2) * dx, y0 + dy];
      const el = (): [number, number] => [x0, y0 + lerp(v0, v3) * dy];
      const seg = (a: [number, number], b: [number, number]) => out.push(a[0], a[1], b[0], b[1]);
      const center = (v0 + v1 + v2 + v3) / 4;
      switch (idx) {
        case 1: case 14: seg(el(), eb()); break;
        case 2: case 13: seg(eb(), er()); break;
        case 3: case 12: seg(el(), er()); break;
        case 4: case 11: seg(er(), et()); break;
        case 6: case 9: seg(eb(), et()); break;
        case 7: case 8: seg(el(), et()); break;
        case 5: // saddle: resolve with the cell centre
          if (center > level) { seg(el(), et()); seg(eb(), er()); } else { seg(el(), eb()); seg(er(), et()); }
          break;
        case 10:
          if (center > level) { seg(el(), eb()); seg(er(), et()); } else { seg(el(), et()); seg(eb(), er()); }
          break;
      }
    }
  }
  return new Float32Array(out);
}

/** Contour levels at 1–2–5 steps per decade (both signs), restricted to the data range. */
export function contourLevels(min: number, max: number, density: 'low' | 'normal' | 'high' = 'normal'): number[] {
  const mant = density === 'low' ? [1] : density === 'normal' ? [1, 2, 5] : [1, 1.5, 2, 3, 5, 7];
  const levels: number[] = [];
  const absMax = Math.max(Math.abs(min), Math.abs(max));
  if (!(absMax > 0)) return levels;
  const top = Math.floor(Math.log10(absMax));
  for (let e = top - 2; e <= top; e++) {
    for (const m of mant) {
      const v = m * Math.pow(10, e);
      if (v <= max) levels.push(v);
      if (-v >= min) levels.push(-v);
    }
  }
  if (min < 0 && max > 0) levels.push(0);
  return levels.sort((a, b) => a - b);
}
