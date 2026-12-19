import { useState } from 'react';
import type { ExperimentCheck, GuidedExperiment } from '../../simulations/core/types';
import { Icon } from '../../components/Icon';
import { formatNumber } from '../../utilities/format';

interface Props {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  experiment: GuidedExperiment<any, any>;
  check: ExperimentCheck;
  bestScore?: number;
  completedBefore: boolean;
  onRestart: () => void;
  onExit: () => void;
  collapsed: boolean;
  onToggle: () => void;
}

/** Floating card that guides a deterministic experiment inside the workspace. */
export function ExperimentCard({ experiment, check, bestScore, completedBefore, onRestart, onExit, collapsed, onToggle }: Props) {
  const [hints, setHints] = useState(0);
  const done = check.done;
  return (
    <aside className={`exp-card ${done ? 'is-done' : ''} ${collapsed ? 'is-collapsed' : ''}`} aria-label={`Experimento guiado: ${experiment.title}`}>
      <header className="exp-card__head">
        <span className="exp-card__kicker"><Icon name="flask" size={14} />Experimento guiado</span>
        <button type="button" className="icon-btn icon-btn--sm" onClick={onToggle} aria-expanded={!collapsed} aria-label={collapsed ? 'Expandir experimento' : 'Contraer experimento'}>
          <Icon name={collapsed ? 'chevronDown' : 'minus'} size={14} />
        </button>
        <button type="button" className="icon-btn icon-btn--sm" onClick={onExit} aria-label="Salir del experimento"><Icon name="x" size={14} /></button>
      </header>
      <h3 className="exp-card__title">{experiment.title}</h3>
      {!collapsed && (
        <>
          <p className="exp-card__objective">{experiment.objective}</p>
          {!done && (
            <ol className="exp-card__steps">
              {experiment.instructions.map((s, i) => <li key={i}>{s}</li>)}
            </ol>
          )}
          <div className={`exp-card__status ${done ? 'exp-card__status--done' : ''}`} role="status" aria-live="polite">
            <Icon name={done ? 'checkCircle' : 'target'} size={16} />
            <span>{done ? '¡Conseguido!' : check.progress ?? 'En curso…'}</span>
          </div>
          {done && check.score !== undefined && experiment.scoreLabel && (
            <p className="exp-card__score">{experiment.scoreLabel}: <strong>{formatNumber(check.score, 4)}{experiment.scoreUnit ? ` ${experiment.scoreUnit}` : ''}</strong>
              {bestScore !== undefined && <span className="muted"> · mejor: {formatNumber(bestScore, 4)}{experiment.scoreUnit ? ` ${experiment.scoreUnit}` : ''}</span>}
            </p>
          )}
          {done ? (
            <div className="exp-card__explain">
              <h4><Icon name="bulb" size={15} />Por qué ocurre</h4>
              <p>{experiment.explanation}</p>
            </div>
          ) : (
            experiment.hints.length > 0 && (
              <div className="exp-card__hints">
                {experiment.hints.slice(0, hints).map((h, i) => <p key={i} className="hint"><Icon name="bulb" size={14} />{h}</p>)}
                {hints < experiment.hints.length && (
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setHints((n) => n + 1)}>Ver pista ({hints + 1}/{experiment.hints.length})</button>
                )}
              </div>
            )
          )}
          <footer className="exp-card__foot">
            {completedBefore && !done && <span className="badge badge--ok"><Icon name="check" size={12} />Completado antes</span>}
            <button type="button" className="btn btn--sm btn--ghost" onClick={() => { setHints(0); onRestart(); }}><Icon name="reset" size={14} />Configuración inicial</button>
          </footer>
        </>
      )}
    </aside>
  );
}
