import {
  AmbientLight, ArrowHelper, BoxGeometry, CircleGeometry, CylinderGeometry, DirectionalLight, Fog, GridHelper, Group,
  HemisphereLight, LineBasicMaterial, LineDashedMaterial, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import type { LabViewProps } from '../view-types';
import { ThreeStage, type ThreeContext } from '../../rendering/three/ThreeStage';
import { DynamicLine, cssColor } from '../../rendering/three/helpers';
import { runColor } from '../../components/graphs/EngineChart';
import { predictTrajectory, type ProjectileParams, type ProjectileState } from './model';
import { projectileLab } from './view';

const FallbackScene = projectileLab.Scene;

const DEG = Math.PI / 180;

/** Pick a "nice" grid step for an extent (1, 2, 5 × 10ⁿ). */
function niceStep(extent: number): number {
  const raw = extent / 10;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
}

export function Projectile3D(props: LabViewProps<ProjectileParams, ProjectileState>) {
  const { engine, experiment } = props;

  const build = ({ scene, camera, controls }: ThreeContext) => {
    const bg = cssColor('--scene-bg', '#fbfcfe');
    scene.background = bg;
    scene.fog = new Fog(bg, 200, 2000);
    scene.add(new HemisphereLight(0xffffff, cssColor('--scene-ground', '#e9edf5'), 1.6));
    scene.add(new AmbientLight(0xffffff, 0.25));
    const sun = new DirectionalLight(0xffffff, 1.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    scene.add(sun, sun.target);

    const groundMat = new MeshStandardMaterial({ color: cssColor('--scene-ground', '#e9edf5'), roughness: 1 });
    const ground = new Mesh(new PlaneGeometry(1, 1), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    let grid: GridHelper | null = null;

    const accent = cssColor('--accent', '#e0115f');
    const ink = cssColor('--text-1', '#0b1733');

    // Launch platform (cliff) and launcher.
    const cliffMat = new MeshStandardMaterial({ color: cssColor('--bg-4', '#e3e8f2'), roughness: 0.9 });
    const cliff = new Mesh(new BoxGeometry(1, 1, 1), cliffMat);
    cliff.castShadow = cliff.receiveShadow = true;
    scene.add(cliff);
    const landing = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: cssColor('--bg-4', '#e3e8f2'), roughness: 0.9, transparent: true, opacity: 0.85 }));
    landing.castShadow = landing.receiveShadow = true;
    scene.add(landing);
    const launcher = new Group();
    const base = new Mesh(new CylinderGeometry(0.6, 0.8, 0.5, 24), new MeshStandardMaterial({ color: ink, roughness: 0.5 }));
    base.position.y = 0.25;
    const barrelPivot = new Group();
    barrelPivot.position.y = 0.55;
    const barrel = new Mesh(new CylinderGeometry(0.22, 0.28, 2.2, 20), new MeshStandardMaterial({ color: ink, roughness: 0.4, metalness: 0.3 }));
    barrel.position.y = 1.1;
    barrel.castShadow = base.castShadow = true;
    barrelPivot.add(barrel);
    launcher.add(base, barrelPivot);
    scene.add(launcher);

    const ball = new Mesh(new SphereGeometry(1, 32, 24), new MeshStandardMaterial({ color: accent, roughness: 0.35 }));
    ball.castShadow = true;
    scene.add(ball);
    const shadowDisc = new Mesh(new CircleGeometry(1, 32), new MeshStandardMaterial({ color: 0x000000, transparent: true, opacity: 0.12 }));
    shadowDisc.rotation.x = -Math.PI / 2;
    scene.add(shadowDisc);

    const prediction = new DynamicLine(600, new LineDashedMaterial({ color: ink, dashSize: 1, gapSize: 0.7, transparent: true, opacity: 0.45 }));
    const trail = new DynamicLine(4096, new LineBasicMaterial({ color: accent }));
    scene.add(prediction.line, trail.line);
    const runGroup = new Group();
    scene.add(runGroup);
    const targetGroup = new Group();
    scene.add(targetGroup);
    const vArrow = new ArrowHelper(new Vector3(1, 0, 0), new Vector3(), 1, cssColor('--sci-velocity', '#f47230').getHex());
    scene.add(vArrow);

    let lastParams: ProjectileParams | null = null;
    let lastRuns: unknown = null;
    let extent = 0;
    let fitted = false;

    const rebuildForParams = (p: ProjectileParams) => {
      const pred = predictTrajectory(p);
      const pts = pred.points;
      prediction.set(p.showPrediction ? pts.length : 0, (i, out) => out.set(pts[i]![0], pts[i]![1], 0));
      const range = pred.state.impact?.x ?? (pts.length ? pts[pts.length - 1]![0] : 10);
      const hMax = Math.max(p.h0, pred.state.apex?.y ?? p.h0, p.hf);
      const newExtent = Math.max(10, range * 1.15, hMax * 1.6);
      const unit = newExtent / 60; // size of objects relative to the scene
      // Ground and grid
      ground.scale.set(newExtent * 8, newExtent * 8, 1);
      ground.position.set(newExtent / 2, -0.001, 0);
      if (!grid || Math.abs(newExtent - extent) / Math.max(extent, 1) > 0.25) {
        if (grid) { scene.remove(grid); grid.geometry.dispose(); (grid.material as LineBasicMaterial).dispose(); }
        const step = niceStep(newExtent);
        const size = Math.ceil((newExtent * 2.4) / step) * step;
        grid = new GridHelper(size, Math.round(size / step), cssColor('--scene-axis', '#55607a'), cssColor('--line-3', '#c5cbd8'));
        grid.position.set(newExtent / 2, 0.002, 0);
        (grid.material as LineBasicMaterial).transparent = true;
        (grid.material as LineBasicMaterial).opacity = 0.7;
        scene.add(grid);
      }
      // Cliff and landing level
      const cw = Math.max(2 * unit, 1.5);
      cliff.visible = p.h0 > 0.01;
      cliff.scale.set(cw * 2, Math.max(p.h0, 0.01), cw * 3);
      cliff.position.set(-cw * 0.6, p.h0 / 2, 0);
      landing.visible = Math.abs(p.hf) > 0.01 && p.hf > 0;
      if (landing.visible) {
        const x0 = Math.max(range * 0.5, cw * 2);
        const w = Math.max(range * 1.0, 10 * unit);
        landing.scale.set(w, p.hf, cw * 6);
        landing.position.set(x0 + w / 2, p.hf / 2, 0);
      }
      // Launcher
      launcher.scale.setScalar(Math.max(unit * 1.2, 0.6));
      launcher.position.set(0, p.h0, 0);
      barrelPivot.rotation.z = -(90 - p.angle) * DEG;
      // Ball size
      const r = Math.max(unit * 0.7, 0.25);
      ball.scale.setScalar(r);
      shadowDisc.scale.setScalar(r * 1.2);
      // Light follows the scene size
      sun.position.set(newExtent * 0.2, newExtent * 1.2, newExtent * 0.8);
      sun.target.position.set(newExtent / 2, 0, 0);
      const sc = sun.shadow.camera;
      sc.left = -newExtent; sc.right = newExtent; sc.top = newExtent; sc.bottom = -newExtent; sc.near = 1; sc.far = newExtent * 4;
      sc.updateProjectionMatrix();
      (prediction.line.material as LineDashedMaterial).dashSize = unit * 1.2;
      (prediction.line.material as LineDashedMaterial).gapSize = unit * 0.8;
      scene.fog = new Fog(bg, newExtent * 2.5, newExtent * 7);
      // Camera: refit when the scene changes size a lot (or the first time).
      if (!fitted || Math.abs(newExtent - extent) / Math.max(extent, 1) > 0.4) {
        const cx = Math.max(range, newExtent * 0.6) / 2;
        const cy = hMax * 0.35;
        controls.target.set(cx, cy, 0);
        camera.position.set(cx - newExtent * 0.12, cy + newExtent * 0.22, newExtent * 0.72);
        camera.near = newExtent / 500;
        camera.far = newExtent * 30;
        camera.updateProjectionMatrix();
        controls.maxDistance = newExtent * 8;
        controls.minDistance = newExtent * 0.05;
        fitted = true;
      }
      extent = newExtent;
    };

    const rebuildRuns = () => {
      for (const c of [...runGroup.children]) { runGroup.remove(c); (c as Mesh).geometry?.dispose(); }
      for (const run of engine.runs) {
        const xs = run.data.x, ys = run.data.y;
        if (!xs || !ys || xs.length < 2) continue;
        const l = new DynamicLine(xs.length, new LineBasicMaterial({ color: cssColor(runColor(run.id)), transparent: true, opacity: 0.8 }));
        l.set(xs.length, (i, out) => out.set(xs[i]!, ys[i]!, 0));
        runGroup.add(l.line);
      }
    };

    const rebuildTargets = () => {
      for (const c of [...targetGroup.children]) targetGroup.remove(c);
      for (const t of experiment?.targets ?? []) {
        const ring = new Mesh(new TorusGeometry(t.radius, Math.max(t.radius * 0.08, 0.05), 12, 48), new MeshStandardMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.3 }));
        ring.position.set(t.x, t.y, 0);
        targetGroup.add(ring);
      }
    };
    rebuildTargets();

    return {
      update: () => {
        const p = engine.params;
        const s = engine.state;
        if (p !== lastParams) { rebuildForParams(p); lastParams = p; }
        if (engine.runs !== lastRuns) { rebuildRuns(); lastRuns = engine.runs; }
        const x = s.y[0]!, y = s.y[1]!;
        ball.position.set(x, y, 0);
        shadowDisc.position.set(x, groundLevelAt(p, x) + 0.01, 0);
        const xs = engine.recorder.get('x'), ys = engine.recorder.get('y');
        const n = xs.length;
        trail.set(n + 1, (i, out) => (i < n ? out.set(xs[i]!, ys[i]!, 0) : out.set(x, y, 0)));
        const vx = s.y[2]!, vy = s.y[3]!;
        const sp = Math.hypot(vx, vy);
        vArrow.visible = p.showVelocity && sp > 1e-6;
        if (vArrow.visible) {
          vArrow.position.set(x, y, 0);
          vArrow.setDirection(new Vector3(vx / sp, vy / sp, 0));
          const len = Math.max(extent / 25, (sp / Math.max(p.v0, 1)) * extent * 0.12);
          vArrow.setLength(len, len * 0.25, len * 0.14);
        }
      },
    };
  };

  return <ThreeStage build={build} deps={[engine, experiment]} label="Vista 3D del lanzamiento" fallback={<FallbackScene {...props} />} />;
}

function groundLevelAt(p: ProjectileParams, x: number): number {
  if (x <= 0 && p.h0 > 0) return p.h0;
  return 0;
}
