import { useStore } from '../../app/engine-hooks';
import { href } from '../../app/router';
import { progressStore } from '../../persistence/app-state';
import { COURSES, totalLessons } from '../../learning/academy';
import { LABS } from '../../simulations/registry';
import { Icon } from '../../components/Icon';
import { groupByArea } from '../../simulations/areas';

export function AcademyPage() {
  const progress = useStore(progressStore);
  const done = Object.keys(progress.lessons).filter((k) => COURSES.some((c) => c.lessons.some((l) => `${c.id}/${l.id}` === k))).length;
  return (
    <div className="page">
      <header className="page__head">
        <h1>Academia</h1>
        <p className="page__lead">Cursos cortos para entender cada tema. En cada lección lees lo esencial, predices un resultado, lo compruebas en la simulación y respondes una pregunta.</p>
        <div className="progress-line" aria-label={`${done} de ${totalLessons} lecciones completadas`}>
          <div className="progress-bar"><span style={{ width: `${(done / totalLessons) * 100}%` }} /></div>
          <span className="muted small">{done}/{totalLessons} lecciones</span>
        </div>
      </header>

      {groupByArea(COURSES, (c) => LABS.find((l) => l.model.id === c.labId)?.model.meta.area ?? '').map(({ area, items }) => (
      <section key={area.id} className="area-group" aria-labelledby={`area-${area.id}`}>
      <h2 id={`area-${area.id}`} className="area-title">{area.title}</h2>
      <div className="course-list">
        {items.map((c) => {
          const lab = LABS.find((l) => l.model.id === c.labId)!;
          const Thumb = lab.Thumbnail;
          const doneHere = c.lessons.filter((l) => progress.lessons[`${c.id}/${l.id}`]).length;
          const next = c.lessons.find((l) => !progress.lessons[`${c.id}/${l.id}`]) ?? c.lessons[0]!;
          return (
            <section key={c.id} className="course" style={{ ['--lab-accent' as string]: `var(${lab.model.meta.accent})` }} aria-labelledby={`course-${c.id}`}>
              <div className="course__media"><Thumb /></div>
              <div className="course__body">
                <header className="course__head">
                  <div>
                    <h3 id={`course-${c.id}`}>{c.title}</h3>
                    <p className="muted">{c.description}</p>
                  </div>
                  <a className="btn btn--primary" href={href({ name: 'lesson', course: c.id, lesson: next.id })}>
                    {doneHere === 0 ? 'Empezar' : doneHere === c.lessons.length ? 'Repasar' : 'Continuar'}<Icon name="arrowRight" size={16} />
                  </a>
                </header>
                <ol className="lesson-list">
                  {c.lessons.map((l, i) => {
                    const isDone = !!progress.lessons[`${c.id}/${l.id}`];
                    return (
                      <li key={l.id}>
                        <a className={`lesson-link ${isDone ? 'is-done' : ''}`} href={href({ name: 'lesson', course: c.id, lesson: l.id })}>
                          <span className="lesson-link__num">{isDone ? <Icon name="check" size={14} /> : i + 1}</span>
                          <span className="lesson-link__text"><span className="lesson-link__title">{l.title}</span><span className="lesson-link__sum">{l.summary}</span></span>
                          <span className="lesson-link__min muted small">{l.minutes} min</span>
                        </a>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </section>
          );
        })}
      </div>
      </section>
      ))}
    </div>
  );
}
