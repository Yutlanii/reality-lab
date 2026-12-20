# Reality Lab

**▶ Pruébalo gratis en el navegador: https://yutlanii.github.io/reality-lab/**

![Reality Lab](public/og.png)

**Entiende y resuelve problemas de física viéndolos ocurrir.** Para estudiantes de secundaria, bachillerato y primeros cursos de universidad, y para docentes.

Tres formas de usarlo:

- **Resolver**: 50 problemas tipo en 14 temas, también con rozamiento y resistencia del aire. Eliges uno (tiro parabólico, plano inclinado, circuitos, lentes, efecto fotoeléctrico…), escribes los datos de tu enunciado y obtienes la solución paso a paso (fórmula → sustitución → resultado con unidades). Después la **compruebas con una simulación numérica real**, la ves en movimiento o la abres en el laboratorio con esos mismos datos.
- **Academia**: 14 cursos y 33 lecciones cortas. En cada una lees lo esencial, **predices** un resultado, lo **mides** en la simulación, haces un pequeño reto que se comprueba solo y respondes una pregunta.
- **Laboratorio** (2D y 3D): 14 laboratorios agrupados por áreas (7 con vista 3D), con 62 retos, gráficas, mediciones, teoría y comparación de lanzamientos. Efectos realistas opcionales: viento y aire más fino en altura, resistencia del aire en rampas y péndulos, rozamiento de rodadura en choques, rozamiento seco en muelles y resistencia interna de las pilas.

Todo resultado sale de las ecuaciones físicas y de métodos numéricos documentados y probados: no hay animaciones pregrabadas ni IA calculando física. Las pruebas comprueban que **cada solución del Resolver coincide con la simulación** y que **cada predicción de la Academia coincide con lo que mide el motor**.

| Laboratorio | Modelo | Método numérico | Vista |
|---|---|---|---|
| **Tiro parabólico** | g configurable (Tierra, Luna, Marte, personalizado), arrastre cuadrático, viento y atmósfera exponencial opcionales | RK4 + localización de eventos (ápice, impacto) | 2D y 3D |
| **Gravedad y órbitas** | Dos cuerpos (central fijo): órbitas circulares, elípticas, de escape, colisiones | Velocity Verlet (simpléctico) · RK4 · Euler | 2D y 3D |
| **Péndulo** | No lineal, con amortiguamiento, resistencia del aire y forzamiento | RK4; periodo exacto por media aritmético-geométrica | 2D y 3D |
| **Campo eléctrico** | Cargas puntuales: campo, potencial, líneas, equipotenciales, sondas, carga de prueba | Coulomb exacto, líneas por RK4, *marching squares* | 2D |
| **Plano inclinado** | Leyes de Newton con rozamiento estático y dinámico, fuerza aplicada, resistencia del aire, diagrama de cuerpo libre | Solución exacta por tramos; RK4 con aire | 2D y 3D |
| **Muelle y MAS** | Oscilador masa-muelle horizontal o vertical, amortiguado, forzado y con rozamiento seco | RK4 (≥ 2000 pasos por periodo), paradas localizadas | 2D y 3D |
| **Choques y momento** | Dos carros en 1D con coeficiente de restitución y rozamiento de rodadura | Exacto: instante del choque analítico | 2D y 3D |
| **Circuitos eléctricos** | Ley de Ohm (serie, paralelo), carga/descarga RC y resistencia interna de la pila | Solución exponencial exacta | 2D |
| **Campo magnético** | Fuerza de Lorentz: ciclotrón, hélice, selector de velocidades, deriva E×B | Método de Boris (periodo y deriva exactos) | 2D y 3D |
| **Ondas en una cuerda** | Pulsos, reflexión, superposición, ondas estacionarias y armónicos | Salto de rana con Courant 1 (sin dispersión) | 2D |
| **Óptica geométrica** | Ley de Snell, reflexión total, lentes y espejos | Trazado de rayos | 2D |
| **Gas ideal** | Moléculas en una caja con pistón: PV = NkT, distribución de Maxwell | Dinámica molecular de discos duros | 2D |
| **Efecto fotoeléctrico** | Umbral, K_max = hf − φ, potencial de frenado, curva I–V (simplificado) | Emisión de Poisson con semilla, movimiento exacto | 2D |
| **Relatividad especial** | Paradoja de los gemelos, contracción, muones atmosféricos (simplificado) | Tiempo propio dτ = dt/γ, vidas exponenciales | 2D |

Personalización: nombre, objetivo (cambia lo que te propone Inicio), modo experto (todos los parámetros, método numérico y diagnóstico), tema claro/oscuro/sistema, 5 colores de acento, texto grande, animaciones reducidas y calidad gráfica. La primera vez aparece una bienvenida de 3 pasos y, al abrir un laboratorio, un recorrido guiado (se puede repetir con el botón «?»).

## Ejecutar en local

Requisito: **Node.js 20 o superior** (probado con Node 26 y npm 11).

### Opción 1: lanzador (Windows)

Haz doble clic en **`Iniciar Reality Lab.bat`**. La primera vez instala las dependencias. Después compila la aplicación y la abre en el navegador (`http://localhost:4173`). Para detenerla, cierra la ventana de la consola.

### Opción 2: desde la terminal

```bash
npm install          # una vez
npm run dev          # modo desarrollo con recarga en caliente → http://localhost:5173
```

Para servir la versión optimizada:

```bash
npm run build        # genera dist/
npm run preview      # sirve dist/ en http://localhost:4173
```

`dist/` es una web estática con rutas relativas: puede servirse desde cualquier servidor estático.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo (Vite) |
| `npm run build` | Compilación de producción en `dist/` |
| `npm run preview` | Sirve la compilación |
| `npm run typecheck` | Comprobación de tipos TypeScript (estricta) |
| `npm test` | Pruebas unitarias, numéricas y de integración (Vitest) |
| `npm run test:e2e` | Pruebas end-to-end en navegador (Playwright + Microsoft Edge) |
| `npm run check` | typecheck + test + build |

Las pruebas end-to-end usan el Microsoft Edge instalado en Windows. En otro sistema usa `PW_CHANNEL=chrome npm run test:e2e`, o instala Chromium con `npx playwright install chromium` y usa `PW_CHANNEL=chromium`.

## Datos

Todo se guarda localmente en el navegador (`localStorage`): preferencias (`rl.settings.v2`), progreso (lecciones, problemas resueltos, retos, logros), recientes, favoritos, la última sesión de cada laboratorio y los experimentos guardados. No hay cuentas, red ni telemetría. Los experimentos se exportan e importan como JSON versionado (`reality-lab-experiment`, ver [docs/architecture.md](docs/architecture.md#formato-de-experimentos)).

## Documentación

- [Arquitectura](docs/architecture.md)
- [Modelos científicos](docs/scientific-models.md): ecuaciones, unidades, métodos, supuestos, limitaciones y referencias
- [Sistema de diseño](docs/design-system.md)
- [Añadir una simulación](docs/adding-a-simulation.md)
- [Pruebas](docs/testing.md)
- [Hoja de ruta](docs/roadmap.md)
- [Componentes de terceros](docs/third-party.md)

## Estado

Versión 0.3.0: 14 laboratorios en 7 áreas de la física, con sus problemas del Resolver y cursos de la Academia (ver [roadmap](docs/roadmap.md)). Funciona como aplicación web local. El empaquetado como aplicación de escritorio (Tauri) y las versiones móviles están planificados para el final (ver [roadmap](docs/roadmap.md)).

## Licencia

MIT (ver [LICENSE](LICENSE)). Los componentes de terceros tienen sus propias licencias ([docs/third-party.md](docs/third-party.md)).
