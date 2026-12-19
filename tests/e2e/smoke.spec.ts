import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** Fail the test on any console error or uncaught exception. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

const LABS = [
  { id: 'projectile-motion', title: 'Tiro parabólico' },
  { id: 'gravity-orbits', title: 'Gravedad y órbitas' },
  { id: 'pendulum', title: 'Péndulo' },
  { id: 'electric-field', title: 'Campo eléctrico' },
  { id: 'inclined-plane', title: 'Plano inclinado' },
  { id: 'spring', title: 'Muelle y MAS' },
  { id: 'collisions', title: 'Choques y momento' },
  { id: 'circuits', title: 'Circuitos eléctricos' },
  { id: 'magnetic-field', title: 'Campo magnético' },
  { id: 'waves', title: 'Ondas en una cuerda' },
  { id: 'optics', title: 'Óptica geométrica' },
  { id: 'ideal-gas', title: 'Gas ideal' },
  { id: 'photoelectric', title: 'Efecto fotoeléctrico' },
  { id: 'relativity', title: 'Relatividad especial' },
];

/** Each test gets a fresh browser context; start as a returning user (welcome and tour seen), except the first-run test. */
test.beforeEach(async ({ page }, info) => {
  if (info.title.startsWith('first run')) return;
  await page.addInitScript(() => {
    if (!localStorage.getItem('rl.settings.v2')) localStorage.setItem('rl.settings.v2', JSON.stringify({ onboarded: true, toursSeen: ['workspace'] }));
  });
});

test('first run: welcome → goal → Academia', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#/');
  const welcome = page.getByRole('dialog', { name: /Física que se entiende/ });
  await expect(welcome).toBeVisible();
  await welcome.getByRole('radio', { name: /Preparar un examen/ }).click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('textbox', { name: /Cómo te llamas/ }).fill('Sam');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Academia' })).toBeVisible();
  await page.getByRole('link', { name: 'Inicio', exact: true }).click();
  await expect(page.getByText(/, Sam$/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('navigation: home → each section → each lab', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Qué quieres hacer hoy');
  const nav = page.getByRole('navigation', { name: 'Navegación principal' });
  for (const name of ['Academia', 'Resolver', 'Laboratorio']) {
    await nav.getByRole('link', { name, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  }
  for (const lab of LABS) {
    await page.goto('/#/library');
    await page.getByRole('link', { name: `Abrir ${lab.title}` }).click();
    await expect(page.getByRole('heading', { level: 1, name: lab.title })).toBeVisible();
    await expect(page.locator('.scene__canvas')).toBeVisible();
    // Run it briefly: no runtime errors in the model or the drawing.
    // (The electric field lab has nothing to animate until a test charge is launched.)
    const play = page.getByRole('button', { name: /^Reproducir/ });
    if (await play.isEnabled()) {
      await play.click();
      await page.waitForTimeout(300);
    }
  }
  expect(errors).toEqual([]);
});

test('the magnetic field lab opens its 3D view', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#/lab/magnetic-field');
  await page.getByRole('radio', { name: '3D' }).click();
  await expect(page.locator('canvas').first()).toBeVisible();
  await page.getByRole('button', { name: /^Reproducir/ }).click();
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

test('Resolver: change the data, verify with the simulation, watch it, open it in the lab', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#/solve');
  await page.getByRole('link', { name: /Tiro horizontal desde una altura/ }).click();
  await page.getByRole('textbox', { name: /Altura/ }).fill('45');
  // t = √(2·45/9.81) = 3.029 s
  await expect(page.locator('.results')).toContainText('3.029');
  await page.getByRole('button', { name: /Comprobar con la simulación/ }).click();
  await expect(page.locator('.result__check.is-ok')).toHaveCount(3);
  await page.getByRole('button', { name: /Verlo en movimiento/ }).click();
  await expect(page.locator('.problem-sim .scene__canvas')).toBeVisible();
  await page.getByRole('link', { name: /Abrir en el laboratorio/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tiro parabólico' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: /Altura inicial/ })).toHaveValue(/^45/);
  expect(errors).toEqual([]);
});

test('Academia: complete a lesson and see it in progress', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#/academy/pendulo/ritmo');
  await expect(page.getByRole('heading', { name: 'La fórmula del periodo' })).toBeVisible();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('textbox', { name: /Cuántos segundos/ }).fill('2.01');
  await page.getByRole('button', { name: 'Comprobar mi predicción' }).click();
  await expect(page.getByText('¡Muy bien!')).toBeVisible();
  // Measure it for real in the embedded simulation.
  await page.getByRole('combobox', { name: 'Velocidad de simulación' }).selectOption({ label: '4×' });
  await page.getByRole('button', { name: /Reproducir/ }).click();
  await expect(page.locator('.lesson-card__hint')).toContainText('Medido', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'Siguiente' }).click();
  await page.getByRole('button', { name: 'No cambia' }).click();
  await page.getByRole('button', { name: 'Terminar' }).click();
  await expect(page.getByRole('heading', { name: '¡Lección completada!' })).toBeVisible();
  await page.goto('/#/progress');
  await expect(page.locator('.stat').first()).toContainText('1');
  expect(errors).toEqual([]);
});

test('play / pause / reset change the simulated time', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#/lab/pendulum');
  const time = page.locator('.hud__item').first().locator('.hud__val');
  await expect(time).toHaveText('0.00');
  await page.getByRole('button', { name: /Reproducir/ }).click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: /Pausar/ }).click();
  const t1 = Number(await time.textContent());
  expect(t1).toBeGreaterThan(0.2);
  await page.waitForTimeout(300);
  expect(Number(await time.textContent())).toBe(t1); // paused: no change
  await page.locator('.scene__canvas').click({ position: { x: 20, y: 200 } });
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  expect(Number(await time.textContent())).toBeGreaterThan(t1);
  await page.getByRole('button', { name: /Reiniciar/ }).click();
  await expect(time).toHaveText('0.00');
  expect(errors).toEqual([]);
});

test('a projectile launch finishes and fills its charts and measurements', async ({ page }) => {
  await page.goto('/#/lab/projectile-motion');
  await page.getByRole('combobox', { name: 'Velocidad de simulación' }).selectOption({ label: '4×' });
  await page.getByRole('button', { name: /Reproducir/ }).click();
  await expect(page.locator('.outcome')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('tab', { name: /Datos/ }).click();
  await expect(page.locator('.chart__empty')).toHaveCount(0);
  await expect(page.locator('.ws-panel__body')).toContainText('Alcance');
});

test('the side panel can be widened by dragging its edge, and the charts follow', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#/lab/projectile-motion');
  await page.getByRole('tab', { name: /Datos/ }).click();
  const panel = page.locator('.ws-panel');
  const chart = page.locator('.chart canvas').first();
  await expect(chart).toBeVisible();
  const w0 = (await panel.boundingBox())!.width;
  const c0 = (await chart.boundingBox())!.width;
  const sep = page.getByRole('separator', { name: 'Ancho del panel' });
  const b = (await sep.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x - 200, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await panel.boundingBox())!.width).toBeGreaterThan(w0 + 150);
  await expect.poll(async () => (await chart.boundingBox())!.width).toBeGreaterThan(c0 + 100);
  // Remembered after a reload.
  await page.reload();
  await page.getByRole('tab', { name: /Datos/ }).click();
  await expect.poll(async () => (await page.locator('.ws-panel').boundingBox())!.width).toBeGreaterThan(w0 + 150);
  // It never takes more than 60 % of the workspace.
  const b2 = (await sep.boundingBox())!;
  await page.mouse.move(b2.x + 5, b2.y + 200);
  await page.mouse.down();
  await page.mouse.move(10, b2.y + 200, { steps: 8 });
  await page.mouse.up();
  const ws = (await page.locator('.ws').boundingBox())!.width;
  expect((await page.locator('.ws-panel').boundingBox())!.width).toBeLessThanOrEqual(ws * 0.6 + 2);
  expect(errors).toEqual([]);
});

test('3D view renders with WebGL and can go back to 2D', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#/lab/gravity-orbits');
  await page.getByRole('radio', { name: '3D' }).click();
  await expect(page.locator('.scene--3d canvas')).toBeVisible();
  await page.getByRole('button', { name: /Reproducir/ }).click();
  await page.waitForTimeout(500);
  await page.getByRole('radio', { name: '2D' }).click();
  await expect(page.locator('.scene--3d')).toHaveCount(0);
  await expect(page.locator('.scene__canvas')).toBeVisible();
  expect(errors).toEqual([]);
});

test('guided challenge: hit the target and get the explanation', async ({ page }) => {
  await page.goto('/#/lab/projectile-motion?exp=hit-target');
  const card = page.getByRole('complementary', { name: /Experimento guiado/ });
  await expect(card).toContainText('60 m');
  await page.getByRole('tab', { name: /Ajustar/ }).click();
  // v0 = 27.2 m/s at 45° passes through (60, 12).
  const v0 = page.getByRole('textbox', { name: /Velocidad inicial/ });
  await v0.fill('27.2');
  await v0.press('Enter');
  const angle = page.getByRole('textbox', { name: /Ángulo de lanzamiento/ });
  await angle.fill('45');
  await angle.press('Enter');
  await page.getByRole('combobox', { name: 'Velocidad de simulación' }).selectOption({ label: '4×' });
  await page.getByRole('button', { name: /Reproducir/ }).click();
  await expect(card).toContainText('¡Conseguido!', { timeout: 15_000 });
  await page.goto('/#/progress');
  await expect(page.locator('.stat').nth(2)).toContainText('1');
});

test('electric lab: add a charge and place a probe', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/#/lab/electric-field');
  await expect(page.getByText('Cargas (2/12)')).toBeVisible();
  await page.getByRole('button', { name: 'Añadir carga positiva' }).click();
  await expect(page.getByText('Cargas (3/12)')).toBeVisible();
  await page.getByRole('button', { name: /Colocar A/ }).click();
  const canvas = page.locator('.scene__canvas');
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width * 0.5, y: box.height * 0.3 } });
  await expect(page.locator('.ws-panel')).not.toContainText('A sin colocar');
  expect(errors).toEqual([]);
});

test('save, export, import and reopen an experiment', async ({ page }) => {
  await page.goto('/#/lab/gravity-orbits');
  await page.getByRole('button', { name: 'Órbita elíptica' }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Título' }).fill('E2E órbita');
  await dialog.getByRole('button', { name: 'Guardar' }).click();
  await page.goto('/#/saved');
  await expect(page.getByRole('heading', { name: 'E2E órbita' })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar E2E órbita' }).click(),
  ]);
  const path = await download.path();
  const json = JSON.parse(readFileSync(path!, 'utf8'));
  expect(json.format).toMatch(/reality-lab/);

  await page.evaluate(() => localStorage.removeItem('rl.experiments.v1'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'E2E órbita' })).toHaveCount(0);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Importar/ }).click();
  await (await chooser).setFiles(path!);
  const report = page.getByRole('dialog', { name: 'Resultado de la importación' });
  await expect(report).toContainText('1 experimento(s) importado(s)');
  await report.getByRole('button', { name: 'Aceptar' }).click();
  await expect(page.getByRole('heading', { name: 'E2E órbita' })).toBeVisible();

  await page.getByRole('button', { name: 'Abrir E2E órbita' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Gravedad y órbitas' })).toBeVisible();
});

test('mobile: bottom navigation, stage above the panel', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/');
  const nav = page.getByRole('navigation', { name: 'Navegación principal' });
  const navBox = (await nav.boundingBox())!;
  expect(navBox.y).toBeGreaterThan(700);
  await page.goto('/#/lab/pendulum');
  await expect(page.locator('.scene__canvas')).toBeVisible();
  await expect(page.locator('.ws-panel')).toBeVisible();
  const stage = (await page.locator('.ws-stage').boundingBox())!;
  const panel = (await page.locator('.ws-panel').boundingBox())!;
  expect(panel.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
});
