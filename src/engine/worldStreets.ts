import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

/**
 * Real world streets from OpenFreeMap (OpenStreetMap data).
 * Fetches vector tiles around the board center, decodes the
 * transportation layer, and returns road centerlines in meters
 * east/north of the origin.
 */
export interface LatLng {
  lat: number;
  lng: number;
}

const TILE_Z = 14;
let tileTemplate: string | null = null;
const tileCache = new Map<string, number[][][]>();

async function getTemplate(): Promise<string> {
  if (tileTemplate) return tileTemplate;
  const res = await fetch('https://tiles.openfreemap.org/planet');
  const json = await res.json();
  tileTemplate = json.tiles[0] as string;
  return tileTemplate;
}

function tileXY(lat: number, lng: number, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}

const ROAD_CLASSES = new Set([
  'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'bridge',
]);

export async function fetchWorldRoads(origin: LatLng): Promise<number[][][]> {
  const template = await getTemplate();
  const center = tileXY(origin.lat, origin.lng, TILE_Z);
  const roads: number[][][] = [];
  const jobs: Promise<void>[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = center.x + dx;
      const ty = center.y + dy;
      const key = `${TILE_Z}/${tx}/${ty}`;
      const cached = tileCache.get(key);
      if (cached) {
        roads.push(...cached);
        continue;
      }
      jobs.push(
        (async () => {
          const url = template
            .replace('{z}', String(TILE_Z))
            .replace('{x}', String(tx))
            .replace('{y}', String(ty));
          const res = await fetch(url);
          if (!res.ok) return;
          const buf = await res.arrayBuffer();
          const tile = new VectorTile(new PbfReader(new Uint8Array(buf)));
          const layer = tile.layers['transportation'];
          const tileRoads: number[][][] = [];
          if (layer) {
            for (let i = 0; i < layer.length; i++) {
              const feature = layer.feature(i);
              const cls = String(feature.properties.class ?? '');
              if (!ROAD_CLASSES.has(cls)) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              const lines =
                geo.geometry.type === 'LineString'
                  ? [geo.geometry.coordinates]
                  : geo.geometry.type === 'MultiLineString'
                    ? geo.geometry.coordinates
                    : [];
              for (const line of lines) {
                tileRoads.push(
                  (line as number[][]).map(([lng, lat]) => [
                    (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
                    (lat - origin.lat) * 110540,
                  ])
                );
              }
            }
          }
          tileCache.set(key, tileRoads);
          roads.push(...tileRoads);
        })().catch(() => undefined)
      );
    }
  }
  await Promise.all(jobs);
  return roads;
}
