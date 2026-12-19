# Arquitectura

Reality Lab es una aplicación web estática (React + TypeScript, compilada con Vite) pensada para ejecutarse en local y, más adelante, dentro de una aplicación de escritorio (Tauri) y en móvil. No tiene servidor, cuentas ni red: todo ocurre en el dispositivo.

## Principios

1. **La física está separada de la interfaz.** Los modelos (`src/simulations/*/model.ts`) son TypeScript puro, sin React ni DOM, y se prueban en Node.
2. **Determinismo.** El motor avanza con paso fijo (patrón acumulador), así que el resultado no depende de la tasa de refresco de la pantalla. Con los mismos parámetros, la misma secuencia de pasos da el mismo estado.
3. **Un contrato común.** Los 14 laboratorios implementan la misma interfaz `SimulationModel<P, S>`, y la aplicación (motor, gráficas, mediciones, guardado, experimentos) funciona con cualquiera de ellos.
4. **Datos no confiables siempre validados.** Lo que entra por importación, `localStorage` o la URL se valida (`validate`, `revive`) antes de usarse.

## Capas

```
src/
├── simulations/            Modelos científicos y su contrato
│   ├── core/               types.ts (contrato), engine.ts (motor), numerics.ts (RK4, Hermite, AGM…),
│   │                       recorder.ts (series temporales), validation.ts
│   ├── projectile-motion/  model.ts (física) + view.tsx (escena y controles específicos)
│   ├── gravity-orbits/
│   ├── pendulum/
│   ├── electric-field/     field.ts (campo, potencial, líneas, contornos) + model.ts + view.tsx
│   ├── inclined-plane/ spring/ collisions/ circuits/ magnetic-field/ waves/ optics/
│   │   ideal-gas/ photoelectric/ relativity/
│   │                       (proyectil, órbitas y campo magnético tienen además view3d.tsx, vista three.js)
│   ├── areas.ts            Áreas de la física (Mecánica, Ondas, …) para agrupar el contenido
│   ├── registry.ts         Registro único de laboratorios (las vistas 3D se cargan bajo demanda)
│   └── view-types.ts       Contrato de la vista (LabDefinition)
├── learning/               problems.ts (Resolver: problemas tipo, solución paso a paso, verificación
│                           con el motor), academy.ts (cursos → lecciones → pasos) y topics/
│                           (un archivo por tema nuevo: sus problemas y su curso)
├── rendering/              Canvas 2D (cámara, dibujo, escena, gráficas, tema) y three/ (ThreeStage, helpers)
├── components/             Controles, gráficas, overlays (diálogos, avisos), TeX, iconos
├── features/               Pantallas: home, solver, academy, lab-library, experiment-workspace
│                           (Workspace, LiveScene, useCheck), onboarding, tour, guardados, ajustes
├── persistence/            Stores, formato de archivo de experimentos, estado de la app
├── design-system/          tokens.css, base.css, components.css, layout.css
├── utilities/              Formato de números, descargas
└── app/                    App.tsx (shell), router.ts (hash), engine-hooks.ts
```

### Contrato de simulación (`SimulationModel<P, S>`)

| Miembro | Para qué |
|---|---|
| `params`, `defaults`, `groups` | Parámetros declarativos: tipo, rango, unidad, símbolo, nivel en el que aparecen, si reinician la simulación |
| `validate(raw)` | Normaliza parámetros no confiables: rango, tipo, coherencia física. Devuelve los problemas encontrados |
| `applyChange?(p, key, value)` | Acoplamientos (p. ej. elegir «Luna» fija g; elegir un cuerpo central ajusta M, R y la velocidad circular) |
| `createState`, `cloneState`, `step(state, params, dt)` | Integración. `step` modifica el estado en su sitio, sin asignar memoria en el bucle |
| `dt(p)`, `stepQuantum(p)`, `defaultSpeed(p)` | Paso de integración, tamaño del botón «paso» y velocidad por defecto (tiempo simulado por segundo real) |
| `status(s, p)` | ¿Terminó? (impacto, colisión, escape…) y con qué resultado |
| `measurements`, `series`, `charts`, `profiles?` | Lecturas en vivo, series registradas, gráficas temporales y perfiles calculados (alcance frente a ángulo, potencial efectivo, curva I–V…). `liveProfiles` los recalcula durante la ejecución y `timeUnit` fija la unidad del eje de tiempo (s, ps, ns, µs, años) |
| `inactiveParams?(p)` | Parámetros que no aplican con la configuración actual: se ocultan del panel y del resumen |
| `diagnostics` | Avisos numéricos y de modelo (paso grande, deriva de energía, singularidades) |
| `summarize` | Resumen de una ejecución para la tabla de comparación |
| `experiments`, `presets`, `learning` | Experimentos guiados, configuraciones y contenido didáctico (ecuaciones, variables, conceptos, preguntas, supuestos, referencias) |
| `version`, `migrate?` | Versión del módulo y migración de parámetros guardados con versiones anteriores |

La vista de cada laboratorio (`LabDefinition` en `view-types.ts`) aporta la escena (`Scene`), controles extra opcionales (`Controls`, p. ej. la lista de cargas) y la miniatura de la biblioteca. El panel de parámetros, la reproducción, las gráficas, las mediciones, las ecuaciones y los experimentos son genéricos.

### Motor (`SimulationEngine`)

- **Paso fijo con acumulador:** cada fotograma suma `min(Δt_real, 0.1 s) × velocidad` y avanza en pasos enteros de `model.dt(p)`. El exceso queda para el fotograma siguiente; `alpha` permite a las vistas interpolar entre `prevState` y `state`.
- **Protección:** como mucho 5000 pasos por fotograma. Si el equipo no llega, se descarta el retraso y se avisa («el equipo no alcanza la velocidad pedida»). Si el estado deja de ser finito, la ejecución se detiene con un mensaje de error.
- **Ejecuciones:** al terminar, una ejecución se archiva (parámetros, resumen y series). Se puede fijar una ejecución en curso para compararla. Se guardan como mucho 6 y se dibujan como «fantasmas» en la escena y las gráficas.
- **Parámetros:** `setParams` valida y reinicia solo si cambia un parámetro físico. Los de visualización (`resets: false`) y las sondas del campo eléctrico no reinician.
- **Eventos:** `onChange` (cambios estructurales: fase, parámetros, ejecuciones) y `onFrame` (avance del estado). React se suscribe con `useSyncExternalStore`. Las escenas y gráficas en canvas se redibujan fuera de React.

### Renderizado

- **Canvas 2D** para escenas y gráficas: control exacto de escalas, unidades y rendimiento. Es la vista por defecto y la que se usa para medir.
- **three.js** (opcional, `LabDefinition.Scene3D`) para la vista 3D de proyectil, órbitas y campo magnético. Se carga bajo demanda: three.js no se descarga hasta que se abre una vista 3D. `ThreeStage` crea el renderizador, la cámara y los controles de órbita, redimensiona, libera la memoria al desmontar y, si el equipo no tiene WebGL, muestra la vista 2D con un aviso. La escena 3D lee el mismo `SimulationEngine` que la 2D: no hay una segunda física.
- `SceneCanvas` resuelve el redimensionado (HiDPI), la cámara (desplazar, zoom con rueda o pellizco, teclado), el encuadre automático, la detección de elementos arrastrables y el redibujo bajo demanda.
- Los colores salen de variables CSS (tokens), de modo que el tema claro y el oscuro afectan también a escenas y gráficas.
- En el campo eléctrico, las capas costosas (mapa de potencial, líneas, equipotenciales) se calculan solo cuando cambian las cargas o el encuadre, y se guardan en caché.

### Navegación

Router por *hash* (`#/lab/pendulum?exp=analytic`), que funciona desde `file://` y dentro de un *webview* de escritorio. Rutas: `#/` (Inicio), `#/academy`, `#/academy/:curso/:leccion`, `#/solve[?topic=]`, `#/solve/:problema`, `#/library`, `#/lab/:id[?exp=|?saved=|?p=<json>|?view=3d]`, `#/experiments`, `#/saved`, `#/progress`, `#/settings`. `?p=` abre un laboratorio con parámetros concretos (lo usa «Abrir en el laboratorio» del Resolver); se validan como cualquier otra entrada.

### Resolver y Academia

- `learning/problems.ts`: cada `Problem` declara sus datos (con rango y unidad), un enunciado generado, `solve()` (pasos en TeX con la sustitución numérica y resultados con unidades, o `impossible` si los datos no tienen solución física), `sim()` (parámetros del laboratorio) y `verify()` (ejecuta el modelo sin interfaz y mide las mismas magnitudes). Las pruebas exigen que solución y simulación coincidan (<1 %).
- `learning/topics/<id>.ts`: cada laboratorio nuevo aporta un `TopicModule` (tema, modelo, problemas y curso) registrado en `topics/index.ts`; `problems.ts` y `academy.ts` los añaden a los cuatro temas originales.
- `learning/academy.ts`: cursos → lecciones → pasos `read` · `predict` (respuesta calculada con los parámetros y medida en la simulación) · `try` (reutiliza la comprobación de los experimentos guiados) · `quiz`. `LessonPage` muestra el paso a la izquierda y una `LiveScene` (escena + lecturas + reproducción) a la derecha.

## Persistencia

Todo en `localStorage` (con respaldo en memoria si no está disponible). Cada clave lleva versión:

| Clave | Contenido |
|---|---|
| `rl.settings.v2` | Nombre, objetivo, modo experto, tema (claro/oscuro/sistema), acento, tamaño de texto, movimiento, calidad, bienvenida y recorridos vistos, panel abierto |
| `rl.progress.v1` | Retos completados (con mejor resultado), respuestas, lecciones, problemas resueltos, último punto para continuar, recientes, favoritos |
| `rl.experiments.v1` | Experimentos guardados (formato de archivo, ver abajo) |
| `rl.session.v1.<lab>` | Última sesión de cada laboratorio (parámetros, nivel, velocidad) |

Al leer, cada valor pasa por una función `revive` que valida su forma. Un valor corrupto vuelve a los valores por defecto sin romper la aplicación.

### Formato de experimentos

```json
{
  "format": "reality-lab-experiment",
  "formatVersion": 1,
  "id": "uuid",
  "simulationId": "gravity-orbits",
  "moduleVersion": 1,
  "title": "Órbita elíptica",
  "notes": "…",
  "createdAt": "2026-12-18T20:10:00.000Z",
  "updatedAt": "2026-12-18T20:10:00.000Z",
  "params": { "...": "parámetros del módulo" },
  "view": { "level": "learn", "speed": 600 }
}
```

- Un **paquete** agrupa varios: `{ "format": "reality-lab-bundle", "formatVersion": 1, "experiments": [ … ] }`.
- **Importación** (`parseImport`): nunca lanza excepciones. Rechaza JSON inválido, formatos desconocidos, versiones de formato más nuevas y simulaciones inexistentes. Valida los parámetros con el módulo (fuera de rango → se ajusta y se avisa) y conserva los elementos válidos de un paquete aunque otros fallen.
- **Migraciones:** `migrateFile` convierte versiones antiguas del formato (incluido el borrador v0 `{sim, name, params}`). `model.migrate` actualiza los parámetros de versiones antiguas de un módulo.

## Rendimiento

- Los modelos no asignan memoria en `step` (buffers `Float64Array` reutilizados).
- El registro de series diezma automáticamente (capacidad de 4096 muestras por serie) para que las ejecuciones largas no crezcan sin límite.
- Las gráficas y escenas se redibujan solo cuando cambia algo (fotograma nuevo, tema, tamaño, cursor).
- La calidad «Reducida» (Configuración) dibuja a resolución 1× y usa mallas más gruesas en el campo eléctrico.
- El *bundle* se divide: React y KaTeX en sus propios archivos (se guardan en caché por separado) y three.js con las vistas 3D, solo bajo demanda (`vite.config.ts`).

## Escritorio y móvil (pendiente)

La aplicación está preparada para Tauri: rutas relativas (`base: './'`), router por *hash*, sin dependencias de servidor y almacenamiento abstraído (`setStorageBackend`), que podrá apuntar a archivos del sistema. El diseño responsive ya muestra una sola sección a la vez en pantallas pequeñas (simulación / controles / análisis) y una barra de navegación inferior en teléfonos.
