import { useCanvas2D } from '../../rendering/canvas2d/useCanvas';
import { cssVar } from '../../rendering/theme';

/** Procedural preview drawn from the real model (no static images). */
export function ThumbnailCanvas({ draw, className = '', label }: { draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; className?: string; label: string }) {
  const { canvasRef } = useCanvas2D(({ ctx, width, height }) => {
    ctx.fillStyle = cssVar('--scene-bg');
    ctx.fillRect(0, 0, width, height);
    // subtle grid
    ctx.strokeStyle = cssVar('--scene-grid');
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0.5; x < width; x += 24) { ctx.moveTo(x, 0); ctx.lineTo(x, height); }
    for (let y = 0.5; y < height; y += 24) { ctx.moveTo(0, y); ctx.lineTo(width, y); }
    ctx.stroke();
    draw(ctx, width, height);
  });
  return <canvas ref={canvasRef} className={`thumb ${className}`} role="img" aria-label={label} />;
}
