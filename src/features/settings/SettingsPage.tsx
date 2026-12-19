import { useStore } from '../../app/engine-hooks';
import { href } from '../../app/router';
import { ACCENTS, GOALS, clearSessions, progressStore, resetProgress, settingsStore, updateSettings } from '../../persistence/app-state';
import { LABS } from '../../simulations/registry';
import { COURSES, totalLessons } from '../../learning/academy';
import { PROBLEMS } from '../../learning/problems';
import { Segmented } from '../../components/controls/controls';
import { Icon } from '../../components/Icon';
import { confirmAction, toast } from '../../components/overlays/overlays';
import { relativeTime } from '../../utilities/format';

export function SettingsPage() {
  const s = useStore(settingsStore);
  return (
    <div className="page page--narrow">
      <header className="page__head"><h1>Ajustes y personalización</h1></header>

      <section className="settings-group">
        <h2>Sobre ti</h2>
        <div className="setting">
          <div><h3>Tu nombre</h3><p className="muted">Para saludarte en Inicio. Se guarda solo en este equipo.</p></div>
          <input className="input setting__input" value={s.name} maxLength={40} onChange={(e) => updateSettings({ name: e.target.value })} aria-label="Tu nombre" placeholder="Opcional" />
        </div>
        <div className="setting setting--stack">
          <div><h3>Para qué lo usas</h3><p className="muted">Cambia lo que te proponemos en Inicio.</p></div>
          <div className="goal-grid goal-grid--compact" role="radiogroup" aria-label="Objetivo">
            {GOALS.map((g) => (
              <button key={g.value} type="button" role="radio" aria-checked={s.goal === g.value} className={`goal ${s.goal === g.value ? 'is-active' : ''}`} onClick={() => updateSettings({ goal: g.value })}>
                <span className="goal__icon"><Icon name={g.icon} size={20} /></span>
                <span className="goal__label">{g.label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="setting">
          <div><h3>Modo experto</h3><p className="muted">Muestra todos los parámetros, el método numérico, el diagnóstico y el avance paso a paso.</p></div>
          <button type="button" role="switch" aria-checked={s.expert} className={`switch ${s.expert ? 'is-on' : ''}`} onClick={() => updateSettings({ expert: !s.expert })} aria-label="Modo experto"><span className="switch__track"><span className="switch__thumb" /></span></button>
        </div>
      </section>

      <section className="settings-group">
        <h2>Apariencia</h2>
        <div className="setting">
          <div><h3>Tema</h3></div>
          <Segmented label="Tema" value={s.theme} onChange={(v) => updateSettings({ theme: v })} options={[{ value: 'light', label: 'Claro' }, { value: 'dark', label: 'Oscuro' }, { value: 'system', label: 'Sistema' }]} />
        </div>
        <div className="setting">
          <div><h3>Color principal</h3></div>
          <div className="swatches" role="radiogroup" aria-label="Color principal">
            {ACCENTS.map((a) => (
              <button key={a.value} type="button" role="radio" aria-checked={s.accent === a.value} aria-label={a.label} title={a.label}
                className={`swatch-btn ${s.accent === a.value ? 'is-active' : ''}`} style={{ ['--sw' as string]: a.swatch }} onClick={() => updateSettings({ accent: a.value })}>
                {s.accent === a.value && <Icon name="check" size={16} />}
              </button>
            ))}
          </div>
        </div>
        <div className="setting">
          <div><h3>Tamaño del texto</h3></div>
          <Segmented label="Tamaño del texto" value={s.textSize} onChange={(v) => updateSettings({ textSize: v })} options={[{ value: 'normal', label: 'Normal' }, { value: 'large', label: 'Grande' }]} />
        </div>
        <div className="setting">
          <div><h3>Animaciones de la interfaz</h3><p className="muted">Las simulaciones solo avanzan cuando tú las reproduces.</p></div>
          <Segmented label="Animaciones" value={s.motion} onChange={(v) => updateSettings({ motion: v })} options={[{ value: 'system', label: 'Sistema' }, { value: 'reduced', label: 'Mínimas' }, { value: 'full', label: 'Todas' }]} />
        </div>
        <div className="setting">
          <div><h3>Calidad gráfica</h3><p className="muted">«Ligera» dibuja con menos detalle: útil en equipos modestos.</p></div>
          <Segmented label="Calidad gráfica" value={s.quality} onChange={(v) => updateSettings({ quality: v })} options={[{ value: 'high', label: 'Alta' }, { value: 'low', label: 'Ligera' }]} />
        </div>
      </section>

      <section className="settings-group">
        <h2>Ayuda</h2>
        <div className="setting">
          <div><h3>Volver a ver los tutoriales</h3><p className="muted">El recorrido del laboratorio y la bienvenida.</p></div>
          <div className="setting__actions">
            <button type="button" className="btn" onClick={() => { updateSettings({ toursSeen: [] }); toast('info', 'Listo', 'El recorrido aparecerá la próxima vez que abras un laboratorio.'); }}>Recorrido</button>
            <button type="button" className="btn" onClick={() => updateSettings({ onboarded: false })}>Bienvenida</button>
          </div>
        </div>
      </section>

      <section className="settings-group">
        <h2>Datos en este equipo</h2>
        <div className="setting">
          <div><h3>Última sesión de cada laboratorio</h3><p className="muted">Reality Lab recuerda con qué valores dejaste cada laboratorio.</p></div>
          <button type="button" className="btn" onClick={() => { clearSessions(LABS.map((l) => l.model.id)); toast('info', 'Sesiones borradas'); }}>Olvidar</button>
        </div>
        <div className="setting">
          <div><h3>Progreso</h3><p className="muted">Lecciones, problemas, retos, respuestas y favoritos. Tus experimentos guardados no se tocan.</p></div>
          <button type="button" className="btn btn--danger" onClick={async () => { if (await confirmAction('Borrar progreso', 'Se borrarán lecciones completadas, problemas resueltos, retos, respuestas, recientes y favoritos.', 'Borrar')) { resetProgress(); toast('info', 'Progreso borrado'); } }}>Borrar progreso</button>
        </div>
      </section>

      <section className="settings-group">
        <h2>Atajos de teclado</h2>
        <dl className="shortcuts">
          {[
            ['Espacio', 'Reproducir / pausar'], ['R', 'Reiniciar'], ['.', 'Avanzar un paso (modo experto)'],
            ['+ / −', 'Acercar / alejar (escena enfocada)'], ['F', 'Encuadrar (escena enfocada)'], ['Flechas', 'Mover la vista o la carga seleccionada'],
          ].map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}
        </dl>
      </section>

      <section className="settings-group">
        <h2>Acerca de</h2>
        <p>Reality Lab 0.3.1. Todos los resultados se calculan con las ecuaciones físicas y métodos numéricos documentados; no se usa IA para calcular.</p>
        <p className="muted small">Componentes de terceros: React, three.js y KaTeX (MIT); Red Hat Text, Red Hat Display y JetBrains Mono (SIL OFL 1.1). Detalle en <code>docs/third-party.md</code>.</p>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- achievements */

export interface Achievement { id: string; title: string; desc: string; done: boolean }

export function achievements(p: ReturnType<typeof progressStore.get>): Achievement[] {
  const lessons = Object.keys(p.lessons).length;
  const solved = Object.keys(p.solved).length;
  const retos = Object.keys(p.completed).length;
  const courseDone = COURSES.some((c) => c.lessons.every((l) => p.lessons[`${c.id}/${l.id}`]));
  const labsVisited = new Set(p.recents.map((r) => r.simId)).size;
  return [
    { id: 'first-lesson', title: 'Primera lección', desc: 'Completa una lección de la Academia.', done: lessons >= 1 },
    { id: 'first-solve', title: 'Problema resuelto', desc: 'Resuelve tu primer problema en Resolver.', done: solved >= 1 },
    { id: 'first-reto', title: 'Primer reto', desc: 'Consigue un reto del laboratorio.', done: retos >= 1 },
    { id: 'course', title: 'Curso completo', desc: 'Termina todas las lecciones de un curso.', done: courseDone },
    { id: 'explorer', title: 'Explorador', desc: 'Visita los cuatro laboratorios.', done: labsVisited >= LABS.length },
    { id: 'solver-5', title: 'Resolutivo', desc: 'Resuelve cinco tipos de problema distintos.', done: solved >= 5 },
    { id: 'retos-10', title: 'Experimentador', desc: 'Consigue diez retos.', done: retos >= 10 },
    { id: 'scholar', title: 'Estudioso', desc: 'Completa diez lecciones.', done: lessons >= 10 },
  ];
}

export function ProgressPage() {
  const p = useStore(progressStore);
  const totalExp = LABS.reduce((a, l) => a + l.model.experiments.length, 0);
  const doneExp = LABS.reduce((a, l) => a + l.model.experiments.filter((e) => p.completed[`${l.model.id}/${e.id}`]).length, 0);
  const doneLessons = COURSES.reduce((a, c) => a + c.lessons.filter((l) => p.lessons[`${c.id}/${l.id}`]).length, 0);
  const solved = PROBLEMS.filter((x) => p.solved[x.id]).length;
  const ach = achievements(p);
  return (
    <div className="page">
      <header className="page__head"><h1>Mi progreso</h1><p className="page__lead">Se guarda solo en este equipo. Sin cuentas ni clasificaciones.</p></header>
      <div className="stat-row">
        <div className="stat"><span className="stat__value">{doneLessons}<span className="stat__total">/{totalLessons}</span></span><span className="stat__label">Lecciones</span></div>
        <div className="stat"><span className="stat__value">{solved}<span className="stat__total">/{PROBLEMS.length}</span></span><span className="stat__label">Tipos de problema resueltos</span></div>
        <div className="stat"><span className="stat__value">{doneExp}<span className="stat__total">/{totalExp}</span></span><span className="stat__label">Retos del laboratorio</span></div>
        <div className="stat"><span className="stat__value">{ach.filter((a) => a.done).length}<span className="stat__total">/{ach.length}</span></span><span className="stat__label">Logros</span></div>
      </div>

      <section className="section">
        <header className="section__head"><h2>Logros</h2></header>
        <ul className="achievements">
          {ach.map((a) => (
            <li key={a.id} className={`achievement ${a.done ? 'is-done' : ''}`}>
              <span className="achievement__icon"><Icon name={a.done ? 'trophy' : 'lock'} size={20} /></span>
              <div><h3>{a.title}</h3><p>{a.desc}</p></div>
            </li>
          ))}
        </ul>
      </section>

      <section className="section">
        <header className="section__head"><h2>Academia</h2><a className="link" href={href({ name: 'academy' })}>Ir a la Academia</a></header>
        <div className="progress-labs">
          {COURSES.map((c) => (
            <section key={c.id} className="progress-lab">
              <header><h3>{c.title}</h3><span className="muted small">{c.lessons.filter((l) => p.lessons[`${c.id}/${l.id}`]).length}/{c.lessons.length}</span></header>
              <ul className="check-list">
                {c.lessons.map((l) => {
                  const at = p.lessons[`${c.id}/${l.id}`];
                  return (
                    <li key={l.id} className={at ? 'is-done' : ''}>
                      <Icon name={at ? 'checkCircle' : 'chevronRight'} size={16} />
                      <a href={href({ name: 'lesson', course: c.id, lesson: l.id })}>{l.title}</a>
                      {at && <span className="muted small">{relativeTime(at)}</span>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </section>

      <section className="section">
        <header className="section__head"><h2>Retos del laboratorio</h2></header>
        <div className="progress-labs">
          {LABS.map(({ model }) => (
            <section key={model.id} className="progress-lab">
              <header><h3>{model.meta.title}</h3><span className="muted small">{model.experiments.filter((e) => p.completed[`${model.id}/${e.id}`]).length}/{model.experiments.length}</span></header>
              <ul className="check-list">
                {model.experiments.map((e) => {
                  const c = p.completed[`${model.id}/${e.id}`];
                  return (
                    <li key={e.id} className={c ? 'is-done' : ''}>
                      <Icon name={c ? 'checkCircle' : 'chevronRight'} size={16} />
                      <a href={href({ name: 'lab', id: model.id, experiment: e.id })}>{e.title}</a>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      </section>
    </div>
  );
}
