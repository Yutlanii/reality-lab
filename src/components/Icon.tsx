/** Reality Lab icon set: hand-made 24×24 stroke icons (no third-party assets). */
const PATHS: Record<string, string> = {
  play: 'M8 5.5v13l10.5-6.5z',
  calculator: 'M6 3.5h12v17H6zM8.5 6.5h7v3h-7zM9 13h.01M12 13h.01M15 13h.01M9 16.5h.01M12 16.5h.01M15 16.5h.01',
  users: 'M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11zM3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M16 11.2a2.8 2.8 0 1 0 0-5.6M17.5 14.6c1.8.5 2.9 2.1 3.2 4.9',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c.8-3.9 3.7-6 7.5-6s6.7 2.1 7.5 6',
  cube: 'M12 3.5l8 4.5v8l-8 4.5-8-4.5V8zM4 8l8 4.5L20 8M12 12.5v8',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.8v.6M12 17h.01',
  sparkle: 'M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8zM18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z',
  arrowRight: 'M5 12h14M13.5 6.5L19 12l-5.5 5.5',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9.5h-13z',
  palette: 'M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.1-1.6-1.1-2.8 0-1 .8-1.6 1.8-1.6H17a3.5 3.5 0 0 0 3.5-3.5c0-4.3-3.8-7.4-8.5-7.4zM7.5 12h.01M9.5 8h.01M14.5 8h.01',
  menu: 'M4 7h16M4 12h16M4 17h16',
  sliders: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  share: 'M16 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM16 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM10.2 13.2l3.6 2.1M13.8 6.7l-3.6 2.1',
  pause: 'M8 5h3v14H8zM13 5h3v14h-3z',
  step: 'M6 5.5v13l8.5-6.5zM17 5h2v14h-2z',
  reset: 'M4.5 12a7.5 7.5 0 1 0 2.3-5.4M4.5 4.5v4h4',
  trash: 'M5 7h14M10 4h4M7 7l1 12h8l1-12',
  eraser: 'M4 17l9-9 6 6-5 5H8zM10 19h10',
  home: 'M4 11l8-6.5 8 6.5M6.5 9.5V19h11V9.5',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  folder: 'M3.5 6.5h6l2 2h9v10.5h-17z',
  chart: 'M4 19h16M6 15l4-5 3 3 5-7',
  table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
  download: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14',
  upload: 'M12 15V4M7.5 8.5L12 4l4.5 4.5M5 19.5h14',
  star: 'M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7',
  settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8',
  sidebar: 'M4 5h16v14H4zM9.5 5v14',
  panelRight: 'M4 5h16v14H4zM14.5 5v14',
  panelBottom: 'M4 5h16v14H4zM4 14.5h16',
  chevronDown: 'M6.5 9.5L12 15l5.5-5.5',
  chevronRight: 'M9.5 6.5L15 12l-5.5 5.5',
  chevronLeft: 'M14.5 6.5L9 12l5.5 5.5',
  x: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  target: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6z',
  flask: 'M9.5 4h5M10.5 4v5.5L5 18.5A1.5 1.5 0 0 0 6.3 20.5h11.4a1.5 1.5 0 0 0 1.3-2L13.5 9.5V4M7.5 15h9',
  info: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 11v5M12 8v.5',
  warning: 'M12 4.5l8.5 15h-17zM12 10v4.5M12 17v.5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  checkCircle: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM8.5 12.2l2.4 2.4 4.7-4.9',
  bulb: 'M9.5 17.5h5M10 20.5h4M12 3.5a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3.5z',
  pin: 'M14.5 4l5.5 5.5-3 1-3.5 3.5.5 4-2 2-3.5-3.5L4 20l3.5-4.5L4 12l2-2 4 .5L13.5 7z',
  copy: 'M8 8h11v12H8zM5 16V4h11',
  edit: 'M5 19l1-4 10-10 3 3-10 10zM14 7l3 3',
  book: 'M5 4.5h6a2 2 0 0 1 2 2V20a2 2 0 0 0-2-2H5zM19 4.5h-6M19 4.5V18h-6',
  sigma: 'M17 5H7l5 7-5 7h10',
  cursor: 'M6 4l12 7-5.5 1.5L10 18z',
  probe: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  flip: 'M7 7h11l-3-3M17 17H6l3 3',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  moon: 'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z',
  keyboard: 'M3.5 6.5h17v11h-17zM7 10h.5M10 10h.5M13 10h.5M16.5 10h.5M7.5 14h9',
  speed: 'M4.5 16a7.5 7.5 0 1 1 15 0M12 16l4-5',
  layers: 'M12 4l8.5 4.5L12 13 3.5 8.5zM3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5',
  orbit: 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM3.5 12c0-2.5 3.8-4.5 8.5-4.5s8.5 2 8.5 4.5-3.8 4.5-8.5 4.5S3.5 14.5 3.5 12z',
  stopwatch: 'M12 8a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM12 11v3.5l2 1.5M10 3h4M12 3v3',
};

const FILLED = new Set(['play', 'pause', 'step']);

export function Icon({ name, size = 18, className = '' }: { name: keyof typeof PATHS | string; size?: number; className?: string }) {
  const d = PATHS[name] ?? PATHS.info!;
  const filled = FILLED.has(name);
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false"
      fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

/** Reality Lab mark: a trajectory arc crossing an orbit, with a probe dot. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="logo-mark">
      <rect x="0" y="0" width="32" height="32" rx="10" fill="var(--oxford)" />
      <path d="M6 24 Q 14 4 26 22" fill="none" stroke="#ffffff" strokeOpacity="0.45" strokeWidth="2" strokeLinecap="round" strokeDasharray="0.1 3.6" />
      <path d="M6 24 Q 11 10 17 9.6" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="18.4" cy="9.8" r="3.2" fill="var(--accent)" />
    </svg>
  );
}
