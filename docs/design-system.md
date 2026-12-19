# Sistema de diseño

**v0.2: «cartel de laboratorio».** Claro por defecto: fondo gris muy pálido, paneles blancos, bandas azul Oxford (`#0b1f4b`) para lo importante (cabecera de Inicio, resultados del Resolver, navegación activa) y un único acento magenta (`#e0115f`) para la acción principal. Tipografía Red Hat Display (títulos, 700) y Red Hat Text (interfaz), JetBrains Mono solo para números. Formas redondeadas (8/12/18/26 px), botones en píldora, pocas líneas y sin mayúsculas espaciadas. El tema oscuro («noche», `#070f26`) usa las mismas reglas.

Personalizable desde Ajustes o la bienvenida: `data-theme` (claro/oscuro/sistema), `data-accent` (magenta, azul, verde, naranja, violeta; cada uno con su variante clara y oscura), `data-text="large"` (escala tipográfica ×1.12 a través de `--text-scale`) y `data-motion`.

Estructura de pantallas: barra superior con 4 destinos (Inicio · Academia · Resolver · Laboratorio) y menú de perfil; en móvil la navegación pasa a una barra inferior. El laboratorio tiene una sola columna lateral con 4 pestañas (Ajustar · Datos · Teoría · Retos) y los controles esenciales a la vista; «Más opciones» y el modo experto muestran el resto.

> Las tablas de tokens siguientes describen los valores de la v0.1 donde no se indica otra cosa; la fuente de verdad es `src/design-system/tokens.css`.

Archivos: `src/design-system/tokens.css` (variables), `base.css` (reset, tipografía, utilidades), `components.css` (componentes), `layout.css` (estructura de pantallas y responsive).

## Principios

1. **La simulación es la protagonista.** El cromo de la interfaz es neutro y recesivo; el color se reserva para datos y acciones.
2. **Un color, un significado.** Velocidad siempre naranja, posición siempre azul, energía cinética verde azulado, potencial violeta… en escena, gráficas, ecuaciones y leyendas.
3. **Nunca solo color.** Cada serie tiene leyenda o etiqueta, las curvas de referencia son discontinuas, los estados llevan icono y texto, y el signo de las cargas se muestra con «+» y «−».
4. **Números legibles.** Cifras tabulares en monoespaciada (JetBrains Mono) y unidades siempre visibles junto al valor.
5. **Sin botones decorativos.** Todo control visible hace algo; lo que no aplica se desactiva con su motivo en el `title`.

## Tokens

### Superficies y texto (oscuro)

| Token | Valor | Uso |
|---|---|---|
| `--bg-0` | `#07080b` | Fondo de la app |
| `--bg-1` | `#0c0e13` | Barra lateral, paneles |
| `--bg-2` … `--bg-4` | | Tarjetas, campos, estados *hover* |
| `--scene-bg` | | Fondo de las escenas |
| `--text-1` / `-2` / `-3` | | Principal / secundario / terciario (siempre con contraste AA sobre su fondo) |
| `--line-1` … `--line-3` | | Bordes de intensidad creciente |

### Acento y laboratorios

| Token | Oscuro | Claro | Uso |
|---|---|---|---|
| `--accent` | `#c8f05a` | `#4d7c00` | Acción principal, foco, selección |
| `--lab-projectile` | `#e76624` | `#f47230` | Identidad del laboratorio (barra, punto, tarjeta) |
| `--lab-orbits` | `#9887ef` | `#6a4ce2` | |
| `--lab-pendulum` | `#00a888` | `#00b894` | |
| `--lab-electric` | `#eb6263` | `#ec4647` | |

### Colores científicos

| Token | Significado |
|---|---|
| `--sci-position` / `--sci-position-x` | Posición, y, r, θ / componente x |
| `--sci-velocity` / `--sci-velocity-x` | Velocidad, ω / componente vₓ (tono distinto para compartir gráfica con v_y) |
| `--sci-speed`, `--sci-acceleration` | Rapidez, aceleración |
| `--sci-kinetic`, `--sci-potential`, `--sci-energy` | K, U, E total |
| `--sci-field` | Campo eléctrico |
| `--sci-reference` | Curvas analíticas o de referencia: **siempre discontinuas** (el gris no se distingue solo por color) |
| `--charge-pos`, `--charge-neg`, `--div-neutral` | Polos del mapa de potencial divergente (rojo + / azul − / gris 0) |
| `--run-1` … `--run-6` | Ejecuciones fijadas, en orden fijo (el color sigue a la ejecución, no a su posición) |
| `--ok`, `--warn`, `--critical` | Estados; siempre con icono y texto |

Los pares que comparten gráfica (vₓ/v_y; K/U/E) se validaron con un comprobador de separación para daltonismo (ΔE en OKLab) en ambos temas.

### Tipografía

| Token | Familia | Uso |
|---|---|---|
| `--font-ui` | Inter Variable | Interfaz y texto |
| `--font-display` | Space Grotesk Variable | Títulos, cifras grandes |
| `--font-mono` | JetBrains Mono Variable | Valores numéricos, unidades, etiquetas de escena |

Escala: `--fs-xs` (11 px) … `--fs-hero`. Las fuentes se empaquetan localmente (sin peticiones a internet).

### Espaciado, radios, sombras, movimiento

- Espaciado en múltiplos de 4 px: `--s-1` (4) … `--s-16` (64).
- Radios: `--r-sm` 6, `--r-md` 10, `--r-lg` 14, `--r-xl` 20, `--r-pill`.
- Movimiento: `--t-fast` 120 ms, `--t-med` 200 ms, `--ease`. Con «Movimiento reducido» (ajuste o preferencia del sistema) las transiciones se anulan; las simulaciones nunca avanzan sin que el usuario pulse reproducir.
- Disposición: `--sidebar-w` 232 px, `--controls-w` 320 px, `--header-h` 56 px.

## Componentes

| Componente | Clases | Notas |
|---|---|---|
| Botón | `.btn`, `--primary`, `--ghost`, `--danger`, `--sm` | Primario = acento lima, uno por zona |
| Botón de icono | `.icon-btn`, `--glass`, `--sm` | Siempre con `aria-label` y `title` |
| Chip / insignia | `.chip`, `.badge` | Los chips de filtro usan `aria-pressed` |
| Control numérico | `.ctl` | Etiqueta + símbolo + campo de texto con unidad + deslizador (lineal o logarítmico). Flechas ±paso, Mayús ×10 |
| Interruptor | `.switch` | `role="switch"` |
| Segmentado | `.segmented` | `role="radiogroup"`: niveles, tema, secciones móviles |
| Pestañas | `.tabs` | `role="tablist"`, navegación con flechas |
| Gráfica | `.chart` | Título + unidad, leyenda si hay ≥ 2 series, cursor en cruz con *tooltip*, vista de tabla y exportación CSV |
| Diálogo | `Dialog` (`<dialog>` nativo) | Foco atrapado, Esc cierra |
| Aviso | `toast()` | `role="status"`, desaparece solo |

## Escenas

- Rejilla con escala «agradable» (1-2-5), barra de escala con unidades y aviso de lo que no está a escala («proyectil no a escala»).
- Etiquetas de escena (`tag`) en monoespaciada sobre placa translúcida, con valores y unidades.
- Elementos arrastrables con contorno discontinuo en el color de acento y cursor de mano; también se mueven con el teclado cuando la escena tiene el foco.
- La predicción (trayectoria prevista, cónica) se dibuja discontinua; lo ocurrido, continuo.

## Disposición y responsive

- **Escritorio (> 1180 px):** barra lateral, escena, panel de controles a la derecha y panel de análisis abajo. Ambos paneles se pueden ocultar.
- **1180 – 900 px:** la barra lateral pasa a solo iconos.
- **≤ 900 px:** una sección a la vez (Simulación / Controles / Gráficas y teoría) con un selector segmentado.
- **≤ 560 px:** la barra lateral se convierte en navegación inferior.
- La escena usa *container queries*: al estrecharse oculta lo accesorio (estado de reproducción, leyenda del potencial, lecturas secundarias) sin depender del tamaño de la ventana.

## Accesibilidad

- Navegación completa con teclado, enlace «Saltar al contenido» y foco visible (anillo de acento).
- Todos los controles con etiqueta accesible y unidad; lecturas en vivo en `<dl>`.
- Contraste AA en texto. Modo de alto contraste del sistema (`forced-colors`) respetado.
- Atajos: Espacio (reproducir/pausar), R (reiniciar), «.» (paso), 1/2/3 (nivel), +/− y flechas (cámara), F (encuadrar), Supr (eliminar la carga seleccionada).
