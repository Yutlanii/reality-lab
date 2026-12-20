import { BoxGeometry, ExtrudeGeometry, Mesh, Shape, Vector3 } from 'three';
import type { LabViewProps } from '../view-types';
import { ThreeStage, type ThreeContext } from '../../rendering/three/ThreeStage';
import { frameCamera, lighten, setupStudio, ThemedArrow, themedMaterial } from '../../rendering/three/studio';
import { normalForce, type InclineParams, type InclineState } from './model';
import { inclineLab } from './view';

const FallbackScene = inclineLab.Scene;
const DEG = Math.PI / 180;
/** The ramp is drawn 6 scene units long, whatever its real length (the angle is to scale). */
const RAMP = 6;
const DEPTH = 1.6;

/**
 * 3D view of the inclined plane: a wedge, a block sliding on it and its free-body
 * diagram (weight, normal, friction, applied force and air resistance).
 */
export function Incline3D(props: LabViewProps<InclineParams, InclineState>) {
  const { engine } = props;

  const build = ({ scene, camera, controls }: ThreeContext) => {
    const studio = setupStudio(scene);
    studio.setFloor(18, 1, RAMP / 2, 0);

    const wedgeMat = themedMaterial('--lab-incline', '#0f8fb0', { roughness: 0.7 });
    wedgeMat.color = lighten('--lab-incline', '#0f8fb0', 0.55);
    let wedge: Mesh | null = null;
    const block = new Mesh(new BoxGeometry(1, 1, 1), themedMaterial('--text-2', '#4a5672', { roughness: 0.5, metalness: 0.1 }));
    block.castShadow = true;
    scene.add(block);

    const arrows = {
      weight: new ThemedArrow('--sci-acceleration', '#d4380d'),
      normal: new ThemedArrow('--sci-position', '#2f6bff'),
      friction: new ThemedArrow('--sci-energy', '#8b5cf6'),
      applied: new ThemedArrow('--sci-velocity', '#f47230'),
      air: new ThemedArrow('--sci-reference', '#7a86a3'),
      velocity: new ThemedArrow('--sci-velocity', '#f47230'),
    };
    for (const a of Object.values(arrows)) scene.add(a.arrow);

    let lastParams: InclineParams | null = null;
    let b = 0.5;
    const rebuild = (p: InclineParams) => {
      const th = p.angle * DEG;
      if (wedge) { scene.remove(wedge); wedge.geometry.dispose(); }
      const shape = new Shape();
      shape.moveTo(0, 0);
      shape.lineTo(RAMP * Math.cos(th), 0);
      shape.lineTo(RAMP * Math.cos(th), Math.max(1e-3, RAMP * Math.sin(th)));
      shape.closePath();
      const geo = new ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: false });
      geo.translate(0, 0, -DEPTH / 2);
      wedge = new Mesh(geo, wedgeMat);
      wedge.castShadow = wedge.receiveShadow = true;
      scene.add(wedge);
      b = RAMP * 0.09 * Math.max(0.6, Math.min(1.8, Math.cbrt(p.m / 2)));
      block.scale.set(b, b, b * 1.3);
      block.rotation.set(0, 0, th);
      const h = RAMP * Math.sin(th);
      frameCamera(camera, controls, new Vector3(RAMP * Math.cos(th) * 0.5, h * 0.4, 0), RAMP * 1.7 + h * 0.5, new Vector3(-0.35, 0.3, 1));
    };

    const tmp = new Vector3();
    return {
      update: () => {
        const p = engine.params, s = engine.state;
        if (p !== lastParams) { lastParams = p; rebuild(p); }
        const th = p.angle * DEG, c = Math.cos(th), sn = Math.sin(th);
        const u = RAMP / p.L;
        const along = Math.max(0, Math.min(RAMP, s.s * u));
        const nrm = new Vector3(-sn, c, 0), dir = new Vector3(c, sn, 0);
        block.position.set(along * c, along * sn, 0).addScaledVector(nrm, b / 2);

        const mg = p.m * p.g;
        const k = 1.4 / Math.max(mg, 1e-300); // weight arrow ≈ 1.4 scene units
        const at = (f: number) => Math.min(3, Math.abs(f) * k);
        const centre = block.position;
        const show = p.showForces;
        if (show) {
          arrows.weight.update(centre, new Vector3(0, -1, 0), at(mg), 0.14);
          const N = normalForce(p);
          arrows.normal.update(centre, nrm, at(N), 0.14);
          arrows.friction.update(tmp.copy(centre).addScaledVector(nrm, -b / 2), dir.clone().multiplyScalar(Math.sign(s.friction)), at(s.friction), 0.12);
          arrows.applied.update(centre, dir.clone().multiplyScalar(Math.sign(p.F)), at(p.F), 0.12);
          const fa = p.kAir > 0 ? -Math.sign(s.v) * p.kAir * s.v * s.v : 0;
          arrows.air.update(tmp.copy(centre).addScaledVector(nrm, b * 0.3), dir.clone().multiplyScalar(Math.sign(fa)), at(fa), 0.12);
        } else for (const key of ['weight', 'normal', 'friction', 'applied', 'air'] as const) arrows[key].arrow.visible = false;
        const vlen = Math.min(1.6, Math.abs(s.v) * u * 0.25);
        arrows.velocity.update(tmp.copy(centre).addScaledVector(nrm, b * 0.9), dir.clone().multiplyScalar(Math.sign(s.v)), vlen, 0.1);
      },
    };
  };

  return <ThreeStage build={build} deps={[engine]} label="Vista 3D del bloque en el plano inclinado con su diagrama de fuerzas" fallback={<FallbackScene {...props} />} />;
}
