

# **REALITY LAB**

## **Especificación maestra del producto, arquitectura técnica y plan de implementación**

**Nombre del proyecto:** Reality Lab\
**Tipo:** Laboratorio interactivo de simulación científica y aprendizaje.\
**Plataforma inicial:** Windows Desktop.\
**Plataformas futuras:** Web y dispositivos móviles.\
**Objetivo:** Construir una aplicación completa, visualmente atractiva, científicamente rigurosa y extensible, que permita experimentar con fenómenos físicos y científicos mediante simulaciones interactivas.

# **0. Instrucciones iniciales para Claude**

Quiero que desarrolles Reality Lab como un producto de software completo, no como un prototipo, una demostración visual o una colección de animaciones.

Tu responsabilidad es investigar, diseñar, programar, probar y entregar una aplicación funcional.

Debes trabajar de forma autónoma, tomando decisiones técnicas razonables sin detenerte constantemente a preguntarme qué librería, arquitectura o componente utilizar.

Antes de comenzar a programar:

1. Inspecciona el entorno de desarrollo y las herramientas disponibles.
2. Busca e inspecciona las skills disponibles relacionadas con:
   - UI/UX Design.
   - Frontend Design.
   - Design Systems.
   - Three.js y visualización 3D.
   - Simulación física y métodos numéricos.
   - Scientific Computing.
   - Data Visualization.
   - Accesibilidad.
   - Desarrollo de aplicaciones de escritorio.
3. Investiga las librerías más apropiadas para construir cada componente.
4. Comprueba las versiones actuales, compatibilidad y licencias.
5. Analiza brevemente las soluciones existentes, como PhET, GeoGebra, Algodoo, Universe Sandbox, Falstad y otras herramientas relevantes.
6. Identifica qué puede hacer diferente a Reality Lab y cómo evitar que termine siendo una copia de herramientas existentes.
7. Elabora un plan técnico breve y comienza directamente la implementación.

**Importante:** No debes detenerte después de presentar un plan. El objetivo es que ejecutes el proyecto completo.

Al terminar, entrega:

- Código fuente completo.
- Aplicación funcional.
- Instalador o paquete ejecutable para Windows.
- Documentación técnica.
- Pruebas automatizadas.
- Instrucciones de instalación y compilación.
- Lista de funcionalidades implementadas.
- Limitaciones conocidas.
- Arquitectura preparada para incorporar nuevas simulaciones.

No afirmes que algo funciona si no lo has implementado y probado. No dejes botones decorativos, controles sin funcionalidad ni simulaciones que únicamente reproduzcan animaciones sin resolver las ecuaciones correspondientes.

# **1. Visión del producto**

Reality Lab será un laboratorio científico interactivo donde cualquier persona pueda explorar cómo funciona el mundo mediante simulaciones.

La idea es transformar conceptos abstractos de física, matemáticas, astronomía, química y otras ciencias en experiencias visuales que puedan manipularse directamente.

En lugar de limitarse a leer una explicación sobre un fenómeno, el usuario podrá modificar sus condiciones iniciales y observar cómo cambia el resultado.

Por ejemplo:

- Modificar la velocidad inicial de un proyectil y observar su trayectoria.
- Cambiar la masa de un planeta y estudiar cómo afecta a su órbita.
- Alterar la longitud de un péndulo y observar cómo cambia su periodo.
- Colocar cargas eléctricas en diferentes posiciones y visualizar sus campos.
- Modificar parámetros de una onda y observar interferencias.
- Experimentar con gravedad, energía, fuerzas y movimiento.

El objetivo es que el usuario pueda experimentar libremente, aprender mediante observación y comprender las relaciones matemáticas detrás de cada fenómeno.

Reality Lab no debe ser simplemente una aplicación educativa tradicional.

Debe sentirse como un **laboratorio científico digital e interactivo**.

## **1.1 Principios fundamentales**

- **Rigor científico:** Los resultados deben proceder de modelos matemáticos reales.
- **Interactividad:** Los parámetros deben poder modificarse fácilmente.
- **Visualización:** Los fenómenos deben representarse de forma clara y atractiva.
- **Aprendizaje progresivo:** Los usuarios principiantes y avanzados deben poder utilizar la misma simulación.
- **Experimentación libre:** No obligar al usuario a seguir cursos o instrucciones.
- **Reproducibilidad:** Poder guardar y recuperar experimentos.
- **Modularidad:** Cada simulación debe ser independiente y extensible.
- **Transparencia:** Explicar las simplificaciones y limitaciones de cada modelo.
- **Independencia de IA:** Las ecuaciones y resultados numéricos deben calcularse mediante código determinista, no mediante un modelo de lenguaje.

# **2. Usuarios y experiencias principales**

## **2.1 Usuarios objetivo**

- Personas curiosas por la ciencia.
- Estudiantes de secundaria y universidad.
- Estudiantes de ingeniería.
- Personas autodidactas.
- Profesores que necesiten demostrar fenómenos.
- Personas interesadas en física, matemáticas y astronomía.
- Usuarios avanzados que quieran inspeccionar parámetros, ecuaciones y resultados.

No es necesario satisfacer todas las necesidades de estos grupos desde la primera versión. El objetivo es construir una base sólida que permita atenderlos progresivamente.

## **2.2 Experiencia general**

El flujo principal debe ser:

1. El usuario abre Reality Lab.
2. Explora el catálogo de laboratorios.
3. Selecciona una simulación.
4. Observa una escena interactiva.
5. Modifica los parámetros.
6. Ejecuta o pausa la simulación.
7. Consulta gráficas y mediciones.
8. Inspecciona las ecuaciones.
9. Puede realizar experimentos guiados o experimentar libremente.
10. Guarda su configuración si desea continuar posteriormente.

# **3. Primera versión: simulaciones iniciales**

La primera versión debe incluir cuatro simulaciones completas.

No quiero veinte simulaciones superficiales. Prefiero cuatro simulaciones bien desarrolladas, con matemáticas correctas, buenos controles, visualizaciones atractivas y suficientes posibilidades de experimentación.

Las cuatro simulaciones iniciales serán:

[Biology Virtual Labs | Scivra](https://images.openai.com/static-rsc-4/xtSPiw1tr2K22dQlTEtnY4onurV-vhMgddin3AhoYNw4icpDt3q6zWDSR8dbOqxz-LLAFPorzO7l1T6mn-QdlDr5hR3_-m8zPUd6byn-J0ocWtQf6FH4GLezlXXmwwlWTdXr4BbkT5yVBLnwMhhRwjJQD99DRcJgNrr8FayXZls?purpose=inline)

**1. Projectile Motion Lab**

Movimiento parabólico, velocidad inicial, gravedad, resistencia del aire y trayectorias.

[Universe Sandbox - WISE Score & Review | Screenwise](https://images.openai.com/static-rsc-4/k2qG8Qgrxt6CF8502W1iBH3oBmfcpf7Qg91AyBrSqjBNalWiHUDxqcyRyjUdps90drn3UlwAeH85RpFq0J80Vi7XZgsWyBW7DnE5OiXwrCBpMW2mfu_iiHp4mmW9E1d_Ha48et5B-nxBrq95sIi7fS2xpAXVM4Pq6GWpSe--vio?purpose=inline)

**2. Gravity & Orbits Lab**

Gravitación, órbitas circulares y elípticas, velocidad orbital y trayectorias de escape.

[Interactive Physics Simulations – Free Online Lab | PhysicsHub](https://images.openai.com/static-rsc-4/IHQVYLjB1QvVRYauXMFChRkDpxujTcwtMNgceU3ILEvMe09qNMStE2hYq5oAqCMv5ncnAcdkc0R00bjIz3qBWDhJ4dnwkmYV2GHr6FUEot9X6SHKCbJYPFFIV1pD8YWky0PTFsAHXoPjQgxr-ipYUnCG2SC8LIwI9F6jtZhuJmM?purpose=inline)

**3. Pendulum Lab**

Oscilaciones, péndulos simples, amortiguamiento y comportamiento dinámico.

[4.8 Extended Topic: The Four Basic Forces—An Introduction - College Physics 2e | OpenStax](https://images.openai.com/static-rsc-4/Qrk9pIfsxevoXbgEEfNRWKd6YAoORo9nrudt1P88F0LYDHxz8MUJC1lYBkQBaf1NS4Wu9R9OrHWwb6iXfJJXjwXcpc3fpMvXgW0_AOKqnU-76mavfb0N1bWmyqba1dDnZS_NWN-ZT9G5bev_YhqvuPcleV3halfsiIf_vi3ofRA?purpose=inline)

**4. Electric Field Lab**

Cargas eléctricas, campos, potencial eléctrico, líneas de campo y superficies equipotenciales.

Cada simulación debe tener una experiencia propia, pero compartir componentes, controles, sistema de gráficas y estructura de aprendizaje.

# **4. Especificaciones de las simulaciones**

## **4.1 Projectile Motion Lab**

[GeoRock > Cálculo > Metodo Lumped Mass](https://images.openai.com/static-rsc-4/GX_v7Vt16BUAe46RCMmp78zRyD8gm3LAUpZ03xotdZjXQenezqjTWQ0NDAAIcvPXX0qUkNZ4JsqTherZFCGHAu_61j-HDY_ucV8qXl_ki4CLZ6NWfIXH8ekQw4aHJg5Bdv0uVrAld6TPi3M6KdPU6V1nTebyytrcgK56iNcxJnU?purpose=inline)

[Physics 2211 Lab 6 - Lab Manual](https://images.openai.com/static-rsc-4/u7ds9Dzu1sWyoCcKgb_NyM9o4iuLjwspdgfT91Gnk8aVmOQCw7aL-DH_y1IOCipN8lSpWUTHwim2eLKacCKrCsMYuf4c-kd6u0S1gGm__pgnMABiF6pWEfTZQEnkw8u-CCRRs5uWIBJGI8GdAQkQuXm90xLEFh7y9XpY8WBwtmI?purpose=inline)

[Force Energy & Momentum – A Level Physics AQA Revision – Study Rocket](https://images.openai.com/static-rsc-4/vuErdZVjKyz_yFmvYAsvJi_6Dz2xoEkDrR-SbsCP1XCzpEN5lxsXB0aiqCDa2eF8pzGndP4-yTIhRwxNT-p3p1Br20hGXIhBXZeej18a0Uz53JExQ-ZHvj54uVAhcQbpwQRqJR1liJWQmsbfXZdFQHsN-BmKJYcGy9VWxIVkEXQ?purpose=inline)

8

### **Objetivo**

Permitir experimentar con el movimiento de proyectiles en dos dimensiones y comprender cómo afectan las condiciones iniciales a su trayectoria.

### **Modelo matemático**

Para el modelo ideal sin resistencia del aire:

\\[ a_x=0 \\]

\\[ a_y=-g \\]

Posiciones:

\\[ x(t)=x_0+v\_{x0}t \\]

\\[ y(t)=y_0+v\_{y0}t-\frac{1}{2}gt^2 \\]

Componentes de velocidad inicial:

\\[ v\_{x0}=v_0\cos(\theta) \\]

\\[ v\_{y0}=v_0\sin(\theta) \\]

El programa debe calcular:

- Tiempo hasta la altura máxima.
- Altura máxima.
- Tiempo de vuelo.
- Alcance horizontal.
- Velocidad de impacto.
- Ángulo de impacto.

Es importante contemplar alturas iniciales y finales diferentes. No asumir que el proyectil siempre aterriza al mismo nivel desde el que fue lanzado.

### **Resistencia del aire**

Implementar un segundo modelo seleccionable con resistencia cuadrática:

\\[ F_d=-\frac{1}{2}\rho C_d A |v|v \\]

Donde:

- \\(\rho\\): densidad del aire.
- \\(C_d\\): coeficiente de arrastre.
- \\(A\\): área frontal.
- \\(v\\): velocidad.
- \\(m\\): masa del objeto.

La aceleración debida al arrastre será:

\\[ a_d=\frac{F_d}{m} \\]

Los parámetros avanzados deben estar disponibles en un panel adicional.

Utilizar un integrador numérico apropiado, como Runge-Kutta, y documentar las aproximaciones.

### **Visualización**

La escena debe incluir:

- Terreno y sistema de coordenadas.
- Proyectil.
- Trayectoria.
- Vectores de velocidad.
- Vector de aceleración.
- Punto de altura máxima.
- Punto de impacto.
- Cuadrícula y escala.
- Zoom y desplazamiento.
- Posibilidad de mostrar u ocultar vectores.

### **Controles**

- Velocidad inicial.
- Ángulo de lanzamiento.
- Altura inicial.
- Gravedad.
- Selección de planeta: Tierra, Luna y Marte.
- Resistencia del aire activada/desactivada.
- Parámetros avanzados de arrastre.
- Velocidad de simulación.
- Reiniciar.
- Pausar.
- Avanzar un paso.
- Limpiar trayectoria.

Cuando sea útil, permitir manipulación directa: por ejemplo, modificar el ángulo arrastrando el vector de lanzamiento.

### **Gráficas**

- Altura respecto al tiempo.
- Posición horizontal respecto al tiempo.
- Velocidad horizontal.
- Velocidad vertical.
- Rapidez total.
- Comparación entre trayectorias.

### **Experimentos guiados**

1. Encontrar el ángulo que maximiza el alcance cuando el lanzamiento y aterrizaje se encuentran a la misma altura.
2. Alcanzar un objetivo a determinada distancia y altura.
3. Comparar el movimiento en la Tierra y la Luna.
4. Comparar el movimiento ideal con el movimiento con resistencia del aire.

Debe explicarse que el resultado de 45° para el alcance máximo solamente se cumple bajo determinadas condiciones ideales.

### **Pruebas científicas**

- La solución numérica sin arrastre debe coincidir con la solución analítica dentro de una tolerancia documentada.
- Cambiar la gravedad debe modificar correctamente la trayectoria.
- El caso de velocidad inicial cero debe manejarse sin errores.
- Los parámetros inválidos deben rechazarse o corregirse de forma explícita.

## **4.2 Gravity & Orbits Lab**

[Photo | Animation showing a planet in orbit on an elliptical path | UCLA](https://images.openai.com/static-rsc-4/Y_Th6EVMVJcvBEz60tboSwe1h2_gGEy1wY4S4ccxAIy2m959-F0brKYnkbvQFDSF2TJ9la11dAdxrySwhu-v_r4CkNjX75TaqLWcuNpfGYsrMHbyCnrdn-GWVX7v1KIV4fghdM8CAsRliX1VRcI3toOXNsyX1zH4iAbqtAQpo_s?purpose=inline)

[Satellite Collision Detection: A Hands-On Coding Experience | Science Project](https://images.openai.com/static-rsc-4/XbDP6ptD52zZXuLChMPjMNqQVlz0rvZ1tUnOR1RNuu3CaVDlyD2suQtJoQNJA5-hyHZNCdAauSkWzOvoPoey1xo8RLdBpA8wWYBhJm5yJbpPyv7lRaItWbobWEwJz0O4egxjU6nX8TlR8j6Ufn1DcDNpplbdrXJtn-OKVqmt458?purpose=inline)

[GitHub - DavidVB10/Solar_System_Simulation: Integration of the gravitational laws of motion using solve_ivp from the python module scipy and the RK32 (Runge-Kutta 3(2)) method to simulate the motion of the solar system using real-time data of position and velocity of the planets obtained with the astropy module. · GitHub](https://images.openai.com/static-rsc-4/pe4YfWvxx_LZy0ovhDCbMfy6Dw4Sqj9SYiz1SnGLxe_LlIpwiVJvM09lUhpCWuqviVBTNOs7sA3aikKy0__F_iqgwmgsyYfaJuoxGg5-SwIRM16PyD68QyiQxl9n6lSMDTsdpMnNDuNsF-PDQTuIhkzyrTWZwvpBbMrKeWYl60M?purpose=inline)

13

### **Objetivo**

Explorar la gravitación y el movimiento orbital modificando masas, distancias y velocidades iniciales.

### **Modelo matemático**

Aceleración gravitatoria:

\\[ \vec a=-\frac{GM}{|\vec r|^3}\vec r \\]

Donde:

- \\(G\\): constante de gravitación universal.
- \\(M\\): masa del cuerpo central.
- \\(\vec r\\): vector desde el cuerpo central hasta el objeto orbitante.

La primera implementación debe contemplar un cuerpo central y un objeto orbitante.

Posteriormente se podrá ampliar a sistemas de dos cuerpos y N cuerpos.

### **Funcionalidades**

- Órbitas circulares.
- Órbitas elípticas.
- Trayectorias de escape.
- Trayectorias de colisión.
- Trayectorias orbitales.
- Vectores de velocidad.
- Vectores de aceleración gravitatoria.
- Visualización de energía cinética y potencial.
- Comparación entre órbitas.
- Cámara con zoom y desplazamiento.

Incluir configuraciones preestablecidas:

- Órbita circular.
- Órbita elíptica.
- Velocidad de escape.
- Colisión con el cuerpo central.

### **Controles**

- Masa del cuerpo central.
- Masa del objeto orbitante.
- Distancia inicial.
- Velocidad tangencial inicial.
- Velocidad radial inicial.
- Constante gravitatoria.
- Escala temporal.
- Paso de integración, en modo avanzado.
- Longitud de trayectoria.

### **Gráficas**

- Distancia al cuerpo central respecto al tiempo.
- Velocidad respecto al tiempo.
- Energía cinética.
- Energía potencial.
- Energía mecánica total.
- Momento angular.

### **Experimentos guiados**

1. Calcular y encontrar la velocidad orbital circular.
2. Reducir la velocidad hasta provocar una colisión.
3. Aumentar la velocidad hasta obtener una trayectoria de escape.
4. Comparar órbitas con distintas velocidades.
5. Investigar cómo afecta el paso de integración a la conservación de energía.

### **Consideraciones técnicas**

Utilizar integración numérica de paso fijo, independiente de los FPS de renderizado.

Evaluar métodos como Velocity Verlet o integradores simplécticos para el comportamiento orbital a largo plazo.

Implementar:

- Detección de colisiones.
- Manejo de aproximaciones cercanas.
- Control de estabilidad numérica.
- Indicadores de posibles errores numéricos.
- Escalas visuales explícitas.

No representar tamaños y distancias como si estuvieran a escala real cuando no lo estén.

## **4.3 Pendulum Lab**

[Wolfram Demonstrations Project](https://images.openai.com/static-rsc-4/I_UUYjxcxmDQWVzoS3Ebh3mc2wRrN0jvRdUstQa6sKnjvkazyhloCnkBnGcbl4kPv57xcN9z-wsd8Pr7Zag5eFJPqEVMwSptGL5Hs3DLWMJzml85PrrFaqAHC3fQxvIpzk6nvjetM2oezquVOMnCOg1-N-KITP5BH8e3TFnb8ow?purpose=inline)

[Double Pendulum: Interactive Physics Simulation | PhysicsHub](https://images.openai.com/static-rsc-4/4aDLQyDjqslrdV1KFy68driAa2Ajf_r35p8zRbMppjyzRF1PdLdLyfFWIsSy2TYfHIjZO-jQ6pyrYNW0dW56HtAyGMJ-ApsLyiI3F4JT1hq1Bi_jrdmQ25ihxVI3H3VnT-iuXGKCUE4t9hKYVJLkV9N6XmI6IEzAfn_ZYjAUgh0?purpose=inline)

[Harmonic motion 4](https://images.openai.com/static-rsc-4/uqGZAf_BaS4tKF9ySZpatbNSHMaZtFE8Ky-QXNPB7-A12EUBNMWvCsuUUh9lMqXZohYu_f6304-ZipPuYsgEilMr-Kl1ao63NozTIdVm9qqt2PCTEVT8-g8cZ_9KAHYaRNI4cvZmvu9EmbgqE3ZgVZcDsJy95_qF8-yzSIASoNw?purpose=inline)

15

### **Objetivo**

Explorar el comportamiento oscilatorio de un péndulo y comprender cómo influyen la longitud, gravedad, ángulo inicial y amortiguamiento.

### **Modelo matemático**

Ecuación del péndulo simple:

\\[ \theta''+\frac{g}{L}\sin(\theta)=0 \\]

Aproximación para ángulos pequeños:

\\[ T\approx 2\pi\sqrt{\frac{L}{g}} \\]

El sistema debe integrar la ecuación no lineal para ángulos generales.

La aproximación de ángulo pequeño debe mostrarse como referencia y compararse con los resultados simulados.

### **Amortiguamiento**

Agregar un modelo opcional:

\\[ \theta''+b\theta'+\frac{g}{L}\sin(\theta)=0 \\]

Documentar las unidades y la definición exacta del parámetro de amortiguamiento.

### **Visualización**

- Punto de suspensión.
- Cuerda o barra.
- Masa del péndulo.
- Posición de equilibrio.
- Indicador angular.
- Trayectoria del movimiento.
- Vector de velocidad.
- Opcionalmente, comparación de dos péndulos.

### **Controles**

- Longitud.
- Gravedad.
- Ángulo inicial.
- Velocidad angular inicial.
- Masa.
- Amortiguamiento.
- Opcionalmente, excitación externa en modo avanzado.

La interfaz debe explicar que la masa no afecta al periodo del péndulo simple ideal, aunque sí puede ser relevante en otros modelos.

### **Gráficas**

- Ángulo respecto al tiempo.
- Velocidad angular.
- Aceleración angular.
- Energía mecánica.
- Periodo medido.

### **Experimentos guiados**

1. Comparar ángulos pequeños y grandes.
2. Modificar la longitud y observar el periodo.
3. Comparar el comportamiento en la Tierra y la Luna.
4. Introducir amortiguamiento y observar la pérdida de energía.
5. Comparar el periodo simulado con la aproximación analítica.

### **Pruebas científicas**

- Para ángulos pequeños, el periodo debe aproximarse a la fórmula teórica.
- A mayor longitud, mayor periodo.
- A mayor gravedad, menor periodo.
- El amortiguamiento debe reducir la energía mecánica.
- La simulación debe mantenerse estable en el rango de ángulos soportado.

## **4.4 Electric Field Lab**

[4.8 Extended Topic: The Four Basic Forces—An Introduction - College Physics 2e | OpenStax](https://images.openai.com/static-rsc-4/Qrk9pIfsxevoXbgEEfNRWKd6YAoORo9nrudt1P88F0LYDHxz8MUJC1lYBkQBaf1NS4Wu9R9OrHWwb6iXfJJXjwXcpc3fpMvXgW0_AOKqnU-76mavfb0N1bWmyqba1dDnZS_NWN-ZT9G5bev_YhqvuPcleV3halfsiIf_vi3ofRA?purpose=inline)

[File:Electric-dipole-field-lines-and-equipotential-lines.svg - Wikimedia Commons](https://images.openai.com/static-rsc-4/sWJP85KEnl1iKGtrFJW0nIrZPfqk-pIgZlTn1sAgJhZ3xc3W9CQEu0EE8JDU-P9VFa-oO_4o9PxHOYvbBB822oFi5xg7sgbnXve2YHqAEtKRFqlni5u3_g3XJVLvsTQqgxyY80CTo3puJNuXMDzmdTr5BwcLxn4NlaZSu9yGljw?purpose=inline)

[Electric Field Visualization | Devpost](https://images.openai.com/static-rsc-4/Wuh35x1LP3heN9AJekr7iKEJmlUbVe_KlsF9thxgsEika8n1RvluTnS9L3wK35xWJy8kHXEpOFw_g-T3a3y73I23wuKVJ99THR6yDgG2fJER0C5ZyKFu3obZbGuCv2U0s7ZaprfJQ8PYy_HUspRsKkXYIhpOyaNc8hAgubikGXY?purpose=inline)

14

### **Objetivo**

Visualizar cómo las cargas eléctricas generan campos y potenciales eléctricos, y cómo se combinan mediante el principio de superposición.

### **Modelo matemático**

Campo eléctrico de una carga puntual:

\\[ \vec E=k\frac{q\vec r}{|\vec r|^3} \\]

Potencial eléctrico:

\\[ V=k\frac{q}{|\vec r|} \\]

Para múltiples cargas, sumar vectorialmente los campos y algebraicamente los potenciales.

Debe definirse claramente la convención del vector \\(\vec r\\), para evitar errores en la dirección del campo.

### **Visualización**

- Espacio de trabajo bidimensional.
- Cargas positivas y negativas.
- Cargas arrastrables.
- Vectores de campo eléctrico.
- Líneas de campo.
- Superficies equipotenciales.
- Mapa de potencial mediante colores.
- Leyenda de colores.
- Carga de prueba opcional.

Las líneas de campo deben calcularse a partir del campo eléctrico. No deben ser curvas decorativas dibujadas arbitrariamente.

### **Controles**

- Añadir cargas positivas y negativas.
- Modificar magnitud.
- Arrastrar cargas.
- Activar/desactivar vectores.
- Activar/desactivar líneas de campo.
- Mostrar/ocultar equipotenciales.
- Modificar densidad de visualización.
- Añadir o eliminar carga de prueba.
- Reiniciar configuraciones.

### **Configuraciones preestablecidas**

- Una carga positiva.
- Una carga negativa.
- Dipolo eléctrico.
- Dos cargas positivas.
- Dos cargas negativas.
- Configuraciones personalizadas.

### **Gráficas y mediciones**

- Magnitud del campo eléctrico en la posición del cursor.
- Potencial eléctrico.
- Componentes del campo.
- Fuerza sobre la carga de prueba.
- Diferencia de potencial entre dos puntos.

### **Experimentos guiados**

1. Comparar el campo de una carga positiva y negativa.
2. Construir un dipolo eléctrico.
3. Investigar el punto de campo nulo entre cargas.
4. Estudiar cómo disminuye el campo con la distancia.
5. Comparar las líneas de campo y las equipotenciales.

### **Consideraciones científicas**

- Utilizar una escala de colores adecuada.
- Mostrar unidades.
- Evitar singularidades numéricas en las posiciones exactas de las cargas.
- Enmascarar o limitar las evaluaciones demasiado cercanas a una carga.
- Explicar que las cargas puntuales son idealizaciones matemáticas.

# **5. Sistema de aprendizaje compartido**

Todas las simulaciones deben utilizar una estructura de aprendizaje común.

## **5.1 Tres niveles de experiencia**

**Explore**

Para experimentar libremente:

- Controles sencillos.
- Visualización.
- Mediciones principales.
- Configuraciones preestablecidas.
- Explicación breve.

**Learn**

Para comprender el fenómeno:

- Explicación conceptual.
- Ecuaciones.
- Variables y unidades.
- Experimentos guiados.
- Preguntas conceptuales.
- Pistas contextuales.

**Advanced**

Para usuarios que quieren profundizar:

- Todos los parámetros.
- Ecuaciones completas.
- Métodos numéricos.
- Gráficas adicionales.
- Diagnósticos de precisión.
- Limitaciones del modelo.
- Configuraciones avanzadas.

El usuario debe poder cambiar entre niveles sin perder su experimento.

## **5.2 Experimentos guiados**

Cada simulación debe incluir al menos tres experimentos guiados.

Cada uno debe contener:

- Objetivo.
- Configuración inicial.
- Instrucciones.
- Condición de éxito.
- Pistas opcionales.
- Explicación final.

La evaluación debe ser determinista siempre que sea posible.

Ejemplo:

**Desafío: alcanza el objetivo**

Se coloca un objetivo a una distancia determinada. El usuario modifica la velocidad y el ángulo hasta alcanzar el objetivo.

La aplicación detecta automáticamente si la trayectoria entra en la zona definida.

Al completarlo, explica la relación entre velocidad, ángulo y alcance.

## **5.3 Progreso**

Implementar un sistema sencillo y local:

- Experimentos completados.
- Mejores resultados.
- Simulaciones recientes.
- Favoritos.

No implementar cuentas, rankings o funciones sociales complejas en la primera versión.

# **6. Diseño visual y experiencia de usuario**

Este apartado es especialmente importante.

Quiero una aplicación visualmente atractiva, moderna, original y profesional. La interfaz debe transmitir que estamos utilizando un laboratorio científico interactivo.

No debe parecer un dashboard administrativo, una plantilla SaaS ni una aplicación educativa genérica.

Debe tener una identidad visual propia.

## **6.1 Dirección artística**

La dirección visual debe incluir:

- Superficies oscuras y tonos neutros como base.
- Acentos cromáticos controlados.
- Tipografía moderna y legible.
- Buena jerarquía visual.
- Espaciado generoso.
- Profundidad visual sutil.
- Transiciones suaves.
- Gráficas limpias.
- Elementos científicos claramente diferenciados.

El tema oscuro será la prioridad inicial. Se puede añadir un tema claro si se implementa de forma coherente.

No copiar la interfaz de PhET, GeoGebra, MATLAB ni otras herramientas.

## **6.2 Estructura principal**

La aplicación tendrá cuatro zonas principales:

1. **Barra lateral de navegación**
   - Identidad de Reality Lab.
   - Biblioteca de laboratorios.
   - Experimentos recientes.
   - Favoritos.
   - Progreso.
   - Configuración.
2. **Área principal de simulación**
   - Escena 2D o 3D.
   - Manipulación directa.
   - Controles visuales de reproducción.
   - Visualización dominante.
3. **Panel de controles**
   - Parámetros agrupados.
   - Sliders.
   - Campos numéricos.
   - Toggles.
   - Presets.
   - Parámetros avanzados plegables.
4. **Panel de análisis**
   - Mediciones.
   - Gráficas.
   - Ecuaciones.
   - Explicaciones.
   - Experimentos guiados.

La escena debe ser el elemento dominante.

Los paneles deben poder contraerse para evitar saturación.

## **6.3 Pantallas**

Implementar:

- Bienvenida.
- Biblioteca de laboratorios.
- Espacio de simulación.
- Vista de experimentos guiados.
- Experimentos guardados.
- Progreso.
- Configuración.

### **Biblioteca de laboratorios**

Cada simulación debe mostrar:

- Nombre.
- Área científica.
- Descripción breve.
- Imagen o vista previa.
- Nivel de dificultad.
- Duración estimada de un experimento.
- Modos disponibles.

No saturar la biblioteca con demasiada información.

### **Espacio de simulación**

Debe priorizar la escena interactiva.

Los controles y las gráficas deben estar organizados alrededor de ella.

### **Diseño adaptable**

Aunque Windows es la plataforma inicial, los componentes deben diseñarse para adaptarse a pantallas más pequeñas.

En dispositivos móviles, la interfaz deberá priorizar una sección a la vez:

- Simulación.
- Controles.
- Gráficas y explicación.

No comprimir la interfaz de escritorio en una pantalla de teléfono.

## **6.4 Skills de diseño**

Antes de implementar la interfaz, busca y utiliza las skills de diseño disponibles.

Investiga buenas prácticas para:

- Scientific Visualization.
- Interactive Data Visualization.
- Desktop Application UX.
- Design Systems.
- Responsive Design.
- Accesibilidad.
- Visualización científica de datos complejos.

Construye un sistema de diseño con:

- Colores.
- Tipografía.
- Espaciado.
- Bordes y elevación.
- Botones.
- Inputs.
- Sliders.
- Gráficas.
- Colores semánticos para variables científicas.
- Animaciones y transiciones.

No seleccionar colores de manera independiente para cada pantalla. Debe existir coherencia.

## **6.5 Accesibilidad**

- Navegación mediante teclado.
- Estados de foco visibles.
- Controles con etiquetas y unidades.
- No depender exclusivamente del color.
- Texto legible.
- Gráficas comprensibles.
- Compatibilidad con escalado de Windows.
- Respeto a preferencias de movimiento reducido cuando sea posible.

# **7. Arquitectura técnica**

La arquitectura debe separar la interfaz, los cálculos matemáticos, el motor de simulación y la representación visual.

## **7.1 Stack tecnológico recomendado**

Investiga las versiones actuales antes de seleccionar las dependencias.

### **Aplicación de escritorio**

**Tauri 2**

Ventajas:

- Aplicación ligera.
- Adecuada para Windows.
- Frontend web reutilizable.
- Posibilidad de utilizar Rust para integraciones nativas.
- Menor sobrecarga que Electron en muchos escenarios.

Electron puede utilizarse si existe una razón técnica concreta que lo haga más conveniente.

### **Frontend**

- React.
- TypeScript.
- Vite.
- CSS Variables.
- Sistema de componentes propio o librería mantenida.
- Gestión de estado ligera.

Utilizar TypeScript en modo estricto.

### **Renderizado 2D**

Evaluar:

- Canvas 2D.
- PixiJS.

Elegir según complejidad y rendimiento.

### **Renderizado 3D**

**Three.js** como opción preferida.

React Three Fiber puede utilizarse si simplifica realmente el desarrollo sin complicar innecesariamente la arquitectura.

### **Gráficas**

Evaluar:

- uPlot.
- Plotly.
- Renderizado propio para gráficas especializadas.

No incorporar dependencias pesadas si una solución ligera es suficiente.

### **Cálculo científico**

- TypeScript para modelos sencillos.
- Web Workers para tareas que puedan bloquear la interfaz.
- Librerías numéricas cuando aporten valor real.
- Rust/WASM como posible evolución futura.

Python no debe ser un requisito para ejecutar la aplicación final.

Puede utilizarse durante el desarrollo para validar cálculos o crear herramientas de referencia.

# **8. Separación de componentes**

La aplicación debe organizarse en capas:

**1. Application Shell**

Navegación, ventanas, preferencias y configuración.

**2. Simulation Registry**

Registro de simulaciones, metadatos, parámetros por defecto y carga de módulos.

**3. Simulation Engine**

Motor de tiempo, pausas, reproducción, pasos de integración y estados.

**4. Scientific Models**

Ecuaciones, fuerzas, derivadas, restricciones y soluciones analíticas.

**5. Rendering**

Escenas 2D, 3D, vectores, gráficas y visualización científica.

**6. Learning Layer**

Explicaciones, ecuaciones, desafíos, pistas y criterios de éxito.

**7. Persistence**

Guardado de experimentos, preferencias y progreso.

**8. Testing**

Pruebas unitarias, numéricas, integración y rendimiento.

## **8.1 Contrato de cada simulación**

Cada simulación debe implementar una interfaz común que incluya:

- ID único.
- Metadatos.
- Área científica.
- Objetivos de aprendizaje.
- Parámetros por defecto.
- Validación de parámetros.
- Creación del estado inicial.
- Actualización determinista del estado.
- Cálculos analíticos opcionales.
- Mediciones.
- Series para gráficas.
- Experimentos guiados.
- Suposiciones y limitaciones.
- Serialización de parámetros.

El cálculo científico debe poder probarse sin renderizar una escena.

# **9. Motor de simulación**

Utilizar un paso temporal fijo e independiente de la tasa de refresco de la pantalla.

Implementar:

- Acumulador de tiempo.
- Integración por pasos fijos.
- Interpolación visual cuando sea necesaria.
- Control de velocidad.
- Pausa.
- Reinicio.
- Avance de un paso.
- Control de estados inválidos.
- Limitación de saltos temporales grandes.

No utilizar directamente el tiempo variable de `requestAnimationFrame` como paso de integración física.

Esto es especialmente importante para evitar resultados inconsistentes cuando cambian los FPS.

# **10. Rigor científico y métodos numéricos**

La credibilidad científica es fundamental.

## **10.1 Unidades**

Utilizar SI internamente siempre que sea posible:

| Magnitud        | Unidad    |
| --------------- | --------- |
| Distancia       | Metro     |
| Tiempo          | Segundo   |
| Masa            | Kilogramo |
| Velocidad       | m/s       |
| Aceleración     | m/s²      |
| Fuerza          | Newton    |
| Carga           | Coulomb   |
| Campo eléctrico | N/C o V/m |
| Potencial       | Volt      |

Si se utilizan unidades normalizadas, debe indicarse claramente.

## **10.2 Métodos numéricos**

Seleccionar el método de acuerdo con el sistema:

- Movimiento parabólico ideal: solución analítica.
- Movimiento con arrastre: Runge-Kutta.
- Péndulo: integrador estable con comprobación energética.
- Órbitas: métodos simplécticos como Velocity Verlet cuando corresponda.
- Campo eléctrico: evaluación directa y trazado numérico de líneas de campo.

Documentar por qué se seleccionó cada método.

## **10.3 Diagnósticos**

Cuando corresponda:

- Mostrar paso temporal.
- Mostrar velocidad de simulación.
- Detectar deriva energética.
- Detectar inestabilidad.
- Evitar propagación de NaN e Infinity.
- Controlar singularidades.
- Advertir cuando los parámetros producen resultados numéricamente poco fiables.

## **10.4 Documentación científica**

Crear:

`docs/scientific-models.md`

Debe contener:

- Ecuaciones.
- Variables.
- Unidades.
- Métodos numéricos.
- Suposiciones.
- Limitaciones.
- Referencias científicas utilizadas para validar los modelos.

# **11. Guardado de experimentos**

Toda la información de la primera versión debe almacenarse localmente.

Evaluar SQLite o archivos JSON según las necesidades reales.

Guardar:

- Preferencias.
- Simulaciones recientes.
- Favoritos.
- Configuraciones guardadas.
- Progreso de experimentos.
- Notas opcionales.

## **11.1 Formato de experimento**

Crear un formato JSON versionado que contenga:

- Versión del formato.
- ID de la simulación.
- Versión del módulo.
- Parámetros.
- Estado inicial, cuando sea necesario.
- Título.
- Notas.
- Fecha de creación.
- Fecha de modificación.
- Preferencias de visualización relevantes.

Implementar:

- Guardar.
- Abrir.
- Duplicar.
- Renombrar.
- Eliminar.
- Exportar.
- Importar.

La importación debe validar el esquema. Los cambios de versión deben tener migraciones o avisos de incompatibilidad.

# **12. Inteligencia artificial**

La IA puede incorporarse en el futuro, pero no debe ser indispensable.

Posibles funcionalidades:

- Explicar un fenómeno en distintos niveles.
- Explicar una gráfica.
- Explicar una ecuación.
- Crear preguntas de práctica.
- Proporcionar pistas.
- Ayudar a diseñar experimentos.

Sin embargo, hay una regla fundamental:

**La IA nunca debe ser responsable de calcular los resultados físicos.**

Las respuestas numéricas deben proceder del motor matemático de Reality Lab.

Si se incorpora un tutor:

- Debe conocer los parámetros reales de la simulación.
- Debe recibir mediciones calculadas por el programa.
- No debe inventar resultados.
- Debe distinguir entre explicación y resultado verificado.
- Debe poder desactivarse.
- No debe exigir una cuenta en la nube.

Para la primera versión, priorizar los cálculos, las simulaciones y el aprendizaje determinista.

# **13. Rendimiento**

La aplicación debe funcionar correctamente en equipos Windows convencionales y no depender de una GPU de gama alta.

Objetivos:

- 60 FPS en simulaciones 2D habituales cuando el hardware lo permita.
- Controles responsivos.
- Sin bloqueos de interfaz.
- Actualización eficiente de gráficas.
- Evitar renderizados React innecesarios.
- Reutilizar recursos gráficos.
- Liberar correctamente geometrías, materiales y texturas de Three.js.
- Modo de renderizado reducido para equipos modestos.
- Adaptación correcta al redimensionamiento de ventana.

Si WebGL no está disponible, mostrar un error comprensible y ofrecer una alternativa 2D cuando sea viable.

# **14. Estructura del proyecto**

Se propone la siguiente estructura:

```
reality-lab/
├── README.md
├── LICENSE
├── package.json
├── pnpm-lock.yaml
├── vite.config.ts
├── tsconfig.json
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   ├── routes/
│   │   └── providers/
│   ├── components/
│   │   ├── layout/
│   │   ├── controls/
│   │   ├── graphs/
│   │   ├── overlays/
│   │   └── scientific/
│   ├── design-system/
│   │   ├── tokens.css
│   │   ├── typography.css
│   │   └── components/
│   ├── features/
│   │   ├── lab-library/
│   │   ├── experiment-workspace/
│   │   ├── saved-experiments/
│   │   ├── guided-learning/
│   │   └── settings/
│   ├── simulations/
│   │   ├── core/
│   │   ├── projectile-motion/
│   │   ├── gravity-orbits/
│   │   ├── pendulum/
│   │   └── electric-field/
│   ├── rendering/
│   │   ├── canvas2d/
│   │   ├── three/
│   │   └── charts/
│   ├── persistence/
│   ├── workers/
│   ├── utilities/
│   └── main.tsx
├── src-tauri/
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   └── src/
├── tests/
│   ├── unit/
│   ├── numerical/
│   ├── integration/
│   └── e2e/
├── docs/
│   ├── architecture.md
│   ├── scientific-models.md
│   ├── design-system.md
│   ├── adding-a-simulation.md
│   ├── testing.md
│   └── roadmap.md
└── assets/
    ├── icons/
    ├── textures/
    ├── illustrations/
    └── models/
```

Puedes adaptar la estructura cuando exista una razón técnica justificada, pero conserva la separación de responsabilidades.

# **15. Recursos 3D y visuales**

El proyecto debe tener una presentación visual cuidada, pero no es necesario utilizar modelos 3D fotorrealistas en todas partes.

Priorizar geometría procedural para:

- Planetas.
- Esferas.
- Trayectorias.
- Vectores.
- Rejillas.
- Barras.
- Campos.
- Objetos físicos sencillos.

Utilizar texturas cuando aporten valor real.

No sacrificar rendimiento o claridad científica por efectos visuales.

Si se utilizan modelos, texturas, iconos o fuentes de terceros:

- Verificar licencias.
- Registrar atribuciones.
- Evitar recursos de licencia desconocida.
- Preferir recursos propios o procedurales cuando sea razonable.
- Documentar los recursos utilizados.

**No utilizar imágenes generadas por IA como sustituto de geometría interactiva o visualizaciones matemáticas.** Una imagen estática no sustituye una escena científica calculada.

# **16. Pruebas y validación**

No basta con que las simulaciones se vean bien. Deben producir resultados correctos.

## **16.1 Pruebas unitarias**

Probar:

- Ecuaciones.
- Validación de parámetros.
- Estados iniciales.
- Integradores.
- Cálculos analíticos.
- Serialización.
- Migraciones.
- Condiciones de éxito de desafíos.

## **16.2 Validación numérica**

Ejemplos:

- El movimiento parabólico sin arrastre debe coincidir con la solución analítica.
- El periodo del péndulo debe aproximarse a la fórmula teórica para amplitudes pequeñas.
- Una órbita circular debe mantenerse estable dentro de una tolerancia definida.
- La energía orbital debe comportarse de acuerdo con el integrador utilizado.
- El campo eléctrico debe respetar simetrías y superposición.
- El campo debe invertir su dirección al invertir el signo de la carga.

Documentar los casos de referencia y las tolerancias.

## **16.3 Pruebas de interfaz**

Probar:

- Navegación.
- Apertura de simulaciones.
- Modificación de parámetros.
- Reinicio.
- Pausa y reproducción.
- Cambio de nivel de experiencia.
- Guardado y apertura.
- Importación y exportación.
- Experimentos guiados.
- Redimensionamiento.
- Accesibilidad mediante teclado.

## **16.4 Pruebas de aceptación**

La primera versión no estará completa hasta que:

- Las cuatro simulaciones funcionen.
- Todos los controles visibles realicen acciones reales.
- No existan errores críticos en consola.
- No existan excepciones no controladas durante el uso normal.
- Las pruebas numéricas pasen.
- La aplicación Windows se ejecute correctamente.
- El paquete de distribución haya sido probado.

# **17. Instalación y distribución en Windows**

La primera versión debe entregarse como una aplicación de escritorio real.

Entregar:

- Configuración de desarrollo.
- Build de producción.
- Instalador o paquete portable.
- Icono de aplicación.
- Metadatos y versión.
- Instalación y desinstalación correctas.
- Persistencia local.
- Documentación de compilación.

El usuario final no debería necesitar instalar Python ni un entorno científico independiente para utilizar la aplicación.

Utilizar el sistema de empaquetado de Tauri si se selecciona esa tecnología.

Si no se dispone de firma digital, documentar las posibles advertencias de Windows SmartScreen.

# **18. Arquitectura futura para móviles y web**

No desarrollar una aplicación móvil separada en esta primera versión.

Sin embargo, no tomar decisiones que impidan su reutilización.

Mantener:

- Diseño adaptable.
- Controles táctiles.
- Separación entre cálculos y renderizado.
- Módulos de simulación independientes de la plataforma.
- Archivos de experimento versionados.
- Componentes reutilizables.

Posibles plataformas futuras:

- Aplicación web.
- Aplicación Android.
- Aplicación iOS.
- Compartir configuraciones.
- Sincronización opcional en la nube.

# **19. Roadmap: expansión de Reality Lab**

La primera versión contiene cuatro simulaciones, pero el proyecto debe estar concebido como una plataforma ampliable.

No implementar todo desde el inicio. La arquitectura debe permitir incorporar nuevos módulos progresivamente.

## **19.1 Mecánica y física clásica**

- Cinemática 1D y 2D.
- Leyes de Newton.
- Diagramas de cuerpo libre.
- Planos inclinados.
- Fricción.
- Colisiones.
- Conservación del momento.
- Rotación.
- Torque.
- Momento angular.
- Resortes.
- Osciladores acoplados.
- Péndulo doble.
- Caos.
- Dinámica de cuerpos rígidos.
- Fluidos.

## **19.2 Gravitación y astronomía**

- Problema de dos cuerpos.
- Sistemas N-body.
- Problema de tres cuerpos.
- Transferencias orbitales.
- Velocidad de escape.
- Puntos de Lagrange.
- Mareas.
- Leyes de Kepler.
- Sistemas planetarios.
- Propiedades estelares.
- Espectros estelares.
- Escalas del universo.
- Dinámica galáctica simplificada.

[Chaotic orbit](https://images.openai.com/static-rsc-4/xpbQMTFfF5q2j4JrVR_aKHUjdkL49-9W0q7q1CCwEFt6oGCUZVQiHc6C7x7HjWqkQEll2gye8Gst5_r_NPHGRmQNJ0CRt3YM4V4EwXFxIu0NqG1cPadX0satBG3LpA1ChC9oru2I6EazJeCdimEyGnnD2y9af-jRizGw9A89vCU?purpose=inline)

[N-Body Simulation - Procedural Graphics Box](https://images.openai.com/static-rsc-4/yCyjXnduh5GROvL_ZrKoQd1JqXyw71WzmEUTEuhbfE7mcDDYCLZFgyn1FfcoYnClXNOEau22cQzoVyT9BGJ5NBCwskMQzp3mmi-PieW1eXFX9A7FVSser0BmlbdEd63P47iP5dPSvp8fDZXaQ1_h9csLC6j2pGz3QApq56o4Hu8?purpose=inline)

[What are Lagrange Points? - NASA Science](https://images.openai.com/static-rsc-4/CAFCaMDBijOcDtnetUlwF63LpgYaIqG9dzZtQERuugCs92jXANqTG1ptoi7pPY64MosRbWCsKd8BQjXgh_vuMalBK1zsFfP3-Y_PAs-ukLuV3unsAxLkoATvhKrVZkJtZGa5h1_OOkttY7RX6E9wZzgurwXt3uzJiQ713QQAm4o?purpose=inline)

10

## **19.3 Electromagnetismo**

- Ley de Coulomb.
- Campos eléctricos.
- Potenciales.
- Capacitores.
- Circuitos eléctricos.
- Leyes de Kirchhoff.
- Campos magnéticos.
- Fuerza de Lorentz.
- Inducción electromagnética.
- Ondas electromagnéticas.

## **19.4 Ondas, sonido y óptica**

- Propagación de ondas.
- Superposición.
- Interferencia.
- Difracción.
- Ondas estacionarias.
- Efecto Doppler.
- Resonancia acústica.
- Óptica geométrica.
- Lentes.
- Espejos.
- Polarización.

[Wave Interference | Interference • Double Slit • Diffraction | PhET Simulations](https://images.openai.com/static-rsc-4/uHaLd6KBTckjfu1M8AlJyKsyAwPa9apSvQbWVrV2gtTOiQuIh57tBVr8S_iEFE0QGBHAjNYjim4oAXC72E4Sj3qXSUKnlIArxbAiJAtFkNsuG7er_hJenQnDDG8ybZ4R19_I5yrpDFwqWByiEOx87XPeVzVBsj_E5rJ-fezBVPo?purpose=inline)

[Introduction to Quantum Computers | Mark Boady - Fun with Computer Science](https://images.openai.com/static-rsc-4/8kPIO62nHuVjFwtPDGV6aFptrVGhoiZzNkDVo6IE5efVh7cfWDeUMtMdE4vU4MmRbQraJnm3NIn9qEcNhNa4SBKcWJ4EhLP0vFK85bklsH4yg7G2-i8PgA3eDTCRq4f4HHmNyGIT1FWr1DDwEROKp0PbinvwWhjJJI_Yws8XIFM?purpose=inline)

[Index of /sims/html/geometric-optics/1.3.14](https://images.openai.com/static-rsc-4/-lMt2AGCMV5aUl3cyJ9qTrNCj4KqHiiF9LdknIUHSRa947AuzzFwMUIrrG0yBbtlSZ-5E2U2LjH-9Q1OYmQMSUurgH9-33XqQiCJemFpshHznqHEoPXD3lEfeITgku8ZgIVcBrq7Ou1eplVsFy3TiXZTY1Vylew3Akjz9MkIUhk?purpose=inline)

10

## **19.5 Termodinámica**

- Gases ideales.
- Presión, volumen y temperatura.
- Transferencia de calor.
- Expansión térmica.
- Primera ley.
- Segunda ley.
- Entropía.
- Procesos reversibles e irreversibles.
- Máquinas térmicas.
- Eficiencia.
- Introducción a mecánica estadística.

## **19.6 Física moderna y cuántica**

Estos módulos deben desarrollarse con especial cuidado, indicando siempre qué aspectos son simplificaciones educativas.

- Efecto fotoeléctrico.
- Longitud de onda de De Broglie.
- Dualidad onda-partícula.
- Pozos de potencial.
- Túnel cuántico.
- Funciones de onda.
- Densidad de probabilidad.
- Átomo de hidrógeno.
- Relatividad especial.
- Dilatación temporal.
- Contracción de longitud.
- Diagramas espacio-tiempo.
- Visualizaciones introductorias de relatividad general.

[Quantum Mechanics with Python: Hydrogen Wavefunctions and Electron Density Plots | by Sebastian Mag. | Medium](https://images.openai.com/static-rsc-4/a7yF1SCYduBIrWcoSi474eBW61OhJ0MyfbK4NV8xzsb7ZHYFDTfDqTlmt0gDtz5OW82OxnhDJ6sjxylNfXnZcQPv7mmthihnqVpw1HGnOEl5xc51JhCVcKckwR0Kj2Ct8Mavzpr_e2VagvahE8SZTkAUCPoPUzXFUt3mByjAPPo?purpose=inline)

[Animation of Quantum Tunneling: A code in Python](https://images.openai.com/static-rsc-4/XvjSIToxVTnnLpx7BDtXbOyVNkRgSkh8ou9csHBmpcto5ir9UyhCnmJ7vhKeX7Cm1HAUSXnDYj-ZecGpq63VvorWunxZGsPfHUyDaqyVVzm74rA3xLhWm_5esNBHs6rYWhhyTN8nSEVXYac984_lYkLxqWpdVv88EGhPDCKFva4?purpose=inline)

[Minkowski Diagram - HubPages](https://images.openai.com/static-rsc-4/bIkakGJkO10eGbg_RbPvuvF_CnF1n7yulK7iRuTQ-84eb69r09lv36mQI9sZg2wKHWwk9oWGDXsoHOIi2CVy1ivbsf4AQx06IlZ2fmRGwVicDUFlF8OVnbaZDsxrv0zG2K20IGJLV8d3wr5MKcejI_W56VZ2ty9UgxhRoVNEwF8?purpose=inline)

10

No representar una visualización simplificada como si fuera un modelo físico completo.

## **19.7 Matemáticas**

- Explorador de funciones.
- Vectores.
- Sistemas de coordenadas.
- Álgebra lineal.
- Transformaciones matriciales.
- Derivadas.
- Integrales.
- Cálculo multivariable.
- Cálculo vectorial.
- Ecuaciones diferenciales.
- Métodos numéricos.
- Probabilidad.
- Estadística.
- Series de Fourier.
- Números complejos.
- Optimización.

Reality Lab no pretende sustituir MATLAB, Mathematica, GeoGebra ni un sistema completo de álgebra computacional. Su objetivo será ofrecer experiencias visuales y experimentales que ayuden a comprender conceptos matemáticos.

## **19.8 Química y ciencia molecular**

- Estructura atómica.
- Configuración electrónica.
- Tabla periódica.
- Geometría molecular.
- Enlaces químicos.
- Polaridad.
- Fuerzas intermoleculares.
- Cinética química.
- Equilibrio químico.
- Leyes de gases.
- Termoquímica.

Utilizar datos científicos adecuados. No representar las órbitas electrónicas como trayectorias literales de partículas cuando el modelo no lo permita.

## **19.9 Ciencias de la Tierra y medioambiente**

Módulos educativos que no pretendan competir con herramientas comerciales especializadas ni interferir con sistemas de producción geoespacial:

- Tectónica de placas.
- Propagación de ondas sísmicas.
- Circulación atmosférica.
- Corrientes oceánicas.
- Erosión.
- Transporte de sedimentos.
- Escorrentía.
- Balance energético climático.
- Radiación solar y estaciones.
- Principios de teledetección.
- Firmas espectrales como demostraciones educativas.

Evitar desarrollar una plataforma comercial de fotogrametría, procesamiento de drones o producción geoespacial.

# **20. Priorización**

## **P0 — Obligatorio para la primera versión**

- Aplicación de escritorio.
- Identidad visual.
- Biblioteca de laboratorios.
- Cuatro simulaciones completas.
- Controles interactivos.
- Motor de simulación.
- Gráficas.
- Mediciones.
- Ecuaciones.
- Explicaciones.
- Experimentos guiados.
- Guardado local.
- Pruebas científicas.
- Instalador Windows.

## **P1 — Deseable**

- Favoritos.
- Simulaciones recientes.
- Duplicación de experimentos.
- Importación y exportación.
- Paneles avanzados.
- Progreso de aprendizaje.
- Más configuraciones preestablecidas.
- Mejores interacciones con gráficas.
- Accesibilidad completa mediante teclado.

## **P2 — Futuro**

- Tutor IA.
- Más simulaciones.
- Plantillas de experimentos.
- Aplicación móvil.
- Aplicación web.
- Sincronización.
- Funciones educativas para profesores.
- Experimentos colaborativos.

No permitir que funcionalidades P1 o P2 retrasen la entrega de las funcionalidades P0.

# **21. Fases de implementación**

Debes ejecutar las siguientes fases en orden, pero no detenerte al finalizar cada una para solicitar autorización.

**Fase 1. Investigación y preparación**

- Inspeccionar skills.
- Investigar herramientas.
- Verificar licencias.
- Seleccionar stack.
- Crear estructura.
- Documentar decisiones.

**Fase 2. Diseño y estructura**

- Crear identidad visual.
- Implementar sistema de diseño.
- Crear navegación.
- Implementar biblioteca.
- Construir espacio de simulación.
- Establecer paneles adaptables.

**Fase 3. Motor científico**

- Crear motor de simulación.
- Implementar paso temporal fijo.
- Crear validación de parámetros.
- Implementar serialización.
- Crear infraestructura de gráficas.
- Crear registro de simulaciones.
- Implementar pruebas iniciales.

**Fase 4. Projectile Motion Lab**

Completar la primera simulación de principio a fin. Utilizarla para validar la arquitectura y el sistema de diseño.

**Fase 5. Gravity & Orbits Lab**

Implementar dinámica orbital, visualización, diagnósticos, configuraciones y pruebas.

**Fase 6. Pendulum Lab**

Implementar dinámica no lineal, gráficas, amortiguamiento y experimentos guiados.

**Fase 7. Electric Field Lab**

Implementar cargas, cálculos de campo, líneas, equipotenciales y pruebas.

**Fase 8. Aprendizaje y persistencia**

Implementar desafíos, progreso, guardado, importación, exportación y configuración.

**Fase 9. Control de calidad**

Ejecutar pruebas, corregir errores, perfilar rendimiento y comprobar resultados numéricos.

**Fase 10. Distribución**

Crear instalador, probarlo, documentar y entregar la aplicación Windows.

# **22. Criterios de aceptación**

La primera versión estará completa únicamente cuando se cumplan estos criterios:

- La aplicación tiene una identidad visual propia y coherente.
- La aplicación se ejecuta como programa de Windows.
- La biblioteca de laboratorios funciona.
- Projectile Motion Lab está implementado y validado.
- Gravity & Orbits Lab está implementado y validado.
- Pendulum Lab está implementado y validado.
- Electric Field Lab está implementado y validado.
- Cada simulación tiene controles funcionales.
- Cada simulación tiene gráficas y mediciones.
- Cada simulación explica sus ecuaciones.
- Cada simulación incluye al menos tres experimentos guiados.
- Los controles de reproducción funcionan.
- Se pueden guardar y recuperar experimentos.
- Se pueden importar y exportar configuraciones.
- Los controles esenciales son accesibles mediante teclado.
- La interfaz no se bloquea durante el uso normal.
- Las pruebas científicas pasan.
- No existen controles decorativos sin funcionalidad.
- No existen pantallas de relleno.
- La documentación técnica está completa.
- Se entrega un paquete de Windows reproducible.

# **23. Instrucción final: construir el producto completo**

El resultado esperado es una aplicación que pueda instalar, abrir y utilizar una persona sin necesitar que el desarrollador le explique cómo funciona.

No interpretes que cuatro simulaciones significan cuatro ejemplos básicos. Deben ser cuatro laboratorios completos, con posibilidades reales de experimentación.

No sobreingenierices el proyecto. Construye una buena arquitectura, pero mantén el alcance inicial controlado.

No dediques la mayor parte del tiempo a crear modelos 3D decorativos mientras los modelos científicos están incompletos.

La parte visual debe mejorar la comprensión, no distraer de ella.

No conviertas Reality Lab en un dashboard saturado de gráficas, controles y paneles.

No utilices IA para inventar cálculos físicos.

No dejes funcionalidades simuladas o botones que no hagan nada.

Toma decisiones razonables, implementa todo el alcance inicial, ejecuta las pruebas, corrige los problemas encontrados y entrega el proyecto terminado.

**Reality Lab debe ser un laboratorio científico digital: visualmente extraordinario, matemáticamente riguroso, intuitivo y preparado para crecer hasta convertirse en una plataforma de experimentación científica mucho más amplia.**

No es necesario hacer un instalador ni nada aun. COn que se pueda ejecutar local con codiog o un lanzador esta bien. Empaquetarlo y demas deberia ser lo ultimo