import React, { useEffect, useRef } from 'react';
import { Map as MapLibreMap, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  applyRetroMapStyle,
  getCollisionLayerIds,
  getRoadLayerIds,
  OPENFREEMAP_STYLE_URL,
  PIXEL_RATIO_BY_MODE,
} from '../engine/mapStyle';

// MapLibre GL JS v6 requires explicit worker URL configuration in bundled/Vite apps
setWorkerUrl(workerUrl);
import {
  HERO_DISPLAY_HEIGHT,
  HERO_DISPLAY_WIDTH,
  HERO_LOGICAL_HEIGHT,
  HERO_LOGICAL_WIDTH,
  drawHeroSprite,
} from '../engine/pixelHero';
import {
  findNearestSafePosition,
  metersToLngLatDelta,
  resolveMovementWithSlide,
} from '../engine/collision';
import { renderTimeLightingOverlay } from '../engine/timeOfDay';
import type { InputManager } from '../engine/inputManager';
import type {
  Coordinates,
  Direction,
  PixelMode,
  TimePhase,
} from '../types/game';
import { MAX_ZOOM, MIN_ZOOM } from '../hooks/usePlayerPersistence';

const WALK_SPEED_MPS = 8.0;
const RUN_SPEED_MPS = 14.0;

interface GameMapProps {
  initialPosition: Coordinates;
  initialZoom: number;
  pixelMode: PixelMode;
  effectivePhase: TimePhase;
  inputManager: InputManager;
  minimapCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  teleportTarget: { position: Coordinates; nonce: number } | null;
  zoomDeltaRequest: { delta: number; nonce: number } | null;
  retryNonce: number;
  onMapReady: () => void;
  onMapError: (message: string) => void;
  onPlayerMove: (
    position: Coordinates,
    zoom: number,
    facing: Direction,
    isMoving: boolean,
    isRunning: boolean
  ) => void;
  onConfirmAction: () => void;
  onCancelAction: () => void;
  onMenuAction: () => void;
  onWorldMapAction: () => void;
}

export const GameMap: React.FC<GameMapProps> = ({
  initialPosition,
  initialZoom,
  pixelMode,
  effectivePhase,
  inputManager,
  minimapCanvasRef,
  teleportTarget,
  zoomDeltaRequest,
  retryNonce,
  onMapReady,
  onMapError,
  onPlayerMove,
  onConfirmAction,
  onCancelAction,
  onMenuAction,
  onWorldMapAction,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const heroCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lightCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);

  // Live mutable refs for smooth 60fps loop without React re-render overhead
  const posRef = useRef<Coordinates>(initialPosition);
  const zoomRef = useRef<number>(initialZoom);
  const facingRef = useRef<Direction>('down');
  const stepAccumRef = useRef<number>(0);
  const pixelModeRef = useRef<PixelMode>(pixelMode);
  const phaseRef = useRef<TimePhase>(effectivePhase);
  const blockingLayersRef = useRef<string[]>([]);
  const bridgeLayersRef = useRef<string[]>([]);
  const roadLayersRef = useRef<string[]>([]);
  const styleReadyRef = useRef<boolean>(false);

  const callbacksRef = useRef({
    onMapReady,
    onMapError,
    onPlayerMove,
    onConfirmAction,
    onCancelAction,
    onMenuAction,
    onWorldMapAction,
  });
  callbacksRef.current = {
    onMapReady,
    onMapError,
    onPlayerMove,
    onConfirmAction,
    onCancelAction,
    onMenuAction,
    onWorldMapAction,
  };

  useEffect(() => {
    pixelModeRef.current = pixelMode;
    const map = mapRef.current;
    if (map) {
      map.setPixelRatio(PIXEL_RATIO_BY_MODE[pixelMode]);
    }
  }, [pixelMode]);

  useEffect(() => {
    phaseRef.current = effectivePhase;
  }, [effectivePhase]);

  // Handle external GPS / City Search teleports
  useEffect(() => {
    if (!teleportTarget) return;
    const map = mapRef.current;
    posRef.current = teleportTarget.position;
    if (map) {
      map.jumpTo({
        center: [teleportTarget.position.lng, teleportTarget.position.lat],
        zoom: Math.max(map.getZoom(), 16.5),
      });
      zoomRef.current = map.getZoom();

      // Once new destination tiles settle, snap out of any building/river
      map.once('idle', () => {
        if (!styleReadyRef.current) return;
        const safe = findNearestSafePosition(
          map,
          posRef.current,
          blockingLayersRef.current,
          bridgeLayersRef.current
        );
        if (safe.lng !== posRef.current.lng || safe.lat !== posRef.current.lat) {
          posRef.current = safe;
          map.jumpTo({ center: [safe.lng, safe.lat] });
          callbacksRef.current.onPlayerMove(
            safe,
            map.getZoom(),
            facingRef.current,
            false,
            false
          );
        }
      });
    }
  }, [teleportTarget]);

  // Handle HUD + / - zoom button presses
  useEffect(() => {
    if (!zoomDeltaRequest) return;
    const map = mapRef.current;
    if (!map) return;
    const nextZoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, map.getZoom() + zoomDeltaRequest.delta)
    );
    map.easeTo({ zoom: nextZoom, duration: 160 });
    zoomRef.current = nextZoom;
  }, [zoomDeltaRequest]);

  // Initialize MapLibre GL JS + 60fps Game Loop
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Ensure any previous instance is torn down cleanly before mounting a new map
    if (mapRef.current) {
      try {
        mapRef.current.remove();
      } catch {
        // Ignore teardown error from partially initialized instance
      }
      mapRef.current = null;
    }
    container.innerHTML = '';

    // Check WebGL availability first
    const testCanvas = document.createElement('canvas');
    const gl =
      testCanvas.getContext('webgl2') ||
      testCanvas.getContext('webgl') ||
      testCanvas.getContext('experimental-webgl');
    if (!gl) {
      callbacksRef.current.onMapError(
        'WebGL is disabled or unavailable on this device. Enable hardware acceleration and retry.'
      );
      return;
    }

    styleReadyRef.current = false;

    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: OPENFREEMAP_STYLE_URL,
        center: [posRef.current.lng, posRef.current.lat],
        zoom: zoomRef.current,
        minZoom: MIN_ZOOM,
        maxZoom: MAX_ZOOM,
        pitch: 0,
        maxPitch: 0,
        bearing: 0,
        dragPan: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        keyboard: false,
        attributionControl: false,
        pixelRatio: PIXEL_RATIO_BY_MODE[pixelModeRef.current],
        canvasContextAttributes: {
          antialias: false,
          preserveDrawingBuffer: false,
        },
      });
    } catch (err) {
      callbacksRef.current.onMapError(
        err instanceof Error ? err.message : 'Failed to initialize map engine.'
      );
      return;
    }

    map.touchZoomRotate.disableRotation();
    mapRef.current = map;

    let notifiedReady = false;
    let styleRetryCount = 0;
    let styleRetryTimer: number | null = null;
    let styleReadyFallbackTimer: number | null = null;

    const markReady = () => {
      if (notifiedReady) return;
      notifiedReady = true;
      if (styleReadyFallbackTimer !== null) {
        window.clearTimeout(styleReadyFallbackTimer);
        styleReadyFallbackTimer = null;
      }
      const safe = findNearestSafePosition(
        map,
        posRef.current,
        blockingLayersRef.current,
        bridgeLayersRef.current
      );
      if (safe.lng !== posRef.current.lng || safe.lat !== posRef.current.lat) {
        posRef.current = safe;
        map.jumpTo({ center: [safe.lng, safe.lat] });
      }
      callbacksRef.current.onMapReady();
    };

    map.on('style.load', () => {
      applyRetroMapStyle(map);
      const { blockingLayers, bridgeLayers } = getCollisionLayerIds(map);
      blockingLayersRef.current = blockingLayers;
      bridgeLayersRef.current = bridgeLayers;
      roadLayersRef.current = getRoadLayerIds(map);
      styleReadyRef.current = true;

      // Guarantee loading screen clears even if a single distant tile is slow
      if (styleReadyFallbackTimer === null) {
        styleReadyFallbackTimer = window.setTimeout(markReady, 1800);
      }
    });

    map.once('load', markReady);

    map.on('error', (e: { error?: unknown; sourceId?: string; tile?: unknown }) => {
      const errObj = e?.error as
        | { message?: string; status?: number; url?: string }
        | undefined;
      const realMessage =
        errObj?.message ||
        (e?.error instanceof Error ? e.error.message : String(e?.error ?? 'Unknown map error'));

      // Ignore individual tile, glyph, or sprite fetch errors — never crash the whole map for one asset
      const isSingleTileOrAssetError =
        Boolean(e?.tile) ||
        Boolean(e?.sourceId) ||
        /\.(pbf|png|jpg|jpeg|webp|mvt)(\?|$)/i.test(errObj?.url ?? '') ||
        /glyph|sprite/i.test(realMessage);

      if (isSingleTileOrAssetError) {
        return;
      }

      // If the style itself failed to load, retry automatically up to 2 times before showing fatal overlay
      if (!styleReadyRef.current) {
        if (styleRetryCount < 2) {
          styleRetryCount += 1;
          if (styleRetryTimer !== null) {
            window.clearTimeout(styleRetryTimer);
          }
          styleRetryTimer = window.setTimeout(() => {
            try {
              map.setStyle(OPENFREEMAP_STYLE_URL);
            } catch {
              callbacksRef.current.onMapError(realMessage);
            }
          }, 800 * styleRetryCount);
          return;
        }
        callbacksRef.current.onMapError(realMessage);
      }
    });

    map.on('zoomend', () => {
      zoomRef.current = map.getZoom();
      callbacksRef.current.onPlayerMove(
        posRef.current,
        zoomRef.current,
        facingRef.current,
        false,
        false
      );
    });

    // Resize lighting canvas to match viewport
    const syncLightingCanvasSize = () => {
      const lc = lightCanvasRef.current;
      if (!lc) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (lc.width !== w || lc.height !== h) {
        lc.width = w;
        lc.height = h;
      }
    };
    syncLightingCanvasSize();
    const resizeObserver = new ResizeObserver(syncLightingCanvasSize);
    resizeObserver.observe(container);

    // Lightweight round minimap renderer
    let minimapTick = 0;
    const drawMinimap = () => {
      const mm = minimapCanvasRef.current;
      if (!mm || !styleReadyRef.current) return;
      const ctx = mm.getContext('2d');
      if (!ctx) return;
      const size = mm.width;
      const half = size / 2;
      const scale = 0.24; // zooms out ~4x relative to main viewport

      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = '#336b2c';
      ctx.fillRect(0, 0, size, size);

      const cw = container.clientWidth;
      const ch = container.clientHeight;
      const cx = cw / 2;
      const cy = ch / 2;
      const pad = 220;

      const nearbyFeatures = map.queryRenderedFeatures([
        [cx - pad, cy - pad],
        [cx + pad, cy + pad],
      ]);

      // Draw water polygons
      ctx.fillStyle = '#2456c8';
      for (const f of nearbyFeatures) {
        if (f.layer.id !== 'water' && f.layer.id !== 'waterway_river') continue;
        if (f.geometry.type === 'Polygon') {
          ctx.beginPath();
          for (const ring of f.geometry.coordinates) {
            ring.forEach((coord: number[], idx: number) => {
              const p = map.project([coord[0], coord[1]]);
              const mx = half + (p.x - cx) * scale;
              const my = half + (p.y - cy) * scale;
              if (idx === 0) ctx.moveTo(mx, my);
              else ctx.lineTo(mx, my);
            });
            ctx.closePath();
          }
          ctx.fill();
        }
      }

      // Draw roads
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      for (const f of nearbyFeatures) {
        if (!roadLayersRef.current.includes(f.layer.id)) continue;
        if (f.geometry.type === 'LineString') {
          ctx.beginPath();
          f.geometry.coordinates.forEach((coord: number[], idx: number) => {
            const p = map.project([coord[0], coord[1]]);
            const mx = half + (p.x - cx) * scale;
            const my = half + (p.y - cy) * scale;
            if (idx === 0) ctx.moveTo(mx, my);
            else ctx.lineTo(mx, my);
          });
          ctx.stroke();
        }
      }

      // Draw buildings
      ctx.fillStyle = '#c9a86a';
      for (const f of nearbyFeatures) {
        if (f.layer.id !== 'building') continue;
        if (f.geometry.type === 'Polygon') {
          ctx.beginPath();
          const outer = f.geometry.coordinates[0];
          outer?.forEach((coord: number[], idx: number) => {
            const p = map.project([coord[0], coord[1]]);
            const mx = half + (p.x - cx) * scale;
            const my = half + (p.y - cy) * scale;
            if (idx === 0) ctx.moveTo(mx, my);
            else ctx.lineTo(mx, my);
          });
          ctx.closePath();
          ctx.fill();
        }
      }

      // Step 3+ Firebase remote player dots would be drawn right here on minimap!

      // Centered Player Dot
      ctx.fillStyle = '#111827';
      ctx.fillRect(half - 4, half - 4, 8, 8);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(half - 3, half - 3, 6, 6);
    };

    // Main 60fps Game Loop
    let rafId = 0;
    let lastTime = performance.now();
    let persistThrottle = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const input = inputManager.poll(dt);

      if (input.confirmPressed) callbacksRef.current.onConfirmAction();
      if (input.cancelPressed) callbacksRef.current.onCancelAction();
      if (input.menuPressed) callbacksRef.current.onMenuAction();
      if (input.worldMapPressed) callbacksRef.current.onWorldMapAction();

      // L1/R1 or +/- Zoom
      if (input.zoomInDelta > 0 || input.zoomOutDelta > 0) {
        const nextZoom = Math.max(
          MIN_ZOOM,
          Math.min(MAX_ZOOM, map.getZoom() + input.zoomInDelta - input.zoomOutDelta)
        );
        map.jumpTo({ zoom: nextZoom });
        zoomRef.current = nextZoom;
      }

      const speedMag = Math.hypot(input.x, input.y);
      const isMoving = speedMag > 0.04;
      const isRunning = isMoving && input.run;

      if (isMoving) {
        // Update facing based on dominant axis
        if (Math.abs(input.x) > Math.abs(input.y)) {
          facingRef.current = input.x > 0 ? 'right' : 'left';
        } else {
          facingRef.current = input.y > 0 ? 'down' : 'up';
        }

        const speedMps = (isRunning ? RUN_SPEED_MPS : WALK_SPEED_MPS) * Math.min(1, speedMag);
        const dxMeters = input.x * speedMps * dt;
        const dyMeters = -input.y * speedMps * dt; // screen Y down -> map North up

        const { dLng, dLat } = metersToLngLatDelta(
          dxMeters,
          dyMeters,
          posRef.current.lat
        );

        const nextPos = styleReadyRef.current
          ? resolveMovementWithSlide(
              map,
              posRef.current,
              dLng,
              dLat,
              blockingLayersRef.current,
              bridgeLayersRef.current
            )
          : {
              lng: posRef.current.lng + dLng,
              lat: posRef.current.lat + dLat,
            };

        if (nextPos.lng !== posRef.current.lng || nextPos.lat !== posRef.current.lat) {
          posRef.current = nextPos;
          map.jumpTo({ center: [nextPos.lng, nextPos.lat] });
        }

        // Advance walk cycle animation timer
        stepAccumRef.current += dt * (isRunning ? 10.5 : 6.8);
      } else {
        stepAccumRef.current = 0;
      }

      // Draw 16-bit Hero Sprite at screen center
      const heroCanvas = heroCanvasRef.current;
      if (heroCanvas) {
        const hctx = heroCanvas.getContext('2d');
        if (hctx) {
          let stepPhase: 0 | 1 | 2 = 0;
          if (isMoving) {
            const cycle = Math.floor(stepAccumRef.current) % 4;
            stepPhase = cycle === 0 ? 1 : cycle === 2 ? 2 : 0;
          }
          drawHeroSprite(hctx, facingRef.current, stepPhase, isRunning);
        }
      }

      // Render real-time Day / Dusk / Night overlay & road streetlights
      const lightCanvas = lightCanvasRef.current;
      if (lightCanvas) {
        renderTimeLightingOverlay(
          lightCanvas,
          phaseRef.current,
          styleReadyRef.current ? map : null,
          roadLayersRef.current
        );
      }

      // Refresh minimap every 6 frames (~10fps) for smooth mobile performance
      minimapTick = (minimapTick + 1) % 6;
      if (minimapTick === 0) {
        drawMinimap();
      }

      // Sync player coordinates to React HUD & localStorage periodically
      persistThrottle += dt;
      if (isMoving || persistThrottle > 0.35) {
        persistThrottle = 0;
        callbacksRef.current.onPlayerMove(
          posRef.current,
          zoomRef.current,
          facingRef.current,
          isMoving,
          isRunning
        );
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      if (styleRetryTimer !== null) window.clearTimeout(styleRetryTimer);
      if (styleReadyFallbackTimer !== null) window.clearTimeout(styleReadyFallbackTimer);
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      try {
        map.remove();
      } catch {
        // Ignore removal errors
      }
      container.innerHTML = '';
      mapRef.current = null;
    };
  }, [inputManager, minimapCanvasRef, retryNonce]);

  return (
    <div
      className={`relative w-full h-full overflow-hidden ${
        pixelMode === 'smooth' ? 'smooth-canvas-mode' : 'pixel-canvas-mode'
      }`}
    >
      {/* MapLibre Vector Canvas Container */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Centered 16-bit Pixel Hero Canvas (always visible from first preview) */}
      <canvas
        ref={heroCanvasRef}
        width={HERO_LOGICAL_WIDTH}
        height={HERO_LOGICAL_HEIGHT}
        style={{
          width: `${HERO_DISPLAY_WIDTH}px`,
          height: `${HERO_DISPLAY_HEIGHT}px`,
          transform: 'translate(-50%, -78%)',
        }}
        className="fixed left-1/2 top-1/2 z-10 pointer-events-none pixelated"
        aria-label="HUSH 16-bit character sprite"
      />

      {/* Real-time Lighting & Night Streetlights Overlay */}
      <canvas
        ref={lightCanvasRef}
        className="fixed inset-0 z-15 pointer-events-none"
      />
    </div>
  );
};
