# Modelos científicos

Este documento describe, para cada laboratorio, las ecuaciones, unidades, métodos numéricos, supuestos, limitaciones y referencias. Todas las magnitudes internas están en el SI salvo donde se indica la unidad mostrada.

Los resultados se calculan siempre con los modelos descritos aquí. Las pruebas numéricas (`tests/numerical/`) comparan cada integrador con soluciones analíticas o leyes de conservación.

## Métodos numéricos comunes

| Método | Dónde | Orden / propiedades |
|---|---|---|
| **Runge–Kutta clásico (RK4)** | Proyectil, péndulo, órbitas (opcional), carga de prueba, líneas de campo | 4.º orden, error global O(Δt⁴). No conserva la energía exactamente |
| **Velocity Verlet** | Órbitas (por defecto) | 2.º orden, simpléctico y reversible en el tiempo. La energía oscila acotada, sin deriva secular |
| **Euler explícito** | Órbitas (solo para comparar) | 1.er orden; la energía deriva. Se incluye para mostrar por qué no se usa |
| **Localización de eventos por Hermite** | Impacto/ápice del proyectil, cruces del péndulo, colisión orbital | Interpolación cúbica de Hermite con el estado y su derivada en los extremos del paso; raíz por bisección. Precisión del orden del integrador, sin depender del tamaño de paso para el instante del evento |
| **Media aritmético-geométrica (AGM)** | Periodo exacto del péndulo | K(k) = π / (2·AGM(1, √(1−k²))), convergencia cuadrática |
| **Marching squares** | Equipotenciales | Interpolación lineal en celdas con resolución de casos silla |
| **Solución exacta por tramos** | Plano inclinado, choques, circuito RC, fotoelectrones | Entre eventos el movimiento (o la carga) tiene forma cerrada; los eventos se calculan analíticamente. Sin error de paso |
| **Método de Boris** | Campo magnético | Rotación magnética exacta con tan(ω_cΔt/2): conserva la rapidez; periodo y deriva E×B exactos |
| **Salto de rana con Courant 1** | Ondas en una cuerda | Δx = vΔt: reproduce la solución de d'Alembert en los nodos, sin dispersión numérica |
| **Trazado de rayos** | Óptica | Snell vectorial y lentes/espejos ideales; la imagen se localiza cruzando rayos |
| **Dinámica molecular de discos duros** | Gas ideal | Paso fijo, rejilla de celdas, choques elásticos que conservan energía y momento exactamente |
| **Monte Carlo con semilla** | Fotoeléctrico, muones | Emisiones de Poisson y vidas exponenciales reproducibles (misma semilla → mismo resultado) |

El paso de integración de cada laboratorio se elige para que el error quede muy por debajo de lo visible (ver cada sección) y se muestra en la pestaña «Diagnóstico» (nivel Advanced).

---

## 1. Projectile Motion Lab

### Modelo

Partícula puntual en un campo gravitatorio uniforme, opcionalmente con arrastre cuadrático:

$$
\ddot{\vec r} = -g\,\hat y - k\,|\vec v|\,\vec v,\qquad k = \frac{\rho\,C_d\,A}{2m},\quad A = \frac{\pi d^2}{4}
$$

Condiciones iniciales: \(\vec r_0 = (0, y_0)\), \(\vec v_0 = v_0(\cos\theta, \sin\theta)\). El vuelo termina al cruzar en descenso el nivel de aterrizaje \(y_f\).

**Sin arrastre** hay solución analítica, que se usa para la trayectoria prevista y para validar:

$$
y(x) = y_0 + x\tan\theta - \frac{g\,x^2}{2v_0^2\cos^2\theta},\qquad
t_{vuelo} = \frac{v_0\sin\theta + \sqrt{v_0^2\sin^2\theta + 2g(y_0-y_f)}}{g}
$$

$$
y_{max} = y_0 + \frac{v_0^2\sin^2\theta}{2g},\qquad R_{(y_0=y_f)} = \frac{v_0^2\sin 2\theta}{g}
$$

**Con arrastre** se usa la velocidad terminal \(v_t = \sqrt{g/k}\) como referencia; la caída vertical cumple \(v(t) = v_t\tanh(g t / v_t)\).

| Parámetro | Unidad | Rango | Notas |
|---|---|---|---|
| v₀ | m/s | 0 – 120 | |
| θ | ° | −90 – 90 | |
| y₀, y_f | m | 0 – 200 / −100 – 200 | y_f permite aterrizar en un acantilado o una meseta |
| g | m/s² | 0.1 – 50 | Tierra 9.80665 (gravedad estándar), Luna 1.625, Marte 3.721 |
| m, d, C_d, ρ | kg, m, –, kg/m³ | | Por defecto una pelota de béisbol: 0.145 kg, 7.4 cm, C_d 0.47, ρ 1.225 (aire a nivel del mar) |

### Método

RK4 con \(\Delta t = \min(1/200, \max(1/2000, t_{vuelo}/8000))\) s, de modo que cualquier vuelo tiene unos 8000 pasos o más. El ápice (cambio de signo de \(v_y\)) y el impacto (\(y = y_f\) en descenso) se localizan dentro del paso con Hermite. Un vuelo que no alcanza \(y_f\) o supera los 3600 s se detiene y se informa.

### Supuestos y limitaciones

- g uniforme; Tierra plana; sin rotación terrestre (sin Coriolis). Viento horizontal uniforme opcional (ver «Efectos realistas»).
- Arrastre cuadrático con C_d constante: no modela la crisis de arrastre ni el efecto Magnus (efecto de la pelota). La densidad puede disminuir con la altura (opción «aire más fino arriba»).
- El proyectil es un punto: se dibuja con tamaño visible, no a escala.

### Validación

La ejecución simulada coincide con la trayectoria analítica prevista. R = v₀² sin 2θ / g con óptimo en 45° a igual altura, y por debajo de 45° desde un acantilado. La trayectoria escala como 1/g. El arrastre reduce alcance y altura y rompe la simetría; el resultado con arrastre converge al refinar Δt. Una caída larga tiende a la velocidad terminal \(\sqrt{g/k}\) siguiendo \(v_t\tanh(gt/v_t)\), y el resultado no depende de la tasa de fotogramas (`tests/numerical/projectile.test.ts`).

---

## 2. Gravity & Orbits Lab

### Modelo

Problema de dos cuerpos con el cuerpo central fijo en el origen (masa del satélite despreciable frente a M):

$$
\ddot{\vec r} = -\frac{GM}{|\vec r|^3}\,\vec r,\qquad G = 6.6743\times10^{-11}\ \mathrm{m^3\,kg^{-1}\,s^{-2}}\ (\text{CODATA 2018})
$$

Magnitudes derivadas, mostradas en vivo:

$$
E = \tfrac12 v^2 - \frac{GM}{r}\ (\text{por unidad de masa}),\quad L = x v_y - y v_x,\quad
\vec e = \frac{(v^2 - \mu/r)\vec r - (\vec r\cdot\vec v)\vec v}{\mu}
$$

$$
a = -\frac{\mu}{2E},\quad T = 2\pi\sqrt{\frac{a^3}{\mu}},\quad r_p = a(1-e),\quad r_a = a(1+e),\quad
v_{circ} = \sqrt{\frac{\mu}{r}},\quad v_{esc} = \sqrt{\frac{2\mu}{r}}
$$

con \(\mu = GM\). La cónica prevista se dibuja a partir de los elementos orbitales iniciales.

| Parámetro | Unidad | Notas |
|---|---|---|
| Cuerpo central | — | Tierra, Luna, Marte, Júpiter, Sol (masas y radios medios de las fichas de la NASA) o personalizado |
| M, R | kg, km | |
| r₀ | km | Distancia inicial al centro |
| v_t, v_r | m/s | Componentes tangencial y radial de la velocidad inicial |
| Multiplicador de G | × | 0.1 – 10, para explorar (Advanced) |
| Integrador, Δt | —, s | Verlet / RK4 / Euler; 0.05 – 3600 s |

### Eventos

- **Colisión:** r < R. El instante y el punto de impacto se localizan dentro del paso.
- **Escape:** E ≥ 0, r > 60 r₀ y alejándose.
- **Vueltas:** se cuentan acumulando el ángulo barrido. El periodo medido es el tiempo entre vueltas completas.

### Método

Velocity Verlet por defecto (paso fijo elegido según el cuerpo; Tierra: 2 s). El diagnóstico muestra la deriva relativa de energía \(|E-E_0|/|E_0|\) y avisa por encima de 10⁻⁴ (aviso) y de 10⁻² (resultado poco fiable). También avisa si el paso es grande frente a la escala de tiempo local: menos de 80 pasos por radián es un aviso, menos de 20 hace el resultado poco fiable. El experimento «El paso de integración y la energía» compara Euler y Verlet directamente.

### Supuestos y limitaciones

- Dos cuerpos con el central fijo: no hay movimiento del baricentro ni perturbaciones de terceros cuerpos.
- Masas puntuales (el cuerpo central se dibuja a escala, el satélite no).
- Gravedad newtoniana: sin relatividad (precesión del perihelio), sin achatamiento (J₂), sin atmósfera.
- La órbita es plana (2D).

### Validación

La órbita circular conserva el radio con error relativo < 10⁻⁶ durante 10 vueltas (Verlet, Δt = 2 s). El periodo medido coincide con la tercera ley de Kepler. Verlet mantiene acotado el error de energía mientras Euler deriva, y el error de RK4 decrece como Δt⁴. Verlet conserva L hasta el redondeo. Con v_esc, E ≥ 0 y el satélite escapa; demasiado lento, choca en r = R. La masa del satélite no cambia la trayectoria (`tests/numerical/orbits.test.ts`).

---

## 3. Pendulum Lab

### Modelo

Péndulo simple (masa puntual, hilo rígido sin masa) con amortiguamiento viscoso y forzamiento armónico opcionales:

$$
\ddot\theta + b\,\dot\theta + \frac{g}{L}\sin\theta = A\cos(\omega_d t)
$$

Se integra a la vez la ecuación linealizada (\(\sin\theta \approx \theta\)) para comparar (el «péndulo fantasma»).

$$
T_0 = 2\pi\sqrt{\frac{L}{g}},\qquad
T = 4\sqrt{\frac{L}{g}}\,K\!\left(\sin\frac{\theta_{max}}{2}\right),\qquad
E = \tfrac12 m L^2\dot\theta^2 + m g L (1-\cos\theta)
$$

donde K es la integral elíptica completa de primera especie, calculada con la AGM. Con b > 0, \(dE/dt = -b\,mL^2\dot\theta^2 \le 0\). El amortiguamiento crítico (aproximación lineal) es \(b_c = 2\sqrt{g/L}\).

| Parámetro | Unidad | Rango |
|---|---|---|
| L | m | 0.1 – 10 |
| θ₀ | ° | −179 – 179 |
| ω₀ | °/s | |
| m | kg | Solo afecta a la energía |
| g | m/s² | Tierra 9.80665, Luna 1.625, Marte 3.721, Júpiter 24.79, personalizado |
| b | 1/s | 0 – 5 |
| A, ω_d | rad/s², rad/s | Forzamiento (Advanced) |

### Medida del periodo

Se registran los instantes en que θ cruza 0 de negativo a positivo, localizados con Hermite. El periodo medido es la media de los intervalos entre cruces consecutivos. Así se mide como en un laboratorio real, sin usar la fórmula.

### Método

RK4 con \(\Delta t = \min(1\ \text{ms}, T_0/4000)\). El diagnóstico informa de los pasos por periodo y de la deriva de energía cuando no hay amortiguamiento ni forzamiento.

### Supuestos y limitaciones

- Hilo rígido e inextensible (no se modela que el hilo se destense en vueltas completas lentas).
- Masa puntual (no péndulo físico); sin rozamiento en el pivote salvo el término viscoso bθ′.
- Movimiento plano.

### Validación

A 2° el periodo medido coincide con T₀ con un margen del 0.01 %. El periodo exacto a 90° vale 1.18034 T₀ (valor de referencia) y K(k) reproduce valores tabulados. Sin amortiguamiento la energía se conserva con error < 10⁻⁸ en 20 s a θ₀ = 120°; con amortiguamiento decrece de forma monótona. La masa no afecta al movimiento, y la integración es estable cerca de 179° y en vueltas completas (`tests/numerical/pendulum.test.ts`). El experimento «Simulación frente a fórmula» compara en la app el periodo medido con el exacto y con T₀.

---

## 4. Electric Field Lab

### Modelo

Cargas puntuales fijas en un plano, en el vacío (electrostática):

$$
\vec E(\vec P) = \sum_i k\,\frac{q_i(\vec P - \vec Q_i)}{|\vec P - \vec Q_i|^3},\qquad
V(\vec P) = \sum_i \frac{k\,q_i}{|\vec P - \vec Q_i|},\qquad k = 8.9875517923\times10^{9}\ \mathrm{N\,m^2/C^2}
$$

Las cargas se introducen en µC y las distancias en m. El campo y el potencial se calculan exactamente por superposición en cada punto.

**Carga de prueba** (opcional, de carga q y masa m): \(m\ddot{\vec r} = q\vec E(\vec r)\). Se integra en tiempo real, y la energía \(K + qV\) se conserva.

### Visualizaciones y métodos

| Elemento | Método |
|---|---|
| Líneas de campo | Integración RK4 de \(d\vec r/ds = \vec E/|\vec E|\) en longitud de arco (paso 2 cm). Parten de las cargas positivas en número proporcional a \|q\|. Las líneas de cargas negativas solo se trazan si no terminan en una positiva (evita duplicados) |
| Vectores | Rejilla de flechas con longitud logarítmica en \|E\| (el campo varia en órdenes de magnitud) |
| Equipotenciales | *Marching squares* sobre una malla de V; niveles 1-2-5 por década en ambos signos |
| Mapa de potencial | Escala de color divergente con compresión logarítmica simétrica: rojo para V > 0, azul para V < 0 y gris neutro en V = 0 |
| Sondas A y B | Valores exactos de E y V. Perfiles de \|E\| (escala log) y de V a lo largo del segmento A→B |
| Carga de prueba | RK4 con subpasos: cada paso de 1/240 s se divide para que ningún subpaso desplace la carga más de 4 mm, lo que mantiene la precisión en acercamientos. Colisión a menos de 8 cm de una carga fuente |

### Supuestos y limitaciones

- Cargas puntuales en el vacío, en 2D (las fórmulas son las de cargas en 3D evaluadas en el plano).
- Las cargas fuente están fijas: la carga de prueba no las mueve (aproximación de carga de prueba).
- Electrostática: sin campos magnéticos, radiación ni efectos relativistas.
- A menos de 3 cm de una carga el modelo de carga puntual diverge. Esa zona se enmascara en las visualizaciones y se informa en los diagnósticos.
- Máximo 12 cargas; región de trabajo de ±20 m.

### Validación

E y V de una carga coinciden con la ley de Coulomb: duplicar la distancia divide \|E\| entre 4 y V entre 2. Se comprueban la simetría rotacional y la superposición vectorial. E se anula en el punto medio de dos cargas positivas iguales; en un dipolo, V = 0 en la mediatriz. Las líneas de un dipolo salen de + y terminan en − siguiendo la dirección del campo, en número proporcional a \|q\|. Los segmentos de equipotencial están en su nivel y son perpendiculares a E. La carga de prueba conserva la energía y se detiene al colisionar (`tests/numerical/electric.test.ts`).

---

## 5. Plano inclinado (`inclined-plane`)

### Modelo

Bloque de masa m sobre una rampa de ángulo θ; s es la posición a lo largo de la rampa (positiva hacia arriba).

| Magnitud | Expresión |
|---|---|
| Normal | N = m g cos θ |
| Componente del peso | −m g sen θ |
| Rozamiento estático | \|f\| ≤ μₑ N (el bloque sigue quieto si la fuerza neta sin rozamiento no lo supera) |
| Rozamiento dinámico | f = −μ_d N · signo(v) |
| Aceleración | a = (F − m g sen θ + f) / m |

### Método

Entre eventos (arranque, parada, cambio de sentido, llegada a un extremo) las fuerzas son constantes, así que s = s₀ + v t + a t²/2 es exacto. Los instantes de los eventos se obtienen resolviendo la ecuación de segundo grado.

### Supuestos y limitaciones

Bloque rígido que no vuelca, rozamiento de Coulomb, fuerza aplicada paralela a la rampa y sin aire. Al llegar al final de la rampa la simulación se detiene (no hay tramo horizontal).

### Validación

`tests/numerical/incline.test.ts`: sin rozamiento, tiempo y velocidad exactos al pie; con rozamiento, a = g(sen θ − μ_d cos θ) y el balance de energía cierra; el rozamiento estático sujeta por debajo del ángulo crítico; la masa no cambia el movimiento; un lanzamiento rampa arriba se detiene donde predice la cinemática; F = m g (sen θ + μ_d cos θ) sube a velocidad constante; el resultado no depende del paso.

---

## 6. Muelle y MAS (`spring`)

### Modelo

m x'' = −k x − b x' + F₀ cos(ω_d t). ω₀ = √(k/m), T = 2π√(m/k). En el montaje vertical el estiramiento estático mg/k se absorbe en la posición de equilibrio (misma ecuación). Amortiguamiento crítico: b = 2√(km). Energía E = ½ m v² + ½ k x².

### Método

RK4 con al menos 2000 pasos por periodo. El periodo se mide con los cruces de x = 0 localizados por interpolación de Hermite.

### Supuestos y limitaciones

Muelle ideal, lineal y sin masa; amortiguamiento viscoso. Un muelle real deja de ser lineal si se estira demasiado y su masa alarga el periodo (≈ m + m_muelle/3).

### Validación

`tests/numerical/spring.test.ts`: solución analítica x₀ cos ω₀t con conservación de la energía, periodo 2π√(m/k) independiente de la amplitud (y igual en vertical), decaimiento e^(−bt/2m), amortiguamiento crítico sin oscilación y amplitud estacionaria del oscilador forzado.

---

## 7. Choques en una dimensión (`collisions`)

### Modelo

Dos carros rígidos (0.8 m) en una pista sin rozamiento. En el choque se conservan el momento m₁v₁ + m₂v₂ y la relación de restitución v₂′ − v₁′ = −e (v₂ − v₁): e = 1 elástico, e = 0 perfectamente inelástico (quedan pegados). La energía perdida es ½ μ (1 − e²) v_rel², con μ = m₁m₂/(m₁+m₂).

### Método

Velocidades constantes entre choques (posiciones exactas). El instante del contacto se obtiene como hueco / velocidad de acercamiento, independiente del paso. Los rebotes en los extremos de la pista son elásticos.

### Supuestos y limitaciones

Choque instantáneo y frontal. En un choque real la fuerza dura un tiempo finito y e depende de la velocidad del impacto.

### Validación

`tests/numerical/collisions.test.ts`: momento conservado con cualquier e, energía conservada si e = 1 y pérdida según la fórmula si no, intercambio de velocidades con masas iguales, instante del choque independiente del paso y ausencia de choque si los carros se separan.

---

## 8. Circuitos eléctricos (`circuits`)

### Modelo

- Resistencias: ley de Ohm I = V/R; en serie R = R₁ + R₂, en paralelo 1/R = 1/R₁ + 1/R₂.
- RC: R dq/dt + q/C = V (carga) o = 0 (descarga). τ = RC; en la carga q(t) = CV(1 − e^(−t/τ)), en la descarga q(t) = CV e^(−t/τ). Semivida t½ = τ ln 2.

C se introduce en µF y R en Ω.

### Método

Actualización exponencial exacta q(t+h) = q∞ + (q − q∞) e^(−h/τ): el resultado no depende del paso. La animación desplaza los puntos de corriente en proporción a la carga que ha circulado.

### Supuestos y limitaciones

Pila y cables ideales, componentes lineales, interruptor instantáneo. Las pilas reales tienen resistencia interna; los condensadores, fugas y tensión máxima.

### Validación

`tests/numerical/circuits.test.ts`: carga V(1 − e^(−t/τ)) exacta con cualquier paso, descarga a la mitad en τ ln 2, ley de Ohm en serie y en paralelo, y final de la ejecución tras 8τ.

---

## 9. Campo magnético (`magnetic-field`)

### Modelo

Fuerza de Lorentz F = q(E + v × B) con B uniforme según z y E uniforme según y. Partículas: protón, electrón, partícula α y personalizada (q en e, m en u).

| Magnitud | Expresión |
|---|---|
| Radio de giro | r = m v⊥ / (\|q\| B) |
| Periodo ciclotrón | T = 2π m / (\|q\| B) (no depende de la velocidad) |
| Paso de la hélice | p = v∥ T |
| Deriva E×B | v_d = E / B (selector de velocidades: pasa recta si v = E/B) |

Constantes CODATA 2018: e = 1.602176634·10⁻¹⁹ C, u = 1.66053906660·10⁻²⁷ kg.

### Método

Método de Boris: medio impulso eléctrico, rotación magnética exacta con t = tan(qBΔt/2m) y otro medio impulso. La rapidez se conserva y el periodo es exacto con cualquier paso. Los impulsos eléctricos se escalan con el mismo factor tan(θ)/θ, lo que hace exacta también la deriva E×B. La ejecución termina tras 4 periodos.

### Supuestos y limitaciones

Campos uniformes y constantes, mecánica no relativista, sin radiación ni gravedad. Cerca de c el radio real es γ veces mayor.

### Validación

`tests/numerical/magnetic.test.ts`: radio y periodo medidos frente a las fórmulas, periodo independiente de v, rapidez conservada, paso de la hélice, deriva E/B exacta y selector de velocidades.

---

## 10. Ondas en una cuerda (`waves`)

### Modelo

Ecuación de ondas amortiguada ∂²y/∂t² = v² ∂²y/∂x² − γ ∂y/∂t, con v = √(T/μ) (tensión T en N, densidad lineal μ en g/m). Fuentes: vibrador sinusoidal en el extremo izquierdo, pulso gaussiano, dos pulsos opuestos y modo normal inicial. Extremo derecho fijo (y = 0, el pulso se invierte), libre (no se invierte) o abierto (sin reflexión). Armónicos de una cuerda fija: fₙ = n v / 2L, λ = v/f.

### Método

Malla de 240 celdas y salto de rana con Δt = Δx/v (número de Courant 1). En ese caso el esquema reproduce exactamente la solución de d'Alembert en los nodos, sin dispersión numérica. Extremo libre por celda fantasma especular; abierto, copiando la penúltima celda (condición de radiación exacta con Courant 1).

### Supuestos y limitaciones

Cuerda ideal y flexible, oscilaciones pequeñas (lineal), amortiguamiento uniforme. Las cuerdas reales tienen rigidez (armónicos algo desafinados).

### Validación

`tests/numerical/waves.test.ts`: velocidad del pulso √(T/μ); reflexión invertida en el extremo fijo, derecha en el libre y nula en el abierto; anulación de pulsos opuestos; frecuencia de los modos n v/2L; energía conservada sin amortiguamiento; nodos de las ondas estacionarias y armónicos impares de la cuerda fija-libre.

---

## 11. Óptica geométrica (`optics`)

### Modelo

- **Refracción** entre dos medios (n₁, n₂): ley de Snell n₁ sen θ₁ = n₂ sen θ₂ en forma vectorial, reflectancia de Fresnel (media de s y p) y reflexión total por encima de θ_c = arcsen(n₂/n₁).
- **Lente delgada** de focal f (convergente o divergente) y **espejo esférico** (f = R/2): ecuación 1/f = 1/d_o + 1/d_i (convenio real-positivo) y aumento M = −d_i/d_o.
- Frente de luz que avanza a c/n para mostrar el recorrido.

### Método

Trazado de rayos: cada rayo se propaga en línea recta. En la superficie se aplica Snell vectorial; en las lentes y espejos ideales, la desviación paraxial −h/f. La imagen es el cruce de los rayos trazados (o de sus prolongaciones, si es virtual). La ecuación de las lentes solo se muestra como predicción.

### Supuestos y limitaciones

Óptica geométrica, lentes delgadas e ideales, sin dispersión. Se avisa de aberraciones cuando la apertura supera 0.9 f. No se modelan difracción ni interferencia.

### Validación

`tests/numerical/optics.test.ts`: el rayo trazado cumple Snell, reflexión total más allá del ángulo crítico, reflectancia de Fresnel (4 % en incidencia normal en vidrio), luz más lenta en el medio denso, imagen del cruce de rayos frente a la ecuación de las lentes (también sin el objeto en el foco) y espejos cóncavo y convexo.

---

## 12. Gas ideal (`ideal-gas`)

### Modelo

N discos duros iguales en una caja de 40 nm de alto con pistón móvil. Para expresar la presión en pascales la caja tiene 2 nm de fondo. La presión se mide por los impulsos en las paredes: P = Σ 2 m v⊥ / (t · área). En 2D la ley del gas ideal es P V = N k T con ⟨½ m v²⟩ = k T. Distribución de Maxwell 2D: f(v) = (m v / kT) e^(−m v² / 2kT), v_rms = √(2kT/m). k = 1.380649·10⁻²³ J/K.

### Método

Dinámica molecular con paso fijo (el desplazamiento por paso es como mucho 0.4 radios) y rejilla de celdas para detectar choques. Los choques intercambian las componentes de la velocidad a lo largo de la línea de centros (masas iguales), así que la energía y el momento se conservan exactamente. Las velocidades se guardan en unidades de la velocidad inicial: con la misma semilla, una ejecución a otra temperatura sigue la misma trayectoria reescalada, de modo que P₂/P₁ = T₂/T₁ sale exacto. El histograma de rapideces se compara en vivo con la curva de Maxwell.

### Supuestos y limitaciones

Discos duros elásticos sin atracciones, en 2D. Un gas real tiene fuerzas de Van der Waals y, a densidades altas, el volumen propio de las moléculas aumenta la presión. Con pocas moléculas la presión fluctúa; los retos usan promedios.

### Validación

`tests/numerical/ideal-gas.test.ts`: posiciones iniciales sin solapamientos, temperatura medida igual a la fijada y conservada en los choques, P V = N k T dentro de unos pocos por ciento, relajación hacia la distribución de Maxwell, P₂/P₁ = T₂/T₁ exacto y determinismo con la semilla. Los retos de Boyle y de la masa se comprueban en `tests/integration/experiments.test.ts`.

---

## 13. Efecto fotoeléctrico (`photoelectric`) · simplificado

### Modelo

Luz de longitud de onda λ sobre un metal de función de trabajo φ (cesio 2.14 eV, sodio 2.28 eV, cinc 4.33 eV, cobre 4.7 eV, platino 5.65 eV; valores típicos). Energía del fotón E = h c / λ. Si E > φ los electrones salen con energía cinética entre 0 y K_max = E − φ. Un voltaje de frenado V los decelera, y solo llegan los que tienen K > eV, de modo que V₀ = K_max / e. Umbral λ₀ = h c / φ. h y c son exactos (SI 2019).

**Simplificaciones** (indicadas en la teoría): energías repartidas uniformemente en [0, K_max], salida perpendicular a la placa, eficiencia cuántica fija del 1 % y sin carga espacial.

### Método

Emisión según un proceso de Poisson con semilla fija (tasa proporcional a la intensidad). Cada electrón se mueve con la solución exacta del movimiento uniformemente acelerado entre las placas. La corriente se mide contando llegadas en la segunda mitad de la ejecución (400 ns). Perfiles: curva I–V y recta de Einstein (V₀ frente a f, pendiente h/e).

### Validación

`tests/numerical/modern.test.ts`: energía del fotón, umbral y K_max; ninguna emisión por debajo del umbral aunque la luz sea intensa; corriente de saturación; corriente nula por encima de V₀; el electrón más rápido se acerca a K_max.

---

## 14. Relatividad especial (`relativity`) · simplificado

### Modelo

γ = 1/√(1 − β²), β = v/c.

- **Viaje (paradoja de los gemelos):** una nave va a una estrella a distancia D (años luz) con velocidad constante y vuelve. Tiempo en la Tierra 2D/v, tiempo propio 2D/(γ v). La tripulación mide la distancia contraída D/γ.
- **Muones:** 1000 muones creados a una altura h bajan a velocidad v. Vida propia τ = 2.1969811 µs (PDG). Sin dilatación sobreviviría la fracción e^(−h/(vτ)); con ella, e^(−h/(γvτ)).

**Simplificaciones:** velocidades constantes con aceleración y giro instantáneos (las fases aceleradas reales se describen con relatividad general o con aceleraciones finitas) y sin pérdida de energía de los muones en el aire.

### Método

El tiempo de la Tierra avanza con paso fijo y el propio con dτ = dt/γ, que es exacto a velocidad constante. Cada muon recibe una vida propia exponencial con semilla fija.

### Validación

`tests/numerical/modern.test.ts`: γ y los tiempos del viaje de los gemelos, y fracción de muones que llegan frente a e^(−t/γτ) dentro de la estadística de 1000 muones. Los retos (velocidades cotidianas, contracción) se comprueban en `tests/integration/experiments.test.ts`.

---

## Referencias

- Halliday, D., Resnick, R., Walker, J. *Fundamentals of Physics*, 12.ª ed. Wiley, 2021: cinemática, péndulo, gravitación, electrostática.
- Taylor, J. R. *Classical Mechanics*. University Science Books, 2005: cap. 2 (arrastre lineal y cuadrático), cap. 8 (problema de dos cuerpos, órbitas de Kepler).
- Curtis, H. D. *Orbital Mechanics for Engineering Students*, 4.ª ed. Butterworth-Heinemann, 2020: elementos orbitales y vector excentricidad.
- Griffiths, D. J. *Introduction to Electrodynamics*, 5.ª ed. Cambridge University Press, 2023: campo y potencial de cargas puntuales, superposición.
- Baker, G. L., Blackburn, J. A. *The Pendulum: A Case Study in Physics*. Oxford University Press, 2005: péndulo no lineal, amortiguado y forzado.
- Olver, F. W. J. et al. (eds.). *NIST Digital Library of Mathematical Functions*, §19.8: integrales elípticas completas y la media aritmético-geométrica. https://dlmf.nist.gov/19.8
- Hairer, E., Lubich, C., Wanner, G. *Geometric Numerical Integration*, 2.ª ed. Springer, 2006: integradores simplécticos (Störmer–Verlet).
- Swope, W. C., Andersen, H. C., Berens, P. H., Wilson, K. R. «A computer simulation method for the calculation of equilibrium constants…». *J. Chem. Phys.* 76, 637 (1982): formulación *velocity Verlet*.
- Press, W. H. et al. *Numerical Recipes*, 3.ª ed. Cambridge University Press, 2007: Runge–Kutta, localización de raíces.
- Lorensen, W. E., Cline, H. E. «Marching cubes: A high resolution 3D surface construction algorithm». *SIGGRAPH ’87*: la versión 2D (*marching squares*) se usa para las equipotenciales.
- Tiesinga, E. et al. «CODATA recommended values of the fundamental physical constants: 2018». *Rev. Mod. Phys.* 93, 025010 (2021): G, k (a partir de ε₀).
- NASA Goddard Space Flight Center. *Planetary Fact Sheets*. https://nssdc.gsfc.nasa.gov/planetary/factsheet/: masas, radios y gravedad superficial.
- BIPM. *The International System of Units (SI)*, 9.ª ed., 2019: gravedad estándar g₀ = 9.80665 m/s².
- Serway, R. A., Jewett, J. W. *Physics for Scientists and Engineers*, 10.ª ed. Cengage, 2018: rozamiento, MAS, choques, circuitos RC, fuerza de Lorentz, ondas, óptica geométrica, gases, física moderna.
- Boris, J. P. «Relativistic plasma simulation: optimization of a hybrid code». *Proc. 4th Conf. Numerical Simulation of Plasmas*, 1970; Qin, H. et al. «Why is Boris algorithm so good?». *Phys. Plasmas* 20, 084503 (2013).
- Hecht, E. *Optics*, 5.ª ed. Pearson, 2017: ley de Snell, ecuaciones de Fresnel, lentes delgadas y espejos.
- Allen, M. P., Tildesley, D. J. *Computer Simulation of Liquids*, 2.ª ed. Oxford University Press, 2017: dinámica molecular de esferas duras y listas de celdas.
- Einstein, A. «Über einen die Erzeugung und Verwandlung des Lichtes betreffenden heuristischen Gesichtspunkt». *Ann. Phys.* 17, 132 (1905); Millikan, R. A. *Phys. Rev.* 7, 355 (1916).
- Taylor, E. F., Wheeler, J. A. *Spacetime Physics*, 2.ª ed. W. H. Freeman, 1992: dilatación del tiempo, contracción de longitudes, muones.
- Particle Data Group, Navas, S. et al. *Phys. Rev. D* 110, 030001 (2024): vida media del muon.
- Lide, D. R. (ed.). *CRC Handbook of Chemistry and Physics*: funciones de trabajo e índices de refracción.

---

## Efectos realistas (0.4.0)

Opcionales en cada laboratorio; con el valor 0 el modelo es exactamente el ideal de las secciones anteriores. Cada efecto tiene su prueba en `tests/numerical/realism.test.ts` y problemas del Resolver que lo usan.

### Tiro parabólico: viento y atmósfera

El arrastre actúa contra la velocidad **relativa al aire**, con viento horizontal uniforme \(w\):

$$
\ddot{\vec r} = -g\,\hat y - k\,\frac{\rho(y)}{\rho_0}\,|\vec v - \vec w|\,(\vec v - \vec w),\qquad \rho(y) = \rho_0\,e^{-y/H},\ H = 8500\ \mathrm{m}
$$

La atmósfera exponencial es opcional («aire más fino arriba»). El paso interno de RK4 se limita al 5 % del tiempo de arrastre \(1/(k|v_{rel}|)\) y del tiempo de relajación \(1/\sqrt{kg}\). Validación: un objeto que se mueve con el viento no nota arrastre en x; el viento en contra acorta el alcance y a favor lo alarga; la caída vertical tiende a \(v_t = \sqrt{g/k}\).

### Plano inclinado: resistencia del aire

$$
m\ddot s = F_{\parallel} - \mu_k N\,\mathrm{sgn}(v) - k_{aire}\,v|v|
$$

RK4 con la dirección fija en cada subpaso (subpaso ≤ τ/4000, ≤ 2 % del tiempo de arrastre y del de relajación); las paradas y los extremos de la rampa se localizan dentro del subpaso. El trabajo del aire \(W_a\) se obtiene del balance de energía. Validación: bajando desde el reposo, \(v^2 = v_t^2\,(1 - e^{-2kL/m})\) con \(v_t^2 = m\,a_0/k\).

### Choques: rozamiento de rodadura

Cada carro frena con deceleración constante \(\mu g\) mientras se mueve. El movimiento por tramos es exacto (parábolas), y el instante de contacto es la primera raíz de una cuadrática, así que el resultado no depende de Δt. La simulación termina cuando los dos carros se paran. Validación: velocidad al llegar \(u_1 = \sqrt{v_1^2 - 2\mu g\,d}\), distancia de frenado \(d = w^2/(2\mu g)\) y balance \(K_0 = K + W_r + \Delta K_{choque}\).

### Muelle: rozamiento seco (Coulomb) sobre el suelo

$$
m\ddot x = -kx - \mu m g\,\mathrm{sgn}(\dot x)
$$

Cada media oscilación es un MAS centrado en \(\pm\delta\), con \(\delta = \mu m g/k\). Los instantes en que \(v = 0\) se localizan con Hermite y se rehace el tramo hasta ese punto. Si \(|x| \le \delta\), el rozamiento estático lo sujeta y el bloque queda quieto. Validación: cada punto de retorno es \(2\delta\) menor que el anterior (\(4\delta\) por oscilación, decaimiento lineal), el semiperiodo es \(\pi\sqrt{m/k}\) y el número de paradas es \(\lceil (x_0-\delta)/(2\delta) \rceil\).

### Péndulo: arrastre cuadrático

$$
\ddot\theta = -\frac{g}{L}\sin\theta - b'\dot\theta - c\,\dot\theta|\dot\theta|,\qquad c = \frac{k_{aire} L}{m}
$$

Para amplitudes pequeñas, cada semioscilación pierde \(\Delta A \approx \tfrac{8}{3}\,c\,A^2\). Se prueba con una tolerancia del ±10 %, porque es una aproximación de primer orden.

### Circuitos: resistencia interna de la pila

$$
I = \frac{\varepsilon}{R_{eq} + r},\qquad V_{bornes} = \varepsilon - I r,\qquad P_r = I^2 r
$$

En la carga RC, r está en serie con R₁: \(\tau = (R_1 + r)\,C\).

