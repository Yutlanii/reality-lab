import { paramRange, type ParamSpec, type ValidationIssue, type ValidationResult } from './types';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Snap to the spec's step grid relative to min, avoiding float noise. */
function snap(value: number, min: number, step: number): number {
  if (step <= 0) return value;
  const n = Math.round((value - min) / step);
  const snapped = min + n * step;
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 2);
  return Number(snapped.toFixed(Math.min(12, decimals)));
}

/**
 * Validate the scalar parameters described by `specs`. Unknown keys of the raw
 * object are preserved so models can validate their structured params (e.g.
 * charge lists) separately. Missing or invalid values fall back to defaults and
 * are reported; out-of-range numbers are clamped and reported.
 */
export function validateScalars<P extends object>(
  raw: unknown,
  specs: ParamSpec[],
  defaults: P,
  options: { snapToStep?: boolean } = {},
): ValidationResult<P> {
  const issues: ValidationIssue[] = [];
  const src = isRecord(raw) ? raw : {};
  if (!isRecord(raw)) issues.push({ key: '*', message: 'Parámetros ausentes o con formato inválido: se usan los valores por defecto.', severity: 'rejected' });
  const out: Record<string, unknown> = { ...(defaults as Record<string, unknown>), ...src };
  const defs = defaults as Record<string, unknown>;

  for (const spec of specs) {
    const v = src[spec.key];
    if (v === undefined) {
      out[spec.key] = defs[spec.key];
      continue;
    }
    switch (spec.kind) {
      case 'number': {
        const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
        if (!Number.isFinite(n)) {
          issues.push({ key: spec.key, message: `${spec.label}: valor no numérico, se restablece a ${String(defs[spec.key])}.`, severity: 'rejected' });
          out[spec.key] = defs[spec.key];
          break;
        }
        const [lo, hi] = paramRange(spec);
        let c = Math.min(hi, Math.max(lo, n));
        if (c !== n) {
          issues.push({
            key: spec.key,
            message: `${spec.label}: ${n} fuera del rango [${lo}, ${hi}]${spec.unit ? ' ' + spec.unit : ''}, ajustado a ${c}.`,
            severity: 'corrected',
          });
        }
        if (options.snapToStep && spec.scale !== 'log' && c >= spec.min && c <= spec.max) c = snap(c, spec.min, spec.step);
        out[spec.key] = c;
        break;
      }
      case 'boolean': {
        if (typeof v !== 'boolean') {
          issues.push({ key: spec.key, message: `${spec.label}: se esperaba verdadero/falso.`, severity: 'rejected' });
          out[spec.key] = defs[spec.key];
        }
        break;
      }
      case 'select': {
        if (typeof v !== 'string' || !spec.options.some((o) => o.value === v)) {
          issues.push({ key: spec.key, message: `${spec.label}: opción desconocida "${String(v)}".`, severity: 'rejected' });
          out[spec.key] = defs[spec.key];
        }
        break;
      }
    }
  }
  return { params: out as P, issues };
}

export function finiteOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
