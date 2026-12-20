# Añadir una simulación

Un laboratorio nuevo se compone de dos archivos y una línea en el registro. El motor, el panel de parámetros, la reproducción, las gráficas, las mediciones, las ecuaciones, los experimentos guiados, el guardado y la importación funcionan sin más cambios.

Usaremos como ejemplo un **oscilador masa-muelle** (`spring`). El laboratorio real está en `src/simulations/spring/` y es más completo que este esquema: úsalo (o cualquiera de los 14) como referencia.

## 1. El modelo (`src/simulations/spring/model.ts`)

TypeScript puro, sin React ni DOM.

```ts
import type { SimulationModel } from '../core/types';
import { RK4 } from '../core/numerics';
import { validateScalars } from '../core/validation';

export interface SpringParams { k: number; m: number; x0: number; c: number; showVelocity: boolean }
export interface SpringState { t: number; y: Float64Array /* [x, v] */ }

const defaults: SpringParams = { k: 10, m: 1, x0: 0.2, c: 0, showVelocity: true };
const rk = new RK4(2);

export const springModel: SimulationModel<SpringParams, SpringState> = {
  id: 'spring',
  version: 1,
  meta: { title: 'Spring Lab', shortTitle: 'Muelle', area: 'Oscilaciones y ondas', accent: '--lab-spring', summary: '…', difficulty: 'Inicial', durationMin: 10, objectives: ['…'] },
  groups: [{ id: 'system', label: 'Sistema' }, { id: 'view', label: 'Visualización' }],
  params: [
    { kind: 'number', key: 'k', label: 'Constante elástica', symbol: 'k', unit: 'N/m', min: 0.1, max: 1000, step: 0.1, scale: 'log', precision: 1, group: 'system', level: 'explore' },
    { kind: 'number', key: 'm', label: 'Masa', symbol: 'm', unit: 'kg', min: 0.01, max: 100, step: 0.01, scale: 'log', precision: 2, group: 'system', level: 'explore' },
    { kind: 'number', key: 'x0', label: 'Elongación inicial', symbol: 'x₀', unit: 'm', min: -1, max: 1, step: 0.01, precision: 2, group: 'system', level: 'explore' },
    { kind: 'number', key: 'c', label: 'Amortiguamiento', symbol: 'c', unit: 'kg/s', min: 0, max: 50, step: 0.1, precision: 1, group: 'system', level: 'learn' },
    { kind: 'boolean', key: 'showVelocity', label: 'Vector velocidad', group: 'view', level: 'explore', resets: false },
  ],
  defaults,
  presets: [{ id: 'stiff', label: 'Muelle rígido', params: { k: 200 } }],
  validate: (raw) => validateScalars(raw, springModel.params, defaults),
  createState: (p) => ({ t: 0, y: Float64Array.of(p.x0, 0) }),
  cloneState: (s) => ({ t: s.t, y: s.y.slice() }),
  step(s, p, dt) {
    rk.step((_t, y, out) => { out[0] = y[1]!; out[1] = (-p.k * y[0]! - p.c * y[1]!) / p.m; }, s.t, s.y, dt);
    s.t += dt;
  },
  dt: (p) => Math.min(1e-3, 2 * Math.PI * Math.sqrt(p.m / p.k) / 2000),
  stepQuantum: () => 1 / 60,
  defaultSpeed: () => 1,
  time: (s) => s.t,
  status: () => ({ finished: false }),
  measurements: (s, p) => [ /* { id: 'x', label: 'Posición', symbol: 'x', unit: 'm', value: s.y[0]!, level: 'explore', kind: 'live' } */ ],
  series: [ /* { id: 'x', label: 'x', unit: 'm', color: '--sci-position', sample: (s) => s.y[0]! } */ ],
  charts: [ /* { id: 'x', title: 'Posición x(t)', x: 't', y: ['x'], level: 'explore' } */ ],
  diagnostics: () => [],
  summarize: (s) => ({ x: s.y[0]! }),
  experiments: [ /* al menos 3 */ ],
  learning: { /* summary, equations, variables, concepts, questions, assumptions, limitations, numerics, references */ } as never,
};
```

Reglas:

- **`step` no asigna memoria**: modifica el estado en su sitio. Reutiliza buffers.
- **`validate` es la única puerta de entrada** para parámetros (UI, archivos, sesión). Debe aceptar cualquier `unknown` y devolver parámetros válidos y la lista de problemas. Para parámetros estructurados (listas) valida aparte, como hace `electric-field/model.ts` con las cargas.
- **`resets: false`** en parámetros que no cambian la física (visualización), para no reiniciar al tocarlos.
- **`level`** decide en qué nivel aparece cada parámetro, medición, gráfica o ecuación (`explore` ⊂ `learn` ⊂ `advanced`).
- **Colores** por nombre de token (`'--sci-velocity'`), nunca valores hexadecimales: así funcionan ambos temas.
- **Eventos dentro del paso** (impactos, cruces): localízalos con `hermiteCrossing` de `core/numerics.ts` para que el instante no dependa de Δt.
- **Experimentos guiados**: `setup` (parámetros iniciales), `instructions`, `hints`, `explanation` y `check(ctx)`, que recibe parámetros, estado y ejecuciones archivadas y devuelve `{ done, progress?, score? }`. La comprobación debe basarse en resultados de la simulación, no en que el usuario pulse botones.
- **Ecuaciones** en TeX (KaTeX); `live` devuelve la ecuación con los valores actuales sustituidos.
- **Versiona** el módulo (`version`). Si cambias el significado de un parámetro, sube la versión y añade `migrate(params, fromVersion)`.

## 2. La vista (`src/simulations/spring/view.tsx`)

```tsx
import { SceneCanvas } from '../../rendering/canvas2d/SceneCanvas';
import { ThumbnailCanvas } from '../../components/scientific/Thumbnail';
import { color } from '../../rendering/theme';
import type { LabDefinition, LabViewProps } from '../view-types';
import { springModel, type SpringParams, type SpringState } from './model';

function Scene({ engine }: LabViewProps<SpringParams, SpringState>) {
  return (
    <SceneCanvas
      engine={engine}
      ariaLabel="Oscilador masa-muelle"
      fitBounds={() => ({ xmin: -1.2, xmax: 1.2, ymin: -0.6, ymax: 0.6 })}
      draw={(ctx, cam) => {
        const x = cam.toScreenX(engine.state.y[0]!);
        const y = cam.toScreenY(0);
        ctx.fillStyle = color('--sci-position');
        ctx.beginPath(); ctx.arc(x, y, 10, 0, Math.PI * 2); ctx.fill();
      }}
    />
  );
}

function Thumbnail({ className }: { className?: string }) {
  return <ThumbnailCanvas className={className} label="Masa unida a un muelle" draw={(ctx, w, h) => { /* dibujo estático */ }} />;
}

export const springLab: LabDefinition = {
  model: springModel,
  Scene: Scene as LabDefinition['Scene'],
  Thumbnail,
};
```

`SceneCanvas` ya resuelve el redimensionado, el HiDPI, el zoom y desplazamiento, el arrastre (`interaction.hitTest/drag`), el teclado y el redibujo bajo demanda. Interpola con `engine.prevState` y `engine.alpha` si quieres un movimiento suave a velocidades bajas.

## 3. Registro (`src/simulations/registry.ts`)

```ts
import { springLab } from './spring/view';
export const LABS: LabDefinition[] = [projectileLab, orbitLab, pendulumLab, electricLab, springLab];
```

Si quieres un color de identidad propio, añade `--lab-spring` a `tokens.css` (tema oscuro y claro) y úsalo en `meta.accent`.

`meta.area` debe ser el título de una de las áreas de `src/simulations/areas.ts` (Mecánica, Oscilaciones y ondas, Gravitación, Electromagnetismo, Óptica, Termodinámica, Física moderna). La biblioteca, el Resolver, la Academia e Inicio agrupan el contenido por área automáticamente.

Si el laboratorio tiene vista 3D, impórtala bajo demanda para no cargar three.js al inicio (ver cómo se registran en `registry.ts`). Para construirla, `src/rendering/three/studio.ts` ofrece el suelo y la rejilla con los colores del tema (`setupStudio`), el encuadre de cámara (`frameCamera`), flechas de vectores que siguen el tema (`ThemedArrow`) y materiales ligados a variables CSS (`themedMaterial`). Los ejemplos más cortos son `pendulum/view3d.tsx` y `spring/view3d.tsx`.

### Opciones del modelo que conviene conocer

| Miembro | Para qué |
|---|---|
| `inactiveParams?(p)` | Claves que no aplican con la configuración actual (p. ej. la carga y la masa solo con «partícula personalizada»). Se ocultan del panel y del resumen de parámetros |
| `applyChange?(p, key, value)` | Acoplamientos al cambiar un parámetro (elegir un metal fija φ, elegir una partícula fija q y m) |
| `profiles?(p, s)` + `liveProfiles?: true` | Gráficas que no son función del tiempo (curva I–V, histograma de rapideces). Con `liveProfiles` se recalculan durante la ejecución (unas 6 veces por segundo) |
| `timeUnit?` | Unidad del eje de tiempo de las gráficas: `'ps'`, `'ns'`, o una función de los parámetros (`p => p.scenario === 'trip' ? 'años' : 'µs'`) |
| `charts: []` | Si el laboratorio no tiene gráficas temporales (óptica), la pestaña lo explica y muestra los perfiles |
| `limits: [a, b]` (en un parámetro numérico) | Rango que se acepta al **escribir** el valor; `min`/`max` pasan a ser solo el rango del deslizador. Úsalo con generosidad (masas de 1 mg a 10⁹ kg, distancias de µm a miles de km): el panel admite `3e8` y avisa cuando el valor queda fuera del deslizador |
| `unitFor?(p)` (en un parámetro) | Unidad que depende de otro parámetro (p. ej. la unidad de longitud elegida en el campo eléctrico) |

### Valores extremos: escala de tiempo y encuadre

Si das `limits` amplios, el laboratorio tiene que seguir funcionando en los extremos:

- **Tiempo**: calcula una escala de tiempo τ del sistema (periodo, tiempo de vuelo…) y deriva de ella la velocidad de reproducción por defecto (`τ > 4 → τ/4`, `τ < 0.25 → τ/0.25`) y el Δt, para que un péndulo de 1 µm y uno de 1000 km duren unos segundos en pantalla.
- **Encuadre**: `fitBounds` debe usar el tamaño real del fenómeno (no márgenes fijos en metros) y `minScale`/`maxScale` de `SceneCanvas` deben ser amplios. Si el dibujo es esquemático (muelle), amplía los desplazamientos por una potencia de 10 y dilo en la barra de escala.
- **Números**: en textos usa `formatNumber` y en fórmulas KaTeX `texNumber` (`src/utilities/format.ts`); nunca `toFixed` fijo, que convierte 0.004 en «0.00».

`tests/numerical/limits.test.ts` lo comprueba solo: lleva cada parámetro con `limits` a sus dos extremos, ejecuta el modelo y exige estado finito y un número de pasos razonable; también lleva cada dato del Resolver a su mínimo y su máximo.

## 3b. Resolver y Academia (`src/learning/topics/spring.ts`)

Cada tema aporta, en un solo archivo, sus problemas del Resolver y su curso de la Academia:

```ts
export const springTopic: TopicModule = {
  topic: { id: 'spring', title: 'Muelles y MAS', blurb: '…' },   // id = id del modelo
  model: springModel,
  problems: [/* Problem: inputs, solve(), sim(), verify() */],
  course: { id: 'mas', title: '…', lessons: [/* read · predict · try · quiz */] },
};
```

Regístralo en `src/learning/topics/index.ts` (`TOPIC_MODULES`). `tests/numerical/learning.test.ts` lo recorre solo: exige que cada problema (con sus datos por defecto y con cada preset) tenga una verificación con el motor que coincida con la solución a menos del 1 %, y que cada predicción de las lecciones coincida con lo que mide la simulación. Si una magnitud es estadística (presión de un gas con pocas moléculas), verifica en su lugar una cantidad exacta del mismo cálculo.

## 4. Pruebas

1. **Numéricas** (`tests/numerical/spring.test.ts`): compara con la solución analítica \(x(t) = x_0\cos(\sqrt{k/m}\,t)\), comprueba la conservación de la energía sin amortiguamiento y la convergencia al reducir Δt.
2. **Experimentos**: añade el laboratorio a `tests/integration/experiments.test.ts`. Cada experimento no debe estar resuelto al inicio y debe poder resolverse a través del motor.
3. **Integración**: `tests/integration/app.test.tsx` abre cada laboratorio del registro.
4. **End-to-end**: añade el laboratorio a la lista `LABS` de `tests/e2e/smoke.spec.ts` (lo abre y lo ejecuta en un navegador real).

Después: `npm run check` y `npm run test:e2e`.

## 5. Documentación

Añade una sección en `docs/scientific-models.md`: modelo, ecuaciones, unidades, método, supuestos, limitaciones, validación y referencias.
