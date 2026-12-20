# Próxima sesión (actualizado el 2026-12-19)

Estado: **v0.4.0 terminada**. Antes, v0.3.0 (`docs/EXPANSION-PLAN.md`, tareas 1–12). Hecho en 0.3:

- el panel del laboratorio tiene ancho ajustable;
- 14 laboratorios en 7 áreas;
- 43 problemas del Resolver;
- 14 cursos con 33 lecciones;
- 59 retos.

Después (0.3.1): **límites de unidades ampliados** en todos los laboratorios y en el Resolver (escribir valores fuera del deslizador, escala de tiempo y encuadre automáticos, `tests/numerical/limits.test.ts`). 844 pruebas unitarias y 13 e2e en verde.

**Publicado** (2026-12-19): web en https://yutlanii.github.io/reality-lab/ (rama `gh-pages`, GitHub Pages) y código en https://github.com/Yutlanii/reality-lab (rama `main`). Para actualizar la web: `npm run deploy`. El token de `gh` no tiene permiso `workflow`, por eso no hay GitHub Actions. Las publicaciones para redes están en `difusion/` (ignorada por git, solo local).

Después (0.4.0, `docs/REALISMO-PLAN.md`): **realismo y más 3D**.
- Efectos opcionales: viento y atmósfera (tiro), aire (rampa y péndulo), rodadura (choques), rozamiento seco (muelle) y resistencia interna (circuitos).
- Vistas 3D nuevas: péndulo, muelle, plano inclinado y choques (`src/rendering/three/studio.ts`).
- 7 problemas nuevos del Resolver (50 en total) y 3 retos nuevos (62).
- Pendiente opcional: lecciones de la Academia sobre estos efectos; efecto Magnus.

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
   - efecto Magnus
   - vista 3D del campo eléctrico
3. **Modo docente:** compartir problemas y retos por enlace, y fichas imprimibles.
4. **Otras materias** de la especificación original (§19.7–19.9): matemáticas, química y ciencias de la Tierra.

Lo último: empaquetado e instalador (Tauri).
