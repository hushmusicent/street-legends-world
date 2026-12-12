import React, { useRef, useState } from 'react';

interface VirtualJoystickProps {
  onVectorChange: (x: number, y: number, run: boolean) => void;
  onActionPress: () => void;
  onRunHoldChange: (held: boolean) => void;
}

const STICK_RADIUS = 44;
const KNOB_RADIUS = 18;
const RUN_EDGE_RATIO = 0.82;

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  onVectorChange,
  onActionPress,
  onRunHoldChange,
}) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [isActive, setIsActive] = useState(false);
  const [isRunActive, setIsRunActive] = useState(false);

  const updateFromClientPos = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    const clampedDist = Math.min(dist, STICK_RADIUS);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0 ? Math.cos(angle) * clampedDist : 0;
    const ky = dist > 0 ? Math.sin(angle) * clampedDist : 0;

    setKnobOffset({ x: kx, y: ky });

    const norm = clampedDist / STICK_RADIUS;
    if (norm < 0.14) {
      onVectorChange(0, 0, false);
      setIsRunActive(false);
    } else {
      const run = norm >= RUN_EDGE_RATIO;
      setIsRunActive(run);
      onVectorChange(
        (kx / STICK_RADIUS),
        (ky / STICK_RADIUS),
        run
      );
    }
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setIsActive(false);
    setIsRunActive(false);
    setKnobOffset({ x: 0, y: 0 });
    onVectorChange(0, 0, false);
  };

  return (
    <div className="fixed bottom-4 right-4 z-30 flex items-end gap-3 pointer-events-auto">
      {/* Touch Action & Run buttons for mobile ergonomics */}
      <div className="flex flex-col gap-2 mb-1">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            onRunHoldChange(true);
          }}
          onPointerUp={() => onRunHoldChange(false)}
          onPointerCancel={() => onRunHoldChange(false)}
          onPointerLeave={() => onRunHoldChange(false)}
          className="rpg-window-compact px-3 py-2 text-[10px] font-pixel text-amber-300 active:scale-95 transition-transform min-w-[54px] min-h-[40px] flex items-center justify-center"
          aria-label="Hold to run"
        >
          RUN
        </button>
        <button
          type="button"
          onClick={onActionPress}
          className="rpg-window-compact px-3 py-2 text-[10px] font-pixel text-sky-200 active:scale-95 transition-transform min-w-[54px] min-h-[40px] flex items-center justify-center"
          aria-label="Confirm or interact"
        >
          ACT
        </button>
      </div>

      {/* Virtual Analog Thumbstick */}
      <div
        ref={baseRef}
        onPointerDown={(e) => {
          e.preventDefault();
          pointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          setIsActive(true);
          updateFromClientPos(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          updateFromClientPos(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (pointerIdRef.current === e.pointerId) {
            resetStick();
          }
        }}
        onPointerCancel={(e) => {
          if (pointerIdRef.current === e.pointerId) {
            resetStick();
          }
        }}
        className={`relative w-[108px] h-[108px] rounded-full border-2 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing transition-colors ${
          isRunActive
            ? 'bg-[#12296e]/75 border-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.45)]'
            : isActive
              ? 'bg-[#0c1d52]/80 border-white shadow-[0_4px_14px_rgba(0,0,0,0.6)]'
              : 'bg-[#09153b]/65 border-slate-200/80 shadow-[0_4px_12px_rgba(0,0,0,0.5)]'
        }`}
        aria-label="Virtual movement joystick"
      >
        {/* Crosshair guides */}
        <div className="absolute inset-3 rounded-full border border-dashed border-white/20 pointer-events-none" />
        <span className="absolute top-1.5 text-[8px] font-pixel text-white/40 pointer-events-none">
          ▲
        </span>
        <span className="absolute bottom-1.5 text-[8px] font-pixel text-white/40 pointer-events-none">
          ▼
        </span>
        <span className="absolute left-1.5 text-[8px] font-pixel text-white/40 pointer-events-none">
          ◀
        </span>
        <span className="absolute right-1.5 text-[8px] font-pixel text-white/40 pointer-events-none">
          ▶
        </span>

        {/* Movable Stick Knob */}
        <div
          style={{
            width: `${KNOB_RADIUS * 2}px`,
            height: `${KNOB_RADIUS * 2}px`,
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
          className={`rounded-full border-2 border-white shadow-md pointer-events-none ${
            isRunActive
              ? 'bg-amber-400'
              : 'bg-gradient-to-b from-blue-400 to-blue-700'
          }`}
        />
      </div>
    </div>
  );
};
