/**
 * Numerical building blocks shared by the scientific models.
 * Everything here is deterministic and free of DOM dependencies.
 */

export type Derivative = (t: number, y: Float64Array, out: Float64Array) => void;

/** Allocation-free classic 4th-order Runge–Kutta integrator for a fixed dimension. */
export class RK4 {
  private k1: Float64Array;
  private k2: Float64Array;
  private k3: Float64Array;
  private k4: Float64Array;
  private tmp: Float64Array;

  constructor(readonly dim: number) {
    this.k1 = new Float64Array(dim);
    this.k2 = new Float64Array(dim);
    this.k3 = new Float64Array(dim);
    this.k4 = new Float64Array(dim);
    this.tmp = new Float64Array(dim);
  }

  /** Advance y (in place) from t to t + h. */
  step(f: Derivative, t: number, y: Float64Array, h: number): void {
    const { k1, k2, k3, k4, tmp, dim } = this;
    f(t, y, k1);
    for (let i = 0; i < dim; i++) tmp[i] = y[i]! + 0.5 * h * k1[i]!;
    f(t + 0.5 * h, tmp, k2);
    for (let i = 0; i < dim; i++) tmp[i] = y[i]! + 0.5 * h * k2[i]!;
    f(t + 0.5 * h, tmp, k3);
    for (let i = 0; i < dim; i++) tmp[i] = y[i]! + h * k3[i]!;
    f(t + h, tmp, k4);
    for (let i = 0; i < dim; i++) y[i] = y[i]! + (h / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!);
  }
}

/**
 * Cubic Hermite interpolation on [0, 1] for a quantity with known values and
 * derivatives (with respect to time, scaled by the interval length h).
 */
export function hermite(p0: number, m0: number, p1: number, m1: number, h: number, s: number): number {
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * h * m1;
}

/**
 * Locate the fraction s ∈ [0, 1] at which a Hermite-interpolated quantity hits
 * `level`, assuming a sign change of (value - level) between the endpoints.
 * Bisection: robust and accurate to ~1e-12 of the interval.
 */
export function hermiteCrossing(p0: number, m0: number, p1: number, m1: number, h: number, level: number): number {
  let lo = 0;
  let hi = 1;
  const f0 = p0 - level;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    const fm = hermite(p0, m0, p1, m1, h, mid) - level;
    if (fm === 0) return mid;
    if (Math.sign(fm) === Math.sign(f0)) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/** Arithmetic–geometric mean, used for the exact pendulum period. */
export function agm(a: number, b: number): number {
  let x = a;
  let y = b;
  for (let i = 0; i < 40 && Math.abs(x - y) > 1e-15 * Math.abs(x); i++) {
    const nx = 0.5 * (x + y);
    y = Math.sqrt(x * y);
    x = nx;
  }
  return x;
}

/** Complete elliptic integral of the first kind K(k) with modulus k (|k| < 1). */
export function ellipticK(k: number): number {
  if (Math.abs(k) >= 1) return Infinity;
  return Math.PI / (2 * agm(1, Math.sqrt(1 - k * k)));
}

export function isFiniteState(arr: ArrayLike<number>): boolean {
  for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i]!)) return false;
  return true;
}

export const DEG = Math.PI / 180;
export const toRad = (deg: number): number => deg * DEG;
export const toDeg = (rad: number): number => rad / DEG;

/** Wrap an angle to (-π, π]. */
export function wrapAngle(a: number): number {
  const two = 2 * Math.PI;
  let r = ((a + Math.PI) % two + two) % two - Math.PI;
  if (r === -Math.PI) r = Math.PI;
  return r;
}

/** Solve a·t² + b·t + c = 0; returns real roots sorted ascending. */
export function solveQuadratic(a: number, b: number, c: number): number[] {
  if (Math.abs(a) < 1e-300) {
    if (Math.abs(b) < 1e-300) return [];
    return [-c / b];
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return [];
  const sq = Math.sqrt(disc);
  // Numerically stable form.
  const q = -0.5 * (b + Math.sign(b || 1) * sq);
  const r1 = q / a;
  const r2 = q !== 0 ? c / q : -b / (2 * a);
  return r1 <= r2 ? [r1, r2] : [r2, r1];
}
