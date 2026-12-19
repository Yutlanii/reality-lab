/**
 * Records time series for charts with bounded memory. When the buffer fills,
 * every other sample is dropped and the sampling interval doubles, so long
 * runs keep a uniform (coarser) resolution over their whole duration.
 */
export class SeriesRecorder {
  readonly keys: string[];
  private buffers: Float64Array[];
  private _length = 0;
  private sampleEvery = 1;
  private counter = 0;
  /** Monotonic counter, incremented on every change (lets views skip redundant redraws). */
  version = 0;

  constructor(keys: string[], readonly capacity = 4096) {
    if (capacity < 4 || capacity % 2 !== 0) throw new Error('capacity must be an even number ≥ 4');
    this.keys = keys;
    this.buffers = keys.map(() => new Float64Array(capacity));
  }

  get length(): number {
    return this._length;
  }

  get interval(): number {
    return this.sampleEvery;
  }

  clear(): void {
    this._length = 0;
    this.sampleEvery = 1;
    this.counter = 0;
    this.version++;
  }

  /** Offer a sample; it is stored only on the current sampling stride unless forced. */
  offer(values: number[], force = false): void {
    this.counter++;
    if (!force && this.counter < this.sampleEvery && this._length > 0) return;
    this.counter = 0;
    if (this._length === this.capacity) this.decimate();
    const i = this._length;
    for (let k = 0; k < this.buffers.length; k++) {
      const v = values[k]!;
      this.buffers[k]![i] = Number.isFinite(v) ? v : NaN;
    }
    this._length++;
    this.version++;
  }

  private decimate(): void {
    const half = this.capacity / 2;
    for (const b of this.buffers) {
      for (let i = 0; i < half; i++) b[i] = b[2 * i + 1]!;
    }
    this._length = half;
    this.sampleEvery *= 2;
  }

  /** View (no copy) of the recorded part of a series. */
  get(key: string): Float64Array {
    const k = this.keys.indexOf(key);
    if (k < 0) return new Float64Array(0);
    return this.buffers[k]!.subarray(0, this._length);
  }

  last(key: string): number {
    const k = this.keys.indexOf(key);
    if (k < 0 || this._length === 0) return NaN;
    return this.buffers[k]![this._length - 1]!;
  }

  snapshot(): Record<string, Float64Array> {
    const out: Record<string, Float64Array> = {};
    this.keys.forEach((key, k) => {
      out[key] = this.buffers[k]!.slice(0, this._length);
    });
    return out;
  }
}
