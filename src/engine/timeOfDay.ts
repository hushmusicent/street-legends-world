import type { Map as MapLibreMap } from 'maplibre-gl';
import type { TimePhase, TimePreviewMode } from '../types/game';

export function getRealLocalTimeString(date: Date = new Date()): string {
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getRealSolarPhase(date: Date = new Date()): TimePhase {
  const hour = date.getHours() + date.getMinutes() / 60;
  if (hour >= 6.5 && hour < 17.5) {
    return 'day';
  }
  if ((hour >= 5 && hour < 6.5) || (hour >= 17.5 && hour < 20)) {
    return 'dusk';
  }
  return 'night';
}

export function resolveEffectivePhase(
  previewMode: TimePreviewMode,
  date: Date = new Date()
): TimePhase {
  if (previewMode === 'real') {
    return getRealSolarPhase(date);
  }
  return previewMode;
}

interface ScreenDot {
  x: number;
  y: number;
}

/**
 * Collects deterministic streetlight positions along visible roads in screen coordinates.
 */
function sampleStreetlightDots(
  map: MapLibreMap,
  roadLayers: string[],
  width: number,
  height: number
): ScreenDot[] {
  if (roadLayers.length === 0 || map.getZoom() < 14) return [];

  const features = map.queryRenderedFeatures(
    [
      [0, 0],
      [width, height],
    ],
    { layers: roadLayers }
  );

  const dots: ScreenDot[] = [];
  const seenBuckets = new Set<string>();
  const minGridSpacing = 62; // px spacing so lights form tidy urban lamps without clutter

  const pushCoord = (lng: number, lat: number) => {
    const p = map.project([lng, lat]);
    if (p.x < -20 || p.y < -20 || p.x > width + 20 || p.y > height + 20) return;
    const gx = Math.round(p.x / minGridSpacing);
    const gy = Math.round(p.y / minGridSpacing);
    const key = `${gx}:${gy}`;
    if (seenBuckets.has(key)) return;
    seenBuckets.add(key);
    dots.push({ x: p.x, y: p.y });
  };

  for (let i = 0; i < features.length && dots.length < 90; i++) {
    const geom = features[i].geometry;
    if (geom.type === 'LineString') {
      const coords = geom.coordinates;
      for (let j = 0; j < coords.length; j += 2) {
        pushCoord(coords[j][0], coords[j][1]);
      }
    } else if (geom.type === 'MultiLineString') {
      for (const line of geom.coordinates) {
        for (let j = 0; j < line.length; j += 2) {
          pushCoord(line[j][0], line[j][1]);
        }
      }
    }
  }

  return dots;
}

/**
 * Draws atmospheric Day / Dusk / Night lighting onto the fullscreen lighting canvas.
 * At night, punches a soft radial light circle around the centered hero and renders
 * glowing streetlight dots along real roads.
 */
export function renderTimeLightingOverlay(
  canvas: HTMLCanvasElement,
  phase: TimePhase,
  map: MapLibreMap | null,
  roadLayers: string[]
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const width = canvas.width;
  const height = canvas.height;
  if (width === 0 || height === 0) return;

  ctx.clearRect(0, 0, width, height);

  if (phase === 'day') {
    return;
  }

  const centerX = width / 2;
  const centerY = height / 2;

  if (phase === 'dusk') {
    // Warm golden-orange sunset wash
    ctx.fillStyle = 'rgba(218, 96, 32, 0.22)';
    ctx.fillRect(0, 0, width, height);

    const sunGlow = ctx.createRadialGradient(
      centerX,
      centerY,
      20,
      centerX,
      centerY,
      Math.max(width, height) * 0.55
    );
    sunGlow.addColorStop(0, 'rgba(255, 200, 110, 0.08)');
    sunGlow.addColorStop(1, 'rgba(28, 16, 48, 0.28)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  // NIGHT MODE: dark blue veil + soft player light circle + glowing road streetlights
  const streetlights = map ? sampleStreetlightDots(map, roadLayers, width, height) : [];

  ctx.save();
  ctx.fillStyle = 'rgba(8, 16, 48, 0.64)';
  ctx.fillRect(0, 0, width, height);

  // Punch soft warm light circle around centered player
  ctx.globalCompositeOperation = 'destination-out';
  const playerCutout = ctx.createRadialGradient(centerX, centerY, 18, centerX, centerY, 155);
  playerCutout.addColorStop(0, 'rgba(0, 0, 0, 0.92)');
  playerCutout.addColorStop(0.5, 'rgba(0, 0, 0, 0.45)');
  playerCutout.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = playerCutout;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 155, 0, Math.PI * 2);
  ctx.fill();

  // Punch smaller soft pools around road streetlights
  for (const dot of streetlights) {
    const lampCutout = ctx.createRadialGradient(dot.x, dot.y, 2, dot.x, dot.y, 38);
    lampCutout.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
    lampCutout.addColorStop(0.6, 'rgba(0, 0, 0, 0.3)');
    lampCutout.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = lampCutout;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, 38, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Warm lantern glow around player
  const warmPlayerHalo = ctx.createRadialGradient(centerX, centerY, 8, centerX, centerY, 120);
  warmPlayerHalo.addColorStop(0, 'rgba(255, 224, 150, 0.14)');
  warmPlayerHalo.addColorStop(1, 'rgba(255, 224, 150, 0)');
  ctx.fillStyle = warmPlayerHalo;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 120, 0, Math.PI * 2);
  ctx.fill();

  // Draw crisp glowing streetlight dots along roads
  for (const dot of streetlights) {
    const halo = ctx.createRadialGradient(dot.x, dot.y, 1, dot.x, dot.y, 18);
    halo.addColorStop(0, 'rgba(255, 220, 110, 0.55)');
    halo.addColorStop(1, 'rgba(255, 190, 60, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, 18, 0, Math.PI * 2);
    ctx.fill();

    // Crisp pixel lamp core
    ctx.fillStyle = '#ffe58f';
    ctx.fillRect(Math.round(dot.x) - 2, Math.round(dot.y) - 2, 4, 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(dot.x) - 1, Math.round(dot.y) - 1, 2, 2);
  }
}
