import { useStore } from '../../app/engine-hooks';
import { progressStore } from '../../persistence/app-state';
import { LABS } from '../../simulations/registry';
import { Icon } from '../../components/Icon';
import { LabCard } from './LabCard';
import { groupByArea } from '../../simulations/areas';

export function LibraryPage() {
  const progress = useStore(progressStore);
  const favs = LABS.filter((l) => progress.favorites.includes(l.model.id));
  return (
    <div className="page">
      <header className="page__head">
        <h1>Laboratorio</h1>
        <p className="page__lead">Experimenta libremente: cambia las condiciones, lanza, compara y mira las gráficas. Cada laboratorio tiene retos que se comprueban solos.</p>
      </header>
      {groupByArea(LABS, (l) => l.model.meta.area).map(({ area, items }) => (
        <section key={area.id} className="area-group" aria-labelledby={`area-${area.id}`}>
          <h2 id={`area-${area.id}`} className="area-title">{area.title}<span className="area-title__count">{items.length}</span></h2>
          <div className="lab-grid">
            {items.map((l) => <LabCard key={l.model.id} lab={l} />)}
          </div>
        </section>
      ))}
      {favs.length > 0 && <p className="muted small library-note"><Icon name="star" size={13} /> Favoritos: {favs.map((f) => f.model.meta.title).join(', ')}</p>}
    </div>
  );
}
