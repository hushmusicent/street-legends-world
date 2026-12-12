import type { Direction } from '../types/game';

/**
 * Original 16-bit chibi pixel hero ("HUSH") renderer.
 * All artwork is generated procedurally inside the app on a 24x32 pixel grid
 * and upscaled 2x -> 48x64 px on screen with crisp nearest-neighbor pixels.
 *
 * Palette and proportions inspired by classic 16-bit town sprites (big expressive head,
 * visible jacket/torso, swinging arms and boots, soft foot shadow) — 100% original art.
 */

export const HERO_LOGICAL_WIDTH = 48;
export const HERO_LOGICAL_HEIGHT = 64;
export const HERO_DISPLAY_WIDTH = 88;
export const HERO_DISPLAY_HEIGHT = 116;

const PALETTE: Record<string, string> = {
  '.': 'transparent',
  O: '#14141c', // dark pixel outline
  H: '#17120e', // dark brown hair
  h: '#2c2118', // hair highlight
  C: '#d63939', // red street cap / headband
  c: '#f56c5d', // cap highlight
  S: '#9c643f', // skin tone
  s: '#7d4f30', // skin shadow
  E: '#141824', // eyes
  W: '#ffffff', // eye shine / shirt trim
  J: '#191b20', // bright cobalt street jacket
  j: '#0d0e12', // jacket shade
  T: '#23262e', // white undershirt
  P: '#26355e', // dark slate pants
  p: '#1e2436', // pants shadow
  B: '#111318', // amber street boots
  b: '#000000', // boot sole
};

function drawRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colorKey: string
) {
  const color = PALETTE[colorKey] ?? colorKey;
  if (color === 'transparent') return;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, colorKey: string) {
  drawRect(ctx, x, y, 1, 1, colorKey);
}

/**
 * Draws the hero onto a 24x32 logical canvas context.
 * @param stepPhase 0 = idle, 1 = left stride, 2 = right stride
 */
export function drawHeroSprite(
  ctx: CanvasRenderingContext2D,
  facing: Direction,
  stepPhase: 0 | 1 | 2,
  isRunning: boolean
) {
  // 32-bit sprite: drawn on a 24x32 grid, rendered at 2x with smoothing
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.clearRect(0, 0, 24, 32);

  // Soft shadow under feet
  ctx.fillStyle = 'rgba(8, 12, 24, 0.42)';
  ctx.fillRect(6, 28, 12, 3);
  ctx.fillStyle = 'rgba(8, 12, 24, 0.25)';
  ctx.fillRect(5, 29, 14, 1);

  // Subtle vertical bounce on stride + forward lean when running
  const bobY = stepPhase === 0 ? 0 : -1;
  const leanX = isRunning && facing === 'right' ? 1 : isRunning && facing === 'left' ? -1 : 0;

  const ox = leanX;
  const oy = bobY;

  if (facing === 'down' || facing === 'up') {
    const isUp = facing === 'up';
    const leftLegY = stepPhase === 1 ? 24 : stepPhase === 2 ? 26 : 25;
    const rightLegY = stepPhase === 2 ? 24 : stepPhase === 1 ? 26 : 25;
    const leftArmY = stepPhase === 2 ? 16 : stepPhase === 1 ? 18 : 17;
    const rightArmY = stepPhase === 1 ? 16 : stepPhase === 2 ? 18 : 17;

    // --- LEGS & BOOTS ---
    // Left leg
    drawRect(ctx, 8, 22 + oy, 3, 4, 'O');
    drawRect(ctx, 9, 22 + oy, 2, 3, 'P');
    drawRect(ctx, 8, leftLegY + oy, 3, 3, 'O');
    drawRect(ctx, 8, leftLegY + oy, 3, 2, 'B');
    drawRect(ctx, 8, leftLegY + 2 + oy, 3, 1, 'b');

    // Right leg
    drawRect(ctx, 13, 22 + oy, 3, 4, 'O');
    drawRect(ctx, 13, 22 + oy, 2, 3, 'p');
    drawRect(ctx, 13, rightLegY + oy, 3, 3, 'O');
    drawRect(ctx, 13, rightLegY + oy, 3, 2, 'B');
    drawRect(ctx, 13, rightLegY + 2 + oy, 3, 1, 'b');

    // --- TORSO / JACKET ---
    drawRect(ctx, 7, 15 + oy, 10, 8, 'O');
    drawRect(ctx, 8, 16 + oy, 8, 6, 'J');
    drawRect(ctx, 8, 20 + oy, 8, 2, 'j');
    if (!isUp) {
      // White T-shirt stripe & jacket collar
      drawRect(ctx, 11, 16 + oy, 2, 5, 'T');
      px(ctx, 10, 16 + oy, 'W');
      px(ctx, 13, 16 + oy, 'W');
    } else {
      // Backpack / jacket back seam
      drawRect(ctx, 9, 16 + oy, 6, 4, 'j');
      drawRect(ctx, 10, 17 + oy, 4, 2, 'J');
    }

    // --- ARMS ---
    // Left arm
    drawRect(ctx, 5, leftArmY + oy, 3, 5, 'O');
    drawRect(ctx, 6, leftArmY + oy, 2, 3, 'J');
    drawRect(ctx, 6, leftArmY + 3 + oy, 2, 2, 'S');
    // Right arm
    drawRect(ctx, 16, rightArmY + oy, 3, 5, 'O');
    drawRect(ctx, 16, rightArmY + oy, 2, 3, 'J');
    drawRect(ctx, 16, rightArmY + 3 + oy, 2, 2, 'S');

    // --- CHIBI HEAD ---
    // Outer head outline
    drawRect(ctx, 6, 3 + oy, 12, 13, 'O');
    drawRect(ctx, 5, 5 + oy, 14, 9, 'O');

    // Hair / Cap base
    drawRect(ctx, 7, 3 + oy, 10, 4, 'C');
    drawRect(ctx, 8, 3 + oy, 7, 2, 'c');
    drawRect(ctx, 6, 6 + oy, 12, 2, 'H');

    if (isUp) {
      // Back of head: full hair + cap strap
      drawRect(ctx, 6, 7 + oy, 12, 7, 'H');
      drawRect(ctx, 8, 8 + oy, 8, 2, 'h');
      drawRect(ctx, 9, 6 + oy, 6, 1, 'C');
      // Neck
      drawRect(ctx, 10, 14 + oy, 4, 2, 's');
    } else {
      // Cap visor shadow & front bangs
      drawRect(ctx, 7, 6 + oy, 10, 2, 'C');
      drawRect(ctx, 8, 7 + oy, 8, 1, 'H');
      px(ctx, 7, 8 + oy, 'H');
      px(ctx, 16, 8 + oy, 'H');

      // Face
      drawRect(ctx, 7, 8 + oy, 10, 6, 'S');
      drawRect(ctx, 7, 13 + oy, 10, 1, 's');

      // White glasses + goatee (Hush)
      drawRect(ctx, 7, 9 + oy, 10, 1, 'W');
      drawRect(ctx, 8, 10 + oy, 3, 3, 'W');
      drawRect(ctx, 13, 10 + oy, 3, 3, 'W');
      drawRect(ctx, 9, 11 + oy, 1, 1, 'E');
      drawRect(ctx, 14, 11 + oy, 1, 1, 'E');
      drawRect(ctx, 10, 13 + oy, 4, 2, 'O');

      // Ears
      px(ctx, 6, 10 + oy, 's');
      px(ctx, 17, 10 + oy, 's');
    }
  } else {
    // SIDE PROFILE: LEFT OR RIGHT
    const isLeft = facing === 'left';
    const flip = (x: number, w = 1) => (isLeft ? 24 - x - w : x);

    const strideBack = stepPhase === 1 ? -2 : stepPhase === 2 ? 2 : 0;
    const strideFront = stepPhase === 1 ? 2 : stepPhase === 2 ? -2 : 0;

    // Back leg
    drawRect(ctx, flip(10 + ox + strideBack, 3), 22 + oy, 3, 4, 'p');
    drawRect(ctx, flip(10 + ox + strideBack, 4), 25 + oy, 4, 3, 'b');

    // Front leg
    drawRect(ctx, flip(10 + ox + strideFront, 3), 22 + oy, 3, 4, 'P');
    drawRect(ctx, flip(10 + ox + strideFront, 4), 25 + oy, 4, 2, 'B');
    drawRect(ctx, flip(10 + ox + strideFront, 4), 27 + oy, 4, 1, 'b');

    // Back arm (visible only in stride)
    if (stepPhase !== 0) {
      drawRect(ctx, flip(10 + ox - strideFront, 2), 17 + oy, 2, 4, 'j');
    }

    // Torso
    drawRect(ctx, flip(8 + ox, 8), 15 + oy, 8, 8, 'O');
    drawRect(ctx, flip(9 + ox, 6), 16 + oy, 6, 6, 'J');
    drawRect(ctx, flip(13 + ox, 2), 16 + oy, 2, 5, 'T');
    drawRect(ctx, flip(9 + ox, 6), 20 + oy, 6, 2, 'j');

    // Front swinging arm
    const armShift = stepPhase === 1 ? 2 : stepPhase === 2 ? -2 : 0;
    drawRect(ctx, flip(10 + ox + armShift, 3), 16 + oy, 3, 5, 'O');
    drawRect(ctx, flip(10 + ox + armShift, 2), 17 + oy, 2, 3, 'J');
    drawRect(ctx, flip(10 + ox + armShift, 2), 20 + oy, 2, 1, 'S');

    // Head outline
    drawRect(ctx, flip(6 + ox, 12), 3 + oy, 12, 13, 'O');
    drawRect(ctx, flip(5 + ox, 13), 5 + oy, 13, 9, 'O');

    // Cap & visor pointing in facing direction
    drawRect(ctx, flip(7 + ox, 10), 3 + oy, 10, 4, 'C');
    drawRect(ctx, flip(8 + ox, 8), 3 + oy, 8, 2, 'c');
    drawRect(ctx, flip(13 + ox, 6), 6 + oy, 6, 2, 'C'); // visor brim!

    // Side hair
    drawRect(ctx, flip(6 + ox, 5), 6 + oy, 5, 7, 'H');
    drawRect(ctx, flip(7 + ox, 3), 7 + oy, 3, 3, 'h');

    // Profile face
    drawRect(ctx, flip(11 + ox, 6), 8 + oy, 6, 6, 'S');
    drawRect(ctx, flip(11 + ox, 6), 13 + oy, 6, 1, 's');

    // Profile eye
    drawRect(ctx, flip(14 + ox, 2), 10 + oy, 2, 3, 'E');
    px(ctx, flip(14 + ox, 1), 10 + oy, 'W');

    // Ear
    px(ctx, flip(10 + ox, 1), 10 + oy, 's');
  }
}
