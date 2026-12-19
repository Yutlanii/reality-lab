# Pruebas

| Tipo | Dónde | Herramienta | Comando |
|---|---|---|---|
| Numéricas | `tests/numerical/` | Vitest (Node) | `npm test` |
| Unitarias | `tests/unit/` | Vitest (Node) | `npm test` |
| Integración | `tests/integration/` | Vitest + Testing Library (jsdom) | `npm test` |
| End-to-end | `tests/e2e/` | Playwright + Microsoft Edge | `npm run test:e2e` |
| Tipos | — | TypeScript estricto | `npm run typecheck` |

`npm run check` ejecuta tipos, pruebas y compilación.

## Numéricas (55 pruebas)

Validan la física contra soluciones analíticas, valores de referencia y leyes de conservación:

- **Proyectil:** alcance y óptimo de 45°, escalado con g, ángulo óptimo desde acantilado, casos límite (v₀ = 0, nivel de aterrizaje inalcanzable), efecto del arrastre, convergencia con Δt, velocidad terminal, independencia de la tasa de fotogramas, coincidencia de predicción y simulación, validación de parámetros.
- **Órbitas:** circularidad durante 10 vueltas, tercera ley de Kepler, energía acotada con Verlet frente a deriva con Euler, conservación de L, convergencia Δt⁴ de RK4, escape, colisión, elementos orbitales, validación.
- **Péndulo:** periodo de ángulo pequeño, periodo exacto a 90° (1.18034 T₀), valores de K(k), dependencia con L y g, independencia de la masa, conservación de la energía, disipación, estabilidad cerca de 180°.
- **Campo eléctrico:** ley de Coulomb, inversión de signo, ley del inverso del cuadrado, simetría, enmascarado de la singularidad, superposición, punto nulo, dipolo, líneas de campo, proporcionalidad del número de líneas, equipotenciales perpendiculares a E, niveles 1-2-5, carga de prueba (energía y colisión), saneado de la lista de cargas.

## Contenido de aprendizaje (`tests/numerical/learning.test.ts`)

- **Resolver:** cada uno de los 12 problemas, con sus datos por defecto y con cada valor típico (Tierra, Luna, Marte, Júpiter), se resuelve y se **verifica con el motor**: la solución analítica y la simulada deben coincidir en menos de un 1 %. También se comprueba que los parámetros que se envían al laboratorio son válidos, que los datos imposibles se señalan en vez de inventar un resultado y valores de libro (alcance a 45°, órbita de la ISS, velocidad de escape terrestre, altura geoestacionaria, péndulo de 1 m, fuerza de Coulomb).
- **Academia:** los 4 cursos y 13 lecciones referencian laboratorios, experimentos y parámetros que existen; cada paso «predice» se ejecuta en el motor y la respuesta que da la lección coincide con lo medido dentro de su tolerancia.

## Unitarias

- `engine.test.ts`: paso fijo independiente de la tasa de fotogramas, recorte de huecos largos, pausa y paso a paso, fin de ejecución y archivo, fijar una ejecución sin duplicarla, límite de ejecuciones, reinicio solo con parámetros físicos, rechazo de entradas inválidas, registro de series, eventos.
- `experiment-file.test.ts`: ida y vuelta de experimento y paquete, migración del formato v0, rechazo de versiones futuras, errores de JSON, formato y simulación, ajuste de parámetros fuera de rango, paquetes parcialmente válidos, saneado de cargas, nombres de archivo seguros.
- `format-and-store.test.ts`: formato de números, duraciones y fechas relativas; stores persistentes ante almacenamiento corrupto; diezmado del registro; validación de escalares.

## Integración

- `experiments.test.ts`: **los 19 experimentos guiados** no están resueltos en su configuración inicial y tienen instrucciones, pistas y explicación. Además los 19 se resuelven ejecutando el motor real con una solución calculada (por ejemplo, la v₀ que hace pasar el tiro por el objetivo, la velocidad circular, el punto medio entre dos cargas iguales). Así se garantiza que cada reto se puede completar.
- `app.test.tsx`: la aplicación React completa en jsdom. Bienvenida (objetivo, nombre, color → guarda y redirige), Inicio personalizado, todas las páginas (incluidas rutas inexistentes), ajustes (tema, acento, texto, modo experto), Resolver (cambiar datos, pasos en KaTeX, verificación con la simulación, registro de progreso, datos imposibles, enlace al laboratorio con `?p=`), una lección completa de la Academia (leer → predecir → probar → pregunta → completada), las cuatro pestañas del panel en cada laboratorio, «Más opciones», el recorrido guiado (aparece una vez), el conmutador 2D/3D con su respaldo sin WebGL, reproducir/pausar con teclado, editar un parámetro, guardar, la tarjeta de reto y añadir cargas.

jsdom no tiene contexto 2D ni WebGL, así que el dibujo en canvas se sustituye por un objeto vacío y la vista 3D cae a la 2D; la física y la interfaz funcionan de verdad.

## End-to-end (11 pruebas)

Contra la compilación de producción (`vite preview`), en Microsoft Edge:

1. Primera vez: bienvenida → objetivo → la Academia; Inicio saluda por el nombre.
2. Navegación por las secciones y por los cuatro laboratorios, sin errores de consola.
3. Resolver: cambiar datos, comprobar con la simulación (3 resultados confirmados), verlo en movimiento y abrirlo en el laboratorio con los mismos datos.
4. Academia: completar una lección midiendo el periodo en la simulación integrada; el progreso lo registra.
5. Reproducir, pausar y reiniciar; atajo Espacio.
6. Un lanzamiento termina y rellena gráficas y mediciones.
7. Vista 3D con WebGL real (órbitas), reproducir y volver a 2D.
8. Reto «alcanza el objetivo» resuelto desde la interfaz.
9. Campo eléctrico: añadir una carga y colocar una sonda con el ratón.
10. Guardar, exportar, borrar, importar y reabrir un experimento.
11. Móvil (390 × 844): navegación inferior y escena encima del panel.

Otro navegador: `PW_CHANNEL=chrome npm run test:e2e`, o `npx playwright install chromium` y `PW_CHANNEL=chromium`.

## Revisión visual

Durante el desarrollo se tomaron capturas automáticas de todas las pantallas (escritorio, tableta, móvil, tema claro y oscuro) con Playwright para revisar la composición, los solapamientos y los errores de consola.
