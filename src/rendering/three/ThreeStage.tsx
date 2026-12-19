import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Mesh, PerspectiveCamera, Scene, WebGLRenderer, type Material, type Object3D } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useStore } from '../../app/engine-hooks';
import { resolvedTheme, settingsStore } from '../../persistence/app-state';

export interface ThreeContext {
  scene: Scene;
  camera: PerspectiveCamera;
  controls: OrbitControls;
  renderer: WebGLRenderer;
  host: HTMLElement;
}

export interface ThreeScene {
  /** Called every animation frame before rendering. */
  update: () => void;
  dispose?: () => void;
}

let webglChecked: boolean | null = null;
export function webglAvailable(): boolean {
  if (webglChecked !== null) return webglChecked;
  try {
    if (typeof window === 'undefined' || typeof WebGLRenderingContext === 'undefined') return (webglChecked = false);
    const c = document.createElement('canvas');
    webglChecked = !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    webglChecked = false;
  }
  return webglChecked;
}

function disposeTree(root: Object3D): void {
  root.traverse((o) => {
    if (o instanceof Mesh || 'geometry' in o) {
      const m = o as unknown as { geometry?: { dispose(): void }; material?: Material | Material[] };
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v && typeof v === 'object' && 'isTexture' in v) (v as { dispose(): void }).dispose();
        mat.dispose();
      }
    }
  });
}

/**
 * Hosts a three.js scene with orbit controls. `build` is called once per mount
 * (and again when the theme changes). Falls back to `fallback` without WebGL.
 */
export function ThreeStage({ build, fallback, label, deps = [] }: { build: (ctx: ThreeContext) => ThreeScene; fallback: ReactNode; label: string; deps?: unknown[] }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(() => !webglAvailable());
  const settings = useStore(settingsStore);
  const theme = resolvedTheme(settings);
  const quality = settings.quality;

  useEffect(() => {
    if (failed) return;
    const host = hostRef.current;
    if (!host) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: quality === 'high', powerPreference: 'high-performance' });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(quality === 'low' ? 1 : Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = quality === 'high';
    renderer.domElement.className = 'scene__canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(45, 1, 0.1, 1e5);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    const api = build({ scene, camera, controls, renderer, host });

    const resize = () => {
      const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(host);

    let raf = 0;
    const loop = () => {
      api.update();
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      api.dispose?.();
      controls.dispose();
      disposeTree(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed, theme, quality, ...deps]);

  if (failed) {
    return (
      <>
        {fallback}
        <p className="scene-note" role="note">Este equipo no tiene WebGL: se muestra la vista 2D.</p>
      </>
    );
  }
  return (
    <div ref={hostRef} className="scene scene--3d" role="img" aria-label={label}>
      <p className="scene-hint">Arrastra para girar · rueda para acercar · clic derecho para desplazar</p>
    </div>
  );
}
