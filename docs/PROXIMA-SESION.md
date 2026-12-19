# Próxima sesión (actualizado el 2026-12-19)

Estado: **v0.3.0 terminada** (`docs/EXPANSION-PLAN.md`, tareas 1–12). Hecho:

- el panel del laboratorio tiene ancho ajustable;
- 14 laboratorios en 7 áreas;
- 43 problemas del Resolver;
- 14 cursos con 33 lecciones;
- 59 retos.

Después (0.3.1): **límites de unidades ampliados** en todos los laboratorios y en el Resolver (escribir valores fuera del deslizador, escala de tiempo y encuadre automáticos, `tests/numerical/limits.test.ts`). 844 pruebas unitarias y 13 e2e en verde.

El usuario también preguntó **cómo darle visibilidad** (no tiene físicos en sus redes). Se le recomendó publicarlo como web estática (GitHub Pages / Netlify / Cloudflare Pages) y compartirlo en comunidades de docentes y estudiantes. Si quiere, preparar el despliegue (workflow de GitHub Pages, `base` de Vite) **pidiéndole confirmación antes de crear repositorios o publicar**.

El diseño se mantiene tal cual: lo nuevo sigue los mismos patrones (`docs/adding-a-simulation.md`).

## Pendiente de decidir con el usuario

Que el usuario revise v0.3 y elija qué sigue. Candidatos:

1. **Más temas de física** (`docs/roadmap.md`, «Nuevos laboratorios»):
   - interferencia y doble rendija
   - RLC e inducción (Faraday)
   - hidrostática y fluidos
   - máquinas térmicas
   - modelo de Bohr y espectros
   - desintegración radiactiva
   - rotación y torque
   - Doppler
   - Kepler y Hohmann
2. **Mejoras de los laboratorios actuales:**
   - péndulo doble
   - tres cuerpos
   - viento y efecto Magnus
   - más vistas 3D
3. **Modo docente:** compartir problemas y retos por enlace, y fichas imprimibles.
4. **Otras materias** de la especificación original (§19.7–19.9): matemáticas, química y ciencias de la Tierra.

Lo último: empaquetado e instalador (Tauri).
