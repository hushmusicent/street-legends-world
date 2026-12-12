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
import { FIXED_BEARING, FIXED_PITCH, MAX_ZOOM, MIN_ZOOM } from '../hooks/usePlayerPersistence';
import { drawTestCar, type TestCarState } from '../engine/testCar';

const WALK_SPEED_MPS = 5.5;
const RUN_SPEED_MPS = 9.5;
const CAR_MAX_SPEED = 22;
const CAR_REVERSE_SPEED = 8;

interface GameMapProps {
  initialPosition: Coordinates;
  initialZoom: number;
  pixelMode: PixelMode;
  effectivePhase: TimePhase;
  inputManager: InputManager;
  minimapCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  teleportTarget: { position: Coordinates; nonce: number } | null;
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
  onVehicleAction: (message: string) => void;
}

export const GameMap: React.FC<GameMapProps> = ({
  initialPosition,
  initialZoom,
  pixelMode,
  effectivePhase,
  inputManager,
  minimapCanvasRef,
  teleportTarget,
  retryNonce,
  onMapReady,
  onMapError,
  onPlayerMove,
  onConfirmAction,
  onCancelAction,
  onMenuAction,
  onWorldMapAction,
  onVehicleAction,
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
  const walkableLayersRef = useRef<string[]>([]);
  const carCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const facadeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const carRef = useRef<TestCarState | null>(null);
  const fadedIdsRef = useRef<Set<string | number>>(new Set());
  const styleReadyRef = useRef<boolean>(false);

  const callbacksRef = useRef({
    onMapReady,
    onMapError,
    onPlayerMove,
    onConfirmAction,
    onCancelAction,
    onMenuAction,
    onWorldMapAction,
    onVehicleAction,
  });
  callbacksRef.current = {
    onMapReady,
    onMapError,
    onPlayerMove,
    onConfirmAction,
    onCancelAction,
    onMenuAction,
    onWorldMapAction,
    onVehicleAction,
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
        zoom: MIN_ZOOM,
        pitch: FIXED_PITCH,
        bearing: FIXED_BEARING,
      });
      zoomRef.current = map.getZoom();

      // Once new destination tiles settle, snap out of any building/river
      map.once('idle', () => {
        if (!styleReadyRef.current) return;
        const safe = findNearestSafePosition(
          map,
          posRef.current,
          blockingLayersRef.current,
          bridgeLayersRef.current,
          walkableLayersRef.current
        );
        carRef.current = null; // respawn test car near new location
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
        pitch: FIXED_PITCH,
        maxPitch: FIXED_PITCH,
        minPitch: FIXED_PITCH,
        scrollZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        touchZoomRotate: false,
        bearing: FIXED_BEARING,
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

    map.touchZoomRotate.disable();
    map.scrollZoom.disable();
    map.doubleClickZoom.disable();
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
        bridgeLayersRef.current,
        walkableLayersRef.current
      );
      if (safe.lng !== posRef.current.lng || safe.lat !== posRef.current.lat) {
        posRef.current = safe;
        map.jumpTo({ center: [safe.lng, safe.lat] });
      }
      callbacksRef.current.onMapReady();
    };

    map.on('style.load', () => {
      applyRetroMapStyle(map);
      const { blockingLayers, bridgeLayers, walkableLayers, roadLayers } =
        getCollisionLayerIds(map);
      blockingLayersRef.current = blockingLayers;
      bridgeLayersRef.current = bridgeLayers;
      walkableLayersRef.current = walkableLayers;
      roadLayersRef.current = roadLayers;
      styleReadyRef.current = true;

      // Guarantee loading screen clears even if a single distant tile is slow
      if (styleReadyFallbackTimer === null) {
        styleReadyFallbackTimer = window.setTimeout(markReady, 1800);
      }
    });

    map.once('load', markReady);
    map.once('idle', () => {
      if (!styleReadyRef.current) return;
      const safe = findNearestSafePosition(
        map,
        posRef.current,
        blockingLayersRef.current,
        bridgeLayersRef.current,
        walkableLayersRef.current
      );
      if (safe.lng !== posRef.current.lng || safe.lat !== posRef.current.lat) {
        posRef.current = safe;
        map.jumpTo({ center: [safe.lng, safe.lat] });
      }
      if (carRef.current && !carRef.current.occupied) carRef.current = null;
    });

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

    // Resize lighting canvas to match viewport
    const syncLightingCanvasSize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      for (const lc of [lightCanvasRef.current, carCanvasRef.current, facadeCanvasRef.current]) {
        if (lc && (lc.width !== w || lc.height !== h)) {
          lc.width = w;
          lc.height = h;
        }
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
      ctx.fillStyle = '#a9a58f';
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
      ctx.strokeStyle = '#4e5952';
      ctx.lineWidth = 4;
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

      // Enter / exit the test car with Cross / ACT / Space
      if (input.confirmPressed) {
        const car = carRef.current;
        if (car?.occupied) {
          car.occupied = false;
          car.speed = 0;
          const side = metersToLngLatDelta(4.5, 0, posRef.current.lat);
          const exitPos = {
            lng: posRef.current.lng + side.dLng,
            lat: posRef.current.lat,
          };
          posRef.current = findNearestSafePosition(
            map,
            exitPos,
            blockingLayersRef.current,
            bridgeLayersRef.current,
            walkableLayersRef.current
          );
          callbacksRef.current.onVehicleAction('You got out of the car.');
        } else if (car) {
          const dx =
            (car.position.lng - posRef.current.lng) *
            111320 *
            Math.cos((posRef.current.lat * Math.PI) / 180);
          const dy = (car.position.lat - posRef.current.lat) * 111320;
          if (Math.hypot(dx, dy) < 12) {
            car.occupied = true;
            posRef.current = { ...car.position };
            map.jumpTo({ center: [posRef.current.lng, posRef.current.lat] });
            callbacksRef.current.onVehicleAction(
              'Driving! Stick up = gas, down = brake/reverse, left/right = steer. Cross = get out.'
            );
          } else {
            callbacksRef.current.onConfirmAction();
          }
        } else {
          callbacksRef.current.onConfirmAction();
        }
      }
      if (input.cancelPressed) callbacksRef.current.onCancelAction();
      if (input.menuPressed) callbacksRef.current.onMenuAction();
      if (input.worldMapPressed) callbacksRef.current.onWorldMapAction();

      const speedMag = Math.hypot(input.x, input.y);
      const driving = Boolean(carRef.current?.occupied);
      const isMoving = driving
        ? Math.abs(carRef.current?.speed ?? 0) > 0.4
        : speedMag > 0.04;
      const isRunning = !driving && isMoving && input.run;

      if (driving && carRef.current) {
        const car = carRef.current;
        const throttle = -input.y; // stick up = gas
        if (throttle > 0.05) car.speed += throttle * 11 * dt;
        else if (throttle < -0.05) car.speed += throttle * 14 * dt;
        else car.speed -= car.speed * Math.min(1, 1.6 * dt);
        car.speed = Math.max(-CAR_REVERSE_SPEED, Math.min(CAR_MAX_SPEED, car.speed));
        if (Math.abs(car.speed) > 0.3) {
          car.heading += input.x * dt * 1.55 * Math.sign(car.speed) *
            Math.min(1, Math.abs(car.speed) / 7);
        }
        const dxM = Math.sin(car.heading) * car.speed * dt;
        const dyM = Math.cos(car.heading) * car.speed * dt;
        const d = metersToLngLatDelta(dxM, dyM, posRef.current.lat);
        const nextPos = resolveMovementWithSlide(
          map,
          posRef.current,
          d.dLng,
          d.dLat,
          blockingLayersRef.current,
          bridgeLayersRef.current,
          walkableLayersRef.current
        );
        if (nextPos.lng === posRef.current.lng && nextPos.lat === posRef.current.lat) {
          car.speed *= 0.25; // bumped building / grass / water
        }
        posRef.current = nextPos;
        car.position = { ...nextPos };
        map.jumpTo({ center: [nextPos.lng, nextPos.lat] });
        facingRef.current =
          Math.abs(Math.sin(car.heading)) > Math.abs(Math.cos(car.heading))
            ? Math.sin(car.heading) > 0
              ? 'right'
              : 'left'
            : Math.cos(car.heading) > 0
              ? 'up'
              : 'down';
      }

      if (!driving && isMoving) {
        // Update facing based on dominant axis
        if (Math.abs(input.x) > Math.abs(input.y)) {
          facingRef.current = input.x > 0 ? 'right' : 'left';
        } else {
          facingRef.current = input.y > 0 ? 'down' : 'up';
        }

        const speedMps = (isRunning ? RUN_SPEED_MPS : WALK_SPEED_MPS) * Math.min(1, speedMag);
        // Screen input rotated into world by camera bearing (streets aligned)
        const br = (FIXED_BEARING * Math.PI) / 180;
        const screenEast = input.x;
        const screenNorth = -input.y;
        const dxMeters =
          (screenEast * Math.cos(br) + screenNorth * Math.sin(br)) * speedMps * dt;
        const dyMeters =
          (-screenEast * Math.sin(br) + screenNorth * Math.cos(br)) * speedMps * dt;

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
              bridgeLayersRef.current,
              walkableLayersRef.current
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

      // Spawn the red test car on the street near the hero
      if (!carRef.current && styleReadyRef.current) {
        const off = metersToLngLatDelta(10, 3, posRef.current.lat);
        const spot = findNearestSafePosition(
          map,
          { lng: posRef.current.lng + off.dLng, lat: posRef.current.lat + off.dLat },
          blockingLayersRef.current,
          bridgeLayersRef.current,
          roadLayersRef.current
        );
        carRef.current = {
          position: spot,
          heading: (FIXED_BEARING * Math.PI) / 180,
          speed: 0,
          occupied: false,
        };
      }

      // Building occlusion fade: fade what blocks the hero at screen center
      if (styleReadyRef.current && map.getLayer('building-3d')) {
        const cxp = container.clientWidth / 2;
        const cyp = container.clientHeight / 2;
        const hits = map.queryRenderedFeatures([cxp, cyp], {
          layers: ['building-3d'],
        });
        const nextFaded = new Set<string | number>();
        for (const f of hits) {
          if (f.id !== undefined && f.id !== null) nextFaded.add(f.id);
        }
        for (const id of fadedIdsRef.current) {
          if (!nextFaded.has(id)) {
            map.setFeatureState(
              { source: 'openmaptiles', sourceLayer: 'building', id },
              { faded: false }
            );
          }
        }
        for (const id of nextFaded) {
          if (!fadedIdsRef.current.has(id)) {
            map.setFeatureState(
              { source: 'openmaptiles', sourceLayer: 'building', id },
              { faded: true }
            );
          }
        }
        fadedIdsRef.current = nextFaded;
      }

      // Facade windows/doors overlay on south-facing building walls
      const facadeCanvas = facadeCanvasRef.current;
      if (facadeCanvas && styleReadyRef.current) {
        const fctx = facadeCanvas.getContext('2d');
        if (fctx) {
          fctx.clearRect(0, 0, facadeCanvas.width, facadeCanvas.height);
          const feats = map.queryRenderedFeatures(undefined, {
            layers: ['building-3d'],
          });
          const seen = new Set<string>();
          for (const f of feats) {
            const key = String(f.id ?? JSON.stringify(f.geometry).slice(0, 80));
            if (seen.has(key)) continue;
            seen.add(key);
            if (f.geometry.type !== 'Polygon') continue;
            const ring = f.geometry.coordinates[0] as number[][];
            if (!ring || ring.length < 4) continue;
            const heightM = Math.max(
              7,
              Number(f.properties?.render_height ?? 8) || 8
            );
            const hPx = heightM * 4.1;
            let cxm = 0;
            let cym = 0;
            for (const c of ring) {
              cxm += c[0];
              cym += c[1];
            }
            cxm /= ring.length;
            cym /= ring.length;
            const centroidPt = map.project([cxm, cym]);
            // Roof detail: parapet, AC units, vents (Blender look)
            const roofPts = ring.map((c) => {
              const pt = map.project([c[0], c[1]]);
              return { x: pt.x, y: pt.y - hPx };
            });
            fctx.beginPath();
            roofPts.forEach((pt, idx) =>
              idx === 0 ? fctx.moveTo(pt.x, pt.y) : fctx.lineTo(pt.x, pt.y)
            );
            fctx.closePath();
            fctx.strokeStyle = 'rgba(32,36,44,0.85)';
            fctx.lineWidth = 5;
            fctx.stroke();
            fctx.strokeStyle = 'rgba(255,255,255,0.35)';
            fctx.lineWidth = 2;
            fctx.stroke();
            const seed = key.length * 31 + Math.round(cxm * 10000);
            for (let k = 0; k < 3; k++) {
              const ax = centroidPt.x + ((seed >> (k * 4)) % 90) - 45;
              const ay = centroidPt.y - hPx + ((seed >> (k * 5 + 2)) % 60) - 30;
              fctx.fillStyle = 'rgba(20,24,30,0.35)';
              fctx.fillRect(ax - 14, ay - 8, 30, 18);
              fctx.fillStyle = '#9aa3ad';
              fctx.fillRect(ax - 16, ay - 11, 30, 18);
              fctx.fillStyle = '#6e7780';
              fctx.fillRect(ax - 12, ay - 7, 22, 10);
            }
            for (let i = 0; i < ring.length - 1; i++) {
              const a = ring[i];
              const b = ring[i + 1];
              const pa = map.project([a[0], a[1]]);
              const pb = map.project([b[0], b[1]]);
              // front walls only: edge midpoint below centroid on screen
              if ((pa.y + pb.y) / 2 < centroidPt.y - 4) continue;
              const edgeLen = Math.hypot(pb.x - pa.x, pb.y - pa.y);
              if (edgeLen < 17) continue;
              const cols = Math.max(1, Math.floor(edgeLen / 19));
              const rows = Math.max(1, Math.floor(hPx / 19));
              for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                  const u = (c + 0.5) / cols;
                  const gx = pa.x + (pb.x - pa.x) * u;
                  const gy = pa.y + (pb.y - pa.y) * u;
                  const wy = gy - ((r + 0.62) / rows) * hPx;
                  if (wy < -20 || wy > facadeCanvas.height + 20) continue;
                  fctx.fillStyle = '#e8e2d2';
                  fctx.fillRect(gx - 7, wy - 10, 14, 20);
                  fctx.fillStyle =
                    (r * 7 + c * 3 + key.length) % 6 === 0 ? '#d9a441' : '#26384c';
                  fctx.fillRect(gx - 6, wy - 9, 12, 18);
                  fctx.fillStyle = 'rgba(255,255,255,0.8)';
                  fctx.fillRect(gx - 1, wy - 9, 2, 18);
                }
              }
              // storefront awning + sign + door on long front walls
              if (edgeLen > 90) {
                const mx0 = (pa.x + pb.x) / 2;
                const my0 = (pa.y + pb.y) / 2;
                fctx.fillStyle = '#f2c230';
                fctx.fillRect(mx0 - edgeLen * 0.31, my0 - 62, edgeLen * 0.62, 16);
                fctx.fillStyle = '#0f766e';
                fctx.beginPath();
                fctx.moveTo(mx0 - edgeLen * 0.36, my0 - 42);
                fctx.lineTo(mx0 + edgeLen * 0.36, my0 - 42);
                fctx.lineTo(mx0 + edgeLen * 0.32, my0 - 24);
                fctx.lineTo(mx0 - edgeLen * 0.32, my0 - 24);
                fctx.closePath();
                fctx.fill();
              }
              if (edgeLen > 55) {
                const mx = (pa.x + pb.x) / 2;
                const my = (pa.y + pb.y) / 2;
                fctx.fillStyle = '#e8e2d2';
                fctx.fillRect(mx - 8, my - 24, 16, 24);
                fctx.fillStyle = '#7f1d1d';
                fctx.fillRect(mx - 6, my - 22, 12, 22);
              }
            }
          }
          // Manholes along street centerlines
          const roadFeats = map.queryRenderedFeatures(undefined, {
            layers: roadLayersRef.current,
          });
          const drawnManholes: Array<{ x: number; y: number }> = [];
          for (const rf of roadFeats) {
            if (rf.geometry.type !== 'LineString') continue;
            for (const coord of rf.geometry.coordinates as number[][]) {
              const pt = map.project([coord[0], coord[1]]);
              if (pt.x < -20 || pt.y < -20 || pt.x > facadeCanvas.width + 20 || pt.y > facadeCanvas.height + 20) continue;
              if (drawnManholes.some((m) => Math.hypot(m.x - pt.x, m.y - pt.y) < 150)) continue;
              drawnManholes.push(pt);
              fctx.fillStyle = '#2c3330';
              fctx.beginPath();
              fctx.ellipse(pt.x, pt.y, 13, 8, 0, 0, Math.PI * 2);
              fctx.fill();
              fctx.strokeStyle = '#7d8680';
              fctx.lineWidth = 3;
              fctx.stroke();
            }
          }
          // Traffic lights at intersection corners (shared road endpoints)
          const endpoints: Array<{ x: number; y: number; n: number }> = [];
          for (const rf of roadFeats) {
            if (rf.geometry.type !== 'LineString') continue;
            const coords = rf.geometry.coordinates as number[][];
            for (const coord of [coords[0], coords[coords.length - 1]]) {
              if (!coord) continue;
              const pt = map.project([coord[0], coord[1]]);
              const found = endpoints.find((e) => Math.hypot(e.x - pt.x, e.y - pt.y) < 26);
              if (found) found.n += 1;
              else endpoints.push({ x: pt.x, y: pt.y, n: 1 });
            }
          }
          for (const e of endpoints) {
            if (e.n < 3) continue;
            if (e.x < 0 || e.y < 0 || e.x > facadeCanvas.width || e.y > facadeCanvas.height) continue;
            const lx = e.x + 58;
            const ly = e.y + 34;
            fctx.strokeStyle = '#22262c';
            fctx.lineWidth = 5;
            fctx.beginPath();
            fctx.moveTo(lx, ly);
            fctx.lineTo(lx, ly - 58);
            fctx.stroke();
            fctx.fillStyle = '#14171c';
            fctx.fillRect(lx - 8, ly - 86, 16, 34);
            fctx.fillStyle = '#ef4444';
            fctx.beginPath(); fctx.arc(lx, ly - 77, 4.5, 0, Math.PI * 2); fctx.fill();
            fctx.fillStyle = '#facc15';
            fctx.beginPath(); fctx.arc(lx, ly - 66, 4.5, 0, Math.PI * 2); fctx.fill();
            fctx.fillStyle = '#22c55e';
            fctx.beginPath(); fctx.arc(lx, ly - 55, 4.5, 0, Math.PI * 2); fctx.fill();
          }
        }
      }

      // Draw test car under hero
      const carCanvas = carCanvasRef.current;
      if (carCanvas) {
        const cctx = carCanvas.getContext('2d');
        if (cctx) {
          cctx.clearRect(0, 0, carCanvas.width, carCanvas.height);
          const car = carRef.current;
          if (car) {
            const pt = map.project([car.position.lng, car.position.lat]);
            drawTestCar(
              cctx,
              pt.x,
              pt.y,
              car.heading - (FIXED_BEARING * Math.PI) / 180,
              car.occupied,
              pixelModeRef.current === '32bit' ? 1.95 : 1.6
            );
            if (!car.occupied) {
              const dx =
                (car.position.lng - posRef.current.lng) *
                111320 *
                Math.cos((posRef.current.lat * Math.PI) / 180);
              const dy = (car.position.lat - posRef.current.lat) * 111320;
              if (Math.hypot(dx, dy) < 12) {
                cctx.fillStyle = '#fbbf24';
                cctx.font = 'bold 13px monospace';
                cctx.textAlign = 'center';
                cctx.fillText('ACT / X = DRIVE', pt.x, pt.y - 48);
              }
            }
          }
        }
      }

      // Draw 16-bit Hero Sprite at screen center (hidden while driving)
      const heroCanvas = heroCanvasRef.current;
      if (heroCanvas) {
        heroCanvas.style.opacity = driving ? '0' : '1';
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
        pixelMode === '32bit' || pixelMode === 'smooth'
          ? 'smooth-canvas-mode'
          : 'pixel-canvas-mode'
      }`}
    >
      {/* MapLibre Vector Canvas Container */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Building facade windows overlay */}
      <canvas
        ref={facadeCanvasRef}
        className={`fixed inset-0 z-[8] pointer-events-none ${pixelMode === '32bit' ? '' : 'pixelated'}`}
        aria-label="Building windows"
      />

      {/* Test car overlay */}
      <canvas
        ref={carCanvasRef}
        className={`fixed inset-0 z-[9] pointer-events-none ${pixelMode === '32bit' ? '' : 'pixelated'}`}
        aria-label="Red test car"
      />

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
        className={`fixed left-1/2 top-1/2 z-10 pointer-events-none ${pixelMode === '32bit' ? '' : 'pixelated'}`}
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
