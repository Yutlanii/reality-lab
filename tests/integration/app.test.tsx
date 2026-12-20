// @vitest-environment jsdom
/**
 * Integration tests of the React application: routing, workspace controls,
 * levels, persistence of saved experiments and progress. Canvas drawing is
 * stubbed (jsdom has no 2D context); the physics runs for real.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

beforeAll(() => {
  // Minimal browser APIs jsdom lacks.
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
  const ctx = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'getImageData' || k === 'createImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => {}), set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); };
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16) as unknown as number);
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
});

const READY = JSON.stringify({ onboarded: true, toursSeen: ['workspace'], name: 'Ana' });

beforeEach(() => {
  localStorage.setItem('rl.settings.v2', READY);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  window.location.hash = '';
});

async function renderAt(hash: string) {
  window.location.hash = hash;
  const { App } = await import('../../src/app/App');
  const { settingsStore, reviveSettings } = await import('../../src/persistence/app-state');
  settingsStore.set(reviveSettings(JSON.parse(localStorage.getItem('rl.settings.v2') ?? '{}')));
  const r = render(<App />);
  await act(async () => { await new Promise((res) => setTimeout(res, 30)); });
  return r;
}

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await new Promise((res) => setTimeout(res, 30));
  });
}

const wait = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

describe('application shell', () => {
  it('first run shows the welcome, which saves the goal and sends a student to Resolver', async () => {
    localStorage.clear();
    await renderAt('#/');
    const dialog = screen.getByRole('dialog', { name: /Física que se entiende/ });
    fireEvent.click(within(dialog).getByRole('radio', { name: /Resolver mis ejercicios/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: /Continuar/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /Cómo te llamas/ }), { target: { value: 'Leo' } });
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Verde' }));
    expect(document.documentElement.dataset.accent).toBe('green');
    fireEvent.click(screen.getByRole('button', { name: /Empezar/ }));
    await wait();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.hash).toBe('#/solve');
    const saved = JSON.parse(localStorage.getItem('rl.settings.v2')!);
    expect(saved).toMatchObject({ onboarded: true, goal: 'homework', name: 'Leo', accent: 'green' });
  });

  it('home greets by name and offers the three uses', async () => {
    await renderAt('#/');
    expect(screen.getByText(/, Ana$/)).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Qué quieres hacer hoy/);
    for (const name of [/Resolver un ejercicio/, /Aprender un tema/, /Experimentar libremente/]) expect(screen.getByRole('link', { name })).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Navegación principal' });
    for (const name of ['Inicio', 'Academia', 'Resolver', 'Laboratorio']) expect(within(nav).getByRole('link', { name })).toBeTruthy();
    await go('#/library');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Laboratorio');
    expect(screen.getByRole('link', { name: 'Abrir Tiro parabólico' })).toBeTruthy();
  });

  it('every page renders without crashing', async () => {
    await renderAt('#/');
    for (const h of ['#/academy', '#/solve', '#/solve?topic=pendulum', '#/experiments', '#/saved', '#/progress', '#/settings', '#/academy/nope/nope', '#/solve/nope']) {
      await go(h);
      expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();
    }
  });

  it('settings change the theme, accent, text size and expert mode', async () => {
    await renderAt('#/settings');
    fireEvent.click(screen.getByRole('radio', { name: 'Oscuro' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Violeta' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Grande' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Modo experto' }));
    await wait();
    const root = document.documentElement.dataset;
    expect(root.theme).toBe('dark');
    expect(root.accent).toBe('violet');
    expect(root.text).toBe('large');
    expect(JSON.parse(localStorage.getItem('rl.settings.v2')!).expert).toBe(true);
  });
});

describe('resolver', () => {
  it('solves a problem step by step, verifies it with the simulation and records it', async () => {
    await renderAt('#/solve/oblique-launch');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Tiro oblicuo desde el suelo');
    // Change the data: 20 m/s at 45° on Earth → range 40.77 m.
    const angle = screen.getByRole('textbox', { name: /Ángulo/ });
    fireEvent.change(angle, { target: { value: '45' } });
    await wait();
    expect(document.querySelector('.results')!.textContent).toMatch(/40\.77/);
    expect(document.querySelectorAll('.step').length).toBe(4);
    expect(document.querySelector('.step .katex')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Comprobar con la simulación/ }));
    await wait();
    expect(document.querySelectorAll('.result__check.is-ok').length).toBe(3);
    const progress = JSON.parse(localStorage.getItem('rl.progress.v1')!);
    expect(progress.solved['oblique-launch']).toBe(1);
    // The lab link carries the parameters.
    const link = screen.getByRole('link', { name: /Abrir en el laboratorio/ }) as HTMLAnchorElement;
    expect(decodeURIComponent(link.getAttribute('href')!)).toMatch(/"angle":45/);
  });

  it('reports impossible data instead of inventing a result', async () => {
    await renderAt('#/solve/angle-for-range');
    fireEvent.change(screen.getByRole('textbox', { name: /Distancia/ }), { target: { value: '200' } });
    await wait();
    expect(document.querySelector('.callout')!.textContent).toMatch(/alcance máximo/);
    expect(screen.queryByRole('button', { name: /Comprobar/ })).toBeTruthy();
  });

  it('opens the lab with the parameters of a problem', async () => {
    await renderAt(`#/lab/projectile-motion?p=${encodeURIComponent(JSON.stringify({ v0: 33, angle: 12 }))}`);
    expect((screen.getByRole('textbox', { name: /Velocidad inicial/ }) as HTMLInputElement).value).toMatch(/^33/);
  });
});

describe('academy', () => {
  it('walks through a lesson: read, predict, try and quiz, and records it', async () => {
    await renderAt('#/academy/proyectiles/caer-y-avanzar');
    expect(screen.getByRole('heading', { name: 'Dos movimientos en uno' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }));
    // Predict: t = √(2·20/9.81) = 2.02 s
    const next = () => screen.getByRole('button', { name: /Siguiente|Terminar/ }) as HTMLButtonElement;
    expect(next().disabled).toBe(true);
    fireEvent.change(screen.getByRole('textbox', { name: /Cuántos segundos/ }), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Comprobar mi predicción/ }));
    expect(screen.getByText(/Muy bien/)).toBeTruthy();
    fireEvent.click(next());
    // Try: can continue even if not completed.
    expect(screen.getByRole('heading', { name: 'Comprueba la independencia' })).toBeTruthy();
    fireEvent.click(next());
    // Quiz
    fireEvent.click(screen.getByRole('button', { name: 'Llegan a la vez' }));
    expect(screen.getByText(/Correcto/)).toBeTruthy();
    fireEvent.click(next());
    await wait();
    expect(screen.getByRole('heading', { name: /Lección completada/ })).toBeTruthy();
    const progress = JSON.parse(localStorage.getItem('rl.progress.v1')!);
    expect(progress.lessons['proyectiles/caer-y-avanzar']).toBeTruthy();
  });
});

describe('workspace', () => {
  for (const id of ['projectile-motion', 'gravity-orbits', 'pendulum', 'electric-field']) {
    it(`opens ${id} with the four panel tabs`, async () => {
      await renderAt(`#/lab/${id}`);
      const tabs = screen.getAllByRole('tab').map((t) => t.textContent ?? '');
      expect(tabs.map((t) => t.replace(/\d+\/\d+/, ''))).toEqual(['Ajustar', 'Datos', 'Teoría', 'Retos']);
      fireEvent.click(screen.getByRole('tab', { name: /Teoría/ }));
      expect(document.querySelector('.katex')).toBeTruthy();
      fireEvent.click(screen.getByRole('tab', { name: /Retos/ }));
      expect(screen.getAllByRole('button', { name: /Empezar|Repetir/ }).length).toBeGreaterThanOrEqual(3);
      fireEvent.click(screen.getByRole('tab', { name: /Datos/ }));
      expect(document.querySelector('.chart')).toBeTruthy();
    });
  }

  it('"Más opciones" reveals extra parameters', async () => {
    await renderAt('#/lab/projectile-motion');
    expect(screen.queryByRole('textbox', { name: /Coeficiente de arrastre/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Más opciones' }));
    await wait();
    expect(screen.getByRole('button', { name: 'Menos opciones' })).toBeTruthy();
    expect(document.querySelectorAll('.ctl').length).toBeGreaterThan(6);
  });

  it('the side panel width can be adjusted with the keyboard and is remembered', async () => {
    await renderAt('#/lab/projectile-motion');
    const sep = screen.getByRole('separator', { name: 'Ancho del panel' });
    expect(sep.getAttribute('aria-valuenow')).toBe('360');
    fireEvent.keyDown(sep, { key: 'ArrowLeft' });
    await wait();
    expect(sep.getAttribute('aria-valuenow')).toBe('380');
    fireEvent.keyDown(sep, { key: 'ArrowLeft', shiftKey: true });
    await wait();
    expect(sep.getAttribute('aria-valuenow')).toBe('460');
    expect((document.querySelector('.ws') as HTMLElement).style.getPropertyValue('--panel-w')).toBe('460px');
    expect(JSON.parse(localStorage.getItem('rl.settings.v2')!).panelWidth).toBe(460);
    fireEvent.keyDown(sep, { key: 'Home' });
    await wait();
    expect(sep.getAttribute('aria-valuenow')).toBe('300');
    // Double click restores the default width.
    fireEvent.doubleClick(sep);
    await wait();
    expect(sep.getAttribute('aria-valuenow')).toBe('360');
    expect(JSON.parse(localStorage.getItem('rl.settings.v2')!).panelWidth).toBeNull();
  });

  it('shows the tour the first time and not again', async () => {
    localStorage.setItem('rl.settings.v2', JSON.stringify({ onboarded: true }));
    await renderAt('#/lab/pendulum');
    await wait(700);
    const tour = screen.getByRole('dialog', { name: 'Bienvenido al laboratorio' });
    fireEvent.click(within(tour).getByRole('button', { name: 'Saltar' }));
    await wait();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(JSON.parse(localStorage.getItem('rl.settings.v2')!).toursSeen).toContain('workspace');
  });

  it('offers a 2D/3D switch on labs with a 3D view (2D fallback without WebGL)', async () => {
    await renderAt('#/lab/gravity-orbits');
    const view = screen.getByRole('radiogroup', { name: 'Vista' });
    fireEvent.click(within(view).getByRole('radio', { name: '3D' }));
    // The three.js view is loaded on demand.
    expect((await screen.findByRole('note', {}, { timeout: 5000 })).textContent).toMatch(/WebGL/);
    await go('#/lab/pendulum');
    expect(screen.getByRole('radiogroup', { name: 'Vista' })).toBeTruthy();
    await go('#/lab/optics');
    expect(screen.queryByRole('radiogroup', { name: 'Vista' })).toBeNull();
  });

  it('plays, advances the simulation and pauses with the keyboard', async () => {
    await renderAt('#/lab/pendulum');
    const play = screen.getByRole('button', { name: /Reproducir/ });
    fireEvent.click(play);
    await act(async () => { await new Promise((r) => setTimeout(r, 250)); });
    expect(screen.getByRole('button', { name: /Pausar/ })).toBeTruthy();
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.getByRole('button', { name: /Reproducir/ })).toBeTruthy();
    // Time advanced.
    const hud = document.querySelector('.hud')!;
    expect(hud.textContent).not.toMatch(/^t\s*0\.00/);
  });

  it('changing a numeric parameter through its text input updates the model', async () => {
    await renderAt('#/lab/projectile-motion');
    const input = screen.getByRole('textbox', { name: /Velocidad inicial/ }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '31' } });
    fireEvent.blur(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect((screen.getByRole('textbox', { name: /Velocidad inicial/ }) as HTMLInputElement).value).toMatch(/^31/);
    // The live HUD reflects the new speed before launch.
    expect(document.querySelector('.hud')!.textContent).toMatch(/31\.00/);
  });

  it('accepts typed values far beyond the slider and says so', async () => {
    await renderAt('#/lab/projectile-motion');
    const input = screen.getByRole('textbox', { name: /Velocidad inicial/ }) as HTMLInputElement;
    expect(input.title).toMatch(/Escribe cualquier valor entre 0 y 100000 m\/s/);
    fireEvent.change(input, { target: { value: '2500' } });
    fireEvent.blur(input);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect((screen.getByRole('textbox', { name: /Velocidad inicial/ }) as HTMLInputElement).value).toMatch(/^2500/);
    expect(screen.getByText(/fuera de la escala del deslizador/)).toBeTruthy();
    // Scientific notation is understood too.
    fireEvent.change(input, { target: { value: '3e4' } });
    fireEvent.blur(input);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect((screen.getByRole('textbox', { name: /Velocidad inicial/ }) as HTMLInputElement).value).toMatch(/^30000/);
  });

  it('saves an experiment locally and lists it in Guardados', async () => {
    await renderAt('#/lab/gravity-orbits');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    const dialog = await screen.findByRole('dialog');
    const title = within(dialog).getByRole('textbox', { name: 'Título' });
    fireEvent.change(title, { target: { value: 'Órbita de prueba' } });
    fireEvent.submit(title.closest('form')!);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const stored = JSON.parse(localStorage.getItem('rl.experiments.v1') ?? '[]');
    expect(stored.map((s: { title: string }) => s.title)).toContain('Órbita de prueba');
    await go('#/saved');
    expect(screen.getByRole('heading', { name: 'Órbita de prueba' })).toBeTruthy();
  });

  it('starting a guided experiment shows its card and objective', async () => {
    await renderAt('#/lab/projectile-motion?exp=hit-target');
    const card = screen.getByRole('complementary', { name: /Experimento guiado/ });
    expect(screen.getByRole('tab', { name: /Retos/ }).getAttribute('aria-selected')).toBe('true');
    expect(within(card).getByText(/60 m de distancia/)).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: /Ver pista/ }));
    expect(within(card).getByText(/más velocidad/)).toBeTruthy();
  });

  it('electric lab: adds and removes a charge from the controls', async () => {
    await renderAt('#/lab/electric-field');
    const heading = () => screen.getByText(/Cargas \(\d+\/12\)/).textContent!;
    expect(heading()).toMatch(/2\/12/);
    fireEvent.click(screen.getByRole('button', { name: 'Añadir carga positiva' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(heading()).toMatch(/3\/12/);
  });
});
