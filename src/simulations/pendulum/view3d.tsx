import { BufferGeometry, CylinderGeometry, Line, LineBasicMaterial, Mesh, SphereGeometry, Vector3 } from 'three';
import type { LabViewProps } from '../view-types';
import { ThreeStage, type ThreeContext } from '../../rendering/three/ThreeStage';
import { DynamicLine, cssColor } from '../../rendering/three/helpers';
import { frameCamera, setupStudio, ThemedArrow, themedMaterial } from '../../rendering/three/studio';
import { amplitude, type PendulumParams, type PendulumState } from './model';
import { pendulumLab } from './view';

const FallbackScene = pendulumLab.Scene;

/** Pendulum length in scene units (the drawing is to scale; the scale bar is the length itself). */
const S = 2;
/** Height of the pivot above the floor. */
const H = S * 1.35;
/** Half-separation of the two threads along the bar (a bifilar pendulum keeps its plane). */
const HALF = 0.45;

/**
 * 3D view of the pendulum: a frame with a crossbar, a bob hanging from two threads that
 * swings in the x–y plane, its trail, the small-angle twin and the velocity vector.
 */
export function Pendulum3D(props: LabViewProps<PendulumParams, PendulumState>) {
  const { engine } = props;

  const build = ({ scene, camera, controls }: ThreeContext) => {
    const studio = setupStudio(scene);
    studio.setFloor(8, 0.5);

    // Frame: two posts and a crossbar along z.
    const frameMat = themedMaterial('--text-2', '#4a5672', { roughness: 0.5, metalness: 0.3 });
    const postGeo = new CylinderGeometry(0.035, 0.045, H + 0.1, 16);
    for (const z of [-0.95, 0.95]) {
      const post = new Mesh(postGeo, frameMat);
      post.position.set(0, (H + 0.1) / 2, z);
      post.castShadow = true;
      scene.add(post);
      const foot = new Mesh(new CylinderGeometry(0.18, 0.2, 0.04, 24), frameMat);
      foot.position.set(0, 0.02, z);
      scene.add(foot);
    }
    const bar = new Mesh(new CylinderGeometry(0.03, 0.03, 2.1, 16), frameMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(0, H, 0);
    bar.castShadow = true;
    scene.add(bar);

    const threadMat = new LineBasicMaterial({ color: cssColor('--text-1', '#0b1733') });
    const threadGeo = new BufferGeometry().setFromPoints([new Vector3(), new Vector3(), new Vector3(), new Vector3()]);
    const threads = new Line(threadGeo, threadMat);
    threads.frustumCulled = false;
    scene.add(threads);

    const bob = new Mesh(new SphereGeometry(1, 32, 24), themedMaterial('--lab-pendulum', '#00a383', { roughness: 0.3, metalness: 0.2 }));
    bob.castShadow = true;
    scene.add(bob);
    const ghost = new Mesh(new SphereGeometry(1, 24, 16), themedMaterial('--sci-reference', '#7a86a3', { opacity: 0.35 }));
    scene.add(ghost);
    const trail = new DynamicLine(800, new LineBasicMaterial({ color: cssColor('--lab-pendulum', '#00a383'), transparent: true, opacity: 0.55 }));
    scene.add(trail.line);
    const vArrow = new ThemedArrow('--sci-velocity', '#f47230');
    scene.add(vArrow.arrow);

    // Vertical reference (equilibrium) as a faint dashed-looking thin rod.
    const eq = new Mesh(new CylinderGeometry(0.004, 0.004, S, 6), themedMaterial('--text-3', '#8a93a8', { opacity: 0.4 }));
    eq.position.set(0, H - S / 2, 0);
    scene.add(eq);

    frameCamera(camera, controls, new Vector3(0, H - S * 0.6, 0), 5.2, new Vector3(0.55, 0.22, 1));

    const pos = (th: number, out: Vector3) => out.set(S * Math.sin(th), H - S * Math.cos(th), 0);
    const tmp = new Vector3(), tan = new Vector3();
    let lastParams: PendulumParams | null = null;
    let omegaRef = 1;
    return {
      update: () => {
        const p = engine.params, s = engine.state, prev = engine.prevState;
        if (p !== lastParams) {
          lastParams = p;
          const r = 0.11 * Math.max(0.6, Math.min(1.6, Math.cbrt(p.m)));
          bob.scale.setScalar(r);
          ghost.scale.setScalar(r * 0.92);
          const A = amplitude(p) ?? Math.PI;
          omegaRef = Math.max(Math.sqrt(p.g / p.L) * Math.max(A, 0.3), Math.abs(p.omega0) * Math.PI / 180, 1e-12);
        }
        let th = s.y[0]!, thL = s.y[2]!;
        if (prev && engine.phase === 'running') {
          th = prev.y[0]! + (s.y[0]! - prev.y[0]!) * engine.alpha;
          thL = prev.y[2]! + (s.y[2]! - prev.y[2]!) * engine.alpha;
        }
        pos(th, bob.position);
        const a = threadGeo.attributes.position!;
        a.setXYZ(0, 0, H, -HALF); a.setXYZ(1, bob.position.x, bob.position.y, 0);
        a.setXYZ(2, bob.position.x, bob.position.y, 0); a.setXYZ(3, 0, H, HALF);
        a.needsUpdate = true;
        threads.geometry.computeBoundingSphere();
        ghost.visible = p.showSmallAngle;
        if (ghost.visible) pos(thL, ghost.position);

        const ths = engine.recorder.get('theta');
        const n = Math.min(ths.length, 800);
        trail.line.visible = p.showTrail;
        if (p.showTrail) trail.set(n, (i, out) => pos(ths[ths.length - n + i]!, out));

        const w = s.y[1]!;
        tan.set(Math.cos(th), Math.sin(th), 0).multiplyScalar(Math.sign(w));
        const len = Math.min(1.4, (0.9 * Math.abs(w)) / omegaRef);
        if (p.showVelocity) vArrow.update(tmp.copy(bob.position).add(new Vector3(0, 0, 0.15)), tan, len, 0.12);
        else vArrow.arrow.visible = false;
      },
    };
  };

  return <ThreeStage build={build} deps={[engine]} label="Vista 3D del péndulo oscilando en su soporte" fallback={<FallbackScene {...props} />} />;
}
