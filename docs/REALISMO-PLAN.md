# Plan 0.4: más realismo y más vistas 3D

Petición del usuario (2026-12-19): añadir vistas 3D donde sean útiles (movimiento, choques…) y efectos realistas (rozamiento del aire, del suelo…) en todos los laboratorios donde tenga sentido, de modo que también se puedan **hacer ejercicios** con esos efectos (Resolver y Academia).

Mismo diseño y mismos patrones (`docs/adding-a-simulation.md`). Cada efecto nuevo:
- tiene `limits` amplios;
- está desactivado (valor 0) por defecto, de modo que los resultados actuales no cambian;
- se documenta en `docs/scientific-models.md`;
- tiene prueba numérica.

## Efectos realistas

| # | Laboratorio | Efecto | Modelo |
|---|---|---|---|
| 1 | Tiro parabólico | Viento horizontal; atmósfera exponencial (ρ cae con la altura) | Arrastre con la velocidad relativa al aire v − w; ρ(y) = ρ₀·e^(−y/8500 m) |
| 2 | Plano inclinado | Resistencia del aire (cuadrática, k = ½ρC_dA) | Integración numérica en tramos con rozamiento; velocidad límite |
| 3 | Choques | Rozamiento de rodadura con la pista (μ_r) | Deceleración μ_r·g hasta pararse; instante del choque con la cinemática real |
| 4 | Muelle | Rozamiento seco con el suelo (μ, montaje horizontal) | Fuerza −μmg·sign(v); se queda pegado si \|kx\| ≤ μmg con v = 0 |
| 5 | Péndulo | Resistencia del aire cuadrática | α = −(g/L) sin θ − (k/m)·L·ω\|ω\| − b·ω/m … |
| 6 | Circuitos | Resistencia interna de la pila r | I = ε/(R_eq + r); en RC, τ = (R + r)C |

## Vistas 3D nuevas

Plano inclinado, choques, muelle y péndulo (ThreeStage + respaldo 2D, cargadas bajo demanda).

## Ejercicios nuevos (Resolver)

- Velocidad límite en caída con aire: v_t = √(2mg/(ρC_dA)).
- Alcance con resistencia del aire (solución numérica explicada).
- Velocidad límite bajando una rampa con aire.
- Distancia de frenado sobre una superficie: d = v²/(2μg).
- Choque y frenado posterior con rozamiento.
- Pérdida de amplitud del muelle con rozamiento seco: 4μmg/k por ciclo.
- Pila con resistencia interna: I y tensión en bornes.

Además, lecciones de la Academia y retos de laboratorio para algunos de estos efectos.

## Estado

Pruebas: `tests/numerical/realism.test.ts`.


- [x] 1 Tiro: viento y atmósfera
- [x] 2 Plano: aire
- [x] 3 Choques: rodadura
- [x] 4 Muelle: rozamiento seco
- [x] 5 Péndulo: aire
- [x] 6 Circuitos: r interna
- [x] 3D: plano, choques, muelle, péndulo
- [x] Problemas del Resolver (7)
- [x] Retos (3: máxima potencia, llegar justo, rozamiento seco); lecciones de la Academia: pendiente
- [x] Documentación, pruebas completas, versión 0.4.0, publicar (`git push` + `npm run deploy`)
