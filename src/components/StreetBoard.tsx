import React, { useEffect, useRef } from 'react';
import { STREET_SPRITES } from '../engine/streetSpriteData';
import { fetchWorldRoads, type LatLng, type StreetLabel, type Building, type GasStation, Terrain } from '../engine/worldStreets';

/**
 * Fresh board: Blender sprite streets on the real Toledo road network,
 * empty sidewalk sections where buildings will go. Nothing else.
 * Drag to move the board, pinch or scroll to zoom.
 */
const TILE_M = 20;

function segRect(x1:number,y1:number,x2:number,y2:number,rx1:number,ry1:number,rx2:number,ry2:number):boolean{
  const dx=x2-x1,dy=y2-y1;let t0=0,t1=1;
  const p=[-dx,dx,-dy,dy],q=[x1-rx1,rx2-x1,y1-ry1,ry2-y1];
  for(let i=0;i<4;i++){if(p[i]===0){if(q[i]<0)return false;}else{const r=q[i]/p[i];if(p[i]<0)t0=Math.max(t0,r);else t1=Math.min(t1,r);if(t0>t1)return false;}}
  return true;
}
function spriteForCell(ci:number,cj:number,roads:number[][][],roundabouts:Array<{x:number;y:number}>):{name:string;angle:number}{
  const cx=ci*TILE_M,cy=cj*TILE_M,half=TILE_M/2;
  const ex={n:false,e:false,s:false,w:false};let any=false;
  if(roundabouts.some(r=>Math.hypot(r.x-cx,r.y-cy)<14))return {name:'roundabout',angle:0};
  let diagScore=0,diagSlope=0,diagAngle=0,diagBest=0;
  for(const line of roads)for(let i=0;i<line.length-1;i++){
    const[x1,y1]=line[i],[x2,y2]=line[i+1];
    if(!segRect(x1,y1,x2,y2,cx-half,cy-half,cx+half,cy+half))continue;
    any=true;
    const ang=Math.abs(Math.atan2(y2-y1,x2-x1))*180/Math.PI;
    const folded=ang>90?180-ang:ang;
    if(folded>24&&folded<66){const L=Math.hypot(x2-x1,y2-y1);diagScore+=L;diagSlope+=(y2-y1)*(x2-x1);if(L>diagBest){diagBest=L;diagAngle=Math.atan2(y2-y1,x2-x1);}}
    if(segRect(x1,y1,x2,y2,cx-7,cy+half-2,cx+7,cy+half+2))ex.n=true;
    if(segRect(x1,y1,x2,y2,cx-7,cy-half-2,cx+7,cy-half+2))ex.s=true;
    if(segRect(x1,y1,x2,y2,cx+half-2,cy-7,cx+half+2,cy+7))ex.e=true;
    if(segRect(x1,y1,x2,y2,cx-half-2,cy-7,cx-half+2,cy+7))ex.w=true;
  }
  if(!any)return {name:'sidewalk',angle:0};
  const exitCount=[ex.n,ex.e,ex.s,ex.w].filter(Boolean).length;
  if(diagScore>6&&exitCount<4)return {name:'diagonal-nw-se',angle:diagAngle};
  const c=[ex.n,ex.e,ex.s,ex.w].filter(Boolean).length;
  if(c>=4)return {name:'intersection',angle:0};
  if(c===3)return {name:ex.n&&ex.e&&ex.w?'t-north':ex.s&&ex.e&&ex.w?'t-south':'intersection',angle:0};
  if(ex.e&&ex.w)return {name:'straight-h',angle:0};
  if(ex.n&&ex.s)return {name:'straight-v',angle:0};
  if(ex.n&&ex.e)return {name:'corner-ne',angle:0};
  if(ex.n&&ex.w)return {name:'corner-nw',angle:0};
  if(ex.s&&ex.e)return {name:'corner-se',angle:0};
  if(ex.s&&ex.w)return {name:'corner-sw',angle:0};
  return {name:ex.e||ex.w?'straight-h':'straight-v',angle:0};
}

export const StreetBoard: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hubRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef({ cx: 0, cy: 30, tilePx: 150 });
  const originRef = useRef<LatLng>((() => {
    const q = new URLSearchParams(window.location.search);
    const lat = Number(q.get('lat'));
    const lng = Number(q.get('lng'));
    return lat && lng ? { lat, lng } : { lat: 41.6528, lng: -83.5382 }; // downtown Toledo
  })());
  const roadsRef = useRef<number[][][]>([]);
  const labelsRef = useRef<StreetLabel[]>([]);
  const roundaboutsRef = useRef<Array<{x:number;y:number}>>([]);
  const buildingsRef = useRef<Building[]>([]);
  const gasRef = useRef<GasStation[]>([]);
  const whackRef = useRef<GasStation[]>([]);
  const burgerRef = useRef<GasStation[]>([]);
  const tacoRef = useRef<GasStation[]>([]);
  const dizzyRef = useRef<GasStation[]>([]);
  const pizzaRef = useRef<GasStation[]>([]);
  const cfkRef = useRef<GasStation[]>([]);
  const dinerRef = useRef<GasStation[]>([]);
  const gasEatRef = useRef<GasStation[]>([]);
  const policeRef = useRef<GasStation[]>([]);
  const officersRef = useRef<Array<{ x1: number; y1: number; x2: number; y2: number; segLen: number; phase0: number; side: number }>>([]);
  const officerSpawnAtRef = useRef(0);
  const civsRef = useRef<Array<{ x1: number; y1: number; x2: number; y2: number; segLen: number; phase0: number; side: number; kind: number; personality: string; speed: number; pauseStart?: number; pausedTotal?: number }>>([]);
  const civSpawnAtRef = useRef(0);
  const peopleRef = useRef<any[]>([]);
  const gangAggroRef = useRef<Record<string, number>>({}); // gang -> hostile-until ms (1-min cooldown after player gets away)
  const pedGraphRef = useRef<any>(null); // sidewalk/crosswalk routing graph cache
  const peopleSpawnRef = useRef(0);
  const peopleClockRef = useRef(0);
  const ambulanceRef = useRef<any>(null);
  const lastPunchRef = useRef(0);
  const copCarsRef = useRef<any[]>([]);
  const criminalSpawnRef = useRef({ next: 0, count: 0 });
  const carFireRef = useRef({ health: 100, onFire: false, fireAt: 0, explodedAt: 0, outAt: 0 });
  const fireTruckRef = useRef<any>(null);
  const prisonRef = useRef<GasStation[]>([]);
  const hospitalRef = useRef<GasStation[]>([]);
  const fireRef = useRef<GasStation[]>([]);
  const groceryRef = useRef<GasStation[]>([]);
  const pharmacyRef = useRef<GasStation[]>([]);
  const carLotRef = useRef<GasStation[]>([]);
  const mallRef = useRef<GasStation[]>([]);
  const motelRef = useRef<GasStation[]>([]);
  const hotelRef = useRef<GasStation[]>([]);
  const barRef = useRef<GasStation[]>([]);
  const clubRef = useRef<GasStation[]>([]);
  const airportRef = useRef<GasStation[]>([]);
  const schoolRef = useRef<GasStation[]>([]);
  const collegeRef = useRef<GasStation[]>([]);
  const stadiumRef = useRef<GasStation[]>([]); const soccerRef = useRef<GasStation[]>([]); const arenaRef = useRef<GasStation[]>([]); const hockeyRef = useRef<GasStation[]>([]); const ballparkRef = useRef<GasStation[]>([]); const funParkRef = useRef<GasStation[]>([]);
  const libraryRef = useRef<GasStation[]>([]);
  const dollarRef = useRef<GasStation[]>([]);
  const bankRef = useRef<GasStation[]>([]); const casinoRef = useRef<GasStation[]>([]);
  const railroadRef = useRef<GasStation[]>([]);
  const subwayRef = useRef<GasStation[]>([]);
  const trailerRef = useRef<GasStation[]>([]);
  const busRef = useRef<GasStation[]>([]); const busStopRef = useRef<GasStation[]>([]); const marinaRef = useRef<GasStation[]>([]); const militaryRef = useRef<GasStation[]>([]); const churchRef = useRef<GasStation[]>([]); const theaterRef = useRef<GasStation[]>([]); const zooRef = useRef<GasStation[]>([]); const autoRef = useRef<GasStation[]>([]); const postRef = useRef<GasStation[]>([]); const courtRef = useRef<GasStation[]>([]); const farmRef = useRef<GasStation[]>([]); const wareRef = useRef<GasStation[]>([]); const lightRef = useRef<GasStation[]>([]);
  const greyRoutesRef = useRef<Array<Array<[number, number]>>>([]);
  useEffect(() => {
    const cities: Array<[number, number]> = [
      [41.6395,-83.5375],[42.3280,-83.0585],[41.4993,-81.6944],[39.9612,-82.9988],[41.8781,-87.6298],
      [39.1031,-84.5120],[40.4406,-79.9959],[39.7684,-86.1581],[41.0793,-85.1394],[39.7589,-84.1916],
      [38.2527,-85.7585],[36.1627,-86.7816],[33.7490,-84.3880],[40.7128,-74.0060],[40.7357,-74.1724],
      [38.9072,-77.0369],[39.2904,-76.6122],[35.2271,-80.8431],[32.7767,-96.7970],[29.7604,-95.3698],
      [33.4484,-112.0740],[34.0522,-118.2437],[37.7749,-122.4194],[47.6062,-122.3321],[39.7392,-104.9903],
      [41.2565,-95.9345],[38.6270,-90.1994],[35.1495,-90.0490],[29.9511,-90.0715],[30.3322,-81.6557],
      [25.7617,-80.1918],[28.5383,-81.3792],[42.3601,-71.0589],[39.9526,-75.1652],[43.0389,-87.9065],
      [44.9778,-93.2650],[39.0997,-94.5786],[35.4676,-97.5164],[36.1699,-115.1398],[40.7608,-111.8910],[43.6532,-79.3832],[45.5019,-73.5674],[49.2827,-123.1207],[51.0447,-114.0719],[53.5461,-113.4938],[49.8951,-97.1384],[43.7,-79.4],[42.8864,-78.8784],[43.1566,-77.6088],[42.6526,-73.7562],[41.3083,-72.9279],[41.8240,-71.4128],[37.5407,-77.4360],[36.8508,-75.9779],[35.7796,-78.6382],[34.0007,-81.0348],[33.4735,-82.0105],[32.0809,-81.0912],[30.4383,-84.2807],[27.9506,-82.4572],[26.1224,-80.1373],[24.5551,-81.7800],[30.4515,-91.1546],[32.2988,-90.1848],[33.5207,-86.8025],[34.7304,-86.5861],[35.0456,-85.3097],[35.9606,-83.9207],[37.6872,-97.3301],[35.2226,-101.8313],[35.0844,-106.6504],[32.2217,-110.9265],[32.7157,-117.1611],[36.7378,-119.7871],[37.3387,-121.8853],[38.5816,-121.4944],[45.5152,-122.6784],[47.6588,-117.4260],[43.6150,-116.2023],[40.2338,-111.6585],[39.5296,-119.8138],[44.9537,-93.0900],[41.5868,-93.6250],[40.8136,-96.7026],[43.5446,-96.7311],[46.8772,-96.7898],[43.0759,-89.4840],[42.3314,-83.0458],[42.9634,-85.6681],[41.7658,-72.6734],[40.2732,-76.8867],[39.7392,-75.5398],[38.2527,-85.7585],[39.2904,-76.6122],[35.5951,-82.3215],[34.8526,-82.3940],[33.7490,-84.3880],[32.4610,-84.9877],[31.5804,-84.1557],[30.6954,-88.0399],[30.3935,-86.4958],[29.6516,-82.3248],[26.6406,-81.8723],[26.1420,-81.7948],[25.7617,-80.1918],[28.0345,-80.5887],[29.2108,-81.0228],[30.3322,-81.6557]
    ];
    const pairs: Array<[number, number]> = [[0,1],[0,2],[0,3],[0,4],[0,5],[0,6],[0,7],[0,10],[0,11],[0,12],[0,13],[0,15],[1,4],[4,24],[4,31],[4,35],[12,29],[12,28],[13,32],[13,15],[18,19],[20,21],[21,22],[22,23],[24,25],[28,30],[30,21],[2,6],[3,5],[7,11],[40,13],[41,40],[42,23],[43,42],[44,43],[45,36],[46,40],[47,2],[48,47],[49,13],[50,32],[51,50],[52,15],[53,52],[54,34],[55,54],[56,55],[57,56],[58,57],[59,58],[60,59],[61,60],[62,28],[63,62],[64,63],[65,64],[66,65],[67,66],[68,11],[69,68],[70,37],[71,70],[72,71],[73,20],[74,73],[75,74],[76,75],[77,21],[78,77],[79,22],[80,79],[81,80],[82,23],[83,82],[84,83],[85,39],[86,85],[87,35],[88,87],[89,88],[90,89],[91,90],[92,36],[93,92],[94,33],[95,94],[96,12],[97,96],[98,97],[99,98],[100,99],[101,100],[102,101],[103,102],[104,103],[105,104],[106,105],[107,106],[108,107],[109,108],[110,109],[111,110],[112,111]];
    let cancelled = false;
    (async () => {
      for (const [a,b] of pairs) {
        if (cancelled) return;
        try {
          const [la1,lo1]=cities[a]; const [la2,lo2]=cities[b];
          const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${lo1},${la1};${lo2},${la2}?overview=simplified&geometries=geojson`);
          const j = await r.json();
          const coords = j?.routes?.[0]?.geometry?.coordinates;
          if (Array.isArray(coords) && coords.length > 1) greyRoutesRef.current.push(coords as Array<[number,number]>);
        } catch {}
      }
    })();
    return () => { cancelled = true; };
  }, []);
  const subwayLinesRef = useRef<number[][][]>([]);
  const undergroundRef = useRef(false);
  const railwaysRef = useRef<number[][][]>([]);
  const terrainRef = useRef<Terrain[]>([]);
  const vehiclesRef = useRef<{x:number;y:number}[]>([]);
  const intersectionsRef = useRef<{ roads: number[][][]; list: { x: number; y: number; arms: { dx: number; dy: number }[] }[] } | null>(null);
  const busStateRef = useRef(new Map<string, { pos: number; dir: number; dwell: number }>());
  const lastFrameRef = useRef(0);
  const bakeRef = useRef<{ canvas: HTMLCanvasElement; cx: number; cy: number; pxPerM: number; roads: number; terrain: number; buildings: number; imgs: number; funParks: number } | null>(null);
  const heroRef = useRef({ x: 0, y: 30, angle: 0, moving: false });
  const inputRef = useRef({ x: 0, y: 0, run: false, cross: false, triangle: false, circle: false, punchAt: 0, jumpAt: 0, xWas: false });
  const carRef = useRef({ x: -1.5, y: 27.5, angle: -0.66, speed: 0, driving: false });
  const promptRef = useRef<HTMLDivElement | null>(null);
  const loadRef = useRef<HTMLDivElement | null>(null);
  const joyRef = useRef<HTMLDivElement | null>(null);
  const joyKnobRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    if (!ctx) return;
    const images = new Map<string, HTMLImageElement>();
    for (const [name, src] of Object.entries(STREET_SPRITES)) {
      const img = new Image();
      img.src = src;
      images.set(name, img);
    }
    viewRef.current.tilePx = Math.min(window.innerWidth, window.innerHeight) * 0.98; // street fills the screen either way the phone/tablet turns
    // sideways (landscape) support: keep the same street size when rotated
    let lastMin = Math.min(window.innerWidth, window.innerHeight);
    const onResize = () => {
      const m = Math.min(window.innerWidth, window.innerHeight);
      if (m > 0 && lastMin > 0 && m !== lastMin) {
        viewRef.current.tilePx = Math.min(1100, Math.max(36, viewRef.current.tilePx * (m / lastMin)));
      }
      lastMin = m;
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    // RULE: no building/sprite in the street or on the sidewalk, anywhere.
    // Every placed sprite is pushed back until all 4 corners clear the
    // sidewalk edge (17.5m from the road centerline), checked against
    // every nearby road, so corners can't clip a cross street either.
    const nearestRoadPt = (px: number, py: number, roads: number[][][]) => {
      let bestD = Infinity; let nx = px; let ny = py;
        for (const line of roads) {
          for (let i = 0; i < line.length - 1; i++) {
            const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
            if (Math.abs(x1 - px) > 160 && Math.abs(x2 - px) > 160) continue;
            if (Math.abs(y1 - py) > 160 && Math.abs(y2 - py) > 160) continue;
            const dx = x2 - x1; const dy = y2 - y1;
            const len2 = dx * dx + dy * dy || 1;
            const tt = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
            const qx = x1 + dx * tt; const qy = y1 + dy * tt;
            const d = Math.hypot(px - qx, py - qy);
            if (d < bestD) { bestD = d; nx = qx; ny = qy; }
          }
        }
        return { d: bestD, nx, ny };
      };
      const clearOfStreets = (list: GasStation[], sizeM: number, roads: number[][][]) => {
        for (const g of list) {
          for (let iter = 0; iter < 16; iter++) {
            const c = nearestRoadPt(g.x, g.y, roads);
            if (!isFinite(c.d)) break;
            // facing: front of sprite toward nearest road point
            let fx = c.nx - g.x; let fy = c.ny - g.y;
            const fl = Math.hypot(fx, fy) || 1; fx /= fl; fy /= fl;
            const rx = -fy; const ry = fx;
            const half = sizeM / 2;
            let worst: { d: number; nx: number; ny: number; cx: number; cy: number } | null = null;
            for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
              const cx = g.x + fx * half * a + rx * half * b;
              const cy = g.y + fy * half * a + ry * half * b;
              const n = nearestRoadPt(cx, cy, roads);
              if (!worst || n.d < worst.d) worst = { ...n, cx, cy };
            }
            if (!worst || worst.d >= 42) break;
            // push straight away from the street nearest the center: never across a street
            let px = g.x - c.nx; let py = g.y - c.ny;
            const pl = Math.hypot(px, py);
            if (pl < 0.01) { px = -fx; py = -fy; } else { px /= pl; py /= pl; }
            const push = 42 - worst.d + 0.5;
            g.x += px * push; g.y += py * push;
          }
        }
      };
      let fetching = false;
      let loadTimer: ReturnType<typeof setTimeout> | null = null;
      const loadRoads = () => {
        if (fetching) return;
        fetching = true;
        let gotRoads = false;
        if (loadRef.current && roadsRef.current.length === 0) {
          loadRef.current.style.display = 'block';
          loadRef.current.textContent = 'LOADING WORLD...';
        }
        fetchWorldRoads(originRef.current)
          .then(({ roads, labels, roundabouts, buildings, gasStations, whackDonalds, burgerQueens, tacoHells, dizzys, pizzaFaces, cfks, diners, gasEats, policeStations, prisons, hospitals, fireStations, groceries, pharmacies, carLots, malls, motels, hotels, bars, clubs, airports, schools, colleges, stadiums, soccers, arenas, hockeys, ballparks, funParks, libraries, dollarStores, banks, casinos, railroads, subways, trailerParks, busStations, busStops, marinas, militaryBases, churches, theaters, zoos, autoShops, postOffices, courthouses, farms, warehouses, lighthouses, subwayLines, railways, terrain }) => { gotRoads = roads.length > 0; // snap big places onto their real building footprint center (POI pin can sit in the parking lot)
          const bigBuildings = buildings.filter((b) => {
            const xs = b.polygon.map((q) => q[0]); const ys = b.polygon.map((q) => q[1]);
            return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) >= 900;
          });
          for (const list of [malls, groceries, hospitals, prisons]) {
            for (const g of list) {
              let best: { x: number; y: number; d: number } | null = null;
              for (const b of bigBuildings) {
                if (Math.abs(b.polygon[0][0] - g.x) > 220 || Math.abs(b.polygon[0][1] - g.y) > 220) continue;
                let cx = 0, cy = 0, minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
                for (const [x, y] of b.polygon) { cx += x; cy += y; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
                if ((maxX - minX) * (maxY - minY) < 900) continue;
                cx /= b.polygon.length; cy /= b.polygon.length;
                const d = Math.hypot(cx - g.x, cy - g.y);
                if (d < 130 && (!best || d < best.d)) best = { x: cx, y: cy, d };
              }
              if (best) { g.x = best.x; g.y = best.y; }
            }
          }
          clearOfStreets(gasStations, 34, roads); clearOfStreets(prisons, 64, roads); clearOfStreets(hospitals, 58, roads); clearOfStreets(groceries, 64, roads); clearOfStreets(carLots, 58, roads); clearOfStreets(malls, 58, roads); clearOfStreets(motels, 50, roads); clearOfStreets(hotels, 50, roads); clearOfStreets(bars, 38, roads); clearOfStreets(clubs, 38, roads); clearOfStreets(airports, 64, roads); clearOfStreets(schools, 58, roads); clearOfStreets(colleges, 64, roads); clearOfStreets(stadiums, 80, roads); clearOfStreets(libraries, 58, roads); clearOfStreets(dollarStores, 46, roads); clearOfStreets(banks, 50, roads); for (const l of [whackDonalds, burgerQueens, tacoHells, dizzys, pizzaFaces, cfks, diners, gasEats, policeStations, fireStations, pharmacies]) clearOfStreets(l, 38, roads); // no building on top of another building: push placed sprites apart until lots don't overlap
          for (const list of [gasStations, whackDonalds, burgerQueens, tacoHells, dizzys, pizzaFaces, cfks, diners, gasEats, policeStations, prisons, hospitals, fireStations, groceries, pharmacies, carLots, malls, motels, hotels, bars, clubs, schools, colleges, libraries, dollarStores, banks]) {
            if (list.length > 90) { list.sort((a, b) => (a.x * a.x + a.y * a.y) - (b.x * b.x + b.y * b.y)); list.length = 90; }
          }
          const sized: Array<{ list: GasStation[]; size: number }> = [
            { list: gasStations, size: 38 }, { list: prisons, size: 72 }, { list: groceries, size: 72 },
            { list: hospitals, size: 64 }, { list: carLots, size: 64 }, { list: malls, size: 64 },
            { list: motels, size: 56 }, { list: hotels, size: 56 }, { list: fireStations, size: 48 },
            { list: pharmacies, size: 48 }, { list: whackDonalds, size: 42 }, { list: burgerQueens, size: 42 },
            { list: tacoHells, size: 42 }, { list: dizzys, size: 42 }, { list: pizzaFaces, size: 42 },
            { list: cfks, size: 42 }, { list: diners, size: 42 }, { list: gasEats, size: 42 },
            { list: policeStations, size: 42 }, { list: bars, size: 42 }, { list: clubs, size: 42 }, { list: airports, size: 72 }, { list: schools, size: 64 }, { list: colleges, size: 72 }, { list: stadiums, size: 88 }, { list: libraries, size: 64 }, { list: dollarStores, size: 50 }, { list: banks, size: 56 },
          ];
          for (const s of sized) {
            const seen = new Map<string, GasStation[]>();
            for (let i = s.list.length - 1; i >= 0; i--) {
              const g = s.list[i]; const gx = Math.floor(g.x / 60), gy = Math.floor(g.y / 60);
              let dup = false;
              for (let a = -1; a <= 1 && !dup; a++) for (let b = -1; b <= 1 && !dup; b++) {
                for (const o of seen.get((gx + a) + ',' + (gy + b)) ?? []) {
                  if (Math.hypot(o.x - g.x, o.y - g.y) < 60) { dup = true; break; }
                }
              }
              if (dup) s.list.splice(i, 1);
              else { const k = gx + ',' + gy; const arr = seen.get(k); if (arr) arr.push(g); else seen.set(k, [g]); }
            }
          }
          // one per block: same business twice on a block -> keep 1;
          // restaurants total: 3 restaurants on a block -> keep 1
          {
            const restLists = [whackDonalds, burgerQueens, tacoHells, dizzys, pizzaFaces, cfks, diners];
            const kept: GasStation[] = [];
            for (const list of restLists) {
              for (let i = list.length - 1; i >= 0; i--) {
                if (kept.some((k) => Math.abs(k.x - list[i].x) < 90 && Math.abs(k.y - list[i].y) < 90 && Math.hypot(k.x - list[i].x, k.y - list[i].y) < 90)) list.splice(i, 1);
                else kept.push(list[i]);
              }
            }
            for (const s of sized) {
              if (restLists.includes(s.list)) continue;
              const seen: GasStation[] = [];
              for (let i = s.list.length - 1; i >= 0; i--) {
                if (seen.some((k) => Math.hypot(k.x - s.list[i].x, k.y - s.list[i].y) < 90)) s.list.splice(i, 1);
                else seen.push(s.list[i]);
              }
            }
          }
          const entries: Array<{ g: GasStation; size: number; list: GasStation[] }> = [];
          for (const s of sized) for (const g of s.list) entries.push({ g, size: s.size, list: s.list });
          const gridOf = () => {
            const grid = new Map<string, number[]>();
            entries.forEach((e, i) => {
              const k = Math.floor(e.g.x / 100) + ',' + Math.floor(e.g.y / 100);
              const arr = grid.get(k); if (arr) arr.push(i); else grid.set(k, [i]);
            });
            return grid;
          };
          const neighbors = (grid: Map<string, number[]>, x: number, y: number) => {
            const out: number[] = [];
            const gx = Math.floor(x / 100), gy = Math.floor(y / 100);
            for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
              const arr = grid.get((gx + a) + ',' + (gy + b)); if (arr) out.push(...arr);
            }
            return out;
          };
          for (let round = 0; round < 2; round++) {
          for (let pass = 0; pass < 10; pass++) {
            let moved = false;
            const grid = gridOf();
            for (let i = 0; i < entries.length; i++) {
              for (const j of neighbors(grid, entries[i].g.x, entries[i].g.y)) {
                if (j <= i) continue;
                const a = entries[i], b = entries[j];
                const minD = (a.size + b.size) * 0.50;
                let dx = b.g.x - a.g.x, dy = b.g.y - a.g.y;
                let d = Math.hypot(dx, dy);
                if (d >= minD) continue;
                if (d < 0.01) { dx = 1; dy = 0.3; d = Math.hypot(dx, dy); }
                const push = (minD - d) / d;
                b.g.x += dx * push; b.g.y += dy * push;
                moved = true;
              }
            }
            if (!moved) break;
          }
          for (const l of [gasStations,whackDonalds,burgerQueens,tacoHells,dizzys,pizzaFaces,cfks,diners,gasEats,policeStations,fireStations,pharmacies,bars,clubs,hotels,motels,banks, casinos,dollarStores,groceries,malls,carLots,hospitals,prisons,schools,colleges,libraries]) for (const g of l) { g.x = Math.round(g.x/48)*48; g.y = Math.round(g.y/48)*48; }
          clearOfStreets(gasStations, 34, roads); clearOfStreets(prisons, 64, roads); clearOfStreets(hospitals, 58, roads); clearOfStreets(groceries, 64, roads); clearOfStreets(carLots, 58, roads); clearOfStreets(malls, 58, roads); clearOfStreets(motels, 50, roads); clearOfStreets(hotels, 50, roads); clearOfStreets(bars, 38, roads); clearOfStreets(clubs, 38, roads); clearOfStreets(airports, 64, roads); clearOfStreets(schools, 58, roads); clearOfStreets(colleges, 64, roads); clearOfStreets(stadiums, 80, roads); clearOfStreets(libraries, 58, roads); clearOfStreets(dollarStores, 46, roads); clearOfStreets(banks, 50, roads);
          for (const l of [whackDonalds, burgerQueens, tacoHells, dizzys, pizzaFaces, cfks, diners, gasEats, policeStations, fireStations, pharmacies]) clearOfStreets(l, 38, roads);
          }
          // guarantee: anything still on top of another building comes out
          {
            const grid = gridOf(); const dead = new Set<number>();
            for (let i = 0; i < entries.length; i++) {
              if (dead.has(i)) continue;
              for (const j of neighbors(grid, entries[i].g.x, entries[i].g.y)) {
                if (j <= i || dead.has(j)) continue;
                const a = entries[i], b = entries[j];
                if (Math.hypot(b.g.x - a.g.x, b.g.y - a.g.y) < (a.size + b.size) * 0.44) dead.add(j);
              }
            }
            for (const j of [...dead].sort((a, b) => b - a)) {
              const idx = entries[j].list.indexOf(entries[j].g);
              if (idx >= 0) entries[j].list.splice(idx, 1);
              entries.splice(j, 1);
            }
          }
          // map buildings on top of each other: keep the bigger one
          
          
          // STREET SWEEP: erase any business still in a street/sidewalk
          for (const l of [gasStations,whackDonalds,burgerQueens,tacoHells,dizzys,pizzaFaces,cfks,diners,gasEats,policeStations,fireStations,pharmacies,bars,clubs,hotels,motels,banks,dollarStores,groceries,malls,carLots,hospitals,prisons,schools,colleges,libraries,airports,stadiums]) {
            for (let i=l.length-1;i>=0;i--) { const g=l[i]; let bad=false;
              for (const [ox,oy] of [[0,0]] as const) {
                if (nearestRoadPt(g.x+ox,g.y+oy,roads).d < 10 || nearestRoadPt(g.x+ox,g.y+oy,railways).d < 16) { bad=true; break; } }
              if (bad) l.splice(i,1); } }
          roadsRef.current = roads; labelsRef.current = labels; roundaboutsRef.current = roundabouts; buildingsRef.current = buildings; gasRef.current = gasStations; whackRef.current = whackDonalds; burgerRef.current = burgerQueens; tacoRef.current = tacoHells; dizzyRef.current = dizzys; pizzaRef.current = pizzaFaces; cfkRef.current = cfks; dinerRef.current = diners; gasEatRef.current = gasEats; policeRef.current = policeStations; prisonRef.current = prisons; hospitalRef.current = hospitals; fireRef.current = fireStations; groceryRef.current = groceries; pharmacyRef.current = pharmacies; carLotRef.current = carLots; mallRef.current = malls; motelRef.current = motels; hotelRef.current = hotels; barRef.current = bars; clubRef.current = clubs; airportRef.current = airports; schoolRef.current = schools; collegeRef.current = colleges; stadiumRef.current = stadiums; soccerRef.current = soccers; arenaRef.current = arenas; hockeyRef.current = hockeys; ballparkRef.current = ballparks; funParkRef.current = funParks; libraryRef.current = libraries; dollarRef.current = dollarStores; bankRef.current = banks; casinoRef.current = casinos; railroadRef.current = railroads; subwayRef.current = subways; trailerRef.current = trailerParks; busRef.current = busStations; busStopRef.current = busStops; marinaRef.current = marinas; militaryRef.current = militaryBases; churchRef.current = churches; theaterRef.current = theaters; zooRef.current = zoos; autoRef.current = autoShops; postRef.current = postOffices; courtRef.current = courthouses; farmRef.current = farms; wareRef.current = warehouses; lightRef.current = lighthouses; subwayLinesRef.current = subwayLines; railwaysRef.current = railways; terrainRef.current = terrain; })
          .catch(() => undefined)
          .finally(() => {
            fetching = false;
            if (gotRoads) {
              if (loadRef.current) loadRef.current.style.display = 'none';
            } else if (roadsRef.current.length === 0) {
              // tiles didn't come in (slow connection): say so and keep retrying
              // instead of sitting on blank ground forever
              if (loadRef.current) {
                loadRef.current.style.display = 'block';
                loadRef.current.textContent = 'STILL LOADING - RETRYING...';
              }
              if (loadTimer) clearTimeout(loadTimer);
              loadTimer = setTimeout(loadRoads, 4000);
            }
          });
      };
      loadRoads();
      const keys = new Set<string>();
      const syncKeys = () => {
        inputRef.current.x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
        inputRef.current.y = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
        inputRef.current.run = keys.has('shift');
      };
      const keyDown = (e: KeyboardEvent) => { keys.add(e.key.toLowerCase()); syncKeys(); };
      const keyUp = (e: KeyboardEvent) => { keys.delete(e.key.toLowerCase()); syncKeys(); };
      window.addEventListener('keydown', keyDown);
      window.addEventListener('keyup', keyUp);

      let raf = 0;
      const draw = () => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        // character movement: joystick / WASD / game controller
        const now = performance.now();
        const dt = Math.min(0.1, (now - ((draw as any)._last ?? now)) / 1000);
        (draw as any)._last = now;
        let ix = inputRef.current.x;
        let iy = inputRef.current.y;
        let run = inputRef.current.run;
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        for (const pad of pads) {
          if (!pad) continue;
          const ax = pad.axes[0] ?? 0;
          const ay = pad.axes[1] ?? 0;
          if (Math.hypot(ax, ay) > 0.18) { ix = ax; iy = ay; }
          if (pad.buttons[14]?.pressed) ix = -1;
          if (pad.buttons[15]?.pressed) ix = 1;
          if (pad.buttons[12]?.pressed) iy = -1;
          if (pad.buttons[13]?.pressed) iy = 1;
          if (pad.buttons[2]?.pressed || pad.buttons[7]?.pressed || pad.buttons[10]?.pressed) run = true; // Square / R2 / L3
        if (pad.buttons[1]?.pressed && !inputRef.current.circle) { inputRef.current.circle = true; inputRef.current.punchAt = performance.now(); }
        if (!pad.buttons[1]?.pressed && inputRef.current.circle) inputRef.current.circle = false;
        }
        const xPad = pads.some((pad) => pad?.buttons[0]?.pressed); // X = jump (on foot)
        if (xPad && !inputRef.current.xWas && !carRef.current.driving) inputRef.current.jumpAt = performance.now();
        inputRef.current.xWas = xPad;
        const r3 = pads.some((pad) => pad?.buttons[11]?.pressed); // R3 zoom steps
        if (r3 && !(draw as any)._r3Was) {
          const step = (((draw as any)._zoomStep ?? 0) + 1) % 4;
          (draw as any)._zoomStep = step;
          const base = Math.min(window.innerWidth, window.innerHeight) * 0.98;
          viewRef.current.tilePx = step === 0 ? base : Math.max(36, base / (step * 2.2));
        }
        (draw as any)._r3Was = r3;
        const hero = heroRef.current;
        const car = carRef.current;
        const crossPad = pads.some((pad) => pad?.buttons[3]?.pressed); // Triangle = enter/exit
        const crossNow = inputRef.current.triangle || crossPad;
        if (crossNow && !(draw as any)._crossWas) {
          const nearSubway = subwayRef.current.some((g) => Math.hypot(hero.x - g.x, hero.y - g.y) < 30);
          if (!car.driving && (undergroundRef.current || nearSubway)) {
            undergroundRef.current = !undergroundRef.current;
          } else if (car.driving) {
            car.driving = false;
            car.speed = 0;
            hero.x = car.x + Math.sin(car.angle) * 3.2;
            hero.y = car.y + Math.cos(car.angle) * 3.2;
          } else if (Math.hypot(hero.x - car.x, hero.y - car.y) < 7) {
            car.driving = true;
          }
        }
        (draw as any)._crossWas = crossNow;
        if (promptRef.current) {
          const near = !car.driving && Math.hypot(hero.x - car.x, hero.y - car.y) < 7;
          promptRef.current.style.display = near || car.driving ? 'block' : 'none';
          promptRef.current.textContent = car.driving ? '△ = GET OUT · ✕ = DRIVE' : '△ = ENTER CAR';
        }
        // RULE: car and hero can't go through buildings — only over them
        // (flying/jumping later). Footprint buildings + every placed sprite
        // building block movement.
        const inAnyBuilding = (x: number, y: number) => {
          for (const b of buildingsRef.current) {
            const poly = b.polygon;
            let inside = false;
            for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
              const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
              if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
            }
            if (inside) return true;
          }
          for (const list of [gasRef.current, whackRef.current, burgerRef.current, tacoRef.current, dizzyRef.current, pizzaRef.current, cfkRef.current, dinerRef.current, gasEatRef.current, policeRef.current, prisonRef.current, hospitalRef.current, fireRef.current, groceryRef.current, pharmacyRef.current, carLotRef.current, mallRef.current, motelRef.current, hotelRef.current, barRef.current, clubRef.current, airportRef.current, schoolRef.current, collegeRef.current, stadiumRef.current, funParkRef.current, libraryRef.current, dollarRef.current, bankRef.current]) {
            for (const g of list) if (Math.hypot(g.x - x, g.y - y) < 13) return true;
          }
          return false;
        };
        const inWater = (x: number, y: number) => {
          const nearRoad = roadsRef.current.some((line) => {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1; const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
              if (Math.hypot(x - (x1 + dx * tt), y - (y1 + dy * tt)) < 12) return true;
            }
            return false;
          });
          if (nearRoad) return false; // bridge over water is fine
          return terrainRef.current.some((tt) => ['water','river','lake','pond','ocean'].includes(tt.kind) && (() => {
            let ins = false; const poly = tt.polygon;
            for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
              const [xi, yi] = poly[a]; const [xj, yj] = poly[b];
              if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins;
            }
            return ins;
          })());
        };
        if (car.driving) {
          const gas = Math.max(-iy, inputRef.current.cross || pads.some((pad) => pad?.buttons[0]?.pressed) ? 1 : -1);
          const steer = ix;
          car.speed += gas * 26 * dt;
          car.speed -= car.speed * 0.9 * dt;
          if (Math.abs(gas) < 0.1) car.speed -= car.speed * 1.6 * dt;
          car.speed = Math.max(-14, Math.min(40, car.speed));
          if (Math.abs(car.speed) > 0.4) {
            car.angle -= steer * 1.55 * dt * Math.sign(car.speed) * Math.min(1, Math.abs(car.speed) / 7);
          }
          const nx = car.x + Math.cos(car.angle) * car.speed * dt;
          const ny = car.y + Math.sin(car.angle) * car.speed * dt;
          const fx = nx + Math.cos(car.angle) * 2.4; const fy = ny + Math.sin(car.angle) * 2.4;
          const hitVehicle = (x: number, y: number) => vehiclesRef.current.some((v) => Math.hypot(v.x - x, v.y - y) < 9);
          const crashSpeed = Math.abs(car.speed);
          const blocked = inWater(nx, ny) || inAnyBuilding(nx, ny) || inAnyBuilding(fx, fy) || hitVehicle(nx, ny) || hitVehicle(fx, fy);
          if (blocked && crashSpeed > 12) {
            carFireRef.current.health -= (crashSpeed - 10) * 2.2;
            if (carFireRef.current.health <= 0 && !carFireRef.current.onFire) { carFireRef.current.onFire = true; carFireRef.current.fireAt = performance.now(); carFireRef.current.explodedAt = 0; }
          }
          if (!inWater(nx, ny) && !inWater(fx, fy) && !inAnyBuilding(nx, ny) && !inAnyBuilding(fx, fy) && !hitVehicle(nx, ny) && !hitVehicle(fx, fy)) { car.x = nx; car.y = ny; }
          else if (hitVehicle(nx, ny) || hitVehicle(fx, fy)) { car.speed = 0; }
          else if (!inWater(nx, car.y) && !inAnyBuilding(nx, car.y)) { car.x = nx; car.speed *= 0.4; }
          else if (!inWater(car.x, ny) && !inAnyBuilding(car.x, ny)) { car.y = ny; car.speed *= 0.4; }
          else car.speed = 0;
          hero.x = car.x; hero.y = car.y;
          viewRef.current.cx = car.x;
          viewRef.current.cy = car.y;
          hero.moving = false;
        }
        const mag = car.driving ? 0 : Math.hypot(ix, iy);
        hero.moving = mag > 0.12;
        if (hero.moving) {
          const speed = run ? 17 : 9.5;
          const nx = hero.x + (ix / Math.max(1, mag)) * speed * dt;
          const ny = hero.y - (iy / Math.max(1, mag)) * speed * dt;
          const distToRoad = (x: number, y: number) => {
            let best = Infinity;
            for (const line of roadsRef.current) {
              for (let i = 0; i < line.length - 1; i++) {
                const [x1, y1] = line[i];
                const [x2, y2] = line[i + 1];
                const dx = x2 - x1; const dy = y2 - y1;
                const len2 = dx * dx + dy * dy || 1;
                const tt = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
                best = Math.min(best, Math.hypot(x - (x1 + dx * tt), y - (y1 + dy * tt)));
              }
            }
            return best;
          };
          const inBuilding = (x: number, y: number) =>
            buildingsRef.current.some((b) => {
              let inside = false;
              const poly = b.polygon;
              for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
                const [xi, yi] = poly[i];
                const [xj, yj] = poly[j];
                if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
              }
              return inside;
            });
          const walkable = (x: number, y: number) =>
            !inWater(x, y) && !inBuilding(x, y) && !inAnyBuilding(x, y) && (performance.now() - inputRef.current.jumpAt < 520 || !vehiclesRef.current.some((v) => Math.hypot(v.x - x, v.y - y) < 7));
          if (walkable(nx, ny)) { hero.x = nx; hero.y = ny; }
          else if (walkable(nx, hero.y)) hero.x = nx;
          else if (walkable(hero.x, ny)) hero.y = ny;
          hero.angle = Math.atan2(-iy, ix);
          viewRef.current.cx = hero.x;
          viewRef.current.cy = hero.y;
        }
        if (Math.hypot(hero.x, hero.y) > 900) {
          const o = originRef.current;
          originRef.current = {
            lat: o.lat + hero.y / 110540,
            lng: o.lng + hero.x / (111320 * Math.cos((o.lat * Math.PI) / 180)),
          };
          const shiftX = hero.x;
          const shiftY = hero.y;
          hero.x = 0; hero.y = 0;
          car.x -= shiftX; car.y -= shiftY;
          // people (incl. dead bodies) and the ambulance live in the
          // same coordinates: shift them too, or a dead body is left
          // ~900m behind in the old origin and the medic walks to it
          for (const q of peopleRef.current) { q.x -= shiftX; q.y -= shiftY; q.tx -= shiftX; q.ty -= shiftY; if (q.homeX !== undefined) { q.homeX -= shiftX; q.homeY -= shiftY; } }
          if (ambulanceRef.current) { const a = ambulanceRef.current; a.x -= shiftX; a.y -= shiftY; a.medicX -= shiftX; a.medicY -= shiftY; a.homeX -= shiftX; a.homeY -= shiftY; }
          for (const c of copCarsRef.current as any[]) { c.x -= shiftX; c.y -= shiftY; c.tx -= shiftX; c.ty -= shiftY; }
          if (fireTruckRef.current) { const f = fireTruckRef.current; f.x -= shiftX; f.y -= shiftY; f.homeX -= shiftX; f.homeY -= shiftY; }
          viewRef.current.cx = 0; viewRef.current.cy = 0;
          // clear old-area data so car doesn't get stuck in old buildings
          roadsRef.current = []; buildingsRef.current = [];
          loadRoads();
        }
        const { cx, cy, tilePx } = viewRef.current;
        const pxPerM = tilePx / TILE_M;
        ctx.fillStyle = '#b7ae94';
        ctx.fillRect(0, 0, w, h);
        // Streets drawn right: continuous ribbons along the real Open Map
        // centerlines. No squares, no stamps, one layer.
        let drawCx = cx; let drawCy = cy; let drawW = w; let drawH = h;
        const toScreen = (x: number, y: number): [number, number] => [
          drawW / 2 + (x - drawCx) * pxPerM,
          drawH / 2 - (y - drawCy) * pxPerM,
        ];
        const offsetLine = (line: number[][], off: number): number[][] =>
          line.map(([x, y], i) => {
            const a = line[Math.max(0, i - 1)];
            const b = line[Math.min(line.length - 1, i + 1)];
            const dx = b[0] - a[0];
            const dy = b[1] - a[1];
            const len = Math.hypot(dx, dy) || 1;
            return [x + (-dy / len) * off, y + (dx / len) * off];
          });
        const strokeRoad = (
          line: number[][],
          widthM: number,
          style: string | CanvasPattern,
          dash?: number[]
        ) => {
          ctx.beginPath();
          line.forEach(([x, y], i) => {
            const [sx, sy] = toScreen(x, y);
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          });
          ctx.lineWidth = widthM * pxPerM;
          ctx.strokeStyle = style;
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.setLineDash(dash ?? []);
          ctx.stroke();
          ctx.setLineDash([]);
        };
        const sidewalkImg = images.get('sidewalk');
        const asphaltImg = images.get('straight-h');
        const sidewalkPattern =
          sidewalkImg && sidewalkImg.complete ? ctx.createPattern(sidewalkImg, 'repeat') : null;
        const drawStatic = () => {
        { const pc = ((window as any).__concretePattern ??= (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d')!; g.fillStyle = '#b8b2a4'; g.fillRect(0,0,64,64); const shades = ['#aaa294','#c4beb0','#9d9688','#cec8ba']; let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; for (let i = 0; i < 700; i++) { g.fillStyle = shades[Math.floor(rnd() * shades.length)]; g.fillRect(rnd() * 64, rnd() * 64, 2, 2); }  return c; })()); ctx.fillStyle = ctx.createPattern(pc, 'repeat') ?? '#b7ae94'; ctx.fillRect(0, 0, drawW, drawH); }
        // real terrain from the map: grass, woods, sand, fields, water, land use
        const TERRAIN_COLORS: Record<string, string> = {
          grass: '#7aa653', wood: '#3d6b35', forest: '#3d6b35', sand: '#e3d29b',
          farmland: '#c9b458', wetland: '#6f9a7d', rock: '#8a8578', glacier: '#eef4f8',
          ice: '#eef4f8', residential: '#a9b078', commercial: '#a89a86', industrial: '#9a948c',
          retail: '#aa9c88', school: '#9db87a', pitch: '#5da24e', playground: '#8fc46a',
          stadium: '#7fae62', hospital: '#a8b39a', cemetery: '#7d9a72', park: '#7aa653',
          water: '#3a7bd5', river: '#3a7bd5', lake: '#3a7bd5', pond: '#4a8bd8', ocean: '#2f6fc4',
          scrub: '#8a9a5c', heath: '#9a8a6a', quarry: '#a39a8c', landfill: '#9a8f7a',
          railway: '#8f8a7c', military: '#a89a7a', beach: '#e8d9a8',
          theme_park: '#86b364', water_park: '#7fc4bd',
        };
        const viewHalfW = w / 2 / pxPerM + 60;
        const viewHalfH = h / 2 / pxPerM + 60;
        for (const t of terrainRef.current) {
          const color = TERRAIN_COLORS[t.kind];
          if (!color && t.kind !== 'waterway') continue;
          if (!t.polygon.some(([x, y]) => Math.abs(x - drawCx) < viewHalfW + 3000 && Math.abs(y - drawCy) < viewHalfH + 3000)) continue;
          ctx.beginPath();
          t.polygon.forEach(([x, y], i) => {
            const [sx, sy] = toScreen(x, y);
            if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
          });
          if (t.kind === 'waterway') {
            ctx.lineWidth = 7 * pxPerM; ctx.strokeStyle = '#3a7bd5';
            ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
          } else {
            ctx.closePath();
            if (['grass','park','pitch','playground','residential','school','cemetery','stadium','theme_park'].includes(t.kind)) {
              const pc = ((window as any).__grassPattern ??= (() => {
                const c = document.createElement('canvas'); c.width = 64; c.height = 64;
                const g = c.getContext('2d')!;
                g.fillStyle = '#79a653'; g.fillRect(0, 0, 64, 64);
                const shades = ['#6b9a48','#86b45e','#5f8c3e','#92c06a','#74a34f'];
                let seed = 42;
                const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
                for (let i = 0; i < 900; i++) {
                  g.strokeStyle = shades[Math.floor(rnd() * shades.length)];
                  g.lineWidth = 1.4;
                  const x = rnd() * 64, y = rnd() * 64;
                  g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 3, y - 3 - rnd() * 4); g.stroke();
                }
                return c;
              })());
              ctx.fillStyle = ctx.createPattern(pc, 'repeat') ?? color;
            } else if (['commercial','retail','industrial','railway'].includes(t.kind)) {
              const pc = ((window as any).__concretePattern ??= (() => {
                const c = document.createElement('canvas'); c.width = 64; c.height = 64;
                const g = c.getContext('2d')!;
                g.fillStyle = '#b8b2a4'; g.fillRect(0, 0, 64, 64);
                const shades = ['#aaa294','#c4beb0','#9d9688','#cec8ba'];
                let seed = 7;
                const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
                for (let i = 0; i < 700; i++) { g.fillStyle = shades[Math.floor(rnd() * shades.length)]; g.fillRect(rnd() * 64, rnd() * 64, 2, 2); }
                return c;
              })());
              ctx.fillStyle = ctx.createPattern(pc, 'repeat') ?? color;
            } else if (['wood','forest','sand','beach','water','river','lake','pond','ocean','farmland','wetland','rock','glacier','ice','scrub','heath','military','quarry','landfill'].includes(t.kind)) {
              const key = t.kind;
              const cache: any = ((window as any).__terrainPatterns ??= {});
              if (!cache[key]) {
                const c = document.createElement('canvas'); c.width = 64; c.height = 64;
                const g = c.getContext('2d')!;
                let seed = key.length * 131 + 17;
                const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
                if (key === 'wood' || key === 'forest') {
                  g.fillStyle = '#3d6b35'; g.fillRect(0,0,64,64);
                  for (let i = 0; i < 46; i++) { const x = rnd()*64, y = rnd()*64, r = 5+rnd()*6; g.fillStyle = ['#2e5628','#4a7d3e','#386231'][i%3]; g.beginPath(); g.arc(x,y,r,0,7); g.fill(); g.fillStyle = '#5a3d22'; g.fillRect(x-1,y+r-2,2,4); }
                } else if (key === 'sand' || key === 'beach') {
                  g.fillStyle = '#e3d29b'; g.fillRect(0,0,64,64);
                  for (let i = 0; i < 900; i++) { g.fillStyle = ['#d6c186','#efe0ae','#c9b273'][i%3]; g.fillRect(rnd()*64, rnd()*64, 2, 1); }
                } else if (key === 'farmland') {
                  g.fillStyle = '#c9b458'; g.fillRect(0,0,64,64);
                  g.strokeStyle = 'rgba(120,95,40,0.55)'; g.lineWidth = 3;
                  for (let y = 4; y < 64; y += 10) { g.beginPath(); g.moveTo(0,y); g.lineTo(64,y); g.stroke(); }
                  for (let i = 0; i < 300; i++) { g.fillStyle = '#dcc46e'; g.fillRect(rnd()*64, rnd()*64, 2, 2); }
                } else if (key === 'wetland') {
                  g.fillStyle = '#6f9a7d'; g.fillRect(0,0,64,64);
                  for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(70,130,180,0.55)'; g.beginPath(); g.ellipse(rnd()*64, rnd()*64, 6+rnd()*8, 3+rnd()*4, rnd(), 0, 7); g.fill(); }
                  for (let i = 0; i < 240; i++) { g.strokeStyle = '#4e7d5a'; const x=rnd()*64,y=rnd()*64; g.beginPath(); g.moveTo(x,y); g.lineTo(x,y-4); g.stroke(); }
                } else if (key === 'rock') {
                  g.fillStyle = '#8a8578'; g.fillRect(0,0,64,64);
                  for (let i = 0; i < 60; i++) { g.fillStyle = ['#767165','#9c9688','#6a6558'][i%3]; g.beginPath(); const x=rnd()*64,y=rnd()*64; g.moveTo(x,y); g.lineTo(x+8+rnd()*8,y+3); g.lineTo(x+4,y+8+rnd()*6); g.closePath(); g.fill(); }
                } else if (key === 'glacier' || key === 'ice') {
                  g.fillStyle = '#eef4f8'; g.fillRect(0,0,64,64);
                  g.strokeStyle = 'rgba(150,195,225,0.8)'; g.lineWidth = 1.6;
                  for (let i = 0; i < 18; i++) { g.beginPath(); let x=rnd()*64,y=rnd()*64; g.moveTo(x,y); for (let s=0;s<4;s++){ x+=(rnd()-0.5)*22; y+=(rnd()-0.5)*22; g.lineTo(x,y);} g.stroke(); }
                } else if (key === 'military') {
                  g.fillStyle = '#e3d29b'; g.fillRect(0,0,64,64);
                  for (let i = 0; i < 900; i++) { g.fillStyle = ['#d6c186','#efe0ae','#c9b273'][i%3]; g.fillRect(rnd()*64, rnd()*64, 2, 1); }
                  for (let i = 0; i < 7; i++) { const x = rnd()*52, y = rnd()*56; g.fillStyle = '#5c6046'; g.fillRect(x, y, 11, 6); g.fillStyle = '#454a34'; g.fillRect(x, y, 11, 2); }
                } else if (key === 'quarry' || key === 'landfill') {
                  g.fillStyle = key === 'quarry' ? '#a39a8c' : '#9a8f7a'; g.fillRect(0,0,64,64);
                  for (let i = 0; i < 50; i++) { g.fillStyle = ['#8d8474','#b5ac9c','#7c7466'][i%3]; g.beginPath(); g.arc(rnd()*64, rnd()*64, 3+rnd()*6, 0, 7); g.fill(); }
                } else if (key === 'scrub' || key === 'heath') {
                  g.fillStyle = key === 'scrub' ? '#8a9a5c' : '#9a8a6a'; g.fillRect(0,0,64,64);
                  for (let i = 0; i < 500; i++) { g.strokeStyle = ['#75854c','#a3b26e','#857450'][i%3]; const x=rnd()*64,y=rnd()*64; g.beginPath(); g.moveTo(x,y); g.lineTo(x+(rnd()-0.5)*4,y-3-rnd()*3); g.stroke(); }
                } else {
                  g.fillStyle = '#3a7bd5'; g.fillRect(0,0,64,64);
                  g.strokeStyle = 'rgba(190,225,255,0.65)'; g.lineWidth = 2;
                  for (let i = 0; i < 22; i++) { const y = rnd()*64; g.beginPath(); for (let x=0;x<=64;x+=8) g.lineTo(x, y + Math.sin(x/9+i)*2.5); g.stroke(); }
                  for (let i = 0; i < 120; i++) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(rnd()*64, rnd()*64, 3, 1); }
                }
                cache[key] = c;
              }
              ctx.fillStyle = ctx.createPattern(cache[key], 'repeat') ?? color;
            } else ctx.fillStyle = color;
            ctx.fill();
          }
        }
        const roads = roadsRef.current.filter((line) => line.some(([x, y]) => Math.abs(x - drawCx) < viewHalfW + 90 && Math.abs(y - drawCy) < viewHalfH + 90));
        // sidewalk bed, then curb, then asphalt — same centerlines
        for (const line of roads) strokeRoad(line, 34, '#c9bd9e');
        for (const line of roads) strokeRoad(line, 21.6, '#8f8a7c');
        for (const line of roads) strokeRoad(line, 20, '#5b665c');
        // GTA street texture: dark tire-wear bands in each lane
        for (const line of roads) {
          strokeRoad(offsetLine(line, 4.6), 3.4, 'rgba(38,44,40,0.45)');
          strokeRoad(offsetLine(line, -4.6), 3.4, 'rgba(38,44,40,0.45)');
          strokeRoad(offsetLine(line, 0), 1.2, 'rgba(38,44,40,0.25)');
        }
        // sidewalk tile seams along both edges
        for (const line of roads) {
          strokeRoad(offsetLine(line, 13.5), 0.28, 'rgba(90,82,64,0.55)', [3.2 * pxPerM, 0.001]);
          strokeRoad(offsetLine(line, -13.5), 0.28, 'rgba(90,82,64,0.55)', [3.2 * pxPerM, 0.001]);
        }
        // railroad tracks on real railway lines, whole world
        const trackImg = images.get('track-tile');
        const trackSeen = new Set<string>();
        for (const line of railwaysRef.current) {
          if (trackImg && trackImg.complete) {
            for (let i = 0; i + 1 < line.length; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const segLen = Math.hypot(x2 - x1, y2 - y1);
              const ang = Math.atan2(-(y2 - y1), x2 - x1);
              for (let dd = 0; dd < segLen; dd += 9) {
                const mx = x1 + (x2 - x1) * ((dd + 4.5) / segLen);
                const my = y1 + (y2 - y1) * ((dd + 4.5) / segLen);
                const tk = Math.round(mx / 18) + ':' + Math.round(my / 18);
                if (trackSeen.has(tk)) continue; trackSeen.add(tk);
                const [sx, sy] = toScreen(mx, my);
                const size = Math.max(22 * pxPerM, 26);
                if (sx < -size || sy < -size || sx > drawW + size || sy > drawH + size) continue;
                ctx.save(); ctx.translate(sx, sy); ctx.rotate(ang);
                ctx.drawImage(trackImg, -size / 2, -size / 2, size, size);
                ctx.restore();
              }
            }
          }
        }
        // roundabout rings
        for (const r of roundaboutsRef.current) {
          const [sx, sy] = toScreen(r.x, r.y);
          ctx.beginPath(); ctx.arc(sx, sy, 8.8 * pxPerM, 0, Math.PI * 2);
          ctx.lineWidth = 1.2 * pxPerM; ctx.strokeStyle = '#b9b2a0'; ctx.stroke();
          ctx.beginPath(); ctx.arc(sx, sy, 6.1 * pxPerM, 0, Math.PI * 2);
          ctx.lineWidth = 4.6 * pxPerM; ctx.strokeStyle = '#4e5952'; ctx.stroke();
          ctx.beginPath(); ctx.arc(sx, sy, 3.6 * pxPerM, 0, Math.PI * 2);
          ctx.fillStyle = '#9a9a96'; ctx.fill();
          ctx.beginPath(); ctx.arc(sx, sy, 2.6 * pxPerM, 0, Math.PI * 2);
          ctx.fillStyle = '#2f7a34'; ctx.fill();
          ctx.beginPath(); ctx.arc(sx, sy, 6.1 * pxPerM, 0, Math.PI * 2);
          ctx.lineWidth = 0.32 * pxPerM; ctx.strokeStyle = '#ffffff';
          ctx.setLineDash([1.7 * pxPerM, 1.5 * pxPerM]); ctx.stroke(); ctx.setLineDash([]);
        }
        // lane lines follow the street, stop being squares
        for (const line of roads) {
          strokeRoad(offsetLine(line, 0.7), 0.42, '#d9a514');
          strokeRoad(offsetLine(line, -0.7), 0.42, '#d9a514');
          strokeRoad(offsetLine(line, 5.2), 0.42, '#ffffff', [2.4 * pxPerM, 2.2 * pxPerM]);
          strokeRoad(offsetLine(line, -5.2), 0.42, '#ffffff', [2.4 * pxPerM, 2.2 * pxPerM]);
        }
        // ONE building per Open Map footprint, redesigned to look like the
        // real building (Google Earth reference look): real shape, real
        // height, facade windows, parapet roof, AC units. No layers.
        const housePlaced: { x: number; y: number; s: number }[] = [];
        // Amusement/theme park grounds (theme_park + water_park land):
        // no houses on the grounds, and none crowding the park sprite.
        const parkGrounds = terrainRef.current
          .filter((t) => t.kind === 'theme_park' || t.kind === 'water_park')
          .map((t) => {
            let minX = 1e12, maxX = -1e12, minY = 1e12, maxY = -1e12;
            for (const [x, y] of t.polygon) {
              if (x < minX) minX = x; if (x > maxX) maxX = x;
              if (y < minY) minY = y; if (y > maxY) maxY = y;
            }
            return { polygon: t.polygon, minX, maxX, minY, maxY };
          });
        const inParkGrounds = (x: number, y: number) => parkGrounds.some((t) => {
          if (x < t.minX || x > t.maxX || y < t.minY || y > t.maxY) return false;
          let inside = false;
          const poly = t.polygon;
          for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
            if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
          }
          return inside;
        });
        const nearFunPark = (x: number, y: number) =>
          funParkRef.current.some((g) => Math.hypot(g.x - x, g.y - y) < (g.r ?? 260));
        // Larger 1-level footprints, gridded: a small footprint right behind
        // one of these is a garage (gets nothing); a small footprint on its
        // own is a real small house (Tokyo/Paris) and keeps its design.
        const bigHouseGrid = new Map<string, { x: number; y: number }[]>();
        for (const b of buildingsRef.current) {
          if (b.height >= 5.5) continue;
          const xs = b.polygon.map((q) => q[0]); const ys = b.polygon.map((q) => q[1]);
          const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
          if (area <= 95 || area >= 520) continue;
          const cx = b.polygon.reduce((s, q) => s + q[0], 0) / b.polygon.length;
          const cy = b.polygon.reduce((s, q) => s + q[1], 0) / b.polygon.length;
          const k = Math.floor(cx / 30) + ',' + Math.floor(cy / 30);
          const arr = bigHouseGrid.get(k); if (arr) arr.push({ x: cx, y: cy }); else bigHouseGrid.set(k, [{ x: cx, y: cy }]);
        }
        const sortedBuildings = [...buildingsRef.current].sort((a, b) => {
          const ay = a.polygon.reduce((s, q) => s + q[1], 0) / a.polygon.length;
          const by = b.polygon.reduce((s, q) => s + q[1], 0) / b.polygon.length;
          return by - ay;
        });
        for (const b of sortedBuildings) {
          const bcx = b.polygon.reduce((s, q) => s + q[0], 0) / b.polygon.length;
          const bcy = b.polygon.reduce((s, q) => s + q[1], 0) / b.polygon.length;
          if (Math.abs(bcx - drawCx) > viewHalfW + 70 || Math.abs(bcy - drawCy) > viewHalfH + 70) continue;
          if (b.height >= 11.5 && b.height < 15) continue; // apartment range not placed yet
          if (gasRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 30)) continue;
          if (whackRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 30)) continue;
          if (burgerRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 30)) continue;
          if (tacoRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 30)) continue;
          if (dizzyRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 30)) continue;
          if (pizzaRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 30)) continue;
          if (cfkRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 30)) continue;
          if (dinerRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 56)) continue;
          if (gasEatRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 56)) continue;
          if (policeRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 56)) continue;
          if (prisonRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 56)) continue;
          // remove the old map building under/around any placed sprite
          let underSprite = false;
          for (const list of [gasRef.current, whackRef.current, burgerRef.current, tacoRef.current, dizzyRef.current, pizzaRef.current, cfkRef.current, dinerRef.current, gasEatRef.current, policeRef.current, prisonRef.current, hospitalRef.current, fireRef.current, groceryRef.current, pharmacyRef.current, carLotRef.current, mallRef.current, motelRef.current, hotelRef.current, barRef.current, clubRef.current, airportRef.current, schoolRef.current, collegeRef.current, stadiumRef.current, funParkRef.current, libraryRef.current, dollarRef.current, bankRef.current]) {
            for (const g of list) {
              if (Math.abs(g.x - bcx) > 160 || Math.abs(g.y - bcy) > 160) continue;
              if (b.polygon.some(([x, y]) => Math.hypot(g.x - x, g.y - y) < 42)) { underSprite = true; break; }
            }
            if (underSprite) break;
          }
          if (underSprite && b.height < 15) continue;
          // 1 LEVEL houses: real footprint height under 5.5m, house-size footprint
          const bizCount = [gasRef,whackRef,burgerRef,tacoRef,dizzyRef,pizzaRef,cfkRef,dinerRef,gasEatRef,policeRef,fireRef,pharmacyRef,barRef,clubRef,hotelRef,motelRef,bankRef,dollarRef,groceryRef,mallRef,carLotRef].reduce((n,r)=>n+r.current.filter((g)=>Math.hypot(g.x-bcx,g.y-bcy)<100).length,0);
          if ((b.height < 11.5 || b.height >= 15) && bizCount <= 2 && !trailerRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 260) && !busRef.current.some((g) => Math.hypot(g.x - bcx, g.y - bcy) < 90) && !inParkGrounds(bcx, bcy) && !nearFunPark(bcx, bcy)) {
            const xs = b.polygon.map((q) => q[0]); const ys = b.polygon.map((q) => q[1]);
            const bwM = Math.max(...xs) - Math.min(...xs); const bhM = Math.max(...ys) - Math.min(...ys);
            const area = bwM * bhM;
            const aspect = Math.max(bwM, bhM) / Math.max(1, Math.min(bwM, bhM));
            // Mansion = big house footprint, 2 levels, huge lot (his scope).
            // A big 3-level block is an apartment building, not a mansion,
            // and a long big footprint is a connected row — neither gets
            // the mansion with the pool.
            const isMansion = area >= 520 && b.height >= 5.5 && b.height < 9 && aspect < 2.2;
            const houseKey = b.height >= 15 ? 'house-tall' : isMansion ? 'house-mansion' : aspect >= 2.2 ? 'house-long3' : area < 160 && aspect < 1.5 ? 'house-square' : 'house-square';
            const houseImg = images.get(houseKey);
            const nearBigHouse = area <= 95 && (() => {
              const gx = Math.floor(bcx / 30), gy = Math.floor(bcy / 30);
              for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
                for (const q of bigHouseGrid.get((gx + a) + ',' + (gy + c)) ?? []) {
                  if (Math.hypot(q.x - bcx, q.y - bcy) < 28) return true;
                }
              }
              return false;
            })();
            if (houseKey !== 'house-square' && houseKey !== 'house-long3' && houseImg && houseImg.complete && area > 45 && area < 9000 && bwM < 120 && bhM < 120 && !nearBigHouse) {
              let nearX = bcx, nearY = bcy - 30, bestD = 1e12;
              const nearRoads = roadsRef.current.filter((line) => line.some(([rx, ry]) => Math.abs(rx - bcx) < 160 && Math.abs(ry - bcy) < 160));
              for (const line of nearRoads) for (let si = 0; si < line.length - 1; si++) {
                const [ax, ay] = line[si]; const [bx2, by2] = line[si + 1];
                const abx = bx2 - ax, aby = by2 - ay; const ab2 = abx * abx + aby * aby || 1;
                const tt = Math.max(0, Math.min(1, ((bcx - ax) * abx + (bcy - ay) * aby) / ab2));
                const qx = ax + abx * tt, qy = ay + aby * tt;
                const dd = Math.hypot(qx - bcx, qy - bcy);
                if (dd < bestD) { bestD = dd; nearX = qx; nearY = qy; }
              }
              const sizeM = houseKey === 'house-mansion' ? Math.min(Math.max(bwM, bhM) * 1.30, 36) : Math.max(bwM, bhM) * 1.30;
              // Clearance is checked on the house as actually drawn: rotated
              // to face its street, corners and edge midpoints included.
              // Sidewalk outer edge is 17m from the street centerline, so
              // every sample must stay 21m out — a visible gap, never
              // touching the sidewalk, never in the street.
              const drawnW = sizeM;
              const drawnH = sizeM;
              const fux = nearX - bcx; const fuy = -(nearY - bcy); const ful = Math.hypot(fux, fuy) || 1;
              const faceAng0 = Math.atan2(-fux / ful, fuy / ful);
              const cosA = Math.cos(faceAng0); const sinA = Math.sin(faceAng0);
              const houseSamples = ([[0, 0],
                [drawnW / 2, 0], [-drawnW / 2, 0], [0, drawnH / 2], [0, -drawnH / 2],
                [drawnW / 2, drawnH / 2], [-drawnW / 2, drawnH / 2],
                [drawnW / 2, -drawnH / 2], [-drawnW / 2, -drawnH / 2]] as const)
                .map(([lx, ly]) => [lx, ly] as const); // drawn face south, axis-aligned
              // Houses are never erased for overlap: after street-clearing,
              // an overlapping house moves to the nearest clear spot below.
              // push the house back off the street/sidewalk, keep normal size
              let px2 = bcx, py2 = bcy;
              let clearHouse = false;
              for (let iter = 0; iter < 16; iter++) {
                let md = 1e12, mx = px2, my = py2;
                for (const [ox, oy] of houseSamples) {
                  const qx = px2 + ox, qy = py2 + oy;
                  for (const line of nearRoads) for (let s2 = 0; s2 + 1 < line.length; s2++) {
                    const [ax, ay] = line[s2]; const [bx, by] = line[s2 + 1];
                    if (Math.abs(ax - qx) > 120 && Math.abs(bx - qx) > 120) continue;
                    if (Math.abs(ay - qy) > 120 && Math.abs(by - qy) > 120) continue;
                    const vx = bx - ax, vy = by - ay; const vv = vx * vx + vy * vy || 1;
                    const tt = Math.max(0, Math.min(1, ((qx - ax) * vx + (qy - ay) * vy) / vv));
                    const rx = ax + vx * tt, ry = ay + vy * tt;
                    const dd = Math.hypot(rx - qx, ry - qy);
                    if (dd < md) { md = dd; mx = rx; my = ry; }
                  }
                }
                if (md >= 21) { clearHouse = true; break; }
                const dx = px2 - mx, dy = py2 - my; const dl = Math.hypot(dx, dy) || 1;
                px2 += (dx / dl) * 2.5; py2 += (dy / dl) * 2.5;
              }
              if (!clearHouse) {
                // find the nearest spot that clears street/sidewalk, keep the house
                let found = false;
                for (let rad = 10; rad <= 90 && !found; rad += 10) {
                  for (let a = 0; a < 16 && !found; a++) {
                    const tx = bcx + Math.cos(a * Math.PI / 8) * rad;
                    const ty = bcy + Math.sin(a * Math.PI / 8) * rad;
                    let ok = true;
                    for (const [ox, oy] of houseSamples) {
                      const qx = tx + ox, qy = ty + oy;
                      for (const line of nearRoads) for (let s2 = 0; s2 + 1 < line.length && ok; s2++) {
                        const [ax, ay] = line[s2]; const [bx, by] = line[s2 + 1];
                        const vx = bx - ax, vy = by - ay; const vv = vx * vx + vy * vy || 1;
                        const tt = Math.max(0, Math.min(1, ((qx - ax) * vx + (qy - ay) * vy) / vv));
                        if (Math.hypot(ax + vx * tt - qx, ay + vy * tt - qy) < 21) ok = false;
                      }
                      if (!ok) break;
                    }
                    if (ok) { px2 = tx; py2 = ty; found = true; }
                  }
                }
                if (!found) { px2 = bcx; py2 = bcy; }
              }
              // No overlap, no erasing: if this house landed on another,
              // move it to the nearest spot clear of streets/sidewalks
              // and clear of every house already placed.
              const overlapsHouse = (tx: number, ty: number) =>
                housePlaced.some((q) => Math.hypot(q.x - tx, q.y - ty) < (q.s + sizeM) * 0.55);
              if (overlapsHouse(px2, py2)) {
                let foundSpot = false;
                for (let rad = 8; rad <= 110 && !foundSpot; rad += 8) {
                  for (let a = 0; a < 16 && !foundSpot; a++) {
                    const tx = px2 + Math.cos(a * Math.PI / 8) * rad;
                    const ty = py2 + Math.sin(a * Math.PI / 8) * rad;
                    if (overlapsHouse(tx, ty)) continue;
                    let ok = true;
                    for (const [ox, oy] of houseSamples) {
                      const qx = tx + ox, qy = ty + oy;
                      for (const line of nearRoads) for (let s2 = 0; s2 + 1 < line.length && ok; s2++) {
                        const [ax, ay] = line[s2]; const [bx, by] = line[s2 + 1];
                        const vx = bx - ax, vy = by - ay; const vv = vx * vx + vy * vy || 1;
                        const tt = Math.max(0, Math.min(1, ((qx - ax) * vx + (qy - ay) * vy) / vv));
                        if (Math.hypot(ax + vx * tt - qx, ay + vy * tt - qy) < 21) ok = false;
                      }
                      if (!ok) break;
                    }
                    if (ok) { px2 = tx; py2 = ty; foundSpot = true; }
                  }
                }
              }
              let inStreet=false;
              for (const [ox,oy] of houseSamples) {
                const qx=px2+ox, qy=py2+oy;
                for (const line of roadsRef.current) for (let s2=0;s2+1<line.length && !inStreet;s2++) {
                  const [ax,ay]=line[s2]; const [bx,by]=line[s2+1];
                  const vx=bx-ax, vy=by-ay; const vv=vx*vx+vy*vy||1;
                  const tt=Math.max(0,Math.min(1,((qx-ax)*vx+(qy-ay)*vy)/vv));
                  if (Math.hypot(ax+vx*tt-qx, ay+vy*tt-qy) < 24) inStreet=true; }
                if (inStreet) break;
              }
              if (inStreet) continue;
              let onTracks=false;
              for (const line of railwaysRef.current) for (let s2=0;s2+1<line.length && !onTracks;s2++) {
                const [ax,ay]=line[s2]; const [bx,by]=line[s2+1];
                const vx=bx-ax, vy=by-ay; const vv=vx*vx+vy*vy||1;
                const tt=Math.max(0,Math.min(1,((px2-ax)*vx+(py2-ay)*vy)/vv));
                if (Math.hypot(ax+vx*tt-px2, ay+vy*tt-py2) < 28) onTracks=true; }
              if (onTracks) continue;
              housePlaced.push({ x: px2, y: py2, s: sizeM });
              const [hx, hy] = toScreen(px2, py2);
              const size = sizeM * pxPerM;
              const ux = nearX - bcx; const uy = -(nearY - bcy); const ul = Math.hypot(ux, uy) || 1;
              const faceAng = 0; // face south, front down
              ctx.save(); ctx.translate(hx, hy); ctx.rotate(0); // face south, front down
              ctx.drawImage(houseImg, -size / 2, -size / 2, size, size);
              ctx.restore();
              continue;
            }
          }
          continue; // plain map buildings off, only designed buildings show
          const base = b.polygon.map(([x, y]) => toScreen(x, y));
          if (base.every(([sx, sy]) => sx < -80 || sy < -80 || sx > drawW + 80 || sy > drawH + 80)) continue;
          const lift = Math.max(36, Math.min(120, b.height * 3.2)) * (pxPerM / 6.6);
          const hash = Math.abs(Math.sin(b.polygon[0][0] * 12.9898 + b.polygon[0][1] * 78.233)) % 1;
          const styles = [
            { wall: '#8a4a38', roof: '#4c4a48', trim: '#e8ddc8' }, // brick
            { wall: '#c8a878', roof: '#5a564f', trim: '#f0e6d2' }, // tan
            { wall: '#8d9299', roof: '#45484c', trim: '#dfe3e6' }, // gray
            { wall: '#3e5f7a', roof: '#39434c', trim: '#bcd2e2' }, // blue glass
            { wall: '#a85840', roof: '#55504b', trim: '#ead9c4' }, // red brick
            { wall: '#d8cdb4', roof: '#6b6257', trim: '#ffffff' }, // cream
          ];
          const st = styles[Math.floor(hash * styles.length)];
          const roofPts = base.map(([sx, sy]): [number, number] => [sx, sy - lift]);
          // shadow
          ctx.beginPath();
          base.forEach(([sx, sy], i) => (i === 0 ? ctx.moveTo(sx + lift * 0.55, sy + lift * 0.35) : ctx.lineTo(sx + lift * 0.55, sy + lift * 0.35)));
          ctx.closePath(); ctx.fillStyle = 'rgba(0,0,0,0.30)'; ctx.fill();
          // walls: every footprint edge extruded, south/east faces lit
          for (let i = 0; i < base.length - 1; i++) {
            const [x1, y1] = base[i];
            const [x2, y2] = base[i + 1];
            const facing = (x2 - x1) + (y2 - y1);
            ctx.beginPath();
            ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
            ctx.lineTo(x2, y2 - lift); ctx.lineTo(x1, y1 - lift);
            ctx.closePath();
            ctx.fillStyle = facing > 0 ? st.wall : '#00000055';
            ctx.fill();
            if (facing <= 0) { ctx.fillStyle = st.wall; ctx.globalAlpha = 0.72; ctx.fill(); ctx.globalAlpha = 1; }
            // windows on long faces
            const edgeLen = Math.hypot(x2 - x1, y2 - y1);
            if (edgeLen > 42 && lift > 16) {
              const cols = Math.floor(edgeLen / 26);
              const rows = Math.max(1, Math.floor(lift / 22));
              for (let c = 0; c < cols; c++) {
                for (let r = 0; r < rows; r++) {
                  const fx = x1 + ((x2 - x1) * (c + 0.5)) / cols;
                  const fy = y1 + ((y2 - y1) * (c + 0.5)) / cols - lift + ((r + 0.55) * lift) / (rows + 0.4);
                  const lit = ((c * 7 + r * 3 + Math.floor(hash * 10)) % 5) === 0;
                  ctx.fillStyle = lit ? '#ffd98a' : '#22384a';
                  ctx.fillRect(fx - 5, fy - 6, 10, 12);
                  ctx.strokeStyle = st.trim; ctx.lineWidth = 1.4;
                  ctx.strokeRect(fx - 5, fy - 6, 10, 12);
                }
              }
            }
          }
          // roof with parapet
          ctx.beginPath();
          roofPts.forEach(([sx, sy], i) => (i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy)));
          ctx.closePath(); ctx.fillStyle = b.colour || st.roof; ctx.fill();
          ctx.lineWidth = 3; ctx.strokeStyle = st.trim; ctx.stroke();
          ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(15,14,12,0.8)'; ctx.stroke();
          // rooftop AC + vent
          const cxB = roofPts.reduce((s, q) => s + q[0], 0) / roofPts.length;
          const cyB = roofPts.reduce((s, q) => s + q[1], 0) / roofPts.length;
          const bw = Math.max(...base.map((q) => q[0])) - Math.min(...base.map((q) => q[0]));
          if (bw > 52) {
            ctx.fillStyle = '#c9c9c4'; ctx.fillRect(cxB - 16, cyB - 7, 20, 13);
            ctx.strokeStyle = 'rgba(15,14,12,0.65)'; ctx.lineWidth = 1.2; ctx.strokeRect(cxB - 16, cyB - 7, 20, 13);
            ctx.beginPath(); ctx.arc(cxB + 18, cyB + 4, 6, 0, Math.PI * 2);
            ctx.fillStyle = '#9aa0a4'; ctx.fill(); ctx.stroke();
          }
        }
        // Square houses LINED UP along straight streets, whole world.
        // Curve streets don't get lined houses. Consecutive segments of a
        // street are merged into one straight run first, so every house on
        // that street shares one row line and one spacing phase (per-segment
        // snapping is what made stair-step rows). Houses face south and are
        // drawn axis-aligned, so clearance is checked on the axis-aligned
        // corners as drawn: every corner/edge midpoint stays at least
        // 12.5m from every street/rail centerline (asphalt edge is 10m;
        // his order: off the street, don't worry about sidewalks right
        // now), so no house sits in a street anywhere. The row
        // offset grows on diagonal streets so the nearest corner, not just
        // the center, clears the asphalt. Spacing keeps the 22m units
        // 1m apart without overlapping on diagonal streets.
        {
          const sq = images.get('house-square');
          if (sq && sq.complete) {
            const fillPlaced: { x: number; y: number }[] = [];
            const businessLists = [gasRef.current, whackRef.current, burgerRef.current, tacoRef.current, dizzyRef.current, pizzaRef.current, cfkRef.current, dinerRef.current, gasEatRef.current, policeRef.current, prisonRef.current, hospitalRef.current, fireRef.current, groceryRef.current, pharmacyRef.current, carLotRef.current, mallRef.current, motelRef.current, hotelRef.current, barRef.current, clubRef.current, airportRef.current, schoolRef.current, collegeRef.current, stadiumRef.current, funParkRef.current, libraryRef.current, dollarRef.current, bankRef.current];
            const noFillKinds = new Set(['water', 'waterway', 'park', 'wood', 'pitch', 'cemetery', 'beach', 'sand', 'scrub', 'heath', 'wetland', 'glacier', 'ocean', 'lake', 'pond', 'river', 'theme_park', 'water_park']);
            const inNoFill = (x: number, y: number) => terrainRef.current.some((tr) => {
              if (!noFillKinds.has(tr.kind)) return false;
              let inside = false;
              const poly = tr.polygon;
              for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
                const [xi, yi] = poly[a]; const [xj, yj] = poly[b];
                if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
              }
              return inside;
            });
            // Spatial grid of street + rail segments for clearance checks.
            type Seg = { ax: number; ay: number; bx: number; by: number };
            const segGrid = new Map<string, Seg[]>();
            const CELL = 60;
            const addSeg = (ax: number, ay: number, bx: number, by: number) => {
              const seg: Seg = { ax, ay, bx, by };
              const x0 = Math.floor((Math.min(ax, bx) - 30) / CELL), x1 = Math.floor((Math.max(ax, bx) + 30) / CELL);
              const y0 = Math.floor((Math.min(ay, by) - 30) / CELL), y1 = Math.floor((Math.max(ay, by) + 30) / CELL);
              for (let cx2 = x0; cx2 <= x1; cx2++) for (let cy2 = y0; cy2 <= y1; cy2++) {
                const k = cx2 + ',' + cy2;
                const arr = segGrid.get(k); if (arr) arr.push(seg); else segGrid.set(k, [seg]);
              }
            };
            for (const line of roads) for (let s2 = 0; s2 + 1 < line.length; s2++) addSeg(line[s2][0], line[s2][1], line[s2 + 1][0], line[s2 + 1][1]);
            for (const line of railwaysRef.current) for (let s2 = 0; s2 + 1 < line.length; s2++) addSeg(line[s2][0], line[s2][1], line[s2 + 1][0], line[s2 + 1][1]);
            const clearOfStreets = (x: number, y: number) => {
              const samples: [number, number][] = [[0, 0], [11, 0], [-11, 0], [0, 11], [0, -11], [11, 11], [-11, 11], [11, -11], [-11, -11]];
              for (const [ox, oy] of samples) {
                const qx = x + ox, qy = y + oy;
                const segs = segGrid.get(Math.floor(qx / CELL) + ',' + Math.floor(qy / CELL)) ?? [];
                for (const s of segs) {
                  const vx = s.bx - s.ax, vy = s.by - s.ay; const vv = vx * vx + vy * vy || 1;
                  const tt = Math.max(0, Math.min(1, ((qx - s.ax) * vx + (qy - s.ay) * vy) / vv));
                  if (Math.hypot(s.ax + vx * tt - qx, s.ay + vy * tt - qy) < 12.5) return false;
                }
              }
              return true;
            };
            const tryHouse = (gx: number, gy: number) => {
              if (Math.abs(gx - drawCx) > viewHalfW || Math.abs(gy - drawCy) > viewHalfH) return;
              if (fillPlaced.some((q) => Math.abs(q.x - gx) < 23 && Math.abs(q.y - gy) < 23)) return;
              if (housePlaced.some((q) => Math.abs(q.x - gx) < q.s / 2 + 12 && Math.abs(q.y - gy) < q.s / 2 + 12)) return;
              if (businessLists.some((list) => list.some((g) => Math.hypot(g.x - gx, g.y - gy) < 27))) return;
              if (inNoFill(gx, gy)) return;
              if (trailerRef.current.some((g) => Math.hypot(g.x - gx, g.y - gy) < 260)) return;
              if (inParkGrounds(gx, gy) || nearFunPark(gx, gy)) return;
              if (!clearOfStreets(gx, gy)) return;
              fillPlaced.push({ x: gx, y: gy });
              const [hx, hy] = toScreen(gx, gy);
              const unit = 22 * pxPerM;
              ctx.save(); ctx.translate(hx, hy); ctx.rotate(0); // face south, front down
              ctx.drawImage(sq, -unit / 2, -unit / 2, unit, unit);
              ctx.restore();
            };
            // Merge each street into straight runs; a run breaks where the
            // street curves (direction change or sideways drift), and only
            // straight runs get houses.
            for (const line of roads) {
              let run: { ax: number; ay: number; ux: number; uy: number; len: number } | null = null;
              const flush = () => {
                if (!run || run.len < 40) { run = null; return; }
                const { ax, ay, ux, uy, len } = run;
                const nx = -uy, ny = ux;
                const offset = 13.5 + 11 * (Math.abs(nx) + Math.abs(ny));
                const spacing = 23 / Math.max(Math.abs(ux), Math.abs(uy));
                for (let along = spacing / 2; along < len - 8; along += spacing) {
                  for (const side of [1, -1]) {
                    tryHouse(ax + ux * along + nx * side * offset, ay + uy * along + ny * side * offset);
                  }
                }
                run = null;
              };
              for (let s2 = 0; s2 + 1 < line.length; s2++) {
                const [ax, ay] = line[s2]; const [bx, by] = line[s2 + 1];
                const vx = bx - ax, vy = by - ay; const vl = Math.hypot(vx, vy);
                if (vl < 1) continue;
                const ux = vx / vl, uy = vy / vl;
                if (!run) { run = { ax, ay, ux, uy, len: vl }; continue; }
                const dot = ux * run.ux + uy * run.uy;
                const lateral = Math.abs((bx - run.ax) * -run.uy + (by - run.ay) * run.ux);
                if (dot < 0.9928 || lateral > 7) {
                  flush();
                  run = { ax, ay, ux, uy, len: vl };
                } else {
                  run.len = (bx - run.ax) * run.ux + (by - run.ay) * run.uy;
                }
              }
              flush();
            }
          }
        }
        };
        // BAKE: paint terrain+streets+buildings once into a saved picture,
        // slide it while moving. Re-bake when camera nears edge / zoom / new tiles.
        const BAKE_M = 900;
        const bake = bakeRef.current;
        let imgsReady = 0;
        images.forEach((im) => { if (im.complete && im.naturalWidth > 0) imgsReady++; });
        const bakeValid = bake && bake.pxPerM === pxPerM && bake.imgs === imgsReady &&
          bake.roads === roadsRef.current.length && bake.terrain === terrainRef.current.length &&
          bake.buildings === buildingsRef.current.length && bake.funParks === funParkRef.current.length &&
          Math.abs(cx - bake.cx) * pxPerM < BAKE_M - 60 && Math.abs(cy - bake.cy) * pxPerM < BAKE_M - 60;
        if (!bakeValid) {
          const bc = document.createElement('canvas');
          bc.width = w + BAKE_M * 2; bc.height = h + BAKE_M * 2;
          const bctx = bc.getContext('2d');
          if (bctx) {
            const mainCtx = ctx;
            ctx = bctx; drawCx = cx; drawCy = cy; drawW = bc.width; drawH = bc.height;
            ctx.fillStyle = '#b7ae94'; ctx.fillRect(0, 0, bc.width, bc.height);
            drawStatic();
            ctx = mainCtx; drawCx = cx; drawCy = cy; drawW = w; drawH = h;
            bakeRef.current = { canvas: bc, cx, cy, pxPerM, roads: roadsRef.current.length, terrain: terrainRef.current.length, buildings: buildingsRef.current.length, imgs: imgsReady, funParks: funParkRef.current.length };
          }
        }
        if (bakeRef.current) {
          const b = bakeRef.current;
          ctx.drawImage(b.canvas, -BAKE_M - (cx - b.cx) * pxPerM, -BAKE_M + (cy - b.cy) * pxPerM);
        } else {
          drawStatic();
        }
        // Crosswalk lines ON the street, under vehicles (vehicles go over them)
        if (!undergroundRef.current && intersectionsRef.current && intersectionsRef.current.roads === roadsRef.current) {
          for (const jn of intersectionsRef.current.list) {
            const [jx, jy] = toScreen(jn.x, jn.y);
            if (jx < -140 || jy < -140 || jx > w + 140 || jy > h + 140) continue;
            for (const arm of jn.arms) {
              const cwX = jn.x + arm.dx * 15; const cwY = jn.y + arm.dy * 15;
              const [cxw, cyw] = toScreen(cwX, cwY);
              const armAng = Math.atan2(-arm.dy, arm.dx);
              ctx.save(); ctx.translate(cxw, cyw); ctx.rotate(armAng);
              ctx.fillStyle = 'rgba(245,245,245,0.9)';
              const roadW = Math.max(19 * pxPerM, 24);
              const barW = Math.max(1.1 * pxPerM, 2.5);
              const barGap = Math.max(2 * pxPerM, 5);
              for (let sIdx = -1.5; sIdx <= 1.5; sIdx++) ctx.fillRect(sIdx * barGap - barW / 2, -roadW / 2, barW, roadW);
              ctx.restore();
            }
          }
        }
        // car on fire: fire truck comes from the fire station,
        // sprays water from the spout, puts it out, leaves
        if (!undergroundRef.current) {
          const nowF = performance.now();
          const carF = carRef.current;
          if (carFireRef.current.onFire && carFireRef.current.explodedAt && nowF - carFireRef.current.explodedAt > 120000) {
            carFireRef.current.onFire = false;
            carFireRef.current.outAt = nowF;
            carFireRef.current.health = 20;
          }
          if (carFireRef.current.onFire && !carFireRef.current.explodedAt && nowF - carFireRef.current.fireAt > 90000) {
            // fire grew slow for 90 seconds, then blows up fast:
            // big blast, people around die and catch on fire
            carFireRef.current.explodedAt = nowF;
            carFireRef.current.fireAt = nowF;
            for (const c of copCarsRef.current as any[]) {
              if (Math.hypot(c.x - carF.x, c.y - carF.y) < 34 && !c.onFire) { c.onFire = true; c.fireAt = nowF; }
            }
            for (const q of peopleRef.current as any[]) {
              if (Math.hypot(q.x - carF.x, q.y - carF.y) < 30) {
                q.health = 0; q.dead = true; q.act = 'dead'; q.deadAt = nowF; q.onFire = true; q.fireAt = nowF;
              }
            }
          }
          if (nowF - carFireRef.current.explodedAt < 900 && carFireRef.current.explodedAt > 0) {
            const [ex, ey] = toScreen(carF.x, carF.y);
            const boom = (nowF - carFireRef.current.explodedAt) / 900;
            ctx.fillStyle = `rgba(255,${Math.floor(180 - boom * 120)},0,${0.9 - boom * 0.6})`;
            ctx.beginPath(); ctx.arc(ex, ey, (4 + boom * 34) * pxPerM, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(80,80,80,0.6)';
            ctx.beginPath(); ctx.arc(ex, ey - boom * 30, (3 + boom * 14) * pxPerM, 0, Math.PI * 2); ctx.fill();
          }
          if (!carFireRef.current.onFire && carFireRef.current.outAt && nowF - carFireRef.current.outAt < 6000) {
            const [sx3, sy3] = toScreen(carF.x, carF.y);
            const fade = 1 - (nowF - carFireRef.current.outAt) / 6000;
            ctx.fillStyle = `rgba(70,70,70,${0.55 * fade})`;
            ctx.beginPath(); ctx.ellipse(sx3, sy3 - 5 * pxPerM, 3.2 * pxPerM, 2 * pxPerM, 0, 0, Math.PI * 2); ctx.fill();
          }
          if (carFireRef.current.onFire) {
            const [fx2, fy2] = toScreen(carF.x, carF.y);
            const fSize = 6.4 * pxPerM;
            const fireGrow = Math.min(1, 0.25 + (nowF - carFireRef.current.fireAt) / 90000 * 0.75);
            for (let i = 0; i < 7; i++) {
              const ph = (nowF / 180 + i * 0.7) % 1;
              ctx.fillStyle = i % 2 ? 'rgba(255,140,0,0.85)' : 'rgba(255,60,0,0.9)';
              ctx.beginPath();
              ctx.ellipse(fx2 + Math.sin(i * 2.4 + nowF / 300) * fSize * 0.22 * fireGrow, fy2 - ph * fSize * 0.55 * fireGrow, fSize * 0.20 * fireGrow * (1 - ph * 0.5), fSize * 0.34 * fireGrow * (1 - ph * 0.4), 0, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = 'rgba(60,60,60,0.55)';
            ctx.beginPath(); ctx.ellipse(fx2, fy2 - fSize * 0.85, fSize * 0.34, fSize * 0.22, 0, 0, Math.PI * 2); ctx.fill();
          }
          let ft = fireTruckRef.current as any;
          const burningCop = () => (copCarsRef.current as any[]).find((c) => c.onFire);
          if (!ft && (carFireRef.current.onFire || burningCop())) {
            const tgt0 = carFireRef.current.onFire ? carF : burningCop();
            let hx = tgt0.x + 170, hy = tgt0.y; let bestD = Infinity;
            for (const h of fireRef.current) { const d = Math.hypot(h.x - tgt0.x, h.y - tgt0.y); if (d < bestD) { bestD = d; hx = h.x; hy = h.y; } }
            fireTruckRef.current = ft = { x: hx, y: hy, stage: 'come', until: 0, homeX: hx, homeY: hy, t: nowF, angle: 0, target: carFireRef.current.onFire ? 'car' : tgt0 };
          }
          if (ft) {
            const dtF = Math.min(0.05, Math.max(0, (nowF - ft.t) / 1000)); ft.t = nowF;
            const moveTo = (tx: number, ty: number, spd: number) => {
              const dx = tx - ft.x, dy = ty - ft.y; const d = Math.hypot(dx, dy);
              if (d < 1) return true;
              ft.angle = Math.atan2(dy, dx);
              const step = Math.min(d, spd * dtF);
              ft.x += dx / d * step; ft.y += dy / d * step;
              return d - step < 1.5;
            };
            // chain fires count too: if another car is burning while the
            // truck is leaving, it turns back instead of going home first
            if (ft.stage === 'leave' && (carFireRef.current.onFire || burningCop())) ft.stage = 'come';
            const tgt = ft.target === 'car'
              ? (carFireRef.current.onFire ? carF : burningCop())
              : (ft.target?.onFire ? ft.target : (carFireRef.current.onFire ? carF : burningCop()));
            if (tgt) ft.target = tgt === carF ? 'car' : tgt;
            if (!tgt && ft.stage !== 'leave') ft.stage = 'leave';
            if (ft.stage === 'come' && tgt) {
              if (moveTo(tgt.x + 13, tgt.y, 26)) { ft.stage = 'spray'; ft.until = nowF + 4500; }
            } else if (ft.stage === 'spray' && tgt) {
              ft.angle = Math.atan2(tgt.y - ft.y, tgt.x - ft.x);
              // water spray from spout to the burning car
              const [sx2, sy2] = toScreen(ft.x, ft.y);
              const [tx2, ty2] = toScreen(tgt.x, tgt.y);
              for (let i = 0; i < 26; i++) {
                const ph = ((nowF / 420) + i / 26) % 1;
                const wx = sx2 + (tx2 - sx2) * ph + Math.sin(i * 3.1) * 7 * ph;
                const wy = sy2 + (ty2 - sy2) * ph - Math.sin(ph * Math.PI) * 34 + Math.cos(i * 2.3) * 5 * ph;
                ctx.fillStyle = 'rgba(90,180,255,0.85)';
                ctx.beginPath(); ctx.arc(wx, wy, Math.max(2, pxPerM * 0.55), 0, Math.PI * 2); ctx.fill();
              }
              if (nowF >= ft.until) {
                if (tgt === carF) {
                  carFireRef.current.onFire = false;
                  carFireRef.current.outAt = nowF;
                  carFireRef.current.health = 45;
                } else {
                  tgt.onFire = false;
                  tgt.outAt = nowF;
                }
                // another car still burning: go spray that one next
                ft.stage = (carFireRef.current.onFire || burningCop()) ? 'come' : 'leave';
              }
            } else if (ft.stage === 'leave') {
              if (moveTo(ft.homeX, ft.homeY, 26) || Math.hypot(ft.x - heroRef.current.x, ft.y - heroRef.current.y) > 250) fireTruckRef.current = null;
            }
            const ftImg = images.get('fire-truck');
            if (ftImg && ftImg.complete && fireTruckRef.current) {
              const [sx2, sy2] = toScreen(ft.x, ft.y);
              const len = 12 * pxPerM;
              ctx.save(); ctx.translate(sx2, sy2); ctx.rotate(-ft.angle + Math.PI / 2);
              ctx.drawImage(ftImg, -len / 2, -len / 2, len, len);
              ctx.restore();
              ctx.fillStyle = Math.floor(nowF / 250) % 2 ? 'rgba(255,40,40,0.9)' : 'rgba(40,80,255,0.9)';
              ctx.beginPath(); ctx.arc(sx2, sy2 - len * 0.30, Math.max(3, len * 0.06), 0, Math.PI * 2); ctx.fill();
            }
          }
        }
        // cop cars patrol the streets around the player
        if (!undergroundRef.current) {
          const nowC = performance.now();
          const dtC = Math.min(0.05, Math.max(0, (nowC - (copCarsRef.current[0]?.t || nowC)) / 1000));
          const cops = copCarsRef.current as any[];
          const heroC = heroRef.current;
          if (cops.length < 3) {
            for (const line of roadsRef.current) {
              if (cops.length >= 3) break;
              for (let seg = 0; seg + 1 < line.length; seg += 3) {
                const [ax, ay] = line[seg];
                const d = Math.hypot(ax - heroC.x, ay - heroC.y);
                if (d > 60 && d < 180 && !cops.some((c) => Math.hypot(c.x - ax, c.y - ay) < 50)) {
                  cops.push({ x: ax, y: ay, tx: line[seg + 1][0], ty: line[seg + 1][1], angle: 0, t: nowC });
                  break;
                }
              }
            }
          }
          const copImg = images.get('cop-car');
          for (let i = cops.length - 1; i >= 0; i--) {
            const c = cops[i]; c.t = nowC;
            if (!c.onFire && !c.stolen && Math.hypot(c.x - heroC.x, c.y - heroC.y) > 260) { cops.splice(i, 1); continue; }
            const stolenDriver = (peopleRef.current as any[]).find((q) => q.criminal && !q.dead && q.act === 'drive');
            if (stolenDriver && !c.onFire && cops.indexOf(c) === cops.findIndex((c2) => !c2.onFire)) { c.tx = stolenDriver.x; c.ty = stolenDriver.y; c.chasingStolen = true; } else c.chasingStolen = false;
            const dx = c.tx - c.x, dy = c.ty - c.y; const d = Math.hypot(dx, dy);
            if (c.stolen) {
              // criminal driving it: position synced by criminal logic
            } else if (c.onFire) {
              // burning / blown-up cop car stays put, it don't keep patrolling
            } else if (d < 3) {
              // pick next street point ahead, not back the way it came
              let best: number[] | null = null; let bestScore = Infinity;
              for (const line of roadsRef.current) {
                for (let seg = 0; seg < line.length; seg++) {
                  const [px3, py3] = line[seg];
                  const dd = Math.hypot(px3 - c.x, py3 - c.y);
                  if (dd < 25 || dd > 120) continue;
                  const score = dd + ((seg * 37) % 50);
                  if (score < bestScore) { bestScore = score; best = [px3, py3]; }
                }
              }
              if (best) { c.tx = best[0]; c.ty = best[1]; }
            } else {
              c.angle = Math.atan2(dy, dx);
              const step = Math.min(d, (c.chasingStolen ? 19 : 13) * dtC);
              c.x += dx / d * step; c.y += dy / d * step;
            }
            if (c.onFire && nowC - c.fireAt > 90000 && !c.explodedAt) {
              c.explodedAt = nowC; c.fireAt = nowC;
              for (const q of peopleRef.current as any[]) {
                if (Math.hypot(q.x - c.x, q.y - c.y) < 30) { q.health = 0; q.dead = true; q.act = 'dead'; q.deadAt = nowC; q.onFire = true; q.fireAt = nowC; }
              }
              for (const c2 of copCarsRef.current as any[]) {
                if (c2 !== c && Math.hypot(c2.x - c.x, c2.y - c.y) < 34 && !c2.onFire) { c2.onFire = true; c2.fireAt = nowC; }
              }
            }
            if (c.onFire && c.explodedAt && nowC - c.explodedAt > 120000) c.onFire = false;
            if (copImg && copImg.complete) {
              const [sx, sy] = toScreen(c.x, c.y);
              const len = 8.5 * pxPerM;
              ctx.save(); ctx.translate(sx, sy); ctx.rotate(-c.angle + Math.PI / 2);
              ctx.fillStyle = 'rgba(0,0,0,0.35)';
              ctx.beginPath(); ctx.ellipse(4, 6, len / 2.6, len / 2, 0, 0, Math.PI * 2); ctx.fill();
              ctx.drawImage(copImg, -len / 2, -len / 2, len, len);
              ctx.restore();
              if (c.chasingStolen) { ctx.fillStyle = Math.floor(nowC / 200) % 2 ? 'rgba(255,40,40,0.95)' : 'rgba(40,80,255,0.95)'; ctx.beginPath(); ctx.arc(sx, sy - len * 0.28, Math.max(3, len * 0.07), 0, Math.PI * 2); ctx.fill(); }
              if (c.onFire) {
                for (let fi = 0; fi < 5; fi++) {
                  ctx.fillStyle = fi % 2 ? 'rgba(255,140,0,0.9)' : 'rgba(255,60,0,0.92)';
                  ctx.beginPath();
                  ctx.ellipse(sx + Math.sin(fi * 2.2 + nowC / 200) * len * 0.2, sy - len * (0.12 + fi * 0.09), len * 0.15, len * 0.24, 0, 0, Math.PI * 2);
                  ctx.fill();
                }
              }
            }
          }
        }
        // blood pools: over the street layer, under people and vehicles
        if (!undergroundRef.current) {
          for (const q of peopleRef.current as any[]) {
            if (!q.dead) continue;
            const [bx, by] = toScreen(q.x, q.y);
            const size = 4.4 * pxPerM;
            const grow = Math.min(1, (performance.now() - (q.deadAt || performance.now())) / 6000);
            ctx.fillStyle = 'rgba(150,10,15,0.85)';
            ctx.beginPath(); ctx.ellipse(bx, by + size * 0.18, size * (0.25 + 0.75 * grow), size * (0.12 + 0.38 * grow), 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(110,5,10,0.9)';
            ctx.beginPath(); ctx.ellipse(bx - size * 0.2 * grow, by + size * 0.24, size * 0.45 * grow, size * 0.22 * grow, 0.4, 0, Math.PI * 2); ctx.fill();
          }
        }
        // the car, on the street at the reticle, lined up with Madison Ave
        const carImg = images.get('car-red');
        if (carImg && carImg.complete) {
          const carLen = 6.4 * pxPerM;
          ctx.save();
          const [carSx, carSy] = toScreen(carRef.current.x, carRef.current.y);
          ctx.translate(carSx, carSy);
          ctx.rotate(-carRef.current.angle);
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath(); ctx.ellipse(4, 6, carLen / 2, carLen / 4.4, 0, 0, Math.PI * 2); ctx.fill();
          ctx.drawImage(carImg, -carLen / 2, -carLen / 2, carLen, carLen);
          ctx.restore();
          if ((peopleRef.current as any[]).some((q) => q.criminal && q.act === 'drive')) {
            ctx.strokeStyle = 'rgba(255,40,40,0.9)'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(carSx, carSy, carLen * (0.75 + 0.12 * Math.sin(performance.now() / 180)), 0, Math.PI * 2); ctx.stroke();
          }
        }
        // character
        const heroDir = (() => { const a = heroRef.current.angle; const s = Math.PI / 8;
          if (a > -s && a <= s) return 'right'; if (a > s && a <= 3 * s) return 'upright';
          if (a > 3 * s && a <= 5 * s) return 'up'; if (a > 5 * s && a <= 7 * s) return 'upleft';
          if (a > 7 * s || a <= -7 * s) return 'left'; if (a > -7 * s && a <= -5 * s) return 'downleft';
          if (a > -5 * s && a <= -3 * s) return 'down'; return 'downright'; })();
        const punchAge = performance.now() - inputRef.current.punchAt;
        const punching = inputRef.current.punchAt > 0 && punchAge < 320 && !carRef.current.driving;
        const heroFrame = heroRef.current.moving ? Math.floor(performance.now() / 140) % 4 : 0;
        const heroImg = (punching ? images.get(`hero-punch-${heroDir}-${punchAge < 130 ? 0 : 1}`) : undefined) ?? images.get(`hero-${heroDir}-${heroFrame}`) ?? images.get('hero-hush');
        if (heroImg && heroImg.complete && !carRef.current.driving) {
          const [hx, hy] = toScreen(heroRef.current.x, heroRef.current.y);
          const size = 4.4 * pxPerM;
          const jumpAge = performance.now() - inputRef.current.jumpAt; const bob = jumpAge < 520 ? -Math.sin((jumpAge / 520) * Math.PI) * size * 0.55 : 0;
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath(); ctx.ellipse(hx, hy + size * 0.32, size * 0.3, size * 0.13, 0, 0, Math.PI * 2); ctx.fill();
          ctx.drawImage(heroImg, hx - size / 2, hy - size / 2 + bob, size, size);
        }
        // PEOPLE: civilians and officers live around the player.
        // They do not walk back and forth and not in the street:
        // each person picks places to go on sidewalks, grass,
        // concrete and sand (no forest), walks there, does
        // something (talk, stand and look, go to a building),
        // then picks another place. Personalities change speed
        // and what they do. Punching or hitting a person with
        // the car can kill them; then an ambulance comes from
        // the hospital, the medic revives them, and they go
        // back to what they were doing.
        if (!undergroundRef.current) {
          const nowMs = performance.now();
          const dt = Math.min(0.05, Math.max(0, (nowMs - (peopleClockRef.current || nowMs)) / 1000));
          peopleClockRef.current = nowMs;
          const hero = heroRef.current;
          type Person = { x: number; y: number; tx: number; ty: number; kind: number; officer: boolean; dealer?: boolean; bum?: boolean; pro?: boolean; criminal?: boolean; gang?: string; territory?: string; gangAggroUntil?: number; gangLastSeen?: number; route?: any[]; routeIdx?: number; routeTx?: number; routeTy?: number; routeFrom?: any; routeFallback?: boolean; waitingLight?: boolean; mugTarget?: any; stealCar?: any; nextCrime?: number; crimeMode?: string; chaseUntil?: number; fleeFromCop?: boolean; chaseTarget?: any; homeX?: number; homeY?: number; paceDir?: number; fightWith?: any; lastHit?: number; chasingDealer?: boolean; personality: string; speed: number; health: number; dead: boolean; act: string; actUntil: number; angle: number; deadAt?: number; onFire?: boolean; fireAt?: number; smoking?: boolean };
          const people = peopleRef.current as Person[];
          // Player attacks a gang member: ALL members of that SAME
          // gang attack the player (rival gang does not join in).
          // If the player gets away (no same-gang member within
          // 70m), a 1-minute cooldown runs: come back inside that
          // minute and they attack again; after it they stop and
          // go peaceful, so the player can walk around them again.
          const GANG_SEE_PLAYER_M = 70;
          const GANG_COOLDOWN_MS = 60000;
          const aggroGang = (gang?: string) => {
            if (!gang) return;
            gangAggroRef.current[gang] = nowMs + GANG_COOLDOWN_MS;
            for (const q of people) {
              if (q.gang !== gang || q.dead) continue;
              q.act = 'hostile'; q.fightWith = undefined;
              q.gangLastSeen = nowMs;
              q.gangAggroUntil = nowMs + GANG_COOLDOWN_MS;
              q.actUntil = q.gangAggroUntil;
            }
          };
          // EVERYONE ON FOOT: sidewalks + crosswalks, wait for the
          // light, no walking in the middle of the street -- unless
          // running/chasing/fleeing/fighting (those acts stay direct).
          // Asphalt is 20m wide (10m from centerline), sidewalk bed
          // runs to 17m, walk points sit 14m out on the sidewalk.
          const roadSampleGrid = new Map<string, number[][]>();
          for (const line of roadsRef.current) {
            for (let seg = 0; seg + 1 < line.length; seg++) {
              const [ax, ay] = line[seg]; const [bx, by] = line[seg + 1];
              const segLen = Math.hypot(bx - ax, by - ay); if (!segLen) continue;
              if (Math.hypot((ax + bx) / 2 - hero.x, (ay + by) / 2 - hero.y) > 420 + segLen / 2) continue;
              for (let d = 0; d <= segLen; d += 7) {
                const x = ax + (bx - ax) * d / segLen, y = ay + (by - ay) * d / segLen;
                if (Math.hypot(x - hero.x, y - hero.y) > 420) continue;
                const k = Math.floor(x / 14) + ',' + Math.floor(y / 14);
                if (!roadSampleGrid.has(k)) roadSampleGrid.set(k, []);
                roadSampleGrid.get(k)!.push([x, y]);
              }
            }
          }
          const pointRoadDist = (x: number, y: number) => {
            let best = 99;
            const cx = Math.floor(x / 14), cy = Math.floor(y / 14);
            for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
              const cell = roadSampleGrid.get((cx + a) + ',' + (cy + b)); if (!cell) continue;
              for (const [px3, py3] of cell) { const d = Math.hypot(px3 - x, py3 - y); if (d < best) best = d; }
            }
            return best;
          };
          const inAsphalt = (x: number, y: number) => pointRoadDist(x, y) < 10.8;
          // intersections + crosswalks: same real intersections the
          // traffic lights use (shared node, 3+ arms), computed here
          // so people can route before the lights draw
          if (!intersectionsRef.current || intersectionsRef.current.roads !== roadsRef.current) {
            const nodes = new Map<string, { x: number; y: number; lines: Set<number>; arms: Map<number, { dx: number; dy: number }> }>();
            roadsRef.current.forEach((line, li) => {
              for (let i = 0; i < line.length; i++) {
                const [x, y] = line[i];
                const key = Math.round(x / 2) + ':' + Math.round(y / 2);
                let node = nodes.get(key);
                if (!node) { node = { x, y, lines: new Set(), arms: new Map() }; nodes.set(key, node); }
                node.lines.add(li);
                for (const j of [i - 1, i + 1]) {
                  if (j < 0 || j >= line.length) continue;
                  const dx = line[j][0] - x; const dy = line[j][1] - y;
                  const len = Math.hypot(dx, dy); if (len < 4) continue;
                  const bucket = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) % 24) + 24) % 24;
                  if (!node.arms.has(bucket)) node.arms.set(bucket, { dx: dx / len, dy: dy / len });
                }
              }
            });
            const list: { x: number; y: number; arms: { dx: number; dy: number }[] }[] = [];
            for (const node of nodes.values()) {
              if (node.lines.size < 2 || node.arms.size < 3) continue;
              if (list.some((q) => Math.hypot(q.x - node.x, q.y - node.y) < 40)) continue;
              list.push({ x: node.x, y: node.y, arms: [...node.arms.values()].slice(0, 5) });
            }
            intersectionsRef.current = { roads: roadsRef.current, list };
          }
          const pedIntersections = intersectionsRef.current.list;
          // pedestrian light: crossing a north-south street you walk
          // east-west with EW traffic green (NS traffic stopped), and
          // crossing an east-west street you walk with NS green.
          // Same 22s cycle as the traffic lights.
          const pedLightGreen = (axis: string) => {
            const phase = (Date.now() / 1000) % 22;
            return axis === 'ns' ? phase < 8 : phase >= 11 && phase < 19;
          };
          // direction of the street beside a sidewalk point, so
          // pacing (gang/dealer/pro) goes along the sidewalk
          const sidewalkDir = (x: number, y: number): [number, number] => {
            let best = Infinity; let dir: [number, number] = [1, 0];
            for (const line of roadsRef.current) for (let seg = 0; seg + 1 < line.length; seg++) {
              const [ax, ay] = line[seg]; const [bx, by] = line[seg + 1];
              const vx = bx - ax, vy = by - ay; const vv = vx * vx + vy * vy || 1;
              const tt = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / vv));
              const d = Math.hypot(ax + vx * tt - x, ay + vy * tt - y);
              if (d < best) { best = d; const L = Math.sqrt(vv); dir = [vx / L, vy / L]; }
            }
            return dir;
          };
          // places people can go: sidewalks + grass/concrete/sand
          let walkPoints: number[][] = [];
          for (const line of roadsRef.current) {
            for (let seg = 0; seg + 1 < line.length; seg++) {
              const [ax, ay] = line[seg]; const [bx, by] = line[seg + 1];
              const segLen = Math.hypot(bx - ax, by - ay);
              if (segLen < 20) continue;
              const ux = (bx - ax) / segLen, uy = (by - ay) / segLen;
              for (let along = 10; along < segLen; along += 28) {
                const mx = ax + ux * along, my = ay + uy * along;
                if (Math.hypot(mx - hero.x, my - hero.y) > 170) continue;
                walkPoints.push([mx + uy * 14, my - ux * 14]);
                walkPoints.push([mx - uy * 14, my + ux * 14]);
              }
            }
          }
          const walkKinds = new Set(['grass','park','pitch','playground','residential','school','cemetery','stadium','commercial','retail','industrial','sand','beach']);
          for (const tr of terrainRef.current) {
            if (!walkKinds.has(tr.kind) || !tr.polygon || tr.polygon.length < 3) continue;
            let cx2 = 0, cy2 = 0;
            for (const [px3, py3] of tr.polygon) { cx2 += px3; cy2 += py3; }
            cx2 /= tr.polygon.length; cy2 /= tr.polygon.length;
            if (Math.hypot(cx2 - hero.x, cy2 - hero.y) < 170) walkPoints.push([cx2, cy2]);
            for (const [px3, py3] of tr.polygon) {
              if (Math.hypot(px3 - hero.x, py3 - hero.y) < 170) walkPoints.push([px3, py3]);
            }
          }
          walkPoints = walkPoints.filter(([px3, py3]) => pointRoadDist(px3, py3) > 11);
          const pickPoint = (nearX: number, nearY: number) => {
            let best: number[] | null = null; let bestScore = Infinity;
            for (let i = 0; i < walkPoints.length; i += 1) {
              const [px3, py3] = walkPoints[(i * 37 + Math.floor(nowMs / 1000)) % walkPoints.length];
              const d = Math.hypot(px3 - nearX, py3 - nearY);
              if (d < 25 || d > 150) continue;
              const score = d + ((i * 53) % 70);
              if (score < bestScore) { bestScore = score; best = [px3, py3]; }
            }
            return best;
          };
          // flee to a real walk point (sidewalk/grass/concrete/sand),
          // away from the threat, not straight through buildings/water
          const fleePoint = (q: { x: number; y: number }, fromX: number, fromY: number) => {
            let best: number[] | null = null; let bestScore = -Infinity;
            for (const [px3, py3] of walkPoints) {
              const d = Math.hypot(px3 - q.x, py3 - q.y);
              if (d < 35 || d > 110) continue;
              const away = Math.hypot(px3 - fromX, py3 - fromY);
              const score = away - d * 0.4 + ((px3 * 13 + py3 * 7) % 17);
              if (score > bestScore) { bestScore = score; best = [px3, py3]; }
            }
            return best;
          };
          const roadPointNear = (x: number, y: number, awayX: number, awayY: number, minD: number, maxD: number) => {
            let best: number[] | null = null; let bestScore = -Infinity;
            for (const line of roadsRef.current) for (const [px3, py3] of line) {
              const d = Math.hypot(px3 - x, py3 - y);
              if (d < minD || d > maxD) continue;
              const score = Math.hypot(px3 - awayX, py3 - awayY) - d * 0.3;
              if (score > bestScore) { bestScore = score; best = [px3, py3]; }
            }
            return best;
          };
          // Sidewalk graph: nodes on both sidewalks of every street
          // near the player + crosswalk endpoints at intersections.
          // An edge that enters asphalt is only allowed at a real
          // crosswalk (and carries that crosswalk's light); every
          // other street-crossing edge is rejected, so normal
          // walking can never cut through the middle of a street.
          const classifyPedEdge = (ax: number, ay: number, bx: number, by: number): { ok: boolean; cross?: string } => {
            const len = Math.hypot(bx - ax, by - ay);
            const steps = Math.max(2, Math.ceil(len / 4));
            const asphaltPts: number[][] = [];
            for (let i = 0; i <= steps; i++) {
              const x = ax + (bx - ax) * i / steps, y = ay + (by - ay) * i / steps;
              if (inAsphalt(x, y)) asphaltPts.push([x, y]);
            }
            if (!asphaltPts.length) return { ok: true };
            if (!len) return { ok: false };
            const ux = (bx - ax) / len, uy = (by - ay) / len;
            for (const jn of pedIntersections) {
              if (Math.hypot(jn.x - (ax + bx) / 2, jn.y - (ay + by) / 2) > 50) continue;
              for (const arm of jn.arms) {
                if (Math.abs(ux * arm.dx + uy * arm.dy) > 0.45) continue; // must cross the arm, not run along it
                const cxw = jn.x + arm.dx * 15, cyw = jn.y + arm.dy * 15; // crosswalk center, as drawn
                const proj = (cxw - ax) * ux + (cyw - ay) * uy;
                if (proj < len * 0.1 || proj > len * 0.9) continue;
                const lineDist = Math.abs((cxw - ax) * uy - (cyw - ay) * ux);
                if (lineDist > 4.5) continue;
                if (asphaltPts.some(([px3, py3]) => Math.hypot(px3 - cxw, py3 - cyw) > 20)) continue;
                return { ok: true, cross: Math.abs(arm.dy) > Math.abs(arm.dx) ? 'ew' : 'ns' };
              }
            }
            return { ok: false };
          };
          const buildPedGraph = () => {
            const cache = pedGraphRef.current;
            if (cache && cache.roads === roadsRef.current && Math.hypot(cache.cx - hero.x, cache.cy - hero.y) < 60) return cache;
            const nodes: { x: number; y: number }[] = [];
            const adj: { to: number; cross?: string }[][] = [];
            const nodeKey = new Map<string, number>();
            const addNode = (x: number, y: number) => {
              const k = Math.round(x / 3) + ':' + Math.round(y / 3);
              const old = nodeKey.get(k); if (old !== undefined) return old;
              nodeKey.set(k, nodes.length); nodes.push({ x, y }); adj.push([]);
              return nodes.length - 1;
            };
            const addEdge = (a: number, b: number, cross?: string) => {
              if (a === b) return;
              const ex = adj[a].find((e) => e.to === b);
              if (ex) { if (ex.cross && !cross) { ex.cross = undefined; const back = adj[b].find((e) => e.to === a); if (back) back.cross = undefined; } return; }
              adj[a].push({ to: b, cross }); adj[b].push({ to: a, cross });
            };
            for (const line of roadsRef.current) {
              for (let seg = 0; seg + 1 < line.length; seg++) {
                const [ax, ay] = line[seg]; const [bx, by] = line[seg + 1];
                const segLen = Math.hypot(bx - ax, by - ay); if (segLen < 8) continue;
                const ux = (bx - ax) / segLen, uy = (by - ay) / segLen;
                let prev: number[] = [-1, -1];
                for (let d = 0; ; d += 14) {
                  const along = Math.min(d, segLen);
                  const mx = ax + ux * along, my = ay + uy * along;
                  if (Math.hypot(mx - hero.x, my - hero.y) > 330) { prev = [-1, -1]; }
                  else {
                    for (let side = 0; side < 2; side++) {
                      const sgn = side ? -1 : 1;
                      const idx = addNode(mx + uy * 14 * sgn, my - ux * 14 * sgn);
                      if (prev[side] >= 0 && prev[side] !== idx) {
                        const c = classifyPedEdge(nodes[prev[side]].x, nodes[prev[side]].y, nodes[idx].x, nodes[idx].y);
                        if (c.ok) addEdge(prev[side], idx, c.cross);
                      }
                      prev[side] = idx;
                    }
                  }
                  if (along >= segLen) break;
                }
              }
            }
            for (const jn of pedIntersections) {
              if (Math.hypot(jn.x - hero.x, jn.y - hero.y) > 330) continue;
              for (const arm of jn.arms) {
                const cxw = jn.x + arm.dx * 15, cyw = jn.y + arm.dy * 15;
                const a = addNode(cxw - arm.dy * 14, cyw + arm.dx * 14);
                const b = addNode(cxw + arm.dy * 14, cyw - arm.dx * 14);
                addEdge(a, b, Math.abs(arm.dy) > Math.abs(arm.dx) ? 'ew' : 'ns');
              }
            }
            const grid = new Map<string, number[]>();
            nodes.forEach((nd, i) => {
              const k = Math.floor(nd.x / 20) + ',' + Math.floor(nd.y / 20);
              if (!grid.has(k)) grid.set(k, []); grid.get(k)!.push(i);
            });
            nodes.forEach((nd, i) => {
              const gx = Math.floor(nd.x / 20), gy = Math.floor(nd.y / 20);
              for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
                for (const j of grid.get((gx + a) + ',' + (gy + b)) || []) {
                  if (j <= i) continue;
                  const d = Math.hypot(nodes[j].x - nd.x, nodes[j].y - nd.y);
                  if (d < 3 || d > 20) continue;
                  const c = classifyPedEdge(nd.x, nd.y, nodes[j].x, nodes[j].y);
                  if (c.ok) addEdge(i, j, c.cross);
                }
              }
            });
            const graph = { roads: roadsRef.current, cx: hero.x, cy: hero.y, nodes, adj };
            pedGraphRef.current = graph;
            return graph;
          };
          const planRoute = (q: Person) => {
            q.route = undefined; q.routeIdx = 0; q.routeTx = q.tx; q.routeTy = q.ty;
            q.routeFrom = { x: q.x, y: q.y }; q.routeFallback = false; q.waitingLight = false;
            const direct = classifyPedEdge(q.x, q.y, q.tx, q.ty);
            if (direct.ok) { q.route = [{ x: q.tx, y: q.ty, cross: direct.cross }]; return; }
            const graph = buildPedGraph();
            const nodes: { x: number; y: number }[] = graph.nodes;
            const adj: { to: number; cross?: string }[][] = graph.adj;
            if (!nodes.length) { q.route = [{ x: q.tx, y: q.ty }]; q.routeFallback = true; return; }
            const startInStreet = inAsphalt(q.x, q.y);
            let nearestNode = -1; let nearestD = Infinity;
            const dist = new Array(nodes.length).fill(Infinity);
            const prev = new Array(nodes.length).fill(null);
            const heap: [number, number][] = [];
            const pushHeap = (f: number, v: number) => { heap.push([f, v]); let i = heap.length - 1; while (i > 0) { const par = (i - 1) >> 1; if (heap[par][0] <= heap[i][0]) break; [heap[par], heap[i]] = [heap[i], heap[par]]; i = par; } };
            nodes.forEach((nd, i) => {
              const d = Math.hypot(nd.x - q.x, nd.y - q.y);
              if (d < nearestD) { nearestD = d; nearestNode = i; }
              if (d > 75) return;
              const c = classifyPedEdge(q.x, q.y, nd.x, nd.y);
              if (c.ok && d < dist[i]) { dist[i] = d; prev[i] = { from: -1, cross: c.cross }; pushHeap(d, i); }
            });
            if (startInStreet && nearestNode >= 0 && dist[nearestNode] === Infinity) {
              // caught in the street after a chase/fight: shortest
              // way OUT to the sidewalk, then normal routing
              dist[nearestNode] = nearestD; prev[nearestNode] = { from: -1 }; pushHeap(nearestD, nearestNode);
            }
            if (!heap.length && nearestNode >= 0) {
              q.route = [{ x: nodes[nearestNode].x, y: nodes[nearestNode].y }];
              q.routeFallback = false; q.routeTx = q.tx + 9999; // force replan on arrival at the sidewalk
              return;
            }
            while (heap.length) {
              const [f, v] = heap[0]; const last = heap.pop()!;
              if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
              if (f > dist[v]) continue;
              for (const e of adj[v]) {
                const nd2 = dist[v] + Math.hypot(nodes[e.to].x - nodes[v].x, nodes[e.to].y - nodes[v].y);
                if (nd2 < dist[e.to]) { dist[e.to] = nd2; prev[e.to] = { from: v, cross: e.cross }; pushHeap(nd2, e.to); }
              }
            }
            let bestNode = -1; let bestTotal = Infinity; let bestCross: string | undefined;
            nodes.forEach((nd, i) => {
              if (dist[i] === Infinity) return;
              const d = Math.hypot(nd.x - q.tx, nd.y - q.ty);
              if (d > 75) return;
              const c = classifyPedEdge(nd.x, nd.y, q.tx, q.ty);
              if (c.ok && dist[i] + d < bestTotal) { bestTotal = dist[i] + d; bestNode = i; bestCross = c.cross; }
            });
            if (bestNode < 0) {
              // destination not reachable by sidewalk/crosswalk from
              // here: walk to the closest reachable sidewalk point
              let score = Infinity;
              nodes.forEach((nd, i) => {
                if (dist[i] === Infinity) return;
                const sc = dist[i] + Math.hypot(nd.x - q.tx, nd.y - q.ty) * 1.6;
                if (sc < score) { score = sc; bestNode = i; }
              });
              q.routeFallback = true;
            }
            if (bestNode < 0) { q.route = [{ x: q.tx, y: q.ty }]; q.routeFallback = true; return; }
            const waypoints: any[] = [];
            let cur = bestNode;
            while (cur >= 0) {
              waypoints.unshift({ x: nodes[cur].x, y: nodes[cur].y, cross: prev[cur]?.cross });
              cur = prev[cur] ? prev[cur].from : -1;
            }
            if (!q.routeFallback) waypoints.push({ x: q.tx, y: q.ty, cross: bestCross });
            q.route = waypoints;
          };
          // spawn / recycle around the player, spread apart
          const personalities = ['friendly','shy','busy','lazy','curious','friendly','busy','shy','lazy','friendly','curious','busy'];
          const wantPeople = 50;
          if (people.length < wantPeople && walkPoints.length && nowMs - peopleSpawnRef.current > 1500) {
            peopleSpawnRef.current = nowMs;
            for (let tries = 0; tries < 80 && people.length < wantPeople; tries++) {
              const pt = walkPoints[(tries * 41 + Math.floor(nowMs / 700)) % walkPoints.length];
              const dHero = Math.hypot(pt[0] - hero.x, pt[1] - hero.y);
              if (dHero < 18 || dHero > 160) continue;
              if (people.some((q) => Math.hypot(q.x - pt[0], q.y - pt[1]) < 16)) continue;
              const officer = people.filter((q) => q.officer).length < 20 && people.length % 5 < 2
                && !people.some((q) => q.officer && Math.hypot(q.x - pt[0], q.y - pt[1]) < 55);
              // 1 dealer per 5-block radius (~400m), spread far apart
              const dealer = !officer && people.filter((q) => q.dealer).length < 6
                && !people.some((q) => q.dealer && Math.hypot(q.x - pt[0], q.y - pt[1]) < 400);
              const nearClubBar = [...barRef.current, ...clubRef.current].some((b) => Math.hypot(b.x - pt[0], b.y - pt[1]) < 70);
              // near a club/bar the prostitute gets the slot before a bum,
              // so bums filling up first don't block her from spawning there
              const pro = !officer && !dealer && nearClubBar && people.filter((q) => q.pro).length < 4;
              const bum = !officer && !dealer && !pro && people.filter((q) => q.bum).length < 6;
              const kind = officer ? 0 : dealer ? 13 + (people.filter((q) => q.dealer).length % 2) : bum ? 15 + (people.filter((q) => q.bum).length % 4) : pro ? 19 + (people.filter((q) => q.pro).length % 4) : (people.length % 12) + 1;
              const personality = officer ? 'busy' : personalities[(kind - 1 + 12) % 12];
              const speed = bum ? 0.7 : personality === 'busy' ? 2.1 : personality === 'shy' ? 1.8 : personality === 'lazy' ? 0.85 : personality === 'curious' ? 1.25 : 1.45;
              const target = pickPoint(pt[0], pt[1]) || pt;
              // prostitute's home is her club/bar corner: she stays around
              // there instead of wandering off across town like a civilian
              people.push({ x: pt[0], y: pt[1], tx: dealer || pro ? pt[0] : target[0], ty: dealer || pro ? pt[1] : target[1], kind, officer, dealer, bum, pro, homeX: pro ? pt[0] : undefined, homeY: pro ? pt[1] : undefined, paceDir: 1, personality, speed, health: 100, dead: false, act: 'walk', actUntil: 0, angle: 0 });
            }
          }

          // CRIMINALS: 2 types from modular (black dreads / white bald),
          // 1 per 5-block radius (~400m), max 2 alive. First one ~2 min
          // after load so it can be tested, then a new one every 30 min.
          // Neighborhoods: urban/residential/commercial/low-income only.
          // The map does not label neighborhoods, so this is a heuristic:
          // enough buildings/businesses nearby, or commercial/residential
          // land; low-income proxied by dollar store/bar/club presence.
          if (!criminalSpawnRef.current.next) criminalSpawnRef.current.next = nowMs + 120000;
          if (nowMs >= criminalSpawnRef.current.next && walkPoints.length) {
            // neighborhood checked at the SPAWN POINT, not whole map:
            // urban/commercial = buildings+businesses packed near point;
            // residential = residential land near point; low-income =
            // dollar/bar/club near point. Industrial does NOT count.
            const eligibleAt = (pt: number[]) => {
              const biz = [...barRef.current, ...clubRef.current, ...dollarRef.current, ...groceryRef.current, ...bankRef.current, ...dinerRef.current, ...mallRef.current]
                .filter((b) => Math.hypot(b.x - pt[0], b.y - pt[1]) < 130).length;
              const bld = buildingsRef.current.filter((b: any) => b.polygon?.length && Math.hypot(b.polygon[0][0] - pt[0], b.polygon[0][1] - pt[1]) < 130).length;
              const lowIncome = [...dollarRef.current, ...barRef.current, ...clubRef.current].some((b) => Math.hypot(b.x - pt[0], b.y - pt[1]) < 130);
              const land = terrainRef.current.some((tr) => ['commercial','retail','residential'].includes(tr.kind) && tr.polygon?.some(([px3, py3]) => Math.hypot(px3 - pt[0], py3 - pt[1]) < 130));
              return (bld >= 6 && biz >= 1) || land || lowIncome;
            };
            const alive = people.filter((q) => q.criminal && !q.dead);
            let placed = false;
            if (alive.length < 2) {
              for (let tries = 0; tries < 160 && !placed; tries++) {
                const pt = walkPoints[(tries * 53 + Math.floor(nowMs / 900)) % walkPoints.length];
                const dHero = Math.hypot(pt[0] - hero.x, pt[1] - hero.y);
                if (dHero < 45 || dHero > 150) continue;
                if (!eligibleAt(pt)) continue;
                // both criminals can live: separated territories
                // (90m+ apart, opposite sides when second spawns),
                // not a 400m block that stops the second type
                if (alive.some((q) => Math.hypot(q.x - pt[0], q.y - pt[1]) < 90)) continue;
                if (alive.length === 1 && (pt[0] - hero.x) * (alive[0].x - hero.x) + (pt[1] - hero.y) * (alive[0].y - hero.y) > 0) continue;
                const kind = alive.length ? (alive[0].kind === 23 ? 24 : 23) : 23 + (criminalSpawnRef.current.count % 2);
                people.push({ x: pt[0], y: pt[1], tx: pt[0], ty: pt[1], kind, officer: false, criminal: true, personality: 'busy', speed: 1.8, health: 100, dead: false, act: 'walk', actUntil: 0, angle: 0, nextCrime: nowMs + 8000, crimeMode: 'mug' });
                criminalSpawnRef.current.count++;
                placed = true;
              }
            }
            // first criminal: second type follows 20s later so both
            // are alive; after that a new spawn every 30 min.
            // Wrong neighborhood: check again in 1 min.
            criminalSpawnRef.current.next = nowMs + (placed && alive.length === 0 ? 20000 : placed || alive.length >= 2 ? 30 * 60 * 1000 : 60000);
          }
          // GANGS v223: Bloods (kinds 25-27) + Crips (28-30), his 3+3
          // modular designs. ONE gang per neighborhood territory --
          // never Bloods and Crips in the same neighborhood. Bee Hive
          // is BLOODS (his correction). Group of 6 paces its home turf.
          const GANG_TERRITORIES = [
            { name: 'Bee Hive', gang: 'blood', lat: 41.67398, lng: -83.55053 },
            { name: 'Moody Manor', gang: 'blood', lat: 41.66540, lng: -83.54186 },
            { name: 'Lawrence/Hollywood', gang: 'blood', lat: 41.66823, lng: -83.56569 },
            { name: 'Orchard/Thayer', gang: 'blood', lat: 41.62795, lng: -83.56267 },
            { name: 'Cherrywood', gang: 'crip', lat: 41.65942, lng: -83.53197 },
            { name: 'Woodstock', gang: 'crip', lat: 41.65108, lng: -83.59225 },
            { name: 'Inglewood', gang: 'blood', lat: 33.96178, lng: -118.35653 },
            { name: 'South Los Angeles', gang: 'blood', lat: 33.97458, lng: -118.30042 },
            { name: 'Compton', gang: 'crip', lat: 33.89569, lng: -118.22436 },
            { name: 'Watts', gang: 'crip', lat: 33.94128, lng: -118.23903 },
            { name: 'Long Beach', gang: 'crip', lat: 33.76672, lng: -118.19240 },
            // Folk/GD v224 (kinds 31-33, his black designs): Chicago
            // South/West + Toledo Southside. Separate neighborhoods
            // from every rival territory above (>500m guard below).
            // Vice Lords v225 (kinds 34-36, his yellow designs):
            // Chicago West + South. P Stones v225 reuse his Blood
            // sheets (kinds 25-27) under their own gang id, Chicago
            // South. Every new center is >2.2km from the closest
            // rival center, so no two gangs share a neighborhood.
            // Latin Kings v226 reuse his Folk sheets (kinds 31-33)
            // under their own gang id 'latinking' (his word: "use
            // the folks for latin kings"). They are Folks too --
            // allied with GD/Folk, never fight them (gangAllied
            // below). Humboldt Park reassigned Vice -> Latin Kings
            // so no two gangs share a neighborhood.
            { name: 'Auburn Gresham', gang: 'folk', lat: 41.74100, lng: -87.66200 },
            { name: 'Englewood', gang: 'folk', lat: 41.77900, lng: -87.64400 },
            { name: 'Greater Grand Crossing', gang: 'folk', lat: 41.76200, lng: -87.61200 },
            { name: 'Austin', gang: 'folk', lat: 41.89900, lng: -87.76500 },
            { name: 'Southside Folkz', gang: 'folk', lat: 41.64450, lng: -83.56350 },
            { name: 'Warren-Sherman', gang: 'folk', lat: 41.67800, lng: -83.56800 },
            { name: 'North Lawndale', gang: 'vice', lat: 41.86200, lng: -87.71000 },
            { name: 'West Garfield Park', gang: 'vice', lat: 41.87800, lng: -87.73200 },
            { name: 'Humboldt Park', gang: 'latinking', lat: 41.90350, lng: -87.71800 },
            { name: 'Logan Square', gang: 'latinking', lat: 41.92300, lng: -87.70900 },
            { name: 'Pilsen', gang: 'latinking', lat: 41.85650, lng: -87.65650 },
            { name: 'Albany Park', gang: 'latinking', lat: 41.97100, lng: -87.72700 },
            { name: 'South Shore', gang: 'vice', lat: 41.76100, lng: -87.57500 },
            { name: 'Calumet Heights', gang: 'vice', lat: 41.73500, lng: -87.57500 },
            { name: 'Woodlawn', gang: 'pstone', lat: 41.78300, lng: -87.59600 },
            { name: 'Bronzeville', gang: 'pstone', lat: 41.83100, lng: -87.61700 },
            { name: 'Chatham', gang: 'pstone', lat: 41.74200, lng: -87.61200 },
            { name: 'Roseland', gang: 'pstone', lat: 41.71200, lng: -87.62600 },
          ];
          for (const terr of GANG_TERRITORIES) {
            const cx = (terr.lng - originRef.current.lng) * 111320 * Math.cos(originRef.current.lat * Math.PI / 180);
            const cy = (terr.lat - originRef.current.lat) * 110540;
            if (Math.hypot(cx - hero.x, cy - hero.y) > 330) continue;
            const mine = people.filter((q) => q.gang === terr.gang && q.territory === terr.name && !q.dead);
            if (mine.length >= 6 || !walkPoints.length) continue;
            // rival gang already here = do not spawn (never same hood)
            if (people.some((q) => q.gang && q.gang !== terr.gang && Math.hypot(q.x - cx, q.y - cy) < 500)) continue;
            for (let slot = mine.length; slot < 6; slot++) {
              const pts = walkPoints.filter(([px3, py3]) => Math.hypot(px3 - cx, py3 - cy) < 70
                && !people.some((q) => Math.hypot(q.x - px3, q.y - py3) < 9));
              if (!pts.length) break;
              const pt = pts[(slot * 17 + Math.floor(nowMs / 1000)) % pts.length];
              const kind = (terr.gang === 'blood' || terr.gang === 'pstone' ? 25 : terr.gang === 'crip' ? 28 : terr.gang === 'vice' ? 34 : 31 /* folk + latinking reuse Folk sheets */) + (slot % 3);
              const aggroUntil = gangAggroRef.current[terr.gang] || 0;
              const stillAggro = aggroUntil > nowMs;
              people.push({ x: pt[0], y: pt[1], tx: pt[0], ty: pt[1], kind, officer: false, gang: terr.gang, territory: terr.name, gangAggroUntil: stillAggro ? aggroUntil : undefined, gangLastSeen: stillAggro ? nowMs : undefined, homeX: pt[0], homeY: pt[1], paceDir: slot % 2 ? 1 : -1, personality: 'busy', speed: 1.5, health: 6, dead: false, act: stillAggro ? 'hostile' : 'walk', actUntil: stillAggro ? aggroUntil : 0, angle: 0 });
            }
          }
          for (let i = people.length - 1; i >= 0; i--) {
            if (!people[i].dead && Math.hypot(people[i].x - hero.x, people[i].y - hero.y) > (people[i].criminal || people[i].gang ? 460 : 260)) {
              const gone = people[i] as Person;
              if (gone.criminal && gone.act === 'drive' && gone.stealCar && gone.stealCar !== carRef.current) {
                const ci = copCarsRef.current.indexOf(gone.stealCar);
                if (ci >= 0) copCarsRef.current.splice(ci, 1);
              }
              people.splice(i, 1);
            }
          }
          // punch damage, once per punch
          if (inputRef.current.punchAt && inputRef.current.punchAt !== lastPunchRef.current && !carRef.current.driving) {
            lastPunchRef.current = inputRef.current.punchAt;
            let hit: Person | null = null; let hitD = 4.5;
            for (const q of people) {
              if (q.dead) continue;
              const d = Math.hypot(q.x - hero.x, q.y - hero.y);
              if (d < hitD) { hitD = d; hit = q; }
            }
            if (hit) { hit.health -= hit.gang ? 1 : 34; // gang members have 6 hit points if (hit.health <= 0) { hit.dead = true; hit.act = 'dead'; hit.deadAt = nowMs; }
              // danger alert: nearby civilians flee, very close cower.
              // Gang hit (even a killing blow): his whole gang --
              // same gang only -- jumps the player.
              if (hit.gang) aggroGang(hit.gang);
              else if (!hit.dead && !hit.officer && (hit.criminal || hit.personality === 'busy' || hit.personality === 'curious')) {
                hit.act = 'hostile'; hit.actUntil = nowMs + 8000;
              }
              for (const q of people) {
                if (q.dead || q.officer || q === hit) continue;
                if (q.gang) continue; // same gang already aggro; rival gang stays out of it
                const dd = Math.hypot(q.x - hero.x, q.y - hero.y);
                if (dd < 9) { q.act = 'cower'; q.actUntil = nowMs + 3000; }
                else if (dd < 45) { q.act = 'flee'; q.actUntil = nowMs + 4000; q.tx = q.x + (q.x - hero.x) * 3; q.ty = q.y + (q.y - hero.y) * 3; }
              }
            }
          }
          // car hit kills; running over a gang member aggros his gang
          if (carRef.current.driving) {
            const gangsHit = new Set<string>();
            for (const q of people) {
              if (!q.dead && Math.hypot(q.x - carRef.current.x, q.y - carRef.current.y) < 3.2) { q.health = 0; q.dead = true; q.act = 'dead'; q.deadAt = nowMs; if (q.gang) gangsHit.add(q.gang); }
            }
            for (const g of gangsHit) aggroGang(g);
          }
          // ambulance + medic revive
          const amb = ambulanceRef.current as null | { x: number; y: number; stage: string; target: Person; medicX: number; medicY: number; until: number; homeX: number; homeY: number };
          if (!amb) {
            const deadPerson = people.find((q) => q.dead);
            if (deadPerson) {
              let hx = deadPerson.x + 170, hy = deadPerson.y;
              let bestD = Infinity;
              for (const h of hospitalRef.current) {
                const d = Math.hypot(h.x - deadPerson.x, h.y - deadPerson.y);
                if (d < bestD) { bestD = d; hx = h.x; hy = h.y; }
              }
              ambulanceRef.current = { x: hx, y: hy, stage: 'come', target: deadPerson, medicX: hx, medicY: hy, until: 0, homeX: hx, homeY: hy };
            }
          } else {
            const moveToward = (obj: { x: number; y: number }, tx: number, ty: number, spd: number) => {
              const dx = tx - obj.x, dy = ty - obj.y; const d = Math.hypot(dx, dy);
              if (d < 0.5) return true;
              const step = Math.min(d, spd * dt);
              obj.x += dx / d * step; obj.y += dy / d * step;
              return d - step < 1;
            };
            if (amb.stage === 'come') {
              if (moveToward(amb, amb.target.x + 7, amb.target.y, 26)) { amb.stage = 'medic-out'; amb.medicX = amb.x; amb.medicY = amb.y; }
            } else if (amb.stage === 'medic-out') {
              const m = { x: amb.medicX, y: amb.medicY };
              if (moveToward(m, amb.target.x + 1.5, amb.target.y, 4.5)) { amb.stage = 'revive'; amb.until = nowMs + 2500; }
              amb.medicX = m.x; amb.medicY = m.y;
            } else if (amb.stage === 'revive') {
              if (nowMs >= amb.until) {
                amb.target.dead = false; amb.target.onFire = false; amb.target.smoking = false; amb.target.health = amb.target.gang ? 6 : 100; amb.target.act = amb.target.criminal ? 'flee' : 'walk'; amb.target.actUntil = nowMs + (amb.target.criminal ? 12000 : 120000); amb.target.nextCrime = nowMs + 60000; amb.target.fightWith = undefined;
                if (amb.target.gang) {
                  const until = gangAggroRef.current[amb.target.gang] || 0;
                  if (until > nowMs) { amb.target.act = 'hostile'; amb.target.gangAggroUntil = until; amb.target.gangLastSeen = nowMs; amb.target.actUntil = until; }
                  else { amb.target.gangAggroUntil = undefined; amb.target.gangLastSeen = undefined; }
                }
                if (amb.target.criminal) { const fp = fleePoint(amb.target, hero.x, hero.y); if (fp) { amb.target.tx = fp[0]; amb.target.ty = fp[1]; } }
                if ((amb.target.dealer || amb.target.pro || amb.target.gang) && amb.target.homeX !== undefined) { amb.target.tx = amb.target.homeX; amb.target.ty = amb.target.homeY ?? amb.target.y; }
                else { const target = pickPoint(amb.target.x, amb.target.y); if (target) { amb.target.tx = target[0]; amb.target.ty = target[1]; } }
                // revive everyone dead at the scene, not just one.
                // A body far from this scene: medic gets back in and
                // the ambulance drives there, instead of the medic
                // walking across town at walking speed.
                let nextDead: Person | null = null; let nextD = Infinity;
                for (const q of people) { if (!q.dead) continue; const d = Math.hypot(q.x - amb.x, q.y - amb.y); if (d < nextD) { nextD = d; nextDead = q; } }
                if (nextDead && nextD <= 60) { amb.target = nextDead; amb.stage = 'medic-out'; }
                else if (nextDead) { amb.target = nextDead; amb.stage = 'medic-back'; }
                else amb.stage = 'medic-back';
              }
            } else if (amb.stage === 'medic-back') {
              const m = { x: amb.medicX, y: amb.medicY };
              if (moveToward(m, amb.x, amb.y, 4.5)) amb.stage = amb.target.dead ? 'come' : 'leave';
              amb.medicX = m.x; amb.medicY = m.y;
            } else if (amb.stage === 'leave') {
              const newDead = people.find((q) => q.dead);
              if (newDead) { amb.target = newDead; amb.stage = 'come'; }
              else if (moveToward(amb, amb.homeX, amb.homeY, 26) || Math.hypot(amb.x - hero.x, amb.y - hero.y) > 240) ambulanceRef.current = null;
            }
          }
          // prostitutes near clubs/bars talk to people walking by;
          // police chase them off but let them get away, then stop
          for (const q of people) {
            if (q.dead || !q.pro) continue;
            if (q.act === 'flee') continue;
            const nearCop = people.find((o2) => o2.officer && !o2.dead && Math.hypot(o2.x - q.x, o2.y - q.y) < 20);
            if (nearCop && q.act === 'solicit') {
              q.act = 'flee'; q.fleeFromCop = true; q.actUntil = nowMs + 7000;
              q.tx = q.x + (q.x - nearCop.x) * 5; q.ty = q.y + (q.y - nearCop.y) * 5;
            } else if (q.act === 'walk' || q.act === 'stand') {
              const nearPerson = people.find((o2) => o2 !== q && !o2.dead && !o2.officer && Math.hypot(o2.x - q.x, o2.y - q.y) < 9);
              const nearPlayer = Math.hypot(hero.x - q.x, hero.y - q.y) < 9 && !carRef.current.driving;
              if (nearPerson || nearPlayer) {
                q.act = 'solicit'; q.actUntil = nowMs + 7000;
                q.angle = Math.atan2((nearPlayer ? hero.y : nearPerson!.y) - q.y, (nearPlayer ? hero.x : nearPerson!.x) - q.x);
              }
            } else if (q.act === 'solicit' && nowMs >= q.actUntil) {
              const stillNear = people.some((o2) => o2 !== q && !o2.dead && !o2.officer && Math.hypot(o2.x - q.x, o2.y - q.y) < 9)
                || (Math.hypot(hero.x - q.x, hero.y - q.y) < 9 && !carRef.current.driving);
              if (stillNear) q.actUntil = nowMs + 3000;
              else { q.act = 'walk'; q.tx = q.homeX ?? q.x; q.ty = q.homeY ?? q.y; }
            }
          }
          // bums wander slow, sit/panhandle near people; police see panhandling,
          // chase and try to hit once; bum too far = police back to patrolling
          for (const q of people) {
            if (q.dead) continue;
            if (q.bum && q.act !== 'flee') {
              const nearCop = people.find((o2) => o2.officer && !o2.dead && Math.hypot(o2.x - q.x, o2.y - q.y) < 18);
              if (nearCop && q.act === 'panhandle') {
                q.act = 'flee'; q.fleeFromCop = true; q.actUntil = nowMs + 120000;
                const fd = Math.hypot(q.x - nearCop.x, q.y - nearCop.y) || 1;
                q.tx = q.x + (q.x - nearCop.x) / fd * 90; q.ty = q.y + (q.y - nearCop.y) / fd * 90;
              } else if (q.act === 'walk' || q.act === 'stand') {
                const nearPerson = people.find((o2) => o2 !== q && !o2.dead && !o2.officer && Math.hypot(o2.x - q.x, o2.y - q.y) < 8);
                const nearPlayer = Math.hypot(hero.x - q.x, hero.y - q.y) < 8 && !carRef.current.driving;
                if (nearPerson || nearPlayer) {
                  q.act = 'panhandle'; q.actUntil = nowMs + 7000;
                  q.angle = Math.atan2((nearPlayer ? hero.y : nearPerson!.y) - q.y, (nearPlayer ? hero.x : nearPerson!.x) - q.x);
                } else if (q.act === 'stand' && nowMs >= q.actUntil) {
                  q.act = 'panhandle'; q.actUntil = nowMs + 8000;
                }
              } else if (q.act === 'panhandle' && nowMs >= q.actUntil) {
                q.act = 'walk'; const t2 = pickPoint(q.x, q.y); if (t2) { q.tx = t2[0]; q.ty = t2[1]; }
              }
            }
            if (q.officer && q.act !== 'fight') {
              if (q.act === 'chase' && q.chaseTarget) {
                const tgt = q.chaseTarget as Person;
                const dd = Math.hypot(tgt.x - q.x, tgt.y - q.y);
                if ((tgt.criminal || tgt.gang) && dd <= 4 && !tgt.dead) {
                  q.act = 'fight'; q.fightWith = tgt; q.actUntil = nowMs + 30000; q.chaseTarget = undefined;
                  tgt.act = 'fight'; tgt.fightWith = q; tgt.actUntil = nowMs + 30000;
                } else if (tgt.dead || dd > (tgt.criminal || tgt.gang ? 70 : 32) || (tgt.pro && nowMs > (q.chaseUntil || 0))) { q.act = 'walk'; q.chaseTarget = undefined; const t2 = pickPoint(q.x, q.y); if (t2) { q.tx = t2[0]; q.ty = t2[1]; } }
                else if (dd <= 3 && !tgt.pro) {
                  // try to hit them once
                  tgt.health -= tgt.gang ? 1 : 15; if (tgt.health <= 0) { tgt.dead = true; tgt.act = 'dead'; tgt.deadAt = nowMs; }
                  q.act = 'walk'; q.chaseTarget = undefined; const t2 = pickPoint(q.x, q.y); if (t2) { q.tx = t2[0]; q.ty = t2[1]; }
                } else { q.tx = tgt.x; q.ty = tgt.y; }
              } else {
                const panhandler = people.find((o2) => ((o2.bum && (o2.act === 'panhandle' || (o2.act === 'flee' && o2.fleeFromCop))) || (o2.pro && (o2.act === 'solicit' || (o2.act === 'flee' && o2.fleeFromCop)))) && !o2.dead && (true || (o2.act === 'flee' && o2.fleeFromCop)) && !people.some((o3) => o3 !== q && o3.officer && o3.act === 'chase' && o3.chaseTarget === o2) && Math.hypot(o2.x - q.x, o2.y - q.y) < 45
                  && (Math.hypot(o2.x - q.x, o2.y - q.y) < 12 || Math.abs(((Math.atan2(o2.y - q.y, o2.x - q.x) - q.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < Math.PI / 3));
                if (panhandler) { q.act = 'chase'; q.chaseUntil = nowMs + 120000; q.chaseTarget = panhandler; q.tx = panhandler.x; q.ty = panhandler.y; }
              }
            }
            if (q.act === 'chase') {
              const dx = q.tx - q.x, dy = q.ty - q.y; const d = Math.hypot(dx, dy) || 1;
              q.angle = Math.atan2(dy, dx);
              q.x += dx / d * 4.6 * dt; q.y += dy / d * 4.6 * dt;
            }
          }

          // CRIMINALS mug business people only for now (rich later,
          // user designs them) and steal cars. No $ marker.
          // Business = civ7/civ8 kinds. Police viewpoint: an officer
          // who sees mugging/stealing chases; caught = fight.
          for (const q of people) {
            if (q.dead || !q.criminal) continue;
            if (q.act === 'walk' && nowMs >= (q.nextCrime || 0)) {
              if (q.crimeMode === 'steal') {
                // expensive cars only: player car when parked.
                // Cop cars/buses are NOT expensive, never stolen.
                // No other luxury cars exist in game yet, so if
                // player car not parked nearby, mug only.
                const opts = !carRef.current.driving ? [carRef.current] : [];
                if (opts.length && Math.hypot(opts[0].x - q.x, opts[0].y - q.y) < 220) {
                  q.stealCar = opts[0]; q.act = 'stealChase'; q.actUntil = nowMs + 45000;
                } else { q.crimeMode = 'mug'; q.nextCrime = nowMs + 10000; }
              } else {
                const target = people.filter((o2) => !o2.dead && !o2.officer && !o2.criminal && (o2.kind === 7 || o2.kind === 8))
                  .sort((a, b) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y))[0];
                if (target && Math.hypot(target.x - q.x, target.y - q.y) < 180) {
                  q.mugTarget = target; q.act = 'mugChase'; q.actUntil = nowMs + 45000;
                } else q.nextCrime = nowMs + 10000;
              }
            }
          }
          // GANGS pace their turf as a group; rival gang close = fight
          // (territories are separate, so this is border/lured only).
          // Alliances: Latin Kings are Folks too, allied with GD/Folk
          // -- allied gangs never fight each other.
          const gangAllied = (a?: string, b?: string) =>
            (a === 'folk' && b === 'latinking') || (a === 'latinking' && b === 'folk');
          for (const q of people) {
            if (q.dead || !q.gang || q.act === 'fight' || q.act === 'hostile') continue;
            if (q.gangAggroUntil) {
              if (nowMs >= q.gangAggroUntil) {
                // cooldown over: peaceful again, player can go
                // back around them; only a new attack re-aggros
                q.gangAggroUntil = undefined; q.gangLastSeen = undefined;
                if ((gangAggroRef.current[q.gang] || 0) <= nowMs) delete gangAggroRef.current[q.gang];
              } else if (people.some((o2) => o2.gang === q.gang && !o2.dead && Math.hypot(o2.x - hero.x, o2.y - hero.y) <= GANG_SEE_PLAYER_M)) {
                aggroGang(q.gang); // player came back inside the minute
                continue;
              }
            }
            const rival = people.find((o2) => o2.gang && o2.gang !== q.gang && !gangAllied(q.gang, o2.gang) && !o2.dead && Math.hypot(o2.x - q.x, o2.y - q.y) < 60);
            if (rival) {
              // rival gangs fight TO THE DEATH: no timeout, no walk-off
              q.act = 'fight'; q.fightWith = rival; q.actUntil = nowMs + 999999999;
              rival.act = 'fight'; rival.fightWith = q; rival.actUntil = nowMs + 999999999;
              continue;
            }
            if (q.homeX === undefined) { q.homeX = q.x; q.homeY = q.y; }
            // leash: never wander into another neighborhood
            if (Math.hypot(q.x - q.homeX, q.y - (q.homeY ?? q.y)) > 85 && q.act !== 'fight') { q.act = 'walk'; q.tx = q.homeX; q.ty = q.homeY ?? q.y; continue; }
            if (q.act === 'stand' && nowMs >= q.actUntil) {
              q.paceDir = -(q.paceDir || 1);
              const gd = sidewalkDir(q.homeX, q.homeY ?? q.y);
              q.act = 'walk'; q.tx = q.homeX + gd[0] * q.paceDir * 14; q.ty = (q.homeY ?? q.y) + gd[1] * q.paceDir * 14;
            } else if (q.act === 'walk' && Math.hypot(q.tx - q.x, q.ty - q.y) < 2) {
              q.act = 'stand'; q.actUntil = nowMs + 2500 + (Math.abs(q.homeX * 7) % 3000);
              q.angle = Math.atan2(hero.y - q.y, hero.x - q.x);
            }
          }
          // dealers pace their corner, talk to passersby/player;
          // police who see a dealer talking come closer; still talking = fight
          for (const q of people) {
            if (q.dead) continue;
            if (q.dealer) {
              if (q.homeX === undefined) { q.homeX = q.x; q.homeY = q.y; q.paceDir = 1; }
              if (q.act === 'fight') continue;
              const nearPerson = people.find((o2) => o2 !== q && !o2.dead && !o2.officer && !o2.dealer && Math.hypot(o2.x - q.x, o2.y - q.y) < 7);
              const nearPlayer = Math.hypot(hero.x - q.x, hero.y - q.y) < 7 && !carRef.current.driving;
              if (q.act === 'talk' && nowMs >= q.actUntil) {
                if (nearPerson || nearPlayer) q.actUntil = nowMs + 3000;
                else { q.act = 'walk'; q.tx = q.homeX || q.x; q.ty = q.homeY || q.y; }
              }
              if ((nearPerson || nearPlayer) && q.act !== 'talk') {
                q.act = 'talk'; q.actUntil = nowMs + 120000;
                q.angle = Math.atan2((nearPlayer ? hero.y : nearPerson!.y) - q.y, (nearPlayer ? hero.x : nearPerson!.x) - q.x);
                if (nearPerson && nearPerson.act === 'walk') { nearPerson.act = 'talk'; nearPerson.actUntil = nowMs + 120000; nearPerson.angle = Math.atan2(q.y - nearPerson.y, q.x - nearPerson.x); }
              } else if (q.act === 'stand' || (q.act === 'walk' && Math.hypot(q.tx - q.x, q.ty - q.y) < 2)) {
                // pace back and forth on the corner
                q.paceDir = -(q.paceDir || 1);
                const dd2 = sidewalkDir(q.homeX || q.x, q.homeY || q.y);
                q.act = 'walk'; q.tx = (q.homeX || q.x) + dd2[0] * q.paceDir * 9; q.ty = (q.homeY || q.y) + dd2[1] * q.paceDir * 9;
              }
            }
            if (q.officer && q.act !== 'fight' && q.act !== 'chase') {
              // police viewpoint: sees in front cone, or close all around
              const canSee = (tx2: number, ty2: number) => {
                const dd = Math.hypot(tx2 - q.x, ty2 - q.y);
                if (dd < 12) return true;
                if (dd > 60) return false;
                let da = Math.atan2(ty2 - q.y, tx2 - q.x) - q.angle;
                while (da > Math.PI) da -= Math.PI * 2;
                while (da < -Math.PI) da += Math.PI * 2;
                return Math.abs(da) < Math.PI / 3;
              };
              const talkingDealer = people.find((o2) => o2.dealer && !o2.dead && o2.act === 'talk' && canSee(o2.x, o2.y));
              const seenCriminal = people.find((o2) => ((o2.criminal && ['mugChase','mugging','stealChase','drive'].includes(o2.act)) || (o2.gang && o2.act === 'fight')) && !o2.dead && canSee(o2.x, o2.y)
                && !people.some((o3) => o3 !== q && o3.officer && o3.act === 'chase' && o3.chaseTarget === o2));
              if (seenCriminal && !talkingDealer) { q.act = 'chase'; q.chaseUntil = nowMs + 30000; q.chaseTarget = seenCriminal; q.tx = seenCriminal.x; q.ty = seenCriminal.y; }
              if (talkingDealer) {
                const dd = Math.hypot(talkingDealer.x - q.x, talkingDealer.y - q.y);
                if (dd <= 4) {
                  // caught him still talking: fight
                  q.act = 'fight'; q.fightWith = talkingDealer; q.actUntil = nowMs + 30000; q.chasingDealer = false; q.speed = 2.1;
                  talkingDealer.act = 'fight'; talkingDealer.fightWith = q; talkingDealer.actUntil = nowMs + 30000;
                } else {
                  q.act = 'walk'; q.tx = talkingDealer.x; q.ty = talkingDealer.y;
                }
              }
            }
            if (q.act === 'fight') {
              const foe = q.fightWith as Person | undefined;
              if (!foe || foe.dead || (nowMs >= q.actUntil && !(q.gang && foe.gang && q.gang !== foe.gang))) { q.act = 'walk'; q.fightWith = undefined; q.chasingDealer = false; if (q.officer) q.speed = 2.1;
                if ((q.dealer || q.gang) && q.homeX !== undefined) { q.tx = q.homeX; q.ty = q.homeY ?? q.y; }
                else { const t2 = pickPoint(q.x, q.y); if (t2) { q.tx = t2[0]; q.ty = t2[1]; } } }
              else {
                const dx = foe.x - q.x, dy = foe.y - q.y; const d = Math.hypot(dx, dy) || 1;
                q.angle = Math.atan2(dy, dx);
                if (d > 2.6) { q.x += dx / d * 3.6 * dt; q.y += dy / d * 3.6 * dt; }
                else if (!q.lastHit || nowMs - q.lastHit > 700) {
                  q.lastHit = nowMs; foe.health -= foe.gang ? 1 : foe.officer ? 10 : (foe.dealer || foe.criminal) ? 12.5 : 12;
                  if (foe.health <= 0) { foe.dead = true; foe.act = 'dead'; foe.deadAt = nowMs; }
                }
              }
            }
          }
          // people live: walk to places, talk, stand, look
          const rowFor = (a: number) => { const s = Math.PI / 8;
            if (a > -s && a <= s) return 3; if (a > s && a <= 3 * s) return 6;
            if (a > 3 * s && a <= 5 * s) return 1; if (a > 5 * s && a <= 7 * s) return 7;
            if (a > 7 * s || a <= -7 * s) return 2; if (a > -7 * s && a <= -5 * s) return 5;
            if (a > -5 * s && a <= -3 * s) return 0; return 4; };
          for (let i = 0; i < people.length; i++) {
            const q = people[i];
            if (!q.dead) {
              if (q.act !== 'walk' && q.act !== 'stand' && q.act !== 'talk') { q.route = undefined; q.waitingLight = false; }

              if (q.act === 'mugChase' || q.act === 'stealChase') {
                const tgt: any = q.act === 'mugChase' ? q.mugTarget : q.stealCar;
                if (!tgt || tgt.dead || (q.act === 'stealChase' && tgt === carRef.current && carRef.current.driving) || nowMs >= q.actUntil) {
                  q.act = 'walk'; q.nextCrime = nowMs + 15000; const target = pickPoint(q.x, q.y); if (target) { q.tx = target[0]; q.ty = target[1]; }
                } else {
                  const dx = tgt.x - q.x, dy = tgt.y - q.y; const d = Math.hypot(dx, dy) || 1;
                  q.angle = Math.atan2(dy, dx);
                  if (d > 3) { q.x += dx / d * 4.6 * dt; q.y += dy / d * 4.6 * dt; }
                  else if (q.act === 'mugChase') {
                    q.act = 'mugging'; q.actUntil = nowMs + 3000;
                    tgt.act = 'cower'; tgt.actUntil = nowMs + 3500;
                  } else {
                    q.act = 'drive'; q.actUntil = nowMs + 25000;
                    if (tgt !== carRef.current) tgt.stolen = true;
                    const rp = roadPointNear(q.x, q.y, hero.x, hero.y, 30, 140);
                    if (rp) { q.tx = rp[0]; q.ty = rp[1]; }
                  }
                }
              } else if (q.act === 'mugging') {
                if (q.mugTarget) q.angle = Math.atan2(q.mugTarget.y - q.y, q.mugTarget.x - q.x);
                if (nowMs >= q.actUntil) {
                  if (q.mugTarget && !q.mugTarget.dead) { q.mugTarget.act = 'flee'; q.mugTarget.actUntil = nowMs + 4000; q.mugTarget.tx = q.mugTarget.x + (q.mugTarget.x - q.x) * 3; q.mugTarget.ty = q.mugTarget.y + (q.mugTarget.y - q.y) * 3; }
                  q.act = 'flee'; q.actUntil = nowMs + 12000; q.crimeMode = 'steal'; q.nextCrime = nowMs + 20000;
                  const fp = fleePoint(q, hero.x, hero.y); if (fp) { q.tx = fp[0]; q.ty = fp[1]; }
                }
              } else if (q.act === 'drive') {
                // stolen car drives road-point to road-point, not
                // straight through buildings/water
                const dx = q.tx - q.x, dy = q.ty - q.y; const d = Math.hypot(dx, dy) || 1;
                q.angle = Math.atan2(dy, dx);
                if (d < 4) {
                  const rp = roadPointNear(q.x, q.y, hero.x, hero.y, 35, 130);
                  if (rp) { q.tx = rp[0]; q.ty = rp[1]; }
                } else {
                  const step = Math.min(d, 17 * dt);
                  q.x += dx / d * step; q.y += dy / d * step;
                }
                if (q.stealCar) { q.stealCar.x = q.x; q.stealCar.y = q.y; q.stealCar.angle = q.angle; }
                if (nowMs >= q.actUntil) {
                  // abandon car ON the road, reachable, then flee on foot
                  const rp = roadPointNear(q.x, q.y, q.x, q.y, 0, 60);
                  if (rp && q.stealCar) { q.stealCar.x = rp[0]; q.stealCar.y = rp[1]; q.x = rp[0]; q.y = rp[1]; }
                  if (q.stealCar && q.stealCar !== carRef.current) q.stealCar.stolen = false;
                  q.stealCar = undefined; q.act = 'flee'; q.actUntil = nowMs + 12000; q.crimeMode = 'mug'; q.nextCrime = nowMs + 30000;
                  const fp = fleePoint(q, hero.x, hero.y); if (fp) { q.tx = fp[0]; q.ty = fp[1]; }
                }
              } else if (q.act === 'hostile' && q.gang) {
                // Whole set sees the player if ANY same-gang member
                // is within 70m, so far members still come running.
                const gangSeesPlayer = people.some((o2) => o2.gang === q.gang && !o2.dead && Math.hypot(o2.x - hero.x, o2.y - hero.y) <= GANG_SEE_PLAYER_M);
                if (gangSeesPlayer) {
                  // player still here: attack, cooldown clock reset
                  q.gangLastSeen = nowMs;
                  q.gangAggroUntil = nowMs + GANG_COOLDOWN_MS;
                  q.actUntil = q.gangAggroUntil;
                  gangAggroRef.current[q.gang] = q.gangAggroUntil;
                  const dx = hero.x - q.x, dy = hero.y - q.y; const d = Math.hypot(dx, dy) || 1;
                  q.angle = Math.atan2(dy, dx);
                  if (d > 3) { q.x += dx / d * 4.2 * dt; q.y += dy / d * 4.2 * dt; }
                } else if (nowMs >= (q.gangAggroUntil ?? q.actUntil)) {
                  // 1 minute gone since the player got away: gang
                  // stops, back to peaceful turf pacing. Player can
                  // come back around them; only a new attack re-aggros.
                  q.gangAggroUntil = undefined; q.gangLastSeen = undefined;
                  if ((gangAggroRef.current[q.gang] || 0) <= nowMs) delete gangAggroRef.current[q.gang];
                  q.act = 'walk';
                  if (q.homeX !== undefined) { q.tx = q.homeX; q.ty = q.homeY ?? q.y; }
                  else { const target = pickPoint(q.x, q.y); if (target) { q.tx = target[0]; q.ty = target[1]; } }
                } else {
                  // player got away, cooldown running: stop chasing,
                  // WALK back home on sidewalks/crosswalks like
                  // everyone else. Still hostile if the player comes
                  // back before the minute is up (gang loop re-aggros).
                  q.act = 'walk'; q.route = undefined;
                  if (q.homeX !== undefined) { q.tx = q.homeX; q.ty = q.homeY ?? q.y; }
                  else { const target = pickPoint(q.x, q.y); if (target) { q.tx = target[0]; q.ty = target[1]; } }
                }
              } else if (q.act === 'hostile') {
                const dx = hero.x - q.x, dy = hero.y - q.y; const d = Math.hypot(dx, dy) || 1;
                q.angle = Math.atan2(dy, dx);
                if (d > 3) { q.x += dx / d * 4.2 * dt; q.y += dy / d * 4.2 * dt; }
                if (nowMs >= q.actUntil) { q.act = 'walk'; const target = pickPoint(q.x, q.y); if (target) { q.tx = target[0]; q.ty = target[1]; } }
              } else if (q.act === 'cower') {
                if (nowMs >= q.actUntil) { q.act = 'flee'; q.actUntil = nowMs + 3000; q.tx = q.x + (q.x - hero.x) * 3; q.ty = q.y + (q.y - hero.y) * 3; }
              } else if (q.act === 'flee') {
                const dx = q.tx - q.x, dy = q.ty - q.y; const d = Math.hypot(dx, dy) || 1;
                q.angle = Math.atan2(dy, dx);
                const fleeSpd = q.bum ? 6.0 : 5.5;
                q.x += dx / d * fleeSpd * dt; q.y += dy / d * fleeSpd * dt;
                if ((q.bum || q.pro) && q.fleeFromCop && people.some((o2) => o2.officer && !o2.dead && Math.hypot(o2.x - q.x, o2.y - q.y) < 26)) q.actUntil = nowMs + 2000;
                if (q.criminal && Math.hypot(q.tx - q.x, q.ty - q.y) < 3) q.actUntil = Math.min(q.actUntil, nowMs);
                if (nowMs >= q.actUntil) { q.act = 'walk'; q.fleeFromCop = false;
                  // chased off, she comes back to her club/bar corner
                  if ((q.pro || q.gang) && q.homeX !== undefined) { q.tx = q.homeX; q.ty = q.homeY ?? q.y; }
                  else { const target = pickPoint(q.x, q.y); if (target) { q.tx = target[0]; q.ty = target[1]; } } }
              } else if (q.act === 'talk' || q.act === 'stand' || q.act === 'chase') {
                if (q.act !== 'chase' && nowMs >= q.actUntil && !q.dealer) {
                  q.act = 'walk';
                  if (q.pro && q.homeX !== undefined) { q.tx = q.homeX; q.ty = q.homeY ?? q.y; }
                  else { const target = pickPoint(q.x, q.y); if (target) { q.tx = target[0]; q.ty = target[1]; } }
                }
              } else {
                const dx = q.tx - q.x, dy = q.ty - q.y; const d = Math.hypot(dx, dy);
                // normal walking follows the sidewalk/crosswalk
                // route; running/chasing/fleeing/fighting acts above
                // stay direct and may cross anywhere
                let moveX = q.tx, moveY = q.ty, moveSpeed = q.speed, arrived = d < 2;
                if (q.act === 'walk' && !arrived) {
                  if (!q.route || Math.hypot(q.tx - (q.routeTx ?? q.tx), q.ty - (q.routeTy ?? q.ty)) > 15) planRoute(q);
                  while (q.route && (q.routeIdx ?? 0) < q.route.length && Math.hypot(q.route[q.routeIdx ?? 0].x - q.x, q.route[q.routeIdx ?? 0].y - q.y) < 2.2) {
                    q.routeFrom = q.route[q.routeIdx ?? 0]; q.routeIdx = (q.routeIdx ?? 0) + 1;
                  }
                  if (!q.route || (q.routeIdx ?? 0) >= q.route.length) {
                    if (q.routeFallback) arrived = true;
                    else q.route = undefined; // replan next frame from here
                  } else {
                    const wp = q.route[q.routeIdx ?? 0];
                    moveX = wp.x; moveY = wp.y;
                    if (wp.cross) {
                      moveSpeed = Math.max(q.speed, 3.0); // brisk across, clear the street
                      const entry = q.routeFrom || { x: q.x, y: q.y };
                      if (!pedLightGreen(wp.cross) && Math.hypot(q.x - entry.x, q.y - entry.y) < 3.5) {
                        // wait at the curb for the light to change;
                        // already in the crosswalk = keep going, clear it
                        q.waitingLight = true;
                        q.angle = Math.atan2(wp.y - q.y, wp.x - q.x);
                        moveSpeed = 0;
                      } else q.waitingLight = false;
                    } else q.waitingLight = false;
                  }
                }
                if (arrived) {
                  // arrived: do something
                  const nearOther = people.find((o2, j) => j !== i && !o2.dead && Math.hypot(o2.x - q.x, o2.y - q.y) < 8);
                  if ((q.personality === 'friendly' || q.personality === 'curious') && nearOther) {
                    q.act = 'talk'; q.actUntil = nowMs + 4000; q.angle = Math.atan2(nearOther.y - q.y, nearOther.x - q.x);
                    if (nearOther.act === 'walk') { nearOther.act = 'talk'; nearOther.actUntil = nowMs + 4000; nearOther.angle = Math.atan2(q.y - nearOther.y, q.x - nearOther.x); }
                  } else if (q.gang) {
                    q.act = 'stand'; q.actUntil = nowMs + 2500;
                  } else if (q.dealer) {
                    q.act = 'stand'; q.actUntil = nowMs + 1200000;
                  } else if (q.pro && q.homeX !== undefined) {
                    // pace her corner by the club/bar, back and forth
                    q.paceDir = -(q.paceDir || 1);
                    const pd = sidewalkDir(q.homeX, q.homeY ?? q.y);
                    q.tx = q.homeX + pd[0] * q.paceDir * 9; q.ty = (q.homeY ?? q.y) + pd[1] * q.paceDir * 9;
                  } else if (q.personality === 'lazy' || q.personality === 'curious') {
                    q.act = 'stand'; q.actUntil = nowMs + 3500;
                  } else {
                    const target = pickPoint(q.x, q.y);
                    if (target) { q.tx = target[0]; q.ty = target[1]; }
                  }
                } else if (moveSpeed > 0) {
                  const mdx = moveX - q.x, mdy = moveY - q.y; const md = Math.hypot(mdx, mdy) || 1;
                  q.angle = Math.atan2(mdy, mdx);
                  const step = Math.min(md, moveSpeed * dt);
                  q.x += mdx / md * step; q.y += mdy / md * step;
                  // shy steps away from the player, never into the street
                  if (q.personality === 'shy' && Math.hypot(q.x - hero.x, q.y - hero.y) < 6) {
                    const nx2 = q.x + (q.x - hero.x) * dt * 0.8, ny2 = q.y + (q.y - hero.y) * dt * 0.8;
                    if (!inAsphalt(nx2, ny2)) { q.x = nx2; q.y = ny2; }
                  }
                }
              }
            }
            if (q.onFire && q.fireAt && nowMs - q.fireAt > 90000) { q.onFire = false; q.smoking = true; }
            const img = images.get(q.officer ? 'officer-sheet' : q.kind === 13 ? 'dealer-sheet' : q.kind === 14 ? 'dealer2-sheet' : q.kind === 23 ? 'crim1-sheet' : q.kind === 24 ? 'crim2-sheet' : q.kind >= 25 && q.kind <= 27 ? `blood-${q.kind - 24}-sheet` : q.kind >= 28 && q.kind <= 30 ? `crip-${q.kind - 27}-sheet` : q.kind >= 31 && q.kind <= 33 ? `folk-${q.kind - 30}-sheet` : q.kind >= 34 && q.kind <= 36 ? `vice-${q.kind - 33}-sheet` : q.kind >= 19 ? `pro${q.kind - 18}-sheet` : q.kind >= 15 ? `bum${q.kind - 14}-sheet` : `civ${q.kind}-sheet`);
            if (!img || !img.complete) continue;
            if (q.act === 'drive') continue; // inside the stolen car
            const [sx, sy] = toScreen(q.x, q.y);
            const size = 4.4 * pxPerM;
            if (sx < -60 || sy < -60 || sx > w + 60 || sy > h + 60) continue;
            ctx.fillStyle = 'rgba(0,0,0,0.35)';
            ctx.beginPath(); ctx.ellipse(sx, sy + size * 0.32, size * 0.3, size * 0.13, 0, 0, Math.PI * 2); ctx.fill();
            const row = rowFor(q.angle);
            const punchingBack = (q.act === 'hostile' && Math.hypot(q.x - hero.x, q.y - hero.y) <= 3.5) || q.act === 'fight' || q.act === 'mugging';
            const frame = punchingBack ? 4 + (Math.floor(nowMs / 180) % 4) : q.waitingLight ? 0 : q.dead || (q.act !== 'walk' && q.act !== 'flee' && q.act !== 'hostile' && q.act !== 'mugChase' && q.act !== 'stealChase') ? 0 : Math.floor(nowMs / 150 + i * 2) % 4;
            if (q.dead && q.onFire) {
              for (let fi = 0; fi < 4; fi++) {
                ctx.fillStyle = fi % 2 ? 'rgba(255,140,0,0.9)' : 'rgba(255,60,0,0.92)';
                ctx.beginPath();
                ctx.ellipse(sx + Math.sin(fi * 2.1 + nowMs / 220) * size * 0.18, sy - size * (0.15 + fi * 0.12), size * 0.16, size * 0.26, 0, 0, Math.PI * 2);
                ctx.fill();
              }
            }
            if (q.dead && q.smoking) {
              ctx.fillStyle = 'rgba(70,70,70,0.55)';
              ctx.beginPath(); ctx.ellipse(sx, sy - size * 0.45, size * 0.34, size * 0.22, 0, 0, Math.PI * 2); ctx.fill();
            }
            if (q.dead) {
              ctx.save(); ctx.translate(sx, sy); ctx.rotate(Math.PI / 2);
              ctx.drawImage(img, 0, row * 128, 128, 128, -size / 2, -size / 2, size, size);
              ctx.restore();
            } else {
              ctx.drawImage(img, frame * 128, row * 128, 128, 128, sx - size / 2, sy - size / 2, size, size);
            }
            if ((q.act === 'talk' || q.act === 'panhandle' || q.act === 'solicit' || q.act === 'mugging') && !q.dead) {
              ctx.fillStyle = 'rgba(255,255,255,0.92)';
              ctx.beginPath(); ctx.ellipse(sx + size * 0.32, sy - size * 0.52, size * 0.30, size * 0.20, 0, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = '#222'; ctx.font = `bold ${Math.max(9, size * 0.28)}px sans-serif`; ctx.textAlign = 'center';
              ctx.fillText(q.act === 'panhandle' || q.act === 'mugging' ? '$' : '...', sx + size * 0.32, sy - size * 0.42);
            }
          }
          // draw ambulance + medic
          const amb2 = ambulanceRef.current as typeof amb;
          if (amb2) {
            const ambImg = images.get('ambulance');
            if (ambImg && ambImg.complete) {
              const [ax, ay] = toScreen(amb2.x, amb2.y);
              const ambLen = 11 * pxPerM;
              const ang = Math.atan2(amb2.target.y - amb2.y, amb2.target.x - amb2.x);
              ctx.save(); ctx.translate(ax, ay); ctx.rotate(-ang + Math.PI / 2);
              ctx.drawImage(ambImg, -ambLen / 2, -ambLen / 2, ambLen, ambLen);
              ctx.restore();
              // flashing lights
              ctx.fillStyle = Math.floor(nowMs / 250) % 2 ? 'rgba(255,40,40,0.85)' : 'rgba(40,80,255,0.85)';
              ctx.beginPath(); ctx.arc(ax, ay - ambLen * 0.28, Math.max(3, ambLen * 0.07), 0, Math.PI * 2); ctx.fill();
            }
            if (amb2.stage === 'medic-out' || amb2.stage === 'revive' || amb2.stage === 'medic-back') {
              const medicImg = images.get('medic-sheet');
              if (medicImg && medicImg.complete) {
                const [mx2, my2] = toScreen(amb2.medicX, amb2.medicY);
                const size = 4.4 * pxPerM;
                const row = rowFor(Math.atan2(amb2.target.y - amb2.medicY, amb2.target.x - amb2.medicX));
                const frame = amb2.stage === 'revive' ? 0 : Math.floor(nowMs / 150) % 4;
                ctx.drawImage(medicImg, frame * 128, row * 128, 128, 128, mx2 - size / 2, my2 - size / 2, size, size);
              }
            }
          }
        }
        // designed 24/7 gas station at every solo gas station in the world
        const gasImg = images.get('gas-station-247');
        if (gasImg && gasImg.complete) {
          for (const g of gasRef.current) {
            const [sx, sy] = toScreen(g.x, g.y);
            const size = 32 * pxPerM;
            if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
            // face the nearest street
            let bestD = Infinity;
            let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
            for (const line of roadsRef.current) {
              for (let i = 0; i < line.length - 1; i++) {
                const [x1, y1] = line[i];
                const [x2, y2] = line[i + 1];
                const dx = x2 - x1; const dy = y2 - y1;
                const len2 = dx * dx + dy * dy || 1;
                const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
                const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
                if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
              }
          }
          ctx.save();
          ctx.translate(sx, sy);
          const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(gasImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }
      // Whack Donalds on every McDonald's in the world
      const whackImg = images.get('whack-donalds');
      if (whackImg && whackImg.complete) {
        for (const g of whackRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = 34 * pxPerM;
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          let nearX = g.x; let nearY = g.y - 1;
          if ((g as any)._rot === undefined) {
  let bestD = Infinity; let roadAngle = 0;
            for (const line of roadsRef.current) {
              for (let i = 0; i < line.length - 1; i++) {
                const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
                const dx = x2 - x1; const dy = y2 - y1;
                const len2 = dx * dx + dy * dy || 1;
                const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
                const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
                if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
              }
          }
          }
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(whackImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Burger Queen on every Burger King in the world
      const burgerImg = images.get('burger-queen');
      if (burgerImg && burgerImg.complete) {
        for (const g of burgerRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = 34 * pxPerM;
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          let nearX = g.x; let nearY = g.y - 1;
          if ((g as any)._rot === undefined) {
  let bestD = Infinity; let roadAngle = 0;
            for (const line of roadsRef.current) {
              for (let i = 0; i < line.length - 1; i++) {
                const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
                const dx = x2 - x1; const dy = y2 - y1;
                const len2 = dx * dx + dy * dy || 1;
                const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
                const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
                if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
              }
          }
          }
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(burgerImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Taco Hell on every Taco Bell in the world
      const tacoImg = images.get('taco-hell');
      if (tacoImg && tacoImg.complete) {
        for (const g of tacoRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = 34 * pxPerM;
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          let nearX = g.x; let nearY = g.y - 1;
          if ((g as any)._rot === undefined) {
  let bestD = Infinity; let roadAngle = 0;
            for (const line of roadsRef.current) {
              for (let i = 0; i < line.length - 1; i++) {
                const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
                const dx = x2 - x1; const dy = y2 - y1;
                const len2 = dx * dx + dy * dy || 1;
                const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
                const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
                if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
              }
          }
          }
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(tacoImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Dizzy's on every Wendy's in the world
      const dizzyImg = images.get('dizzys');
      if (dizzyImg && dizzyImg.complete) {
        for (const g of dizzyRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = 34 * pxPerM;
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          let nearX = g.x; let nearY = g.y - 1;
          if ((g as any)._rot === undefined) {
  let bestD = Infinity; let roadAngle = 0;
            for (const line of roadsRef.current) {
              for (let i = 0; i < line.length - 1; i++) {
                const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
                const dx = x2 - x1; const dy = y2 - y1;
                const len2 = dx * dx + dy * dy || 1;
                const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
                const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
                if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
              }
          }
          }
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(dizzyImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Pizza Face on every pizza restaurant in the world
      const pizzaImg = images.get('pizza-face');
      if (pizzaImg && pizzaImg.complete) {
        for (const g of pizzaRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = 34 * pxPerM;
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          let nearX = g.x; let nearY = g.y - 1;
          if ((g as any)._rot === undefined) {
  let bestD = Infinity; let roadAngle = 0;
            for (const line of roadsRef.current) {
              for (let i = 0; i < line.length - 1; i++) {
                const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
                const dx = x2 - x1; const dy = y2 - y1;
                const len2 = dx * dx + dy * dy || 1;
                const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
                const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
                if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
              }
          }
          }
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(pizzaImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // CFK on every KFC in the world
      const cfkImg = images.get('cfk');
      if (cfkImg && cfkImg.complete) {
        for (const g of cfkRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = 34 * pxPerM;
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          let nearX = g.x; let nearY = g.y - 1;
          if ((g as any)._rot === undefined) {
  let bestD = Infinity; let roadAngle = 0;
            for (const line of roadsRef.current) {
              for (let i = 0; i < line.length - 1; i++) {
                const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
                const dx = x2 - x1; const dy = y2 - y1;
                const len2 = dx * dx + dy * dy || 1;
                const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
                const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
                if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
              }
          }
          }
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(cfkImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Diner on every restaurant left in the world
      const dinerImg = images.get('diner');
      if (dinerImg && dinerImg.complete) {
        for (const g of dinerRef.current) {
          const size = 34 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(dinerImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Gas & Eat on every gas station with a restaurant
      const gasEatImg = images.get('gas-eat');
      if (gasEatImg && gasEatImg.complete) {
        for (const g of gasEatRef.current) {
          const size = 34 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(gasEatImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Police Station on every police station
      const policeImg = images.get('police');
      if (policeImg && policeImg.complete) {
        for (const g of policeRef.current) {
          const size = 34 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(policeImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Prison on every prison
      const prisonImg = images.get('prison');
      if (prisonImg && prisonImg.complete) {
        for (const g of prisonRef.current) {
          const size = Math.max(42 * pxPerM, 48);
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(prisonImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Hospital on every hospital
      const hospitalImg = images.get('hospital');
      if (hospitalImg && hospitalImg.complete) {
        for (const g of hospitalRef.current) {
          const size = 46 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(hospitalImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Fire Station on every fire station
      const fireImg = images.get('fire-station');
      if (fireImg && fireImg.complete) {
        for (const g of fireRef.current) {
          const size = 36 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(fireImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Grocery on every grocery store
      const groceryImg = images.get('grocery');
      if (groceryImg && groceryImg.complete) {
        for (const g of groceryRef.current) {
          const size = Math.max(80 * pxPerM, 90);
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(groceryImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Pharmacy on every pharmacy
      const pharmacyImg = images.get('pharmacy');
      if (pharmacyImg && pharmacyImg.complete) {
        for (const g of pharmacyRef.current) {
          const size = 36 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(pharmacyImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Car Lot on every car lot
      const carLotImg = images.get('car-lot');
      if (carLotImg && carLotImg.complete) {
        for (const g of carLotRef.current) {
          const size = 46 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(carLotImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Mall on every mall, biggest building
      const mallImg = images.get('mall');
      if (mallImg && mallImg.complete) {
        for (const g of mallRef.current) {
          const size = 46 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(mallImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Motel on every motel
      const motelImg = images.get('motel');
      if (motelImg && motelImg.complete) {
        for (const g of motelRef.current) {
          const size = 34 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(motelImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Hotel on every hotel
      const hotelImg = images.get('hotel');
      if (hotelImg && hotelImg.complete) {
        for (const g of hotelRef.current) {
          const size = 34 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(hotelImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Bar on every bar and pub
      const barImg = images.get('bar');
      if (barImg && barImg.complete) {
        for (const g of barRef.current) {
          const size = 34 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(barImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Club on every club and strip club
      const clubImg = images.get('club');
      if (clubImg && clubImg.complete) {
        for (const g of clubRef.current) {
          const size = 34 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(clubImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Airport on every airport, biggest
      const airportImg = images.get('airport');
      if (airportImg && airportImg.complete) {
        for (const g of airportRef.current) {
          const size = Math.max(80 * pxPerM, 90);
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(airportImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // School on every school, no college/university
      const schoolImg = images.get('school');
      if (schoolImg && schoolImg.complete) {
        for (const g of schoolRef.current) {
          const size = 46 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(schoolImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // College on every college and university
      const collegeImg = images.get('college');
      if (collegeImg && collegeImg.complete) {
        for (const g of collegeRef.current) {
          const size = Math.max(80 * pxPerM, 90);
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(collegeImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      const busStopImg = images.get('bus-stop');
      if (busStopImg && busStopImg.complete && !undergroundRef.current) {
        for (const g of busStopRef.current) {
          const size = Math.max(24 * pxPerM, 34);
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
          ctx.drawImage(busStopImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }
      const localBusImg = images.get('local-bus');
      if (localBusImg && localBusImg.complete && !undergroundRef.current) {
        const o = originRef.current;
        const inNA = o.lng >= -170 && o.lng <= -50 && o.lat >= 7 && o.lat <= 72;
        if (!inNA) {
          const cache: Map<string, Array<Array<[number, number]>>> = ((window as any).__busRoutes ??= new Map());
          const key = `${o.lat.toFixed(2)},${o.lng.toFixed(2)}`;
          if (!cache.has(key)) {
            cache.set(key, []);
            const q = `[out:json][timeout:25];relation["route"="bus"](around:6000,${o.lat},${o.lng});out geom;`;
            fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })
              .then((r) => r.json()).then((j) => {
                const routes: Array<Array<[number, number]>> = [];
                for (const el of (j?.elements ?? []).slice(0, 24)) {
                  const pts: Array<[number, number]> = [];
                  for (const m of el.members ?? []) {
                    if (m.type !== 'way' || !Array.isArray(m.geometry)) continue;
                    for (const c of m.geometry) pts.push([c.lon, c.lat]);
                  }
                  if (pts.length > 4) routes.push(pts);
                }
                cache.set(key, routes);
              }).catch(() => {});
          }
          const routes = cache.get(key) ?? [];
          routes.forEach((coords, ri) => {
            const pts = coords.map(([lng, lat]) => [(lng - o.lng) * 111320 * Math.cos((o.lat * Math.PI) / 180), (lat - o.lat) * 110540] as [number, number]);
            let total = 0; const cum = [0];
            for (let s = 1; s < pts.length; s++) { total += Math.hypot(pts[s][0] - pts[s-1][0], pts[s][1] - pts[s-1][1]); cum.push(total); }
            if (total < 50) return;
            const speed = 18;
            const dist = ((Date.now() / 1000) * speed + ri * 700) % total;
            let seg = 1; while (seg < cum.length - 1 && cum[seg] < dist) seg++;
            const segLen = Math.max(1, cum[seg] - cum[seg-1]);
            const f = Math.max(0, Math.min(1, (dist - cum[seg-1]) / segLen));
            const px = pts[seg-1][0] + (pts[seg][0] - pts[seg-1][0]) * f;
            const py = pts[seg-1][1] + (pts[seg][1] - pts[seg-1][1]) * f;
            const ang = Math.atan2(pts[seg][1] - pts[seg-1][1], pts[seg][0] - pts[seg-1][0]);
            const [sx, sy] = toScreen(px, py);
            const size = Math.max(30 * pxPerM, 42);
            if (sx < -size || sy < -size || sx > w + size || sy > h + size) return;
            ctx.save(); ctx.translate(sx, sy); ctx.rotate(-ang + Math.PI / 2);
            ctx.drawImage(localBusImg, -size / 2, -size / 2, size, size);
            ctx.restore();
            vehiclesRef.current.push({ x: px, y: py });
          });
        }
      }
      const dockImg = images.get('boat-dock');
      if (dockImg && dockImg.complete && !undergroundRef.current) {
        for (const g of marinaRef.current) {
          const size = Math.max(44 * pxPerM, 56);
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
          ctx.drawImage(dockImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }
      const cruiseImg = images.get('cruise-ship');
      if (cruiseImg && cruiseImg.complete && !undergroundRef.current) {
        const o = originRef.current;
        // real cruise ports, ocean only: offshore water waypoints, ship sails
        // port to port then back the same water route (never straight over land)
        const routes: Array<Array<[number, number]>> = [
          [[25.77,-80.16],[24.55,-81.78],[23.13,-82.36],[22.60,-84.90],[21.16,-86.85],[20.51,-86.95]], // Miami Key West Havana Cancun Cozumel
          [[25.77,-80.16],[26.05,-79.45],[25.04,-77.35],[24.70,-77.80]], // Miami Nassau
          [[29.30,-94.80],[27.50,-90.00],[24.50,-87.50],[22.00,-86.90],[20.51,-86.95]], // Galveston Cozumel
          [[34.05,-118.27],[32.72,-117.17],[30.50,-116.50],[26.00,-114.00],[22.89,-109.91]], // LA San Diego Cabo, offshore Baja
          [[40.70,-74.02],[38.50,-73.50],[32.32,-64.76]], // New York Bermuda
          [[47.61,-122.34],[48.35,-124.70],[49.50,-127.00],[52.00,-130.50],[54.80,-133.00],[56.16,-131.65],[57.50,-134.80],[58.30,-134.42]], // Seattle Ketchikan Juneau, offshore then channels
          [[41.38,2.17],[43.30,5.37],[44.41,8.93],[42.80,10.20],[42.10,11.80],[40.85,14.27]], // Barcelona Marseille Genoa Civitavecchia Naples
          [[37.94,23.65],[37.45,25.33],[36.39,25.46],[35.34,25.18]], // Athens Mykonos Santorini Crete
          [[-33.86,151.35],[-30.00,153.80],[-27.38,153.17],[-23.50,151.50],[-20.27,148.72],[-19.00,146.80],[-16.92,145.78]], // Sydney Brisbane Airlie Cairns, offshore
          [[1.26,103.82],[1.15,103.45],[1.90,102.05],[2.70,101.25],[3.00,101.38],[5.41,100.33],[6.35,99.85]], // Singapore Port Klang Penang Langkawi, Malacca Strait
        ];
        routes.forEach((route, ri) => { for (let ship = 0; ship < 3; ship++) {
          const pts = route.map(([lat, lng]) => [(lng - o.lng) * 111320 * Math.cos((o.lat * Math.PI) / 180), (lat - o.lat) * 110540] as [number, number]);
          // legs there and back along the same water route, 20s stop at each port
          const legs: Array<[number, number]> = [];
          for (let s = 0; s < pts.length - 1; s++) legs.push([s, s + 1]);
          for (let s = pts.length - 1; s > 0; s--) legs.push([s, s - 1]);
          const speed = 400;
          const legLen = legs.map(([a, b]) => Math.hypot(pts[b][0] - pts[a][0], pts[b][1] - pts[a][1]));
          const cycle = legs.reduce((sum, _l, i) => sum + 20 + legLen[i] / speed, 0);
          let t = ((Date.now() / 1000) + ri * 97 + ship * (cycle / 3)) % cycle;
          let px = pts[0][0], py = pts[0][1], ang = 0;
          for (let i = 0; i < legs.length; i++) {
            const [a, b] = legs[i];
            const sailT = legLen[i] / speed;
            ang = Math.atan2(pts[b][1] - pts[a][1], pts[b][0] - pts[a][0]);
            if (t < 20) { px = pts[a][0]; py = pts[a][1]; break; }
            t -= 20;
            if (t < sailT) { const f = (t * speed) / Math.max(1, legLen[i]); px = pts[a][0] + (pts[b][0] - pts[a][0]) * f; py = pts[a][1] + (pts[b][1] - pts[a][1]) * f; break; }
            t -= sailT; px = pts[b][0]; py = pts[b][1];
          }
          const [sx, sy] = toScreen(px, py);
          const size = Math.max(90 * pxPerM, 110);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) return;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(-ang + Math.PI / 2);
          ctx.drawImage(cruiseImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          vehiclesRef.current.push({ x: px, y: py });
        } });
      }
      const militaryImg = images.get('military-base');
      if (militaryImg && militaryImg.complete && !undergroundRef.current) {
        for (const g of militaryRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -160 || sy < -160 || sx > w + 160 || sy > h + 160) continue;
          const size = Math.max(72 * pxPerM, 90);
          ctx.save(); ctx.translate(sx, sy); ctx.drawImage(militaryImg, -size/2, -size/2, size, size); ctx.restore();
        }
      }
      const churchImg = images.get('church');
      if (churchImg && churchImg.complete && !undergroundRef.current) {
        for (const g of churchRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -120 || sy < -120 || sx > w + 120 || sy > h + 120) continue;
          const size = Math.max(40 * pxPerM, 52);
          ctx.save(); ctx.translate(sx, sy); ctx.drawImage(churchImg, -size/2, -size/2, size, size); ctx.restore();
        }
      }
      const theaterImg = images.get('movie-theater');
      if (theaterImg && theaterImg.complete && !undergroundRef.current) {
        for (const g of theaterRef.current) {
          const nearMall = mallRef.current.some((m) => Math.hypot(m.x - g.x, m.y - g.y) < 120);
          const [sx, sy] = toScreen(g.x, nearMall ? g.y - 70 : g.y);
          if (sx < -120 || sy < -120 || sx > w + 120 || sy > h + 120) continue;
          const size = Math.max(44 * pxPerM, 58);
          ctx.save(); ctx.translate(sx, sy); ctx.drawImage(theaterImg, -size/2, -size/2, size, size); ctx.restore();
        }
      }
      const zooImg = images.get('zoo');
      if (zooImg && zooImg.complete && !undergroundRef.current) {
        for (const g of zooRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -160 || sy < -160 || sx > w + 160 || sy > h + 160) continue;
          const size = Math.max(64 * pxPerM, 82);
          ctx.save(); ctx.translate(sx, sy); ctx.drawImage(zooImg, -size/2, -size/2, size, size); ctx.restore();
        }
      }
      const autoImg = images.get('auto-shop');
      if (autoImg && autoImg.complete && !undergroundRef.current) {
        for (const g of autoRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -120 || sy < -120 || sx > w + 120 || sy > h + 120) continue;
          const size = Math.max(44 * pxPerM, 58);
          ctx.save(); ctx.translate(sx, sy); ctx.drawImage(autoImg, -size/2, -size/2, size, size); ctx.restore();
        }
      }
      const postImg = images.get('post-office');
      if (postImg && postImg.complete && !undergroundRef.current) {
        for (const g of postRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -120 || sy < -120 || sx > w + 120 || sy > h + 120) continue;
          const size = Math.max(44 * pxPerM, 58);
          ctx.save(); ctx.translate(sx, sy); ctx.drawImage(postImg, -size/2, -size/2, size, size); ctx.restore();
        }
      }
      const courtImg = images.get('courthouse');
      if (courtImg && courtImg.complete && !undergroundRef.current) {
        for (const g of courtRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -140 || sy < -140 || sx > w + 140 || sy > h + 140) continue;
          const size = Math.max(52 * pxPerM, 66);
          ctx.save(); ctx.translate(sx, sy); ctx.drawImage(courtImg, -size/2, -size/2, size, size); ctx.restore();
        }
      }
      const farmImg = images.get('farm');
      if (farmImg && farmImg.complete && !undergroundRef.current) {
        for (const g of farmRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -160 || sy < -160 || sx > w + 160 || sy > h + 160) continue;
          const size = Math.max(64 * pxPerM, 82);
          ctx.save(); ctx.translate(sx, sy); ctx.drawImage(farmImg, -size/2, -size/2, size, size); ctx.restore();
        }
      }
      const wareImg = images.get('warehouse');
      if (wareImg && wareImg.complete && !undergroundRef.current) {
        for (const g of wareRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -140 || sy < -140 || sx > w + 140 || sy > h + 140) continue;
          const size = Math.max(52 * pxPerM, 66);
          ctx.save(); ctx.translate(sx, sy); ctx.drawImage(wareImg, -size/2, -size/2, size, size); ctx.restore();
        }
      }
      const lighthouseImg = images.get('lighthouse');
      if (lighthouseImg && lighthouseImg.complete && !undergroundRef.current) {
        for (const g of lightRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -120 || sy < -120 || sx > w + 120 || sy > h + 120) continue;
          const size = Math.max(40 * pxPerM, 54);
          ctx.save(); ctx.translate(sx, sy); ctx.drawImage(lighthouseImg, -size/2, -size/2, size, size); ctx.restore();
        }
      }
      const hockeyImg = images.get('hockey-arena');
      if (hockeyImg && hockeyImg.complete && !undergroundRef.current) {
        for (const g of hockeyRef.current) {
          const size = Math.max(52 * pxPerM, 64);
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
          ctx.drawImage(hockeyImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }
      const planeImg = images.get('plane');
      if (planeImg && planeImg.complete && !undergroundRef.current) {
        const AIRPORTS: Record<string, [number, number]> = {
          DTW: [42.2162, -83.3554], ORD: [41.9742, -87.9073], ATL: [33.6407, -84.4277],
          JFK: [40.6413, -73.7781], LAX: [33.9416, -118.4085], DFW: [32.8998, -97.0403],
          DEN: [39.8561, -104.6737], MIA: [25.7959, -80.2870], SEA: [47.4502, -122.3088],
          SFO: [37.6213, -122.3790], LAS: [36.0840, -115.1537], PHX: [33.4373, -112.0078],
          IAH: [29.9902, -95.3368], BOS: [42.3656, -71.0096], MSP: [44.8848, -93.2223],
          CLT: [35.2144, -80.9473], BNA: [36.1245, -86.6782], SLC: [40.7899, -111.9791],
          YYZ: [43.6777, -79.6248], LHR: [51.4700, -0.4543], CDG: [49.0097, 2.5479],
          HND: [35.5494, 139.7798], SYD: [-33.9399, 151.1753], DXB: [25.2532, 55.3657],
        };
        const ROUTES: [string, string][] = [
          ['DTW','ORD'],['DTW','ATL'],['DTW','JFK'],['DTW','LAX'],['DTW','DFW'],['DTW','YYZ'],
          ['ORD','LAX'],['ORD','JFK'],['ORD','ATL'],['ORD','DEN'],['ATL','MIA'],['ATL','DFW'],
          ['JFK','LAX'],['JFK','MIA'],['JFK','LHR'],['LAX','SFO'],['LAX','LAS'],['LAX','HND'],
          ['DFW','DEN'],['DFW','PHX'],['DEN','SEA'],['DEN','SLC'],['MIA','ATL'],['BOS','JFK'],
          ['MSP','ORD'],['CLT','ATL'],['BNA','ATL'],['IAH','DFW'],['LHR','CDG'],['LHR','DXB'],
          ['HND','SYD'],['SFO','SEA'],['PHX','LAS'],['YYZ','JFK'],
        ];
        const o = originRef.current;
        const toWorld = (lat: number, lng: number): [number, number] => [
          (lng - o.lng) * 111320 * Math.cos((o.lat * Math.PI) / 180),
          (lat - o.lat) * 110540,
        ];
        ROUTES.forEach(([a, b], ri) => {
          const [ax, ay] = toWorld(...AIRPORTS[a]);
          const [bx, by] = toWorld(...AIRPORTS[b]);
          const distM = Math.hypot(bx - ax, by - ay);
          const speed = 900; // m/s game speed so flights finish
          const flyT = distM / speed;
          const cycle = flyT * 2 + 40;
          const t = ((Date.now() / 1000) + ri * 37) % cycle;
          let px = ax, py = ay, alt = 0, ang = 0;
          if (t < 20) { px = ax; py = ay; ang = Math.atan2(by - ay, bx - ax); }
          else if (t < 20 + flyT) {
            const f = (t - 20) / flyT;
            px = ax + (bx - ax) * f; py = ay + (by - ay) * f;
            alt = Math.sin(Math.min(1, f * 4) * Math.PI / 2) * (f > 0.85 ? (1 - f) / 0.15 : 1);
            ang = Math.atan2(by - ay, bx - ax);
          } else if (t < 40 + flyT) { px = bx; py = by; ang = Math.atan2(ay - by, ax - bx); }
          else {
            const f = (t - 40 - flyT) / flyT;
            px = bx + (ax - bx) * f; py = by + (ay - by) * f;
            alt = Math.sin(Math.min(1, f * 4) * Math.PI / 2) * (f > 0.85 ? (1 - f) / 0.15 : 1);
            ang = Math.atan2(ay - by, ax - bx);
          }
          const [sx, sy] = toScreen(px, py);
          const size = Math.max((46 + alt * 30) * pxPerM, 54);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) return;
          ctx.save(); ctx.translate(sx, sy - alt * 34); ctx.rotate(-ang + Math.PI / 2);
          ctx.drawImage(planeImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        });
      }
      const funParkImg = images.get('amusement-park');
      if (funParkImg && funParkImg.complete && !undergroundRef.current) {
        for (const g of funParkRef.current) {
          const size = Math.max(76 * pxPerM, 96);
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
          ctx.drawImage(funParkImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }
      const ballparkImg = images.get('baseball-stadium');
      if (ballparkImg && ballparkImg.complete && !undergroundRef.current) {
        for (const g of ballparkRef.current) {
          const size = Math.max(60 * pxPerM, 76);
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
          ctx.drawImage(ballparkImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }
      const arenaImg = images.get('basketball-arena');
      if (arenaImg && arenaImg.complete && !undergroundRef.current) {
        for (const g of arenaRef.current) {
          const size = Math.max(52 * pxPerM, 64);
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
          ctx.drawImage(arenaImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }
      // Soccer stadium outside North America
      const soccerImg = images.get('soccer-stadium');
      if (soccerImg && soccerImg.complete && !undergroundRef.current) {
        for (const g of soccerRef.current) {
          const size = Math.max(56 * pxPerM, 70);
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
          ctx.drawImage(soccerImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }
      // Stadium on every stadium, biggest
      const stadiumImg = images.get('stadium');
      if (stadiumImg && stadiumImg.complete) {
        for (const g of stadiumRef.current) {
          const size = 46 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(stadiumImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Library on every library
      const libraryImg = images.get('library');
      if (libraryImg && libraryImg.complete) {
        for (const g of libraryRef.current) {
          const size = 46 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(libraryImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Dollar Store on every dollar store
      const dollarImg = images.get('dollar-store');
      if (dollarImg && dollarImg.complete) {
        for (const g of dollarRef.current) {
          const size = 32 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(dollarImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Casino on every casino in the world
      const casinoImg = images.get('casino');
      if (casinoImg && casinoImg.complete && !undergroundRef.current) {
        for (const g of casinoRef.current) {
          const size = Math.max(44 * pxPerM, 60);
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
          ctx.drawImage(casinoImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }
      // Bank on every bank
      const bankImg = images.get('bank');
      if (bankImg && bankImg.complete) {
        for (const g of bankRef.current) {
          const size = 34 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of roadsRef.current) {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1;
              const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((g.x - x1) * dx + (g.y - y1) * dy) / len2));
              const d = Math.hypot(g.x - (x1 + dx * tt), g.y - (y1 + dy * tt));
              if (d < bestD) { bestD = d; roadAngle = Math.atan2(dy, dx); nearX = x1 + dx * tt; nearY = y1 + dy * tt; }
            }
          }
          const gx = g.x; const gy = g.y;
          const [sx, sy] = toScreen(gx, gy);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          ctx.drawImage(bankImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.fillStyle = '#ffffff';
        }
      }
      // Railroad building on every railroad station
      const railroadImg = images.get('railroad');
      if (railroadImg && railroadImg.complete) {
        for (const g of railroadRef.current) {
          const size = 46 * pxPerM;
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
          ctx.drawImage(railroadImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }
      // Subway entrance on every subway station in the world
      const subwayImg = images.get('subway');
      if (!undergroundRef.current) {
        for (const g of subwayRef.current) {
          const size = Math.max(24 * pxPerM, 44);
          const [sx, sy] = toScreen(g.x, g.y);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
          if (subwayImg && subwayImg.complete && subwayImg.naturalWidth > 0) ctx.drawImage(subwayImg, -size / 2, -size / 2, size, size); else { ctx.fillStyle = '#0a7a3c'; ctx.beginPath(); ctx.arc(0, 0, size / 2, 0, Math.PI * 2); ctx.fill(); }
          ctx.restore();
        }
      }
      if (undergroundRef.current) {
        ctx.fillStyle = 'rgba(8,8,14,0.88)'; ctx.fillRect(0, 0, w, h);
        const trackImg2 = images.get('track-tile');
        const subSeen = new Set<string>();
        for (const line of subwayLinesRef.current) {
          for (let i = 0; i + 1 < line.length; i++) {
            const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
            const segLen = Math.hypot(x2 - x1, y2 - y1) || 1;
            const ang = Math.atan2(-(y2 - y1), x2 - x1);
            for (let dd = 0; dd < segLen; dd += 9) {
              const mx = x1 + (x2 - x1) * ((dd + 4.5) / segLen);
              const my = y1 + (y2 - y1) * ((dd + 4.5) / segLen);
              const sk = Math.round(mx / 18) + ':' + Math.round(my / 18);
              if (subSeen.has(sk)) continue; subSeen.add(sk);
              const [sx, sy] = toScreen(mx, my);
              const size = Math.max(22 * pxPerM, 26);
              if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
              if (trackImg2 && trackImg2.complete) {
                ctx.save(); ctx.translate(sx, sy); ctx.rotate(ang);
                ctx.drawImage(trackImg2, -size / 2, -size / 2, size, size);
                ctx.restore();
              }
            }
          }
        }
        ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff'; ctx.fillText('SUBWAY · △ = GO UP', w / 2, 44);
      }
      // Greyhound station on every bus station in the world
      const greyImg = images.get('greyhound');
      if (!undergroundRef.current && greyImg && greyImg.complete) {
        for (const g of busRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = Math.max(80 * pxPerM, 90);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
          ctx.drawImage(greyImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }
      vehiclesRef.current = [];
      // Traffic light cycle: north-south and east-west take turns, with
      // yellow before red and a beat of all-red between turns. They are
      // never all green and never all red for long.
      const lightPhase = (Date.now() / 1000) % 22;
      const nsLight = lightPhase < 8 ? 'green' : lightPhase < 10 ? 'yellow' : 'red';
      const ewLight = lightPhase < 11 ? 'red' : lightPhase < 19 ? 'green' : lightPhase < 21 ? 'yellow' : 'red';
      (window as any).__lightState = nsLight;
      (window as any).__lightEW = ewLight;
      const frameNow = Date.now() / 1000;
      const frameDt = lastFrameRef.current ? Math.min(0.1, frameNow - lastFrameRef.current) : 0;
      lastFrameRef.current = frameNow;
      // Greyhound buses on the real routes, city to city on real highways
      const routeBusImg = images.get('greyhound-bus');
      if (!undergroundRef.current && routeBusImg && routeBusImg.complete && greyRoutesRef.current.length) {
        const o = originRef.current;
        greyRoutesRef.current.forEach((coords, ri) => { for (let busN = 0; busN < 4; busN++) {
          const pts = coords.map(([lng, lat]) => [(lng - o.lng) * 111320 * Math.cos((o.lat * Math.PI) / 180), (lat - o.lat) * 110540] as [number, number]);
          let total = 0; const segs: number[] = [];
          for (let i = 0; i < pts.length - 1; i++) { const L = Math.hypot(pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1]); segs.push(L); total += L; }
          if (total < 1000) return;
          const speed = 90; const dwell = 20;
          const cycle = (total / speed + dwell) * 2;
          const busKey = ri + '-' + busN;
          let bus = busStateRef.current.get(busKey);
          if (!bus) {
            const tt2 = (Date.now() / 1000 + ri * 137 + busN * cycle / 4) % cycle;
            if (tt2 < dwell) bus = { pos: 0, dir: 1, dwell: dwell - tt2 };
            else if (tt2 < dwell + total / speed) bus = { pos: (tt2 - dwell) * speed, dir: 1, dwell: 0 };
            else if (tt2 < dwell * 2 + total / speed) bus = { pos: total, dir: -1, dwell: dwell * 2 + total / speed - tt2 };
            else bus = { pos: total - (tt2 - dwell * 2 - total / speed) * speed, dir: -1, dwell: 0 };
            busStateRef.current.set(busKey, bus);
          }
          // where the bus is and which way it is headed right now
          const atPos = (d: number) => {
            let a = 0;
            for (let i = 0; i < segs.length; i++) {
              if (a + segs[i] >= d || i === segs.length - 1) {
                const tt = segs[i] ? Math.max(0, Math.min(1, (d - a) / segs[i])) : 0;
                return { x: pts[i][0] + (pts[i+1][0]-pts[i][0]) * tt, y: pts[i][1] + (pts[i+1][1]-pts[i][1]) * tt,
                         ux: segs[i] ? (pts[i+1][0]-pts[i][0]) / segs[i] : 0, uy: segs[i] ? (pts[i+1][1]-pts[i][1]) / segs[i] : 0 };
              }
              a += segs[i];
            }
            return { x: pts[0][0], y: pts[0][1], ux: 0, uy: 0 };
          };
          if (bus.dwell > 0) {
            bus.dwell -= frameDt;
          } else {
            const here = atPos(bus.pos);
            const hx = here.ux * bus.dir; const hy = here.uy * bus.dir;
            const myLight = Math.abs(hy) > Math.abs(hx) ? nsLight : ewLight;
            let effSpeed = speed;
            // stop before the crosswalk when this bus's own light is red;
            // a bus already in the junction keeps going and clears it
            if (myLight !== 'green' && intersectionsRef.current && intersectionsRef.current.roads === roadsRef.current) {
              for (const jn of intersectionsRef.current.list) {
                const dx = jn.x - here.x; const dy = jn.y - here.y;
                const fwd = dx * hx + dy * hy;
                const side = Math.abs(dx * hy - dy * hx);
                if (fwd > 19 && fwd < 70 && side < 13) {
                  if (myLight === 'red' || fwd > 30) effSpeed = Math.min(effSpeed, Math.max(0, (fwd - 20) * 2.2));
                }
              }
            }
            bus.pos += bus.dir * effSpeed * frameDt;
            if (bus.pos >= total) { bus.pos = total; bus.dir = -1; bus.dwell = dwell; }
            if (bus.pos <= 0) { bus.pos = 0; bus.dir = 1; bus.dwell = dwell; }
          }
          const dist = bus.pos;
          const flip = bus.dir < 0;
          let acc = 0; let bx = pts[0][0], by = pts[0][1], ang = 0;
          for (let i = 0; i < segs.length; i++) {
            if (acc + segs[i] >= dist) { const tt = segs[i] ? (dist - acc) / segs[i] : 0; bx = pts[i][0] + (pts[i+1][0]-pts[i][0]) * tt; by = pts[i][1] + (pts[i+1][1]-pts[i][1]) * tt; ang = Math.atan2(-(pts[i+1][1]-pts[i][1]), pts[i+1][0]-pts[i][0]); break; }
            acc += segs[i];
          }
          vehiclesRef.current.push({x:bx,y:by});
          if (Math.hypot(bx - carRef.current.x, by - carRef.current.y) < 70) return;
          const [sx, sy] = toScreen(bx, by);
          const size = Math.max(26 * pxPerM, 44);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) return;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(-ang - Math.PI / 2 + (flip ? Math.PI : 0));
          ctx.drawImage(routeBusImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        } });
      }
      // Traffic lights at real intersections, vehicles follow them.
      // A real intersection is a map node shared by 2+ streets, with 3+
      // arms. Crosswalk stripes cross each approach street, and the light
      // sits across that crosswalk over the road, lights facing the
      // traffic coming to it, pole to the right.
      const lightImg = images.get('traffic-light');
      if (!undergroundRef.current && lightImg && lightImg.complete && roadsRef.current.length) {
        if (!intersectionsRef.current || intersectionsRef.current.roads !== roadsRef.current) {
          const nodes = new Map<string, { x: number; y: number; lines: Set<number>; arms: Map<number, { dx: number; dy: number }> }>();
          roadsRef.current.forEach((line, li) => {
            for (let i = 0; i < line.length; i++) {
              const [x, y] = line[i];
              const key = Math.round(x / 2) + ':' + Math.round(y / 2);
              let node = nodes.get(key);
              if (!node) { node = { x, y, lines: new Set(), arms: new Map() }; nodes.set(key, node); }
              node.lines.add(li);
              for (const j of [i - 1, i + 1]) {
                if (j < 0 || j >= line.length) continue;
                const dx = line[j][0] - x; const dy = line[j][1] - y;
                const len = Math.hypot(dx, dy);
                if (len < 4) continue;
                const bucket = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) % 24) + 24) % 24;
                if (!node.arms.has(bucket)) node.arms.set(bucket, { dx: dx / len, dy: dy / len });
              }
            }
          });
          const list: { x: number; y: number; arms: { dx: number; dy: number }[] }[] = [];
          for (const node of nodes.values()) {
            if (node.lines.size < 2 || node.arms.size < 3) continue;
            if (list.some((q) => Math.hypot(q.x - node.x, q.y - node.y) < 40)) continue;
            list.push({ x: node.x, y: node.y, arms: [...node.arms.values()].slice(0, 5) });
          }
          intersectionsRef.current = { roads: roadsRef.current, list };
        }
        for (const jn of intersectionsRef.current.list) {
          const [jx, jy] = toScreen(jn.x, jn.y);
          if (jx < -140 || jy < -140 || jx > w + 140 || jy > h + 140) continue;
          for (const arm of jn.arms) {
            // light across the crosswalk: far side from approaching traffic,
            // over the road at the edge of the junction, facing back out
            // over the right lane for traffic coming in on this arm,
            // so the four lights never pile up in the middle
            const ltX = jn.x + arm.dx * 11 - arm.dy * 5; const ltY = jn.y + arm.dy * 11 + arm.dx * 5;
            const [sx, sy] = toScreen(ltX, ltY);
            const size = Math.max(12 * pxPerM, 22);
            ctx.save(); ctx.translate(sx, sy);
            // sprite lights are on its south side, pole to its right:
            // turn that south side to face the approaching traffic
            ctx.rotate(Math.atan2(-arm.dx, -arm.dy));
            ctx.drawImage(lightImg, -size / 2, -size / 4, size, size / 2);
            const ns = Math.abs(arm.dy) > Math.abs(arm.dx); const st = ns ? nsLight : ewLight; ctx.fillStyle = st === 'red' ? '#ff2222' : st === 'yellow' ? '#ffcc00' : '#22dd44';
            ctx.beginPath(); ctx.arc(0, size / 8, Math.max(3, size / 9), 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          }
        }
      }
      // Trains active on the real rail lines
      const trainImg = images.get(undergroundRef.current ? 'subway-car' : 'train-engine');
      if (trainImg && trainImg.complete) {
        const lines = undergroundRef.current ? subwayLinesRef.current : railwaysRef.current;
        const used = new Set<number>();
        for (let li = 0; li < lines.length; li++) {
          const line = lines[li];
          if (!line || line.length < 2) continue;
          // cache each line's length/bounds once; rescanning every line
          // every frame freezes dense cities, worse with 4 trains a line
          const lc = line as any;
          if (!lc._segs) {
            lc._segs = []; lc._total = 0; lc._cum = [0];
            lc._minX = 1e9; lc._maxX = -1e9; lc._minY = 1e9; lc._maxY = -1e9;
            for (let i = 0; i < line.length; i++) {
              lc._minX = Math.min(lc._minX, line[i][0]); lc._maxX = Math.max(lc._maxX, line[i][0]);
              lc._minY = Math.min(lc._minY, line[i][1]); lc._maxY = Math.max(lc._maxY, line[i][1]);
              if (i < line.length - 1) { const L = Math.hypot(line[i+1][0]-line[i][0], line[i+1][1]-line[i][1]); lc._segs.push(L); lc._total += L; lc._cum.push(lc._total); }
            }
          }
          const total = lc._total; const segs: number[] = lc._segs;
          if (total < 150) continue;
          const hx0 = heroRef.current.x; const hy0 = heroRef.current.y;
          if (lc._maxX < hx0 - 1400 || lc._minX > hx0 + 1400 || lc._maxY < hy0 - 1400 || lc._minY > hy0 + 1400) continue;
          const key = Math.round(line[0][0] / 800) * 10000 + Math.round(line[0][1] / 800);
          if (used.has(key)) continue; used.add(key);
          const speed = 28; const dwell = 12;
          const cycle = (total / speed + dwell) * 2;
          // underground: 4 subway trains per line, spaced out like the
          // buses, so a car is actually running where you are standing
          for (let trainN = 0; trainN < 1; trainN++) {
          let tt2 = ((Date.now() / 1000) + li * 47 + trainN * cycle / 4) % cycle;
          let dist: number;
          if (tt2 < dwell) dist = 0;
          else if (tt2 < dwell + total / speed) dist = (tt2 - dwell) * speed;
          else if (tt2 < dwell * 2 + total / speed) dist = total;
          else dist = total * 2 - (tt2 - dwell * 2 - total / speed) * speed;
          const flip = tt2 > dwell + total / speed;
          const cum: number[] = lc._cum;
          const posAt = (d: number) => {
            let lo = 0; let hi = segs.length - 1;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid + 1] < d) lo = mid + 1; else hi = mid; }
            const i = Math.max(0, Math.min(segs.length - 1, lo));
            const tt = segs[i] ? Math.max(0, Math.min(1, (d - cum[i]) / segs[i])) : 0;
            return { x: line[i][0] + (line[i+1][0]-line[i][0]) * tt, y: line[i][1] + (line[i+1][1]-line[i][1]) * tt,
                     ang: Math.atan2(-(line[i+1][1]-line[i][1]), line[i+1][0]-line[i][0]) };
          };
          const ep = posAt(dist); const bx = ep.x; const by = ep.y; const ang = ep.ang;
          vehiclesRef.current.push({x:bx,y:by});
          const [sx, sy] = toScreen(bx, by);
          const size = Math.max(40 * pxPerM, 95);
          if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
          ctx.save(); ctx.translate(sx, sy); ctx.rotate(ang + Math.PI / 2 + (flip ? Math.PI : 0));
          if (undergroundRef.current) { ctx.fillStyle = 'rgba(255,240,190,0.4)'; ctx.beginPath(); ctx.ellipse(0, 0, size / 7, size / 1.9, 0, 0, Math.PI * 2); ctx.fill(); }
          ctx.drawImage(trainImg, -size / 9, -size / 2, size / 4.5, size);
          ctx.restore();
          const carImgs = undergroundRef.current ? [images.get('subway-car'), images.get('subway-car'), images.get('subway-car'), images.get('subway-car')] : [images.get('train-passenger'), images.get('train-freight'), images.get('train-passenger'), images.get('train-freight')];
          const carSpacing = (size / pxPerM) * 0.98;
          carImgs.forEach((carImg, ci) => {
            if (!carImg || !carImg.complete) return;
            let cd = flip ? dist + (ci + 1) * carSpacing : dist - (ci + 1) * carSpacing;
            let cx2 = line[0][0], cy2 = line[0][1], ang2 = 0;
            if (cd < 0) {
              const dx = line[1][0] - line[0][0], dy = line[1][1] - line[0][1];
              const len = Math.hypot(dx, dy) || 1;
              cx2 = line[0][0] + (dx / len) * cd; cy2 = line[0][1] + (dy / len) * cd;
              ang2 = Math.atan2(-dy, dx);
            } else if (cd > total) {
              const n = line.length - 1;
              const dx = line[n][0] - line[n-1][0], dy = line[n][1] - line[n-1][1];
              const len = Math.hypot(dx, dy) || 1;
              cx2 = line[n][0] + (dx / len) * (cd - total); cy2 = line[n][1] + (dy / len) * (cd - total);
              ang2 = Math.atan2(-dy, dx);
            } else {
              const cp = posAt(cd); cx2 = cp.x; cy2 = cp.y; ang2 = cp.ang;
            }
            const [csx, csy] = toScreen(cx2, cy2);
            if (csx < -size || csy < -size || csx > w + size || csy > h + size) return;
            ctx.save(); ctx.translate(csx, csy); ctx.rotate(ang2 + Math.PI / 2 + (flip ? Math.PI : 0));
            if (undergroundRef.current) { ctx.fillStyle = 'rgba(255,240,190,0.4)'; ctx.beginPath(); ctx.ellipse(0, 0, size / 7, size / 1.9, 0, 0, Math.PI * 2); ctx.fill(); }
            ctx.drawImage(carImg, -size / 9, -size / 2, size / 4.5, size);
            ctx.restore();
          });
          }
        }
      }
      // Mobile homes in every trailer park in the world
      const mobileImg = images.get('house-mobile');
      if (!undergroundRef.current && mobileImg && mobileImg.complete) {
        for (const g of trailerRef.current) {
          for (let row = -4; row <= 4; row++) for (let col = -5; col <= 5; col++) {
            const mx = g.x + col * 25; const my = g.y + row * 28;
            if (nearestRoadPt(mx, my, roadsRef.current).d < 22) continue;
            if (terrainRef.current.some((tt) => ['water','river','lake','pond','ocean'].includes(tt.kind) && (()=>{let ins=false;const poly=tt.polygon;for(let a=0,b=poly.length-1;a<poly.length;b=a++){const [xi,yi]=poly[a];const [xj,yj]=poly[b];if(((yi>my)!==(yj>my))&&(mx<(xj-xi)*(my-yi)/(yj-yi)+xi))ins=!ins;}return ins;})())) continue;
            const [sx, sy] = toScreen(mx, my);
            const size = 24 * pxPerM;
            if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
            ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
            ctx.drawImage(mobileImg, -size / 2, -size / 2, size, size);
            ctx.restore();
          }
        }
      }
      // pinpoint every gas station (Open Map fuel POIs, whole world)
      let nearestGas: { d: number; name: string; sx: number; sy: number } | null = null;
      for (const g of undergroundRef.current ? [] : gasRef.current) {
        const [sx, sy] = toScreen(g.x, g.y);
        const d = Math.hypot(g.x - heroRef.current.x, g.y - heroRef.current.y);
        if (!nearestGas || d < nearestGas.d) nearestGas = { d, name: g.name, sx, sy };
        if (sx < -40 || sy < -40 || sx > w + 40 || sy > h + 40) continue;
        ctx.fillStyle = '#c81e1e';
        ctx.beginPath();
        ctx.arc(sx, sy - 18, 13, 0, Math.PI * 2);
        ctx.moveTo(sx - 8, sy - 8); ctx.lineTo(sx + 8, sy - 8); ctx.lineTo(sx, sy + 6);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('⛽', sx, sy - 18);
        ctx.font = 'bold 13px sans-serif';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
        ctx.strokeText(g.name.toUpperCase(), sx, sy + 18);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(g.name.toUpperCase(), sx, sy + 18);
      }
      // edge arrow to nearest gas station when off-screen
      if (nearestGas && (nearestGas.sx < 0 || nearestGas.sy < 0 || nearestGas.sx > w || nearestGas.sy > h)) {
        const ex = Math.max(44, Math.min(w - 44, nearestGas.sx));
        const ey = Math.max(120, Math.min(h - 220, nearestGas.sy));
        ctx.fillStyle = '#c81e1e';
        ctx.beginPath(); ctx.arc(ex, ey, 20, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('⛽', ex, ey - 4);
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(`${Math.round(nearestGas.d)}m`, ex, ey + 12);
      }
      // street names on the streets
      ctx.font = `bold ${Math.max(11, tilePx * 0.11)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const drawnLabels: Array<{ x: number; y: number; name: string }> = [];
      for (const label of labelsRef.current) {
        const sx = w / 2 + (label.x - cx) * pxPerM;
        const sy = h / 2 - (label.y - cy) * pxPerM;
        if (sx < -80 || sy < -40 || sx > w + 80 || sy > h + 40) continue;
        if (drawnLabels.some((d) => Math.hypot(d.x - sx, d.y - sy) < (d.name === label.name ? 460 : 90))) continue;
        drawnLabels.push({ x: sx, y: sy, name: label.name });
        let angle = label.angle;
        if (angle > Math.PI / 2) angle -= Math.PI;
        if (angle < -Math.PI / 2) angle += Math.PI;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(angle);
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(20,24,20,0.85)';
        ctx.strokeText(label.name.toUpperCase(), 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label.name.toUpperCase(), 0, 0);
        ctx.restore();
      }
      // map hub (corner minimap): real streets + viewport box
      const hub = hubRef.current;
      if (hub) {
        const hctx = hub.getContext('2d');
        if (hctx) {
          const S = hub.width;
          const range = 1400; // meters across hub
          const scale = S / range;
          hctx.fillStyle = '#ddd3b8';
          hctx.fillRect(0, 0, S, S);
          hctx.strokeStyle = '#4e5952';
          hctx.lineWidth = 2;
          for (const line of roadsRef.current) {
            hctx.beginPath();
            line.forEach(([x, y], i) => {
              const hx = S / 2 + (x - cx) * scale;
              const hy = S / 2 - (y - cy) * scale;
              if (i === 0) hctx.moveTo(hx, hy);
              else hctx.lineTo(hx, hy);
            });
            hctx.stroke();
          }
          for (const g of gasRef.current) {
            const gx = S / 2 + (g.x - cx) * scale;
            const gy = S / 2 - (g.y - cy) * scale;
            if (gx < 4 || gy < 4 || gx > S - 4 || gy > S - 4) continue;
            hctx.fillStyle = '#c81e1e';
            hctx.beginPath(); hctx.arc(gx, gy, 7, 0, Math.PI * 2); hctx.fill();
            hctx.fillStyle = '#ffffff';
            hctx.font = 'bold 9px sans-serif'; hctx.textAlign = 'center'; hctx.textBaseline = 'middle';
            hctx.fillText('⛽', gx, gy);
          }
          const vw = (w / pxPerM) * scale;
          const vh = (h / pxPerM) * scale;
          hctx.strokeStyle = '#c81e1e';
          hctx.lineWidth = 2;
          hctx.strokeRect(S / 2 - vw / 2, S / 2 - vh / 2, vw, vh);
          hctx.fillStyle = '#111318';
          hctx.font = 'bold 13px sans-serif';
          hctx.fillText('N', S - 16, 16);
          hctx.beginPath();
          hctx.moveTo(S - 11, 20);
          hctx.lineTo(S - 15, 30);
          hctx.lineTo(S - 7, 30);
          hctx.closePath();
          hctx.fill();
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    const pointers = new Map<number, { x: number; y: number }>();
    let pinchDist = 0;
    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const view = viewRef.current;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDist > 0) {
          view.tilePx = Math.min(1100, Math.max(36, view.tilePx * (dist / pinchDist)));
        }
        pinchDist = dist;
      } else {
        const pxPerM = view.tilePx / TILE_M;
        view.cx -= dx / pxPerM;
        view.cy += dy / pxPerM;
        if (Math.hypot(view.cx, view.cy) > 900) {
          const o = originRef.current;
          originRef.current = {
            lat: o.lat + view.cy / 110540,
            lng: o.lng + view.cx / (111320 * Math.cos((o.lat * Math.PI) / 180)),
          };
          view.cx = 0;
          view.cy = 0;
          loadRoads();
        }
      }
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinchDist = 0;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const view = viewRef.current;
      view.tilePx = Math.min(1100, Math.max(36, view.tilePx * (e.deltaY < 0 ? 1.12 : 0.89)));
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, []);

  return (
    <div className="fixed inset-0 bg-[#b7ae94] select-none"
      style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none', touchAction: 'none' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="fixed inset-0 w-full h-full touch-none cursor-grab active:cursor-grabbing"
        aria-label="Street board: drag to move, pinch to zoom"
      />
      <canvas
        ref={hubRef}
        width={264}
        height={264}
        className="fixed top-3 right-3 w-[132px] h-[132px] rounded-full border-2 border-black/70 shadow-lg pointer-events-none"
        aria-label="Map hub"
      />
      {/* game controller: joystick + RUN */}
      <div
        ref={joyRef}
        className="fixed bottom-8 left-4 landscape:bottom-3 landscape:scale-[0.8] landscape:origin-bottom-left w-[172px] h-[172px] rounded-full bg-black/35 border-2 border-white/50 touch-none select-none"
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          if (e.buttons !== 1) return;
          const rect = joyRef.current?.getBoundingClientRect();
          if (!rect) return;
          let dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
          let dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
          const m = Math.hypot(dx, dy);
          if (m > 1) { dx /= m; dy /= m; }
          inputRef.current.x = dx;
          inputRef.current.y = dy;
          if (joyKnobRef.current) joyKnobRef.current.style.transform = `translate(${dx * 48}px, ${dy * 48}px)`;
        }}
        onPointerUp={() => {
          inputRef.current.x = 0; inputRef.current.y = 0;
          if (joyKnobRef.current) joyKnobRef.current.style.transform = 'translate(0px, 0px)';
        }}
        onPointerCancel={() => {
          inputRef.current.x = 0; inputRef.current.y = 0;
          if (joyKnobRef.current) joyKnobRef.current.style.transform = 'translate(0px, 0px)';
        }}
        aria-label="Joystick"
      >
        <div ref={joyKnobRef} className="absolute left-1/2 top-1/2 -ml-[38px] -mt-[38px] w-[76px] h-[76px] rounded-full bg-white/75 border-2 border-black/40 pointer-events-none" />
      </div>
      {/* PlayStation buttons */}
      <div className="fixed bottom-6 right-4 landscape:bottom-2 landscape:scale-[0.72] landscape:origin-bottom-right w-[232px] h-[232px] select-none" aria-label="PlayStation buttons">
        <button
          className="absolute left-1/2 top-0 -ml-[43px] w-[86px] h-[86px] rounded-full bg-black/55 border-2 border-emerald-400 text-emerald-400 text-[36px] font-bold touch-none active:bg-emerald-400/40"
          aria-label="Triangle enter exit"
          onPointerDown={() => { inputRef.current.triangle = true; }}
          onPointerUp={() => { inputRef.current.triangle = false; }}
          onPointerLeave={() => { inputRef.current.triangle = false; }}
        >△</button>
        <button
          className="absolute right-0 top-1/2 -mt-[43px] w-[86px] h-[86px] rounded-full bg-black/55 border-2 border-red-500 text-red-500 text-[36px] font-bold touch-none active:bg-red-500/40"
          aria-label="Circle punch"
          onPointerDown={() => { inputRef.current.circle = true; inputRef.current.punchAt = performance.now(); }}
          onPointerUp={() => { inputRef.current.circle = false; }}
          onPointerLeave={() => { inputRef.current.circle = false; }}
        >○</button>
        <button
          className="absolute left-1/2 bottom-0 -ml-[43px] w-[86px] h-[86px] rounded-full bg-black/55 border-2 border-sky-400 text-sky-400 text-[36px] font-bold touch-none active:bg-sky-400/40"
          aria-label="Cross"
          onPointerDown={() => { inputRef.current.cross = true; }}
          onPointerUp={() => { inputRef.current.cross = false; }}
          onPointerLeave={() => { inputRef.current.cross = false; }}
        >✕</button>
        <button
          className="absolute left-0 top-1/2 -mt-[43px] w-[86px] h-[86px] rounded-full bg-black/55 border-2 border-pink-400 text-pink-400 text-[30px] font-bold touch-none active:bg-pink-400/40"
          aria-label="Square run"
          onPointerDown={() => { inputRef.current.run = true; }}
          onPointerUp={() => { inputRef.current.run = false; }}
          onPointerLeave={() => { inputRef.current.run = false; }}
        >□</button>
      </div>
      <button onClick={() => { const h = heroRef.current; viewRef.current.cx = h.x; viewRef.current.cy = h.y; viewRef.current.tilePx = Math.min(window.innerWidth, window.innerHeight) * 0.98; }} className="fixed right-3 top-[190px] landscape:top-[130px] bg-black/70 text-white font-bold px-3 py-2 rounded-full">◎ BACK TO PLAYER</button>
      <div ref={promptRef} className="fixed left-1/2 bottom-[210px] landscape:bottom-[150px] -translate-x-1/2 bg-black/70 text-white font-bold px-4 py-2 rounded-full pointer-events-none" style={{ display: 'none' }}>△ = ENTER CAR</div>
      <div ref={loadRef} className="fixed left-1/2 top-[18%] -translate-x-1/2 bg-black/75 text-white font-bold px-5 py-2.5 rounded-full pointer-events-none whitespace-nowrap">LOADING WORLD...</div>
      <div className="fixed bottom-2 left-2 bg-black/60 text-white/90 text-[10px] px-2 py-0.5 pointer-events-none">
        OpenStreetMap · BUILD v2026.12.23.226
      </div>
    </div>
  );
};
