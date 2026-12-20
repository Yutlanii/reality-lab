import { BoxGeometry, CylinderGeometry, Group, Mesh, Vector3, type MeshStandardMaterial } from 'three';
import type { LabViewProps } from '../view-types';
import { ThreeStage, type ThreeContext } from '../../rendering/three/ThreeStage';
import { frameCamera, setupStudio, ThemedArrow, themedMaterial } from '../../rendering/three/studio';
import { CART, TRACK, type CollisionParams, type CollisionState } from './model';
import { cartHeight, collisionLab } from './view';

const FallbackScene = collisionLab.Scene;
const WHEEL = 0.09;
const WIDTH = 0.6;

/** A cart: body on four wheels, origin at the centre of its base on the track. */
function makeCart(colorVar: string, fallback: string): { group: Group; body: Mesh } {
  const group = new Group();
  const body = new Mesh(new BoxGeometry(CART, 1, WIDTH), themedMaterial(colorVar, fallback, { roughness: 0.4, metalness: 0.1 }));
  body.castShadow = true;
  group.add(body);
  const wheelMat = themedMaterial('--text-1', '#0b1733', { roughness: 0.6 });
  const wheelGeo = new CylinderGeometry(WHEEL, WHEEL, 0.06, 20);
  for (const fx of [-0.3, 0.3]) for (const fz of [-1, 1]) {
    const w = new Mesh(wheelGeo, wheelMat);
    w.rotation.x = Math.PI / 2;
    w.position.set(fx * CART, WHEEL, fz * (WIDTH / 2 - 0.02));
    w.castShadow = true;
    group.add(w);
  }
  return { group, body };
}

/**
 * 3D view of the collision track: two carts on a raised track with rails, their
 * velocity vectors and a mark where they collided.
 */
export function Collisions3D(props: LabViewProps<CollisionParams, CollisionState>) {
  const { engine } = props;

  const build = ({ scene, camera, controls }: ThreeContext) => {
    const studio = setupStudio(scene);
    studio.setFloor(30, 1, TRACK / 2, 0, -0.35);

    const trackMat = themedMaterial('--bg-4', '#e3e8f2', { roughness: 0.8 });
    const track = new Mesh(new BoxGeometry(TRACK + 1.6, 0.06, 1.0), trackMat);
    track.position.set(TRACK / 2, -0.03, 0);
    track.receiveShadow = true;
    scene.add(track);
    const legMat = themedMaterial('--text-3', '#8a93a8', { roughness: 0.6 });
    for (const x of [0, TRACK]) for (const z of [-0.4, 0.4]) {
      const leg = new Mesh(new BoxGeometry(0.06, 0.32, 0.06), legMat);
      leg.position.set(x, -0.22, z);
      scene.add(leg);
    }
    const railMat = themedMaterial('--text-2', '#4a5672', { roughness: 0.3, metalness: 0.6 });
    for (const z of [-(WIDTH / 2 - 0.02), WIDTH / 2 - 0.02]) {
      const rail = new Mesh(new BoxGeometry(TRACK + 1.6, 0.02, 0.03), railMat);
      rail.position.set(TRACK / 2, 0.01, z);
      scene.add(rail);
    }
    // Metre marks along the front edge of the track.
    for (let m = 0; m <= TRACK; m++) {
      const tick = new Mesh(new BoxGeometry(0.02, 0.005, m % 2 === 0 ? 0.16 : 0.08), legMat);
      tick.position.set(m, 0.003, 0.5 - (m % 2 === 0 ? 0.08 : 0.04));
      scene.add(tick);
    }

    const c1 = makeCart('--sci-position', '#2f6bff');
    const c2 = makeCart('--sci-velocity', '#f47230');
    scene.add(c1.group, c2.group);
    const v1 = new ThemedArrow('--sci-position', '#2f6bff');
    const v2 = new ThemedArrow('--sci-velocity', '#f47230');
    scene.add(v1.arrow, v2.arrow);
    const mark = new Mesh(new BoxGeometry(0.02, 1.4, 1.0), themedMaterial('--sci-error', '#e5484d', { opacity: 0.25 }));
    scene.add(mark);

    frameCamera(camera, controls, new Vector3(TRACK / 2, 0.3, 0), 12.5, new Vector3(0.12, 0.5, 1));

    let lastParams: CollisionParams | null = null;
    let h1 = 0.5, h2 = 0.5;
    const tmp = new Vector3();
    return {
      update: () => {
        const p = engine.params, s = engine.state, prev = engine.prevState;
        if (p !== lastParams) {
          lastParams = p;
          h1 = cartHeight(p.m1); h2 = cartHeight(p.m2);
          for (const [c, h] of [[c1, h1], [c2, h2]] as const) {
            const hb = h - 2 * WHEEL;
            c.body.scale.set(1, hb, 1);
            c.body.position.y = 2 * WHEEL + hb / 2;
          }
          const roughTrack = p.mu > 0;
          (track.material as MeshStandardMaterial).roughness = roughTrack ? 1 : 0.8;
        }
        let x1 = s.x1, x2 = s.x2;
        if (prev && engine.phase === 'running' && prev.impacts === s.impacts) {
          x1 = prev.x1 + (s.x1 - prev.x1) * engine.alpha;
          x2 = prev.x2 + (s.x2 - prev.x2) * engine.alpha;
        }
        c1.group.position.set(x1, 0, 0);
        c2.group.position.set(x2, 0, 0);
        mark.visible = !!s.impact;
        if (s.impact) mark.position.set(s.impact.x, 0.7, 0);
        const vmax = Math.max(1e-12, Math.abs(p.v1), Math.abs(p.v2));
        const show = p.showVelocity;
        if (show) {
          v1.update(tmp.set(x1, h1 + 0.25, 0), new Vector3(Math.sign(s.v1), 0, 0), (Math.abs(s.v1) / vmax) * 1.4, 0.16);
          v2.update(tmp.set(x2, h2 + 0.25, 0), new Vector3(Math.sign(s.v2), 0, 0), (Math.abs(s.v2) / vmax) * 1.4, 0.16);
        } else { v1.arrow.visible = false; v2.arrow.visible = false; }
      },
    };
  };

  return <ThreeStage build={build} deps={[engine]} label="Vista 3D de los dos carros en la pista" fallback={<FallbackScene {...props} />} />;
}
