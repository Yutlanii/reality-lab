# Plan de rediseño de Reality Lab (v0.2)

> Archivo de trabajo. Si la sesión se corta, retomar desde la primera casilla sin marcar.
> Petición del usuario (2026-12-18): el diseño es complejo, saturado, poco intuitivo y "muy Claude";
> no se entiende para qué sirve. Hay que encontrar un objetivo útil y cambiarlo todo para ese fin:
> diseño más sencillo y nuevo, tutorial, academia de enseñanza, personalización, entorno 3D,
> y que sea modificable y útil de verdad. Empaquetar (Tauri) sigue siendo lo último.

## Objetivo del producto

**Reality Lab = "Entiende y resuelve problemas de física viéndolos ocurrir".**

Público: estudiantes de secundaria/bachillerato y primeros cursos (14–20 años) que tienen ejercicios
y exámenes de física, y docentes que los preparan.

Por qué lo usaría alguien (tres usos reales):

1. **Resolver mis ejercicios** (Resolver): elijo un tipo de problema de mis apuntes, meto los datos del
   enunciado, obtengo la solución paso a paso (fórmulas, sustitución, unidades) y la simulación lo
   comprueba visualmente. Sirve para comprobar los deberes y entender en qué me equivoqué.
2. **Aprender un tema desde cero** (Academia): cursos cortos con lecciones paso a paso
   (explicación breve → manipula la simulación → predice → comprueba → mini-test), progreso y logros.
3. **Experimentar libremente** (Laboratorio, 2D y 3D): el sandbox actual, simplificado.

Docentes: crear/compartir un problema o configuración (export/import ya existe) → "Compartir reto".

## Dirección de diseño

- Claro por defecto (papel cálido, tinta azul marino), oscuro opcional. Un acento por usuario (personalizable).
- Mucho aire, menos bordes, menos cajas, tipografía más grande. Una sola acción principal por pantalla.
- Navegación superior con 4 destinos: Inicio · Academia · Resolver · Laboratorio (+ perfil/ajustes).
- Workspace: escena grande + un único panel lateral con 3 pestañas (Ajustar · Datos · Teoría).
  Por defecto solo 3–4 controles clave; "Más opciones" despliega el resto. Sin barra de 7 pestañas.
- Tutorial: bienvenida inicial (elige objetivo, nivel, color) + recorrido guiado (coach marks) la primera
  vez que abres un laboratorio; reabrible desde "?".
- 3D con three.js: proyectil sobre terreno 3D y órbitas 3D (planeta con textura procedural, órbitas inclinadas).

## Tareas

- [x] 1. Plan + memoria + reanudación automática
- [x] 2. Leer guía de diseño (mcp claude-artifacts guide topic design) y fijar tokens v2 (tokens.css)
- [x] 3. Nuevo shell: navegación superior, Inicio nuevo orientado a los 3 usos
- [x] 4. Onboarding (bienvenida) + Personalización (nombre, objetivo, acento, tema, tamaño de texto, movimiento)
- [x] 5. Workspace simplificado (panel único, controles clave, "Más opciones", modo experto)
- [x] 6. Tutorial guiado (coach marks) en el workspace
- [x] 7. Resolver: problemas tipo con solución paso a paso + "ver en simulación" (4 temas)
- [x] 8. Academia: cursos → lecciones con pasos interactivos y mini-test; progreso y logros
- [x] 9. 3D (three.js): proyectil 3D y órbitas 3D, conmutador 2D/3D
- [x] 10. Pruebas (unit/integración/e2e) actualizadas, capturas de revisión, docs y README actualizados

## Estado / notas de reanudación

- Base: v0.1 funcional, 134 pruebas + 8 e2e en verde (`npm run check`, `npx playwright test`).
- Revisión visual: scripts en el scratchpad (shots.mjs / tour.mjs) usando Edge vía playwright.

## Estado (18-dic-2026, sesión 2)
- Hecho y compilando (tsc limpio, build OK): tareas 3–9. Capturas revisadas: Inicio, Resolver, problema, Academia, lección, laboratorio 2D/3D, órbitas 3D.
- Archivos nuevos clave: src/learning/{problems,academy}.ts, src/features/{home,solver,academy,tour}/, experiment-workspace/{LiveScene,useCheck}.tsx, rendering/three/{ThreeStage.tsx,helpers.ts}, simulations/{projectile-motion,gravity-orbits}/view3d.tsx (registrados en registry.ts).
- Pendiente (tarea 10): actualizar tests (onboarding: poner `rl.settings.v2` = {onboarded:true, toursSeen:['workspace']}; títulos de labs ahora en español; ya no hay radiogroup de niveles ni sidebar), añadir tests de problems.ts (solución vs verificación) y academy.ts (experimentos referenciados existen), e2e nuevos, docs + README.
