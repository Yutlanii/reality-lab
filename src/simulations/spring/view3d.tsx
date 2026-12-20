import { BoxGeometry, Curve, Group, Mesh, TubeGeometry, Vector3 } from 'three';
import type { LabViewProps } from '../view-types';
import { ThreeStage, type ThreeContext } from '../../rendering/three/ThreeStage';
import { frameCamera, lighten, setupStudio, ThemedArrow, themedMaterial } from '../../rendering/three/studio';
import { amplitude, omega0, staticStretch, type SpringParams, type SpringState } from './model';
import { displayGain, springLab } from './view';

const FallbackScene = springLab.Scene;

/** Natural length of the spring and side of the block (scene units, as in the 2D view). */
const L0 = 1;
const BOX = 0.32;
const MAX_STRETCH = 1.2;

/** A helix of unit length along +x: scaling it along x stretches the spring. */
class Helix extends Curve<Vector3> {
  constructor(private turns: number, private radius: number) { super(); }
  override getPoint(t: number, target = new Vector3()): Vector3 {
    const a = t * this.turns * Math.PI * 2;
    return target.set(t, this.radius * Math.cos(a), this.radius * Math.sin(a));
  }
}

/**
 * 3D view of the mass–spring oscillator, horizontal on the floor or hanging from a
 * ceiling. Displacements far from ~1 m are magnified by a power of ten (as in 2D).
 */
export function Spring3D(props: LabViewProps<SpringParams, SpringState>) {
  const { engine } = props;

  const build = ({ scene, camera, controls }: ThreeContext) => {
    const studio = setupStudio(scene);
    studio.setFloor(8, 0.25);

    const springMat = themedMaterial('--lab-spring', '#7a9a1a', { roughness: 0.35, metalness: 0.6 });
    const spring = new Mesh(new TubeGeometry(new Helix(12, 0.11), 600, 0.014, 8, false), springMat);
    spring.castShadow = true;
    const springHolder = new Group();
    springHolder.add(spring);
    scene.add(springHolder);

    const block = new Mesh(new BoxGeometry(BOX, BOX, BOX), themedMaterial('--text-2', '#4a5672', { roughness: 0.45, metalness: 0.15 }));
    block.castShadow = true;
    scene.add(block);
    const wall = new Mesh(new BoxGeometry(0.08, 0.9, 0.9), themedMaterial('--bg-4', '#e3e8f2', { roughness: 0.9 }));
    wall.castShadow = wall.receiveShadow = true;
    scene.add(wall);
    const ceiling = new Mesh(new BoxGeometry(1.4, 0.08, 1.0), themedMaterial('--bg-4', '#e3e8f2', { roughness: 0.9 }));
    ceiling.castShadow = true;
    scene.add(ceiling);
    // Strip of floor where the block slides (rougher look with friction).
    const strip = new Mesh(new BoxGeometry(1, 0.01, 0.6), themedMaterial('--bg-3', '#eef1f7', { roughness: 1 }));
    strip.receiveShadow = true;
    scene.add(strip);
    const eqMark = new Mesh(new BoxGeometry(0.01, 0.6, 0.62), themedMaterial('--sci-reference', '#7a86a3', { opacity: 0.35 }));
    scene.add(eqMark);
    const vArrow = new ThemedArrow('--sci-velocity', '#f47230');
    const fArrow = new ThemedArrow('--sci-acceleration', '#d4380d');
    scene.add(vArrow.arrow, fArrow.arrow);

    let lastParams: SpringParams | null = null;
    let gain = 1, stretch = 0, vertical = false, top = 2.6;
    const tmp = new Vector3();

    const rebuild = (p: SpringParams) => {
      vertical = p.orientation === 'vertical';
      gain = displayGain(amplitude(p));
      stretch = Math.min(MAX_STRETCH, staticStretch(p));
      const reach = Math.max(0.4, amplitude(p) * gain * 1.15);
      wall.visible = strip.visible = !vertical;
      ceiling.visible = vertical;
      (strip.material as ReturnType<typeof themedMaterial>).color = p.mu > 0 ? lighten('--text-3', '#8a93a8', 0.45) : lighten('--bg-3', '#eef1f7', 0);
      if (vertical) {
        top = L0 + stretch + reach + BOX + 0.6;
        ceiling.position.set(0, top + 0.04, 0);
        springHolder.rotation.set(0, 0, -Math.PI / 2);
        springHolder.position.set(0, top, 0);
        eqMark.rotation.set(0, 0, Math.PI / 2);
        eqMark.position.set(0, top - (L0 + stretch) - BOX / 2, 0);
        frameCamera(camera, controls, new Vector3(0, top / 2, 0), top * 1.5 + 1.5, new Vector3(0.5, 0.15, 1));
      } else {
        wall.position.set(-L0 - 0.04, 0.45, 0);
        springHolder.rotation.set(0, 0, 0);
        springHolder.position.set(-L0, BOX / 2, 0);
        eqMark.rotation.set(0, 0, 0);
        eqMark.position.set(BOX / 2, 0.3, 0);
        strip.scale.set(L0 + reach * 2 + BOX + 0.4, 1, 1);
        strip.position.set((reach + BOX - L0) / 2, 0.005, 0);
        frameCamera(camera, controls, new Vector3((reach - L0) / 2, 0.3, 0), 2.4 + reach * 1.6, new Vector3(0.35, 0.4, 1));
      }
    };

    return {
      update: () => {
        const p = engine.params, s = engine.state, prev = engine.prevState;
        if (p !== lastParams) { lastParams = p; rebuild(p); }
        let x = s.y[0]!;
        if (prev && engine.phase === 'running') x = prev.y[0]! + (s.y[0]! - prev.y[0]!) * engine.alpha;
        const xd = x * gain;
        if (vertical) {
          const yBlockTop = top - (L0 + stretch + xd);
          block.position.set(0, yBlockTop - BOX / 2, 0);
          spring.scale.set(Math.max(0.05, top - yBlockTop), 1, 1);
        } else {
          block.position.set(xd + BOX / 2, BOX / 2, 0);
          spring.scale.set(Math.max(0.05, L0 + xd), 1, 1);
        }
        // Vectors along the axis (+x right, or downwards when hanging).
        const axis = vertical ? new Vector3(0, -1, 0) : new Vector3(1, 0, 0);
        const A = amplitude(p) > 0 ? amplitude(p) : 0.05;
        const v = s.y[1]!;
        const off = vertical ? new Vector3(0.28, 0, 0) : new Vector3(0, 0.28, 0);
        if (p.showVelocity) vArrow.update(tmp.copy(block.position).add(off), axis.clone().multiplyScalar(Math.sign(v)), Math.min(1.2, (0.6 * Math.abs(v)) / (omega0(p) * A)), 0.08);
        else vArrow.arrow.visible = false;
        if (p.showForce) fArrow.update(tmp.copy(block.position).sub(off), axis.clone().multiplyScalar(-Math.sign(x)), Math.min(1.2, (0.6 * Math.abs(x)) / A), 0.08);
        else fArrow.arrow.visible = false;
      },
    };
  };

  return <ThreeStage build={build} deps={[engine]} label="Vista 3D del bloque unido al muelle" fallback={<FallbackScene {...props} />} />;
}
