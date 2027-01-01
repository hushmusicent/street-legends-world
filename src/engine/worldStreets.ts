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
export interface GasStation { x: number; y: number; name: string; r?: number }
export interface WorldStreets { roads: number[][][]; labels: StreetLabel[]; roundabouts: Array<{x:number;y:number}>; buildings: Building[]; gasStations: GasStation[]; whackDonalds: GasStation[]; burgerQueens: GasStation[]; tacoHells: GasStation[]; dizzys: GasStation[]; pizzaFaces: GasStation[]; cfks: GasStation[]; diners: GasStation[]; gasEats: GasStation[]; policeStations: GasStation[]; prisons: GasStation[]; hospitals: GasStation[]; fireStations: GasStation[]; groceries: GasStation[]; pharmacies: GasStation[]; carLots: GasStation[]; malls: GasStation[]; motels: GasStation[]; hotels: GasStation[]; bars: GasStation[]; clubs: GasStation[]; airports: GasStation[]; schools: GasStation[]; colleges: GasStation[]; stadiums: GasStation[]; soccers: GasStation[]; arenas: GasStation[]; hockeys: GasStation[]; ballparks: GasStation[]; funParks: GasStation[]; libraries: GasStation[]; dollarStores: GasStation[]; banks: GasStation[]; casinos: GasStation[]; railroads: GasStation[]; subways: GasStation[]; trailerParks: GasStation[]; busStations: GasStation[]; busStops: GasStation[]; marinas: GasStation[]; militaryBases: GasStation[]; churches: GasStation[]; theaters: GasStation[]; zoos: GasStation[]; autoShops: GasStation[]; postOffices: GasStation[]; courthouses: GasStation[]; farms: GasStation[]; warehouses: GasStation[]; lighthouses: GasStation[]; subwayLines: number[][][]; railways: number[][][]; terrain: Terrain[]; tilesOk?: number }
// v493: cached tile coordinates are meters from the origin they were
// decoded against. The origin shifts as he walks (900m), so a cached
// tile MUST be translated to the new origin or the whole street grid
// jumps ~900m and things disappear/reappear. Store the decode origin
// with each tile and translate a copy on reuse (copying also stops
// the placed-building push-back in StreetBoard mutating the cache).
const tileCache = new Map<string, { origin: LatLng; data: WorldStreets }>();
const dollarCache524 = new Map<string, Array<{ lat: number; lng: number; name: string }>>(); // v524 overpass dollar cache
const shiftWorld = (data: WorldStreets, dx: number, dy: number): WorldStreets => {
  const shiftAny = (v: any): any => {
    if (Array.isArray(v)) {
      if (v.length === 2 && typeof v[0] === 'number' && typeof v[1] === 'number') return [v[0] + dx, v[1] + dy];
      return v.map(shiftAny);
    }
    if (v && typeof v === 'object') {
      const o: any = { ...v };
      if (typeof o.x === 'number') o.x += dx;
      if (typeof o.y === 'number') o.y += dy;
      if (o.polygon) o.polygon = shiftAny(o.polygon);
      return o;
    }
    return v;
  };
  return shiftAny(data) as WorldStreets;
};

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
  // v513 LEAVING THE START AREA FREEZE (his theory, right): tile
  // decode/shift for 9 tiles used to land in a few giant frames
  // exactly when he drove into a new area -- worse on hotspot.
  // Yield between tiles; old streets stay on screen until the
  // whole new world is ready to swap in at once.
  const tick513 = () => new Promise((r) => setTimeout(r, 0));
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
  const stadiums: GasStation[] = []; const soccers: GasStation[] = []; const arenas: GasStation[] = []; const hockeys: GasStation[] = []; const ballparks: GasStation[] = []; const funParks: GasStation[] = [];
  const libraries: GasStation[] = [];
  const dollarStores: GasStation[] = [];
  const banks: GasStation[] = []; const casinos: GasStation[] = [];
  const railroads: GasStation[] = [];
  const subways: GasStation[] = [];
  const trailerParks: GasStation[] = [];
  const busStations: GasStation[] = []; const busStops: GasStation[] = []; const marinas: GasStation[] = []; const militaryBases: GasStation[] = []; const churches: GasStation[] = []; const theaters: GasStation[] = []; const zoos: GasStation[] = []; const autoShops: GasStation[] = []; const postOffices: GasStation[] = []; const courthouses: GasStation[] = []; const farms: GasStation[] = []; const warehouses: GasStation[] = []; const lighthouses: GasStation[] = [];
  const subwayLines: number[][][] = [];
  const railways: number[][][] = [];
  const terrain: Terrain[] = [];
  const jobs: Promise<void>[] = [];
  let tilesOk = 0; // v493: caller keeps the old world if a reload comes back incomplete
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = center.x + dx;
      const ty = center.y + dy;
      const key = `${TILE_Z}/${tx}/${ty}`;
      const hit = tileCache.get(key);
      if (hit) tilesOk++;
      const cached = hit ? shiftWorld(hit.data,
        (hit.origin.lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180),
        (hit.origin.lat - origin.lat) * 110540) : null;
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
        stadiums.push(...cached.stadiums ?? []); soccers.push(...cached.soccers ?? []); arenas.push(...cached.arenas ?? []); hockeys.push(...cached.hockeys ?? []); ballparks.push(...cached.ballparks ?? []); funParks.push(...cached.funParks ?? []);
        libraries.push(...cached.libraries ?? []);
        dollarStores.push(...cached.dollarStores ?? []);
        banks.push(...cached.banks ?? []); casinos.push(...cached.casinos ?? []);
        railroads.push(...cached.railroads ?? []);
        subways.push(...cached.subways ?? []);
        trailerParks.push(...cached.trailerParks ?? []);
        busStations.push(...cached.busStations ?? []); busStops.push(...cached.busStops ?? []); marinas.push(...cached.marinas ?? []); militaryBases.push(...cached.militaryBases ?? []); churches.push(...cached.churches ?? []); theaters.push(...cached.theaters ?? []); zoos.push(...cached.zoos ?? []); autoShops.push(...cached.autoShops ?? []); postOffices.push(...cached.postOffices ?? []); courthouses.push(...cached.courthouses ?? []); farms.push(...cached.farms ?? []); warehouses.push(...cached.warehouses ?? []); lighthouses.push(...cached.lighthouses ?? []);
        subwayLines.push(...cached.subwayLines ?? []);
        railways.push(...cached.railways ?? []);
        await tick513(); // v513 one cached tile per frame at most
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
          await tick513(); // v513 decode starts on a fresh frame, not stacked on the fetch burst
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
          const tileStadium: GasStation[] = []; const tileSoccer: GasStation[] = []; const tileArena: GasStation[] = []; const tileBallpark: GasStation[] = []; const tileFunPark: GasStation[] = []; const tileHockey: GasStation[] = [];
          const tileLibrary: GasStation[] = [];
          const tileDollar: GasStation[] = [];
          const tileBank: GasStation[] = []; const tileCasino: GasStation[] = [];
          const tileRailroad: GasStation[] = [];
          const tileSubway: GasStation[] = [];
          const tileTrailer: GasStation[] = [];
          const tileBus: GasStation[] = []; const tileBusStop: GasStation[] = []; const tileMarina: GasStation[] = []; const tileMilitary: GasStation[] = []; const tileChurch: GasStation[] = []; const tileTheater: GasStation[] = []; const tileZoo: GasStation[] = []; const tileAuto: GasStation[] = []; const tilePost: GasStation[] = []; const tileCourt: GasStation[] = []; const tileFarm: GasStation[] = []; const tileWare: GasStation[] = []; const tileLight: GasStation[] = [];
          const tileSubwayLines: number[][][] = [];
          const tileRailways: number[][][] = [];
          if (layer) {
            for (let i = 0; i < layer.length; i++) {
              const feature = layer.feature(i);
              const cls = String(feature.properties.class ?? '');
              if ((cls === 'rail' && !['subway','light_rail','tram','monorail','roller_coaster'].includes(String(feature.properties.subclass ?? ''))) || (cls === 'transit' && String(feature.properties.subclass ?? '') === 'subway')) {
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
              // v510 only REAL street names painted on roads (his
              // "CITIWALK - LIGHT GREEN CONCOURSE" screenshot: an
              // OSM pedestrian concourse name, not a street).
              // transportation_name carries footways/paths too --
              // keep road classes only, drop concourse/walkway/
              // plaza-type names even if classed as a road.
              const nameCls = String(feature.properties.class ?? '');
              if (nameCls && !ROAD_CLASSES.has(nameCls)) continue;
              if (/concourse|walkway|footway|pedestrian|plaza|promenade|boardwalk|esplanade|greenway|skyway|atrium/i.test(name)) continue;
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
          for (const layerName of ['landcover', 'landuse', 'water', 'park']) {
            const tLayer = tile.layers[layerName];
            if (!tLayer) continue;
            for (let i = 0; i < tLayer.length; i++) {
              const feature = tLayer.feature(i);
              const rawKind = layerName === 'water' ? 'water' : String(feature.properties.class ?? '');
              // Amusement/theme park land is a landuse (or park) polygon
              // classed theme_park, with no name on it — that polygon is
              // the park grounds. Keep it (and water_park grounds) as
              // terrain so the sprite can sit on its center and houses
              // stay off the grounds. Other park-layer polygons are
              // already covered by landuse/landcover, so skip them here.
              const kind = rawKind === 'amusement_park' ? 'theme_park' : rawKind;
              if (!kind) continue;
              if (layerName === 'park' && kind !== 'theme_park' && kind !== 'water_park') continue;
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
                if (kind === 'military') {
                  const pts = ring.map(([lng, lat]) => [(lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180), (lat - origin.lat) * 110540]);
                  let area = 0; for (let a = 0; a < pts.length; a++) { const [x1,y1]=pts[a]; const [x2,y2]=pts[(a+1)%pts.length]; area += x1*y2-x2*y1; }
                  area = Math.abs(area/2);
                  const minX=Math.min(...pts.map(p=>p[0])),maxX=Math.max(...pts.map(p=>p[0])),minY=Math.min(...pts.map(p=>p[1])),maxY=Math.max(...pts.map(p=>p[1]));
                  for(let gx=Math.ceil(minX/600)*600;gx<maxX;gx+=600)for(let gy=Math.ceil(minY/600)*600;gy<maxY;gy+=600){
                    let inside=false;for(let a=0,b=pts.length-1;a<pts.length;b=a++){const [xi,yi]=pts[a],[xj,yj]=pts[b];if(((yi>gy)!==(yj>gy))&&(gx<(xj-xi)*(gy-yi)/(yj-yi)+xi))inside=!inside;}
                    if(inside&&!tileMilitary.some((g)=>Math.hypot(g.x-gx,g.y-gy)<500))tileMilitary.push({x:gx,y:gy,name:'Military Base'});
                  }
                }
                if (kind === 'farmland') {
                  // v598 FARMS ARE REAL FIELDS: OpenFreeMap POI has no
                  // 'farm' subclass (checked Toledo/Iowa/Netherlands
                  // tiles: zero), so the farm sprite -- and now its
                  // chickens/pigs/cows -- never placed. Put a farm on
                  // some big real farmland fields instead: field over
                  // ~9 hectares, centroid inside the field, thinned by
                  // a stable hash of the field corner and spaced
                  // 850m apart so barns don't crowd.
                  const pts598 = ring.map(([lng, lat]) => [(lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180), (lat - origin.lat) * 110540]);
                  let a598 = 0, cx598 = 0, cy598 = 0;
                  for (let a = 0; a < pts598.length; a++) { const [x1, y1] = pts598[a]; const [x2, y2] = pts598[(a + 1) % pts598.length]; const cr = x1 * y2 - x2 * y1; a598 += cr; cx598 += (x1 + x2) * cr; cy598 += (y1 + y2) * cr; }
                  const area598 = Math.abs(a598 / 2);
                  if (area598 > 90000 && a598 !== 0) {
                    cx598 /= 3 * a598; cy598 /= 3 * a598;
                    let inside598 = false;
                    for (let a = 0, b = pts598.length - 1; a < pts598.length; b = a++) { const [xi, yi] = pts598[a]; const [xj, yj] = pts598[b]; if (((yi > cy598) !== (yj > cy598)) && (cx598 < ((xj - xi) * (cy598 - yi)) / (yj - yi) + xi)) inside598 = !inside598; }
                    const hash598 = Math.abs(Math.round(ring[0][0] * 1000) * 31 + Math.round(ring[0][1] * 1000) * 17) % 3;
                    if (inside598 && hash598 === 0 && !tileFarm.some((g) => Math.hypot(g.x - cx598, g.y - cy598) < 850)) tileFarm.push({ x: cx598, y: cy598, name: 'Farm' });
                  }
                }
                if (kind === 'industrial') {
                  // v599 WAREHOUSES ARE REAL INDUSTRIAL LAND:
                  // OpenFreeMap POI has no 'warehouse' subclass
                  // (checked Toledo/Rossford/Chicago tiles: zero;
                  // name matches were restaurants like Spaghetti
                  // Warehouse), so the warehouse sprite never
                  // placed. Put warehouses on big real industrial
                  // landuse polygons instead: over ~2 hectares,
                  // centroid inside, thinned by stable hash,
                  // spaced 650m so they don't crowd.
                  const pts599 = ring.map(([lng, lat]) => [(lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180), (lat - origin.lat) * 110540]);
                  let a599 = 0, cx599 = 0, cy599 = 0;
                  for (let a = 0; a < pts599.length; a++) { const [x1, y1] = pts599[a]; const [x2, y2] = pts599[(a + 1) % pts599.length]; const cr = x1 * y2 - x2 * y1; a599 += cr; cx599 += (x1 + x2) * cr; cy599 += (y1 + y2) * cr; }
                  const area599 = Math.abs(a599 / 2);
                  if (area599 > 20000 && a599 !== 0) {
                    cx599 /= 3 * a599; cy599 /= 3 * a599;
                    let inside599 = false;
                    for (let a = 0, b = pts599.length - 1; a < pts599.length; b = a++) { const [xi, yi] = pts599[a]; const [xj, yj] = pts599[b]; if (((yi > cy599) !== (yj > cy599)) && (cx599 < ((xj - xi) * (cy599 - yi)) / (yj - yi) + xi)) inside599 = !inside599; }
                    const hash599 = Math.abs(Math.round(ring[0][0] * 1000) * 31 + Math.round(ring[0][1] * 1000) * 17) % 2;
                    if (inside599 && hash599 === 0 && !tileWare.some((g) => Math.hypot(g.x - cx599, g.y - cy599) < 650)) tileWare.push({ x: cx599, y: cy599, name: 'Warehouse' });
                  }
                }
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
              if (/hockey|ice arena|ice rink|honda center|td garden|keybank center|saddledome|lenovo center|pnc arena|united center|ball arena|pepsi center|nationwide arena|american airlines center|little caesars arena|rogers place|amerant bank arena|fla live arena|crypto\.com arena|staples center|grand casino arena|xcel energy center|bell centre|bridgestone arena|prudential center|ubs arena|madison square garden|canadian tire centre|scotiabank place|xfinity mobile arena|wells fargo center|ppg paints arena|sap center|climate pledge arena|enterprise center|benchmark international arena|amalie arena|scotiabank arena|air canada centre|delta center|rogers arena|t-mobile arena|capital one arena|canada life centre|mts centre|gila river arena|jobing\.com arena/i.test(name)) { const geoH = feature.toGeoJSON(tx, ty, TILE_Z); if (geoH.geometry.type === 'Point') { const [lngH, latH] = geoH.geometry.coordinates as number[]; const wxH = (lngH - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wyH = (latH - origin.lat) * 110540; if (!tileHockey.some((g) => Math.hypot(g.x - wxH, g.y - wyH) < 120)) tileHockey.push({ x: wxH, y: wyH, name: name || 'Hockey Arena' }); } continue; }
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
              const fsub = String(feature.properties.subclass ?? '');
              const fcls = String(feature.properties.class ?? '');
              if (!(fsub === 'theme_park' || fcls === 'theme_park' || fsub === 'amusement_park' || fcls === 'amusement_park' || /amusement park|theme park/i.test(name))) continue;
              const geo = feature.toGeoJSON(tx, ty, TILE_Z);
              let lngLat: number[] | null = null;
              if (geo.geometry.type === 'Point') lngLat = geo.geometry.coordinates as number[];
              else if (geo.geometry.type === 'Polygon' || geo.geometry.type === 'MultiPolygon') {
                const ring = (geo.geometry.type === 'Polygon' ? geo.geometry.coordinates[0] : geo.geometry.coordinates[0][0]) as number[][];
                lngLat = [ring.reduce((s,c)=>s+c[0],0)/ring.length, ring.reduce((s,c)=>s+c[1],0)/ring.length];
              }
              if (!lngLat) continue;
              const [lng, lat] = lngLat;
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
              if (!['general', 'variety_store', 'discount', 'general_store'].includes(String(feature.properties.subclass ?? '')) && !/dollar general|family dollar|dollar tree|dollar store|five below|99 cents/i.test(name)) continue; // v524 variety_store = real dollar stores (was missed, none placed)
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
              if (sub === 'lighthouse') { const geoL = feature.toGeoJSON(tx, ty, TILE_Z); if (geoL.geometry.type === 'Point' || geoL.geometry.type === 'Polygon' || geoL.geometry.type === 'MultiPolygon') { const ringL = geoL.geometry.type === 'Point' ? [geoL.geometry.coordinates as number[]] : geoL.geometry.type === 'Polygon' ? (geoL.geometry.coordinates as number[][][])[0] : (geoL.geometry.coordinates as number[][][][])[0][0]; const lngL = ringL.reduce((a,c)=>a+c[0],0)/ringL.length; const latL = ringL.reduce((a,c)=>a+c[1],0)/ringL.length; const wxL = (lngL - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wyL = (latL - origin.lat) * 110540; if (!tileLight.some((g) => Math.hypot(g.x - wxL, g.y - wyL) < 150)) tileLight.push({ x: wxL, y: wyL, name: name || 'Lighthouse' }); } }
              if (sub === 'warehouse' || (/warehouse|distribution center/i.test(name) && !['restaurant','fast_food','cafe','bar','parking','marketplace'].includes(sub))) // v599 no Spaghetti Warehouse restaurant false-positive { const geoW = feature.toGeoJSON(tx, ty, TILE_Z); if (geoW.geometry.type === 'Point' || geoW.geometry.type === 'Polygon' || geoW.geometry.type === 'MultiPolygon') { const ringW = geoW.geometry.type === 'Point' ? [geoW.geometry.coordinates as number[]] : geoW.geometry.type === 'Polygon' ? (geoW.geometry.coordinates as number[][][])[0] : (geoW.geometry.coordinates as number[][][][])[0][0]; const lngW = ringW.reduce((a,c)=>a+c[0],0)/ringW.length; const latW = ringW.reduce((a,c)=>a+c[1],0)/ringW.length; const wxW = (lngW - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wyW = (latW - origin.lat) * 110540; if (!tileWare.some((g) => Math.hypot(g.x - wxW, g.y - wyW) < 120)) tileWare.push({ x: wxW, y: wyW, name: name || 'Warehouse' }); } }
              if (sub === 'farm') { const geoF = feature.toGeoJSON(tx, ty, TILE_Z); if (geoF.geometry.type === 'Point' || geoF.geometry.type === 'Polygon' || geoF.geometry.type === 'MultiPolygon') { const ringF = geoF.geometry.type === 'Point' ? [geoF.geometry.coordinates as number[]] : geoF.geometry.type === 'Polygon' ? (geoF.geometry.coordinates as number[][][])[0] : (geoF.geometry.coordinates as number[][][][])[0][0]; const lngF = ringF.reduce((a,c)=>a+c[0],0)/ringF.length; const latF = ringF.reduce((a,c)=>a+c[1],0)/ringF.length; const wxF = (lngF - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wyF = (latF - origin.lat) * 110540; if (!tileFarm.some((g) => Math.hypot(g.x - wxF, g.y - wyF) < 200)) tileFarm.push({ x: wxF, y: wyF, name: name || 'Farm' }); } }
              if (sub === 'courthouse' || /courthouse/i.test(name)) { const geoC = feature.toGeoJSON(tx, ty, TILE_Z); if (geoC.geometry.type === 'Point' || geoC.geometry.type === 'Polygon' || geoC.geometry.type === 'MultiPolygon') { const ringC = geoC.geometry.type === 'Point' ? [geoC.geometry.coordinates as number[]] : geoC.geometry.type === 'Polygon' ? (geoC.geometry.coordinates as number[][][])[0] : (geoC.geometry.coordinates as number[][][][])[0][0]; const lngC = ringC.reduce((a,c)=>a+c[0],0)/ringC.length; const latC = ringC.reduce((a,c)=>a+c[1],0)/ringC.length; const wxC = (lngC - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wyC = (latC - origin.lat) * 110540; if (!tileCourt.some((g) => Math.hypot(g.x - wxC, g.y - wyC) < 100)) tileCourt.push({ x: wxC, y: wyC, name: name || 'Courthouse' }); } }
              if (sub === 'post_office' || /post office/i.test(name)) { const geoP = feature.toGeoJSON(tx, ty, TILE_Z); if (geoP.geometry.type === 'Point' || geoP.geometry.type === 'Polygon' || geoP.geometry.type === 'MultiPolygon') { const ringP = geoP.geometry.type === 'Point' ? [geoP.geometry.coordinates as number[]] : geoP.geometry.type === 'Polygon' ? (geoP.geometry.coordinates as number[][][])[0] : (geoP.geometry.coordinates as number[][][][])[0][0]; const lngP = ringP.reduce((a,c)=>a+c[0],0)/ringP.length; const latP = ringP.reduce((a,c)=>a+c[1],0)/ringP.length; const wxP = (lngP - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wyP = (latP - origin.lat) * 110540; if (!tilePost.some((g) => Math.hypot(g.x - wxP, g.y - wyP) < 80)) tilePost.push({ x: wxP, y: wyP, name: name || 'Post Office' }); } }
              if (sub === 'car_repair' || sub === 'car_parts' || /auto repair|auto shop|tire shop/i.test(name)) { const geoA = feature.toGeoJSON(tx, ty, TILE_Z); if (geoA.geometry.type === 'Point' || geoA.geometry.type === 'Polygon' || geoA.geometry.type === 'MultiPolygon') { const ringA = geoA.geometry.type === 'Point' ? [geoA.geometry.coordinates as number[]] : geoA.geometry.type === 'Polygon' ? (geoA.geometry.coordinates as number[][][])[0] : (geoA.geometry.coordinates as number[][][][])[0][0]; const lngA = ringA.reduce((a,c)=>a+c[0],0)/ringA.length; const latA = ringA.reduce((a,c)=>a+c[1],0)/ringA.length; const wxA = (lngA - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wyA = (latA - origin.lat) * 110540; if (!tileAuto.some((g) => Math.hypot(g.x - wxA, g.y - wyA) < 80)) tileAuto.push({ x: wxA, y: wyA, name: name || 'Auto Shop' }); } }
              if (sub === 'zoo' || /\bzoo\b|zoological/i.test(name)) { const geoZ = feature.toGeoJSON(tx, ty, TILE_Z); if (geoZ.geometry.type === 'Point' || geoZ.geometry.type === 'Polygon' || geoZ.geometry.type === 'MultiPolygon') { const ringZ = geoZ.geometry.type === 'Point' ? [geoZ.geometry.coordinates as number[]] : geoZ.geometry.type === 'Polygon' ? (geoZ.geometry.coordinates as number[][][])[0] : (geoZ.geometry.coordinates as number[][][][])[0][0]; const lngZ = ringZ.reduce((a,c)=>a+c[0],0)/ringZ.length; const latZ = ringZ.reduce((a,c)=>a+c[1],0)/ringZ.length; const wxZ = (lngZ - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wyZ = (latZ - origin.lat) * 110540; if (!tileZoo.some((g) => Math.hypot(g.x - wxZ, g.y - wyZ) < 200)) tileZoo.push({ x: wxZ, y: wyZ, name: name || 'Zoo' }); } }
              if (sub === 'cinema' || sub === 'drive_in_cinema' || /drive[- ]?in/i.test(name) || /cinema|movie theater|theatre/i.test(name)) { const geoT = feature.toGeoJSON(tx, ty, TILE_Z); if (geoT.geometry.type === 'Point' || geoT.geometry.type === 'Polygon' || geoT.geometry.type === 'MultiPolygon') { const ringT = geoT.geometry.type === 'Point' ? [geoT.geometry.coordinates as number[]] : geoT.geometry.type === 'Polygon' ? (geoT.geometry.coordinates as number[][][])[0] : (geoT.geometry.coordinates as number[][][][])[0][0]; const lngT = ringT.reduce((a,c)=>a+c[0],0)/ringT.length; const latT = ringT.reduce((a,c)=>a+c[1],0)/ringT.length; const wxT = (lngT - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wyT = (latT - origin.lat) * 110540; if (!tileTheater.some((g) => Math.hypot(g.x - wxT, g.y - wyT) < 100)) tileTheater.push({ x: wxT, y: wyT, name: name || 'Movie Theater' }); } }
              if (sub === 'place_of_worship' || /\bchurch\b|cathedral|chapel/i.test(name)) { const geoC = feature.toGeoJSON(tx, ty, TILE_Z); if (geoC.geometry.type === 'Point' || geoC.geometry.type === 'Polygon' || geoC.geometry.type === 'MultiPolygon') { const ringC = geoC.geometry.type === 'Point' ? [geoC.geometry.coordinates as number[]] : geoC.geometry.type === 'Polygon' ? (geoC.geometry.coordinates as number[][][])[0] : (geoC.geometry.coordinates as number[][][][])[0][0]; const lngC = ringC.reduce((a,c)=>a+c[0],0)/ringC.length; const latC = ringC.reduce((a,c)=>a+c[1],0)/ringC.length; const wxC = (lngC - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wyC = (latC - origin.lat) * 110540; if (!tileChurch.some((g) => Math.hypot(g.x - wxC, g.y - wyC) < 80)) tileChurch.push({ x: wxC, y: wyC, name: name || 'Church' }); } }
              if (sub === 'marina' || /marina|boat dock|yacht club/i.test(name)) { const geo4 = feature.toGeoJSON(tx, ty, TILE_Z); if (geo4.geometry.type === 'Point' || geo4.geometry.type === 'Polygon' || geo4.geometry.type === 'MultiPolygon') { const ring4 = geo4.geometry.type === 'Point' ? [geo4.geometry.coordinates as number[]] : geo4.geometry.type === 'Polygon' ? (geo4.geometry.coordinates as number[][][])[0] : (geo4.geometry.coordinates as number[][][][])[0][0]; const lng4 = ring4.reduce((a,c)=>a+c[0],0)/ring4.length; const lat4 = ring4.reduce((a,c)=>a+c[1],0)/ring4.length; const wx4 = (lng4 - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wy4 = (lat4 - origin.lat) * 110540; if (!tileMarina.some((g) => Math.hypot(g.x - wx4, g.y - wy4) < 150)) tileMarina.push({ x: wx4, y: wy4, name: name || 'Marina' }); } }
              if (sub === 'bus_station' && !/greyhound/i.test(name)) { const geo3 = feature.toGeoJSON(tx, ty, TILE_Z); if (geo3.geometry.type === 'Point') { const [lng3, lat3] = geo3.geometry.coordinates as number[]; const inNA = lng3 >= -170 && lng3 <= -50 && lat3 >= 7 && lat3 <= 72; if (!inNA) { const wx3 = (lng3 - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wy3 = (lat3 - origin.lat) * 110540; if (!tileBusStop.some((g) => Math.hypot(g.x - wx3, g.y - wy3) < 120)) tileBusStop.push({ x: wx3, y: wy3, name: name || 'Bus Stop' }); } } }
              if (/greyhound/i.test(name)) { const geo2 = feature.toGeoJSON(tx, ty, TILE_Z); if (geo2.geometry.type === 'Point' || geo2.geometry.type === 'Polygon' || geo2.geometry.type === 'MultiPolygon') { const ring2 = geo2.geometry.type === 'Point' ? [geo2.geometry.coordinates as number[]] : geo2.geometry.type === 'Polygon' ? (geo2.geometry.coordinates as number[][][])[0] : (geo2.geometry.coordinates as number[][][][])[0][0]; const lng2 = ring2.reduce((a,c)=>a+c[0],0)/ring2.length; const lat2 = ring2.reduce((a,c)=>a+c[1],0)/ring2.length; const wx2 = (lng2 - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180); const wy2 = (lat2 - origin.lat) * 110540; if (!tileBus.some((g) => Math.hypot(g.x - wx2, g.y - wy2) < 120)) tileBus.push({ x: wx2, y: wy2, name: name || 'Bus Station' }); } }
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
          tilesOk++;
          tileCache.set(key, { origin: { ...origin }, data: shiftWorld({ roads: tileRoads, labels: tileLabels, roundabouts: tileRoundabouts, buildings: tileBuildings, gasStations: tileGas, whackDonalds: tileWhack, burgerQueens: tileBurger, tacoHells: tileTaco, dizzys: tileDizzy, pizzaFaces: tilePizza, cfks: tileCfk, diners: tileDiner, gasEats: tileGasEat, policeStations: tilePolice, prisons: tilePrison, hospitals: tileHospital, fireStations: tileFire, groceries: tileGrocery, pharmacies: tilePharmacy, carLots: tileCarLot, malls: tileMall, motels: tileMotel, hotels: tileHotel, bars: tileBar, clubs: tileClub, airports: tileAirport, schools: tileSchool, colleges: tileCollege, stadiums: tileStadium, soccers: tileSoccer, arenas: tileArena, hockeys: tileHockey, ballparks: tileBallpark, funParks: tileFunPark, libraries: tileLibrary, dollarStores: tileDollar, banks: tileBank, casinos: tileCasino, railroads: tileRailroad, subways: tileSubway, trailerParks: tileTrailer, busStations: tileBus, busStops: tileBusStop, marinas: tileMarina, militaryBases: tileMilitary, churches: tileChurch, theaters: tileTheater, zoos: tileZoo, autoShops: tileAuto, postOffices: tilePost, courthouses: tileCourt, farms: tileFarm, warehouses: tileWare, lighthouses: tileLight, subwayLines: tileSubwayLines, railways: tileRailways, terrain: tileTerrain } as WorldStreets, 0, 0) });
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
          stadiums.push(...tileStadium); soccers.push(...tileSoccer); arenas.push(...tileArena); hockeys.push(...tileHockey); ballparks.push(...tileBallpark); funParks.push(...tileFunPark);
          libraries.push(...tileLibrary);
          dollarStores.push(...tileDollar);
          banks.push(...tileBank); casinos.push(...tileCasino);
          railroads.push(...tileRailroad);
          subways.push(...tileSubway);
          trailerParks.push(...tileTrailer);
          busStations.push(...tileBus); busStops.push(...tileBusStop); marinas.push(...tileMarina); militaryBases.push(...tileMilitary); churches.push(...tileChurch); theaters.push(...tileTheater); zoos.push(...tileZoo); autoShops.push(...tileAuto); postOffices.push(...tilePost); courthouses.push(...tileCourt); farms.push(...tileFarm); warehouses.push(...tileWare); lighthouses.push(...tileLight);
          subwayLines.push(...tileSubwayLines);
          railways.push(...tileRailways);
        })().catch(() => undefined)
      );
    }
  }
  await Promise.all(jobs);
  // Amusement/theme parks: one sprite per park, on the center of its
  // real grounds. The grounds come in as theme_park landuse polygons,
  // clipped into pieces by tile borders, so cluster the pieces whose
  // bounds touch and take the area-weighted center of the whole park.
  // POI pins for the same park (a big park can carry two pins, neither
  // at its center) fold into that one sprite. A park with a pin but no
  // grounds polygon keeps its pin. r = house-suppression radius: small
  // when the grounds polygon itself does the suppressing, trailer-park
  // sized (260m) when only a pin marks the park.
  const finalFunParks: GasStation[] = [];
  {
    interface ParkRing { ring: number[][]; minX: number; maxX: number; minY: number; maxY: number; area: number; cx: number; cy: number }
    const rings: ParkRing[] = [];
    for (const t of terrain) {
      if (t.kind !== 'theme_park' || t.polygon.length < 3) continue;
      let a2 = 0, cx = 0, cy = 0;
      let minX = 1e12, maxX = -1e12, minY = 1e12, maxY = -1e12;
      for (let i = 0; i < t.polygon.length; i++) {
        const [x1, y1] = t.polygon[i];
        const [x2, y2] = t.polygon[(i + 1) % t.polygon.length];
        const cr = x1 * y2 - x2 * y1;
        a2 += cr; cx += (x1 + x2) * cr; cy += (y1 + y2) * cr;
        if (x1 < minX) minX = x1; if (x1 > maxX) maxX = x1;
        if (y1 < minY) minY = y1; if (y1 > maxY) maxY = y1;
      }
      const area = Math.abs(a2) / 2;
      if (area < 50 || a2 === 0) continue;
      rings.push({ ring: t.polygon, minX, maxX, minY, maxY, area, cx: cx / (3 * a2), cy: cy / (3 * a2) });
    }
    const used = new Array(rings.length).fill(false);
    const consumed = new Set<GasStation>();
    for (let i = 0; i < rings.length; i++) {
      if (used[i]) continue;
      const cluster = [i]; used[i] = true;
      for (let q = 0; q < cluster.length; q++) {
        const a = rings[cluster[q]];
        for (let j = 0; j < rings.length; j++) {
          if (used[j]) continue;
          const b = rings[j];
          if (a.minX - 25 <= b.maxX && b.minX - 25 <= a.maxX && a.minY - 25 <= b.maxY && b.minY - 25 <= a.maxY) {
            used[j] = true; cluster.push(j);
          }
        }
      }
      let area = 0, cx = 0, cy = 0;
      let minX = 1e12, maxX = -1e12, minY = 1e12, maxY = -1e12;
      for (const j of cluster) {
        const r = rings[j];
        area += r.area; cx += r.cx * r.area; cy += r.cy * r.area;
        minX = Math.min(minX, r.minX); maxX = Math.max(maxX, r.maxX);
        minY = Math.min(minY, r.minY); maxY = Math.max(maxY, r.maxY);
      }
      // A small separate parcel of park land (a lot across the road)
      // is not its own amusement park; its pin, if any, still places.
      if (area < 12000) continue;
      cx /= area; cy /= area;
      let name = 'Amusement Park'; let bestD = Infinity;
      for (const g of funParks) {
        const inBounds = g.x >= minX - 120 && g.x <= maxX + 120 && g.y >= minY - 120 && g.y <= maxY + 120;
        const d = Math.hypot(g.x - cx, g.y - cy);
        if (!inBounds && d >= 600) continue;
        consumed.add(g);
        if (d < bestD && g.name) { bestD = d; name = g.name; }
      }
      if (finalFunParks.some((g) => Math.hypot(g.x - cx, g.y - cy) < 200)) continue;
      finalFunParks.push({ x: cx, y: cy, name, r: 70 });
    }
    for (const g of funParks) {
      if (consumed.has(g)) continue;
      if (finalFunParks.some((o) => Math.hypot(o.x - g.x, o.y - g.y) < 200)) continue;
      finalFunParks.push({ x: g.x, y: g.y, name: g.name, r: 260 });
    }
  }
  for (const g of finalFunParks) {
    let best = 1e12, bx = g.x, by = g.y;
    for (const line of roads) for (let i = 0; i + 1 < line.length; i++) {
      const [ax, ay] = line[i]; const [cx2, cy2] = line[i + 1];
      if (Math.abs(ax - g.x) > 900 && Math.abs(cx2 - g.x) > 900) continue;
      if (Math.abs(ay - g.y) > 900 && Math.abs(cy2 - g.y) > 900) continue;
      const vx = cx2 - ax, vy = cy2 - ay; const vv = vx * vx + vy * vy || 1;
      const tt = Math.max(0, Math.min(1, ((g.x - ax) * vx + (g.y - ay) * vy) / vv));
      const rx = ax + vx * tt, ry = ay + vy * tt;
      const d = Math.hypot(rx - g.x, ry - g.y);
      if (ry < g.y && d < best) { best = d; bx = rx; by = ry; }
    }
    if (best > 70 && best < 900) {
      const move = best - 42;
      g.x += ((bx - g.x) / best) * move;
      g.y += ((by - g.y) / best) * move;
      g.x -= 55; g.y += 45; // northwest up the street, in the grass
    }
  }
  const parkGrounds = terrain.filter((tr) => tr.kind === 'theme_park' || tr.kind === 'water_park');
  const inPark = (x: number, y: number) => parkGrounds.some((tr) => {
    let inside = false; const poly = tr.polygon;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
  // v524 DOLLAR STORES ARE REAL: OpenFreeMap POI schema drops
  // shop=variety_store entirely (zero dollar POIs in Toledo tiles,
  // checked), so real dollar stores never placed. Look them up in
  // OSM Overpass around the origin (cached per area, 7s cap, fail
  // = no dollar stores this load, never blocks the world).
  try {
    const key524 = Math.round(origin.lat * 50) + ',' + Math.round(origin.lng * 50);
    let list524: Array<{ lat: number; lng: number; name: string }> = dollarCache524.get(key524) || [];
    if (!list524.length) {
      const q524 = '[out:json][timeout:15];(node["shop"="variety_store"](around:3500,' + origin.lat + ',' + origin.lng + ');way["shop"="variety_store"](around:3500,' + origin.lat + ',' + origin.lng + '););out center 40;';
      const res524 = await Promise.race([
        fetch('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(q524)),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 7000)),
      ]);
      const j524 = await (res524 as Response).json();
      list524 = (j524.elements || []).map((e: any) => ({ lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon, name: e.tags?.name || 'Dollar Store' })).filter((e: any) => Number.isFinite(e.lat) && Number.isFinite(e.lng));
      dollarCache524.set(key524, list524);
    }
    for (const e of list524) {
      const gx = (e.lng - origin.lng) * 111320 * Math.cos((origin.lat * Math.PI) / 180);
      const gy = (e.lat - origin.lat) * 110540;
      if (dollarStores.some((g) => Math.hypot(g.x - gx, g.y - gy) < 60)) continue;
      dollarStores.push({ x: gx, y: gy, name: e.name });
    }
  } catch { /* offline / overpass down: world still loads */ }
  const cleanRailways = railways.map((line) => line.filter(([x, y]) => !inPark(x, y))).filter((line) => line.length > 1);
  return { roads, labels, roundabouts, buildings, gasStations, whackDonalds, burgerQueens, tacoHells, dizzys, pizzaFaces, cfks, diners, gasEats, policeStations, prisons, hospitals, fireStations, groceries, pharmacies, carLots, malls, motels, hotels, bars, clubs, airports, schools, colleges, stadiums, soccers, arenas, hockeys, ballparks, funParks: finalFunParks, libraries, dollarStores, banks, casinos, railroads, subways, trailerParks, busStations, busStops, marinas, militaryBases, churches, theaters, zoos, autoShops, postOffices, courthouses, farms, warehouses, lighthouses, subwayLines, railways: cleanRailways, terrain, tilesOk };
}
