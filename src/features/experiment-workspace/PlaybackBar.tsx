import type { SimulationEngine } from '../../simulations/core/engine';
import type { LabDefinition } from '../../simulations/view-types';
import { Icon } from '../../components/Icon';
import { formatNumber } from '../../utilities/format';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEngine = SimulationEngine<any, any>;

export const SPEED_FACTORS = [0.1, 0.25, 0.5, 1, 2, 4, 8, 16];

export function PlaybackBar({ engine, lab, expert = false }: { engine: AnyEngine; lab: LabDefinition; expert?: boolean }) {
  const disabledReason = lab.playbackDisabled?.(engine.params) ?? null;
  const base = engine.model.defaultSpeed(engine.params);
  const factor = engine.speed / base;
  const idx = SPEED_FACTORS.reduce((best, f, i) => (Math.abs(Math.log(f / factor)) < Math.abs(Math.log(SPEED_FACTORS[best]! / factor)) ? i : best), 3);
  const running = engine.isRunning;
  const finished = engine.phase === 'finished';
  const quantum = engine.model.stepQuantum(engine.params);

  return (
    <div className="playback" role="toolbar" aria-label="Controles de reproducción" data-tour="playback">
      <button type="button" className="playback__main" onClick={() => engine.toggle()} disabled={!!disabledReason}
        aria-label={running ? 'Pausar (Espacio)' : finished ? 'Repetir (Espacio)' : 'Reproducir (Espacio)'} title={disabledReason ?? (running ? 'Pausar (Espacio)' : 'Reproducir (Espacio)')}>
        <Icon name={running ? 'pause' : finished ? 'reset' : 'play'} size={20} />
      </button>
      {expert && <button type="button" className="icon-btn" onClick={() => engine.stepOnce()} disabled={finished || !!disabledReason}
        aria-label={`Avanzar un paso: ${formatNumber(quantum, 3)} s simulados`} title={`Avanzar Δt = ${formatNumber(quantum, 3)} s (${engine.stepsPerQuantum} pasos de integración) · tecla .`}>
        <Icon name="step" />
      </button>}
      <button type="button" className="icon-btn" onClick={() => engine.reset()} aria-label="Reiniciar (R)" title="Reiniciar (R)">
        <Icon name="reset" />
      </button>
      <span className="playback__sep" />
      <label className="playback__speed">
        <Icon name="speed" size={16} />
        <span className="sr-only">Velocidad de simulación</span>
        <select value={idx} onChange={(e) => engine.setSpeed(base * SPEED_FACTORS[Number(e.target.value)]!)} aria-label="Velocidad de simulación">
          {SPEED_FACTORS.map((f, i) => <option key={f} value={i}>{f}×</option>)}
        </select>
      </label>
      {expert && <span className="playback__caption" title="Tiempo simulado por segundo real">{lab.describeSpeed ? lab.describeSpeed(engine.speed) : `${formatNumber(engine.speed, 3)}×`}</span>}
      <span className="playback__sep" />
      {expert && <button type="button" className="icon-btn" onClick={() => engine.pinRun()} disabled={engine.recorder.length < 2}
        aria-label="Fijar ejecución para comparar" title="Fijar ejecución para comparar">
        <Icon name="pin" />
      </button>}
      <button type="button" className="icon-btn" onClick={() => engine.clearRuns()} disabled={engine.runs.length === 0}
        aria-label="Borrar lanzamientos anteriores" title="Borrar lanzamientos anteriores">
        <Icon name="eraser" />
      </button>
      {disabledReason && <span className={`playback__status playback__status--${engine.error ? 'error' : engine.phase}`}>
        <span className="status-dot" aria-hidden="true" />
        {disabledReason ?? (engine.error ? 'Error numérico' : running ? (engine.lagging ? 'En marcha · el equipo no alcanza la velocidad pedida' : 'En marcha') : finished ? 'Terminada' : engine.stepCount > 0 ? 'En pausa' : 'Lista')}
      </span>}
    </div>
  );
}
