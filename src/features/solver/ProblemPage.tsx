import { useEffect, useMemo, useState } from 'react';
import { href } from '../../app/router';
import { recordSolved, setResume } from '../../persistence/app-state';
import { defaultValues, getProblem, sanitizeValues, type Problem, type ProblemInput, type V, type Verification } from '../../learning/problems';
import { getLab } from '../../simulations/registry';
import { SimulationEngine } from '../../simulations/core/engine';
import { Tex } from '../../components/scientific/Tex';
import { Icon } from '../../components/Icon';
import { formatNumber } from '../../utilities/format';
import { LiveScene } from '../experiment-workspace/LiveScene';

export function ProblemPage({ id }: { id: string }) {
  const problem = getProblem(id);
  if (!problem) {
    return (
      <div className="page page--narrow">
        <h1>Problema no encontrado</h1>
        <p><a className="link" href={href({ name: 'solve' })}>Volver a Resolver</a></p>
      </div>
    );
  }
  return <ProblemView problem={problem} />;
}

function ProblemView({ problem }: { problem: Problem }) {
  const [values, setValues] = useState<V>(() => defaultValues(problem));
  const solution = useMemo(() => problem.solve(values), [problem, values]);
  const [verification, setVerification] = useState<{ for: V; v: Verification | null } | null>(null);
  const [showSim, setShowSim] = useState(false);
  const lab = getLab(problem.topic)!;
  const statement = problem.statement(values);
  const fresh = verification && verification.for === values ? verification.v : null;

  useEffect(() => { setResume(href({ name: 'problem', id: problem.id }), problem.title); }, [problem]);

  const set = (key: string, n: number) => setValues((v) => sanitizeValues(problem, { ...v, [key]: n }));
  const applyPreset = (vals: Partial<V>) => setValues((v) => sanitizeValues(problem, { ...v, ...vals }));

  const verify = () => {
    let v: Verification | null = null;
    try { v = problem.verify ? problem.verify(values, solution) : null; } catch { v = null; }
    setVerification({ for: values, v });
    recordSolved(problem.id);
  };

  const simParams = useMemo(() => problem.sim(values, solution), [problem, values, solution]);
  const engine = useMemo(() => (showSim ? new SimulationEngine(lab.model, { ...lab.model.defaults, ...simParams }) : null), [showSim, lab, simParams]);
  const labHref = href({ name: 'lab', id: lab.model.id, params: JSON.stringify(simParams) });

  return (
    <div className="page problem-page" style={{ ['--lab-accent' as string]: `var(${lab.model.meta.accent})` }}>
      <nav className="crumbs" aria-label="Ruta">
        <a href={href({ name: 'solve' })}>Resolver</a><Icon name="chevronRight" size={14} />
        <a href={href({ name: 'solve', topic: problem.topic })}>{lab.model.meta.shortTitle}</a>
      </nav>
      <header className="page__head">
        <h1>{problem.title}</h1>
      </header>

      <div className="problem-layout">
        <section className="problem-data card" aria-labelledby="data-title">
          <h2 id="data-title" className="card__title">Tus datos</h2>
          {problem.presets && (
            <div className="chip-row" role="group" aria-label="Valores típicos">
              {problem.presets.map((p) => <button key={p.label} type="button" className="chip" onClick={() => applyPreset(p.values)}>{p.label}</button>)}
            </div>
          )}
          <div className="problem-inputs">
            {problem.inputs.map((i) => <ValueInput key={i.key} input={i} value={values[i.key as keyof V]} onChange={(n) => set(i.key, n)} />)}
          </div>
          <div className="statement">
            <span className="statement__label">Enunciado</span>
            <p>{statement}</p>
          </div>
        </section>

        <section className="problem-solution" aria-labelledby="sol-title">
          <h2 id="sol-title" className="sr-only">Solución</h2>
          {solution.impossible && (
            <div className="callout callout--warn" role="status"><Icon name="warning" size={18} /><p>{solution.impossible}</p></div>
          )}
          <div className="results">
            {solution.results.map((r) => {
              const sim = fresh?.values[r.id];
              const has = sim !== undefined;
              const rel = has && Number.isFinite(sim) ? Math.abs(sim - r.value) / Math.max(Math.abs(r.value), 1e-12) : NaN;
              const ok = has && Number.isFinite(sim) && rel < 0.01;
              return (
                <div key={r.id} className="result">
                  <span className="result__label">{r.label}</span>
                  <span className="result__value"><Tex tex={r.symbol} /> = {formatNumber(r.value, r.sig ?? 4)} <span className="result__unit">{r.unit}</span></span>
                  {has && (
                    <span className={`result__check ${ok ? 'is-ok' : 'is-ko'}`}>
                      <Icon name={ok ? 'checkCircle' : 'warning'} size={14} />
                      {Number.isFinite(sim) ? `Simulación: ${formatNumber(sim, 4)} ${r.unit}${ok ? ` (${(rel * 100).toFixed(rel < 0.001 ? 3 : 2)} %)` : ''}` : 'La simulación no lo confirma'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="problem-actions">
            {problem.verify && <button type="button" className="btn btn--primary" onClick={verify}><Icon name="checkCircle" size={16} />Comprobar con la simulación</button>}
            <button type="button" className="btn" onClick={() => setShowSim((s) => !s)} aria-expanded={showSim}><Icon name="play" size={16} />{showSim ? 'Ocultar simulación' : 'Verlo en movimiento'}</button>
            <a className="btn btn--ghost" href={labHref}><Icon name="flask" size={16} />Abrir en el laboratorio</a>
          </div>
          {fresh && <p className="muted small verify-note">{fresh.how}</p>}
          {verification && verification.for === values && !fresh && <p className="muted small verify-note">Con estos datos no hay nada que comprobar en la simulación.</p>}

          {engine && <LiveScene engine={engine} lab={lab} className="problem-sim" />}

          <ol className="steps">
            {solution.steps.map((s, i) => (
              <li key={i} className="step">
                <span className="step__num">{i + 1}</span>
                <div className="step__body">
                  <h3 className="step__title">{s.title}</h3>
                  <div className="step__tex"><Tex tex={s.tex} display /></div>
                  {s.note && <p className="step__note">{s.note}</p>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

function ValueInput({ input, value, onChange }: { input: ProblemInput; value: number; onChange: (n: number) => void }) {
  const show = (n: number) => (Math.abs(n) >= 1e6 ? n.toExponential(3).replace(/\.?0+e/, 'e').replace('e+', 'e') : String(Number(n.toPrecision(6))));
  const [text, setText] = useState(show(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(show(value)); }, [value, focused]);
  const parse = (t: string) => Number(t.replace(',', '.').replace(/\s/g, '').replace(/[x×]10\^?/i, 'e'));
  const n = parse(text);
  const invalid = text.trim() === '' || !Number.isFinite(n);
  const out = !invalid && (n < input.min || n > input.max);
  return (
    <label className="value-input">
      <span className="value-input__label"><Tex tex={input.symbol} /> {input.label}</span>
      <span className="value-input__field">
        <input className={`input ${invalid || out ? 'is-invalid' : ''}`} inputMode="decimal" value={text} aria-invalid={invalid || out}
          onFocus={() => setFocused(true)}
          onBlur={() => { setFocused(false); setText(show(value)); }}
          onChange={(e) => { setText(e.target.value); const v = parse(e.target.value); if (e.target.value.trim() !== '' && Number.isFinite(v)) onChange(v); }} />
        <span className="value-input__unit">{input.unit}</span>
      </span>
      {out && <span className="value-input__hint">Entre {formatNumber(input.min, 3)} y {formatNumber(input.max, 3)} {input.unit}</span>}
    </label>
  );
}
