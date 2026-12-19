import { useEffect, useRef, useState } from 'react';
import { ACCENTS, GOALS, settingsStore, updateSettings, type Accent, type Goal, type Settings } from '../../persistence/app-state';
import { Icon, LogoMark } from '../../components/Icon';
import { navigate, type Route } from '../../app/router';

const DESTINATION: Record<Goal, Route> = {
  homework: { name: 'solve' },
  exam: { name: 'academy' },
  learn: { name: 'academy' },
  teach: { name: 'library' },
};

/**
 * First-run welcome: what do you want to do, a name and level, and your colours.
 * Everything can be changed later in Ajustes.
 */
export function Onboarding() {
  const initial = settingsStore.get();
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState<Goal>(initial.goal);
  const [name, setName] = useState(initial.name);
  const [expert, setExpert] = useState(initial.expert);
  const [accent, setAccent] = useState<Accent>(initial.accent);
  const [theme, setTheme] = useState<Settings['theme']>(initial.theme);
  const boxRef = useRef<HTMLDivElement>(null);

  // Live preview of colour choices.
  useEffect(() => { updateSettings({ accent, theme }); }, [accent, theme]);
  useEffect(() => { boxRef.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus(); }, [step]);

  const finish = (go: boolean) => {
    updateSettings({ goal, name: name.trim(), expert, accent, theme, onboarded: true });
    if (go) navigate(DESTINATION[goal]);
  };

  const steps = ['Objetivo', 'Tu nivel', 'Tus colores'];
  return (
    <div className="onboard" role="dialog" aria-modal="true" aria-labelledby="onboard-title">
      <div className="onboard__box" ref={boxRef}>
        <header className="onboard__head">
          <LogoMark size={36} />
          <ol className="onboard__steps" aria-label="Pasos">
            {steps.map((s, i) => <li key={s} className={i === step ? 'is-current' : i < step ? 'is-done' : ''} aria-current={i === step ? 'step' : undefined}>{s}</li>)}
          </ol>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => finish(false)}>Saltar</button>
        </header>

        {step === 0 && (
          <section className="onboard__body">
            <h1 id="onboard-title">Física que se entiende viéndola ocurrir</h1>
            <p className="onboard__lead">Reality Lab resuelve problemas de física paso a paso y los comprueba con simulaciones reales. ¿Para qué lo vas a usar?</p>
            <div className="goal-grid" role="radiogroup" aria-label="Objetivo">
              {GOALS.map((g, i) => (
                <button key={g.value} type="button" role="radio" aria-checked={goal === g.value} className={`goal ${goal === g.value ? 'is-active' : ''}`}
                  onClick={() => setGoal(g.value)} data-autofocus={i === 0 ? true : undefined}>
                  <span className="goal__icon"><Icon name={g.icon} size={22} /></span>
                  <span className="goal__label">{g.label}</span>
                  <span className="goal__desc">{g.description}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {step === 1 && (
          <section className="onboard__body">
            <h1 id="onboard-title">Cuéntanos un poco de ti</h1>
            <label className="field onboard__name">
              <span className="field__label">¿Cómo te llamas? (opcional)</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Tu nombre" data-autofocus />
            </label>
            <div className="level-grid" role="radiogroup" aria-label="Nivel">
              <button type="button" role="radio" aria-checked={!expert} className={`goal ${!expert ? 'is-active' : ''}`} onClick={() => setExpert(false)}>
                <span className="goal__label">Estoy empezando</span>
                <span className="goal__desc">Controles esenciales, explicaciones claras. Secundaria y bachillerato.</span>
              </button>
              <button type="button" role="radio" aria-checked={expert} className={`goal ${expert ? 'is-active' : ''}`} onClick={() => setExpert(true)}>
                <span className="goal__label">Tengo base</span>
                <span className="goal__desc">Todos los parámetros, ecuaciones completas y detalles numéricos. Universidad.</span>
              </button>
            </div>
          </section>
        )}

        {step === 2 && (
          <section className="onboard__body">
            <h1 id="onboard-title">Hazlo tuyo</h1>
            <p className="onboard__lead">Elige un color y el modo de la pantalla. Se aplica al momento.</p>
            <div className="swatches" role="radiogroup" aria-label="Color de acento">
              {ACCENTS.map((a, i) => (
                <button key={a.value} type="button" role="radio" aria-checked={accent === a.value} aria-label={a.label} title={a.label}
                  className={`swatch-btn ${accent === a.value ? 'is-active' : ''}`} style={{ ['--sw' as string]: a.swatch }} onClick={() => setAccent(a.value)} data-autofocus={i === 0 ? true : undefined}>
                  {accent === a.value && <Icon name="check" size={18} />}
                </button>
              ))}
            </div>
            <div className="segmented onboard__theme" role="radiogroup" aria-label="Modo de pantalla">
              {([['light', 'Claro'], ['dark', 'Oscuro'], ['system', 'Como el sistema']] as const).map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={theme === v} className={`segmented__item ${theme === v ? 'is-active' : ''}`} onClick={() => setTheme(v)}>{l}</button>
              ))}
            </div>
          </section>
        )}

        <footer className="onboard__foot">
          {step > 0 ? <button type="button" className="btn btn--ghost" onClick={() => setStep(step - 1)}>Atrás</button> : <span />}
          {step < 2
            ? <button type="button" className="btn btn--primary btn--lg" onClick={() => setStep(step + 1)}>Continuar<Icon name="arrowRight" /></button>
            : <button type="button" className="btn btn--primary btn--lg" onClick={() => finish(true)}>Empezar<Icon name="arrowRight" /></button>}
        </footer>
      </div>
    </div>
  );
}
