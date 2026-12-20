# Hoja de ruta

## Hecho (0.1.0)

- Cuatro laboratorios completos: Projectile Motion, Gravity & Orbits, Pendulum, Electric Field.
- Motor de paso fijo determinista, ejecuciones comparables, gráficas en vivo con CSV, mediciones, ecuaciones con valores sustituidos, diagnósticos numéricos.
- Niveles Explore / Learn / Advanced, 19 experimentos guiados con comprobación automática, preguntas conceptuales, progreso.
- Guardado local, exportación e importación en JSON versionado con validación y migraciones.
- Tema oscuro y claro, responsive (una sección a la vez en móvil), accesibilidad con teclado.
- Lanzador local para Windows (`Iniciar Reality Lab.bat`).
- Pruebas numéricas, unitarias, de integración y end-to-end.

## Hecho (0.2.0): rediseño con objetivo

- Objetivo del producto: entender y resolver problemas de física viéndolos ocurrir (estudiantes 14–20 años y docentes).
- **Resolver**: 12 problemas tipo en 4 temas, solución paso a paso con sustitución y unidades, verificación con el motor, «verlo en movimiento» y «abrir en el laboratorio».
- **Academia**: 4 cursos, 13 lecciones (leer · predecir y medir · probar · pregunta), progreso y 8 logros.
- **Vista 3D** (three.js) para tiro parabólico y órbitas, con respaldo 2D sin WebGL.
- Nuevo diseño claro (azul Oxford + magenta, Red Hat), navegación superior/inferior, panel único de 4 pestañas, modo experto, bienvenida, recorrido guiado y personalización (tema, 5 acentos, texto grande, animaciones, calidad).

## Hecho (0.3.0): ampliación de temas

- **10 laboratorios nuevos** con el mismo diseño: plano inclinado, muelle y MAS, choques 1D, circuitos (Ohm y RC), campo magnético (con vista 3D), ondas en una cuerda, óptica geométrica, gas ideal (dinámica molecular), efecto fotoeléctrico y relatividad especial (simplificaciones indicadas).
- En total: 14 laboratorios, 59 retos, 43 problemas del Resolver en 14 temas y 14 cursos con 33 lecciones, todo verificado con el motor.
- Contenido agrupado por áreas (Mecánica, Oscilaciones y ondas, Gravitación, Electromagnetismo, Óptica, Termodinámica, Física moderna).
- Panel del laboratorio con ancho ajustable (arrastre, teclado, doble clic para restablecer).
- Opciones nuevas del contrato: `inactiveParams`, `liveProfiles`, `timeUnit`. *Bundle* dividido (sin avisos de tamaño).

## Hecho (0.3.1): sin límites de unidades

- Los deslizadores cubren los valores habituales, pero se puede **escribir** cualquier valor en un rango muy amplio (p. ej. masas de 10⁻⁶ a 10⁹ kg, velocidades hasta 10⁵ m/s o casi c, órbitas de estrellas, lentes de 50 m); admite notación `3e8`.
- La velocidad de reproducción, el paso Δt y el encuadre se adaptan a la escala; los números se muestran con cifras significativas.
- Campo eléctrico con unidades elegibles (fm…Mm, e…C); gas y metal «personalizados» en gas ideal y fotoeléctrico.
- El Resolver acepta datos en los mismos rangos y marca como imposibles los resultados más rápidos que la luz.
- Prueba automática `tests/numerical/limits.test.ts` para todos los extremos.

## Hecho (0.4.0): realismo y más 3D

- **Efectos realistas opcionales** (con 0 el modelo es el ideal): viento y aire más fino en altura en el tiro parabólico; resistencia del aire en el plano inclinado y en el péndulo; rozamiento de rodadura en los choques; rozamiento seco sobre el suelo en el muelle; resistencia interna de la pila en los circuitos.
- **Vistas 3D nuevas**: péndulo, muelle, plano inclinado (con las fuerzas) y choques, con piezas comunes en `src/rendering/three/studio.ts`. Ya son 7 laboratorios con 3D.
- **7 problemas nuevos del Resolver** (50 en total): velocidad terminal, alcance con aire y viento, distancia de frenado, esquiador con aire, choque y frenado, muelle con rozamiento seco y pila con resistencia interna. Todos se comprueban con la simulación, también en los extremos de sus datos.
- **3 retos nuevos** (62 en total): máxima potencia de una pila real, llegar justo con rozamiento y la amplitud con rozamiento seco.
- Prueba `tests/numerical/realism.test.ts` con las soluciones conocidas de cada efecto.

## Ideas siguientes

- Modo docente: compartir un problema o reto como enlace (`#/lab/...?p=`) y fichas imprimibles con la solución.
- Vista 3D para el campo eléctrico (superficie de potencial).

## Siguiente: escritorio (Windows primero)

- Empaquetar con **Tauri 2** (requiere instalar Rust y las WebView2 Build Tools). La app ya es compatible: rutas relativas, router por *hash*, sin servidor.
- Almacenamiento en archivos del sistema mediante `setStorageBackend` (carpeta de documentos del usuario) y diálogos nativos de abrir y guardar para los `.rlab.json`.
- Asociación de la extensión `.rlab.json`, instalador firmado y actualización automática.

## Después: web y móvil

- Publicar la compilación estática como web (PWA con funcionamiento sin conexión).
- Tauri Mobile o Capacitor para Android/iOS; revisar los gestos táctiles (ya hay pellizco para zoom y arrastre).

## Nuevos laboratorios (candidatos)

- Osciladores acoplados y modos normales.
- Interferencia y difracción (doble rendija, ondas en 2D).
- Circuitos RL y RLC (resonancia), inducción y ley de Faraday.
- Hidrostática (Arquímedes, presión) y fluidos (Bernoulli).
- Termodinámica: ciclos y máquinas térmicas, calor y conducción.
- Física moderna: modelo de Bohr y espectros, desintegración radiactiva.

## Mejoras de los laboratorios actuales

- Órbitas: problema de dos cuerpos con baricentro móvil y tres cuerpos restringido.
- Péndulo: péndulo doble (caos) y diagramas de Poincaré para el forzado.
- Campo eléctrico: conductores y líneas de campo en 3D.
- Proyectil: viento y efecto Magnus.

## Técnico

- Exportar escenas como imagen y gráficas como SVG.
- Internacionalización (inglés).
