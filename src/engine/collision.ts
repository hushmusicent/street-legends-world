import type { Map as MapLibreMap, PointLike } from 'maplibre-gl';
import type { BuildingFootprintRef, Coordinates } from '../types/game';

const EARTH_METERS_PER_DEG_LAT = 111320;

export function metersToLngLatDelta(
  dxMeters: number,
  dyMeters: number,
  latitude: number
): { dLng: number; dLat: number } {
  const cosLat = Math.max(0.1, Math.cos((latitude * Math.PI) / 180));
  const dLat = dyMeters / EARTH_METERS_PER_DEG_LAT;
  const dLng = dxMeters / (EARTH_METERS_PER_DEG_LAT * cosLat);
  return { dLng, dLat };
}

/**
 * Checks if a candidate world coordinate is blocked by a building or unbridged water.
 */
export function isPositionBlocked(
  map: MapLibreMap,
  lng: number,
  lat: number,
  blockingLayers: string[],
  bridgeLayers: string[],
  walkableLayers: string[] = []
): boolean {
  if (blockingLayers.length === 0 && walkableLayers.length === 0) return false;

  const pt = map.project([lng, lat]);
  const hitRadius = 5;
  const bbox: [PointLike, PointLike] = [
    [pt.x - hitRadius, pt.y - hitRadius],
    [pt.x + hitRadius, pt.y + hitRadius],
  ];

  const hits = blockingLayers.length
    ? map.queryRenderedFeatures(bbox, { layers: blockingLayers })
    : [];
  // Streets/sidewalks/crosswalks/paths only: grass, lots and blocks block.
  if (walkableLayers.length > 0) {
    const walkHits = map.queryRenderedFeatures(bbox, { layers: walkableLayers });
    if (walkHits.length === 0) return true;
  }
  if (hits.length === 0) return false;

  const hitsBuilding = hits.some((f) => f.layer.id === 'building');
  if (hitsBuilding) return true;

  const hitsWater = hits.some(
    (f) =>
      f.layer.id === 'water' ||
      f.layer.id === 'waterway_river' ||
      f.layer.id === 'waterway_other'
  );

  if (hitsWater) {
    if (bridgeLayers.length > 0) {
      const bridgeHits = map.queryRenderedFeatures(bbox, { layers: bridgeLayers });
      if (bridgeHits.length > 0) {
        return false; // Bridges over rivers/canals are walkable
      }
    }
    return true;
  }

  return false;
}

/**
 * Resolves movement with smooth wall-sliding along buildings and shorelines.
 */
export function resolveMovementWithSlide(
  map: MapLibreMap,
  current: Coordinates,
  dLng: number,
  dLat: number,
  blockingLayers: string[],
  bridgeLayers: string[],
  walkableLayers: string[] = []
): Coordinates {
  const targetLng = current.lng + dLng;
  const targetLat = current.lat + dLat;

  if (!isPositionBlocked(map, targetLng, targetLat, blockingLayers, bridgeLayers, walkableLayers)) {
    return { lng: targetLng, lat: targetLat };
  }

  // Slide horizontally along wall
  if (
    Math.abs(dLng) > 1e-10 &&
    !isPositionBlocked(map, targetLng, current.lat, blockingLayers, bridgeLayers, walkableLayers)
  ) {
    return { lng: targetLng, lat: current.lat };
  }

  // Slide vertically along wall
  if (
    Math.abs(dLat) > 1e-10 &&
    !isPositionBlocked(map, current.lng, targetLat, blockingLayers, bridgeLayers, walkableLayers)
  ) {
    return { lng: current.lng, lat: targetLat };
  }

  return current;
}

/**
 * Finds the nearest unobstructed coordinate around a spawn/teleport target so the
 * hero never spawns inside a building footprint or river.
 */
export function findNearestSafePosition(
  map: MapLibreMap,
  target: Coordinates,
  blockingLayers: string[],
  bridgeLayers: string[],
  walkableLayers: string[] = []
): Coordinates {
  if (!isPositionBlocked(map, target.lng, target.lat, blockingLayers, bridgeLayers, walkableLayers)) {
    return target;
  }

  const radiiMeters = [3, 6, 10, 15, 22, 32, 45, 62, 85, 115];
  const angles = 16;

  for (const r of radiiMeters) {
    for (let i = 0; i < angles; i++) {
      const theta = (i / angles) * Math.PI * 2;
      const dx = Math.cos(theta) * r;
      const dy = Math.sin(theta) * r;
      const { dLng, dLat } = metersToLngLatDelta(dx, dy, target.lat);
      const candidateLng = target.lng + dLng;
      const candidateLat = target.lat + dLat;
      if (!isPositionBlocked(map, candidateLng, candidateLat, blockingLayers, bridgeLayers, walkableLayers)) {
        return { lng: candidateLng, lat: candidateLat };
      }
    }
  }

  return target;
}

/**
 * Step 2 extension hook: queries nearby building footprint preserving its id/type
 * so future doors and store/house interiors can bind to real buildings.
 */
export function queryBuildingInFront(
  map: MapLibreMap,
  lng: number,
  lat: number
): BuildingFootprintRef | null {
  if (!map.getLayer('building')) return null;
  const pt = map.project([lng, lat]);
  const features = map.queryRenderedFeatures(
    [
      [pt.x - 18, pt.y - 18],
      [pt.x + 18, pt.y + 18],
    ],
    { layers: ['building'] }
  );

  if (features.length === 0) return null;
  const f = features[0];
  return {
    featureId: f.id,
    buildingType: String(f.properties?.class ?? f.properties?.type ?? 'building'),
    center: { lng, lat },
  };
}
