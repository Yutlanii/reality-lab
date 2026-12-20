/**
 * Shared pieces for the mechanics 3D views: lights, floor with a grid, a camera
 * framing helper and arrows that keep a readable size. All colours come from the
 * theme (CSS variables), so light and dark themes work in 3D too.
 */
import {
  AmbientLight, ArrowHelper, Color, DirectionalLight, GridHelper, HemisphereLight, LineBasicMaterial, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Vector3, type PerspectiveCamera, type Scene,
} from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { cssColor } from './helpers';

export interface Studio {
  floor: Mesh;
  grid: GridHelper;
  /** Resize the floor and its grid to cover a square of side `size` centred at (cx, cz). */
  setFloor: (size: number, step: number, cx?: number, cz?: number, y?: number) => void;
}

/** Background, soft lights with a shadow-casting sun, and a floor with a grid. */
export function setupStudio(scene: Scene, opts: { floorColor?: string } = {}): Studio {
  const bg = cssColor('--scene-bg', '#fbfcfe');
  scene.background = bg;
  scene.add(new HemisphereLight(0xffffff, cssColor('--scene-ground', '#e9edf5'), 1.5));
  scene.add(new AmbientLight(0xffffff, 0.3));
  const sun = new DirectionalLight(0xffffff, 1.5);
  sun.position.set(4, 9, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun, sun.target);

  const floor = new Mesh(new PlaneGeometry(1, 1), new MeshStandardMaterial({ color: cssColor(opts.floorColor ?? '--scene-ground', '#e9edf5'), roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  let grid = new GridHelper(1, 1);
  scene.add(grid);

  const setFloor = (size: number, step: number, cx = 0, cz = 0, y = 0) => {
    floor.scale.set(size * 3, size * 3, 1);
    floor.position.set(cx, y - 0.001 * size, cz);
    scene.remove(grid);
    grid.geometry.dispose();
    (grid.material as LineBasicMaterial).dispose();
    const divisions = Math.max(2, Math.min(200, Math.round(size / step)));
    grid = new GridHelper(divisions * step, divisions, cssColor('--line-3', '#c5cbd8'), cssColor('--line-2', '#dde2eb'));
    const gm = grid.material as LineBasicMaterial;
    gm.transparent = true;
    gm.opacity = 0.6;
    grid.position.set(cx, y, cz);
    scene.add(grid);
    sun.position.set(cx + size * 0.4, y + size * 0.9, cz + size * 0.6);
    sun.target.position.set(cx, y, cz);
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -size;
    cam.right = cam.top = size;
    cam.near = 0.01 * size;
    cam.far = size * 4;
    cam.updateProjectionMatrix();
    studio.grid = grid;
  };
  const studio: Studio = { floor, grid, setFloor };
  return studio;
}

/** Point the camera at `target` from a 3/4 view at distance `dist` (and keep the controls in range). */
export function frameCamera(camera: PerspectiveCamera, controls: OrbitControls, target: Vector3, dist: number, dir = new Vector3(0.55, 0.42, 1)): void {
  controls.target.copy(target);
  camera.position.copy(target).addScaledVector(dir.normalize(), dist);
  camera.near = dist / 500;
  camera.far = dist * 60;
  camera.updateProjectionMatrix();
  controls.minDistance = dist * 0.08;
  controls.maxDistance = dist * 8;
}

/** An arrow whose colour comes from a CSS variable; `update` sets origin, direction and length (hidden when tiny). */
export class ThemedArrow {
  readonly arrow: ArrowHelper;
  constructor(colorVar: string, fallback = '#888888') {
    this.arrow = new ArrowHelper(new Vector3(1, 0, 0), new Vector3(), 1, cssColor(colorVar, fallback).getHex());
    (this.arrow.cone.material as MeshBasicMaterial).depthTest = false;
    (this.arrow.line.material as LineBasicMaterial).depthTest = false;
    this.arrow.renderOrder = 10;
  }
  update(origin: Vector3, vec: Vector3, length: number, head: number): void {
    if (!(length > head * 0.6) || vec.lengthSq() === 0) { this.arrow.visible = false; return; }
    this.arrow.visible = true;
    this.arrow.position.copy(origin);
    this.arrow.setDirection(vec.clone().normalize());
    this.arrow.setLength(length, head, head * 0.55);
  }
}

/** Standard material coloured from a CSS variable. */
export function themedMaterial(colorVar: string, fallback: string, extra: { roughness?: number; metalness?: number; opacity?: number } = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: cssColor(colorVar, fallback), roughness: extra.roughness ?? 0.6, metalness: extra.metalness ?? 0 });
  if (extra.opacity !== undefined) { m.transparent = true; m.opacity = extra.opacity; }
  return m;
}

/** Mix a theme colour with white (t = 0 → colour, 1 → white), for lighter surfaces. */
export function lighten(colorVar: string, fallback: string, t: number): Color {
  return cssColor(colorVar, fallback).lerp(new Color(0xffffff), t);
}
