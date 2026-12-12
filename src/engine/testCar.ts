import type { Coordinates } from '../types/game';

export interface TestCarState {
  position: Coordinates;
  heading: number; // radians, 0 = north, clockwise
  speed: number; // m/s, negative = reverse
  occupied: boolean;
}

/** Draws the red test car, top-down tilted style, centered at (x, y). */
export function drawTestCar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  heading: number,
  occupied: boolean,
  scale = 1
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.scale(scale, scale);
  // shadow
  ctx.fillStyle = 'rgba(8,12,20,0.38)';
  ctx.fillRect(-19, -30, 40, 66);
  // wheels
  ctx.fillStyle = '#101216';
  for (const sx of [-1, 1]) {
    ctx.fillRect(sx * 17 - 4, -24, 8, 15);
    ctx.fillRect(sx * 17 - 4, 12, 8, 15);
  }
  // body (front = -y)
  ctx.fillStyle = '#8f1616';
  ctx.fillRect(-18, -34, 36, 68);
  ctx.fillStyle = '#d82626';
  ctx.fillRect(-16, -33, 32, 66);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(-16, -33, 10, 66);
  // hood + trunk lines
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(-16, -20, 32, 2);
  ctx.fillRect(-16, 22, 32, 2);
  // cabin glass
  ctx.fillStyle = '#16283e';
  ctx.fillRect(-14, -17, 28, 34);
  ctx.fillStyle = '#2c4a6e';
  ctx.fillRect(-14, -17, 28, 8);
  ctx.fillRect(-14, 10, 28, 7);
  // roof
  ctx.fillStyle = '#c81f1f';
  ctx.fillRect(-13, -8, 26, 19);
  ctx.fillStyle = '#e8e8e8';
  ctx.fillRect(-3, -33, 6, 13); // white racing stripe on hood
  ctx.fillRect(-3, -8, 6, 19);
  ctx.fillRect(-3, 23, 6, 10);
  // headlights / taillights
  ctx.fillStyle = '#ffe9a3';
  ctx.fillRect(-15, -35, 9, 4);
  ctx.fillRect(6, -35, 9, 4);
  ctx.fillStyle = '#7f1d1d';
  ctx.fillRect(-15, 31, 9, 4);
  ctx.fillRect(6, 31, 9, 4);
  if (occupied) {
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.strokeRect(-20, -36, 40, 72);
  }
  ctx.restore();
}
