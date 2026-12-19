# Componentes de terceros

Componentes incluidos en la aplicación compilada:

| Componente | Uso | Licencia |
|---|---|---|
| [React](https://react.dev) y React DOM | Interfaz | MIT |
| [KaTeX](https://katex.org) | Renderizado de ecuaciones (incluye sus fuentes) | MIT |
| [three.js](https://threejs.org) (incluye `OrbitControls` de sus ejemplos) | Vista 3D | MIT |
| [Red Hat Text y Red Hat Display](https://github.com/RedHatOfficial/RedHatFont) (vía @fontsource-variable) | Interfaz y títulos | SIL Open Font License 1.1 |
| [JetBrains Mono](https://www.jetbrains.com/lp/mono/) (vía @fontsource-variable/jetbrains-mono) | Números y etiquetas | SIL Open Font License 1.1 |

Solo en desarrollo, no incluidas en la aplicación: Vite, @vitejs/plugin-react, TypeScript, Vitest, jsdom, Testing Library y Playwright (todas MIT o Apache-2.0).

Los iconos, el logotipo, las miniaturas, las escenas, las texturas de los planetas (generadas por código) y las gráficas son propios del proyecto, sin recursos de terceros.

Las constantes físicas y los datos planetarios proceden de fuentes públicas (CODATA 2018, fichas planetarias de la NASA, SI/BIPM), citadas en [scientific-models.md](scientific-models.md#referencias).
