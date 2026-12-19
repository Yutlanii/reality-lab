import { useStore } from '../../app/engine-hooks';
import { href } from '../../app/router';
import { progressStore, toggleFavorite } from '../../persistence/app-state';
import type { LabDefinition } from '../../simulations/view-types';
import { Icon } from '../../components/Icon';

export function LabCard({ lab, compact = false }: { lab: LabDefinition; compact?: boolean }) {
  const { model, Thumbnail } = lab;
  const progress = useStore(progressStore);
  const fav = progress.favorites.includes(model.id);
  const done = model.experiments.filter((e) => progress.completed[`${model.id}/${e.id}`]).length;
  return (
    <article className={`lab-card ${compact ? 'lab-card--compact' : ''}`} style={{ ['--lab-accent' as string]: `var(${model.meta.accent})` }}>
      <a className="lab-card__link" href={href({ name: 'lab', id: model.id })} aria-label={`Abrir ${model.meta.title}`}>
        <div className="lab-card__media"><Thumbnail /></div>
        <div className="lab-card__body">
          <span className="lab-card__area">{model.meta.area}</span>
          <h3 className="lab-card__title">{model.meta.title}</h3>
          {!compact && <p className="lab-card__summary">{model.meta.summary}</p>}
          <ul className="lab-card__meta" aria-label="Características">
            <li title="Dificultad"><Icon name="layers" size={13} />{model.meta.difficulty}</li>
            <li title="Duración estimada de un experimento"><Icon name="stopwatch" size={13} />{model.meta.durationMin} min</li>
            {lab.Scene3D && <li title="Tiene vista 3D"><Icon name="cube" size={13} />2D y 3D</li>}
            <li title="Retos conseguidos"><Icon name="flask" size={13} />{done}/{model.experiments.length} retos</li>
          </ul>
        </div>
      </a>
      <button type="button" className={`lab-card__fav icon-btn icon-btn--glass ${fav ? 'is-fav' : ''}`} onClick={() => toggleFavorite(model.id)} aria-pressed={fav} aria-label={fav ? `Quitar ${model.meta.title} de favoritos` : `Añadir ${model.meta.title} a favoritos`}>
        <Icon name="star" size={16} />
      </button>
    </article>
  );
}
