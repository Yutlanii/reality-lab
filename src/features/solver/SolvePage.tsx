import { useStore } from '../../app/engine-hooks';
import { href } from '../../app/router';
import { progressStore } from '../../persistence/app-state';
import { PROBLEMS, TOPICS } from '../../learning/problems';
import { LABS } from '../../simulations/registry';
import { Icon } from '../../components/Icon';
import { areaOf, groupByArea } from '../../simulations/areas';

export function SolvePage({ topic }: { topic?: string }) {
  const progress = useStore(progressStore);
  const areaTitle = (id: string) => LABS.find((l) => l.model.id === id)?.model.meta.area ?? '';
  const topics = TOPICS.filter((t) => !topic || t.id === topic || areaOf(areaTitle(t.id)).id === topic);
  const activeArea = topic ? (TOPICS.some((t) => t.id === topic) ? areaOf(areaTitle(topic)).id : topic) : null;
  const areas = groupByArea(TOPICS, (t) => areaTitle(t.id));
  return (
    <div className="page">
      <header className="page__head">
        <h1>Resolver</h1>
        <p className="page__lead">Elige el tipo de problema, escribe los datos de tu enunciado y obtén la solución paso a paso. Después compruébala con la simulación.</p>
        <div className="chip-row" role="group" aria-label="Filtrar por tema">
          <a className={`chip ${!topic ? 'is-active' : ''}`} href={href({ name: 'solve' })} aria-current={!topic ? 'page' : undefined}>Todos</a>
          {areas.map(({ area }) => (
            <a key={area.id} className={`chip ${activeArea === area.id ? 'is-active' : ''}`} href={href({ name: 'solve', topic: area.id })} aria-current={activeArea === area.id ? 'page' : undefined}>{area.title}</a>
          ))}
        </div>
      </header>
      {groupByArea(topics, (t) => areaTitle(t.id)).map(({ area, items }) => (
        <section key={area.id} className="area-group" aria-labelledby={`area-${area.id}`}>
          <h2 id={`area-${area.id}`} className="area-title">{area.title}</h2>
          {items.map((t) => {
        const lab = LABS.find((l) => l.model.id === t.id)!;
        return (
          <section key={t.id} className="section" style={{ ['--lab-accent' as string]: `var(${lab.model.meta.accent})` }}>
            <h3 className="section__title">{t.title}</h3>
            <div className="problem-grid">
              {PROBLEMS.filter((p) => p.topic === t.id).map((p) => (
                <a key={p.id} className="problem-card" href={href({ name: 'problem', id: p.id })}>
                  <span className="problem-card__title">{p.title}</span>
                  <span className="problem-card__summary">{p.summary}</span>
                  <span className="problem-card__foot">
                    {progress.solved[p.id] ? <span className="badge badge--ok"><Icon name="check" size={11} />Resuelto</span> : <span />}
                    <Icon name="arrowRight" size={16} />
                  </span>
                </a>
              ))}
            </div>
          </section>
        );
          })}
        </section>
      ))}
    </div>
  );
}
