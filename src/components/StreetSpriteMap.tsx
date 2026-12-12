import React, { useEffect, useRef } from 'react';
import type { Coordinates } from '../types/game';
import { STREET_SPRITES, TOLEDO_ROADS } from '../engine/streetSpriteData';
import { chunkOffsetMeters } from './BlenderChunk';

/**
 * Streets built from Blender-designed sprites, laid on the exact real
 * OpenStreetMap road network (downtown Toledo chunk). Each 20m grid cell
 * is classified by which edges a real road crosses, then the matching
 * sprite (straight / corner / T / intersection / sidewalk) is drawn.
 */
const TILE_M = 20;

type Exits = { n: boolean; e: boolean; s: boolean; w: boolean };

function segIntersectsRect(
  x1: number, y1: number, x2: number, y2: number,
  rx1: number, ry1: number, rx2: number, ry2: number
): boolean {
  // segment vs AABB (Liang-Barsky)
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - rx1, rx2 - x1, y1 - ry1, ry2 - y1];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
  }
  return true;
}

const cellCache = new Map<string, string>();

export function spriteForCell(ci: number, cj: number): string {
  const key = `${ci},${cj}`;
  const cached = cellCache.get(key);
  if (cached) return cached;
  const cx = ci * TILE_M;
  const cy = cj * TILE_M;
  const half = TILE_M / 2;
  const exits: Exits = { n: false, e: false, s: false, w: false };
  let anyRoad = false;
  for (const line of TOLEDO_ROADS) {
    for (let i = 0; i < line.length - 1; i++) {
      const [x1, y1] = line[i];
      const [x2, y2] = line[i + 1];
      if (!segIntersectsRect(x1, y1, x2, y2, cx - half, cy - half, cx + half, cy + half)) continue;
      anyRoad = true;
      // road crossing each cell edge (band around the edge)
      if (segIntersectsRect(x1, y1, x2, y2, cx - 7, cy + half - 2, cx + 7, cy + half + 2)) exits.n = true;
      if (segIntersectsRect(x1, y1, x2, y2, cx - 7, cy - half - 2, cx + 7, cy - half + 2)) exits.s = true;
      if (segIntersectsRect(x1, y1, x2, y2, cx + half - 2, cy - 7, cx + half + 2, cy + 7)) exits.e = true;
      if (segIntersectsRect(x1, y1, x2, y2, cx - half - 2, cy - 7, cx - half + 2, cy + 7)) exits.w = true;
    }
  }
  const count = [exits.n, exits.e, exits.s, exits.w].filter(Boolean).length;
  let name = 'sidewalk';
  if (anyRoad) {
    if (count >= 4) name = 'intersection';
    else if (count === 3) name = exits.n && exits.e && exits.w ? 't-north' : exits.s && exits.e && exits.w ? 't-south' : 'intersection';
    else if (exits.e && exits.w) name = 'straight-h';
    else if (exits.n && exits.s) name = 'straight-v';
    else if (exits.n && exits.e) name = 'corner-ne';
    else if (exits.n && exits.w) name = 'corner-nw';
    else if (exits.s && exits.e) name = 'corner-se';
    else if (exits.s && exits.w) name = 'corner-sw';
    else if (exits.e || exits.w) name = 'straight-h';
    else name = 'straight-v';
  }
  cellCache.set(key, name);
  return name;
}

interface Props {
  posRef: React.MutableRefObject<Coordinates>;
}

export const StreetSpriteMap: React.FC<Props> = ({ posRef }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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
    let raf = 0;
    const tick = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const off = chunkOffsetMeters(posRef.current);
      const tilePx = w / 3.1; // ~62m across, GTA 1 close
      const pxPerM = tilePx / TILE_M;
      ctx.fillStyle = '#8f97a3';
      ctx.fillRect(0, 0, w, h);
      const ci0 = Math.floor((off.x - w / 2 / pxPerM) / TILE_M) - 1;
      const ci1 = Math.ceil((off.x + w / 2 / pxPerM) / TILE_M) + 1;
      const cj0 = Math.floor((off.y - h / 2 / pxPerM) / TILE_M) - 1;
      const cj1 = Math.ceil((off.y + h / 2 / pxPerM) / TILE_M) + 1;
      for (let cj = cj1; cj >= cj0; cj--) {
        for (let ci = ci0; ci <= ci1; ci++) {
          const img = images.get(spriteForCell(ci, cj));
          if (!img || !img.complete) continue;
          const sx = w / 2 + (ci * TILE_M - off.x) * pxPerM - tilePx / 2;
          const sy = h / 2 - (cj * TILE_M - off.y) * pxPerM - tilePx / 2;
          ctx.drawImage(img, sx, sy, tilePx + 1, tilePx + 1);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [posRef]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-[7] pointer-events-none w-full h-full"
      aria-label="Blender sprite streets on real Toledo map"
    />
  );
};
