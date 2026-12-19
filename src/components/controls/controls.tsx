import { useEffect, useId, useState } from 'react';
import { paramRange, type BooleanParamSpec, type NumberParamSpec, type SelectParamSpec } from '../../simulations/core/types';
import { formatNumber } from '../../utilities/format';

/* ---------------------------------------------------------------- number */

const SLIDER_STEPS = 1000;

function toSlider(spec: NumberParamSpec, v: number): number {
  if (spec.scale === 'log') {
    const lo = Math.log10(spec.min), hi = Math.log10(spec.max);
    const s = Math.round(((Math.log10(Math.max(spec.min, v)) - lo) / (hi - lo)) * SLIDER_STEPS);
    return Math.min(SLIDER_STEPS, Math.max(0, s));
  }
  // Typed values may lie beyond the slider: the thumb then rests at the end.
  return Math.min(spec.max, Math.max(spec.min, v));
}

function fromSlider(spec: NumberParamSpec, s: number): number {
  if (spec.scale === 'log') {
    const lo = Math.log10(spec.min), hi = Math.log10(spec.max);
    const v = Math.pow(10, lo + (s / SLIDER_STEPS) * (hi - lo));
    // Round to 3 significant digits for readable values.
    return Number(v.toPrecision(3));
  }
  return s;
}

export function formatParam(spec: NumberParamSpec, v: number): string {
  if (!Number.isFinite(v)) return '';
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e6 || a < 1e-3)) return v.toExponential(Math.min(4, spec.precision ?? 3)).replace('e+', 'e');
  const fixed = v.toFixed(spec.precision ?? 2);
  // A typed value finer than the slider's precision keeps its significant digits
  // (99.9999 % c must not read 100.00).
  if (Number(fixed) !== v) return String(Number(v.toPrecision(7)));
  return fixed;
}

export function NumberControl({ spec, value, onChange, disabled }: { spec: NumberParamSpec; value: number; onChange: (v: number) => void; disabled?: boolean }) {
  const id = useId();
  const [text, setText] = useState(formatParam(spec, value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(formatParam(spec, value));
  }, [value, focused, spec]);

  const [lo, hi] = paramRange(spec);
  const clampTyped = (n: number) => Math.min(hi, Math.max(lo, n));
  const commit = () => {
    const n = Number(text.replace(',', '.').replace('−', '-').replace(/\s/g, '').replace(/[x×·]10\^?/i, 'e'));
    if (Number.isFinite(n)) onChange(clampTyped(n));
    else setText(formatParam(spec, value));
  };
  const pct = spec.scale === 'log'
    ? toSlider(spec, value) / SLIDER_STEPS
    : (value - spec.min) / (spec.max - spec.min);
  const beyond = value < spec.min || value > spec.max;
  const rangeText = spec.limits ? `Escribe cualquier valor entre ${String(Number(lo.toPrecision(6)))} y ${String(Number(hi.toPrecision(6)))}${spec.unit ? ' ' + spec.unit : ''} (también 3e4 = 3·10⁴).` : undefined;

  return (
    <div className={`ctl ctl--number ${disabled ? 'is-disabled' : ''}`}>
      <div className="ctl__row">
        <label htmlFor={`${id}-n`} className="ctl__label">
          {spec.label}
          {spec.symbol && <span className="ctl__symbol">{spec.symbol}</span>}
        </label>
        <div className="ctl__field">
          <input
            id={`${id}-n`}
            className="ctl__input"
            type="text"
            inputMode="decimal"
            value={text}
            disabled={disabled}
            onFocus={() => setFocused(true)}
            onBlur={() => { setFocused(false); commit(); }}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { commit(); (e.target as HTMLInputElement).blur(); }
              if (e.key === 'Escape') { setText(formatParam(spec, value)); (e.target as HTMLInputElement).blur(); }
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault();
                const dir = e.key === 'ArrowUp' ? 1 : -1;
                const mult = e.shiftKey ? 10 : 1;
                const next = spec.scale === 'log' ? value * Math.pow(1.1, dir * mult) : value + dir * spec.step * mult;
                onChange(clampTyped(Number(next.toPrecision(10))));
              }
            }}
            title={rangeText}
            aria-describedby={[spec.description ? `${id}-d` : '', beyond ? `${id}-r` : ''].filter(Boolean).join(' ') || undefined}
          />
          {spec.unit && <span className="ctl__unit">{spec.unit}</span>}
        </div>
      </div>
      <input
        className="slider"
        type="range"
        aria-label={`${spec.label}${spec.unit ? ` (${spec.unit})` : ''}`}
        aria-valuetext={`${formatNumber(value, 4)} ${spec.unit ?? ''}`}
        min={spec.scale === 'log' ? 0 : spec.min}
        max={spec.scale === 'log' ? SLIDER_STEPS : spec.max}
        step={spec.scale === 'log' ? 1 : spec.step}
        value={toSlider(spec, value)}
        disabled={disabled}
        style={{ ['--pct' as string]: `${Math.max(0, Math.min(1, pct)) * 100}%` }}
        onChange={(e) => onChange(fromSlider(spec, Number(e.target.value)))}
      />
      {beyond && <p id={`${id}-r`} className="ctl__help ctl__help--beyond">Valor fuera de la escala del deslizador (escrito a mano).</p>}
      {spec.description && <p id={`${id}-d`} className="ctl__help">{spec.description}</p>}
    </div>
  );
}

/* ---------------------------------------------------------------- boolean */

export function ToggleControl({ spec, value, onChange }: { spec: Pick<BooleanParamSpec, 'label' | 'description'>; value: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="ctl ctl--toggle">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={value}
        className={`switch ${value ? 'is-on' : ''}`}
        onClick={() => onChange(!value)}
        aria-describedby={spec.description ? `${id}-d` : undefined}
      >
        <span className="switch__track"><span className="switch__thumb" /></span>
        <span className="switch__label">{spec.label}</span>
      </button>
      {spec.description && <p id={`${id}-d`} className="ctl__help">{spec.description}</p>}
    </div>
  );
}

/* ---------------------------------------------------------------- select */

export function SelectControl({ spec, value, onChange }: { spec: SelectParamSpec; value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="ctl ctl--select">
      <label htmlFor={id} className="ctl__label">{spec.label}</label>
      <div className="select">
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          {spec.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      {spec.description && <p className="ctl__help">{spec.description}</p>}
    </div>
  );
}

/* ---------------------------------------------------------------- segmented */

export function Segmented<T extends string>({ options, value, onChange, label, size = 'md' }: { options: { value: T; label: string; title?: string }[]; value: T; onChange: (v: T) => void; label: string; size?: 'sm' | 'md' }) {
  return (
    <div className={`segmented segmented--${size}`} role="radiogroup" aria-label={label}
      onKeyDown={(e) => {
        const i = options.findIndex((o) => o.value === value);
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); onChange(options[(i + 1) % options.length]!.value); }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); onChange(options[(i - 1 + options.length) % options.length]!.value); }
      }}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1}
          className={`segmented__item ${o.value === value ? 'is-active' : ''}`} onClick={() => onChange(o.value)} title={o.title}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
