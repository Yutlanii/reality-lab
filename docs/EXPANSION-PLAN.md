# Plan v0.3: ampliación (empezado el 2026-12-19)

El usuario aprobó el diseño v0.2. **No rediseñar**: cada tema nuevo sigue el patrón actual.
Fuente de temas: `docs/ESPECIFICACION-ORIGINAL.md` §19. Guía técnica: `docs/adding-a-simulation.md`.

Cada laboratorio nuevo incluye:
- modelo (`src/simulations/<id>/model.ts`) con al menos 3 retos y contenido de teoría;
- vista 2D (`view.tsx`), registro y color `--lab-<id>` en tokens (claro y oscuro);
- problemas del Resolver y curso de la Academia en `src/learning/topics/<id>.ts` (registrado en `topics/index.ts`), verificados con el motor;
- pruebas numéricas, de retos e integración.

Para retomar: marca las casillas y ejecuta `npm run check` (y `npx playwright test`) tras cada bloque.

## Tareas

- [x] 1. Panel lateral del laboratorio con ancho ajustable: arrastre, teclado, doble clic para restablecer, se guarda en ajustes; las gráficas se reajustan.
- [x] 2. Reorganizar el contenido: problemas y cursos en archivos por tema; biblioteca, Resolver, Academia e Inicio agrupados por área.
- [x] 3. `inclined-plane`: plano inclinado, leyes de Newton, rozamiento y diagrama de cuerpo libre.
- [x] 4. `spring`: muelle y movimiento armónico simple (MAS), con amortiguamiento.
- [x] 5. `collisions`: choques en 1D y conservación del momento (coeficiente de restitución).
- [x] 6. `circuits`: ley de Ohm y circuito RC (carga y descarga).
- [x] 7. `magnetic`: carga en un campo magnético, fuerza de Lorentz, ciclotrón (con vista 3D).
- [x] 8. `waves`: ondas en una cuerda, superposición y ondas estacionarias.
- [x] 9. `optics`: óptica geométrica (lentes, espejos, refracción y ley de Snell).
- [x] 10. `ideal-gas`: gas ideal con partículas (PV = NkT).
- [x] 11. Física moderna (efecto fotoeléctrico y relatividad especial), marcando las simplificaciones.
- [x] 12. Documentación (README, scientific-models, architecture, roadmap), versión 0.3.0 y verificación final con capturas.

## Estado

- 1–3 hechas: panel ajustable (pruebas de integración y e2e), contenido por temas (`src/learning/topics/`), agrupación por áreas (`src/simulations/areas.ts`), laboratorio de plano inclinado con 4 retos, 3 problemas y curso de 3 lecciones.
- 4–7 hechas: muelle, choques, circuitos y campo magnético (id `magnetic-field`, vista 3D con hélice; método de Boris con deriva E×B exacta).
- 8–9 hechas: ondas (salto de rana con Courant 1, exacto) y óptica (trazado de rayos; la imagen se localiza cruzando rayos). Panel Datos: la tabla de ejecuciones ya no ensancha el panel.
- 10 hecha: gas ideal por dinámica molecular (velocidades reducidas: a otra temperatura la trayectoria es la misma, de modo que P₂/P₁ = T₂/T₁ exacto). Nuevas opciones del modelo: `liveProfiles`, `timeUnit`.
- 11 hecha: `photoelectric` (emisión de Poisson con semilla, movimiento exacto de cada electrón) y `relativity` (gemelos y muones). `timeUnit` puede depender de los parámetros.
- 12 hecha: documentación de los 10 laboratorios nuevos (`scientific-models.md` §5–14), README, arquitectura, guía para añadir laboratorios (módulos de tema, áreas, `inactiveParams`, `liveProfiles`, `timeUnit`) y roadmap. Versión 0.3.0. *Bundle* dividido (React y KaTeX aparte): sin avisos de tamaño. E2E: abre y ejecuta los 14 laboratorios y la vista 3D magnética. `npm run check` (429 pruebas) y `npx playwright test` (13) en verde.
