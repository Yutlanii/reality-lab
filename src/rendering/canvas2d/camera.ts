/**
 * 2D camera mapping world coordinates (y up, arbitrary units) to CSS pixels.
 * `scale` is pixels per world unit.
 */
export class Camera2D {
  cx = 0;
  cy = 0;
  scale = 10;
  width = 1;
  height = 1;
  minScale = 1e-12;
  maxScale = 1e12;

  setViewport(w: number, h: number): void {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
  }

  toScreenX(x: number): number {
    return (x - this.cx) * this.scale + this.width / 2;
  }
  toScreenY(y: number): number {
    return this.height / 2 - (y - this.cy) * this.scale;
  }
  toWorldX(px: number): number {
    return (px - this.width / 2) / this.scale + this.cx;
  }
  toWorldY(py: number): number {
    return (this.height / 2 - py) / this.scale + this.cy;
  }

  get bounds(): { xmin: number; xmax: number; ymin: number; ymax: number } {
    return { xmin: this.toWorldX(0), xmax: this.toWorldX(this.width), ymin: this.toWorldY(this.height), ymax: this.toWorldY(0) };
  }

  /** Zoom by `factor` keeping the world point under (px, py) fixed. */
  zoomAt(px: number, py: number, factor: number): void {
    const wx = this.toWorldX(px);
    const wy = this.toWorldY(py);
    this.scale = Math.min(this.maxScale, Math.max(this.minScale, this.scale * factor));
    this.cx = wx - (px - this.width / 2) / this.scale;
    this.cy = wy - (this.height / 2 - py) / this.scale;
  }

  panPixels(dx: number, dy: number): void {
    this.cx -= dx / this.scale;
    this.cy += dy / this.scale;
  }

  /**
   * Fit a world rectangle inside the viewport, leaving `margin` px on every side
   * plus optional extra insets for overlays (HUD on top, playback bar at the bottom...).
   */
  fit(xmin: number, xmax: number, ymin: number, ymax: number, margin = 40, insets: Partial<Insets> = {}): void {
    const t = margin + (insets.top ?? 0), b = margin + (insets.bottom ?? 0);
    const l = margin + (insets.left ?? 0), r = margin + (insets.right ?? 0);
    const w = Math.max(1e-12, xmax - xmin);
    const h = Math.max(1e-12, ymax - ymin);
    const sx = Math.max(1, this.width - l - r) / w;
    const sy = Math.max(1, this.height - t - b) / h;
    this.scale = Math.max(this.minScale, Math.min(this.maxScale, Math.min(sx, sy)));
    // Centre the content in the free area, not in the whole canvas.
    this.cx = (xmin + xmax) / 2 - ((l - r) / 2) / this.scale;
    this.cy = (ymin + ymax) / 2 + ((t - b) / 2) / this.scale;
    if (insets.align === 'bottom') {
      // Put ymin on the bottom of the free area (ground stays at the bottom, spare room goes to the sky).
      this.cy = ymin + (this.height / 2 - b) / this.scale;
    }
  }

  snapshot(): { cx: number; cy: number; scale: number } {
    return { cx: this.cx, cy: this.cy, scale: this.scale };
  }
}

export interface Insets { top: number; right: number; bottom: number; left: number; align: 'center' | 'bottom' }

/** "Nice" step for grids and axes: 1, 2 or 5 × 10^k close to `raw`. */
export function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const e = Math.floor(Math.log10(raw));
  const f = raw / Math.pow(10, e);
  const m = f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10;
  return m * Math.pow(10, e);
}
