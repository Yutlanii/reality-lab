import { AmbientLight, ArrowHelper, DirectionalLight, MeshBasicMaterial, GridHelper, Group, LineBasicMaterial, LineDashedMaterial, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import type { LabViewProps } from '../view-types';
import { ThreeStage, type ThreeContext } from '../../rendering/three/ThreeStage';
import { DynamicLine, cssColor } from '../../rendering/three/helpers';
import { cyclotronOmega, gyroRadius, pitch, type MagneticParams, type MagneticState } from './model';
import { magneticLab, trajectoryBounds } from './view';

const FallbackScene = magneticLab.Scene;

/**
 * 3D view: B points up (scene +y). Model coordinates (x, y, z) map to the scene
 * as (x, z, −y) — a rotation, so handedness (and the sense of rotation) is kept.
 * Lengths are in units of the gyroradius.
 */
export function Magnetic3D(props: LabViewProps<MagneticParams, MagneticState>) {
  const { engine } = props;

  const build = ({ scene, camera, controls }: ThreeContext) => {
    scene.background = cssColor('--scene-bg', '#f4f6fb');
    scene.add(new AmbientLight(0xffffff, 0.8));
    const light = new DirectionalLight(0xffffff, 1.6);
    light.position.set(3, 5, 4);
    scene.add(light);

    const fieldGroup = new Group();
    scene.add(fieldGroup);
    const grid = new GridHelper(10, 10, cssColor('--line-3'), cssColor('--line-2'));
    const gm = grid.material as LineBasicMaterial;
    gm.transparent = true;
    gm.opacity = 0.45;
    scene.add(grid);
    const particle = new Mesh(new SphereGeometry(1, 24, 16), new MeshStandardMaterial({ roughness: 0.4 }));
    scene.add(particle);
    const trail = new DynamicLine(4096, new LineBasicMaterial({ color: cssColor('--sci-error') }));
    const guide = new DynamicLine(361, new LineDashedMaterial({ color: cssColor('--sci-reference'), dashSize: 0.1, gapSize: 0.08 }));
    scene.add(trail.line, guide.line);
    const vArrow = new ArrowHelper(new Vector3(1, 0, 0), new Vector3(), 1, cssColor('--sci-velocity').getHex());
    scene.add(vArrow);

    let unit = 1;
    let lastParams: MagneticParams | null = null;
    const toScene = (x: number, y: number, z: number, out: Vector3) => out.set(x / unit, z / unit, -y / unit);

    const rebuild = (p: MagneticParams) => {
      unit = gyroRadius(p) || 1;
      const b = trajectoryBounds(p);
      const height = Math.max(2, (p.angle < 90 ? pitch(p) * 4 : 0) / unit);
      const w = Math.max((b.xmax - b.xmin) / unit, (b.ymax - b.ymin) / unit);
      const col = p.qE > 0 ? cssColor('--sci-error') : cssColor('--sci-position');
      (trail.line.material as LineBasicMaterial).color = col;
      (particle.material as MeshStandardMaterial).color = col;
      particle.scale.setScalar(Math.max(0.07, Math.max(w, height) * 0.012));

      // Field lines: a lattice of upward arrows covering the region.
      for (const ch of [...fieldGroup.children]) fieldGroup.remove(ch);
      const span = Math.max(1.6, w * 0.45);
      const n = 3;
      const cx = ((b.xmin + b.xmax) / 2) / unit, cz = -((b.ymin + b.ymax) / 2) / unit;
      const bCol = cssColor('--lab-magnetic').getHex();
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
        const x = cx - span + (2 * span * i) / n, z = cz - span + (2 * span * j) / n;
        const a = new ArrowHelper(new Vector3(0, 1, 0), new Vector3(x, -0.6, z), height + 1.2, bCol, 0.35, 0.18);
        (a.line.material as LineBasicMaterial).transparent = true;
        (a.line.material as LineBasicMaterial).opacity = 0.3;
        (a.cone.material as MeshBasicMaterial).transparent = true;
        (a.cone.material as MeshBasicMaterial).opacity = 0.45;
        fieldGroup.add(a);
      }
      grid.scale.setScalar(Math.max(1, (span * 2) / 10));
      grid.position.set(cx, -0.6, cz);

      // Guide circle (projection of the orbit on the base plane, E = 0)
      if (p.E === 0) {
        const cyModel = -Math.sign(cyclotronOmega(p)) * gyroRadius(p);
        guide.set(361, (i, out) => toScene(Math.cos((i / 360) * 2 * Math.PI) * gyroRadius(p), cyModel + Math.sin((i / 360) * 2 * Math.PI) * gyroRadius(p), 0, out));
        guide.line.visible = true;
        guide.line.computeLineDistances();
      } else guide.line.visible = false;

      controls.target.set(cx, height / 2, cz);
      const dist = Math.max(w * 1.8, height * 1.55) + 2.5;
      camera.position.set(cx + dist * 0.7, height / 2 + dist * 0.28, cz + dist * 0.75);
      camera.near = 0.01;
      camera.far = dist * 50;
      camera.updateProjectionMatrix();
      controls.maxDistance = dist * 6;
      controls.minDistance = 0.5;
    };

    const tmp = new Vector3();
    return {
      update: () => {
        const p = engine.params, s = engine.state;
        if (p !== lastParams) { rebuild(p); lastParams = p; }
        const xs = engine.recorder.get('x'), ys = engine.recorder.get('y'), zs = engine.recorder.get('z');
        const n = xs.length;
        trail.set(n + 1, (i, out) => (i < n ? toScene(xs[i]!, ys[i]!, zs[i]!, out) : toScene(s.r[0]!, s.r[1]!, s.r[2]!, out)));
        toScene(s.r[0]!, s.r[1]!, s.r[2]!, particle.position);
        const v = toScene(s.u[0]!, s.u[1]!, s.u[2]!, tmp);
        const len = v.length();
        vArrow.visible = p.showVelocity && len > 0;
        if (len > 0) {
          vArrow.position.copy(particle.position);
          vArrow.setDirection(v.normalize());
          vArrow.setLength(1.2, 0.3, 0.16);
        }
      },
    };
  };

  return <ThreeStage build={build} deps={[engine]} label="Vista 3D de la trayectoria en el campo magnético" fallback={<FallbackScene {...props} />} />;
}

