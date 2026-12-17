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
export interface StreetLabel { name: string; x: number; y: number; angle: number }
export interface Building { polygon: number[][]; height: number; colour: string }
export interface Terrain { polygon: number[][]; kind: string }
export interface GasStation { x: number; y: number; name: string }
export interface WorldStreets { roads: number[][][]; labels: StreetLabel[]; roundabouts: Array<{x:number;y:number}>; buildings: Building[]; gasStations: GasStation[]; whackDonalds: GasStation[]; burgerQueens: GasStation[]; tacoHells: GasStation[]; dizzys: GasStation[]; pizzaFaces: GasStation[]; cfks: GasStation[]; diners: GasStation[]; gasEats: GasStation[]; policeStations: GasStation[]; prisons: GasStation[]; hospitals: GasStation[]; fireStations: GasStation[]; groceries: GasStation[]; pharmacies: GasStation[]; carLots: GasStation[]; malls: GasStation[]; motels: GasStation[]; hotels: GasStation[]; bars: GasStation[]; clubs: GasStation[]; airports: GasStation[]; schools: GasStation[]; colleges: GasStation[]; stadiums: GasStation[]; soccers: GasStation[]; arenas: GasStation[]; ballparks: GasStation[]; funParks: GasStation[]; libraries: GasStation[]; dollarStores: GasStation[]; banks: GasStation[]; casinos: GasStation[]; railroads: GasStation[]; subways: GasStation[]; trailerParks: GasStation[]; busStations: GasStation[]; subwayLines: number[][][]; railways: number[][][]; terrain: Terrain[] }
const tileCache = new Map<string, WorldStreets>();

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

export async function fetchWorldRoads(origin: LatLng): Promise<WorldStreets> {
  const template = await getTemplate();
  const center = tileXY(origin.lat, origin.lng, TILE_Z);
  const roads: number[][][] = [];
  const labels: StreetLabel[] = [];
  const roundabouts: Array<{x:number;y:number}> = [];
  const buildings: Building[] = [];
  const gasStations: GasStation[] = [];
  const whackDonalds: GasStation[] = [];
  const burgerQueens: GasStation[] = [];
  const tacoHells: GasStation[] = [];
  const dizzys: GasStation[] = [];
  const pizzaFaces: GasStation[] = [];
  const cfks: GasStation[] = [];
  const diners: GasStation[] = [];
  const gasEats: GasStation[] = [];
  const policeStations: GasStation[] = [];
  const prisons: GasStation[] = [];
  const hospitals: GasStation[] = [];
  const fireStations: GasStation[] = [];
  const groceries: GasStation[] = [];
  const pharmacies: GasStation[] = [];
  const carLots: GasStation[] = [];
  const malls: GasStation[] = [];
  const motels: GasStation[] = [];
  const hotels: GasStation[] = [];
  const bars: GasStation[] = [];
  const clubs: GasStation[] = [];
  const airports: GasStation[] = [];
  const schools: GasStation[] = [];
  const colleges: GasStation[] = [];
  const stadiums: GasStation[] = []; const soccers: GasStation[] = []; const arenas: GasStation[] = []; const ballparks: GasStation[] = []; const funParks: GasStation[] = [];
  const libraries: GasStation[] = [];
  const dollarStores: GasStation[] = [];
  const banks: GasStation[] = []; const casinos: GasStation[] = [];
  const railroads: GasStation[] = [];
  const subways: GasStation[] = [];
  const trailerParks: GasStation[] = [];
  const busStations: GasStation[] = [];
  const subwayLines: number[][][] = [];
  const railways: number[][][] = [];
  const terrain: Terrain[] = [];
  const jobs: Promise<void>[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = center.x + dx;
      const ty = center.y + dy;
      const key = `${TILE_Z}/${tx}/${ty}`;
      const cached = tileCache.get(key);
      if (cached) {
        roads.push(...cached.roads);
        labels.push(...cached.labels);
        roundabouts.push(...cached.roundabouts);
        buildings.push(...cached.buildings);
        terrain.push(...cached.terrain ?? []);
        gasStations.push(...cached.gasStations);
        whackDonalds.push(...cached.whackDonalds ?? []);
        burgerQueens.push(...cached.burgerQueens ?? []);
        tacoHells.push(...cached.tacoHells ?? []);
        dizzys.push(...cached.dizzys ?? []);
        pizzaFaces.push(...cached.pizzaFaces ?? []);
        cfks.push(...cached.cfks ?? []);
        diners.push(...cached.diners ?? []);
        gasEats.push(...cached.gasEats ?? []);
        policeStations.push(...cached.policeStations ?? []);
        prisons.push(...cached.prisons ?? []);
        hospitals.push(...cached.hospitals ?? []);
        fireStations.push(...cached.fireStations ?? []);
        groceries.push(...cached.groceries ?? []);
        pharmacies.push(...cached.pharmacies ?? []);
        carLots.push(...cached.carLots ?? []);
        malls.push(...cached.malls ?? []);
        motels.push(...cached.motels ?? []);
        hotels.push(...cached.hotels ?? []);
        bars.push(...cached.bars ?? []);
        clubs.push(...cached.clubs ?? []);
        airports.push(...cached.airports ?? []);
        schools.push(...cached.schools ?? []);
        colleges.push(...cached.colleges ?? []);
        stadiums.push(...cached.stadiums ?? []); soccers.push(...cached.soccers ?? []); arenas.push(...cached.arenas ?? []); ballparks.push(...cached.ballparks ?? []); funParks.push(...cached.funParks ?? []);
        libraries.push(...cached.libraries ?? []);
        dollarStores.push(...cached.dollarStores ?? []);
        banks.push(...cached.banks ?? []); casinos.push(...cached.casinos ?? []);
        railroads.push(...cached.railroads ?? []);
        subways.push(...cached.subways ?? []);
        trailerParks.push(...cached.trailerParks ?? []);
        busStations.push(...cached.busStations ?? []);
        subwayLines.push(...cached.subwayLines ?? []);
        railways.push(...cached.railways ?? []);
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
          const tileLabels: StreetLabel[] = [];
          const tileRoundabouts: Array<{x:number;y:number}> = [];
          const tileBuildings: Building[] = [];
          const tileTerrain: Terrain[] = [];
          const tileGas: GasStation[] = [];
          const tileWhack: GasStation[] = [];
          const tileBurger: GasStation[] = [];
          const tileTaco: GasStation[] = [];
          const tileDizzy: GasStation[] = [];
          const tilePizza: GasStation[] = [];
          const tileCfk: GasStation[] = [];
          const tileDiner: GasStation[] = [];
          const tileGasEat: GasStation[] = [];
          const tilePolice: GasStation[] = [];
          const tilePrison: GasStation[] = [];
          const tileHospital: GasStation[] = [];
          const tileFire: GasStation[] = [];
          const tileGrocery: GasStation[] = [];
          const tilePharmacy: GasStation[] = [];
          const tileCarLot: GasStation[] = [];
          const tileMall: GasStation[] = [];
          const tileMotel: GasStation[] = [];
          const tileHotel: GasStation[] = [];
          const tileBar: GasStation[] = [];
          const tileClub: GasStation[] = [];
          const tileAirport: GasStation[] = [];
          const tileSchool: GasStation[] = [];
          const tileCollege: GasStation[] = [];
          const tileStadium: GasStation[] = []; const tileSoccer: GasStation[] = []; const tileArena: GasStation[] = []; const tileBallpark: GasStation[] = []; const tileFunPark: GasStation[] = [];
          const tileLibrary: GasStation[] = [];
          const tileDollar: GasStation[] = [];
          const tileBank: GasStation[] = []; const tileCasino: GasStation[] = [];
          const tileRailroad: GasStation[] = [];
          const tileSubway: GasStation[] = [];
          const tileTrailer: GasStation[] = [];
          const tileBus: GasStation[] = [];
          const tileSubwayLines: number[][][] = [];
          const tileRailways: number[][][] = [];
          if (layer) {
            for (let i = 0; i < layer.length; i++) {
              const feature = layer.feature(i);
              const cls = String(feature.properties.class ?? '');
              if ((cls === 'rail' && !['subway','light_rail','tram','monorail'].includes(String(feature.properties.subclass ?? ''))) || (cls === 'transit' && String(feature.properties.subclass ?? '') === 'subway')) {
                const geo = feature.toGeoJSON(tx, ty, TILE_Z);
                const lines = geo.geometry.type === 'LineString' ? [geo.geometry.coordinates] : geo.geometry.type === 'MultiLineString' ? geo.geometry.coordinates : [];
                for (const line of lines) (cls === 'transit' ? tileSubwayLines : tileRailways).push((line as number[][]).map(([lng, lat]) => [(lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180), (lat - origin.lat) * 110540]));
                continue;
              }
              if (!ROAD_CLASSES.has(cls)) continue;
              const isRoundabout = String(feature.properties.junction ?? '') === 'roundabout';
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              const lines =
                geo.geometry.type === 'LineString'
                  ? [geo.geometry.coordinates]
                  : geo.geometry.type === 'MultiLineString'
                    ? geo.geometry.coordinates
                    : [];
              for (const line of lines) {
                if (isRoundabout && line.length) {
                  const pts = (line as number[][]).map(([lng, lat]) => [
                    (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
                    (lat - origin.lat) * 110540,
                  ]);
                  tileRoundabouts.push({
                    x: pts.reduce((s, q) => s + q[0], 0) / pts.length,
                    y: pts.reduce((s, q) => s + q[1], 0) / pts.length,
                  });
                }
                tileRoads.push(
                  (line as number[][]).map(([lng, lat]) => [
                    (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
                    (lat - origin.lat) * 110540,
                  ])
                );
              }
            }
          }
          const nameLayer = tile.layers['transportation_name'];
          if (nameLayer) {
            for (let i = 0; i < nameLayer.length; i++) {
              const feature = nameLayer.feature(i);
              const name = String(feature.properties.name ?? '');
              if (!name) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              const lines =
                geo.geometry.type === 'LineString'
                  ? [geo.geometry.coordinates]
                  : geo.geometry.type === 'MultiLineString'
                    ? geo.geometry.coordinates
                    : [];
              for (const line of lines) {
                const pts = (line as number[][]).map(([lng, lat]) => [
                  (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
                  (lat - origin.lat) * 110540,
                ]);
                // label every ~140m along the street so names sit on screen
                let acc = 35;
                for (let s = 0; s < pts.length - 1; s++) {
                  const a = pts[s];
                  const b = pts[s + 1];
                  const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
                  acc += segLen;
                  if (acc < 70) continue;
                  acc = 0;
                  tileLabels.push({
                    name,
                    x: (a[0] + b[0]) / 2,
                    y: (a[1] + b[1]) / 2,
                    angle: Math.atan2(-(b[1] - a[1]), b[0] - a[0]),
                  });
                }
              }
            }
          }
          for (const layerName of ['landcover', 'landuse', 'water']) {
            const tLayer = tile.layers[layerName];
            if (!tLayer) continue;
            for (let i = 0; i < tLayer.length; i++) {
              const feature = tLayer.feature(i);
              const kind = layerName === 'water' ? 'water' : String(feature.properties.class ?? '');
              if (!kind) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              const polys = geo.geometry.type === 'Polygon' ? [geo.geometry.coordinates]
                : geo.geometry.type === 'MultiPolygon' ? geo.geometry.coordinates : [];
              for (const poly of polys) {
                const ring = (poly as number[][][])[0];
                if (!ring || ring.length < 3) continue;
                tileTerrain.push({ kind, polygon: ring.map(([lng, lat]) => [
                  (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
                  (lat - origin.lat) * 110540,
                ]) });
              }
            }
          }
          const wwLayer = tile.layers['waterway'];
          if (wwLayer) {
            for (let i = 0; i < wwLayer.length; i++) {
              const feature = wwLayer.feature(i);
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              const lines = geo.geometry.type === 'LineString' ? [geo.geometry.coordinates]
                : geo.geometry.type === 'MultiLineString' ? geo.geometry.coordinates : [];
              for (const line of lines) {
                if (!line || line.length < 2) continue;
                tileTerrain.push({ kind: 'waterway', polygon: (line as number[][]).map(([lng, lat]) => [
                  (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
                  (lat - origin.lat) * 110540,
                ]) });
              }
            }
          }
          const buildingLayer = tile.layers['building'];
          if (buildingLayer) {
            for (let i = 0; i < buildingLayer.length; i++) {
              const feature = buildingLayer.feature(i);
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              const polys =
                geo.geometry.type === 'Polygon'
                  ? [geo.geometry.coordinates]
                  : geo.geometry.type === 'MultiPolygon'
                    ? geo.geometry.coordinates
                    : [];
              const height = Number(
                feature.properties.render_height ?? feature.properties.height ?? 9
              );
              const colour = String(
                feature.properties.colour ?? feature.properties['building:colour'] ?? ''
              );
              for (const poly of polys) {
                const ring = (poly as number[][][])[0];
                if (!ring || ring.length < 3) continue;
                tileBuildings.push({
                  polygon: ring.map(([lng, lat]) => [
                    (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
                    (lat - origin.lat) * 110540,
                  ]),
                  height: Number.isFinite(height) && height > 0 ? height : 9,
                  colour,
                });
              }
            }
          }
          const poiLayer = tile.layers['poi'];
          if (poiLayer) {
            // solo gas stations only: skip fuel at grocery stores / restaurants
            const blockers: Array<{ x: number; y: number }> = [];
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const sub = String(feature.properties.subclass ?? '');
              if (!['supermarket', 'grocery', 'convenience', 'restaurant', 'fast_food', 'cafe', 'department_store', 'mall'].includes(sub)) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              blockers.push({
                x: (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
                y: (lat - origin.lat) * 110540,
              });
            }
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (String(feature.properties.subclass ?? '') !== 'fuel') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const gx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const gy = (lat - origin.lat) * 110540;
              if (blockers.some((b) => Math.hypot(b.x - gx, b.y - gy) < 70)) continue;
              if (tileGas.some((g) => Math.hypot(g.x - gx, g.y - gy) < 60)) continue;
              tileGas.push({
                x: gx,
                y: gy,
                name: String(feature.properties.name ?? 'Gas Station'),
              });
            }
          }
          // Whack Donalds on every McDonald's in the world (OSM name match)
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const nm = String(feature.properties.name ?? '');
              if (!/mcdonald/i.test(nm)) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileWhack.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tileWhack.push({ x: wx, y: wy, name: 'Whack Donalds' });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const nm = String(feature.properties.name ?? '');
              if (!/burger king/i.test(nm)) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileBurger.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tileBurger.push({ x: wx, y: wy, name: 'Burger Queen' });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const nm = String(feature.properties.name ?? '');
              if (!/taco bell/i.test(nm)) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileTaco.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tileTaco.push({ x: wx, y: wy, name: 'Taco Hell' });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const nm = String(feature.properties.name ?? '');
              if (!/wendy/i.test(nm)) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileDizzy.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tileDizzy.push({ x: wx, y: wy, name: "Dizzy's" });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const nm = String(feature.properties.name ?? '');
              const sub = String(feature.properties.subclass ?? '');
              if (!/pizza/i.test(nm) && sub !== 'pizza') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tilePizza.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tilePizza.push({ x: wx, y: wy, name: 'Pizza Face' });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const nm = String(feature.properties.name ?? '');
              if (!/\bkfc\b|kentucky fried/i.test(nm)) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileCfk.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tileCfk.push({ x: wx, y: wy, name: 'CFK' });
            }
          }
          if (poiLayer) {
            const fuelPts: Array<{x:number;y:number}> = [];
            for (let i = 0; i < poiLayer.length; i++) {
              const f0 = poiLayer.feature(i);
              if (String(f0.properties.subclass ?? '') !== 'fuel') continue;
              const g0 = f0.toGeoJSON(tx, ty, TILE_Z);
              if (g0.geometry.type !== 'Point') continue;
              const [lo0, la0] = g0.geometry.coordinates as number[];
              fuelPts.push({ x: (lo0 - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180), y: (la0 - origin.lat) * 110540 });
            }
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const sub = String(feature.properties.subclass ?? '');
              if (sub !== 'restaurant' && sub !== 'fast_food') continue;
              const nm = String(feature.properties.name ?? '');
              if (/mcdonald|burger king|taco bell|wendy|pizza|\bkfc\b|kentucky fried/i.test(nm)) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (fuelPts.some((g) => Math.hypot(g.x - wx, g.y - wy) < 70)) continue;
              if (tileDiner.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tileDiner.push({ x: wx, y: wy, name: nm || 'Diner' });
            }
          }
          if (poiLayer) {
            const fuels: Array<{x:number;y:number}> = [];
            const rests: Array<{x:number;y:number;name:string}> = [];
            for (let i = 0; i < poiLayer.length; i++) {
              const f0 = poiLayer.feature(i);
              const sub0 = String(f0.properties.subclass ?? '');
              if (sub0 !== 'fuel' && sub0 !== 'restaurant' && sub0 !== 'fast_food') continue;
              const g0 = f0.toGeoJSON(tx, ty, TILE_Z);
              if (g0.geometry.type !== 'Point') continue;
              const [lo0, la0] = g0.geometry.coordinates as number[];
              const px = (lo0 - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const py = (la0 - origin.lat) * 110540;
              if (sub0 === 'fuel') fuels.push({ x: px, y: py });
              else rests.push({ x: px, y: py, name: String(f0.properties.name ?? '') });
            }
            for (const fu of fuels) {
              const near = rests.filter((r) => Math.hypot(r.x - fu.x, r.y - fu.y) < 70);
              if (!near.length) continue;
              if (near.every((r) => /mcdonald|burger king|taco bell|wendy|pizza|\bkfc\b|kentucky fried/i.test(r.name))) continue;
              if (tileGasEat.some((g) => Math.hypot(g.x - fu.x, g.y - fu.y) < 60)) continue;
              tileGasEat.push({ x: fu.x, y: fu.y, name: 'Gas & Eat' });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const psub = String(feature.properties.subclass ?? '');
              const pname = String(feature.properties.name ?? '');
              const isJail = psub === 'prison' && /jail|detention|juvenile/i.test(pname) && !/prison|correctional/i.test(pname);
              if (psub !== 'police' && !isJail) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tilePolice.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tilePolice.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Police Station') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (String(feature.properties.subclass ?? '') !== 'prison') continue;
              const pname = String(feature.properties.name ?? '');
              if (/jail|detention|juvenile/i.test(pname) && !/prison|correctional/i.test(pname)) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tilePrison.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tilePrison.push({ x: wx, y: wy, name: pname || 'Prison' });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (String(feature.properties.subclass ?? '') !== 'hospital') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileHospital.some((g) => Math.hypot(g.x - wx, g.y - wy) < 80)) continue;
              tileHospital.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Hospital') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (String(feature.properties.subclass ?? '') !== 'fire_station') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileFire.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tileFire.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Fire Station') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const sub = String(feature.properties.subclass ?? '');
              if (sub !== 'supermarket' && sub !== 'grocery') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileGrocery.some((g) => Math.hypot(g.x - wx, g.y - wy) < 70)) continue;
              tileGrocery.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Grocery') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (String(feature.properties.subclass ?? '') !== 'pharmacy') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tilePharmacy.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tilePharmacy.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Pharmacy') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (String(feature.properties.subclass ?? '') !== 'car') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileCarLot.some((g) => Math.hypot(g.x - wx, g.y - wy) < 70)) continue;
              tileCarLot.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Car Lot') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (String(feature.properties.subclass ?? '') !== 'mall') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileMall.some((g) => Math.hypot(g.x - wx, g.y - wy) < 100)) continue;
              tileMall.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Mall') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (String(feature.properties.subclass ?? '') !== 'motel') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileMotel.some((g) => Math.hypot(g.x - wx, g.y - wy) < 70)) continue;
              tileMotel.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Motel') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (String(feature.properties.subclass ?? '') !== 'hotel') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileHotel.some((g) => Math.hypot(g.x - wx, g.y - wy) < 70)) continue;
              tileHotel.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Hotel') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const sub = String(feature.properties.subclass ?? '');
              if (sub !== 'bar' && sub !== 'pub') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileBar.some((g) => Math.hypot(g.x - wx, g.y - wy) < 50)) continue;
              tileBar.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Bar') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const sub = String(feature.properties.subclass ?? '');
              if (sub !== 'nightclub' && sub !== 'stripclub') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileClub.some((g) => Math.hypot(g.x - wx, g.y - wy) < 50)) continue;
              tileClub.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Club') });
            }
          }
          const aeroLayer = tile.layers.aerodrome_label;
          if (aeroLayer) {
            for (let i = 0; i < aeroLayer.length; i++) {
              const feature = aeroLayer.feature(i);
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileAirport.some((g) => Math.hypot(g.x - wx, g.y - wy) < 300)) continue;
              tileAirport.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Airport') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (String(feature.properties.subclass ?? '') !== 'school') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileSchool.some((g) => Math.hypot(g.x - wx, g.y - wy) < 80)) continue;
              tileSchool.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'School') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const sub = String(feature.properties.subclass ?? '');
              if (sub !== 'college' && sub !== 'university') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileCollege.some((g) => Math.hypot(g.x - wx, g.y - wy) < 120)) continue;
              tileCollege.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'College') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (String(feature.properties.subclass ?? '') !== 'stadium') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              const northAmerica = (lng > -170 && lng < -50 && lat > 24 && lat < 72) || /school|university|college|high school/i.test(String(feature.properties.name ?? ''));
              const list = northAmerica ? tileStadium : tileSoccer;
              if (list.some((g) => Math.hypot(g.x - wx, g.y - wy) < 150)) continue;
              list.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Stadium') });
            }
          }
                    if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const name = String(feature.properties.name ?? '');
              if (!(/arena/i.test(name) || String(feature.properties.subclass ?? '') === 'sports_centre' && /basketball/i.test(name))) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileArena.some((g) => Math.hypot(g.x - wx, g.y - wy) < 120)) continue;
              tileArena.push({ x: wx, y: wy, name: name || 'Arena' });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const name = String(feature.properties.name ?? '');
              if (!(/ballpark|baseball/i.test(name))) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileBallpark.some((g) => Math.hypot(g.x - wx, g.y - wy) < 150)) continue;
              tileBallpark.push({ x: wx, y: wy, name: name || 'Ballpark' });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const name = String(feature.properties.name ?? '');
              if (!(String(feature.properties.subclass ?? '') === 'theme_park' || /amusement|theme park/i.test(name))) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileFunPark.some((g) => Math.hypot(g.x - wx, g.y - wy) < 200)) continue;
              tileFunPark.push({ x: wx, y: wy, name: name || 'Amusement Park' });
            }
          }
if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (String(feature.properties.subclass ?? '') !== 'library') continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileLibrary.some((g) => Math.hypot(g.x - wx, g.y - wy) < 80)) continue;
              tileLibrary.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Library') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const name = String(feature.properties.name ?? '');
              if (String(feature.properties.subclass ?? '') !== 'general' && !/dollar general|family dollar|dollar tree|dollar store|five below/i.test(name)) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileDollar.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tileDollar.push({ x: wx, y: wy, name });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const name = String(feature.properties.name ?? '');
              if (!(String(feature.properties.subclass ?? '') === 'bank')) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileBank.some((g) => Math.hypot(g.x - wx, g.y - wy) < 70)) continue;
              tileBank.push({ x: wx, y: wy, name: name || 'Bank' });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const name = String(feature.properties.name ?? '');
              if (!(String(feature.properties.subclass ?? '') === 'casino' || /casino/i.test(name))) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileCasino.some((g) => Math.hypot(g.x - wx, g.y - wy) < 70)) continue;
              tileCasino.push({ x: wx, y: wy, name: name || 'Casino' });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const sub = String(feature.properties.subclass ?? '');
              if (!['railway','station','halt'].includes(sub)) continue; if (/subway|metro/i.test(String(feature.properties.name ?? ''))) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileRailroad.some((g) => Math.hypot(g.x - wx, g.y - wy) < 120)) continue;
              tileRailroad.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Railroad') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              if (!['subway_entrance','subway'].includes(String(feature.properties.subclass ?? ''))) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileSubway.some((g) => Math.hypot(g.x - wx, g.y - wy) < 60)) continue;
              tileSubway.push({ x: wx, y: wy, name: String(feature.properties.name ?? 'Subway') });
            }
          }
          if (poiLayer) {
            for (let i = 0; i < poiLayer.length; i++) {
              const feature = poiLayer.feature(i);
              const sub = String(feature.properties.subclass ?? '');
              const name = String(feature.properties.name ?? '');
              if (sub === 'bus_station' || /greyhound/i.test(name)) { const geo2 = feature.toGeoJSON(tx, ty, TILE_Z); if (geo2.geometry.type === 'Point' || geo2.geometry.type === 'Polygon' || geo2.geometry.type === 'MultiPolygon') { const ring2 = geo2.geometry.type === 'Point' ? [geo2.geometry.coordinates as number[]] : geo2.geometry.type === 'Polygon' ? (geo2.geometry.coordinates as number[][][])[0] : (geo2.geometry.coordinates as number[][][][])[0][0]; const lng2 = ring2.reduce((a,c)=>a+c[0],0)/ring2.length; const lat2 = ring2.reduce((a,c)=>a+c[1],0)/ring2.length; const wx2 = (lng2 - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wy2 = (lat2 - origin.lat) * 110540; if (!tileBus.some((g) => Math.hypot(g.x - wx2, g.y - wy2) < 120)) tileBus.push({ x: wx2, y: wy2, name: name || 'Bus Station' }); } }
              if (sub !== 'caravan_site' && !/trailer park|mobile home park|manufactured home/i.test(name)) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              if (geo.geometry.type !== 'Point') continue;
              const [lng, lat] = geo.geometry.coordinates as number[];
              const wx = (lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
              const wy = (lat - origin.lat) * 110540;
              if (tileTrailer.some((g) => Math.hypot(g.x - wx, g.y - wy) < 150)) continue;
              tileTrailer.push({ x: wx, y: wy, name: name || 'Trailer Park' });
            }
          }
          tileCache.set(key, { roads: tileRoads, labels: tileLabels, roundabouts: tileRoundabouts, buildings: tileBuildings, gasStations: tileGas, whackDonalds: tileWhack, burgerQueens: tileBurger, tacoHells: tileTaco, dizzys: tileDizzy, pizzaFaces: tilePizza, cfks: tileCfk, diners: tileDiner, gasEats: tileGasEat, policeStations: tilePolice, prisons: tilePrison, hospitals: tileHospital, fireStations: tileFire, groceries: tileGrocery, pharmacies: tilePharmacy, carLots: tileCarLot, malls: tileMall, motels: tileMotel, hotels: tileHotel, bars: tileBar, clubs: tileClub, airports: tileAirport, schools: tileSchool, colleges: tileCollege, stadiums: tileStadium, soccers: tileSoccer, arenas: tileArena, ballparks: tileBallpark, funParks: tileFunPark, libraries: tileLibrary, dollarStores: tileDollar, banks: tileBank, casinos: tileCasino, railroads: tileRailroad, subways: tileSubway, trailerParks: tileTrailer, busStations: tileBus, subwayLines: tileSubwayLines, railways: tileRailways, terrain: tileTerrain });
          roads.push(...tileRoads);
          labels.push(...tileLabels);
          roundabouts.push(...tileRoundabouts);
          buildings.push(...tileBuildings);
          terrain.push(...tileTerrain);
          gasStations.push(...tileGas);
          whackDonalds.push(...tileWhack);
          burgerQueens.push(...tileBurger);
          tacoHells.push(...tileTaco);
          dizzys.push(...tileDizzy);
          pizzaFaces.push(...tilePizza);
          cfks.push(...tileCfk);
          diners.push(...tileDiner);
          gasEats.push(...tileGasEat);
          policeStations.push(...tilePolice);
          prisons.push(...tilePrison);
          hospitals.push(...tileHospital);
          fireStations.push(...tileFire);
          groceries.push(...tileGrocery);
          pharmacies.push(...tilePharmacy);
          carLots.push(...tileCarLot);
          malls.push(...tileMall);
          motels.push(...tileMotel);
          hotels.push(...tileHotel);
          bars.push(...tileBar);
          clubs.push(...tileClub);
          airports.push(...tileAirport);
          schools.push(...tileSchool);
          colleges.push(...tileCollege);
          stadiums.push(...tileStadium); soccers.push(...tileSoccer); arenas.push(...tileArena); ballparks.push(...tileBallpark); funParks.push(...tileFunPark);
          libraries.push(...tileLibrary);
          dollarStores.push(...tileDollar);
          banks.push(...tileBank); casinos.push(...tileCasino);
          railroads.push(...tileRailroad);
          subways.push(...tileSubway);
          trailerParks.push(...tileTrailer);
          busStations.push(...tileBus);
          subwayLines.push(...tileSubwayLines);
          railways.push(...tileRailways);
        })().catch(() => undefined)
      );
    }
  }
  await Promise.all(jobs);
  return { roads, labels, roundabouts, buildings, gasStations, whackDonalds, burgerQueens, tacoHells, dizzys, pizzaFaces, cfks, diners, gasEats, policeStations, prisons, hospitals, fireStations, groceries, pharmacies, carLots, malls, motels, hotels, bars, clubs, airports, schools, colleges, stadiums, soccers, arenas, ballparks, funParks, libraries, dollarStores, banks, casinos, railroads, subways, trailerParks, busStations, subwayLines, railways, terrain };
}
