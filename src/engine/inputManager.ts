import type { GamepadStatus, InputVector } from '../types/game';

const STICK_DEADZONE = 0.18;
const STICK_RUN_THRESHOLD = 0.85;

/**
 * Unified Input Manager combining Keyboard (WASD/Arrows + Shift),
 * On-Screen Virtual Joystick, and Web Gamepad API (PlayStation DualShock 4 / DualSense).
 */
export class InputManager {
  private keys = new Set<string>();
  private prevKeys = new Set<string>();
  private joystick = { x: 0, y: 0, run: false };
  private touchActionQueued = false;
  private touchRunHeld = false;
  private prevGamepadButtons: boolean[] = [];
  private activeGamepadIndex: number | null = null;
  private onGamepadChange: (status: GamepadStatus, eventType?: 'connected' | 'disconnected') => void;

  constructor(
    onGamepadChange: (status: GamepadStatus, eventType?: 'connected' | 'disconnected') => void
  ) {
    this.onGamepadChange = onGamepadChange;
  }

  attach(): () => void {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      this.keys.add(e.code);
      if (
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)
      ) {
        e.preventDefault();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onBlur = () => {
      this.keys.clear();
    };

    const onGamepadConnected = (e: GamepadEvent) => {
      this.activeGamepadIndex = e.gamepad.index;
      this.prevGamepadButtons = e.gamepad.buttons.map((b) => b.pressed);
      this.onGamepadChange(
        { connected: true, id: e.gamepad.id, index: e.gamepad.index },
        'connected'
      );
    };

    const onGamepadDisconnected = (e: GamepadEvent) => {
      if (this.activeGamepadIndex === e.gamepad.index) {
        this.activeGamepadIndex = null;
        this.prevGamepadButtons = [];
        this.onGamepadChange({ connected: false, id: '', index: null }, 'disconnected');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('gamepadconnected', onGamepadConnected);
    window.addEventListener('gamepaddisconnected', onGamepadDisconnected);

    // Check if a gamepad was already connected before mount
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (pad && pad.connected) {
        this.activeGamepadIndex = pad.index;
        this.onGamepadChange({ connected: true, id: pad.id, index: pad.index });
        break;
      }
    }

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('gamepadconnected', onGamepadConnected);
      window.removeEventListener('gamepaddisconnected', onGamepadDisconnected);
    };
  }

  setJoystick(x: number, y: number, run: boolean) {
    this.joystick.x = x;
    this.joystick.y = y;
    this.joystick.run = run;
  }

  setTouchRun(held: boolean) {
    this.touchRunHeld = held;
  }

  triggerTouchConfirm() {
    this.touchActionQueued = true;
  }

  private isKeyJustPressed(code: string): boolean {
    return this.keys.has(code) && !this.prevKeys.has(code);
  }

  poll(dt: number): InputVector {
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;

    if (kx !== 0 && ky !== 0) {
      const inv = 1 / Math.SQRT2;
      kx *= inv;
      ky *= inv;
    }

    const keyRun = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    let confirmPressed =
      this.isKeyJustPressed('Space') ||
      this.isKeyJustPressed('Enter') ||
      this.touchActionQueued;
    this.touchActionQueued = false;

    let cancelPressed = this.isKeyJustPressed('Escape');
    let menuPressed = this.isKeyJustPressed('KeyM') || this.isKeyJustPressed('Tab');
    let worldMapPressed = false;
    let zoomInDelta =
      this.keys.has('Equal') || this.keys.has('NumpadAdd') ? dt * 2.2 : 0;
    let zoomOutDelta =
      this.keys.has('Minus') || this.keys.has('NumpadSubtract') ? dt * 2.2 : 0;

    // Poll Web Gamepad API (PlayStation DualShock 4 / DualSense standard mapping)
    let gx = 0;
    let gy = 0;
    let padRun = false;

    const gamepads = navigator.getGamepads?.() ?? [];
    let pad: Gamepad | null = null;
    if (this.activeGamepadIndex !== null && gamepads[this.activeGamepadIndex]) {
      pad = gamepads[this.activeGamepadIndex];
    } else {
      for (const candidate of gamepads) {
        if (candidate && candidate.connected) {
          pad = candidate;
          this.activeGamepadIndex = candidate.index;
          this.onGamepadChange(
            { connected: true, id: candidate.id, index: candidate.index },
            'connected'
          );
          break;
        }
      }
    }

    if (pad) {
      // Left Stick axes[0], axes[1] with 0.18 radial deadzone
      const rawX = pad.axes[0] ?? 0;
      const rawY = pad.axes[1] ?? 0;
      const mag = Math.hypot(rawX, rawY);

      if (mag > STICK_DEADZONE) {
        const clampedMag = Math.min(1, (mag - STICK_DEADZONE) / (1 - STICK_DEADZONE));
        gx = (rawX / mag) * clampedMag;
        gy = (rawY / mag) * clampedMag;
        if (mag >= STICK_RUN_THRESHOLD) {
          padRun = true;
        }
      }

      // D-pad buttons[12..15]: Up, Down, Left, Right
      const dUp = pad.buttons[12]?.pressed ?? false;
      const dDown = pad.buttons[13]?.pressed ?? false;
      const dLeft = pad.buttons[14]?.pressed ?? false;
      const dRight = pad.buttons[15]?.pressed ?? false;

      let dx = (dRight ? 1 : 0) - (dLeft ? 1 : 0);
      let dy = (dDown ? 1 : 0) - (dUp ? 1 : 0);
      if (dx !== 0 || dy !== 0) {
        if (dx !== 0 && dy !== 0) {
          dx *= Math.SQRT1_2;
          dy *= Math.SQRT1_2;
        }
        gx = dx;
        gy = dy;
      }

      const justPressed = (idx: number) =>
        Boolean(pad?.buttons[idx]?.pressed) && !this.prevGamepadButtons[idx];

      // Standard DualShock / DualSense mapping:
      // Cross (0) = Confirm / Talk / Test dialogue
      if (justPressed(0)) confirmPressed = true;
      // Circle (1) = Back / Cancel
      if (justPressed(1)) cancelPressed = true;
      // Square (2) = Run / Action (hold)
      if (pad.buttons[2]?.pressed) padRun = true;
      // Triangle (3) = Menu
      if (justPressed(3)) menuPressed = true;
      // L1 (4) = Zoom Out (hold smooth + tap boost)
      if (justPressed(4)) {
        zoomOutDelta += 0.45;
      } else if (pad.buttons[4]?.pressed) {
        zoomOutDelta += dt * 1.8;
      }
      // R1 (5) = Zoom In (hold smooth + tap boost)
      if (justPressed(5)) {
        zoomInDelta += 0.45;
      } else if (pad.buttons[5]?.pressed) {
        zoomInDelta += dt * 1.8;
      }
      // Share / Create (8) = World Map (later step)
      if (justPressed(8)) worldMapPressed = true;
      // Options (9) = Pause / Menu
      if (justPressed(9)) menuPressed = true;

      this.prevGamepadButtons = pad.buttons.map((b) => b.pressed);
    }

    // Blend keyboard + virtual joystick + gamepad (priority to non-zero, clamp magnitude <= 1)
    let x = kx + this.joystick.x + gx;
    let y = ky + this.joystick.y + gy;
    const totalMag = Math.hypot(x, y);
    if (totalMag > 1) {
      x /= totalMag;
      y /= totalMag;
    } else if (totalMag < 0.04) {
      x = 0;
      y = 0;
    }

    const run = keyRun || this.joystick.run || this.touchRunHeld || padRun;

    this.prevKeys = new Set(this.keys);

    return {
      x,
      y,
      run,
      confirmPressed,
      cancelPressed,
      menuPressed,
      zoomInDelta,
      zoomOutDelta,
      worldMapPressed,
    };
  }
}
