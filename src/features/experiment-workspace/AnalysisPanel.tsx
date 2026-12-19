import { useMemo, useState } from 'react';
import type { SimulationEngine } from '../../simulations/core/engine';
import { levelVisible, type ExperienceLevel, type GuidedExperiment, type Measurement } from '../../simulations/core/types';
import { useEngineFrames, useStore } from '../../app/engine-hooks';
import { EngineChart, ProfileChartView, runColor } from '../../components/graphs/EngineChart';
import { Tex } from '../../components/scientific/Tex';
import { Icon } from '../../components/Icon';
import { progressStore, recordAnswer } from '../../persistence/app-state';
import { color } from '../../rendering/theme';
import { formatNumber } from '../../utilities/format';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEngine = SimulationEngine<any, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyExperiment = GuidedExperiment<any, any>;

export function fmtMeasurement(m: Pick<Measurement, 'value' | 'precision'>): string {
  const v = m.value;
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  const a = Math.abs(v);
  if (a !== 0 && (a >= 1e6 || a < Math.pow(10, -(m.precision ?? 2)) * 0.5)) return formatNumber(v, Math.max(3, (m.precision ?? 2) + 1));
  return v.toFixed(m.precision ?? 2).replace(/^-/, '−');
}

/* ---------------------------------------------------------------- charts */

export function ChartsTab({ engine, level }: { engine: AnyEngine; level: ExperienceLevel }) {
  const { model } = engine;
  const charts = model.charts.filter((c) => levelVisible(c.level, level));
  const frame = useEngineFrames(engine, model.liveProfiles ? 6 : 0.0001);
  const liveKey = model.liveProfiles ? frame : 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const profiles = useMemo(() => (model.profiles ? model.profiles(engine.params, engine.state) : []), [model, engine.params, engine.state, liveKey]);
  const visibleProfiles = profiles.filter((c) => levelVisible(c.level, level));
  const all = [...charts.map((c) => ({ id: c.id, title: c.title, kind: 'series' as const })), ...visibleProfiles.map((c) => ({ id: c.id, title: c.title, kind: 'profile' as const }))];
  const [selected, setSelected] = useState<string[]>(() => {
    const preferred = (model.defaultCharts ?? []).filter((id) => all.some((c) => c.id === id));
    return preferred.length ? preferred : all.slice(0, 2).map((c) => c.id);
  });
  const [showRuns, setShowRuns] = useState(true);
  const sel = selected.filter((id) => all.some((c) => c.id === id));
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id].slice(-2)));

  if (all.length === 0) {
    return (
      <div className="charts-tab">
        <p className="muted empty-note">Este laboratorio no tiene gráficas en función del tiempo: sus resultados están abajo.</p>
      </div>
    );
  }
  return (
    <div className="charts-tab">
      <div className="chip-row" role="group" aria-label="Gráficas visibles">
        {all.map((c) => (
          <button key={c.id} type="button" className={`chip ${sel.includes(c.id) ? 'is-active' : ''}`} aria-pressed={sel.includes(c.id)} onClick={() => toggle(c.id)}>
            {c.kind === 'profile' && <Icon name="layers" size={13} />}{c.title}
          </button>
        ))}
        <span className="chip-row__spacer" />
        <label className="check">
          <input type="checkbox" checked={showRuns} onChange={(e) => setShowRuns(e.target.checked)} />
          Comparar lanzamientos
        </label>
      </div>
      {sel.length === 0 && <p className="muted empty-note">Selecciona una o más gráficas.</p>}
      <div className="chart-stack">
        {sel.map((id) => {
          const spec = charts.find((c) => c.id === id);
          if (spec) return <EngineChart key={id} engine={engine} spec={spec} showRuns={showRuns} />;
          const prof = visibleProfiles.find((c) => c.id === id);
          return prof ? <ProfileChartView key={id} chart={prof} /> : null;
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- measurements */

export function MeasureTab({ engine, level }: { engine: AnyEngine; level: ExperienceLevel }) {
  useEngineFrames(engine, 10);
  const ms = engine.model.measurements(engine.state, engine.params).filter((m) => levelVisible(m.level, level));
  const groups: { kind: Measurement['kind']; title: string; hint: string }[] = [
    { kind: 'live', title: 'En vivo', hint: 'Estado actual de la simulación' },
    { kind: 'result', title: 'Resultados medidos', hint: 'Obtenidos de la integración numérica' },
    { kind: 'predicted', title: 'Predicción', hint: 'Calculado a partir de los parámetros (analítico o integrado por adelantado)' },
  ];
  const labels = engine.model.summaryLabels ?? {};
  const keys = Object.keys(labels);
  return (
    <div className="measure-tab">
      <div className="measure-grid">
        {groups.map((g) => {
          const items = ms.filter((m) => m.kind === g.kind);
          if (items.length === 0) return null;
          return (
            <section key={g.kind} className="measure-group">
              <h3 title={g.hint}>{g.title}</h3>
              <dl className="readouts">
                {items.map((m) => (
                  <div key={m.id} className="readout" title={m.note}>
                    <dt>{m.label}{m.symbol && <span className="readout__sym">{m.symbol}</span>}</dt>
                    <dd><span className="readout__val">{fmtMeasurement(m)}</span>{m.unit && <span className="readout__unit">{m.unit}</span>}</dd>
                    {m.note && <span className="readout__note">{m.note}</span>}
                  </div>
                ))}
              </dl>
            </section>
          );
        })}
      </div>
      <section className="runs">
        <h3>Lanzamientos guardados <span className="muted">({engine.runs.length}/6)</span></h3>
        {engine.runs.length === 0 ? (
          <p className="muted">Cada vez que una simulación termina se guarda aquí para que puedas compararla con la siguiente.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th scope="col">Ejecución</th><th scope="col">Parámetros clave</th>{keys.map((k) => <th key={k} scope="col">{labels[k]!.label}{labels[k]!.unit ? ` (${labels[k]!.unit})` : ''}</th>)}<th scope="col"><span className="sr-only">Acciones</span></th></tr>
              </thead>
              <tbody>
                {engine.runs.map((r) => (
                  <tr key={r.id}>
                    <td><span className="swatch" style={{ background: color(runColor(r.id)) }} />{r.label}{!r.finished && <span className="muted"> (en curso)</span>}</td>
                    <td className="runs__params">{keyParams(engine, r.params)}</td>
                    {keys.map((k) => <td key={k} className="num">{formatNumber(r.summary[k], 5)}</td>)}
                    <td><button type="button" className="icon-btn icon-btn--sm" onClick={() => engine.removeRun(r.id)} aria-label={`Quitar ${r.label}`}><Icon name="x" size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function keyParams(engine: AnyEngine, params: Record<string, unknown>): string {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const inactive = new Set(engine.model.inactiveParams?.(params as any) ?? []);
  const specs = engine.model.params.filter((s) => s.kind !== 'boolean' && s.level === 'explore' && s.resets !== false && !inactive.has(s.key)).slice(0, 4);
  return specs.map((s) => {
    const v = params[s.key];
    if (s.kind === 'number') return `${s.symbol ?? s.label} ${formatNumber(v as number, 4)}${s.unit ? ' ' + s.unit : ''}`;
    if (s.kind === 'select') return s.options.find((o) => o.value === v)?.label.split(' · ')[0]!.replace(/\s*\(.*\)\s*$/, '') ?? String(v);
    return '';
  }).filter(Boolean).join(' · ');
}

/* ---------------------------------------------------------------- equations */

export function EquationsTab({ engine, level }: { engine: AnyEngine; level: ExperienceLevel }) {
  useEngineFrames(engine, 4);
  const { learning } = engine.model;
  return (
    <div className="equations-tab">
      <div className="eq-list">
        {learning.equations.filter((e) => levelVisible(e.level, level)).map((eq) => {
          const live = eq.live?.(engine.params, engine.state) ?? null;
          return (
            <article key={eq.id} className="eq">
              <h3 className="eq__title">{eq.title}</h3>
              <Tex tex={eq.tex} display />
              {eq.description && <p className="eq__desc">{eq.description}</p>}
              {live && (
                <div className="eq__live">
                  <span className="eq__live-label">Con tus valores</span>
                  <Tex tex={live} />
                </div>
              )}
            </article>
          );
        })}
      </div>
      <aside className="vars">
        <h3>Variables y unidades</h3>
        <table className="table table--compact">
          <tbody>
            {learning.variables.map((v) => (
              <tr key={v.symbol}><td><Tex tex={v.symbol} /></td><td>{v.meaning}</td><td className="muted">{v.unit}</td></tr>
            ))}
          </tbody>
        </table>
      </aside>
    </div>
  );
}

/* ---------------------------------------------------------------- guided list */

export function GuidedTab({ engine, active, onStart }: { engine: AnyEngine; active: AnyExperiment | null; onStart: (e: AnyExperiment) => void }) {
  const progress = useStore(progressStore);
  return (
    <div className="guided-tab">
      {engine.model.experiments.map((e, i) => {
        const done = progress.completed[`${engine.model.id}/${e.id}`];
        const isActive = active?.id === e.id;
        return (
          <article key={e.id} className={`guided-item ${isActive ? 'is-active' : ''}`}>
            <span className={`guided-item__num ${done ? 'is-done' : ''}`}>{done ? <Icon name="check" size={14} /> : i + 1}</span>
            <div className="guided-item__body">
              <h3>{e.title}</h3>
              <p>{e.objective}</p>
              {done?.bestScore !== undefined && e.scoreLabel && <p className="muted small">{e.scoreLabel}: {formatNumber(done.bestScore, 4)}{e.scoreUnit ? ` ${e.scoreUnit}` : ''}</p>}
            </div>
            <button type="button" className={`btn btn--sm ${isActive ? '' : 'btn--primary'}`} onClick={() => onStart(e)} disabled={isActive}>
              {isActive ? 'En curso' : done ? 'Repetir' : 'Empezar'}
            </button>
          </article>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- concepts & questions */

export function ConceptsTab({ engine }: { engine: AnyEngine }) {
  const { learning, id } = engine.model;
  const progress = useStore(progressStore);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  return (
    <div className="concepts-tab">
      <div>
        <p className="lead">{learning.intro}</p>
        <div className="concept-grid">
          {learning.concepts.map((c) => (
            <article key={c.title} className="concept"><h3>{c.title}</h3><p>{c.body}</p></article>
          ))}
        </div>
      </div>
      <section className="quiz" aria-label="Preguntas conceptuales">
        <h3>Comprueba tu intuición</h3>
        {learning.questions.map((q) => {
          const a = answers[q.id];
          const answered = a !== undefined;
          const ok = a === q.correct;
          return (
            <fieldset key={q.id} className="question">
              <legend>{q.prompt}{progress.questions[`${id}/${q.id}`] && <span className="badge badge--ok"><Icon name="check" size={11} />acertada</span>}</legend>
              <div className="question__options">
                {q.options.map((o, i) => (
                  <button key={i} type="button" className={`option ${answered && i === q.correct ? 'is-correct' : ''} ${answered && i === a && !ok ? 'is-wrong' : ''}`}
                    aria-pressed={a === i}
                    onClick={() => { setAnswers((s) => ({ ...s, [q.id]: i })); recordAnswer(id, q.id, i === q.correct); }}>
                    {answered && i === q.correct && <Icon name="check" size={14} />}{answered && i === a && !ok && <Icon name="x" size={14} />}{o}
                  </button>
                ))}
              </div>
              {answered && <p className={`question__feedback ${ok ? 'is-ok' : 'is-ko'}`} role="status">{ok ? 'Correcto. ' : 'No exactamente. '}{q.feedback}</p>}
            </fieldset>
          );
        })}
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- model & diagnostics */

export function ModelTab({ engine, level }: { engine: AnyEngine; level: ExperienceLevel }) {
  const { learning, meta } = engine.model;
  return (
    <div className="model-tab">
      <section>
        <h3>Qué simula</h3>
        <p>{level === 'explore' ? learning.intro : meta.summary}</p>
        <h4>Objetivos</h4>
        <ul className="bullets">{meta.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
      </section>
      <section>
        <h3>Suposiciones</h3>
        <ul className="bullets">{learning.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
        <h3>Limitaciones</h3>
        <ul className="bullets">{learning.limitations.map((a) => <li key={a}>{a}</li>)}</ul>
      </section>
      {level !== 'explore' && (
        <section>
          <h3>Método numérico</h3>
          {learning.numerics.map((n) => <div key={n.title} className="numeric-note"><h4>{n.title}</h4><p>{n.body}</p></div>)}
        </section>
      )}
    </div>
  );
}

export function DiagnosticsTab({ engine }: { engine: AnyEngine }) {
  useEngineFrames(engine, 4);
  const diags = engine.model.diagnostics(engine.state, engine.params);
  const rows: [string, string][] = [
    ['Paso de integración Δt', `${formatNumber(engine.dt, 4)} s`],
    ['Velocidad de simulación', `${formatNumber(engine.speed, 4)} s simulados / s real`],
    ['Pasos integrados', String(engine.stepCount)],
    ['Tiempo simulado', `${formatNumber(engine.time, 6)} s`],
    ['Muestras registradas', `${engine.recorder.length} (1 cada ${engine.recorder.interval} pasos)`],
    ['Estado', engine.error ?? (engine.lagging ? 'Retrasado: se limitan los pasos por fotograma' : engine.phase)],
  ];
  return (
    <div className="diag-tab">
      <ul className="diag-list">
        {diags.map((d) => (
          <li key={d.id} className={`diag diag--${d.level}`}>
            <Icon name={d.level === 'info' ? 'info' : 'warning'} size={16} />
            <span className="diag__level">{d.level === 'info' ? 'Info' : d.level === 'warning' ? 'Aviso' : 'Crítico'}</span>
            <span>{d.message}</span>
          </li>
        ))}
        {engine.error && <li className="diag diag--critical"><Icon name="warning" size={16} /><span className="diag__level">Error</span><span>{engine.error}</span></li>}
      </ul>
      <table className="table table--compact diag-table">
        <tbody>{rows.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td className="num">{v}</td></tr>)}</tbody>
      </table>
    </div>
  );
}
