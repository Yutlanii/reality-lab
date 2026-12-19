import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore } from './engine-hooks';
import { href, parseHash, useHash, type Route } from './router';
import { progressStore, resolvedTheme, settingsStore } from '../persistence/app-state';
import { getLab } from '../simulations/registry';
import { invalidateTheme } from '../rendering/theme';
import { Icon, LogoMark } from '../components/Icon';
import { ConfirmHost, Toaster } from '../components/overlays/overlays';
import { HomePage } from '../features/home/HomePage';
import { LibraryPage } from '../features/lab-library/pages';
import { Workspace } from '../features/experiment-workspace/Workspace';
import { ExperimentsPage } from '../features/guided-learning/ExperimentsPage';
import { SavedPage } from '../features/saved-experiments/SavedPage';
import { ProgressPage, SettingsPage } from '../features/settings/SettingsPage';
import { AcademyPage } from '../features/academy/AcademyPage';
import { LessonPage } from '../features/academy/LessonPage';
import { SolvePage } from '../features/solver/SolvePage';
import { ProblemPage } from '../features/solver/ProblemPage';
import { Onboarding } from '../features/onboarding/Onboarding';

function useThemeSync() {
  const s = useStore(settingsStore);
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      root.dataset.theme = resolvedTheme(s);
      if (s.accent === 'magenta') delete root.dataset.accent; else root.dataset.accent = s.accent;
      if (s.textSize === 'large') root.dataset.text = 'large'; else delete root.dataset.text;
      if (s.motion === 'system') delete root.dataset.motion; else root.dataset.motion = s.motion;
      invalidateTheme();
    };
    apply();
    if (s.theme !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, [s.theme, s.accent, s.textSize, s.motion]);
}

const NAV: { route: Route; label: string; icon: string; match: Route['name'][] }[] = [
  { route: { name: 'home' }, label: 'Inicio', icon: 'home', match: ['home'] },
  { route: { name: 'academy' }, label: 'Academia', icon: 'book', match: ['academy', 'lesson', 'experiments'] },
  { route: { name: 'solve' }, label: 'Resolver', icon: 'calculator', match: ['solve', 'problem'] },
  { route: { name: 'library' }, label: 'Laboratorio', icon: 'flask', match: ['library', 'lab'] },
];

function ProfileMenu({ route }: { route: Route }) {
  const s = useStore(settingsStore);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('keydown', close); };
  }, [open]);
  useEffect(() => setOpen(false), [route]);
  const initial = s.name.trim().charAt(0).toUpperCase();
  const items: { route: Route; label: string; icon: string }[] = [
    { route: { name: 'progress' }, label: 'Mi progreso', icon: 'trophy' },
    { route: { name: 'saved' }, label: 'Guardados', icon: 'folder' },
    { route: { name: 'settings' }, label: 'Ajustes y personalización', icon: 'palette' },
  ];
  return (
    <div className="profile" ref={ref}>
      <button type="button" className="profile__btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} aria-label="Mi espacio">
        {initial ? <span className="profile__avatar">{initial}</span> : <span className="profile__avatar"><Icon name="user" size={18} /></span>}
      </button>
      {open && (
        <div className="profile__menu" role="menu">
          <p className="profile__hello">{s.name ? `Hola, ${s.name}` : 'Mi espacio'}</p>
          {items.map((it) => (
            <a key={it.label} role="menuitem" className="profile__item" href={href(it.route)}><Icon name={it.icon} />{it.label}</a>
          ))}
        </div>
      )}
    </div>
  );
}

function TopBar({ route }: { route: Route }) {
  return (
    <header className="topbar">
      <a href={href({ name: 'home' })} className="brand" aria-label="Reality Lab, inicio">
        <LogoMark size={32} />
        <span className="brand__name">Reality Lab</span>
      </a>
      <nav className="topnav" aria-label="Navegación principal">
        {NAV.map((n) => {
          const active = n.match.includes(route.name);
          return (
            <a key={n.label} href={href(n.route)} className={`topnav__item ${active ? 'is-active' : ''}`} aria-current={active ? 'page' : undefined}>
              <Icon name={n.icon} />
              <span>{n.label}</span>
            </a>
          );
        })}
      </nav>
      <ProfileMenu route={route} />
    </header>
  );
}

export function App() {
  useThemeSync();
  const hash = useHash();
  const route = useMemo(() => parseHash(hash), [hash]);
  const settings = useStore(settingsStore);
  useStore(progressStore);

  useEffect(() => {
    const titles: Partial<Record<Route['name'], string>> = { library: 'Laboratorio', academy: 'Academia', solve: 'Resolver ejercicios', experiments: 'Retos', saved: 'Guardados', progress: 'Mi progreso', settings: 'Ajustes' };
    const lab = route.name === 'lab' ? getLab(route.id) : undefined;
    document.title = lab ? `${lab.model.meta.title} · Reality Lab` : titles[route.name] ? `${titles[route.name]} · Reality Lab` : 'Reality Lab';
    if (route.name !== 'lab') {
      document.getElementById('main')?.focus({ preventScroll: true });
      document.getElementById('main')?.scrollTo?.({ top: 0 });
    }
  }, [route]);

  let content: ReactNode;
  switch (route.name) {
    case 'home': content = <HomePage />; break;
    case 'library': content = <LibraryPage />; break;
    case 'academy': content = <AcademyPage />; break;
    case 'lesson': content = <LessonPage key={`${route.course}/${route.lesson}`} courseId={route.course} lessonId={route.lesson} />; break;
    case 'solve': content = <SolvePage key={route.topic ?? ''} topic={route.topic} />; break;
    case 'problem': content = <ProblemPage key={route.id} id={route.id} />; break;
    case 'experiments': content = <ExperimentsPage />; break;
    case 'saved': content = <SavedPage />; break;
    case 'progress': content = <ProgressPage />; break;
    case 'settings': content = <SettingsPage />; break;
    case 'lab': {
      const lab = getLab(route.id);
      content = lab
        ? <Workspace key={`${route.id}|${route.experiment ?? ''}|${route.saved ?? ''}|${route.params ?? ''}`} lab={lab} experimentId={route.experiment} savedId={route.saved} paramsParam={route.params} initialView={route.view} />
        : <div className="page"><div className="empty"><Icon name="warning" size={32} /><h1>Laboratorio no encontrado</h1><p className="muted">“{route.id}” no existe en esta versión.</p><a className="btn" href={href({ name: 'library' })}>Ir al laboratorio</a></div></div>;
      break;
    }
  }

  const immersive = route.name === 'lab' || route.name === 'lesson';
  return (
    <div className={`app ${immersive ? 'app--immersive' : ''}`}>
      <a className="skip-link" href="#main">Saltar al contenido</a>
      <TopBar route={route} />
      <div id="main" className="app__main" tabIndex={-1}>
        {content}
      </div>
      {!settings.onboarded && <Onboarding />}
      <Toaster />
      <ConfirmHost />
    </div>
  );
}
