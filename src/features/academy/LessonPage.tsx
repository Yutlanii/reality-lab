import { useEffect, useMemo, useState } from 'react';
import { href, navigate } from '../../app/router';
import { useEngineFrames } from '../../app/engine-hooks';
import { recordLesson, setResume } from '../../persistence/app-state';
import { getLesson, type LessonStep } from '../../learning/academy';
import { getLab } from '../../simulations/registry';
import { SimulationEngine } from '../../simulations/core/engine';
import { shownSpec } from '../../simulations/core/types';
import type { LabDefinition } from '../../simulations/view-types';
import { createStore } from '../../persistence/store';
import { NumberControl, SelectControl, ToggleControl } from '../../components/controls/controls';
import { ParamPanel } from '../../components/controls/ParamPanel';
import { Tex } from '../../components/scientific/Tex';
import { Icon } from '../../components/Icon';
import { toast } from '../../components/overlays/overlays';
import { formatNumber } from '../../utilities/format';
import { LiveScene } from '../experiment-workspace/LiveScene';
import { useCheck } from '../experiment-workspace/useCheck';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEngine = SimulationEngine<any, any>;

export function LessonPage({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const found = getLesson(courseId, lessonId);
  if (!found) {
    return (
      <div className="page page--narrow">
        <h1>Lección no encontrada</h1>
        <p><a className="link" href={href({ name: 'academy' })}>Volver a la Academia</a></p>
      </div>
    );
  }
  return <LessonView {...found} />;
}

function LessonView({ course, lesson, index }: NonNullable<ReturnType<typeof getLesson>>) {
  const lab = getLab(course.labId)!;
  const engine = useMemo<AnyEngine>(() => new SimulationEngine(lab.model, lab.model.defaults), [lab]);
  const [i, setI] = useState(0);
  const [finished, setFinished] = useState(false);
  const step = lesson.steps[i]!;
  const nextLesson = course.lessons[index + 1];

  useEffect(() => { setResume(href({ name: 'lesson', course: course.id, lesson: lesson.id }), `${course.title}: ${lesson.title}`); }, [course, lesson]);

  // Each simulated step starts from its own setup; reading steps preview the next one.
  const setup = useMemo(() => {
    for (let k = i; k < lesson.steps.length; k++) {
      const s = lesson.steps[k]!;
      if ((s.kind === 'predict' || s.kind === 'try') && s.setup) return s.setup;
    }
    return null;
  }, [i, lesson]);
  useEffect(() => {
    if (!setup) return;
    engine.clearRuns();
    engine.setParams({ ...lab.model.defaults, ...setup }, true);
    engine.setSpeed(lab.model.defaultSpeed(engine.params));
  }, [setup, engine, lab]);

  const next = () => {
    if (i < lesson.steps.length - 1) setI(i + 1);
    else { recordLesson(course.id, lesson.id); setFinished(true); }
  };

  return (
    <div className="lesson" style={{ ['--lab-accent' as string]: `var(${lab.model.meta.accent})` }}>
      <header className="lesson-bar">
        <a className="icon-btn" href={href({ name: 'academy' })} aria-label="Volver a la Academia" title="Academia"><Icon name="chevronLeft" /></a>
        <div className="lesson-bar__title">
          <span className="lesson-bar__course">{course.title} · Lección {index + 1}</span>
          <h1>{lesson.title}</h1>
        </div>
        <ol className="lesson-dots" aria-label="Progreso de la lección">
          {lesson.steps.map((s, k) => <li key={k} className={k < i || finished ? 'is-done' : k === i ? 'is-current' : ''} aria-current={k === i ? 'step' : undefined}><span className="sr-only">Paso {k + 1}: {s.title}</span></li>)}
        </ol>
      </header>

      <div className="lesson-body">
        <section className="lesson-card" aria-live="polite">
          {finished ? (
            <div className="lesson-done">
              <span className="lesson-done__icon"><Icon name="trophy" size={34} /></span>
              <h2>¡Lección completada!</h2>
              <p className="muted">Has terminado «{lesson.title}».</p>
              <div className="lesson-card__foot">
                {nextLesson
                  ? <button type="button" className="btn btn--primary" onClick={() => navigate({ name: 'lesson', course: course.id, lesson: nextLesson.id })}>Siguiente: {nextLesson.title}<Icon name="arrowRight" size={16} /></button>
                  : <a className="btn btn--primary" href={href({ name: 'academy' })}>Volver a la Academia</a>}
                <a className="btn" href={href({ name: 'solve', topic: course.labId })}><Icon name="calculator" size={16} />Practicar con problemas</a>
              </div>
            </div>
          ) : (
            <StepView key={`${lesson.id}-${i}`} step={step} engine={engine} lab={lab} onNext={next} last={i === lesson.steps.length - 1} onBack={i > 0 ? () => setI(i - 1) : undefined} />
          )}
        </section>
        <div className="lesson-sim">
          <LiveScene engine={engine} lab={lab} experiment={!finished && step.kind === 'try' ? step.experiment ?? null : null} />
        </div>
      </div>
    </div>
  );
}

function StepView({ step, engine, lab, onNext, onBack, last }: { step: LessonStep; engine: AnyEngine; lab: LabDefinition; onNext: () => void; onBack?: () => void; last: boolean }) {
  const kicker = { read: 'Lee', predict: 'Predice', try: 'Pruébalo', quiz: 'Pregunta' }[step.kind];
  const icon = { read: 'book', predict: 'target', try: 'flask', quiz: 'help' }[step.kind];
  return (
    <>
      <span className="lesson-card__kicker"><Icon name={icon} size={15} />{kicker}</span>
      <h2 className="lesson-card__title">{step.title}</h2>
      {step.kind === 'read' && <ReadStep step={step} onNext={onNext} onBack={onBack} last={last} />}
      {step.kind === 'predict' && <PredictStep step={step} engine={engine} onNext={onNext} onBack={onBack} last={last} />}
      {step.kind === 'try' && <TryStep step={step} engine={engine} lab={lab} onNext={onNext} onBack={onBack} last={last} />}
      {step.kind === 'quiz' && <QuizStep step={step} onNext={onNext} onBack={onBack} last={last} />}
    </>
  );
}

function Foot({ onNext, onBack, canNext, last, extra }: { onNext: () => void; onBack?: () => void; canNext: boolean; last: boolean; extra?: React.ReactNode }) {
  return (
    <div className="lesson-card__foot">
      {onBack && <button type="button" className="btn btn--ghost" onClick={onBack}>Atrás</button>}
      <span className="lesson-card__spacer" />
      {extra}
      <button type="button" className="btn btn--primary" onClick={onNext} disabled={!canNext}>{last ? 'Terminar' : 'Siguiente'}<Icon name="arrowRight" size={16} /></button>
    </div>
  );
}

function ReadStep({ step, onNext, onBack, last }: { step: Extract<LessonStep, { kind: 'read' }>; onNext: () => void; onBack?: () => void; last: boolean }) {
  return (
    <>
      <p className="lesson-card__text">{step.body}</p>
      {step.tex && <div className="lesson-card__tex"><Tex tex={step.tex} display /></div>}
      <Foot onNext={onNext} onBack={onBack} canNext last={last} />
    </>
  );
}

function PredictStep({ step, engine, onNext, onBack, last }: { step: Extract<LessonStep, { kind: 'predict' }>; engine: AnyEngine; onNext: () => void; onBack?: () => void; last: boolean }) {
  useEngineFrames(engine, 6);
  const [text, setText] = useState('');
  const [revealed, setRevealed] = useState(false);
  const guess = Number(text.replace(',', '.'));
  const answer = step.answer(engine.params);
  const ok = Number.isFinite(guess) && Math.abs(guess - answer) <= Math.abs(answer) * step.tolerance;
  let measured: number | null = null;
  try { measured = step.measure({ params: engine.params, state: engine.state, runs: engine.runs }); } catch { measured = null; }
  return (
    <>
      <p className="lesson-card__text">{step.body}</p>
      <form className="predict" onSubmit={(e) => { e.preventDefault(); if (text.trim() !== '' && Number.isFinite(guess)) setRevealed(true); }}>
        <label className="field">
          <span className="field__label">{step.question}</span>
          <span className="value-input__field">
            <input className="input" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} disabled={revealed} aria-describedby="predict-unit" autoFocus />
            <span className="value-input__unit" id="predict-unit">{step.unit}</span>
          </span>
        </label>
        {!revealed && <button type="submit" className="btn btn--dark" disabled={text.trim() === '' || !Number.isFinite(guess)}>Comprobar mi predicción</button>}
      </form>
      {revealed && (
        <div className={`feedback ${ok ? 'feedback--ok' : 'feedback--ko'}`} role="status">
          <strong>{ok ? '¡Muy bien!' : 'Casi.'}</strong> La respuesta es {formatNumber(answer, 4)} {step.unit}. {step.explain}
        </div>
      )}
      {revealed && (
        <p className="lesson-card__hint">
          <Icon name="play" size={14} />Pulsa reproducir en la simulación para medirlo.
          {measured !== null && <> Medido: <strong>{formatNumber(measured, 4)} {step.unit}</strong>.</>}
        </p>
      )}
      <Foot onNext={onNext} onBack={onBack} canNext={revealed} last={last} />
    </>
  );
}

function TryStep({ step, engine, lab, onNext, onBack, last }: { step: Extract<LessonStep, { kind: 'try' }>; engine: AnyEngine; lab: LabDefinition; onNext: () => void; onBack?: () => void; last: boolean }) {
  const [hint, setHint] = useState(false);
  const result = useCheck(engine, step.check, step.title, () => toast('success', 'Conseguido', step.title));
  const ui = useMemo(() => createStore<Record<string, unknown>>({}), [engine]);
  const keys = step.controls ?? [];
  const params = engine.params as Record<string, unknown>;
  useEngineFrames(engine, 4);
  return (
    <>
      <p className="lesson-card__text">{step.body}</p>
      <p className="lesson-card__task">{step.task}</p>
      {keys[0] === '*' ? (
        <div className="lesson-controls">
          {lab.Controls && <lab.Controls engine={engine} level="explore" experiment={null} ui={ui} />}
          <ParamPanel engine={engine} level="explore" hiddenKeys={lab.hiddenParams} />
        </div>
      ) : keys.length > 0 && (
        <div className="lesson-controls">
          {keys.map((k) => {
            const spec = lab.model.params.find((p) => p.key === k);
            if (!spec) return null;
            if (spec.kind === 'number') return <NumberControl key={k} spec={shownSpec(spec, params)} value={params[k] as number} onChange={(n) => engine.update(k, n)} />;
            if (spec.kind === 'boolean') return <ToggleControl key={k} spec={spec} value={params[k] as boolean} onChange={(b) => engine.update(k, b)} />;
            return <SelectControl key={k} spec={spec} value={params[k] as string} onChange={(s) => engine.update(k, s)} />;
          })}
        </div>
      )}
      <div className={`feedback ${result.done ? 'feedback--ok' : ''}`} role="status">
        {result.done ? <><Icon name="checkCircle" size={16} /><strong>¡Conseguido!</strong></> : <><Icon name="stopwatch" size={16} />{result.progress ?? 'Aún no…'}</>}
      </div>
      {result.done && step.explain && <p className="lesson-card__explain">{step.explain}</p>}
      {!result.done && step.hint && (hint ? <p className="lesson-card__hint"><Icon name="bulb" size={14} />{step.hint}</p> : <button type="button" className="link" onClick={() => setHint(true)}>Ver una pista</button>)}
      <Foot onNext={onNext} onBack={onBack} canNext last={last}
        extra={!result.done ? <span className="muted small">Puedes seguir sin completarlo</span> : undefined} />
    </>
  );
}

function QuizStep({ step, onNext, onBack, last }: { step: Extract<LessonStep, { kind: 'quiz' }>; onNext: () => void; onBack?: () => void; last: boolean }) {
  const [a, setA] = useState<number | null>(null);
  const ok = a === step.correct;
  return (
    <>
      <p className="lesson-card__text"><strong>{step.question}</strong></p>
      <div className="question__options" role="group" aria-label="Opciones">
        {step.options.map((o, k) => (
          <button key={k} type="button" className={`option ${a !== null && k === step.correct ? 'is-correct' : ''} ${a === k && !ok ? 'is-wrong' : ''}`} aria-pressed={a === k} onClick={() => setA(k)}>
            {a !== null && k === step.correct && <Icon name="check" size={14} />}{a === k && !ok && <Icon name="x" size={14} />}{o}
          </button>
        ))}
      </div>
      {a !== null && <div className={`feedback ${ok ? 'feedback--ok' : 'feedback--ko'}`} role="status"><strong>{ok ? 'Correcto.' : 'No exactamente.'}</strong> {step.explain}</div>}
      <Foot onNext={onNext} onBack={onBack} canNext={a !== null} last={last} />
    </>
  );
}
