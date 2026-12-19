/**
 * Academia: short courses made of lessons, each a sequence of steps that mix
 * reading, predicting a number before simulating, doing something in the
 * simulation (checked automatically) and a quick question.
 */
import { projectileModel } from '../simulations/projectile-motion/model';
import { orbitModel, G_SI, BODIES } from '../simulations/gravity-orbits/model';
import { pendulumModel, measuredPeriod } from '../simulations/pendulum/model';
import { electricModel } from '../simulations/electric-field/model';
import { K_COULOMB, MICRO } from '../simulations/electric-field/field';

import type { AnyModel } from '../simulations/core/types';
import { fromExperiment, type Course, type Ctx, type Lesson } from './course-kit';
import { TOPIC_MODULES } from './topics';

export * from './course-kit';

const finishedRange = (ctx: Ctx): number | null => {
  const s = ctx.state;
  return s.impact ? s.impact.x : null;
};

/* ---------------------------------------------------------------- courses */

const CORE_COURSES: Course[] = [
  {
    id: 'proyectiles',
    labId: 'projectile-motion',
    title: 'Movimiento de proyectiles',
    description: 'Por qué todo lo que lanzas dibuja una parábola, y cómo calcular dónde cae.',
    lessons: [
      {
        id: 'caer-y-avanzar',
        title: 'Caer y avanzar a la vez',
        summary: 'El tiro horizontal: dos movimientos independientes.',
        minutes: 6,
        steps: [
          {
            kind: 'read',
            title: 'Dos movimientos en uno',
            body: 'Cuando lanzas algo horizontalmente, la gravedad solo tira hacia abajo. En horizontal nada lo frena (sin aire), así que avanza a velocidad constante. En vertical cae igual que si lo soltaras. Por eso el tiempo de caída depende solo de la altura.',
            tex: String.raw`x = v_0\,t \qquad y = h - \tfrac12 g t^2 \qquad t_{caida} = \sqrt{2h/g}`,
          },
          {
            kind: 'predict',
            title: 'Predice antes de lanzar',
            body: 'La pelota sale horizontal desde 20 m de altura a 10 m/s, en la Tierra (g = 9.81 m/s²).',
            question: '¿Cuántos segundos tardará en llegar al suelo?',
            unit: 's',
            answer: (p) => Math.sqrt((2 * p.h0) / p.g),
            tolerance: 0.05,
            measure: (ctx) => ctx.state.impact?.t ?? null,
            explain: 't = √(2h/g) = √(2·20/9.81) ≈ 2.02 s. Fíjate en que no hemos usado la velocidad horizontal.',
            setup: { v0: 10, angle: 0, h0: 20, hf: 0, planet: 'custom', g: 9.81, drag: false },
            controls: [],
          },
          {
            kind: 'try',
            title: 'Comprueba la independencia',
            body: 'Si la velocidad horizontal no influye en el tiempo de caída, dos lanzamientos con distinta v₀ deberían tardar lo mismo.',
            task: 'Lanza con una velocidad, cámbiala (por ejemplo a 25 m/s) y vuelve a lanzar desde la misma altura. Compara los tiempos en la tabla.',
            check: (ctx) => {
              const runs = ctx.runs.filter((r) => r.finished && r.params.angle === 0 && r.summary.landed === 1);
              const byH = new Map<number, Set<number>>();
              for (const r of runs) { const s = byH.get(r.params.h0) ?? new Set(); s.add(r.params.v0); byH.set(r.params.h0, s); }
              const ok = [...byH.values()].some((s) => s.size >= 2);
              return { done: ok, progress: ok ? undefined : `${runs.length} lanzamiento(s) horizontales completados. Necesitas dos con distinta v₀ y la misma altura.` };
            },
            hint: 'Pulsa reproducir, espera a que caiga, cambia la velocidad con el control y vuelve a pulsar reproducir.',
            explain: 'Los dos tiempos coinciden: la caída depende solo de h y g. Lo que cambia es la distancia: x = v₀·t.',
            setup: { v0: 10, angle: 0, h0: 20, hf: 0, planet: 'custom', g: 9.81, drag: false },
            controls: ['v0', 'h0'],
          },
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: 'Desde la misma mesa, lanzas una canica horizontalmente y otra la dejas caer a la vez. ¿Cuál llega antes al suelo?',
            options: ['La lanzada, porque va más rápido', 'Llegan a la vez', 'La que se deja caer, porque recorre menos camino'],
            correct: 1,
            explain: 'Ambas tienen la misma velocidad vertical inicial (cero) y la misma aceleración g: llegan a la vez. La lanzada simplemente cae más lejos.',
          },
        ],
      },
      {
        id: 'mejor-angulo',
        title: 'El ángulo que llega más lejos',
        summary: 'Alcance, altura máxima y por qué 45° es especial.',
        minutes: 8,
        steps: [
          {
            kind: 'read',
            title: 'La fórmula del alcance',
            body: 'Si el proyectil sale y cae a la misma altura, el alcance depende de la velocidad y del ángulo. El seno de 2θ es máximo cuando 2θ = 90°, es decir, θ = 45°.',
            tex: String.raw`R = \frac{v_0^2 \sin 2\theta}{g} \qquad h_{max} = \frac{v_0^2 \sin^2\theta}{2g}`,
          },
          {
            kind: 'predict',
            title: 'Calcula el alcance',
            body: 'Un balón sale a 20 m/s con 30° de inclinación (g = 9.81 m/s²).',
            question: '¿A cuántos metros caerá?',
            unit: 'm',
            answer: (p) => (p.v0 * p.v0 * Math.sin((2 * p.angle * Math.PI) / 180)) / p.g,
            tolerance: 0.04,
            measure: finishedRange,
            explain: 'R = 20²·sin 60°/9.81 ≈ 35.3 m.',
            setup: { v0: 20, angle: 30, h0: 0, hf: 0, planet: 'custom', g: 9.81, drag: false, showPrediction: false },
            controls: [],
          },
          fromExperiment(projectileModel as AnyModel, 'max-range', ['angle', 'v0'], 'Busca tú mismo el ángulo que da el alcance máximo.'),
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: 'Con la misma velocidad, ¿qué pasa si lanzas a 30° y luego a 60°?',
            options: ['A 60° llega el doble de lejos', 'Caen en el mismo sitio, pero a 60° sube más y tarda más', 'A 30° llega más lejos porque va más horizontal'],
            correct: 1,
            explain: 'sin(2·30°) = sin(2·60°): los ángulos complementarios dan el mismo alcance. El de 60° sube más alto y está más tiempo en el aire.',
          },
        ],
      },
      {
        id: 'apuntar',
        title: 'Apuntar a un objetivo',
        summary: 'Usar la ecuación de la trayectoria para acertar.',
        minutes: 8,
        steps: [
          {
            kind: 'read',
            title: 'La ecuación de la trayectoria',
            body: 'Si eliminas el tiempo de las ecuaciones, obtienes la altura en función de la distancia. Con ella puedes saber si un tiro pasa por un punto concreto.',
            tex: String.raw`y(x) = x\tan\theta - \frac{g\,x^2}{2 v_0^2 \cos^2\theta}`,
          },
          fromExperiment(projectileModel as AnyModel, 'hit-target', ['v0', 'angle'], 'Haz que la trayectoria atraviese el objetivo (60 m de distancia, 12 m de altura).'),
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: 'Con una velocidad suficiente, ¿cuántos ángulos distintos permiten acertar al mismo objetivo?',
            options: ['Solo uno', 'Dos: uno tenso y otro bombeado', 'Infinitos'],
            correct: 1,
            explain: 'Para cada v₀ suficiente, la ecuación de la trayectoria es de segundo grado en tan θ: tiene dos soluciones. Por debajo de una velocidad mínima no hay ninguna.',
          },
        ],
      },
      {
        id: 'el-aire',
        title: 'El aire también cuenta',
        summary: 'Rozamiento con el aire y velocidad terminal.',
        minutes: 6,
        steps: [
          {
            kind: 'read',
            title: 'Una fuerza que crece con la velocidad',
            body: 'El aire empuja en contra del movimiento con una fuerza que crece con el cuadrado de la velocidad. A gran velocidad es enorme; por eso los tiros reales llegan menos lejos y la trayectoria deja de ser simétrica.',
            tex: String.raw`\vec F_{aire} = -\tfrac12 \rho\, C_d\, A\, |\vec v|\,\vec v`,
          },
          fromExperiment(projectileModel as AnyModel, 'drag-vs-ideal', ['drag', 'v0', 'angle']),
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: 'Con rozamiento del aire, ¿el ángulo de máximo alcance sigue siendo 45°?',
            options: ['Sí, siempre es 45°', 'No, suele ser algo menor que 45°', 'No, es mayor que 45°'],
            correct: 1,
            explain: 'El aire penaliza más los vuelos largos y altos, así que conviene un ángulo algo más tenso (en una pelota de béisbol, unos 35–40°).',
          },
        ],
      },
    ],
  },
  {
    id: 'orbitas',
    labId: 'gravity-orbits',
    title: 'Gravitación y satélites',
    description: 'Cómo se mantiene un satélite en órbita, las leyes de Kepler y la velocidad de escape.',
    lessons: [
      {
        id: 'por-que-no-cae',
        title: '¿Por qué no se cae la Luna?',
        summary: 'Una órbita es una caída que nunca llega al suelo.',
        minutes: 8,
        steps: [
          {
            kind: 'read',
            title: 'Caer alrededor',
            body: 'Un satélite cae constantemente hacia el planeta, pero avanza tan rápido de lado que la superficie se curva antes de que llegue. Si la gravedad aporta justo la fuerza centrípeta necesaria, la órbita es circular.',
            tex: String.raw`\frac{GMm}{r^2} = \frac{m v^2}{r} \;\Rightarrow\; v = \sqrt{\frac{GM}{r}} \qquad T = 2\pi\sqrt{\frac{r^3}{GM}}`,
          },
          {
            kind: 'predict',
            title: 'Predice el periodo',
            body: 'Un satélite gira en órbita circular a 10 000 km del centro de la Tierra (M = 5.97·10²⁴ kg).',
            question: '¿Cuántos minutos tarda en dar una vuelta?',
            unit: 'min',
            answer: (p) => (2 * Math.PI * Math.sqrt(((p.r0 * 1000) ** 3) / (G_SI * p.M))) / 60,
            tolerance: 0.05,
            measure: (ctx) => (ctx.state.revTimes?.length ? ctx.state.revTimes[0] / 60 : null),
            explain: 'T = 2π√(r³/GM) = 2π√((10⁷)³/(6.674·10⁻¹¹·5.97·10²⁴)) ≈ 9950 s ≈ 166 min.',
            setup: { body: 'earth', M: BODIES.earth.M, R: BODIES.earth.R, r0: 10000, vt: Math.round(Math.sqrt((G_SI * BODIES.earth.M) / 1e7)), vr: 0, gScale: 1, integrator: 'verlet', dt: 2 },
            controls: [],
          },
          fromExperiment(orbitModel as AnyModel, 'circular', ['vt']),
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: 'Si un satélite tuviera el doble de masa, ¿qué velocidad necesitaría para la misma órbita?',
            options: ['El doble', 'La mitad', 'La misma'],
            correct: 2,
            explain: 'La masa del satélite aparece a ambos lados de GMm/r² = mv²/r y se cancela: la órbita no depende de ella.',
          },
        ],
      },
      {
        id: 'kepler',
        title: 'Elipses y leyes de Kepler',
        summary: 'Órbitas elípticas, periodo y semieje mayor.',
        minutes: 8,
        steps: [
          {
            kind: 'read',
            title: 'Las tres leyes',
            body: '1) Las órbitas son elipses con el planeta en un foco. 2) El satélite barre áreas iguales en tiempos iguales: va más rápido cerca (periapsis) y más lento lejos (apoapsis). 3) El cuadrado del periodo es proporcional al cubo del semieje mayor.',
            tex: String.raw`T^2 = \frac{4\pi^2}{GM}\,a^3`,
          },
          fromExperiment(orbitModel as AnyModel, 'compare', ['vt']),
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: '¿En qué punto de una órbita elíptica va más rápido el satélite?',
            options: ['En el más lejano (apoapsis)', 'En el más cercano (periapsis)', 'Va siempre igual de rápido'],
            correct: 1,
            explain: 'Por la conservación del momento angular (segunda ley de Kepler), cerca del planeta debe ir más rápido.',
          },
        ],
      },
      {
        id: 'escapar',
        title: 'Escapar de un planeta',
        summary: 'Energía mecánica y velocidad de escape.',
        minutes: 6,
        steps: [
          {
            kind: 'read',
            title: 'Energía cero',
            body: 'La energía de un satélite es cinética más potencial gravitatoria (negativa). Si la energía total es negativa, vuelve; si es cero o positiva, escapa para siempre.',
            tex: String.raw`E = \tfrac12 m v^2 - \frac{GMm}{r} \ge 0 \;\Rightarrow\; v_{esc} = \sqrt{\frac{2GM}{r}} = \sqrt2\, v_{circ}`,
          },
          fromExperiment(orbitModel as AnyModel, 'escape', ['vt']),
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: 'Si la velocidad circular a cierta altura es 7 km/s, ¿cuál es la de escape a esa misma altura?',
            options: ['14 km/s', 'Unos 9.9 km/s', '7 km/s'],
            correct: 1,
            explain: 'v_esc = √2 · v_circ ≈ 1.414 · 7 ≈ 9.9 km/s.',
          },
        ],
      },
    ],
  },
  {
    id: 'pendulo',
    labId: 'pendulum',
    title: 'El péndulo y las oscilaciones',
    description: 'De qué depende el ritmo de un péndulo y cuándo falla la fórmula de siempre.',
    lessons: [
      {
        id: 'ritmo',
        title: 'Qué marca el ritmo',
        summary: 'El periodo depende de la longitud y de g, no de la masa.',
        minutes: 7,
        steps: [
          {
            kind: 'read',
            title: 'La fórmula del periodo',
            body: 'Para oscilaciones pequeñas, el periodo de un péndulo solo depende de su longitud y de la gravedad. Un péndulo cuatro veces más largo tarda el doble.',
            tex: String.raw`T = 2\pi\sqrt{\frac{L}{g}}`,
          },
          {
            kind: 'predict',
            title: 'Predice el periodo',
            body: 'Un péndulo de 1 m en la Tierra (g = 9.81 m/s²), soltado desde 8°.',
            question: '¿Cuántos segundos dura una oscilación completa?',
            unit: 's',
            answer: (p) => 2 * Math.PI * Math.sqrt(p.L / p.g),
            tolerance: 0.03,
            measure: (ctx) => measuredPeriod(ctx.state.crossTimes ?? []),
            explain: 'T = 2π√(1/9.81) ≈ 2.01 s.',
            setup: { L: 1, planet: 'custom', g: 9.81, theta0: 8, omega0: 0, b: 0, driveA: 0 },
            controls: [],
          },
          fromExperiment(pendulumModel as AnyModel, 'length', ['L']),
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: 'Cambias la bola de un péndulo por otra el doble de pesada. Su periodo…',
            options: ['Se duplica', 'No cambia', 'Se reduce a la mitad'],
            correct: 1,
            explain: 'La masa no aparece en T = 2π√(L/g): la fuerza y la inercia crecen igual con la masa y se compensan.',
          },
        ],
      },
      {
        id: 'angulos-grandes',
        title: 'Cuando la fórmula falla',
        summary: 'Amplitudes grandes y el periodo exacto.',
        minutes: 7,
        steps: [
          {
            kind: 'read',
            title: 'La aproximación de ángulo pequeño',
            body: 'La fórmula T = 2π√(L/g) supone que sen θ ≈ θ. Para ángulos grandes deja de ser cierto: la fuerza recuperadora es menor y el péndulo tarda más. A 90° tarda un 18 % más.',
          },
          fromExperiment(pendulumModel as AnyModel, 'small-large', ['theta0']),
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: 'Un reloj de péndulo oscila con una amplitud grande. Comparado con lo que predice T = 2π√(L/g), el reloj…',
            options: ['Adelanta', 'Atrasa', 'Va exacto'],
            correct: 1,
            explain: 'Con amplitud grande el periodo real es mayor: cada oscilación tarda más y el reloj atrasa.',
          },
        ],
      },
      {
        id: 'rozamiento',
        title: 'El rozamiento apaga el movimiento',
        summary: 'Amortiguamiento y pérdida de energía.',
        minutes: 5,
        steps: [
          {
            kind: 'read',
            title: 'La energía se disipa',
            body: 'Sin rozamiento la energía se conserva y el péndulo oscila para siempre. Con rozamiento, cada oscilación pierde energía y la amplitud decrece.',
            tex: String.raw`\ddot\theta + b\,\dot\theta + \frac{g}{L}\sin\theta = 0`,
          },
          fromExperiment(pendulumModel as AnyModel, 'damping', ['b']),
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: 'Con un amortiguamiento débil, ¿qué le pasa al periodo?',
            options: ['Casi no cambia', 'Se hace mucho más corto', 'Se hace infinito'],
            correct: 0,
            explain: 'El amortiguamiento débil reduce la amplitud, pero el periodo apenas cambia.',
          },
        ],
      },
    ],
  },
  {
    id: 'electricidad',
    labId: 'electric-field',
    title: 'Campo eléctrico',
    description: 'Cargas, líneas de campo, potencial y la ley del inverso del cuadrado.',
    lessons: [
      {
        id: 'cargas-y-lineas',
        title: 'Cargas y líneas de campo',
        summary: 'Qué representan las líneas de campo.',
        minutes: 5,
        steps: [
          {
            kind: 'read',
            title: 'El mapa de la fuerza',
            body: 'Una carga crea a su alrededor un campo eléctrico: la fuerza que sentiría una carga positiva de 1 C colocada allí. Las líneas de campo salen de las cargas positivas y entran en las negativas; donde están más juntas, el campo es más intenso.',
            tex: String.raw`\vec E = k\frac{q}{r^2}\,\hat r \qquad k = 8.99\times10^9\ \mathrm{N\,m^2/C^2}`,
          },
          fromExperiment(electricModel as AnyModel, 'sign', ['*'], 'Selecciona la carga en el panel y cambia su signo para ver cómo se invierten las líneas.'),
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: '¿Hacia dónde apunta el campo eléctrico de una carga negativa?',
            options: ['Hacia fuera de la carga', 'Hacia la carga', 'En círculos alrededor de ella'],
            correct: 1,
            explain: 'Una carga positiva de prueba sería atraída por la negativa: el campo apunta hacia ella.',
          },
        ],
      },
      {
        id: 'mas-lejos-mas-debil',
        title: 'Más lejos, más débil',
        summary: 'La ley del inverso del cuadrado.',
        minutes: 6,
        steps: [
          {
            kind: 'predict',
            title: 'Calcula el campo',
            body: 'Una carga de 2 µC está en el origen. La sonda A está a 1 m.',
            question: '¿Cuánto vale |E| en la sonda A (en N/C)?',
            unit: 'N/C',
            answer: () => (K_COULOMB * 2 * MICRO) / 1,
            tolerance: 0.03,
            measure: () => (K_COULOMB * 2 * MICRO) / 1,
            explain: '|E| = k·q/r² = 8.99·10⁹ · 2·10⁻⁶ / 1² ≈ 17 980 N/C. Puedes comprobarlo en la pestaña Datos.',
            setup: { charges: [{ id: 'c1', x: 0, y: 0, q: 2 }], probeA: { x: 1, y: 0 }, probeB: null, testEnabled: false, showLines: true, showVectors: false, showEquipotentials: true, showPotential: false },
            controls: [],
          },
          fromExperiment(electricModel as AnyModel, 'inverse-square', ['*'], 'Coloca la sonda B al doble de distancia (usa la herramienta «Sonda B» y haz clic en la escena).'),
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: 'Si triplicas la distancia a una carga, el campo…',
            options: ['Se divide entre 3', 'Se divide entre 9', 'No cambia'],
            correct: 1,
            explain: '|E| ∝ 1/r²: a triple distancia, 1/3² = 1/9.',
          },
        ],
      },
      {
        id: 'dipolo',
        title: 'El dipolo y el potencial',
        summary: 'Dos cargas opuestas y las superficies equipotenciales.',
        minutes: 6,
        steps: [
          {
            kind: 'read',
            title: 'Superposición',
            body: 'Con varias cargas, el campo total es la suma vectorial de los campos de cada una, y el potencial es la suma (escalar) de los potenciales. Las equipotenciales son líneas donde V es constante; el campo siempre las corta en perpendicular.',
            tex: String.raw`\vec E = \sum_i k\frac{q_i}{r_i^2}\hat r_i \qquad V = \sum_i k\frac{q_i}{r_i}`,
          },
          fromExperiment(electricModel as AnyModel, 'dipole', ['*'], 'Añade una carga negativa de la misma magnitud para formar un dipolo.'),
          {
            kind: 'quiz',
            title: 'Para pensar',
            question: 'En el punto medio entre dos cargas iguales y opuestas (dipolo), el potencial vale…',
            options: ['Cero', 'El doble del de una carga', 'Infinito'],
            correct: 0,
            explain: 'Las dos contribuciones kq/r y −kq/r se anulan. Pero el campo no es cero allí: apunta de la positiva a la negativa.',
          },
        ],
      },
    ],
  },
];

export const COURSES: Course[] = [...CORE_COURSES, ...TOPIC_MODULES.map((m) => m.course)];

export function getCourse(id: string): Course | undefined {
  return COURSES.find((c) => c.id === id);
}

export function getLesson(courseId: string, lessonId: string): { course: Course; lesson: Lesson; index: number } | undefined {
  const course = getCourse(courseId);
  if (!course) return undefined;
  const index = course.lessons.findIndex((l) => l.id === lessonId);
  if (index < 0) return undefined;
  return { course, lesson: course.lessons[index]!, index };
}

export const totalLessons = COURSES.reduce((n, c) => n + c.lessons.length, 0);

