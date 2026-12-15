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
  const stadiumRef = useRef<GasStation[]>([]);
  const libraryRef = useRef<GasStation[]>([]);
  const dollarRef = useRef<GasStation[]>([]);
  const bankRef = useRef<GasStation[]>([]);
  const terrainRef = useRef<Terrain[]>([]);
  const bakeRef = useRef<{ canvas: HTMLCanvasElement; cx: number; cy: number; pxPerM: number; roads: number; terrain: number; buildings: number } | null>(null);
  const heroRef = useRef({ x: 0, y: 30, angle: 0, moving: false });
  const inputRef = useRef({ x: 0, y: 0, run: false, cross: false, triangle: false, circle: false, punchAt: 0 });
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
          for (let iter = 0; iter < 48; iter++) {
            const c = nearestRoadPt(g.x, g.y, roads);
            if (!isFinite(c.d)) break;
            // facing: front of sprite toward nearest road point
            let fx = c.nx - g.x; let fy = c.ny - g.y;
            const fl = Math.hypot(fx, fy) || 1; fx /= fl; fy /= fl;
            const rx = -fy; const ry = fx;
            const half = sizeM / 2;
            let worst: { d: number; nx: number; ny: number; cx: number; cy: number } | null = null;
            for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
              const cx = g.x + fx * half * a + rx * half * b;
              const cy = g.y + fy * half * a + ry * half * b;
              const n = nearestRoadPt(cx, cy, roads);
              if (!worst || n.d < worst.d) worst = { ...n, cx, cy };
            }
            if (!worst || worst.d >= 32) break;
            // push straight away from the street nearest the center: never across a street
            let px = g.x - c.nx; let py = g.y - c.ny;
            const pl = Math.hypot(px, py);
            if (pl < 0.01) { px = -fx; py = -fy; } else { px /= pl; py /= pl; }
            const push = 32 - worst.d + 0.5;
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
          .then(({ roads, labels, roundabouts, buildings, gasStations, whackDonalds, burgerQueens, tacoHells, dizzys, pizzaFaces, cfks, diners, gasEats, policeStations, prisons, hospitals, fireStations, groceries, pharmacies, carLots, malls, motels, hotels, bars, clubs, airports, schools, colleges, stadiums, libraries, dollarStores, banks, terrain }) => { gotRoads = roads.length > 0; // snap big places onto their real building footprint center (POI pin can sit in the parking lot)
          for (const list of [malls, groceries, hospitals, prisons]) {
            for (const g of list) {
              let best: { x: number; y: number; d: number } | null = null;
              for (const b of buildings) {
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
            for (let i = s.list.length - 1; i >= 0; i--) {
              if (s.list.some((o, j) => j < i && Math.hypot(o.x - s.list[i].x, o.y - s.list[i].y) < 60)) s.list.splice(i, 1);
            }
          }
          const entries: Array<{ g: GasStation; size: number; list: GasStation[] }> = [];
          for (const s of sized) for (const g of s.list) entries.push({ g, size: s.size, list: s.list });
          for (let round = 0; round < 4; round++) {
          for (let pass = 0; pass < 10; pass++) {
            let moved = false;
            for (let i = 0; i < entries.length; i++) {
              for (let j = i + 1; j < entries.length; j++) {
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
          // after pushing apart, keep every lot clear of streets/sidewalks again
          clearOfStreets(gasStations, 34, roads); clearOfStreets(prisons, 64, roads); clearOfStreets(hospitals, 58, roads); clearOfStreets(groceries, 64, roads); clearOfStreets(carLots, 58, roads); clearOfStreets(malls, 58, roads); clearOfStreets(motels, 50, roads); clearOfStreets(hotels, 50, roads); clearOfStreets(bars, 38, roads); clearOfStreets(clubs, 38, roads); clearOfStreets(airports, 64, roads); clearOfStreets(schools, 58, roads); clearOfStreets(colleges, 64, roads); clearOfStreets(stadiums, 80, roads); clearOfStreets(libraries, 58, roads); clearOfStreets(dollarStores, 46, roads); clearOfStreets(banks, 50, roads);
          for (const l of [whackDonalds, burgerQueens, tacoHells, dizzys, pizzaFaces, cfks, diners, gasEats, policeStations, fireStations, pharmacies]) clearOfStreets(l, 38, roads);
          }
          // guarantee: anything still on top of another building comes out
          for (let i = 0; i < entries.length; i++) {
            for (let j = entries.length - 1; j > i; j--) {
              const a = entries[i], b = entries[j];
              if (Math.hypot(b.g.x - a.g.x, b.g.y - a.g.y) < (a.size + b.size) * 0.44) {
                const idx = b.list.indexOf(b.g);
                if (idx >= 0) b.list.splice(idx, 1);
                entries.splice(j, 1);
              }
            }
          }
          buildings = buildings.filter((b) => b.polygon.every(([x, y]) => nearestRoadPt(x, y, roads).d >= 11.5));
          // map buildings on top of each other: keep the bigger one
          buildings.sort((a, b) => b.polygon.length - a.polygon.length);
          buildings = buildings.filter((b, i) => {
            const cx = b.polygon.reduce((s, q) => s + q[0], 0) / b.polygon.length;
            const cy = b.polygon.reduce((s, q) => s + q[1], 0) / b.polygon.length;
            return !buildings.some((o, j) => {
              if (j >= i) return false;
              let inside = false;
              const poly = o.polygon;
              for (let k = 0, m = poly.length - 1; k < poly.length; m = k++) {
                const [xi, yi] = poly[k]; const [xj, yj] = poly[m];
                if ((yi > cy) !== (yj > cy) && cx < ((xj - xi) * (cy - yi)) / (yj - yi) + xi) inside = !inside;
              }
              return inside;
            });
          }); roadsRef.current = roads; labelsRef.current = labels; roundaboutsRef.current = roundabouts; buildingsRef.current = buildings; gasRef.current = gasStations; whackRef.current = whackDonalds; burgerRef.current = burgerQueens; tacoRef.current = tacoHells; dizzyRef.current = dizzys; pizzaRef.current = pizzaFaces; cfkRef.current = cfks; dinerRef.current = diners; gasEatRef.current = gasEats; policeRef.current = policeStations; prisonRef.current = prisons; hospitalRef.current = hospitals; fireRef.current = fireStations; groceryRef.current = groceries; pharmacyRef.current = pharmacies; carLotRef.current = carLots; mallRef.current = malls; motelRef.current = motels; hotelRef.current = hotels; barRef.current = bars; clubRef.current = clubs; airportRef.current = airports; schoolRef.current = schools; collegeRef.current = colleges; stadiumRef.current = stadiums; libraryRef.current = libraries; dollarRef.current = dollarStores; bankRef.current = banks; terrainRef.current = terrain; })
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
          if (pad.buttons[2]?.pressed || pad.buttons[7]?.pressed) run = true; // Square / R2
        if (pad.buttons[1]?.pressed && !inputRef.current.circle) { inputRef.current.circle = true; inputRef.current.punchAt = performance.now(); }
        if (!pad.buttons[1]?.pressed && inputRef.current.circle) inputRef.current.circle = false;
        }
        const hero = heroRef.current;
        const car = carRef.current;
        const crossPad = pads.some((pad) => pad?.buttons[3]?.pressed); // Triangle = enter/exit
        const crossNow = inputRef.current.triangle || crossPad;
        if (crossNow && !(draw as any)._crossWas) {
          if (car.driving) {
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
          for (const list of [gasRef.current, whackRef.current, burgerRef.current, tacoRef.current, dizzyRef.current, pizzaRef.current, cfkRef.current, dinerRef.current, gasEatRef.current, policeRef.current, prisonRef.current, hospitalRef.current, fireRef.current, groceryRef.current, pharmacyRef.current, carLotRef.current, mallRef.current, motelRef.current, hotelRef.current, barRef.current, clubRef.current, airportRef.current, schoolRef.current, collegeRef.current, stadiumRef.current, libraryRef.current, dollarRef.current, bankRef.current]) {
            for (const g of list) if (Math.hypot(g.x - x, g.y - y) < 13) return true;
          }
          return false;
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
          if (!inAnyBuilding(nx, ny) && !inAnyBuilding(fx, fy)) { car.x = nx; car.y = ny; }
          else if (!inAnyBuilding(nx, car.y)) { car.x = nx; car.speed *= 0.4; }
          else if (!inAnyBuilding(car.x, ny)) { car.y = ny; car.speed *= 0.4; }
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
            roadsRef.current.length === 0 || (distToRoad(x, y) < 16.5 && !inBuilding(x, y) && !inAnyBuilding(x, y));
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
          viewRef.current.cx = 0; viewRef.current.cy = 0;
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
        };
        const viewHalfW = w / 2 / pxPerM + 60;
        const viewHalfH = h / 2 / pxPerM + 60;
        for (const t of terrainRef.current) {
          const color = TERRAIN_COLORS[t.kind];
          if (!color && t.kind !== 'waterway') continue;
          if (!t.polygon.some(([x, y]) => Math.abs(x - drawCx) < viewHalfW && Math.abs(y - drawCy) < viewHalfH)) continue;
          ctx.beginPath();
          t.polygon.forEach(([x, y], i) => {
            const [sx, sy] = toScreen(x, y);
            if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
          });
          if (t.kind === 'waterway') {
            ctx.lineWidth = 7 * pxPerM; ctx.strokeStyle = '#3a7bd5';
            ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
          } else {
            ctx.closePath(); ctx.fillStyle = color; ctx.fill();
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
        const sortedBuildings = [...buildingsRef.current].sort((a, b) => {
          const ay = a.polygon.reduce((s, q) => s + q[1], 0) / a.polygon.length;
          const by = b.polygon.reduce((s, q) => s + q[1], 0) / b.polygon.length;
          return by - ay;
        });
        for (const b of sortedBuildings) {
          const bcx = b.polygon.reduce((s, q) => s + q[0], 0) / b.polygon.length;
          const bcy = b.polygon.reduce((s, q) => s + q[1], 0) / b.polygon.length;
          if (Math.abs(bcx - drawCx) > viewHalfW + 70 || Math.abs(bcy - drawCy) > viewHalfH + 70) continue;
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
          for (const list of [gasRef.current, whackRef.current, burgerRef.current, tacoRef.current, dizzyRef.current, pizzaRef.current, cfkRef.current, dinerRef.current, gasEatRef.current, policeRef.current, prisonRef.current, hospitalRef.current, fireRef.current, groceryRef.current, pharmacyRef.current, carLotRef.current, mallRef.current, motelRef.current, hotelRef.current, barRef.current, clubRef.current, airportRef.current, schoolRef.current, collegeRef.current, stadiumRef.current, libraryRef.current, dollarRef.current, bankRef.current]) {
            for (const g of list) {
              if (Math.abs(g.x - bcx) > 160 || Math.abs(g.y - bcy) > 160) continue;
              if (b.polygon.some(([x, y]) => Math.hypot(g.x - x, g.y - y) < 42)) { underSprite = true; break; }
            }
            if (underSprite) break;
          }
          if (underSprite) continue;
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
        };
        // BAKE: paint terrain+streets+buildings once into a saved picture,
        // slide it while moving. Re-bake when camera nears edge / zoom / new tiles.
        const BAKE_M = 420;
        const bake = bakeRef.current;
        const bakeValid = bake && bake.pxPerM === pxPerM &&
          bake.roads === roadsRef.current.length && bake.terrain === terrainRef.current.length &&
          bake.buildings === buildingsRef.current.length &&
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
            bakeRef.current = { canvas: bc, cx, cy, pxPerM, roads: roadsRef.current.length, terrain: terrainRef.current.length, buildings: buildingsRef.current.length };
          }
        }
        if (bakeRef.current) {
          const b = bakeRef.current;
          ctx.drawImage(b.canvas, -BAKE_M - (cx - b.cx) * pxPerM, -BAKE_M + (cy - b.cy) * pxPerM);
        } else {
          drawStatic();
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
          const bob = 0;
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath(); ctx.ellipse(hx, hy + size * 0.32, size * 0.3, size * 0.13, 0, 0, Math.PI * 2); ctx.fill();
          ctx.drawImage(heroImg, hx - size / 2, hy - size / 2 + bob, size, size);
        }
        // designed 24/7 gas station at every solo gas station in the world
        const gasImg = images.get('gas-station-247');
        if (gasImg && gasImg.complete) {
          for (const g of gasRef.current) {
            const [sx, sy] = toScreen(g.x, g.y);
            const size = 38 * pxPerM;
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
          const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(Math.atan2(-ux / ul, uy / ul));
          ctx.drawImage(gasImg, -size / 2, -size / 2, size, size);
          ctx.restore();
        }
      }
      // Whack Donalds on every McDonald's in the world
      const whackImg = images.get('whack-donalds');
      if (whackImg && whackImg.complete) {
        for (const g of whackRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = 42 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(Math.atan2(-ux / ul, uy / ul));
          ctx.drawImage(whackImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🍔 WHACK DONALDS', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🍔 WHACK DONALDS', sx, sy + size / 2 + 14);
        }
      }
      // Burger Queen on every Burger King in the world
      const burgerImg = images.get('burger-queen');
      if (burgerImg && burgerImg.complete) {
        for (const g of burgerRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = 42 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(Math.atan2(-ux / ul, uy / ul));
          ctx.drawImage(burgerImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('👑 BURGER QUEEN', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('👑 BURGER QUEEN', sx, sy + size / 2 + 14);
        }
      }
      // Taco Hell on every Taco Bell in the world
      const tacoImg = images.get('taco-hell');
      if (tacoImg && tacoImg.complete) {
        for (const g of tacoRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = 42 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(Math.atan2(-ux / ul, uy / ul));
          ctx.drawImage(tacoImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🔔 TACO HELL', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🔔 TACO HELL', sx, sy + size / 2 + 14);
        }
      }
      // Dizzy's on every Wendy's in the world
      const dizzyImg = images.get('dizzys');
      if (dizzyImg && dizzyImg.complete) {
        for (const g of dizzyRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = 42 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(Math.atan2(-ux / ul, uy / ul));
          ctx.drawImage(dizzyImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🌀 DIZZYS', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🌀 DIZZYS', sx, sy + size / 2 + 14);
        }
      }
      // Pizza Face on every pizza restaurant in the world
      const pizzaImg = images.get('pizza-face');
      if (pizzaImg && pizzaImg.complete) {
        for (const g of pizzaRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = 42 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(Math.atan2(-ux / ul, uy / ul));
          ctx.drawImage(pizzaImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🍕 PIZZA FACE', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🍕 PIZZA FACE', sx, sy + size / 2 + 14);
        }
      }
      // CFK on every KFC in the world
      const cfkImg = images.get('cfk');
      if (cfkImg && cfkImg.complete) {
        for (const g of cfkRef.current) {
          const [sx, sy] = toScreen(g.x, g.y);
          const size = 42 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(Math.atan2(-ux / ul, uy / ul));
          ctx.drawImage(cfkImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🍗 CFK', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🍗 CFK', sx, sy + size / 2 + 14);
        }
      }
      // Diner on every restaurant left in the world
      const dinerImg = images.get('diner');
      if (dinerImg && dinerImg.complete) {
        for (const g of dinerRef.current) {
          const size = 42 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(dinerImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('☕ DINER', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('☕ DINER', sx, sy + size / 2 + 14);
        }
      }
      // Gas & Eat on every gas station with a restaurant
      const gasEatImg = images.get('gas-eat');
      if (gasEatImg && gasEatImg.complete) {
        for (const g of gasEatRef.current) {
          const size = 42 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(gasEatImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('⛽ GAS & EAT', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('⛽ GAS & EAT', sx, sy + size / 2 + 14);
        }
      }
      // Police Station on every police station
      const policeImg = images.get('police');
      if (policeImg && policeImg.complete) {
        for (const g of policeRef.current) {
          const size = 42 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(policeImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🚔 POLICE', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🚔 POLICE', sx, sy + size / 2 + 14);
        }
      }
      // Prison on every prison
      const prisonImg = images.get('prison');
      if (prisonImg && prisonImg.complete) {
        for (const g of prisonRef.current) {
          const size = 72 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(prisonImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🔒 PRISON', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🔒 PRISON', sx, sy + size / 2 + 14);
        }
      }
      // Hospital on every hospital
      const hospitalImg = images.get('hospital');
      if (hospitalImg && hospitalImg.complete) {
        for (const g of hospitalRef.current) {
          const size = 64 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(hospitalImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🏥 HOSPITAL', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🏥 HOSPITAL', sx, sy + size / 2 + 14);
        }
      }
      // Fire Station on every fire station
      const fireImg = images.get('fire-station');
      if (fireImg && fireImg.complete) {
        for (const g of fireRef.current) {
          const size = 48 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(fireImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🚒 FIRE STATION', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🚒 FIRE STATION', sx, sy + size / 2 + 14);
        }
      }
      // Grocery on every grocery store
      const groceryImg = images.get('grocery');
      if (groceryImg && groceryImg.complete) {
        for (const g of groceryRef.current) {
          const size = 72 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(groceryImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🛒 GROCERY', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🛒 GROCERY', sx, sy + size / 2 + 14);
        }
      }
      // Pharmacy on every pharmacy
      const pharmacyImg = images.get('pharmacy');
      if (pharmacyImg && pharmacyImg.complete) {
        for (const g of pharmacyRef.current) {
          const size = 48 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(pharmacyImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('💊 PHARMACY', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('💊 PHARMACY', sx, sy + size / 2 + 14);
        }
      }
      // Car Lot on every car lot
      const carLotImg = images.get('car-lot');
      if (carLotImg && carLotImg.complete) {
        for (const g of carLotRef.current) {
          const size = 64 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(carLotImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🚗 CAR LOT', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🚗 CAR LOT', sx, sy + size / 2 + 14);
        }
      }
      // Mall on every mall, biggest building
      const mallImg = images.get('mall');
      if (mallImg && mallImg.complete) {
        for (const g of mallRef.current) {
          const size = 64 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(mallImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🛍️ MALL', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🛍️ MALL', sx, sy + size / 2 + 14);
        }
      }
      // Motel on every motel
      const motelImg = images.get('motel');
      if (motelImg && motelImg.complete) {
        for (const g of motelRef.current) {
          const size = 56 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(motelImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🛏️ MOTEL', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🛏️ MOTEL', sx, sy + size / 2 + 14);
        }
      }
      // Hotel on every hotel
      const hotelImg = images.get('hotel');
      if (hotelImg && hotelImg.complete) {
        for (const g of hotelRef.current) {
          const size = 56 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(hotelImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🏨 HOTEL', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🏨 HOTEL', sx, sy + size / 2 + 14);
        }
      }
      // Bar on every bar and pub
      const barImg = images.get('bar');
      if (barImg && barImg.complete) {
        for (const g of barRef.current) {
          const size = 42 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(barImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🍺 BAR', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🍺 BAR', sx, sy + size / 2 + 14);
        }
      }
      // Club on every club and strip club
      const clubImg = images.get('club');
      if (clubImg && clubImg.complete) {
        for (const g of clubRef.current) {
          const size = 42 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(clubImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🎧 CLUB', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🎧 CLUB', sx, sy + size / 2 + 14);
        }
      }
      // Airport on every airport, biggest
      const airportImg = images.get('airport');
      if (airportImg && airportImg.complete) {
        for (const g of airportRef.current) {
          const size = 72 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(airportImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('✈️ AIRPORT', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('✈️ AIRPORT', sx, sy + size / 2 + 14);
        }
      }
      // School on every school, no college/university
      const schoolImg = images.get('school');
      if (schoolImg && schoolImg.complete) {
        for (const g of schoolRef.current) {
          const size = 64 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(schoolImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🚌 SCHOOL', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🚌 SCHOOL', sx, sy + size / 2 + 14);
        }
      }
      // College on every college and university
      const collegeImg = images.get('college');
      if (collegeImg && collegeImg.complete) {
        for (const g of collegeRef.current) {
          const size = 72 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(collegeImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🎓 COLLEGE', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🎓 COLLEGE', sx, sy + size / 2 + 14);
        }
      }
      // Stadium on every stadium, biggest
      const stadiumImg = images.get('stadium');
      if (stadiumImg && stadiumImg.complete) {
        for (const g of stadiumRef.current) {
          const size = 88 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(stadiumImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🏟️ STADIUM', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🏟️ STADIUM', sx, sy + size / 2 + 14);
        }
      }
      // Library on every library
      const libraryImg = images.get('library');
      if (libraryImg && libraryImg.complete) {
        for (const g of libraryRef.current) {
          const size = 64 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(libraryImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('📚 LIBRARY', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('📚 LIBRARY', sx, sy + size / 2 + 14);
        }
      }
      // Dollar Store on every dollar store
      const dollarImg = images.get('dollar-store');
      if (dollarImg && dollarImg.complete) {
        for (const g of dollarRef.current) {
          const size = 50 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(dollarImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('💵 DOLLAR STORE', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('💵 DOLLAR STORE', sx, sy + size / 2 + 14);
        }
      }
      // Bank on every bank
      const bankImg = images.get('bank');
      if (bankImg && bankImg.complete) {
        for (const g of bankRef.current) {
          const size = 56 * pxPerM;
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
          ctx.save(); ctx.translate(sx, sy); const ux = nearX - gx; const uy = -(nearY - gy); const ul = Math.hypot(ux, uy) || 1; const rot = (g as any)._rot ?? ((g as any)._rot = Math.atan2(-ux / ul, uy / ul)); ctx.rotate(rot);
          ctx.drawImage(bankImg, -size / 2, -size / 2, size, size);
          ctx.restore();
          ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.8)';
          ctx.strokeText('🏦 BANK', sx, sy + size / 2 + 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('🏦 BANK', sx, sy + size / 2 + 14);
        }
      }
      // pinpoint every gas station (Open Map fuel POIs, whole world)
      let nearestGas: { d: number; name: string; sx: number; sy: number } | null = null;
      for (const g of gasRef.current) {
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
        if (drawnLabels.some((d) => d.name === label.name && Math.hypot(d.x - sx, d.y - sy) < 190)) continue;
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
      {/* center reticle */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true">
        <svg width="56" height="56" viewBox="0 0 56 56">
          <circle cx="28" cy="28" r="17" fill="none" stroke="#c81e1e" strokeWidth="2.5" />
          <circle cx="28" cy="28" r="2.6" fill="#c81e1e" />
          <path d="M28 2v13M28 41v13M2 28h13M41 28h13" stroke="#c81e1e" strokeWidth="2.5" />
        </svg>
      </div>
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
      <div ref={promptRef} className="fixed left-1/2 bottom-[210px] landscape:bottom-[150px] -translate-x-1/2 bg-black/70 text-white font-bold px-4 py-2 rounded-full pointer-events-none" style={{ display: 'none' }}>△ = ENTER CAR</div>
      <div ref={loadRef} className="fixed left-1/2 top-[18%] -translate-x-1/2 bg-black/75 text-white font-bold px-5 py-2.5 rounded-full pointer-events-none whitespace-nowrap">LOADING WORLD...</div>
      <div className="fixed bottom-2 left-2 bg-black/60 text-white/90 text-[10px] px-2 py-0.5 pointer-events-none">
        OpenStreetMap · BUILD v2026.12.15.73
      </div>
    </div>
  );
};
