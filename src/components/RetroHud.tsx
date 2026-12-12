import React, { useState } from 'react';
import {
  Clock,
  Compass,
  Gamepad2,
  LocateFixed,
  Minus,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  DialogueBoxState,
  GamepadStatus,
  PixelMode,
  PlayerState,
  TimePhase,
  TimePreviewMode,
  ToastMessage,
} from '../types/game';

interface RetroHudProps {
  player: PlayerState;
  clockLabel: string;
  timePreview: TimePreviewMode;
  effectivePhase: TimePhase;
  pixelMode: PixelMode;
  gamepad: GamepadStatus;
  toasts: ToastMessage[];
  dialogue: DialogueBoxState;
  menuOpen: boolean;
  isSearching: boolean;
  minimapCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onSearchSubmit: (query: string) => void;
  onGpsClick: () => void;
  onCycleTimePreview: () => void;
  onCyclePixelMode: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleMenu: () => void;
  onCloseDialogue: () => void;
}

const PIXEL_MODE_LABELS: Record<PixelMode, string> = {
  '8bit': '8-BIT',
  '16bit': '16-BIT',
  smooth: 'SMOOTH',
};

const TIME_MODE_LABELS: Record<TimePreviewMode, string> = {
  real: 'REAL',
  day: 'DAY',
  dusk: 'DUSK',
  night: 'NIGHT',
};

export const RetroHud: React.FC<RetroHudProps> = ({
  player,
  clockLabel,
  timePreview,
  effectivePhase,
  pixelMode,
  gamepad,
  toasts,
  dialogue,
  menuOpen,
  isSearching,
  minimapCanvasRef,
  onSearchSubmit,
  onGpsClick,
  onCycleTimePreview,
  onCyclePixelMode,
  onZoomIn,
  onZoomOut,
  onToggleMenu,
  onCloseDialogue,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (!trimmed) return;
    onSearchSubmit(trimmed);
    setMobileSearchOpen(false);
  };

  const hpPct = Math.max(0, Math.min(100, (player.hp / player.maxHp) * 100));

  return (
    <div className="fixed inset-0 pointer-events-none z-20 flex flex-col justify-between">
      {/* TOP BAR */}
      <header className="pointer-events-auto w-full bg-[#09153b]/92 border-b-2 border-white/90 px-2.5 sm:px-4 py-1.5 flex items-center justify-between gap-2 shadow-[0_4px_12px_rgba(0,0,0,0.5)]">
        {/* Left: Location, Clock, Coordinates */}
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Compass className="w-4 h-4 text-amber-300 shrink-0" />
            <span className="text-[11px] sm:text-xs font-rpg font-bold text-white truncate max-w-[130px] sm:max-w-[220px]">
              {player.locationName}
            </span>
          </div>

          <span className="text-white/35 hidden sm:inline">/</span>

          <div className="flex items-center gap-1 text-[11px] font-data text-sky-200 shrink-0">
            <Clock className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span className="tabular-nums">{clockLabel}</span>
            {timePreview !== 'real' && (
              <span className="text-[10px] font-rpg text-amber-300 uppercase">
                ({effectivePhase})
              </span>
            )}
          </div>

          <span className="text-white/35 hidden md:inline">/</span>

          <div className="hidden md:flex items-center text-[11px] font-data text-slate-300 tabular-nums shrink-0">
            {player.position.lat.toFixed(4)}, {player.position.lng.toFixed(4)}
          </div>
        </div>

        {/* Right: Search, GPS, Time Toggle, Pixel Toggle, Controller Icon */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Desktop inline search */}
          <form onSubmit={handleSubmit} className="hidden sm:flex items-center gap-1">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="City or address..."
              aria-label="Search city or address"
              className="w-36 lg:w-48 bg-[#050b24] border border-white/60 px-2 py-1 text-[11px] font-data text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-300 rounded-sm"
            />
            <button
              type="submit"
              disabled={isSearching}
              className="rpg-window-compact px-2.5 py-1 text-[10px] font-pixel text-white hover:brightness-125 disabled:opacity-50 whitespace-nowrap shrink-0 min-h-[30px]"
            >
              {isSearching ? '...' : 'GO'}
            </button>
          </form>

          {/* Mobile search toggle */}
          <button
            type="button"
            onClick={() => setMobileSearchOpen((v) => !v)}
            className="sm:hidden rpg-window-compact p-1.5 text-white min-w-[34px] min-h-[34px] flex items-center justify-center"
            aria-label="Toggle city search"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* GPS button */}
          <button
            type="button"
            onClick={onGpsClick}
            title="Teleport to my GPS location"
            className="rpg-window-compact px-2 py-1 text-[10px] font-rpg font-bold text-emerald-300 hover:brightness-125 flex items-center gap-1 whitespace-nowrap shrink-0 min-h-[30px]"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">GPS</span>
          </button>

          {/* Time preview toggle */}
          <button
            type="button"
            onClick={onCycleTimePreview}
            title="Cycle real time vs Day/Dusk/Night preview"
            className="rpg-window-compact px-2 py-1 text-[10px] font-rpg font-bold text-amber-200 hover:brightness-125 whitespace-nowrap shrink-0 min-h-[30px]"
          >
            {TIME_MODE_LABELS[timePreview]}
          </button>

          {/* Pixelation toggle */}
          <button
            type="button"
            onClick={onCyclePixelMode}
            title="Toggle 8-BIT / 16-BIT / SMOOTH rendering"
            className="rpg-window-compact px-2 py-1 text-[10px] font-rpg font-bold text-sky-200 hover:brightness-125 flex items-center gap-1 whitespace-nowrap shrink-0 min-h-[30px]"
          >
            <Sparkles className="w-3 h-3 hidden md:inline" />
            <span>{PIXEL_MODE_LABELS[pixelMode]}</span>
          </button>

          {/* PlayStation Controller Active Indicator */}
          {gamepad.connected && (
            <div
              title={`Connected: ${gamepad.id}`}
              className="rpg-window-compact px-2 py-1 text-emerald-300 flex items-center gap-1 shrink-0 min-h-[30px]"
              aria-label={`Controller connected: ${gamepad.id}`}
            >
              <Gamepad2 className="w-4 h-4" />
              <span className="hidden lg:inline text-[10px] font-rpg font-bold">PAD</span>
            </div>
          )}
        </div>
      </header>

      {/* Mobile Search Dropdown */}
      {mobileSearchOpen && (
        <form
          onSubmit={handleSubmit}
          className="pointer-events-auto sm:hidden mx-2.5 mt-1.5 rpg-window-compact p-2 flex items-center gap-2"
        >
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search any city (e.g. Tokyo)..."
            autoFocus
            className="flex-1 bg-[#050b24] border border-white/60 px-2.5 py-1.5 text-xs font-data text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-300"
          />
          <button
            type="submit"
            disabled={isSearching}
            className="rpg-window-compact px-3 py-1.5 text-[10px] font-pixel text-white"
          >
            {isSearching ? '...' : 'GO'}
          </button>
        </form>
      )}

      {/* TOP-RIGHT MINIMAP + ZOOM BUTTONS */}
      <div className="fixed top-14 right-3 z-20 flex flex-col items-center gap-2 pointer-events-auto">
        <div className="relative w-[84px] h-[84px] sm:w-[96px] sm:h-[96px] rounded-full border-[3px] border-white bg-[#0a1640] shadow-[0_4px_12px_rgba(0,0,0,0.65)] overflow-hidden">
          <canvas
            ref={minimapCanvasRef}
            width={96}
            height={96}
            className="w-full h-full block pixelated"
          />
          {/* North marker */}
          <span className="absolute top-0.5 left-1/2 -translate-x-1/2 text-[9px] font-pixel text-amber-300 drop-shadow-[0_1px_1px_#000] pointer-events-none">
            N
          </span>
        </div>

        {/* Zoom + / - Buttons */}
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="Zoom in"
            className="rpg-window-compact w-10 h-10 flex items-center justify-center text-white hover:brightness-125 active:scale-95 transition-transform"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onZoomOut}
            aria-label="Zoom out"
            className="rpg-window-compact w-10 h-10 flex items-center justify-center text-white hover:brightness-125 active:scale-95 transition-transform"
          >
            <Minus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* TOAST NOTIFICATIONS */}
      {toasts.length > 0 && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-40 flex flex-col gap-1.5 items-center pointer-events-none px-4">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`rpg-window-compact px-3.5 py-2 text-[11px] sm:text-xs font-rpg font-bold tracking-wide shadow-lg text-center ${
                toast.tone === 'gamepad'
                  ? 'text-emerald-300'
                  : toast.tone === 'warn'
                    ? 'text-amber-300'
                    : 'text-white'
              }`}
            >
              {toast.text}
            </div>
          ))}
        </div>
      )}

      {/* TEST DIALOGUE BOX (Cross / Confirm button) */}
      {dialogue.open && (
        <div className="fixed bottom-32 left-1/2 -translate-x-1/2 z-40 w-[min(92vw,440px)] pointer-events-auto">
          <div className="rpg-window p-4 text-white">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-pixel text-amber-300">
                {dialogue.speaker}
              </span>
              <button
                type="button"
                onClick={onCloseDialogue}
                aria-label="Close dialogue"
                className="text-white/80 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm font-rpg leading-relaxed">{dialogue.text}</p>
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                onClick={onCloseDialogue}
                className="text-[10px] font-pixel text-sky-200 hover:text-white"
              >
                OK (✕ / ESC)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MENU PLACEHOLDER WINDOW (Step 2+ Preview) */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 bg-black/45 flex items-center justify-center p-4 pointer-events-auto">
          <div className="rpg-window w-full max-w-sm p-4 text-white">
            <div className="flex items-center justify-between border-b border-white/30 pb-2 mb-3">
              <span className="text-xs font-pixel text-amber-300">
                COMMAND MENU
              </span>
              <button
                type="button"
                onClick={onToggleMenu}
                aria-label="Close menu"
                className="text-white/80 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs font-rpg">
              {(['Items', 'Map', 'Quests', 'Status', 'Save'] as const).map((item) => (
                <div
                  key={item}
                  className="flex items-center justify-between px-2.5 py-1.5 bg-[#061036]/70 border border-white/20 text-slate-300"
                >
                  <span>{item}</span>
                  <span className="text-[10px] text-sky-300">Step 2+</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] font-rpg text-slate-300 leading-snug">
              Step 1 is the playable world map foundation. Press Circle, Esc, or MENU to return.
            </p>
          </div>
        </div>
      )}

      {/* BOTTOM HUD ROW: FF-Style Hero Window + Attribution */}
      <div className="w-full px-3 pb-3 flex flex-col items-start gap-1.5 pointer-events-none">
        {/* Bottom-left Classic 16-bit Blue Gradient Status Window */}
        <div className="rpg-window px-3 py-2.5 w-[206px] sm:w-[228px] pointer-events-auto">
          <div className="flex items-baseline justify-between mb-1.5">
            <span className="text-xs sm:text-sm font-pixel text-white tracking-wider">
              {player.name}
            </span>
            <span className="text-[11px] font-rpg font-bold text-amber-300 tabular-nums">
              LV {player.level}
            </span>
          </div>

          <div className="mb-2">
            <div className="flex items-center justify-between text-[10px] font-data text-sky-100 mb-0.5 tabular-nums">
              <span>HP</span>
              <span>
                {player.hp}/{player.maxHp}
              </span>
            </div>
            <div className="w-full h-2.5 bg-[#050b24] border border-white/70 p-[1px]">
              <div
                className="h-full bg-emerald-400 transition-all"
                style={{ width: `${hpPct}%` }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-white/25">
            <span className="text-xs font-data font-bold text-amber-300 tabular-nums">
              ${player.cash}
            </span>
            <button
              type="button"
              onClick={onToggleMenu}
              className="px-2 py-0.5 bg-[#102678] hover:bg-[#1b3ca8] border border-white/80 text-[10px] font-pixel text-white active:scale-95 transition-transform"
            >
              MENU
            </button>
          </div>
        </div>

        {/* Mandatory Visible Map Attribution */}
        <div className="pointer-events-auto bg-[#07102e]/85 border border-white/30 px-2 py-0.5 text-[10px] font-data text-slate-200">
          OpenFreeMap © OpenMapTiles Data from OpenStreetMap
        </div>
      </div>
    </div>
  );
};
