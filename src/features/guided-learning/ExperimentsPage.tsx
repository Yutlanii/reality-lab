import { useStore } from '../../app/engine-hooks';
import { href } from '../../app/router';
import { progressStore } from '../../persistence/app-state';
import { LABS } from '../../simulations/registry';
import { Icon } from '../../components/Icon';
import { formatNumber } from '../../utilities/format';

export function ExperimentsPage() {
  const progress = useStore(progressStore);
  return (
    <div className="page">
      <header className="page__head">
        <div>
          <p className="eyebrow">Aprendizaje</p>
          <h1>Experimentos guiados</h1>
          <p className="page__lead">Retos con objetivo, instrucciones, pistas opcionales y una condición de éxito que la aplicación comprueba con los resultados de la simulación.</p>
        </div>
      </header>
      <div className="exp-columns">
        {LABS.map(({ model }) => {
          const done = model.experiments.filter((e) => progress.completed[`${model.id}/${e.id}`]).length;
          return (
            <section key={model.id} className="exp-column" style={{ ['--lab-accent' as string]: `var(${model.meta.accent})` }}>
              <header className="exp-column__head">
                <span className="exp-column__bar" />
                <div>
                  <h2>{model.meta.title}</h2>
                  <p className="muted small">{done}/{model.experiments.length} completados</p>
                </div>
              </header>
              <div className="progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={model.experiments.length} aria-valuenow={done} aria-label={`Progreso en ${model.meta.title}`}>
                <span style={{ width: `${(done / model.experiments.length) * 100}%` }} />
              </div>
              <ol className="exp-list">
                {model.experiments.map((e) => {
                  const c = progress.completed[`${model.id}/${e.id}`];
                  return (
                    <li key={e.id}>
                      <a className={`exp-link ${c ? 'is-done' : ''}`} href={href({ name: 'lab', id: model.id, experiment: e.id })}>
                        <span className="exp-link__icon">{c ? <Icon name="check" size={14} /> : <Icon name="flask" size={14} />}</span>
                        <span className="exp-link__body">
                          <span className="exp-link__title">{e.title}</span>
                          <span className="exp-link__obj">{e.objective}</span>
                          {c?.bestScore !== undefined && e.scoreLabel && <span className="exp-link__score">{e.scoreLabel}: {formatNumber(c.bestScore, 4)}{e.scoreUnit ? ` ${e.scoreUnit}` : ''}</span>}
                        </span>
                        <Icon name="chevronRight" size={16} />
                      </a>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
    </div>
  );
}
