import React, { useEffect, useRef } from 'react';
import { STREET_SPRITES } from '../engine/streetSpriteData';
import { spriteForCell } from './StreetSpriteMap';

/**
 * Fresh board: Blender sprite streets on the real Toledo road network,
 * empty sidewalk sections where buildings will go. Nothing else.
 * Drag to move the board, pinch or scroll to zoom.
 */
const TILE_M = 20;

export const StreetBoard: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef({ cx: 0, cy: 0, tilePx: 150 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const images = new Map<string, HTMLImageElement>();
    for (const [name, src] of Object.entries(STREET_SPRITES)) {
      const img = new Image();
      img.src = src;
      images.set(name, img);
    }
    viewRef.current.tilePx = Math.max(90, window.innerWidth / 3.1);

    let raf = 0;
    const draw = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const { cx, cy, tilePx } = viewRef.current;
      const pxPerM = tilePx / TILE_M;
      ctx.fillStyle = '#b7ae94';
      ctx.fillRect(0, 0, w, h);
      const ci0 = Math.floor((cx - w / 2 / pxPerM) / TILE_M) - 1;
      const ci1 = Math.ceil((cx + w / 2 / pxPerM) / TILE_M) + 1;
      const cj0 = Math.floor((cy - h / 2 / pxPerM) / TILE_M) - 1;
      const cj1 = Math.ceil((cy + h / 2 / pxPerM) / TILE_M) + 1;
      for (let cj = cj1; cj >= cj0; cj--) {
        for (let ci = ci0; ci <= ci1; ci++) {
          const img = images.get(spriteForCell(ci, cj));
          if (!img || !img.complete) continue;
          const sx = w / 2 + (ci * TILE_M - cx) * pxPerM - tilePx / 2;
          const sy = h / 2 - (cj * TILE_M - cy) * pxPerM - tilePx / 2;
          ctx.drawImage(img, sx, sy, tilePx + 1, tilePx + 1);
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    const pointers = new Map<number, { x: number; y: number }>();
    let pinchDist = 0;
    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const view = viewRef.current;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDist > 0) {
          view.tilePx = Math.min(420, Math.max(36, view.tilePx * (dist / pinchDist)));
        }
        pinchDist = dist;
      } else {
        const pxPerM = view.tilePx / TILE_M;
        view.cx -= dx / pxPerM;
        view.cy += dy / pxPerM;
      }
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinchDist = 0;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const view = viewRef.current;
      view.tilePx = Math.min(420, Math.max(36, view.tilePx * (e.deltaY < 0 ? 1.12 : 0.89)));
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, []);

  return (
    <div className="fixed inset-0 bg-[#b7ae94]">
      <canvas
        ref={canvasRef}
        className="fixed inset-0 w-full h-full touch-none cursor-grab active:cursor-grabbing"
        aria-label="Street board: drag to move, pinch to zoom"
      />
      <div className="fixed bottom-2 left-2 bg-black/60 text-white/90 text-[10px] px-2 py-0.5 pointer-events-none">
        OpenStreetMap · BUILD v2026.12.12.12
      </div>
    </div>
  );
};
