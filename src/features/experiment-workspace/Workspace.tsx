import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { SimulationEngine } from '../../simulations/core/engine';
import { levelVisible, type ExperienceLevel, type GuidedExperiment } from '../../simulations/core/types';
import type { LabDefinition } from '../../simulations/view-types';
import { useEngineFrames, useEngineRevision, useSimulationLoop, useStore } from '../../app/engine-hooks';
import { navigate } from '../../app/router';
import { createStore } from '../../persistence/store';
import { PANEL_DEFAULT, PANEL_MAX, PANEL_MIN, loadSession, markTourSeen, markVisited, progressStore, recordCompletion, saveSession, savedStore, settingsStore, toggleFavorite, updateSettings } from '../../persistence/app-state';
import { createExperiment, safeFileName, serializeExperiment, validateExperiment } from '../../persistence/experiment-file';
import { MODELS } from '../../simulations/registry';
import { ParamPanel } from '../../components/controls/ParamPanel';
import { Segmented } from '../../components/controls/controls';
import { Icon } from '../../components/Icon';
import { Dialog, toast } from '../../components/overlays/overlays';
import { downloadText } from '../../utilities/download';
import { ChartsTab, ConceptsTab, DiagnosticsTab, EquationsTab, GuidedTab, MeasureTab, ModelTab, fmtMeasurement } from './AnalysisPanel';
import { PlaybackBar } from './PlaybackBar';
import { ExperimentCard } from '../guided-learning/ExperimentCard';
import { useCheck } from './useCheck';
import { Tour, type TourStep } from '../tour/Tour';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEngine = SimulationEngine<any, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyExperiment = GuidedExperiment<any, any>;

type PanelTab = 'adjust' | 'data' | 'theory' | 'challenges';
const PANEL_TABS: { id: PanelTab; label: string; icon: string }[] = [
  { id: 'adjust', label: 'Ajustar', icon: 'sliders' },
  { id: 'data', label: 'Datos', icon: 'chart' },
  { id: 'theory', label: 'Teoría', icon: 'book' },
  { id: 'challenges', label: 'Retos', icon: 'flask' },
];

const TOUR: TourStep[] = [
  { title: 'Bienvenido al laboratorio', body: 'Aquí ves la física ocurrir con las ecuaciones reales. Te enseño dónde está cada cosa en unos pocos pasos.' },
  { target: '[data-tour="stage"]', title: 'La simulación', body: 'Arrastra para mover la vista y usa la rueda para acercar. En algunas escenas puedes arrastrar objetos directamente.' },
  { target: '[data-tour="playback"]', title: 'Reproducir', body: 'Inicia, pausa o reinicia (también con Espacio y R). Cambia la velocidad para verlo a cámara lenta.' },
  { target: '[data-tour="tab-adjust"]', title: 'Ajustar', body: 'Cambia los valores: velocidad, ángulo, longitud, cargas… Los ejemplos rápidos cargan situaciones típicas.' },
  { target: '[data-tour="tab-data"]', title: 'Datos', body: 'Gráficas y mediciones en vivo. Cada simulación terminada se guarda para compararla con la siguiente.' },
  { target: '[data-tour="tab-challenges"]', title: 'Retos', body: 'Pequeños experimentos con un objetivo concreto. Se comprueban solos cuando lo consigues.' },
  { target: '[data-tour="view"]', title: '2D o 3D', body: 'Cambia entre la vista plana, más precisa para medir, y la vista 3D.' },
];

interface Initial {
  params: unknown;
  experiment: AnyExperiment | null;
  savedTitle?: string;
  speed?: number;
}

function initialFor(lab: LabDefinition, experimentId?: string, savedId?: string, paramsParam?: string): Initial {
  const model = lab.model;
  if (savedId) {
    const raw = savedStore.get().find((e) => e.id === savedId);
    if (raw) {
      try {
        const { file, issues } = validateExperiment(raw, MODELS);
        if (issues.length) toast('warning', 'Algunos valores se corrigieron', issues.map((i) => i.message).join(' '));
        return { params: file.params, experiment: null, savedTitle: file.title, speed: file.view.speed };
      } catch (e) {
        toast('error', 'No se pudo abrir el experimento', e instanceof Error ? e.message : String(e));
      }
    }
  }
  if (paramsParam) {
    try {
      const parsed: unknown = JSON.parse(paramsParam);
      if (parsed && typeof parsed === 'object') return { params: { ...model.defaults, ...parsed }, experiment: null };
    } catch {
      toast('warning', 'No se pudieron leer los datos del enlace', 'Se abrió el laboratorio con los valores por defecto.');
    }
  }
  if (experimentId) {
    const exp = model.experiments.find((e) => e.id === experimentId) ?? null;
    if (exp) return { params: { ...model.defaults, ...exp.setup }, experiment: exp };
  }
  const session = loadSession(model.id);
  return { params: session?.params ?? model.defaults, experiment: null };
}

interface WorkspaceProps {
  lab: LabDefinition;
  experimentId?: string;
  savedId?: string;
  /** JSON parameters from the `?p=` route parameter (e.g. coming from Resolver). */
  paramsParam?: string;
  initialView?: '2d' | '3d';
}

export function Workspace({ lab, experimentId, savedId, paramsParam, initialView }: WorkspaceProps) {
  const init = useMemo(() => initialFor(lab, experimentId, savedId, paramsParam), [lab, experimentId, savedId, paramsParam]);
  const engine = useMemo<AnyEngine>(() => {
    const e = new SimulationEngine(lab.model, init.params);
    if (init.speed) e.setSpeed(init.speed);
    return e;
  }, [lab, init]);
  const ui = useMemo(() => createStore<Record<string, unknown>>({}), [engine]);
  const settings = useStore(settingsStore);
  const progress = useStore(progressStore);
  const expert = settings.expert;
  const contentLevel: ExperienceLevel = expert ? 'advanced' : 'learn';
  const [moreOptions, setMoreOptions] = useState(expert);
  const controlLevel: ExperienceLevel = moreOptions ? contentLevel : 'explore';
  const [experiment, setExperiment] = useState<AnyExperiment | null>(init.experiment);
  const [expCollapsed, setExpCollapsed] = useState(false);
  const [tab, setTab] = useState<PanelTab>(init.experiment ? 'challenges' : 'adjust');
  const [view, setView] = useState<'2d' | '3d'>(lab.Scene3D && initialView === '3d' ? '3d' : '2d');
  const [saveOpen, setSaveOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const wsRef = useRef<HTMLDivElement>(null);
  /** Width while dragging (persisted on release). */
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  useSimulationLoop(engine);
  useEngineRevision(engine);
  const { model, Controls } = lab;
  const SceneView = view === '3d' && lab.Scene3D ? lab.Scene3D : lab.Scene;
  const sceneLevel: ExperienceLevel = experiment ? 'learn' : expert ? 'advanced' : 'explore';

  useEffect(() => { markVisited(model.id); }, [model.id]);
  useEffect(() => {
    const t = window.setTimeout(() => saveSession(model.id, engine.params, contentLevel), 400);
    return () => clearTimeout(t);
  });
  // First visit to any lab: show the tour once.
  useEffect(() => {
    if (!settingsStore.get().toursSeen.includes('workspace')) {
      const t = window.setTimeout(() => setTourOpen(true), 600);
      return () => clearTimeout(t);
    }
  }, []);

  // Validation notices from the last parameter change.
  const issuesShown = useRef<unknown>(null);
  useEffect(() => {
    if (engine.lastIssues.length && issuesShown.current !== engine.lastIssues) {
      issuesShown.current = engine.lastIssues;
      toast('info', 'Valores ajustados', engine.lastIssues.map((i) => i.message).join(' '), 6000);
    }
  });

  // ---------------------------------------------------------------- challenges
  const onDone = useCallback((r: { score?: number }) => {
    if (!experiment) return;
    recordCompletion(model.id, experiment.id, r.score, experiment.scoreBetter);
    toast('success', 'Reto conseguido', experiment.title);
  }, [experiment, model.id]);
  const check = useCheck(engine, experiment ? experiment.check : null, experiment?.id ?? '', onDone);
  useEffect(() => {
    if (experiment && check.done && check.score !== undefined) recordCompletion(model.id, experiment.id, check.score, experiment.scoreBetter);
  }, [check, experiment, model.id]);

  const startExperiment = useCallback((e: AnyExperiment) => {
    engine.clearRuns();
    engine.setParams({ ...model.defaults, ...e.setup }, true);
    engine.setSpeed(model.defaultSpeed(engine.params));
    setExperiment(e);
    setExpCollapsed(false);
  }, [engine, model]);

  // ---------------------------------------------------------------- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : document.body;
      if (t.closest('input, textarea, select, [contenteditable="true"], dialog, .tour') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ' && !t.closest('button, [role="tab"], [role="radio"], [role="switch"]')) {
        e.preventDefault();
        if (!lab.playbackDisabled?.(engine.params)) engine.toggle();
      } else if (e.key === 'r' || e.key === 'R') engine.reset();
      else if (e.key === '.') { if (!lab.playbackDisabled?.(engine.params)) engine.stepOnce(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, lab]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: Event) => { if (!(e.target instanceof Element && e.target.closest('.ws-menu'))) setMenuOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [menuOpen]);

  const applyPreset = (id: string) => {
    if (id === '__defaults') engine.setParams(model.defaults, true);
    else {
      const preset = model.presets.find((p) => p.id === id);
      if (!preset) return;
      engine.setParams({ ...engine.params, ...preset.params }, true);
    }
    engine.setSpeed(model.defaultSpeed(engine.params));
  };

  const exportCurrent = () => {
    const file = createExperiment(model, engine.params, `${model.meta.title} — configuración`, '', { level: contentLevel, speed: engine.speed });
    downloadText(`${safeFileName(file.title)}.rlab.json`, serializeExperiment(file));
  };

  const closeTour = () => { setTourOpen(false); markTourSeen('workspace'); };
  const isFav = progress.favorites.includes(model.id);
  const panelOpen = settings.panelOpen;
  const panelWidth = dragWidth ?? settings.panelWidth;
  const doneCount = model.experiments.filter((e) => progress.completed[`${model.id}/${e.id}`]).length;
  const hasMore = model.params.some((p) => !levelVisible(p.level, 'explore') && levelVisible(p.level, contentLevel) && !lab.hiddenParams?.includes(p.key));

  return (
    <div ref={wsRef} className={`ws ${panelOpen ? '' : 'ws--no-panel'}`} style={{ ['--lab-accent' as string]: `var(${model.meta.accent})`, ...(panelWidth !== null ? { ['--panel-w' as string]: `${panelWidth}px` } : {}) }}>
      <header className="ws-bar">
        <button type="button" className="icon-btn" onClick={() => (history.length > 1 ? history.back() : navigate({ name: 'library' }))} aria-label="Volver" title="Volver"><Icon name="chevronLeft" /></button>
        <div className="ws-bar__title">
          <h1>{model.meta.title}</h1>
          <span className="ws-bar__area">{model.meta.area}</span>
        </div>
        <span className="ws-bar__spacer" />
        {lab.Scene3D && (
          <div data-tour="view">
            <Segmented label="Vista" size="sm" value={view} onChange={setView} options={[{ value: '2d', label: '2D' }, { value: '3d', label: '3D' }]} />
          </div>
        )}
        <button type="button" className="icon-btn" onClick={() => setTourOpen(true)} aria-label="Cómo se usa (tour)" title="Cómo se usa"><Icon name="help" /></button>
        <button type="button" className="btn btn--sm" onClick={() => setSaveOpen(true)}><Icon name="save" size={16} /><span className="hide-sm">Guardar</span></button>
        <div className="ws-menu">
          <button type="button" className="icon-btn" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)} aria-label="Más acciones" title="Más acciones"><Icon name="menu" /></button>
          {menuOpen && (
            <div className="menu" role="menu">
              <button type="button" role="menuitem" className="menu__item" onClick={() => { toggleFavorite(model.id); setMenuOpen(false); }}><Icon name="star" size={16} />{isFav ? 'Quitar de favoritos' : 'Añadir a favoritos'}</button>
              <button type="button" role="menuitem" className="menu__item" onClick={() => { exportCurrent(); setMenuOpen(false); }}><Icon name="download" size={16} />Exportar configuración</button>
              <button type="button" role="menuitem" className="menu__item" onClick={() => { applyPreset('__defaults'); setMenuOpen(false); }}><Icon name="reset" size={16} />Restablecer valores</button>
              <button type="button" role="menuitem" className="menu__item" onClick={() => { updateSettings({ panelOpen: !panelOpen }); setMenuOpen(false); }}><Icon name="panelRight" size={16} />{panelOpen ? 'Ocultar panel' : 'Mostrar panel'}</button>
            </div>
          )}
        </div>
      </header>

      <div className="ws-body">
        <main className="ws-stage" aria-label="Simulación" data-tour="stage" data-card={experiment && !expCollapsed ? 'open' : undefined}>
          <Suspense fallback={<p className="scene-note">Cargando la vista 3D…</p>}><SceneView engine={engine} level={sceneLevel} experiment={experiment} ui={ui} /></Suspense>
          <Hud engine={engine} />
          <DiagnosticBanner engine={engine} />
          {experiment && (
            <ExperimentCard
              experiment={experiment}
              check={check}
              bestScore={progress.completed[`${model.id}/${experiment.id}`]?.bestScore}
              completedBefore={!!progress.completed[`${model.id}/${experiment.id}`]}
              onRestart={() => startExperiment(experiment)}
              onExit={() => setExperiment(null)}
              collapsed={expCollapsed}
              onToggle={() => setExpCollapsed((c) => !c)}
            />
          )}
          <PlaybackBar engine={engine} lab={lab} expert={expert} />
          {engine.outcome && engine.phase === 'finished' && <div className="outcome" role="status">{engine.outcome}</div>}
          {!panelOpen && (
            <button type="button" className="ws-panel-open btn btn--sm" onClick={() => updateSettings({ panelOpen: true })}><Icon name="sliders" size={16} />Ajustes</button>
          )}
        </main>

        {panelOpen && (
          <aside className="ws-panel" aria-label="Panel del laboratorio">
            <PanelResizer container={wsRef} width={panelWidth} onPreview={setDragWidth} onCommit={(w) => { setDragWidth(null); updateSettings({ panelWidth: w }); }} />
            <div className="ws-tabs" role="tablist" aria-label="Secciones del panel"
              onKeyDown={(e) => {
                const i = PANEL_TABS.findIndex((t) => t.id === tab);
                if (e.key === 'ArrowRight') { e.preventDefault(); setTab(PANEL_TABS[(i + 1) % PANEL_TABS.length]!.id); }
                if (e.key === 'ArrowLeft') { e.preventDefault(); setTab(PANEL_TABS[(i - 1 + PANEL_TABS.length) % PANEL_TABS.length]!.id); }
              }}>
              {PANEL_TABS.map((t) => (
                <button key={t.id} id={`wstab-${t.id}`} type="button" role="tab" data-tour={`tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`wspanel-${t.id}`} tabIndex={tab === t.id ? 0 : -1}
                  className={`ws-tab ${tab === t.id ? 'is-active' : ''}`} onClick={() => setTab(t.id)}>
                  <Icon name={t.icon} size={16} /><span>{t.label}</span>
                  {t.id === 'challenges' && <span className="ws-tab__count">{doneCount}/{model.experiments.length}</span>}
                </button>
              ))}
              <button type="button" className="icon-btn icon-btn--sm ws-tabs__close" onClick={() => updateSettings({ panelOpen: false })} aria-label="Ocultar panel" title="Ocultar panel"><Icon name="x" size={14} /></button>
            </div>
            <div className="ws-panel__body" role="tabpanel" id={`wspanel-${tab}`} aria-labelledby={`wstab-${tab}`}>
              {tab === 'adjust' && (
                <>
                  {model.presets.length > 0 && (
                    <section className="panel-sec">
                      <h2 className="panel-sec__title">Ejemplos rápidos</h2>
                      <div className="preset-chips">
                        {model.presets.slice(0, 6).map((p) => (
                          <button key={p.id} type="button" className="chip" onClick={() => applyPreset(p.id)} title={p.description}>{p.label}</button>
                        ))}
                      </div>
                    </section>
                  )}
                  {Controls && <Controls engine={engine} level={controlLevel} experiment={experiment} ui={ui} />}
                  <ParamPanel engine={engine} level={controlLevel} hiddenKeys={lab.hiddenParams} />
                  {(hasMore || moreOptions) && (
                    <button type="button" className="more-toggle" aria-expanded={moreOptions} onClick={() => setMoreOptions((m) => !m)}>
                      <Icon name={moreOptions ? 'chevronDown' : 'chevronRight'} size={16} />
                      {moreOptions ? 'Menos opciones' : 'Más opciones'}
                    </button>
                  )}
                </>
              )}
              {tab === 'data' && (
                <div className="panel-stack">
                  <ChartsTab engine={engine} level={contentLevel} />
                  <MeasureTab engine={engine} level={contentLevel} />
                </div>
              )}
              {tab === 'theory' && (
                <div className="panel-stack">
                  <ConceptsTab engine={engine} />
                  <section className="panel-sec"><h2 className="panel-sec__title">Ecuaciones</h2><EquationsTab engine={engine} level={contentLevel} /></section>
                  <section className="panel-sec"><h2 className="panel-sec__title">El modelo</h2><ModelTab engine={engine} level={contentLevel} /></section>
                  {expert && <section className="panel-sec"><h2 className="panel-sec__title">Diagnóstico numérico</h2><DiagnosticsTab engine={engine} /></section>}
                </div>
              )}
              {tab === 'challenges' && <GuidedTab engine={engine} active={experiment} onStart={startExperiment} />}
            </div>
          </aside>
        )}
      </div>

      <SaveDialog open={saveOpen} onClose={() => setSaveOpen(false)} engine={engine} level={contentLevel} defaultTitle={init.savedTitle ?? `${model.meta.shortTitle} · ${new Date().toLocaleDateString('es-ES')}`} />
      <Tour steps={TOUR} open={tourOpen} onClose={closeTour} />
    </div>
  );
}

/* ---------------------------------------------------------------- panel resizer */

/** Largest panel width that still leaves a usable stage (60 % of the workspace). */
function maxPanelWidth(container: HTMLElement | null): number {
  const w = container?.getBoundingClientRect().width ?? 0;
  return w > 0 ? Math.max(PANEL_MIN, Math.min(PANEL_MAX, Math.floor(w * 0.6))) : PANEL_MAX;
}

/**
 * Vertical splitter on the left edge of the side panel. Drag with the pointer,
 * or focus it and use ←/→ (Shift for bigger steps), Home/End; double click or
 * Enter restores the default width.
 */
function PanelResizer({ container, width, onPreview, onCommit }: {
  container: RefObject<HTMLDivElement | null>;
  width: number | null;
  onPreview: (w: number) => void;
  onCommit: (w: number | null) => void;
}) {
  const current = width ?? PANEL_DEFAULT;
  const max = maxPanelWidth(container.current);
  const clamp = (w: number) => Math.round(Math.min(maxPanelWidth(container.current), Math.max(PANEL_MIN, w)));
  const drag = useRef<{ x0: number; w0: number; last: number } | null>(null);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x0: e.clientX, w0: current, last: current };
    document.body.classList.add('is-resizing');
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // The panel is on the right: moving left makes it wider.
    d.last = clamp(d.w0 + (d.x0 - e.clientX));
    onPreview(d.last);
  };
  const end = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    document.body.classList.remove('is-resizing');
    onCommit(d.last);
  };
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const stepPx = e.shiftKey ? 80 : 20;
    let next: number | null | undefined;
    if (e.key === 'ArrowLeft') next = clamp(current + stepPx);
    else if (e.key === 'ArrowRight') next = clamp(current - stepPx);
    else if (e.key === 'Home') next = PANEL_MIN;
    else if (e.key === 'End') next = clamp(PANEL_MAX);
    else if (e.key === 'Enter') next = null;
    if (next === undefined) return;
    e.preventDefault();
    onCommit(next);
  };

  return (
    <div
      className="ws-resizer"
      role="separator"
      aria-orientation="vertical"
      aria-label="Ancho del panel"
      aria-valuemin={PANEL_MIN}
      aria-valuemax={max}
      aria-valuenow={current}
      aria-valuetext={`${current} píxeles`}
      tabIndex={0}
      title="Arrastra para cambiar el ancho del panel (doble clic: restablecer)"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={() => onCommit(null)}
      onKeyDown={onKeyDown}
    />
  );
}

/* ---------------------------------------------------------------- HUD */

export function Hud({ engine, max = 4 }: { engine: AnyEngine; max?: number }) {
  useEngineFrames(engine, 12);
  const items = engine.model.measurements(engine.state, engine.params).filter((m) => m.kind === 'live' && m.level === 'explore').slice(0, max);
  if (items.length === 0) return null;
  return (
    <dl className="hud" aria-label="Lecturas en vivo">
      {items.map((m) => (
        <div key={m.id} className="hud__item">
          <dt>{m.label}</dt>
          <dd><span className="hud__val">{fmtMeasurement(m)}</span><span className="hud__unit">{m.unit}</span></dd>
        </div>
      ))}
    </dl>
  );
}

export function DiagnosticBanner({ engine }: { engine: AnyEngine }) {
  useEngineFrames(engine, 2);
  const serious = engine.model.diagnostics(engine.state, engine.params).filter((d) => d.level !== 'info');
  if (engine.error) serious.unshift({ id: 'err', level: 'critical', message: engine.error });
  if (serious.length === 0) return null;
  const d = serious[0]!;
  return (
    <div className={`diag-banner diag-banner--${d.level}`} role="alert">
      <Icon name="warning" size={16} />
      <span><strong>{d.level === 'critical' ? 'Resultado poco fiable' : 'Aviso numérico'}:</strong> {d.message}</span>
    </div>
  );
}

/* ---------------------------------------------------------------- save dialog */

function SaveDialog({ open, onClose, engine, level, defaultTitle }: { open: boolean; onClose: () => void; engine: AnyEngine; level: ExperienceLevel; defaultTitle: string }) {
  const [title, setTitle] = useState(defaultTitle);
  const [notes, setNotes] = useState('');
  useEffect(() => { if (open) { setTitle(defaultTitle); setNotes(''); } }, [open, defaultTitle]);
  const save = () => {
    const file = createExperiment(engine.model, engine.params, title, notes, { level, speed: engine.speed });
    savedStore.set((list) => [file, ...list]);
    toast('success', 'Experimento guardado', file.title);
    onClose();
  };
  return (
    <Dialog open={open} title="Guardar experimento" onClose={onClose}
      footer={<>
        <button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
        <button type="button" className="btn btn--primary" onClick={save}><Icon name="save" size={16} />Guardar</button>
      </>}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="field">
          <span className="field__label">Título</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus />
        </label>
        <label className="field">
          <span className="field__label">Notas (opcional)</span>
          <textarea className="input" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={20000} placeholder="Hipótesis, observaciones, resultados…" />
        </label>
        <p className="muted small">Se guarda en este equipo con todos los valores. Puedes exportarlo como archivo desde Guardados.</p>
      </form>
    </Dialog>
  );
}
