import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GameMap } from './components/GameMap';
import { RetroHud } from './components/RetroHud';
import { VirtualJoystick } from './components/VirtualJoystick';
import { InputManager } from './engine/inputManager';
import {
  getRealLocalTimeString,
  resolveEffectivePhase,
} from './engine/timeOfDay';
import {
  DEFAULT_LOCATION_NAME,
  DEFAULT_TOLEDO_COORDS,
  loadPersistedPlayerData,
  savePersistedPlayerData,
} from './hooks/usePlayerPersistence';
import type {
  Coordinates,
  DialogueBoxState,
  Direction,
  GamepadStatus,
  PixelMode,
  PlayerState,
  TimePreviewMode,
  ToastMessage,
} from './types/game';

const PIXEL_CYCLE: PixelMode[] = ['16bit', '8bit', 'smooth'];
const TIME_CYCLE: TimePreviewMode[] = ['real', 'day', 'dusk', 'night'];

export default function App() {
  const initialSaved = useMemo(() => loadPersistedPlayerData(), []);

  const [player, setPlayer] = useState<PlayerState>({
    name: 'HUSH',
    level: 1,
    hp: 100,
    maxHp: 100,
    cash: 0,
    position: initialSaved.position,
    zoom: initialSaved.zoom,
    facing: 'down',
    isMoving: false,
    isRunning: false,
    locationName: initialSaved.locationName,
  });

  const [pixelMode, setPixelMode] = useState<PixelMode>(initialSaved.pixelMode);
  const [timePreview, setTimePreview] = useState<TimePreviewMode>('real');
  const [now, setNow] = useState<Date>(() => new Date());

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const [gamepad, setGamepad] = useState<GamepadStatus>({
    connected: false,
    id: '',
    index: null,
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [dialogue, setDialogue] = useState<DialogueBoxState>({
    open: false,
    speaker: 'SYSTEM',
    text: '',
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [isSearching, setIsSearching] = useState(false);

  const [teleportTarget, setTeleportTarget] = useState<{
    position: Coordinates;
    nonce: number;
  } | null>(null);
  const [zoomDeltaRequest, setZoomDeltaRequest] = useState<{
    delta: number;
    nonce: number;
  } | null>(null);

  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const toastCounterRef = useRef(1);
  const lastSaveTimeRef = useRef(0);
  const locationNameRef = useRef(player.locationName);
  const pixelModeRef = useRef(pixelMode);
  const gamepadRef = useRef(gamepad);

  locationNameRef.current = player.locationName;
  pixelModeRef.current = pixelMode;
  gamepadRef.current = gamepad;

  const pushToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'info') => {
      const id = toastCounterRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3800);
    },
    []
  );

  // Real local clock updating every minute (and synced on minute boundary)
  useEffect(() => {
    const updateClock = () => setNow(new Date());
    updateClock();
    const interval = window.setInterval(updateClock, 15000);
    return () => window.clearInterval(interval);
  }, []);

  // Input Manager (Keyboard + Virtual Joystick + PlayStation Gamepad API)
  const inputManager = useMemo(() => {
    return new InputManager((status, eventType) => {
      setGamepad(status);
      if (eventType === 'connected') {
        const shortName = status.id.split('(')[0].trim() || status.id;
        pushToast(`Controller connected: ${shortName}`, 'gamepad');
      } else if (eventType === 'disconnected') {
        pushToast('Controller disconnected', 'info');
      }
    });
  }, [pushToast]);

  useEffect(() => {
    return inputManager.attach();
  }, [inputManager]);

  const handlePlayerMove = useCallback(
    (
      position: Coordinates,
      zoom: number,
      facing: Direction,
      isMoving: boolean,
      isRunning: boolean
    ) => {
      setPlayer((prev) => ({
        ...prev,
        position,
        zoom,
        facing,
        isMoving,
        isRunning,
      }));

      const nowMs = Date.now();
      if (nowMs - lastSaveTimeRef.current > 400) {
        lastSaveTimeRef.current = nowMs;
        savePersistedPlayerData({
          position,
          zoom,
          locationName: locationNameRef.current,
          pixelMode: pixelModeRef.current,
        });
      }
    },
    []
  );

  // Save immediately when pixelMode or locationName changes
  useEffect(() => {
    savePersistedPlayerData({
      position: player.position,
      zoom: player.zoom,
      locationName: player.locationName,
      pixelMode,
    });
  }, [pixelMode, player.locationName]);

  const handleConfirmAction = useCallback(() => {
    if (menuOpen) return;
    setDialogue((prev) => {
      if (prev.open) {
        return { ...prev, open: false };
      }
      return {
        open: true,
        speaker: gamepadRef.current.connected ? 'PLAYSTATION PAD' : 'HUSH',
        text: 'Controller works!',
      };
    });
  }, [menuOpen]);

  const handleCancelAction = useCallback(() => {
    setDialogue((prev) => (prev.open ? { ...prev, open: false } : prev));
    setMenuOpen(false);
  }, []);

  const handleMenuAction = useCallback(() => {
    setDialogue((prev) => (prev.open ? { ...prev, open: false } : prev));
    setMenuOpen((prev) => !prev);
  }, []);

  const handleWorldMapAction = useCallback(() => {
    pushToast('World Map screen unlocks in Step 2!', 'info');
  }, [pushToast]);

  // Nominatim city/address search (1 request per submit)
  const handleSearchSubmit = useCallback(
    async (query: string) => {
      setIsSearching(true);
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=en&q=${encodeURIComponent(
          query
        )}`;
        const res = await fetch(url, {
          headers: {
            Accept: 'application/json',
          },
        });
        if (!res.ok) {
          throw new Error('Search request failed');
        }
        const results = (await res.json()) as Array<{
          lat: string;
          lon: string;
          display_name?: string;
        }>;

        if (!results || results.length === 0) {
          pushToast(`No place found for "${query}"`, 'warn');
          return;
        }

        const top = results[0];
        const lat = parseFloat(top.lat);
        const lng = parseFloat(top.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
          pushToast('Invalid coordinates returned.', 'warn');
          return;
        }

        const shortPlace =
          top.display_name?.split(',').slice(0, 2).join(', ') || query;
        setPlayer((prev) => ({
          ...prev,
          position: { lat, lng },
          locationName: shortPlace,
        }));
        setTeleportTarget({
          position: { lat, lng },
          nonce: Date.now(),
        });
        pushToast(`Teleported to ${shortPlace}`, 'info');
      } catch {
        pushToast('Search unavailable right now. Try again shortly.', 'warn');
      } finally {
        setIsSearching(false);
      }
    },
    [pushToast]
  );

  // Real GPS teleport (stays in Toledo if denied)
  const handleGpsClick = useCallback(() => {
    if (!navigator.geolocation) {
      pushToast('GPS unavailable. Staying in Toledo.', 'warn');
      return;
    }

    pushToast('Locating via GPS...', 'info');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: Coordinates = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setPlayer((prev) => ({
          ...prev,
          position: coords,
          locationName: 'GPS Location',
        }));
        setTeleportTarget({ position: coords, nonce: Date.now() });
        pushToast('Spawned at your GPS location!', 'info');
      },
      () => {
        // Denied or unavailable -> stay in Toledo if not already moved
        setPlayer((prev) => {
          if (prev.locationName === DEFAULT_LOCATION_NAME) return prev;
          return {
            ...prev,
            position: DEFAULT_TOLEDO_COORDS,
            locationName: DEFAULT_LOCATION_NAME,
          };
        });
        pushToast('GPS permission denied — staying in Toledo.', 'warn');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
    );
  }, [pushToast]);

  const handleCycleTimePreview = useCallback(() => {
    setTimePreview((prev) => {
      const idx = TIME_CYCLE.indexOf(prev);
      return TIME_CYCLE[(idx + 1) % TIME_CYCLE.length];
    });
  }, []);

  const handleCyclePixelMode = useCallback(() => {
    setPixelMode((prev) => {
      const idx = PIXEL_CYCLE.indexOf(prev);
      return PIXEL_CYCLE[(idx + 1) % PIXEL_CYCLE.length];
    });
  }, []);

  const clockLabel = getRealLocalTimeString(now);
  const effectivePhase = resolveEffectivePhase(timePreview, now);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0b132b]">
      <GameMap
        initialPosition={initialSaved.position}
        initialZoom={initialSaved.zoom}
        pixelMode={pixelMode}
        effectivePhase={effectivePhase}
        inputManager={inputManager}
        minimapCanvasRef={minimapCanvasRef}
        teleportTarget={teleportTarget}
        zoomDeltaRequest={zoomDeltaRequest}
        retryNonce={retryNonce}
        onMapReady={() => {
          setMapError(null);
          setMapReady(true);
        }}
        onMapError={(msg) => setMapError(msg)}
        onPlayerMove={handlePlayerMove}
        onConfirmAction={handleConfirmAction}
        onCancelAction={handleCancelAction}
        onMenuAction={handleMenuAction}
        onWorldMapAction={handleWorldMapAction}
      />

      <RetroHud
        player={player}
        clockLabel={clockLabel}
        timePreview={timePreview}
        effectivePhase={effectivePhase}
        pixelMode={pixelMode}
        gamepad={gamepad}
        toasts={toasts}
        dialogue={dialogue}
        menuOpen={menuOpen}
        isSearching={isSearching}
        minimapCanvasRef={minimapCanvasRef}
        onSearchSubmit={handleSearchSubmit}
        onGpsClick={handleGpsClick}
        onCycleTimePreview={handleCycleTimePreview}
        onCyclePixelMode={handleCyclePixelMode}
        onZoomIn={() => setZoomDeltaRequest({ delta: 0.75, nonce: Date.now() })}
        onZoomOut={() => setZoomDeltaRequest({ delta: -0.75, nonce: Date.now() })}
        onToggleMenu={handleMenuAction}
        onCloseDialogue={() => setDialogue((prev) => ({ ...prev, open: false }))}
      />

      <VirtualJoystick
        onVectorChange={(x, y, run) => inputManager.setJoystick(x, y, run)}
        onActionPress={() => inputManager.triggerTouchConfirm()}
        onRunHoldChange={(held) => inputManager.setTouchRun(held)}
      />

      {/* Loading Screen while Vector Tiles Load */}
      {!mapReady && !mapError && (
        <div className="fixed inset-0 z-50 bg-[#081233] flex flex-col items-center justify-center p-6 text-center">
          <div className="rpg-window px-6 py-5 max-w-xs w-full">
            <h1 className="text-sm font-pixel text-amber-300 mb-3 tracking-wide">
              STREET LEGENDS WORLD
            </h1>
            <p className="text-xs font-rpg text-sky-100 mb-3">
              Loading 16-bit world tiles...
            </p>
            <div className="w-full h-3 bg-[#050b24] border border-white p-0.5 overflow-hidden">
              <div className="h-full w-2/3 bg-sky-400 animate-pulse" />
            </div>
          </div>
        </div>
      )}

      {/* Clear Retry Overlay if WebGL or Style Fails */}
      {mapError && (
        <div className="fixed inset-0 z-50 bg-[#081233]/95 flex flex-col items-center justify-center p-6 text-center">
          <div className="rpg-window px-6 py-5 max-w-md w-full">
            <h2 className="text-xs font-pixel text-rose-300 mb-2">
              MAP LOAD ERROR
            </h2>
            <p className="text-xs font-rpg text-white mb-2 leading-relaxed">
              Unable to load OpenFreeMap style. Check your connection and tap Retry.
            </p>
            <p className="text-[10px] font-data text-sky-200/85 bg-[#050b24] border border-white/25 px-2.5 py-2 mb-4 break-words text-left">
              {mapError}
            </p>
            <button
              type="button"
              onClick={() => {
                setMapError(null);
                setMapReady(false);
                setRetryNonce((n) => n + 1);
              }}
              className="rpg-window-compact px-4 py-2 text-xs font-pixel text-amber-300 hover:brightness-125"
            >
              RETRY
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
