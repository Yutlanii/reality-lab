/** Number formatting for scientific readouts (locale-independent, deterministic). */

const SUPERSCRIPT: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };

export function superscript(n: number | string): string {
  return String(n).split('').map((c) => SUPERSCRIPT[c] ?? c).join('');
}

/** Compact formatting with up to `sig` significant digits; scientific notation for very large/small values. */
export function formatNumber(v: number | null | undefined, sig = 4): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-3) {
    const e = Math.floor(Math.log10(a));
    const m = v / Math.pow(10, e);
    return `${trim(m.toFixed(Math.max(0, sig - 1)))}×10${superscript(e)}`.replace('-', '−');
  }
  const digits = Math.max(0, sig - 1 - Math.floor(Math.log10(a)));
  return trim(v.toFixed(Math.min(10, digits))).replace(/^-/, '−');
}

/** Fixed decimals (for readouts that should not jump in width). */
export function formatFixed(v: number | null | undefined, decimals: number): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e7 || a < Math.pow(10, -decimals) / 2)) return formatNumber(v, 4);
  return v.toFixed(decimals).replace(/^-/, '−');
}

/**
 * Number for a KaTeX formula: `decimals` fixed decimals in the everyday range, more digits
 * for tiny values and `m\times10^{e}` for very large or very small ones, so 0.004 never shows as 0.00.
 */
export function texNumber(v: number, decimals = 2): string {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? '—' : v > 0 ? '\\infty' : '-\\infty';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-3) {
    let e = Math.floor(Math.log10(a));
    let m = v / Math.pow(10, e);
    if (Math.abs(Number(m.toFixed(3))) >= 10) { e += 1; m /= 10; }
    return `${trim(m.toFixed(3))}\\times10^{${e}}`;
  }
  const digits = Math.max(decimals, 2 - Math.floor(Math.log10(a)));
  return v.toFixed(Math.min(10, digits));
}

function trim(s: string): string {
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

export function relativeTime(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.round((now - t) / 1000);
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} d`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return '—';
  if (seconds < 120) return `${formatNumber(seconds, 3)} s`;
  if (seconds < 7200) return `${formatNumber(seconds / 60, 3)} min`;
  if (seconds < 172800) return `${formatNumber(seconds / 3600, 3)} h`;
  if (seconds < 3.15e7 * 2) return `${formatNumber(seconds / 86400, 3)} d`;
  return `${formatNumber(seconds / 3.156e7, 3)} años`;
}
