import { useStore } from '../../app/engine-hooks';
import { href } from '../../app/router';
import { progressStore, settingsStore, type Goal } from '../../persistence/app-state';
import { COURSES, totalLessons } from '../../learning/academy';
import { PROBLEMS, TOPICS } from '../../learning/problems';
import { getLab, LABS } from '../../simulations/registry';
import { groupByArea } from '../../simulations/areas';
import { Icon } from '../../components/Icon';

const ENTRIES = [
  {
    id: 'solve' as const,
    icon: 'calculator',
    title: 'Resolver un ejercicio',
    body: 'Escribe los datos de tu problema y obtén la solución paso a paso, comprobada con una simulación.',
    cta: 'Elegir problema',
    to: href({ name: 'solve' }),
  },
  {
    id: 'learn' as const,
    icon: 'book',
    title: 'Aprender un tema',
    body: 'Lecciones cortas: lees, predices, lo pruebas en la simulación y te pones a prueba.',
    cta: 'Ir a la Academia',
    to: href({ name: 'academy' }),
  },
  {
    id: 'lab' as const,
    icon: 'flask',
    title: 'Experimentar libremente',
    body: 'Cambia lo que quieras y mira qué pasa, en 2D o en 3D. Con retos que se comprueban solos.',
    cta: 'Abrir el laboratorio',
    to: href({ name: 'library' }),
  },
];

const FIRST: Record<Goal, 'solve' | 'learn' | 'lab'> = { homework: 'solve', exam: 'learn', learn: 'learn', teach: 'lab' };

function greeting(): string {
  const h = new Date().getHours();
  return h < 6 ? 'Buenas noches' : h < 13 ? 'Buenos días' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
}

export function HomePage() {
  const settings = useStore(settingsStore);
  const progress = useStore(progressStore);
  const first = FIRST[settings.goal];
  const entries = [...ENTRIES].sort((a, b) => (a.id === first ? -1 : b.id === first ? 1 : 0));
  const doneLessons = Object.keys(progress.lessons).length;
  const nextLesson = COURSES.flatMap((c) => c.lessons.map((l) => ({ c, l }))).find(({ c, l }) => !progress.lessons[`${c.id}/${l.id}`]);
  const recentLab = progress.recents.map((r) => getLab(r.simId)).find(Boolean);
  const name = settings.name.trim();

  return (
    <div className="home">
      <section className="home-hero">
        <div className="home-hero__inner">
          <p className="home-hero__hello">{greeting()}{name ? `, ${name}` : ''}</p>
          <h1 className="home-hero__title">¿Qué quieres hacer hoy?</h1>
          <div className="entry-grid">
            {entries.map((e, i) => (
              <a key={e.id} className={`entry ${i === 0 ? 'entry--main' : ''}`} href={e.to}>
                <span className="entry__icon"><Icon name={e.icon} size={26} /></span>
                <span className="entry__title">{e.title}</span>
                <span className="entry__body">{e.body}</span>
                <span className="entry__cta">{e.cta}<Icon name="arrowRight" size={16} /></span>
              </a>
            ))}
          </div>
        </div>
      </section>

      <div className="home-body">
        {(progress.resume || nextLesson || recentLab) && (
          <section className="section">
            <h2 className="section__title">Sigue donde lo dejaste</h2>
            <div className="continue-row">
              {progress.resume && (
                <a className="continue" href={progress.resume.href}>
                  <Icon name="play" size={18} />
                  <span><span className="continue__kind">Último</span><span className="continue__title">{progress.resume.title}</span></span>
                </a>
              )}
              {nextLesson && (
                <a className="continue" href={href({ name: 'lesson', course: nextLesson.c.id, lesson: nextLesson.l.id })}>
                  <Icon name="book" size={18} />
                  <span><span className="continue__kind">Siguiente lección · {doneLessons}/{totalLessons}</span><span className="continue__title">{nextLesson.l.title}</span></span>
                </a>
              )}
              {recentLab && (
                <a className="continue" href={href({ name: 'lab', id: recentLab.model.id })}>
                  <Icon name="flask" size={18} />
                  <span><span className="continue__kind">Laboratorio</span><span className="continue__title">{recentLab.model.meta.title}</span></span>
                </a>
              )}
            </div>
          </section>
        )}

        <section className="section">
          <h2 className="section__title">Temas</h2>
          {groupByArea(TOPICS, (t) => LABS.find((l) => l.model.id === t.id)?.model.meta.area ?? '').map(({ area, items }) => (
          <div key={area.id} className="area-group">
          <h3 className="area-title area-title--sm">{area.title}</h3>
          <div className="topic-grid">
            {items.map((t) => {
              const lab = LABS.find((l) => l.model.id === t.id)!;
              const course = COURSES.find((c) => c.labId === t.id);
              const n = PROBLEMS.filter((p) => p.topic === t.id).length;
              const Thumb = lab.Thumbnail;
              return (
                <article key={t.id} className="topic" style={{ ['--lab-accent' as string]: `var(${lab.model.meta.accent})` }}>
                  <div className="topic__media"><Thumb /></div>
                  <div className="topic__body">
                    <h4>{t.title}</h4>
                    <p>{t.blurb}</p>
                    <div className="topic__links">
                      <a href={href({ name: 'solve', topic: t.id })} className="topic__link"><Icon name="calculator" size={15} />{n} problemas</a>
                      {course && <a href={href({ name: 'lesson', course: course.id, lesson: course.lessons[0]!.id })} className="topic__link"><Icon name="book" size={15} />{course.lessons.length} lecciones</a>}
                      <a href={href({ name: 'lab', id: t.id })} className="topic__link"><Icon name="flask" size={15} />Laboratorio</a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          </div>
          ))}
        </section>

        <section className="section why">
          <div className="why__item"><Icon name="checkCircle" /><div><h3>Comprobado, no inventado</h3><p>Cada resultado sale de las ecuaciones físicas y de una simulación numérica que puedes ver. Sin IA que adivine.</p></div></div>
          <div className="why__item"><Icon name="sigma" /><div><h3>Con el procedimiento</h3><p>Fórmula, sustitución y resultado con unidades: lo que te piden en clase.</p></div></div>
          <div className="why__item"><Icon name="lock" /><div><h3>Sin cuentas</h3><p>Funciona sin conexión y todo se guarda en tu equipo.</p></div></div>
        </section>
      </div>
    </div>
  );
}
