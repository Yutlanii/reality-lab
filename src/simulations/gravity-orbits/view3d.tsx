import {
  AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, Group, LineBasicMaterial, LineDashedMaterial,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Points, PointsMaterial, SphereGeometry, SRGBColorSpace,
} from 'three';
import type { LabViewProps } from '../view-types';
import { ThreeStage, type ThreeContext } from '../../rendering/three/ThreeStage';
import { DynamicLine, cssColor, makeNoise } from '../../rendering/three/helpers';
import { runColor } from '../../components/graphs/EngineChart';
import { conicPoints, initialElements, type CentralBody, type OrbitParams, type OrbitState } from './model';
import { orbitLab } from './view';

const FallbackScene = orbitLab.Scene;

/** Procedural planet texture (equirectangular) — no image files needed. */
function planetTexture(body: CentralBody): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const W = 512, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(W, H);
  const noise = makeNoise(body.length * 7 + 3);
  const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t);
  for (let y = 0; y < H; y++) {
    const lat = (y / H - 0.5) * Math.PI;
    for (let x = 0; x < W; x++) {
      // Sample noise on the sphere surface so the seam is continuous.
      const lon = (x / W) * Math.PI * 2;
      const nx = Math.cos(lat) * Math.cos(lon), ny = Math.cos(lat) * Math.sin(lon), nz = Math.sin(lat);
      const n = noise(nx * 2.2 + 5, ny * 2.2 + nz * 1.7 + 5, 5);
      let col: number[];
      switch (body) {
        case 'earth': {
          const ice = Math.abs(lat) > 1.25 + n * 0.2;
          if (ice) col = [235, 242, 250];
          else if (n > 0.52) col = mix([86, 140, 72], [150, 128, 86], Math.min(1, (n - 0.52) * 5));
          else col = mix([18, 62, 130], [36, 110, 180], n / 0.52);
          break;
        }
        case 'moon': col = mix([95, 95, 100], [190, 190, 195], n); break;
        case 'mars': col = mix([140, 58, 30], [214, 120, 70], n); if (Math.abs(lat) > 1.35) col = [240, 230, 225]; break;
        case 'jupiter': {
          const band = Math.sin(lat * 14 + n * 3) * 0.5 + 0.5;
          col = mix([170, 120, 80], [235, 215, 185], band);
          break;
        }
        case 'sun': col = mix([255, 150, 30], [255, 225, 120], n); break;
        default: col = mix([80, 70, 140], [170, 150, 220], n);
      }
      const i = (y * W + x) * 4;
      img.data[i] = col[0]!; img.data[i + 1] = col[1]!; img.data[i + 2] = col[2]!; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

export function Orbit3D(props: LabViewProps<OrbitParams, OrbitState>) {
  const { engine } = props;

  const build = ({ scene, camera, controls }: ThreeContext) => {
    scene.background = new Color('#050b1d');
    scene.add(new AmbientLight(0xffffff, 0.35));
    const sun = new DirectionalLight(0xffffff, 2.2);
    sun.position.set(5, 3, 4);
    scene.add(sun);

    // Star field on a large sphere around the scene.
    const starGeo = new BufferGeometry();
    const N = 1500, pos = new Float32Array(N * 3);
    const rnd = makeNoise(11);
    for (let i = 0; i < N; i++) {
      const u = rnd(i * 0.37, 1.3) * 2 - 1 + (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.5;
      const th = (i * 2.399963) % (Math.PI * 2);
      const z = Math.max(-1, Math.min(1, u));
      const r = Math.sqrt(1 - z * z);
      pos[i * 3] = r * Math.cos(th); pos[i * 3 + 1] = z; pos[i * 3 + 2] = r * Math.sin(th);
    }
    starGeo.setAttribute('position', new BufferAttribute(pos, 3));
    const stars = new Points(starGeo, new PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.8 }));
    scene.add(stars);

    const planet = new Mesh(new SphereGeometry(1, 64, 48), new MeshStandardMaterial({ roughness: 0.9 }));
    const glow = new Mesh(new SphereGeometry(1.04, 48, 32), new MeshBasicMaterial({ color: 0x6fb3ff, transparent: true, opacity: 0.12 }));
    scene.add(planet, glow);
    const accent = cssColor('--accent', '#e0115f');
    const sat = new Mesh(new SphereGeometry(1, 20, 16), new MeshBasicMaterial({ color: accent }));
    scene.add(sat);
    const orbitLine = new DynamicLine(721, new LineDashedMaterial({ color: 0xffffff, dashSize: 0.05, gapSize: 0.04, transparent: true, opacity: 0.55 }));
    const trail = new DynamicLine(4096, new LineBasicMaterial({ color: accent }));
    scene.add(orbitLine.line, trail.line);
    const runGroup = new Group();
    scene.add(runGroup);

    let lastParams: OrbitParams | null = null;
    let lastRuns: unknown = null;
    let lastBody: CentralBody | null = null;
    let unitM = 1; // metres per scene unit (planet radius)
    let viewR = 4;
    let fitted = false;

    // Model plane (x, y) → scene plane (x, 0, −y), so the orbit lies flat and the camera looks from above at an angle.
    const toScene = (x: number, y: number, out: { set(a: number, b: number, c: number): unknown }) => out.set(x / unitM, 0, -y / unitM);

    const rebuildForParams = (p: OrbitParams) => {
      unitM = p.R * 1000;
      if (p.body !== lastBody) {
        const mat = planet.material as MeshStandardMaterial;
        mat.map?.dispose();
        mat.map = planetTexture(p.body);
        mat.emissive = p.body === 'sun' ? new Color(0xffaa33) : new Color(0x000000);
        mat.emissiveIntensity = p.body === 'sun' ? 0.9 : 0;
        mat.emissiveMap = p.body === 'sun' ? mat.map : null;
        mat.needsUpdate = true;
        (glow.material as MeshBasicMaterial).color = new Color(p.body === 'mars' ? 0xffa070 : p.body === 'sun' ? 0xffcc66 : p.body === 'moon' ? 0x999999 : 0x6fb3ff);
        glow.visible = p.body !== 'moon';
        lastBody = p.body;
      }
      const el = initialElements(p);
      const r0 = p.r0 * 1000;
      const far = el.ra ?? r0 * 3;
      const maxR = Math.max(r0, Math.min(far, r0 * 12));
      const pts = p.showPrediction ? conicPoints(el, maxR * 1.05, 720) : [];
      orbitLine.set(pts.length, (i, out) => toScene(pts[i]![0], pts[i]![1], out));
      const prevView = viewR;
      viewR = Math.max(2.2, (maxR / unitM) * 1.25);
      const d = orbitLine.line.material as LineDashedMaterial;
      d.dashSize = viewR * 0.02; d.gapSize = viewR * 0.015;
      sat.scale.setScalar(Math.max(viewR * 0.012, 0.03));
      stars.scale.setScalar(viewR * 40);
      if (!fitted || Math.abs(viewR - prevView) / prevView > 0.4) {
        controls.target.set(0, 0, 0);
        const dist = viewR * 2.1;
        camera.position.set(dist * 0.15, dist * 0.62, dist * 0.78);
        camera.near = Math.max(0.001, viewR / 2000);
        camera.far = viewR * 200;
        camera.updateProjectionMatrix();
        controls.maxDistance = viewR * 12;
        controls.minDistance = 1.3;
        fitted = true;
      }
    };

    const rebuildRuns = () => {
      for (const ch of [...runGroup.children]) { runGroup.remove(ch); (ch as Mesh).geometry?.dispose(); }
      for (const run of engine.runs) {
        const xs = run.data.x, ys = run.data.y;
        if (!xs || !ys || xs.length < 2) continue;
        const l = new DynamicLine(Math.min(xs.length, 4096), new LineBasicMaterial({ color: cssColor(runColor(run.id)), transparent: true, opacity: 0.75 }));
        l.set(xs.length, (i, out) => toScene(xs[i]! * 1000, ys[i]! * 1000, out)); // series in km
        runGroup.add(l.line);
      }
    };

    return {
      update: () => {
        const p = engine.params, s = engine.state;
        if (p !== lastParams) { rebuildForParams(p); lastParams = p; }
        if (engine.runs !== lastRuns) { rebuildRuns(); lastRuns = engine.runs; }
        planet.rotation.y = (s.t / 86164) * Math.PI * 2;
        toScene(s.y[0]!, s.y[1]!, sat.position);
        const xs = engine.recorder.get('x'), ys = engine.recorder.get('y');
        const n = xs.length;
        const start = Math.max(0, n - Math.round(p.trail));
        trail.set(n - start + 1, (i, out) => (start + i < n ? toScene(xs[start + i]! * 1000, ys[start + i]! * 1000, out) : toScene(s.y[0]!, s.y[1]!, out)));
      },
    };
  };

  return <ThreeStage build={build} deps={[engine]} label="Vista 3D de la órbita" fallback={<FallbackScene {...props} />} />;
}
