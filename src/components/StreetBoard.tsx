import React, { useEffect, useRef } from 'react';
import { STREET_SPRITES } from '../engine/streetSpriteData';
import { fetchWorldRoads, type LatLng, type StreetLabel, type Building, type GasStation, Terrain } from '../engine/worldStreets';

/**
 * Fresh board: Blender sprite streets on the real Toledo road network,
 * empty sidewalk sections where buildings will go. Nothing else.
 * Drag to move the board, pinch or scroll to zoom.
 */
const TILE_M = 20;

// v279: NO AMMO CAP -- reserve ammo/fuel/bombs stack without limit
// (shop refills, pickups, kill drops all just add). Magazine sizes
// stay; only the reserve total is uncapped. fmtN keeps big counts
// readable (10,000+) in HUD / shop / inventory / wheel.
const fmtN = (n: number) => Math.round(n).toLocaleString('en-US');

// v268: a blown-up car is a WRECK -- blackened/charred version of
// its own sprite (shading kept, paint/windows burnt dark), cached
// once per sprite. The intact red/white car never shows after it
// blows up.
const wreckCache = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
function wreckSprite(img: HTMLImageElement): HTMLCanvasElement {
  const hit = wreckCache.get(img);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = img.naturalWidth || img.width; cv.height = img.naturalHeight || img.height;
  const c2 = cv.getContext('2d')!;
  c2.drawImage(img, 0, 0);
  try {
    const id = c2.getImageData(0, 0, cv.width, cv.height);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const char = 14 + lum * 0.20; // burnt black/grey, shading kept
      d[i] = char + 6; d[i + 1] = char + 3; d[i + 2] = char;
    }
    c2.putImageData(id, 0, 0);
  } catch { /* tainted canvas: fall back to dark overlay below */ 
    c2.globalCompositeOperation = 'source-atop';
    c2.fillStyle = 'rgba(16,14,13,0.88)'; c2.fillRect(0, 0, cv.width, cv.height);
  }
  wreckCache.set(img, cv);
  return cv;
}

// v450: house-square / house-long3 sprites have a dark grey drop
// shadow baked in as a rectangle under/right of the house. Strip
// that one shadow color so the wall/base sits clean on the ground.
// Only those two house sprites -- the same grey is parking-lot
// ground in business sprites and must stay there.
const cleanHouseCache = new WeakMap<HTMLImageElement, HTMLCanvasElement>();
function cleanHouseSprite(img: HTMLImageElement): HTMLCanvasElement {
  const hit = cleanHouseCache.get(img);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = img.naturalWidth || img.width; cv.height = img.naturalHeight || img.height;
  const c2 = cv.getContext('2d')!;
  c2.drawImage(img, 0, 0);
  try {
    const id = c2.getImageData(0, 0, cv.width, cv.height);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      if (Math.abs(d[i] - 80) < 16 && Math.abs(d[i + 1] - 83) < 16 && Math.abs(d[i + 2] - 79) < 16) d[i + 3] = 0;
    }
    c2.putImageData(id, 0, 0);
  } catch { /* tainted canvas: keep sprite as-is */ }
  cleanHouseCache.set(img, cv);
  return cv;
}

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
  // v270: every house sprite as actually drawn (footprint houses,
  // lined-up square houses, mobile homes), recorded during the
  // static bake so street names can stay off houses and people
  // can be kept off houses. Grid = spatial lookup by 32m cell.
  const houseRectsRef = useRef<Array<{ x: number; y: number; half: number }>>([]);
  const houseGridRef = useRef<Map<string, Array<{ x: number; y: number; half: number }>>>(new Map());
  const houseRectsSigRef = useRef('');
  // v490: driveway + mid-block parking-lot car spots, recorded
  // during the static bake (where the concrete/asphalt is drawn
  // beside/behind the lined-up houses) so the parked-vehicle
  // spawner can put cars in them. kind: 'driveway' | 'lot'.
  const parkSpotsRef = useRef<Array<{ x: number; y: number; ang: number; kind: string; ex: number; ey: number }>>([]);
  // v493 STOP DISAPPEAR/REAPPEAR (his order): houses/driveways/lots
  // used to be re-decided every static bake from whichever roads were
  // in the bake window, in road order -- walking changed the window,
  // so a house that won its lot in one bake lost it in the next and
  // vanished, then came back. Now once a house/driveway/lot is
  // placed it is REMEMBERED in world coordinates and redrawn from
  // the store every bake; new candidates must fit around what is
  // already there. Pruned only >700m away (far off-screen).
  const houseStoreRef = useRef<{ houses: Map<string, any>; drives: Map<string, any>; lots: Map<string, any> }>({ houses: new Map(), drives: new Map(), lots: new Map() });
  // v493: same driveway/lot spot keeps the SAME car (kind+color)
  // when he walks away and comes back, instead of a counter roll
  // putting a different car there.
  const spotCarRef = useRef<Map<string, { kind: string; color: string }>>(new Map());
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
  // WEAPONS: Fist Slot 0, Pistol Slot 1 (v254), Machine Gun
  // Slot 2 (v257, rapid-fire, found in crates across most areas),
  // Flamethrower Slot 3 (v259, hold R2 continuous flame, sets
  // people/cars on fire, found in back alleys). v260: LONGER
  // stream (~26m) drawn with the 2 flame pictures extracted from
  // his reference image, bouncing back and forth to animate.
  // No tracer line, no target/auto-aim: he shoots exactly where he
  // faces, really fast bullets with his flame/smoke animation.
  // Shotgun Slot 5 (v263, pump, 8-pellet spread, short range,
  // devastating up close, found at farms / trailer parks / bars).
  // Grenade Slot 6 (v264, thrown arc, bounces/rolls, 2.2s fuse,
  // blast blows up people/vehicles, warehouses + auto shops).
  // Car Bomb Slot 7 (v267, R2 plants it on a car, R2 again
  // detonates it remotely, car lots + auto shops).
  // v268: the car actually BLOWS UP -- fireball + debris over the
  // car, then a blackened crooked WRECK with flames/smoke ON TOP,
  // undrivable. Rocket/grenade blasts wreck cars instantly too.
  // v269: ALL gang members armed -- half pistol, half machine
  // gun, gun visible in hand; hostile/rival/officer fights they
  // SHOOT from range instead of punching. Player 100 HP life bar.
  // v275: KILL DROPS -- dead drop money, gun carriers (gang /
  // officer) drop their gun. Walk over money to take it; walk
  // over a gun: no gun yet = pick up the gun, have it = ammo.
  // v429 his drop rules: cops drop pistols only (no money);
  // dealers drop the most money, criminals the least; gangs
  // barely drop money, mainly pistols/machine guns; only some
  // rich and regular people drop money, the rest drop none.
  // v436 MELEE: Bat (swing R2, ballparks/stadiums/schools/
  // bars/dollar stores, shop $50). Heli after melee.
  // v439 MELEE: Knife, better than bat (power 2) -- replaces
  // fist OR bat in Slot 0; bat pickup then stays in world.
  // Bars/clubs/warehouses/dollar stores, shop $80.
  // v442 MELEE: Crowbar, better than machete (power 4) --
  // replaces fist/bat/knife/machete in Slot 0. Auto shops/
  // warehouses/car lots/dollar stores, shop $150.
  // v443 MELEE: Nightstick, better than crowbar (power 5) --
  // brass knuckles skipped. Police stations/prisons/dollar
  // stores, shop $180.
  // v445 MELEE: Chainsaw, better than golf club (power 7,
  // last melee) -- replaces every weaker melee in Slot 0.
  // Farms/warehouses/auto shops/dollar stores, shop $250.
  // v437: a melee weapon REPLACES the fist in Slot 0 -- one
  // melee only, no separate melee slot. A better melee
  // replaces the weaker one held; a weaker/equal one never
  // downgrades him. Selling the melee brings the fist back.
  // L2 weapon wheel: hold L2, stick picks any of the 8 slots,
  // release L2 to equip; touch L2 pill + joystick, keyboard E).
  const weaponRef = useRef<{ slot: number; hasPistol: boolean; pistolAmmo: number; mag: number; hasMG: boolean; mgAmmo: number; mgMag: number; hasFlame: boolean; flameFuel: number; flameTank: number; hasRocket: boolean; rocketAmmo: number; rocketMag: number; hasShotgun: boolean; shotgunAmmo: number; shotgunMag: number; hasGrenade: boolean; grenadeAmmo: number; grenadeMag: number; hasCarBomb: boolean; hasBat: boolean; melee: string; meleePower: number; carBombAmmo: number; carBombArmed: boolean; carBombCar: any; carBombPlayer: boolean; grenades: Array<{ x: number; y: number; vx: number; vy: number; z: number; vz: number; at: number; spin: number }>; rockets: Array<{ x: number; y: number; dx: number; dy: number; angle: number; left: number; at: number }>; blasts: Array<{ x: number; y: number; at: number }>; flameUntil: number; flameAim: number; flameX: number; flameY: number; flameEnd: number; flames: Array<{ x: number; y: number; ox: number; oy: number; vx: number; vy: number; z: number; vz: number; at: number; life: number; seed: number }>; smokes: Array<{ x: number; y: number; vx: number; vy: number; z: number; at: number; life: number; seed: number }>; reloading: boolean; reloadUntil: number; lastShotAt: number; bullets: Array<{ x: number; y: number; dx: number; dy: number; angle: number; left: number; hitPerson: any; hitCar: any; kind?: number; shooter?: any; hitHero?: boolean }>; shots: Array<{ x: number; y: number; angle: number; at: number; kind?: number }>; drops: Array<{ x: number; y: number; kind: string; amount: number; slot: number; at: number }>; blood: Array<{ x: number; y: number; vx: number; vy: number; z: number; vz: number; at: number; seed: number; size: number; drip?: boolean /* v489 falling teardrop */ }>; bloodTrail: Array<{ x: number; y: number; at: number; seed: number; size: number }>; msg: string; msgUntil: number; wheelOpen: boolean; wheelSel: number; tankCannonAt: number; tankTargetX: number; tankTargetY: number; tankTargetOn: boolean; missiles: Array<{ sx: number; sy: number; tx: number; ty: number; at: number; dur: number }>; missileAt: number; missileTubes: number }>({ slot: 0, hasPistol: false, pistolAmmo: 0, mag: 0, hasMG: false, mgAmmo: 0, mgMag: 0, hasFlame: false, flameFuel: 0, flameTank: 0, hasRocket: false, rocketAmmo: 0, rocketMag: 0, hasShotgun: false, shotgunAmmo: 0, shotgunMag: 0, hasGrenade: false, grenadeAmmo: 0, grenadeMag: 0, hasCarBomb: false, hasBat: false, melee: '', meleePower: 0, carBombAmmo: 0, carBombArmed: false, carBombCar: null, carBombPlayer: false, grenades: [], rockets: [], blasts: [], flameUntil: 0, flameAim: 0, flameX: 0, flameY: 0, flameEnd: 26, flames: [], smokes: [], reloading: false, reloadUntil: 0, lastShotAt: 0, bullets: [], shots: [], drops: [], blood: [], bloodTrail: [], msg: '', msgUntil: 0, wheelOpen: false, wheelSel: 0, tankCannonAt: 0, tankTargetX: 0, tankTargetY: 0, tankTargetOn: false, missiles: [], missileAt: 0, missileTubes: 12 });
  // v437 melee ranking: fist = 0, bat = 1, knife = 2, machete = 3, crowbar = 4, nightstick = 5, golf club = 6 (v444), chainsaw = 7 (v445, last melee). Later melee
  // slot in by strength here; equipMelee only ever upgrades.
  const MELEE_POWER: Record<string, number> = { bat: 1, knife: 2, machete: 3, crowbar: 4, nightstick: 5, 'golf club': 6, chainsaw: 7 };
  const equipMelee = (wp: any, id: string) => {
    const power = MELEE_POWER[id] ?? 0;
    // v485 his rule: whatever melee is picked up REPLACES the
    // current melee (even a weaker one). One melee only.
    wp.melee = id; wp.meleePower = power; wp.hasBat = id === 'bat';
    wp.slot = 0; wp.reloading = false; // melee lives in the fist slot
    return true;
  };
  const clearMelee = (wp: any) => { wp.melee = ''; wp.meleePower = 0; wp.hasBat = false; if (wp.slot === 0) wp.slot = 0; }; // fist comes back
  const weaponHudRef = useRef<HTMLButtonElement | null>(null);
  // v269: player life -- 100 hit points + life bar (gang guns
  // shoot him now). WASTED at 0, respawn at hospital full life.
  // v274: money + armor + health/food inventory for the clerk
  // buy/sell window. Starts with $500 cash.
  const playerRef = useRef({ hp: 100, armor: 0, money: 500, food: 0, healthPacks: 0, hitAt: 0, deadUntil: 0, protectUntil: 0, bleedShotAt: 0, nextDripAt: 0 }); // v487 bleedShotAt: shot wound drips till healed full or dead
  const lifeBarRef = useRef<HTMLDivElement | null>(null);
  const lifeTextRef = useRef<HTMLDivElement | null>(null);
  const armorBarRef = useRef<HTMLDivElement | null>(null);
  const armorTextRef = useRef<HTMLDivElement | null>(null);
  const vehNameRef = useRef<HTMLDivElement | null>(null); // v466 fancy vehicle name, 10s fade, outside LIFE box
  const copCarsRef = useRef<any[]>([]);
  // v483 WANTED SIRENS (not stars): 1-5 siren pictures. Crimes add
  // points; 1=2 cops, 2=4 cops+cars, 3=6+SWAT, 4=8+helicopter,
  // 5=military too. On water: police boats, Coast Guard, Navy.
  // Escape unseen and sirens drop one at a time.
  const wantedRef = useRef({ level: 0, points: 0, lastCrimeAt: 0, lastSeenAt: 0, decayAt: 0, lastX: 0, lastY: 30, spawnAt: 0, hotX: 0, hotY: 30, hotR: 0, hotMaxR: 0, outSince: 0, hotLevel: 0, seenNow: false }); // v485 hot circle zone, v507 seenNow = a cop spots him right now
  const sirenRef = useRef<HTMLDivElement | null>(null);
  const wantedUnitsRef = useRef<any[]>([]); // SWAT/heli/military/boats
  // v316 LAW: one active violator at a time. Player crimes always
  // dispatch the nearest cop car; NPC crimes (criminal mugging/
  // stealing, gang fighting, dealer dealing, gang shooting) dispatch
  // when a cop car is in the area. Cop car drives there, officer
  // jumps out (door) and chases on foot, then gets back in.
  const crimeRef = useRef<any>(null);
  const reportCrime = (violator: any, x: number, y: number, kind: string) => {
    const now = performance.now();
    // v507 POLICE SEE ONLY (his order): cops are alerted ONLY if a
    // cop / SWAT / military person or vehicle actually sees it in
    // the viewpoint cone we made (120 degrees where they face,
    // close = all around, houses block foot sight). No witness in
    // the cone = no wanted rise, no dispatch, nothing. They were
    // too strict -- alerted from nowhere.
    const seen507 = (() => {
      const cone = (u: any, range: number, foot: boolean) => {
        const dxs = x - u.x, dys = y - u.y; const ds = Math.hypot(dxs, dys);
        if (ds > range) return false;
        if (ds > 13) { let da = Math.atan2(dys, dxs) - (u.angle || 0); while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2; if (Math.abs(da) > 1.05) return false; }
        if (foot) for (let d = 4; d < ds - 2; d += 3) { const px2 = u.x + dxs / (ds || 1) * d, py2 = u.y + dys / (ds || 1) * d; if (houseRectsRef.current.some((r) => Math.abs(px2 - r.x) < r.half && Math.abs(py2 - r.y) < r.half)) return false; }
        return true;
      };
      return (peopleRef.current as any[]).some((q) => !q.dead && q !== violator && (q.officer || q.wantedRole || (q.kind >= 134 && q.kind <= 149)) && cone(q, 58, true))
        || (copCarsRef.current as any[]).some((c) => !c.stolen && !c.onFire && !c.explodedAt && !c.officerOut && cone(c, 72, false))
        || (wantedUnitsRef.current as any[]).some((u) => cone(u, u.type === 'heli' ? 100 : 72, false));
    })();
    if (!seen507) { if (violator && violator !== 'player' && violator.gang) violator.violatedUntil = now + 45000; return; }
    // v341: only a gang member who actually violated (shooting /
    // gang fighting / shooting police) gets flagged; officers may
    // chase/fight ONLY flagged gang members, never peaceful ones.
    if (violator && violator !== 'player' && violator.gang) violator.violatedUntil = now + 45000;
    if (violator === 'player') { // v483 wanted sirens rise with crimes
      const w = wantedRef.current;
      const pts = kind === 'shoot-police' || kind === 'crash-police' ? 4 : kind === 'shooting' || kind === 'run-over' ? 2 : 1;
      if (now - w.lastCrimeAt > 2500 || w.level === 0) w.points += pts; // no spam-rise from one burst
      w.lastCrimeAt = now; w.lastSeenAt = now; w.decayAt = 0; w.lastX = x; w.lastY = y; w.hotX = x; w.hotY = y; w.outSince = 0;
      const lv = w.points >= 15 ? 5 : w.points >= 10 ? 4 : w.points >= 6 ? 3 : w.points >= 3 ? 2 : 1;
      w.hotMaxR = 80 + lv * 25; w.hotR = w.hotMaxR; if (lv > w.level) { w.level = lv; weaponRef.current.msg = lv >= 5 ? 'MILITARY COMING' : lv >= 4 ? 'HELICOPTER COMING' : lv >= 3 ? 'SWAT COMING' : 'WANTED'; weaponRef.current.msgUntil = now + 2600; }
    }
    const cur = crimeRef.current;
    if (cur && cur.until > now && cur.violator !== violator && violator !== 'player') return; // one at a time, player takes priority
    if (violator !== 'player' && !(copCarsRef.current as any[]).some((c: any) => !c.stolen && !c.onFire && !c.explodedAt && Math.hypot(c.x - x, c.y - y) < 190)) return;
    crimeRef.current = { violator, x, y, kind, at: now, until: now + (violator === 'player' ? 90000 : 45000) };
  };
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
  // v272: STORE INDOORS, Final Fantasy style. Triangle at the front
  // (south) door of a grocery / pharmacy / dollar store / mall goes
  // inside: one FF III/IV room -- checker floor, shelves of goods,
  // counter with a shopkeeper behind it, a customer browsing the
  // aisles, blue FF dialogue window (Triangle talks). Walk south
  // out the door to leave, back to the exact spot he entered from.
  // v273: no name on the store, no speech box.
  // v274: talk to the clerk (Triangle at the counter) and a
  // BUY / SELL inventory window pops up -- guns, health, food
  // and armor, paid with cash. No speech box, just the window.
  const indoorRef = useRef({ active: false, type: 'grocery', name: '', label: 'STORE', x: 8, y: 10.2, angle: Math.PI / 2, moving: false, exitX: 0, exitY: 0, fadeAt: 0, talk: -1, talkAt: 0, crossWas: false, custX: 4, custY: 6.95, custWp: 1, custWait: 0, seed: 7, shopOpen: false, shopTab: 0, shopSel: 0, shopMsg: '', shopMsgUntil: 0, shopUpWas: false, shopDownWas: false, shopLeftWas: false, shopRightWas: false, shopCircleWas: false, shopSquareWas: false, shopRects: [] as any[], shopHudHidden: false });
  // v277: PAUSE MENU -- inventory, map, achievement, online,
  // friends. Options/Start, Esc/P, or the touch PAUSE pill.
  // World freezes behind it (snapshot of the last frame).
  // Achievements track REAL events only (kills by bullet/blast/
  // punch/car, money picked up or earned selling, stores entered,
  // purchases, distance traveled, weapons/cash held) and persist
  // in localStorage. Online/friends are NOT built yet -- honest
  // not-connected screens, no fake players or friends.
  const pauseRef = useRef({ open: false, tab: 0, sel: 0, rects: [] as any[], snap: null as HTMLCanvasElement | null, optWas: false, triWas: false, circWas: false, sqWas: false, upWas: false, downWas: false, leftWas: false, rightWas: false, act: false, msg: '', hudHidden: false, mapZoom: 1, mapPanX: 0, mapPanY: 0, mapScale: 0.2, mapFilter: '', mapTap: null as any, legendSel: 0, l1Was: false, r1Was: false, xWas: false, sqMapWas: false }); // v489 map zoom/pan; v492 legend filter + icon tap
  const statsRef = useRef((() => {
    const base = { kills: 0, gangKills: 0, moneyEarned: 0, storesVisited: 0, purchases: 0, distanceM: 0, weaponsMax: 0, cashMax: 500, lastX: null as number | null, lastY: null as number | null, saveAt: 0 };
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem('slw-stats-v1') : null;
      if (raw) return { ...base, ...JSON.parse(raw), lastX: null, lastY: null, saveAt: 0 };
    } catch {}
    return base;
  })());
  const saveStats = () => {
    try {
      const st: any = statsRef.current;
      window.localStorage.setItem('slw-stats-v1', JSON.stringify({ kills: st.kills, gangKills: st.gangKills, moneyEarned: st.moneyEarned, storesVisited: st.storesVisited, purchases: st.purchases, distanceM: Math.round(st.distanceM), weaponsMax: st.weaponsMax, cashMax: st.cashMax }));
    } catch {}
  };
  const bumpStat = (key: string, amt: number, gang?: any) => {
    const st: any = statsRef.current;
    st[key] = (st[key] || 0) + amt;
    if (key === 'kills' && gang) st.gangKills += amt;
    saveStats();
  };
  const railwaysRef = useRef<number[][][]>([]);
  const terrainRef = useRef<Terrain[]>([]);
  const vehiclesRef = useRef<{x:number;y:number}[]>([]);
  const intersectionsRef = useRef<{ roads: number[][][]; list: { x: number; y: number; arms: { dx: number; dy: number }[] }[] } | null>(null);
  const busStateRef = useRef(new Map<string, { pos: number; dir: number; dwell: number }>());
  const lastFrameRef = useRef(0);
  const lampCacheRef = useRef<{ key: string; lamps: Array<{ x: number; y: number; dx: number; dy: number }> } | null>(null); // v309 street lights
  const bakeRef = useRef<{ canvas: HTMLCanvasElement; cx: number; cy: number; pxPerM: number; roads: number; terrain: number; buildings: number; imgs: number; funParks: number; trailers: number; labels: number; at?: number } | null>(null);
  const pedCacheRef = useRef<any>(null); // v339 cached road-sample grid + walk points
  const hubAtRef = useRef(0); // v339 minimap throttle
  const gangCheckRef = useRef(0); const harassCheckRef = useRef(0); // v339 throttled assignment checks
  const routeGeomRef = useRef(new WeakMap<object, any>()); // v339 cached route geometry
  const heroRef = useRef<any>({ x: 0, y: 30, angle: 0, moving: false, alt: 0, vs: 0, supportAlt: 0 });
  // v492 GPS: press a legend type on the pause map to show that
  // type's buildings closest to the player; press a building icon
  // on the map and a GPS line pops up in the game, routed along
  // the real roads from the player to that building. The route
  // re-routes as he moves and clears when he arrives.
  const gpsRef = useRef<any>({ active: false, label: '', glyph: '', color: '#1f8ac9', x: 0, y: 0, route: [] as Array<[number, number]>, dist: 0, routeAt: 0, fromX: 0, fromY: 0, roads: null as any, graph: null as any, graphRoads: null as any });
  const computeGpsRoute = () => {
    const gps = gpsRef.current;
    if (!gps.active) return;
    const hero = heroRef.current;
    const roads = roadsRef.current;
    gps.routeAt = performance.now(); gps.fromX = hero.x; gps.fromY = hero.y; gps.roads = roads;
    const direct: Array<[number, number]> = [[hero.x, hero.y], [gps.x, gps.y]];
    if (!roads.length) { gps.route = direct; gps.dist = Math.hypot(gps.x - hero.x, gps.y - hero.y); return; }
    // road graph cached per roads load (shared OSM nodes, like traffic)
    if (!gps.graph || gps.graphRoads !== roads) {
      const nodes = new Map<string, { x: number; y: number }>();
      const adj = new Map<string, Array<[string, number]>>();
      const seen = new Set<string>();
      const keyOf = (x: number, y: number) => Math.round(x / 2) + ':' + Math.round(y / 2);
      const addEdge = (ka: string, kb: string, wgt: number) => {
        const ek = ka < kb ? ka + '|' + kb : kb + '|' + ka;
        if (seen.has(ek)) return; seen.add(ek);
        if (!adj.has(ka)) adj.set(ka, []); if (!adj.has(kb)) adj.set(kb, []);
        adj.get(ka)!.push([kb, wgt]); adj.get(kb)!.push([ka, wgt]);
      };
      for (const line of roads) {
        for (let i = 0; i + 1 < line.length; i++) {
          const [ax, ay] = line[i]; const [bx, by] = line[i + 1];
          const segLen = Math.hypot(bx - ax, by - ay);
          if (segLen < 2) continue;
          const ka = keyOf(ax, ay), kb = keyOf(bx, by);
          if (ka === kb) continue;
          if (!nodes.has(ka)) nodes.set(ka, { x: ax, y: ay });
          if (!nodes.has(kb)) nodes.set(kb, { x: bx, y: by });
          addEdge(ka, kb, segLen);
        }
      }
      { // bridge small gaps so the route does not detour around a seam
        const cell = 14;
        const grid = new Map<string, string[]>();
        for (const [k, n] of nodes) {
          const gk = Math.floor(n.x / cell) + ':' + Math.floor(n.y / cell);
          if (!grid.has(gk)) grid.set(gk, []);
          grid.get(gk)!.push(k);
        }
        const nearKeys = (x: number, y: number) => {
          const out: string[] = [];
          const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
          for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(grid.get((gx + i) + ':' + (gy + j)) || []));
          return out;
        };
        for (const [k, n] of nodes) {
          for (const ok of nearKeys(n.x, n.y)) {
            if (ok <= k) continue;
            const o = nodes.get(ok)!;
            const d = Math.hypot(o.x - n.x, o.y - n.y);
            if (d > 2.5 && d < 13) addEdge(k, ok, d + 3);
          }
        }
        for (const line of roads) {
          for (let i = 0; i + 1 < line.length; i++) {
            const [ax, ay] = line[i]; const [bx, by] = line[i + 1];
            const segLen = Math.hypot(bx - ax, by - ay);
            if (segLen < 18) continue;
            const ka = keyOf(ax, ay), kb = keyOf(bx, by);
            const steps = Math.min(24, Math.floor(segLen / 12));
            for (let st = 1; st < steps; st++) {
              const sx2 = ax + (bx - ax) * (st / steps), sy2 = ay + (by - ay) * (st / steps);
              for (const ok of nearKeys(sx2, sy2)) {
                if (ok === ka || ok === kb) continue;
                const o = nodes.get(ok)!;
                const dx = bx - ax, dy = by - ay; const len2 = dx * dx + dy * dy || 1;
                const tt = Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.y - ay) * dy) / len2));
                const qx = ax + dx * tt, qy = ay + dy * tt;
                const d = Math.hypot(o.x - qx, o.y - qy);
                if (d < 11 && tt > 0.04 && tt < 0.96) {
                  addEdge(ok, ka, d + tt * segLen + 2);
                  addEdge(ok, kb, d + (1 - tt) * segLen + 2);
                }
              }
            }
          }
        }
      }
      gps.graph = { nodes, adj, keyOf }; gps.graphRoads = roads;
    }
    const { nodes, adj, keyOf } = gps.graph;
    // nearest point on any road segment (route starts/ends there)
    const nearestSeg = (px: number, py: number) => {
      let best: any = null;
      for (const line of roads) {
        for (let i = 0; i + 1 < line.length; i++) {
          const [ax, ay] = line[i]; const [bx, by] = line[i + 1];
          if (px < Math.min(ax, bx) - 260 || px > Math.max(ax, bx) + 260) continue;
          if (py < Math.min(ay, by) - 260 || py > Math.max(ay, by) + 260) continue;
          const dx = bx - ax, dy = by - ay; const len2 = dx * dx + dy * dy || 1;
          const tt = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
          const qx = ax + dx * tt, qy = ay + dy * tt;
          const d = Math.hypot(px - qx, py - qy);
          if (!best || d < best.d) best = { d, x: qx, y: qy, ka: keyOf(ax, ay), kb: keyOf(bx, by), ax, ay, bx, by };
        }
      }
      return best;
    };
    const start = nearestSeg(hero.x, hero.y);
    const end = nearestSeg(gps.x, gps.y);
    if (!start || !end || !nodes.has(start.ka) || !nodes.has(end.ka)) { gps.route = direct; gps.dist = Math.hypot(gps.x - hero.x, gps.y - hero.y); return; }
    // Dijkstra from both ends of the start segment to both ends of
    // the end segment (binary heap; graph is the loaded road net)
    const distM = new Map<string, number>(); const prev = new Map<string, string>();
    const heap: Array<[number, string]> = [];
    const pushH = (d: number, k: string) => { heap.push([d, k]); let i = heap.length - 1; while (i > 0) { const par = (i - 1) >> 1; if (heap[par][0] <= heap[i][0]) break; [heap[par], heap[i]] = [heap[i], heap[par]]; i = par; } };
    const popH = (): [number, string] | undefined => { const top = heap[0]; const last = heap.pop(); if (heap.length && last) { heap[0] = last; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    const seed = (k: string, d: number) => { if (d < (distM.get(k) ?? Infinity)) { distM.set(k, d); pushH(d, k); } };
    seed(start.ka, Math.hypot(start.x - start.ax, start.y - start.ay));
    seed(start.kb, Math.hypot(start.x - start.bx, start.y - start.by));
    const goals = new Set([end.ka, end.kb]);
    let found = '';
    while (heap.length) {
      const cur = popH(); if (!cur) break;
      const [d, k] = cur;
      if (d > (distM.get(k) ?? Infinity)) continue;
      if (goals.has(k)) { found = k; break; }
      for (const [nk, wgt] of adj.get(k) || []) {
        const nd = d + wgt;
        if (nd < (distM.get(nk) ?? Infinity)) { distM.set(nk, nd); prev.set(nk, k); pushH(nd, nk); }
      }
    }
    if (!found) { gps.route = direct; gps.dist = Math.hypot(gps.x - hero.x, gps.y - hero.y); return; }
    const keys: string[] = [];
    let ck: string | undefined = found;
    while (ck) { keys.unshift(ck); ck = prev.get(ck); }
    const pts: Array<[number, number]> = [[hero.x, hero.y], [start.x, start.y]];
    for (const k of keys) { const n = nodes.get(k); if (n) pts.push([n.x, n.y]); }
    pts.push([end.x, end.y], [gps.x, gps.y]);
    // drop near-duplicate points so the line stays clean
    const clean: Array<[number, number]> = [];
    for (const pt of pts) {
      const last = clean[clean.length - 1];
      if (!last || Math.hypot(pt[0] - last[0], pt[1] - last[1]) > 3.5) clean.push(pt);
    }
    if (clean.length < 2) clean.push([gps.x, gps.y]);
    gps.route = clean;
    let total = 0;
    for (let i = 0; i + 1 < clean.length; i++) total += Math.hypot(clean[i + 1][0] - clean[i][0], clean[i + 1][1] - clean[i][1]);
    gps.dist = total;
  };
  const setGps = (label: string, glyph: string, color: string, x: number, y: number) => {
    const gps = gpsRef.current;
    gps.active = true; gps.label = label; gps.glyph = glyph; gps.color = color; gps.x = x; gps.y = y;
    computeGpsRoute();
  };
  const inputRef = useRef({ x: 0, y: 0, run: false, cross: false, triangle: false, circle: false, square: false, r2: false, r2Touch: false, circleTouch: false, squareTouch: false, l1Touch: false, r1Touch: false, xTouch: false, circleBtnTouch: false, r3Touch: false, l3Touch: false, handbrake: false, liftKey: 0, l2: false, l2Touch: false, l2Key: false, pauseKey: false, aimAngle: 0, crouch: false, camKey: false, hornKey: false, fireKey: false, aimKey: false, prevKey: false, nextKey: false, lookBehind: false, rx: 0, ry: 0, kx: 0, ky: 0, punchAt: 0, jumpAt: 0, reloadAt: 0, xWas: false, circleWas: false, squareWas: false });
  // v280: REGULAR CAB SHORT BED pickup trucks parked on streets
  // around the player (blue/red/white/black). carRef = the vehicle
  // he is in / last used (sedan or a pickup); each vehicle carries
  // its own health/fire/wreck fields and carFireRef points at the
  // active one, so damage/fire/wreck/car-bomb code works the same
  // for the truck. Enter the nearest vehicle with Triangle.
  const carRef = useRef<any>({ x: -1.5, y: 27.5, angle: -0.66, speed: 0, driving: false, kind: 'sedan', color: 'red', health: 100, onFire: false, fireAt: 0, explodedAt: 0, outAt: 0, stolen: false });
  const sedanRef = useRef<any>(null);
  const pickupsRef = useRef<any[]>([]);
  const trafficRef = useRef<any[]>([]); // v489 ambient traffic driving the roads (right-hand lanes)
  if (!sedanRef.current) { sedanRef.current = carRef.current; (carFireRef as any).current = carRef.current; }
  const allVehicles = () => [sedanRef.current, ...pickupsRef.current, ...trafficRef.current].filter(Boolean); // v489 traffic cars enter/draw/collide like parked
  // v497 NO STACKED CARS + CRASH DURABILITY (his order): every moving
  // vehicle (traffic, police/wanted responders, fire truck, criminal
  // driver, player) separates from every other vehicle body -- capsule
  // bodies (segment + radius by kind), pushed apart by mass, never
  // overlapping/stacking. Durability = the per-kind health each vehicle
  // already spawns with (bicycle 50 ... sedan ~140 ... SUV/pickup ~170
  // ... truck/bus ~210-260 ... SWAT/armored 340 ... APC 380 ... tank
  // 600); crash damage scales with closing speed and relative strength
  // (hitting a tank hurts the car far more than the tank), accumulates,
  // smokes under 45% health, catches fire at 0, then blows up on the
  // existing fire timer. Light taps do almost nothing.
  const vehKindOf = (v: any): string => v.kind || (v.type === 'swat' ? 'swattruck' : v.type === 'tank' ? 'tank' : v.type === 'military' || v.type === 'military2' ? 'militarytruck' : v.type === 'heli' ? 'policehelicopter' : v.type === 'navy' ? 'tugboat' : v.type && (v.type.startsWith('boat') || v.type === 'coast') ? 'speedboat' : (copCarsRef.current as any[]).includes(v) ? 'policesedan' : v === fireTruckRef.current ? 'firetruck' : 'sedan');
  const vehBody = (v: any) => { const k = vehKindOf(v);
    if (k === 'cargoship') return { half: 11, r: 2.6 };
    if (k === 'tugboat' || k === 'yacht') return { half: 5.6, r: 1.8 };
    if (k.includes('boat') || k === 'pontoon' || k === 'sailboat') return { half: 4.4, r: 1.5 };
    if (k.includes('helicopter') || k.includes('plane') || k === 'jet' || k === 'glider' || k === 'biplane' || k === 'cropduster' || k === 'fighterjet') return { half: 5.2, r: 1.7 };
    if (k === 'citybus' || k === 'schoolbus' || k === 'semi') return { half: 6.0, r: 1.45 };
    if (k === 'tank' || k === 'apc' || k === 'missilelauncher' || k === 'swattruck' || k === 'armoredtruck' || k === 'firetruck' || k === 'bulldozer' || k === 'excavator' || k === 'wheelloader' || k === 'steamroller') return { half: 4.5, r: 1.55 };
    if (k === 'ambulance' || k.includes('truck') || k.includes('van') || k === 'rv' || k === 'flatbed' || k === 'limousine' || k === 'hearse' || k === 'cementmixer' || k === 'cranetruck' || k === 'backhoe' || k === 'telehandler') return { half: 4.5, r: 1.35 };
    if (k.includes('suv') || k.includes('pickup') || k === 'humvee' || k === 'militaryjeep' || k === 'crossover' || k === 'minivan' || k === 'monstertruck' || k === 'mudtruck' || k === 'offroadtruck' || k === 'bajatruck' || k === 'rockcrawler') return { half: 3.9, r: 1.25 };
    if (k.includes('motorcycle') || k === 'chopper' || k === 'sportbike' || k === 'dirtbike' || k === 'scooter' || k === 'moped' || k === 'bicycle' || k === 'touringbicycle' || k === 'trike') return { half: 1.8, r: 0.55 };
    if (k === 'atv' || k === 'golfcart' || k === 'forklift' || k === 'dunebuggy' || k === 'sidebyside') return { half: 2.3, r: 0.95 };
    return { half: 3.6, r: 1.15 }; };
  // v508 CAR STUCK (his order): gap between two vehicle body
  // capsules (negative = bodies overlap). The player car used to
  // test a 5.6m bubble around its center+front point (9m for route
  // vehicles): any car parked beside it in a lot/driveway sat
  // inside that bubble, so EVERY move -- forward, reverse, slide --
  // was blocked and speed zeroed. Stuck for good. Now only real
  // body contact blocks, and only while closing on it, so he can
  // always drive/reverse/slide away from a car he is touching.
  const vehCapsuleGap = (a: any, ax: number, ay: number, aAng: number, b: any, bBody?: { half: number; r: number }) => {
    const ba = vehBody(a), bb = bBody || vehBody(b);
    const ea = Math.max(0, ba.half - ba.r), eb = Math.max(0, bb.half - bb.r);
    const cax = Math.cos(aAng), cay = Math.sin(aAng), cbx = Math.cos(b.angle || 0), cby = Math.sin(b.angle || 0);
    let best = 1e9;
    for (const ta of [-1, -0.5, 0, 0.5, 1]) for (const tb of [-1, -0.5, 0, 0.5, 1]) {
      const dd = Math.hypot((b.x + cbx * eb * tb) - (ax + cax * ea * ta), (b.y + cby * eb * tb) - (ay + cay * ea * ta));
      if (dd < best) best = dd;
    }
    return best - (ba.r + bb.r);
  };

  // v499 NO CARS THROUGH HOUSES (his order): every ground vehicle
  // body (capsule samples: front/rear/sides, semi trailer too) is
  // tested against every drawn house rectangle + placed sprite
  // building before it moves -- player, traffic, cop cars, wanted
  // SWAT/military/tank, fire truck, ambulance, criminal driver.
  // Before, only the player's center+front point checked, and the
  // responders drove straight at their target through houses.
  // A vehicle that STARTS overlapping (fire truck/ambulance spawn
  // at their station/hospital, driveway car beside a house) may
  // move only if it does not overlap MORE, so it can drive out
  // but never deeper in.
  const vehPointInBuilding = (x: number, y: number) => {
    const cell = houseGridRef.current.get(Math.floor(x / 32) + ',' + Math.floor(y / 32));
    if (cell) for (const r of cell) if (Math.abs(x - r.x) <= r.half + 0.35 && Math.abs(y - r.y) <= r.half + 0.35) return true;
    const placedLists = [gasRef.current, whackRef.current, burgerRef.current, tacoRef.current, dizzyRef.current, pizzaRef.current, cfkRef.current, dinerRef.current, gasEatRef.current, policeRef.current, prisonRef.current, hospitalRef.current, fireRef.current, groceryRef.current, pharmacyRef.current, carLotRef.current, mallRef.current, motelRef.current, hotelRef.current, barRef.current, clubRef.current, airportRef.current, schoolRef.current, collegeRef.current, stadiumRef.current, funParkRef.current, libraryRef.current, dollarRef.current, bankRef.current];
    let sig = 0; for (const l of placedLists) sig += l.length * 131 + (l[0] ? Math.round(l[0].x) : 0);
    if ((vehPointInBuilding as any)._sig !== sig) {
      (vehPointInBuilding as any)._sig = sig;
      const grid = new Map<string, any[]>();
      for (const list of placedLists) for (const g of list) {
        const k = Math.floor(g.x / 32) + ',' + Math.floor(g.y / 32);
        const arr = grid.get(k); if (arr) arr.push(g); else grid.set(k, [g]);
      }
      (vehPointInBuilding as any)._grid = grid;
    }
    const gx0 = Math.floor(x / 32), gy0 = Math.floor(y / 32);
    for (let gx = gx0 - 1; gx <= gx0 + 1; gx++) for (let gy = gy0 - 1; gy <= gy0 + 1; gy++) {
      const c2 = (vehPointInBuilding as any)._grid.get(gx + ',' + gy);
      if (c2) for (const g of c2) if (Math.abs(g.x - x) < 10.2 && g.y - y < 10.2 && g.y - y > -8.6) return true;
    }
    return false;
  };
  const vehHouseHits = (v: any, x: number = v.x, y: number = v.y, angle: number = v.angle || 0) => {
    if ((v.alt || 0) > 2.5) return 0; // flying over a house is fine
    const b = vehBody(v); const ext = Math.max(0, b.half - b.r);
    const ca = Math.cos(angle), sa = Math.sin(angle);
    let hits = 0;
    for (const t of [-1, -0.5, 0, 0.5, 1]) for (const lat of [-0.85, 0, 0.85]) {
      const px = x + ca * ext * t - sa * b.r * lat;
      const py = y + sa * ext * t + ca * b.r * lat;
      if (vehPointInBuilding(px, py)) hits++;
    }
    if (v.kind === 'semi' && v.trX !== undefined) { // trailer body too
      const ta = v.trAngle || 0, tc = Math.cos(ta), ts = Math.sin(ta);
      const tx0 = v.trX + (x - v.x), ty0 = v.trY + (y - v.y);
      for (const t of [-1, 0, 1]) for (const lat of [-0.85, 0.85]) {
        if (vehPointInBuilding(tx0 + tc * 4.6 * t - ts * 1.3 * lat, ty0 + ts * 4.6 * t + tc * 1.3 * lat)) hits++;
      }
    }
    return hits;
  };
  const vehMoveOk = (v: any, nx: number, ny: number, angle: number = v.angle || 0) => {
    const cur = vehHouseHits(v);
    const dist = Math.hypot(nx - v.x, ny - v.y);
    const steps = Math.max(1, Math.ceil(dist / 2)); // no tunneling at speed
    for (let i = 1; i <= steps; i++) {
      const hits = vehHouseHits(v, v.x + (nx - v.x) * i / steps, v.y + (ny - v.y) * i / steps, angle);
      if (hits > cur) return false;
    }
    return true;
  };
  // Drive toward a target, steering around houses/buildings
  // instead of through them. Returns true if it moved.
  const steerVehMove = (v: any, tx: number, ty: number, step: number, extraBlocked?: (x: number, y: number) => boolean) => {
    const dx = tx - v.x, dy = ty - v.y; const d = Math.hypot(dx, dy);
    if (d < 0.01 || step <= 0) return false;
    const base = Math.atan2(dy, dx);
    let best: any = null;
    for (const off of [0, 0.55, -0.55, 1.1, -1.1, 1.65, -1.65]) {
      const ang = base + off;
      const nx = v.x + Math.cos(ang) * Math.min(step, d + step * 0.5);
      const ny = v.y + Math.sin(ang) * Math.min(step, d + step * 0.5);
      if (extraBlocked && extraBlocked(nx, ny)) continue;
      if (!vehMoveOk(v, nx, ny, ang)) continue;
      const score = Math.hypot(tx - nx, ty - ny) + Math.abs(off) * 2.2;
      if (!best || score < best.score) best = { nx, ny, ang, score };
      if (off === 0) break; // straight line clear: take it
    }
    if (!best) return false;
    v.x = best.nx; v.y = best.ny; v.angle = best.ang;
    return true;
  };
  const vehMaxHealth = (v: any) => { if (!v.maxHealth) { const k = vehKindOf(v);
      v.maxHealth = v.health && v.health > 20 ? v.health
        : k === 'tank' ? 600 : k === 'apc' ? 380 : k === 'swattruck' || k === 'armoredtruck' ? 340
        : k === 'firetruck' || k === 'hazmattruck' ? 320 : k === 'humvee' || k === 'militarytruck' ? 240
        : k === 'policesedan' || k === 'policesuv' ? 175 : k.includes('boat') ? 170 : 140;
      if (!v.health || v.health <= 20) v.health = v.maxHealth; }
    return v.maxHealth; };
  const applyCrashDamage = (v: any, dmg: number) => { if (!v || v.explodedAt || v.onFire || dmg <= 0) return;
    // v506 at least 10 crash hits before fire (his order): one hit
    // can never take more than a tenth of full health, however hard
    // the crash -- weaker hits take more than 10. Shooting/explosions
    // are not crash damage and keep their own paths.
    vehMaxHealth(v); v.health -= Math.min(dmg, vehMaxHealth(v) / 10);
    if (v.health <= 0) { v.health = 0; v.onFire = true; v.fireAt = performance.now(); } };
  const crashBase = (closing: number) => closing <= 3.5 ? 0 : Math.pow(closing - 3, 1.35) * 2.2;
  const resolveVehicleCollisions = () => {
    const nowR = performance.now(); const heroR = heroRef.current;
    const list: any[] = [...allVehicles(), ...(copCarsRef.current as any[]),
      ...(wantedUnitsRef.current as any[]).filter((u: any) => u.type !== 'heli')];
    if (fireTruckRef.current) list.push(fireTruckRef.current);
    if (ambulanceRef.current) list.push(ambulanceRef.current); // v499 ambulance separates + house-checked like the rest
    const near = list.filter((v: any) => v && Math.abs(v.x - heroR.x) < 175 && Math.abs(v.y - heroR.y) < 175 && (v.alt || 0) < 2.5);
    // velocity from last resolve (cops/responders carry no speed field)
    for (const v of near) { // resolver runs twice a frame: sample velocity over >=20ms windows only, else closing speed reads as noise
      if (v._px === undefined) { v._vx = Math.cos(v.angle || 0) * (v.speed || 0); v._vy = Math.sin(v.angle || 0) * (v.speed || 0); }
      else if (nowR - (v._pt || 0) >= 20) { const dtv = (nowR - v._pt) / 1000;
        v._vx = Math.max(-42, Math.min(42, (v.x - v._px) / dtv));
        v._vy = Math.max(-42, Math.min(42, (v.y - v._py) / dtv)); }
      vehMaxHealth(v); }
    const grid = new Map<string, any[]>();
    for (const v of near) { const k = Math.floor(v.x / 18) + ',' + Math.floor(v.y / 18);
      const arr = grid.get(k); if (arr) arr.push(v); else grid.set(k, [v]); }
    const segPt = (v: any, b: any, t: number): [number, number] => { const ext = Math.max(0, b.half - b.r);
      return [v.x + Math.cos(v.angle || 0) * ext * t, v.y + Math.sin(v.angle || 0) * ext * t]; };
    for (let pass = 0; pass < 2; pass++) {
      for (const a of near) {
        const ba = vehBody(a); const gx = Math.floor(a.x / 18), gy = Math.floor(a.y / 18);
        for (let cx2 = gx - 1; cx2 <= gx + 1; cx2++) for (let cy2 = gy - 1; cy2 <= gy + 1; cy2++) {
          for (const b of grid.get(cx2 + ',' + cy2) ?? []) {
            if (b === a || near.indexOf(b) <= near.indexOf(a)) continue;
            const ka = vehKindOf(a), kb = vehKindOf(b);
            const boatA = ka.includes('boat') || ka === 'pontoon' || ka === 'sailboat' || ka === 'tugboat' || ka === 'cargoship' || ka === 'yacht';
            const boatB = kb.includes('boat') || kb === 'pontoon' || kb === 'sailboat' || kb === 'tugboat' || kb === 'cargoship' || kb === 'yacht';
            if (boatA !== boatB) continue; // boats and road cars are different water/land
            const bb = vehBody(b);
            if (Math.abs(b.x - a.x) > ba.half + bb.half + 2 || Math.abs(b.y - a.y) > ba.half + bb.half + 2) continue;
            // closest points between the two body capsules
            let bestD = 1e9, pax = a.x, pay = a.y, pbx = b.x, pby = b.y;
            for (const ta of [-1, -0.5, 0, 0.5, 1]) { const [ax2, ay2] = segPt(a, ba, ta);
              for (const tb of [-1, -0.5, 0, 0.5, 1]) { const [bx2, by2] = segPt(b, bb, tb);
                const dd = Math.hypot(bx2 - ax2, by2 - ay2);
                if (dd < bestD) { bestD = dd; pax = ax2; pay = ay2; pbx = bx2; pby = by2; } } }
            const minD = ba.r + bb.r;
            if (bestD >= minD) continue;
            let nx = pbx - pax, ny = pby - pay; const nl = Math.hypot(nx, ny);
            if (nl < 0.01) { nx = b.x - a.x; ny = b.y - a.y; const l2 = Math.hypot(nx, ny) || 1; nx /= l2; ny /= l2; }
            else { nx /= nl; ny /= nl; }
            const overlap = minD - bestD + 0.04;
            const massA = vehMaxHealth(a) * (a === carRef.current && a.driving ? 2 : Math.hypot(a._vx, a._vy) < 0.4 ? 3 : 1);
            const massB = vehMaxHealth(b) * (b === carRef.current && b.driving ? 2 : Math.hypot(b._vx, b._vy) < 0.4 ? 3 : 1);
            const shareA = massB / (massA + massB), shareB = massA / (massA + massB);
            // v499 separation never shoves a vehicle into a house:
            // the other vehicle takes the whole push, or neither moves
            let sA = shareA, sB = shareB;
            const aOk = vehMoveOk(a, a.x - nx * overlap * sA, a.y - ny * overlap * sA);
            const bOk = vehMoveOk(b, b.x + nx * overlap * sB, b.y + ny * overlap * sB);
            if (!aOk && bOk) { sA = 0; sB = 1; } else if (!bOk && aOk) { sB = 0; sA = 1; }
            else if (!aOk && !bOk) { sA = 0; sB = 0; }
            a.x -= nx * overlap * sA; a.y -= ny * overlap * sA;
            b.x += nx * overlap * sB; b.y += ny * overlap * sB;
            // crash damage once per impact, by closing speed + strength
            const closing = -((b._vx - a._vx) * nx + (b._vy - a._vy) * ny);
            if (pass === 0 && closing > 3.5 && nowR - (a._crashAt || 0) > 450 && nowR - (b._crashAt || 0) > 450) {
              a._crashAt = nowR; b._crashAt = nowR;
              const base = crashBase(closing);
              applyCrashDamage(a, base * Math.max(0.35, Math.min(2.6, Math.sqrt(vehMaxHealth(b) / vehMaxHealth(a)))));
              applyCrashDamage(b, base * Math.max(0.35, Math.min(2.6, Math.sqrt(vehMaxHealth(a) / vehMaxHealth(b)))));
              if (typeof a.speed === 'number') a.speed *= 0.35;
              if (typeof b.speed === 'number') b.speed *= 0.35;
              a._holdUntil = nowR + 350; b._holdUntil = nowR + 350; // responders stop, queue, don't pile in
            }
          }
        }
      }
    }
    for (const v of near) { if (v._px === undefined || nowR - (v._pt || 0) >= 20) { v._px = v.x; v._py = v.y; v._pt = nowR; }
      if (v === carRef.current && v.driving) { heroR.x = v.x; heroR.y = v.y; }
      if (v.driver && (v.driver.act === 'drive' || v.driver.act === 'driverSit')) { v.driver.x = v.x; v.driver.y = v.y; }
      if (v.passenger && v.passenger.act === 'passengerSit') { v.passenger.x = v.x; v.passenger.y = v.y; } }
  };
  // v289 DOORS: door swings open on the side the person uses,
  // person steps in/out, door closes. 1400ms: open 0-500, step
  // 350-900, close 900-1400. side +1 = local +y side of sprite.
  const doorSideFor = (v: any, px: number, py: number) => ((px - v.x) * Math.sin(v.angle) - (py - v.y) * Math.cos(v.angle)) >= 0 ? 1 : -1;
  const doorPosFor = (v: any, side: number): [number, number] => (v.kind === 'policehelicopter' || v.kind === 'newshelicopter' || v.kind === 'medicalhelicopter' || v.kind === 'militaryhelicopter' || v.kind === 'tourhelicopter' || v.kind === 'cargohelicopter' || v.kind === 'smallplane' || v.kind === 'seaplane' || v.kind === 'jet' || v.kind === 'cargoplane' || v.kind === 'fighterjet' || v.kind === 'cropduster' || v.kind === 'glider' || v.kind === 'biplane') ? [v.x + Math.cos(v.angle) * 1.6 + Math.sin(v.angle) * side * 3.1, v.y + Math.sin(v.angle) * 1.6 - Math.cos(v.angle) * side * 3.1] : (v.kind === 'militarymotorcycle' || v.kind === 'policemotorcycle' || v.kind === 'cruisermotorcycle' || v.kind === 'trike' ||  v.kind === 'chopper' || v.kind === 'sportbike' || v.kind === 'dirtbike' || v.kind === 'scooter' || v.kind === 'moped' || v.kind === 'touringbicycle' || v.kind === 'bicycle' || v.kind === 'atv' || v.kind === 'rowboat' || v.kind === 'fishingboat' || v.kind === 'speedboat') ? [v.x + Math.cos(v.angle) * -0.1 + Math.sin(v.angle) * side * 1.25, v.y + Math.sin(v.angle) * -0.1 - Math.cos(v.angle) * side * 1.25] : v.kind === 'cargoship' ? [v.x + Math.cos(v.angle) * -6.0 + Math.sin(v.angle) * side * 3.4, v.y + Math.sin(v.angle) * -6.0 - Math.cos(v.angle) * side * 3.4] : (v.kind === 'yacht' || v.kind === 'sailboat' || v.kind === 'tugboat') ? [v.x + Math.cos(v.angle) * -2.6 + Math.sin(v.angle) * side * 2.55, v.y + Math.sin(v.angle) * -2.6 - Math.cos(v.angle) * side * 2.55] : v.kind === 'pontoon' ? [v.x + Math.cos(v.angle) * -0.1 + Math.sin(v.angle) * side * 1.95, v.y + Math.sin(v.angle) * -0.1 - Math.cos(v.angle) * side * 1.95] : (v.kind === 'monstertruck' || v.kind === 'mudtruck') ? [v.x + Math.cos(v.angle) * 0.6 + Math.sin(v.angle) * side * 3.6, v.y + Math.sin(v.angle) * 0.6 - Math.cos(v.angle) * side * 3.6] : (v.kind === 'sidebyside' || v.kind === 'dunebuggy' || v.kind === 'rockcrawler') ? [v.x + Math.cos(v.angle) * -0.1 + Math.sin(v.angle) * side * 2.35, v.y + Math.sin(v.angle) * -0.1 - Math.cos(v.angle) * side * 2.35] : v.kind === 'militaryjeep' ? [v.x + Math.cos(v.angle) * 0.3 + Math.sin(v.angle) * side * 1.8, v.y + Math.sin(v.angle) * 0.3 - Math.cos(v.angle) * side * 1.8] : (v.kind === 'golfcart' || v.kind === 'forklift') ? [v.x + Math.cos(v.angle) * 0.28 + Math.sin(v.angle) * side * 2.4, v.y + Math.sin(v.angle) * 0.28 - Math.cos(v.angle) * side * 2.4] : [v.x + Math.cos(v.angle) * 1.1 + Math.sin(v.angle) * side * 2.7, v.y + Math.sin(v.angle) * 1.1 - Math.cos(v.angle) * side * 2.7]; // v304 golf cart open step-in, close to body; v307 offsets scaled with bigger cart
  const startDoor = (v: any, side: number, mode: string) => { v.doorAt = performance.now(); v.doorSide = side; v.doorMode = mode; };
  const vehicleName = (kind: string) => ({ sedan:'SEDAN', pickup:'PICKUP', pickuplong:'LONG BED PICKUP', pickupdually:'DUALLY PICKUP', flatbed:'FLATBED', towtruck:'TOW TRUCK', dumptruck:'DUMP TRUCK', boxtruck:'BOX TRUCK', semi:'SEMI', cargovan:'CARGO VAN', passengervan:'PASSENGER VAN', minivan:'MINI VAN', conversionvan:'CONVERSION VAN', icecream:'ICE CREAM TRUCK', rv:'RV', garbagetruck:'GARBAGE TRUCK', streetsweeper:'STREET SWEEPER', buckettruck:'BUCKET TRUCK', armoredtruck:'ARMORED TRUCK', hearse:'HEARSE', limousine:'LIMOUSINE', golfcart:'GOLF CART', forklift:'FORKLIFT', compactsuv:'COMPACT SUV', midsizesuv:'MID-SIZE SUV', fullsizesuv:'FULL-SIZE SUV', luxurysuv:'LUXURY SUV', offroadsuv:'OFF-ROAD SUV', policesuv:'POLICE SUV', crossover:'CROSSOVER', electricsuv:'ELECTRIC SUV', threerowsuv:'3-ROW SUV', taxi:'TAXI', mailtruck:'MAIL TRUCK', deliverytruck:'DELIVERY TRUCK', schoolbus:'SCHOOL BUS', citybus:'CITY BUS', foodtruck:'FOOD TRUCK', newsvan:'NEWS VAN', militarytruck:'MILITARY TRUCK', compactsedan:'COMPACT SEDAN', fullsizesedan:'FULL-SIZE SEDAN', luxurysedan:'LUXURY SEDAN', sportsedan:'SPORT SEDAN', electricsedan:'ELECTRIC SEDAN', hatchback:'HATCHBACK', wagon:'WAGON', convertible:'CONVERTIBLE', coupe:'COUPE', musclecar:'MUSCLE CAR', sportscar:'SPORTS CAR', supercar:'SUPERCAR', hypercar:'HYPERCAR', roadstersupercar:'ROADSTER SUPERCAR', tracksupercar:'TRACK SUPERCAR', electrichypercar:'ELECTRIC HYPERCAR', v12supercar:'V12 SUPERCAR', twinturbosupercar:'TWIN-TURBO SUPERCAR', carbonsupercar:'CARBON SUPERCAR', wingsupercar:'WING SUPERCAR', lowrider:'LOWRIDER', classiccar:'CLASSIC CAR', hotrod:'HOT ROD', humvee:'HUMVEE', militaryjeep:'MILITARY JEEP', apc:'APC', tank:'TANK', militaryambulance:'MILITARY AMBULANCE', missilelauncher:'MISSILE LAUNCHER', militarymotorcycle:'MILITARY MOTORCYCLE', cementmixer:'CEMENT MIXER', cranetruck:'CRANE TRUCK', bulldozer:'BULLDOZER', excavator:'EXCAVATOR', wheelloader:'WHEEL LOADER', steamroller:'STEAMROLLER', backhoe:'BACKHOE', telehandler:'TELEHANDLER', swattruck:'SWAT TRUCK', policemotorcycle:'POLICE MOTORCYCLE', firechiefsuv:'FIRE CHIEF SUV', hazmattruck:'HAZMAT TRUCK', coronervan:'CORONER VAN', hardtopcoupe:'HARDTOP COUPE', fastbackcoupe:'FASTBACK COUPE', ttopcoupe:'T-TOP COUPE', liftbackcoupe:'LIFTBACK COUPE', grandtourer:'GRAND TOURER', shootingbrake:'SHOOTING BRAKE', twodoorsedan:'2-DOOR SEDAN', utecoupe:'UTE COUPE', streetracer:'STREET RACER', dragcar:'DRAG CAR', driftcar:'DRIFT CAR', rallycar:'RALLY CAR', stancecar:'STANCE CAR', widebodycar:'WIDEBODY CAR', turbocoupe:'TURBO COUPE', classicroadster:'CLASSIC ROADSTER', classicgt:'CLASSIC GT', classicracecar:'CLASSIC RACE CAR', classicmuscleroadster:'CLASSIC MUSCLE ROADSTER', prewarroadster:'PRE-WAR ROADSTER', cruisermotorcycle:'CRUISER MOTORCYCLE', trike:'TRIKE', chopper:'CHOPPER', sportbike:'SPORT BIKE', dirtbike:'DIRT BIKE', scooter:'SCOOTER', moped:'MOPED', touringbicycle:'TOURING BICYCLE', bicycle:'BICYCLE', atv:'ATV', sidebyside:'SIDE-BY-SIDE', dunebuggy:'DUNE BUGGY', offroadtruck:'OFF-ROAD TRUCK', rockcrawler:'ROCK CRAWLER', monstertruck:'MONSTER TRUCK', bajatruck:'BAJA TRUCK', rowboat:'ROWBOAT', fishingboat:'FISHING BOAT', speedboat:'SPEEDBOAT', pontoon:'PONTOON', yacht:'YACHT', tugboat:'TUGBOAT', cargoship:'CARGO SHIP', policehelicopter:'POLICE HELICOPTER', newshelicopter:'NEWS HELICOPTER', medicalhelicopter:'MEDICAL HELICOPTER', militaryhelicopter:'MILITARY HELICOPTER', tourhelicopter:'TOUR HELICOPTER', cargohelicopter:'CARGO HELICOPTER', smallplane:'SMALL PLANE', seaplane:'SEAPLANE', jet:'JET', cargoplane:'CARGO PLANE', fighterjet:'FIGHTER JET', cropduster:'CROP DUSTER', glider:'GLIDER', biplane:'BIPLANE', sailboat:'SAILBOAT', musclewagon:'MUSCLE WAGON', sleepersedan:'SLEEPER SEDAN', gasser:'GASSER', prostreet:'PRO STREET', streetmachine:'STREET MACHINE', hemicoupe:'HEMI COUPE', bigblockcoupe:'BIG BLOCK COUPE', ponycar:'PONY CAR', mudtruck:'MUD TRUCK', classicrallycar:'CLASSIC RALLY CAR', vintageconvertible:'VINTAGE CONVERTIBLE', vintagecoupe:'VINTAGE COUPE' } as any)[kind] || 'CAR'; // v359 name shown on enter, all vehicles
  // v466: fancy manufacturer-badge name, outside the LIFE box, shows 10s on enter then fades
  const vehicleNameStyle = (kind: string): any => {
    const k = kind || '';
    if (/police|swat/.test(k)) return { fontFamily: "'Bebas Neue',sans-serif", color: '#7dd3fc', letterSpacing: '3px', fontSize: '24px' };
    if (/firechief|hazmat|coroner|medical|ambulance/.test(k)) return { fontFamily: "'Bebas Neue',sans-serif", color: '#f87171', letterSpacing: '3px', fontSize: '24px' };
    if (/military|tank|apc|humvee|missile|fighterjet/.test(k)) return { fontFamily: "'Black Ops One',sans-serif", color: '#b7c99a', letterSpacing: '1px', fontSize: '19px' };
    if (/wingsupercar|carbonsupercar|twinturbosupercar|v12supercar|electrichypercar|hypercar|roadstersupercar|tracksupercar|supercar|grandtourer/.test(k)) return { fontFamily: "'Michroma',sans-serif", color: '#f8fafc', letterSpacing: '3px', fontSize: '19px' };
    if (/sportscar|streetracer|dragcar|driftcar|rallycar|stancecar|widebody|turbocoupe|prostreet|sportbike|classicracecar|classicgt/.test(k)) return { fontFamily: "'Audiowide',sans-serif", color: '#fbbf24', letterSpacing: '1px', fontSize: '20px', fontStyle: 'italic' };
    if (/muscle|gasser|streetmachine|hemicoupe|bigblock|ponycar|sportsedan/.test(k)) return { fontFamily: "'Racing Sans One',sans-serif", color: '#fcd34d', letterSpacing: '0.5px', fontSize: '22px', fontStyle: 'italic' };
    if (/electric|jet|glider/.test(k)) return { fontFamily: "'Orbitron',sans-serif", color: '#67e8f9', letterSpacing: '2px', fontSize: '19px' };
    if (/classic|vintage|lowrider|hotrod|icecream|convertible|biplane|tourhelicopter|bicycle|scooter/.test(k)) return { fontFamily: "'Pacifico',cursive", color: '#fda4af', letterSpacing: '0.5px', fontSize: '24px', textTransform: 'capitalize' };
    if (/chopper|cruiser|trike|motorcycle|moped/.test(k)) return { fontFamily: "'Yellowtail',cursive", color: '#fca5a5', letterSpacing: '0.5px', fontSize: '27px', textTransform: 'capitalize' };
    if (/luxury|limousine|hearse|yacht/.test(k)) return { fontFamily: "'Cinzel',serif", color: '#e7c873', letterSpacing: '3px', fontSize: '20px', fontWeight: '700' };
    if (/boat|ship|pontoon|tugboat|seaplane|sailboat/.test(k)) return { fontFamily: "'Cinzel',serif", color: '#5eead4', letterSpacing: '2px', fontSize: '20px', fontWeight: '700' };
    if (/helicopter|plane|cropduster/.test(k)) return { fontFamily: "'Orbitron',sans-serif", color: '#93c5fd', letterSpacing: '2px', fontSize: '18px' };
    if (/atv|buggy|crawler|monster|baja|mudtruck|offroad|dirtbike/.test(k)) return { fontFamily: "'Racing Sans One',sans-serif", color: '#fdba74', letterSpacing: '0.5px', fontSize: '21px', fontStyle: 'italic' };
    if (/truck|mixer|crane|bulldozer|excavator|loader|steamroller|backhoe|telehandler|forklift|semi|bus|pickup|flatbed|tow|dump|box|garbage|sweeper|bucket|armored|delivery|mail|food|news|van|rv/.test(k)) return { fontFamily: "'Saira Condensed',sans-serif", color: '#fdba74', letterSpacing: '2px', fontSize: '23px', fontStyle: 'italic', fontWeight: '700' };
    return { fontFamily: "'Montserrat',sans-serif", color: '#ffffff', letterSpacing: '2.5px', fontSize: '19px', fontStyle: 'italic', fontWeight: '800' };
  };
  const doorAge = (v: any) => v?.doorAt ? performance.now() - v.doorAt : 99999;
  const doorOpenAmt = (v: any) => { const a = doorAge(v); if (a >= 1400) return 0; const t = a < 400 ? a / 400 : a < 950 ? 1 : 1 - (a - 950) / 450; return t * t * (3 - 2 * t); };
  const carTargets = () => [...allVehicles().filter((v: any) => v !== carRef.current || !carRef.current.driving), ...(copCarsRef.current as any[]).filter((c: any) => !c.stolen)];
  // v280: DAY-TO-NIGHT cycle, 5 minutes per 24h, continuous.
  // Dawn -> day -> dusk -> night -> dawn tint over the world,
  // streetlights + lit windows + headlights at night, clock in
  // the HUD. Interiors stay lit. ?time=19.5 sets the start hour.
  const timeRef = useRef((() => { const q = new URLSearchParams(window.location.search); const t = Number(q.get('time')); return { h: q.get('time') !== null && isFinite(t) ? ((t % 24) + 24) % 24 : 10, shown: '' }; })());
  const clockRef = useRef<HTMLDivElement | null>(null);
  const promptRef = useRef<HTMLDivElement | null>(null);
  const loadRef = useRef<HTMLDivElement | null>(null);
  const joyRef = useRef<HTMLDivElement | null>(null);
  const joyKnobRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    if (!ctx) return;
    // v339 LAZY SPRITES: 502 sprites used to all decode up front
    // (31MB bundle) and every finished decode re-baked the world.
    // Now a sprite only decodes the first time something actually
    // asks for it -- off-screen vehicle colors, other-region gang
    // sheets and far building types never decode at all.
    const images = new Map<string, HTMLImageElement>();
    const imagesGet = images.get.bind(images);
    (images as any).get = (name: string) => {
      let img = imagesGet(name);
      if (!img) {
        const src = (STREET_SPRITES as Record<string, string>)[name];
        if (!src) return undefined;
        img = new Image();
        img.decoding = 'async';
        img.src = src;
        images.set(name, img);
      }
      return img;
    };
    // v493: decode every sprite in the background, a few at a time,
    // so walking into a new kind/area does not pop it in late when
    // its picture finishes decoding. Still lazy at first paint (no
    // upfront 502-sprite decode / re-bake storm); the queue just
    // works through the rest while he plays.
    {
      const queue = Object.keys(STREET_SPRITES as Record<string, string>);
      let qi = 0;
      const pump = () => {
        const t0 = performance.now();
        while (qi < queue.length && performance.now() - t0 < 6) { images.get(queue[qi]); qi++; }
        if (qi < queue.length) setTimeout(pump, 120);
      };
      setTimeout(pump, 1500);
    }
    const personSheet = (q: any) => images.get(q.officer ? 'officer-sheet' : q.kind === 13 ? 'dealer-sheet' : q.kind === 14 ? 'dealer2-sheet' : q.kind === 23 ? 'crim1-sheet' : q.kind === 24 ? 'crim2-sheet' : q.kind >= 25 && q.kind <= 27 ? `blood-${q.kind - 24}-sheet` : q.kind >= 28 && q.kind <= 30 ? `crip-${q.kind - 27}-sheet` : q.kind >= 31 && q.kind <= 33 ? `folk-${q.kind - 30}-sheet` : q.kind >= 34 && q.kind <= 36 ? `vice-${q.kind - 33}-sheet` : q.kind >= 37 && q.kind <= 39 ? `yakuza-${q.kind - 36}-sheet` : q.kind >= 40 && q.kind <= 42 ? `triad-${q.kind - 39}-sheet` : q.kind >= 43 && q.kind <= 45 ? `cartel-${q.kind - 42}-sheet` : q.kind >= 46 && q.kind <= 48 ? `mafia-${q.kind - 45}-sheet` : q.kind >= 49 && q.kind <= 51 ? `pcc-${q.kind - 48}-sheet` : q.kind >= 52 && q.kind <= 54 ? `comando-${q.kind - 51}-sheet` : q.kind >= 55 && q.kind <= 57 ? `numbers-${q.kind - 54}-sheet` : q.kind >= 58 && q.kind <= 60 ? `hardlivings-${q.kind - 57}-sheet` : q.kind >= 61 && q.kind <= 63 ? `mungiki-${q.kind - 60}-sheet` : q.kind >= 64 && q.kind <= 66 ? `blackaxe-${q.kind - 63}-sheet` : q.kind >= 67 && q.kind <= 69 ? `aiye-${q.kind - 66}-sheet` : q.kind >= 70 && q.kind <= 72 ? `mongrelmob-${q.kind - 69}-sheet` : q.kind >= 73 && q.kind <= 75 ? `blackpower-${q.kind - 72}-sheet` : q.kind >= 76 && q.kind <= 78 ? `comanchero-${q.kind - 75}-sheet` : q.kind >= 79 && q.kind <= 81 ? `hellsangels-${q.kind - 78}-sheet` : q.kind >= 82 && q.kind <= 84 ? `outlaws-${q.kind - 81}-sheet` : q.kind >= 85 && q.kind <= 87 ? `bandidos-${q.kind - 84}-sheet` : q.kind >= 88 && q.kind <= 90 ? `mongols-${q.kind - 87}-sheet` : q.kind >= 91 && q.kind <= 93 ? `vagos-${q.kind - 90}-sheet` : q.kind >= 94 && q.kind <= 96 ? `pagans-${q.kind - 93}-sheet` : q.kind >= 97 && q.kind <= 99 ? `sonsofsilence-${q.kind - 96}-sheet` : q.kind >= 100 && q.kind <= 102 ? `latindisciples-${q.kind - 99}-sheet` : q.kind >= 103 && q.kind <= 105 ? `rich${q.kind - 102}-sheet` : q.kind === 114 ? 'rich4-sheet' : q.kind === 115 ? 'rich5-sheet' : q.kind >= 106 && q.kind <= 149 ? ['blackciv1','blackciv2','whiteciv1','whiteciv2','hispanicciv1','hispanicciv2','asianciv1','asianciv2','rich4','rich5','business1','business2','street1','street2','beach1','beach2','beach3','beach4','hippie1','hippie2','hillbilly1','hillbilly2','farmer1','farmer2','jogger1','jogger2','backpacker1','backpacker2','army1','army2','marine1','marine2','navy1','navy2','airforce1','airforce2','coastguard1','coastguard2','special1','special2','mp1','mp2','miloff1','miloff2'][q.kind - 106] + '-sheet' : q.kind >= 19 ? `pro${q.kind - 18}-sheet` : q.kind >= 15 ? `bum${q.kind - 14}-sheet` : `civ${q.kind}-sheet`); // v364 shared sheet lookup (flattened body draws under vehicles)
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
            // bbox skip only: a long segment can pass right by the point
            // with both endpoints far away (Estrada de Itapecerica diner)
            if (px < Math.min(x1, x2) - 220 || px > Math.max(x1, x2) + 220) continue;
            if (py < Math.min(y1, y2) - 220 || py > Math.max(y1, y2) + 220) continue;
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
      // footprint samples of the sprite as actually drawn: axis-aligned
      // square facing south, perimeter every quarter side + center
      const footprintPts = (g: GasStation, sizeM: number) => {
        const half = sizeM / 2; const pts: Array<[number, number]> = [[g.x, g.y]];
        for (const t of [-1, -0.5, 0, 0.5, 1]) {
          pts.push([g.x + t * half, g.y - half], [g.x + t * half, g.y + half],
                   [g.x - half, g.y + t * half], [g.x + half, g.y + t * half]);
        }
        return pts;
      };
      const worstFootprint = (g: GasStation, sizeM: number, roads: number[][][]) => {
        // candidate segments near this building only, collected once:
        // scanning every road for every footprint point froze loading
        const R = sizeM / 2 + 90;
        const cand: number[][][] = [];
        for (const line of roads) {
          for (let i = 0; i < line.length - 1; i++) {
            const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
            if (g.x < Math.min(x1, x2) - R || g.x > Math.max(x1, x2) + R) continue;
            if (g.y < Math.min(y1, y2) - R || g.y > Math.max(y1, y2) + R) continue;
            cand.push([line[i], line[i + 1]]);
          }
        }
        let worst: { d: number; nx: number; ny: number; cx: number; cy: number } | null = null;
        for (const [cx, cy] of footprintPts(g, sizeM)) {
          const n = nearestRoadPt(cx, cy, cand);
          if (!worst || n.d < worst.d) worst = { ...n, cx, cy };
        }
        return worst;
      };
      const clearOfStreets = (list: GasStation[], sizeM: number, roads: number[][][]) => {
        for (const g of list) {
          for (let iter = 0; iter < 24; iter++) {
            const worst = worstFootprint(g, sizeM, roads);
            if (!worst || !isFinite(worst.d) || worst.d >= 24) break;
            // push away from that road toward the building center's side:
            // a corner already across the centerline must not shove the
            // whole building across the street
            let px = g.x - worst.nx; let py = g.y - worst.ny;
            if (Math.hypot(px, py) < 0.01) { px = worst.cx - worst.nx; py = worst.cy - worst.ny; }
            const pl2 = Math.hypot(px, py) || 1; px /= pl2; py /= pl2;
            const push = 24 - worst.d + 0.5;
            g.x += px * push; g.y += py * push;
          }
        }
      };
      let fetching = false;
      let loadPending507 = false; // v507 origin moved again mid-fetch: fetch again right after
      let loadTimer: ReturnType<typeof setTimeout> | null = null;
      const loadRoads = () => {
        if (fetching) { loadPending507 = true; return; }
        fetching = true;
        let gotRoads = false;
        const fetchOrigin507 = { ...originRef.current }; // v507 tiles are for THIS origin only
        if (loadRef.current && roadsRef.current.length === 0) {
          loadRef.current.style.display = 'block';
          loadRef.current.textContent = 'LOADING WORLD...';
        }
        fetchWorldRoads(originRef.current)
          .then(({ roads, labels, roundabouts, buildings, gasStations, whackDonalds, burgerQueens, tacoHells, dizzys, pizzaFaces, cfks, diners, gasEats, policeStations, prisons, hospitals, fireStations, groceries, pharmacies, carLots, malls, motels, hotels, bars, clubs, airports, schools, colleges, stadiums, soccers, arenas, hockeys, ballparks, funParks, libraries, dollarStores, banks, casinos, railroads, subways, trailerParks, busStations, busStops, marinas, militaryBases, churches, theaters, zoos, autoShops, postOffices, courthouses, farms, warehouses, lighthouses, subwayLines, railways, terrain, tilesOk }) => { if (Math.abs(originRef.current.lat - fetchOrigin507.lat) > 1e-9 || Math.abs(originRef.current.lng - fetchOrigin507.lng) > 1e-9) { loadPending507 = true; return; } // v507 stale tiles from the old origin: swapping them in put the streets ~900m away (gone under the plane) -- keep the shifted world, refetch for the new origin
          gotRoads = roads.length > 0 && (tilesOk ?? 9) >= 9;
          // v493: a failed/partial tile reload must never blank the
          // loaded world -- keep drawing what is already there and
          // let the retry below fetch again.
          if (!gotRoads && roadsRef.current.length > 0) return; // snap big places onto their real building footprint center (POI pin can sit in the parking lot)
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
          // every placed building type, size = drawn sprite size + margin.
          // Exempt by design: marina docks (water), rail/subway/bus stations
          // (on tracks/road), trailer parks, bus stops (sidewalk).
          const placed: Array<[GasStation[], number]> = [
            [gasStations, 36], [whackDonalds, 38], [burgerQueens, 38], [tacoHells, 38],
            [dizzys, 38], [pizzaFaces, 38], [cfks, 38], [diners, 38], [gasEats, 38],
            [policeStations, 38], [prisons, 46], [hospitals, 50], [fireStations, 40],
            [groceries, 84], [pharmacies, 40], [carLots, 50], [malls, 50], [motels, 38],
            [hotels, 38], [bars, 38], [clubs, 38], [airports, 84], [schools, 50],
            [colleges, 84], [stadiums, 50], [libraries, 50], [dollarStores, 36], [banks, 38],
            [casinos, 48], [churches, 44], [theaters, 48], [zoos, 68], [autoShops, 48],
            [postOffices, 48], [courthouses, 56], [farms, 68], [warehouses, 56],
            [lighthouses, 44], [hockeys, 56], [funParks, 80], [ballparks, 64],
            [arenas, 56], [soccers, 60], [militaryBases, 76],
          ];
          const clearAll = () => { for (const [l, sz] of placed) clearOfStreets(l, sz, roads); };
          clearAll(); // no building on top of another building: push placed sprites apart until lots don't overlap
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
          clearAll();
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
            // rescue before deleting: nearest grid spot in the block area
            // that is off street/sidewalk and not on another building
            for (const j of [...dead]) {
              const e = entries[j]; let placedOk = false;
              for (const r of [48, 96, 144, 192]) {
                for (let a = 0; a < 16 && !placedOk; a++) {
                  const cx = Math.round((e.g.x + Math.cos(a / 16 * Math.PI * 2) * r) / 48) * 48;
                  const cy = Math.round((e.g.y + Math.sin(a / 16 * Math.PI * 2) * r) / 48) * 48;
                  const probe = { x: cx, y: cy, name: e.g.name };
                  const w = worstFootprint(probe, e.size, roads);
                  if (w && w.d < 20) continue;
                  if (entries.some((o, oi) => oi !== j && !dead.has(oi) && Math.hypot(o.g.x - cx, o.g.y - cy) < (o.size + e.size) * 0.5)) continue;
                  e.g.x = cx; e.g.y = cy; placedOk = true;
                }
                if (placedOk) break;
              }
              if (placedOk) dead.delete(j);
            }
            for (const j of [...dead].sort((a, b) => b - a)) {
              const idx = entries[j].list.indexOf(entries[j].g);
              if (idx >= 0) entries[j].list.splice(idx, 1);
              entries.splice(j, 1);
            }
          }
          // map buildings on top of each other: keep the bigger one
          
          
          // STREET SWEEP: erase any building whose drawn footprint still
          // touches street/sidewalk (sidewalk bed ends 17m from centerline)
          // after push-back, or sits on railway tracks
          for (const [l, sz] of placed) {
            for (let i=l.length-1;i>=0;i--) { const g=l[i];
              const worst = worstFootprint(g, sz, roads);
              if ((worst && worst.d < 18) || nearestRoadPt(g.x, g.y, railways).d < 16) l.splice(i,1); } }
          roadsRef.current = roads; labelsRef.current = labels; roundaboutsRef.current = roundabouts; buildingsRef.current = buildings; gasRef.current = gasStations; whackRef.current = whackDonalds; burgerRef.current = burgerQueens; tacoRef.current = tacoHells; dizzyRef.current = dizzys; pizzaRef.current = pizzaFaces; cfkRef.current = cfks; dinerRef.current = diners; gasEatRef.current = gasEats; policeRef.current = policeStations; prisonRef.current = prisons; hospitalRef.current = hospitals; fireRef.current = fireStations; groceryRef.current = groceries; pharmacyRef.current = pharmacies; carLotRef.current = carLots; mallRef.current = malls; motelRef.current = motels; hotelRef.current = hotels; barRef.current = bars; clubRef.current = clubs; airportRef.current = airports; schoolRef.current = schools; collegeRef.current = colleges; stadiumRef.current = stadiums; soccerRef.current = soccers; arenaRef.current = arenas; hockeyRef.current = hockeys; ballparkRef.current = ballparks; funParkRef.current = funParks; libraryRef.current = libraries; dollarRef.current = dollarStores; bankRef.current = banks; casinoRef.current = casinos; railroadRef.current = railroads; subwayRef.current = subways; trailerRef.current = trailerParks; busRef.current = busStations; busStopRef.current = busStops; marinaRef.current = marinas; militaryRef.current = militaryBases; churchRef.current = churches; theaterRef.current = theaters; zooRef.current = zoos; autoRef.current = autoShops; postRef.current = postOffices; courtRef.current = courthouses; farmRef.current = farms; wareRef.current = warehouses; lightRef.current = lighthouses; subwayLinesRef.current = subwayLines; railwaysRef.current = railways; terrainRef.current = terrain; })
          .catch(() => undefined)
          .finally(() => {
            fetching = false;
            if (loadPending507) { loadPending507 = false; loadRoads(); return; } // v507 catch up to the plane's origin now, not in 4s
            if (gotRoads) {
              if (loadRef.current) loadRef.current.style.display = 'none';
            } else if (!gotRoads) {
              // tiles didn't come in (slow connection): keep the
              // current world on screen and keep retrying instead
              // of sitting on blank ground forever
              if (loadRef.current && roadsRef.current.length === 0) {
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
        const inTank = carRef.current.driving; // v495 arrows aim the vehicle target (tank/missile reticle + L1 shoot), WASD drives
        inputRef.current.x = (keys.has('d') || (!inTank && keys.has('arrowright')) ? 1 : 0) - (keys.has('a') || (!inTank && keys.has('arrowleft')) ? 1 : 0);
        inputRef.current.y = (keys.has('s') || (!inTank && keys.has('arrowdown')) ? 1 : 0) - (keys.has('w') || (!inTank && keys.has('arrowup')) ? 1 : 0);
        inputRef.current.kx = inTank ? (keys.has('arrowright') ? 1 : 0) - (keys.has('arrowleft') ? 1 : 0) : 0;
        inputRef.current.ky = inTank ? (keys.has('arrowdown') ? 1 : 0) - (keys.has('arrowup') ? 1 : 0) : 0;
        inputRef.current.run = keys.has('shift'); inputRef.current.liftKey = keys.has('shift') ? 1 : 0; // v495 GTA5: Shift = L3 run
      };
      const cycleWeapon = (dir = 1) => { const wp = weaponRef.current; const order = [0, ...(wp.hasPistol && wp.pistolAmmo + wp.mag > 0 ? [1] : []), ...(wp.hasMG && wp.mgAmmo + wp.mgMag > 0 ? [2] : []), ...(wp.hasFlame && wp.flameFuel + wp.flameTank > 0 ? [3] : []), ...(wp.hasRocket && wp.rocketAmmo + wp.rocketMag > 0 ? [4] : []), ...(wp.hasShotgun && wp.shotgunAmmo + wp.shotgunMag > 0 ? [5] : []), ...(wp.hasGrenade && wp.grenadeAmmo + wp.grenadeMag > 0 ? [6] : []), ...(wp.hasCarBomb && (wp.carBombAmmo > 0 || wp.carBombArmed) ? [7] : [])]; wp.slot = order[(order.indexOf(wp.slot) + dir + order.length) % order.length] ?? 0; wp.reloading = false; }; // slot 0 = fist, or the melee that replaced it
      const keyDown = (e: KeyboardEvent) => {
        const k = e.key.toLowerCase(); keys.add(k); syncKeys();
        if (e.repeat) return;
        if (k === '0') weaponRef.current.slot = 0;
        if (k === '1' && weaponRef.current.hasPistol && weaponRef.current.pistolAmmo + weaponRef.current.mag > 0) weaponRef.current.slot = 1;
        if (k === '2' && weaponRef.current.hasMG && weaponRef.current.mgAmmo + weaponRef.current.mgMag > 0) weaponRef.current.slot = 2;
        if (k === '3' && weaponRef.current.hasFlame && weaponRef.current.flameFuel + weaponRef.current.flameTank > 0) weaponRef.current.slot = 3;
        if (k === '4' && weaponRef.current.hasRocket && weaponRef.current.rocketAmmo + weaponRef.current.rocketMag > 0) weaponRef.current.slot = 4;
        if (k === '5' && weaponRef.current.hasShotgun && weaponRef.current.shotgunAmmo + weaponRef.current.shotgunMag > 0) weaponRef.current.slot = 5;
        if (k === '6' && weaponRef.current.hasGrenade && weaponRef.current.grenadeAmmo + weaponRef.current.grenadeMag > 0) weaponRef.current.slot = 6;
        if (k === '7' && weaponRef.current.hasCarBomb && (weaponRef.current.carBombAmmo > 0 || weaponRef.current.carBombArmed)) weaponRef.current.slot = 7;
        if (k === 'q') inputRef.current.prevKey = true; if (k === 'e') inputRef.current.nextKey = true; // Q/E weapon prev/next (L1 wheel on pad/touch)
        if (k === ' ') { e.preventDefault(); inputRef.current.xTouch = true; if (!carRef.current.driving) inputRef.current.jumpAt = performance.now(); } // v495 GTA5 Space = X jump / handbrake
        if (k === 'control' || k === 'j') { inputRef.current.fireKey = true; inputRef.current.punchAt = performance.now(); } // Ctrl/J = R2 attack/fire
        if (k === 'r') inputRef.current.reloadAt = performance.now();
        if (k === 'f') inputRef.current.triangle = true; // GTA5 F = Triangle enter/exit
        if (k === 'alt') { e.preventDefault(); inputRef.current.aimKey = true; } // Alt = L2 aim
        if (k === 'v') inputRef.current.camKey = true; // V camera
        if (k === 'l') inputRef.current.l1Touch = true; // L = L1 wheel / shoot in vehicle
        if (k === 'enter') inputRef.current.triangle = true; // Enter = Triangle (enter store / talk to clerk)
        if (k === 'escape' || k === 'p') inputRef.current.pauseKey = true; // Esc/P = pause menu (v277)
        
        if (k === 'h') { const pl = playerRef.current; if (pl.hp < 100 && pl.healthPacks > 0) { pl.healthPacks--; pl.hp = Math.min(100, pl.hp + 50); weaponRef.current.msg = 'HEALTH +50'; weaponRef.current.msgUntil = performance.now() + 2000; } else if (pl.hp < 100 && pl.food > 0) { pl.food--; pl.hp = Math.min(100, pl.hp + 25); weaponRef.current.msg = 'FOOD +25'; weaponRef.current.msgUntil = performance.now() + 2000; } } // H = use health pack / food
      };
      const keyUp = (e: KeyboardEvent) => { const k = e.key.toLowerCase(); keys.delete(k); syncKeys(); if (k === ' ') inputRef.current.xTouch = false;
        if (k === 'control' || k === 'j') inputRef.current.fireKey = false;
        if (k === 'alt') inputRef.current.aimKey = false;
        if (k === 'l') inputRef.current.l1Touch = false;
        if (k === 'f') inputRef.current.triangle = false; // v495 F releases, so Triangle can press again to get out
        if (k === 'enter') setTimeout(() => { inputRef.current.triangle = false; }, 220); }; // hold the tap a beat so a frame always sees it
      window.addEventListener('keydown', keyDown);
      window.addEventListener('keyup', keyUp);

      let raf = 0;
      const draw = () => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        // v339 RENDER SCALE: big computer windows were rasterizing
        // 2-3x the pixels of his phone every frame. Cap the backing
        // store near 1.1MP (phone untouched, 1080p renders ~0.73x
        // and upscales -- same view, same layout, slight softness).
        const renderScale = Math.min(1, Math.sqrt(1100000 / Math.max(1, w * h)));
        const bw = Math.max(1, Math.round(w * renderScale));
        const bh = Math.max(1, Math.round(h * renderScale));
        if (canvas.width !== bw || canvas.height !== bh) {
          canvas.width = bw;
          canvas.height = bh;
        }
        ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
        const perfOn = (window as any).__slwPerfOn ??= new URLSearchParams(window.location.search).has('perf');
        const perfMark = (name: string) => { if (!perfOn) return; const P = ((window as any).__slwPerf ??= { last: performance.now(), frames: 0 }); const t = performance.now(); P[name] = (P[name] || 0) + (t - P.last); P.last = t; if (name === 'rest') P.frames++; };
        if (perfOn) ((window as any).__slwPerf ??= { last: performance.now(), frames: 0 }).last = performance.now();
        // v341: headlight cones only for vehicles whose sprite was
        // actually drawn this frame (lazy decode / culling used to
        // leave orphan cones in the street with no car).
        const drawnVehicles = new Set<any>();
        // character movement: joystick / WASD / game controller
        const now = performance.now();
        const dt = Math.min(0.1, (now - ((draw as any)._last ?? now)) / 1000);
        (draw as any)._last = now;
        let ix = inputRef.current.x;
        let iy = inputRef.current.y;
        let run = inputRef.current.run;
        // v265: picture of the weapon on its slot -- same shapes
        // as the gun in his hand, drawn big enough to read.
        const drawWeaponIcon = (slotI: number, ix: number, iy: number, u: number, alpha: number) => {
          ctx.save(); ctx.translate(ix, iy); ctx.globalAlpha = alpha;
          ctx.lineJoin = 'round';
          if (slotI === 0 && !weaponRef.current.melee) { // fist (only when no melee held)
            ctx.fillStyle = '#8a5a3b'; ctx.strokeStyle = '#4a2e1a'; ctx.lineWidth = 2.4 * u;
            ctx.beginPath(); ctx.ellipse(0, 4 * u, 17 * u, 15 * u, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.ellipse((-12 + k * 8) * u, -9 * u, 4.6 * u, 6 * u, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
            ctx.beginPath(); ctx.ellipse(15 * u, 8 * u, 5.5 * u, 8 * u, -0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); // thumb
            ctx.strokeStyle = 'rgba(74,46,26,0.8)'; ctx.lineWidth = 1.8 * u;
            for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo((-8 + k * 8) * u, -3 * u); ctx.lineTo((-8 + k * 8) * u, 3 * u); ctx.stroke(); }
          } else if (slotI === 1) { // pistol
            ctx.translate(-18 * u, -4 * u);
            ctx.fillStyle = '#33333f';
            ctx.beginPath(); ctx.moveTo(2*u,-2*u); ctx.lineTo(13*u,-2*u); ctx.lineTo(8*u,22*u); ctx.lineTo(-3*u,22*u); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = '#33333f'; ctx.lineWidth = 3 * u;
            ctx.beginPath(); ctx.arc(18*u, 4*u, 6*u, 0.15*Math.PI, 0.95*Math.PI); ctx.stroke();
            ctx.fillStyle = '#5c5c72'; ctx.fillRect(-2*u, -9*u, 42*u, 10*u);
            ctx.fillStyle = '#8a8aa2'; ctx.fillRect(-2*u, -9*u, 42*u, 3.6*u);
            ctx.fillStyle = '#2a2a35'; ctx.fillRect(40*u, -8*u, 6*u, 7.4*u);
            ctx.fillRect(-1*u, -13*u, 3.6*u, 4*u); ctx.fillRect(41*u, -12.4*u, 3*u, 3.2*u);
            ctx.fillStyle = 'rgba(255,255,255,0.4)';
            for (let i=0;i<3;i++) ctx.fillRect((3+i*3.6)*u, -7.6*u, 1.6*u, 7*u);
          } else if (slotI === 2) { // machine gun
            ctx.translate(-20 * u, -3 * u);
            ctx.fillStyle = '#3a3a48';
            ctx.beginPath(); ctx.moveTo(-18*u,-6*u); ctx.lineTo(-4*u,-7*u); ctx.lineTo(-4*u,4*u); ctx.lineTo(-17*u,9*u); ctx.closePath(); ctx.fill();
            ctx.fillRect(-6*u, -8*u, 42*u, 11*u);
            ctx.fillStyle = '#7a7a92'; ctx.fillRect(-6*u, -8*u, 42*u, 3.8*u);
            ctx.fillStyle = '#2a2a35'; ctx.fillRect(36*u, -6.2*u, 24*u, 5.4*u);
            ctx.fillRect(58*u, -7.4*u, 5*u, 7.6*u);
            ctx.fillStyle = '#454556';
            ctx.beginPath(); ctx.moveTo(13*u,3*u); ctx.lineTo(24*u,3*u); ctx.lineTo(29*u,23*u); ctx.lineTo(18*u,24*u); ctx.closePath(); ctx.fill();
            ctx.beginPath(); ctx.moveTo(-1*u,3*u); ctx.lineTo(8*u,3*u); ctx.lineTo(5*u,19*u); ctx.lineTo(-4*u,19*u); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = '#2a2a35'; ctx.lineWidth = 2.6 * u;
            ctx.beginPath(); ctx.moveTo(2*u,-8*u); ctx.lineTo(4*u,-14*u); ctx.lineTo(26*u,-14*u); ctx.lineTo(28*u,-8*u); ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.35)';
            for (let i=0;i<4;i++) ctx.fillRect((30+i*3.6)*u, -5*u, 1.5*u, 3.6*u);
          } else if (slotI === 3) { // flamethrower: tank + hose + wand + pilot
            ctx.translate(-14 * u, -2 * u);
            ctx.fillStyle = '#8c1d18'; ctx.beginPath(); ctx.ellipse(-14*u, 3*u, 10*u, 16*u, 0.25, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#d63a2c'; ctx.beginPath(); ctx.ellipse(-17*u, -2*u, 5.4*u, 11*u, 0.25, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#2a2a33'; ctx.fillRect(-11*u, -14*u, 6*u, 6*u);
            ctx.strokeStyle = '#33333f'; ctx.lineWidth = 3.6 * u;
            ctx.beginPath(); ctx.moveTo(-11*u, -9*u); ctx.quadraticCurveTo(2*u, -16*u, 16*u, -6*u); ctx.stroke();
            ctx.fillStyle = '#5c5c72'; ctx.fillRect(2*u, -6*u, 36*u, 8.4*u);
            ctx.fillStyle = '#8a8aa2'; ctx.fillRect(2*u, -6*u, 36*u, 3*u);
            ctx.fillStyle = '#2a2a35'; ctx.fillRect(38*u, -5*u, 10*u, 6*u);
            ctx.beginPath(); ctx.moveTo(48*u,-6.6*u); ctx.lineTo(56*u,-2*u); ctx.lineTo(48*u,2.6*u); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#454556';
            ctx.beginPath(); ctx.moveTo(7*u,2*u); ctx.lineTo(16*u,2*u); ctx.lineTo(13*u,19*u); ctx.lineTo(4*u,19*u); ctx.closePath(); ctx.fill();
            ctx.fillStyle = 'rgba(255,170,40,0.98)'; ctx.beginPath(); ctx.arc(58*u, -2*u, 3.4*u, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(255,240,180,0.98)'; ctx.beginPath(); ctx.arc(58*u, -2*u, 1.6*u, 0, Math.PI * 2); ctx.fill();
          } else if (slotI === 4) { // rocket launcher tube
            ctx.translate(-4 * u, -2 * u);
            ctx.fillStyle = '#4a5537'; ctx.fillRect(-42*u, -11*u, 92*u, 19*u);
            ctx.fillStyle = '#74855a'; ctx.fillRect(-42*u, -11*u, 92*u, 5.6*u);
            ctx.fillStyle = '#39422b'; ctx.fillRect(48*u, -13.4*u, 9*u, 24*u);
            ctx.beginPath(); ctx.moveTo(-42*u,-11*u); ctx.lineTo(-54*u,-16*u); ctx.lineTo(-54*u,11*u); ctx.lineTo(-42*u,8*u); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#b03024'; ctx.fillRect(36*u, -11*u, 7*u, 19*u);
            ctx.fillStyle = '#22261c'; ctx.fillRect(6*u, -19*u, 18*u, 8*u); ctx.fillRect(20*u, -23*u, 4.6*u, 4.6*u);
            ctx.beginPath(); ctx.moveTo(0*u,8*u); ctx.lineTo(11*u,8*u); ctx.lineTo(8*u,24*u); ctx.lineTo(-2*u,24*u); ctx.closePath(); ctx.fill();
            ctx.beginPath(); ctx.moveTo(28*u,8*u); ctx.lineTo(37*u,8*u); ctx.lineTo(35*u,21*u); ctx.lineTo(27*u,21*u); ctx.closePath(); ctx.fill();
            ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(-38*u, -8.6*u, 80*u, 2.4*u);
          } else if (slotI === 5) { // pump shotgun, wood stock + pump
            ctx.translate(-20 * u, -3 * u);
            ctx.fillStyle = '#6e4520';
            ctx.beginPath(); ctx.moveTo(-28*u,-7*u); ctx.lineTo(-7*u,-8*u); ctx.lineTo(-7*u,4*u); ctx.lineTo(-26*u,11*u); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#9a652f'; ctx.beginPath(); ctx.moveTo(-28*u,-7*u); ctx.lineTo(-7*u,-8*u); ctx.lineTo(-7*u,-3.4*u); ctx.lineTo(-27*u,-1*u); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#5c5c72'; ctx.fillRect(-9*u, -8*u, 30*u, 10.6*u);
            ctx.fillStyle = '#8a8aa2'; ctx.fillRect(-9*u, -8*u, 30*u, 3.4*u);
            ctx.fillStyle = '#2a2a35'; ctx.fillRect(21*u, -7*u, 48*u, 5.4*u);
            ctx.fillRect(67*u, -7.8*u, 5*u, 7*u);
            ctx.fillStyle = '#454556'; ctx.fillRect(19*u, -1*u, 44*u, 4.2*u);
            ctx.fillStyle = '#7a4e24'; ctx.fillRect(30*u, -1.8*u, 20*u, 7.4*u);
            ctx.fillStyle = '#5e3c17';
            for (let i=0;i<4;i++) ctx.fillRect((32.6+i*4.6)*u, -1.8*u, 1.9*u, 7.4*u);
            ctx.fillStyle = '#454556';
            ctx.beginPath(); ctx.moveTo(0*u,3*u); ctx.lineTo(9*u,3*u); ctx.lineTo(6*u,19*u); ctx.lineTo(-3*u,19*u); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = '#2a2a35'; ctx.lineWidth = 2.6 * u;
            ctx.beginPath(); ctx.arc(15*u, 4.6*u, 5.4*u, 0.15*Math.PI, 0.95*Math.PI); ctx.stroke();
            ctx.fillStyle = '#ffd23c'; ctx.beginPath(); ctx.arc(68*u, -9.8*u, 2*u, 0, Math.PI * 2); ctx.fill();
          } else if (slotI === 7) { // car bomb: dynamite bundle + timer
            ctx.translate(-4 * u, 2 * u);
            for (let i = 0; i < 3; i++) {
              ctx.fillStyle = i === 1 ? '#d63a2c' : '#a0281e';
              ctx.fillRect((-30 + i * 14) * u, -16 * u, 12 * u, 38 * u);
              ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect((-30 + i * 14) * u, -16 * u, 3.6 * u, 38 * u);
            }
            ctx.fillStyle = '#1d1d28'; ctx.fillRect(-32 * u, -5 * u, 46 * u, 8 * u); ctx.fillRect(-32 * u, 10 * u, 46 * u, 8 * u);
            ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 2.8 * u;
            ctx.beginPath(); ctx.moveTo(-18 * u, -16 * u); ctx.quadraticCurveTo(0, -34 * u, 20 * u, -26 * u); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(4 * u, -16 * u); ctx.quadraticCurveTo(16 * u, -30 * u, 24 * u, -20 * u); ctx.stroke();
            ctx.fillStyle = '#23232c'; ctx.beginPath(); ctx.arc(28 * u, -14 * u, 15 * u, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#f2ead8'; ctx.beginPath(); ctx.arc(28 * u, -14 * u, 11.5 * u, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#14141a'; ctx.lineWidth = 2.6 * u;
            ctx.beginPath(); ctx.moveTo(28 * u, -14 * u); ctx.lineTo(28 * u, -22 * u); ctx.moveTo(28 * u, -14 * u); ctx.lineTo(35 * u, -10 * u); ctx.stroke();
            ctx.fillStyle = '#ff3228'; ctx.beginPath(); ctx.arc(28 * u, -32 * u, 4 * u, 0, Math.PI * 2); ctx.fill();
          } else if (slotI === 0 && weaponRef.current.melee === 'chainsaw') { // v445 chainsaw: orange engine, handles, toothed guide bar
            ctx.rotate(-0.38); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            ctx.fillStyle = '#d7dde6'; // guide bar
            ctx.beginPath(); ctx.moveTo(-4*u,-7*u); ctx.lineTo(48*u,-7*u); ctx.quadraticCurveTo(62*u,-6*u,62*u,0); ctx.quadraticCurveTo(62*u,6*u,48*u,7*u); ctx.lineTo(-4*u,7*u); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#f4f8fc'; ctx.fillRect(-2*u,-5*u,52*u,3.4*u);
            ctx.strokeStyle = '#39424f'; ctx.lineWidth = 2.4*u; // moving chain teeth
            const toothOff = (performance.now() / 28) % 7;
            for (let i=0;i<9;i++) { const tx=(2+i*7+toothOff)*u; ctx.beginPath(); ctx.moveTo(tx,-8.5*u); ctx.lineTo((tx/u+3)*u,-11*u); ctx.moveTo(tx,8.5*u); ctx.lineTo((tx/u+3)*u,11*u); ctx.stroke(); }
            ctx.fillStyle = '#e85d04'; // engine body
            ctx.beginPath(); ctx.moveTo(-43*u,-15*u); ctx.lineTo(-12*u,-17*u); ctx.quadraticCurveTo(-3*u,-16*u,-3*u,-6*u); ctx.lineTo(-3*u,12*u); ctx.quadraticCurveTo(-4*u,18*u,-13*u,18*u); ctx.lineTo(-38*u,16*u); ctx.quadraticCurveTo(-46*u,14*u,-46*u,4*u); ctx.lineTo(-45*u,-8*u); ctx.quadraticCurveTo(-45*u,-14*u,-43*u,-15*u); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#ff8c42'; ctx.fillRect(-42*u,-14*u,34*u,7*u);
            ctx.fillStyle = '#7c2d12'; for (let i=0;i<4;i++) ctx.fillRect((-38+i*7)*u,2*u,4*u,11*u); // vents
            ctx.fillStyle = '#1d1d28'; ctx.beginPath(); ctx.arc(-20*u,-4*u,7*u,0,Math.PI*2); ctx.fill(); // pull starter
            ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(-20*u,-4*u,3*u,0,Math.PI*2); ctx.fill();
            ctx.strokeStyle = '#14141c'; ctx.lineWidth = 6*u; // front wrap handle
            ctx.beginPath(); ctx.moveTo(-34*u,-15*u); ctx.quadraticCurveTo(-25*u,-31*u,-8*u,-25*u); ctx.quadraticCurveTo(1*u,-21*u,0*u,-9*u); ctx.stroke();
            ctx.strokeStyle = '#14141c'; ctx.lineWidth = 6.5*u; // rear handle
            ctx.beginPath(); ctx.moveTo(-44*u,7*u); ctx.quadraticCurveTo(-58*u,8*u,-56*u,20*u); ctx.quadraticCurveTo(-54*u,29*u,-40*u,24*u); ctx.stroke();
            ctx.fillStyle = '#ffd23c'; ctx.fillRect(-11*u,-13*u,5*u,8*u); // warning plate
          } else if (slotI === 0 && weaponRef.current.melee === 'golf club') { // v444 golf club: long thin shaft, driver head, grip
            ctx.rotate(-0.7); ctx.lineCap = 'round';
            ctx.strokeStyle = '#9aa4b2'; ctx.lineWidth = 4.6*u;
            ctx.beginPath(); ctx.moveTo(-40*u,0); ctx.lineTo(38*u,0); ctx.stroke(); // shaft
            ctx.strokeStyle = '#e8edf2'; ctx.lineWidth = 1.8*u;
            ctx.beginPath(); ctx.moveTo(-40*u,-1.4*u); ctx.lineTo(38*u,-1.4*u); ctx.stroke();
            ctx.strokeStyle = '#14141c'; ctx.lineWidth = 8*u;
            ctx.beginPath(); ctx.moveTo(-46*u,0); ctx.lineTo(-28*u,0); ctx.stroke(); // grip
            ctx.strokeStyle = '#3a3a48'; ctx.lineWidth = 2*u;
            for (let i=0;i<4;i++) { ctx.beginPath(); ctx.moveTo((-43+i*4.4)*u,-4*u); ctx.lineTo((-43+i*4.4)*u,4*u); ctx.stroke(); }
            ctx.fillStyle = '#20242e'; // driver head
            ctx.beginPath(); ctx.moveTo(36*u,-3*u); ctx.quadraticCurveTo(52*u,-16*u,62*u,-10*u); ctx.quadraticCurveTo(66*u,2*u,56*u,10*u); ctx.quadraticCurveTo(44*u,14*u,36*u,5*u); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#39424f';
            ctx.beginPath(); ctx.moveTo(40*u,-4*u); ctx.quadraticCurveTo(52*u,-13*u,60*u,-8*u); ctx.quadraticCurveTo(58*u,-2*u,44*u,0); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = '#c8d2de'; ctx.lineWidth = 2.4*u;
            ctx.beginPath(); ctx.moveTo(56*u,-9*u); ctx.quadraticCurveTo(63*u,0,54*u,9*u); ctx.stroke(); // face
            ctx.fillStyle = '#d63a2c'; ctx.beginPath(); ctx.arc(48*u,4*u,3*u,0,Math.PI*2); ctx.fill(); // accent
          } else if (slotI === 0 && weaponRef.current.melee === 'nightstick') { // v443 nightstick: black baton, side handle, rounded tip
            ctx.rotate(-0.7); ctx.lineCap = 'round';
            ctx.strokeStyle = '#17171f'; ctx.lineWidth = 11*u;
            ctx.beginPath(); ctx.moveTo(-42*u,0); ctx.lineTo(48*u,0); ctx.stroke(); // long shaft
            ctx.strokeStyle = '#3d3d4d'; ctx.lineWidth = 3.6*u;
            ctx.beginPath(); ctx.moveTo(-42*u,-2.6*u); ctx.lineTo(48*u,-2.6*u); ctx.stroke(); // highlight
            ctx.strokeStyle = '#23232e'; ctx.lineWidth = 8*u;
            ctx.beginPath(); ctx.moveTo(-24*u,0); ctx.lineTo(-24*u,26*u); ctx.stroke(); // side handle
            ctx.strokeStyle = '#55556a'; ctx.lineWidth = 2.6*u;
            ctx.beginPath(); ctx.moveTo(-26.4*u,2*u); ctx.lineTo(-26.4*u,24*u); ctx.stroke();
            ctx.fillStyle = '#0d0d13'; ctx.beginPath(); ctx.arc(-24*u,28*u,5*u,0,Math.PI*2); ctx.fill(); // handle knob
            ctx.fillStyle = '#2e2e3c'; for (let i=0;i<3;i++) ctx.fillRect((-40+i*6)*u,-5.5*u,2.4*u,11*u); // grip rings
            ctx.fillStyle = '#454556'; ctx.beginPath(); ctx.ellipse(50*u,0,4*u,5.5*u,0,0,Math.PI*2); ctx.fill(); // tip cap
          } else if (slotI === 0 && weaponRef.current.melee === 'crowbar') { // v442 crowbar: red bar, curved claw fork, chisel end
            ctx.rotate(-0.7);
            ctx.strokeStyle = '#c22e24'; ctx.lineWidth = 9*u; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(-38*u,0); ctx.lineTo(34*u,0); ctx.quadraticCurveTo(52*u,-1*u,54*u,-15*u); ctx.stroke(); // shaft + gooseneck
            ctx.strokeStyle = '#e05244'; ctx.lineWidth = 3.4*u;
            ctx.beginPath(); ctx.moveTo(-38*u,-2.2*u); ctx.lineTo(34*u,-2.2*u); ctx.quadraticCurveTo(49*u,-3*u,51*u,-13*u); ctx.stroke(); // highlight
            ctx.strokeStyle = '#d7dde6'; ctx.lineWidth = 6*u; // silver claw fork
            ctx.beginPath(); ctx.moveTo(54*u,-15*u); ctx.lineTo(47*u,-27*u); ctx.moveTo(54*u,-15*u); ctx.lineTo(60*u,-27*u); ctx.stroke();
            ctx.fillStyle = '#d7dde6';
            ctx.beginPath(); ctx.moveTo(-38*u,-4.5*u); ctx.lineTo(-52*u,-7*u); ctx.lineTo(-52*u,7*u); ctx.lineTo(-38*u,4.5*u); ctx.closePath(); ctx.fill(); // chisel end
            ctx.fillStyle = '#8a95a5'; ctx.fillRect(-52*u,-7*u,4*u,14*u);
          } else if (slotI === 0 && weaponRef.current.melee === 'machete') { // v441 machete: long broad blade, upswept tip, wood grip
            ctx.rotate(-0.7);
            ctx.fillStyle = '#c9d2dc';
            ctx.beginPath(); ctx.moveTo(-8*u,-6.5*u); ctx.lineTo(34*u,-7.5*u); ctx.quadraticCurveTo(50*u,-7*u,56*u,-1*u); ctx.quadraticCurveTo(52*u,5*u,40*u,7.5*u); ctx.lineTo(-8*u,6.5*u); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#eef3f8';
            ctx.beginPath(); ctx.moveTo(-8*u,-6.5*u); ctx.lineTo(34*u,-7.5*u); ctx.quadraticCurveTo(50*u,-7*u,56*u,-1*u); ctx.lineTo(-8*u,0.6*u); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = 'rgba(80,95,115,0.9)'; ctx.lineWidth = 1.6*u;
            ctx.beginPath(); ctx.moveTo(-3*u,-2.4*u); ctx.lineTo(44*u,-3.4*u); ctx.stroke();
            ctx.fillStyle = '#6e4520'; ctx.fillRect(-30*u,-5*u,22*u,10*u); // wood grip
            ctx.fillStyle = '#8a5a2b'; ctx.fillRect(-30*u,-5*u,22*u,3.4*u);
            ctx.fillStyle = '#3a2410'; for (let i=0;i<3;i++) { ctx.beginPath(); ctx.arc((-25+i*7)*u,0,1.7*u,0,Math.PI*2); ctx.fill(); } // rivets
            ctx.beginPath(); ctx.ellipse(-32*u,1*u,3.4*u,6.6*u,0,0,Math.PI*2); ctx.fill(); // hooked pommel
          } else if (slotI === 0 && weaponRef.current.melee === 'knife') { // v440 knife SMALL, not a sword
            ctx.rotate(-0.7); ctx.scale(0.62, 0.82); // v440 shrink wheel knife
            ctx.fillStyle = '#d7dde6';
            ctx.beginPath(); ctx.moveTo(-6*u,-5.2*u); ctx.lineTo(30*u,-4.2*u); ctx.quadraticCurveTo(46*u,-2*u,50*u,0); ctx.quadraticCurveTo(42*u,4.6*u,28*u,5.4*u); ctx.lineTo(-6*u,5.2*u); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#f4f8fc';
            ctx.beginPath(); ctx.moveTo(-6*u,-5.2*u); ctx.lineTo(30*u,-4.2*u); ctx.quadraticCurveTo(46*u,-2*u,50*u,0); ctx.lineTo(-6*u,0.4*u); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = 'rgba(90,105,125,0.9)'; ctx.lineWidth = 1.6*u;
            ctx.beginPath(); ctx.moveTo(-2*u,-1.4*u); ctx.lineTo(38*u,-1*u); ctx.stroke(); // fuller
            ctx.fillStyle = '#8a6a2f'; ctx.fillRect(-11*u,-8*u,5*u,16*u); // brass guard
            ctx.fillStyle = '#1d1d28'; ctx.fillRect(-34*u,-4.8*u,23*u,9.6*u); // grip
            ctx.fillStyle = '#3a3a48'; for (let i=0;i<4;i++) ctx.fillRect((-31+i*5.4)*u,-4.8*u,2*u,9.6*u);
            ctx.fillStyle = '#8a6a2f'; ctx.beginPath(); ctx.ellipse(-36*u,0,3*u,6.4*u,0,0,Math.PI*2); ctx.fill(); // pommel
          } else if (slotI === 0) { // bat in the fist slot: wood barrel, taper, grip, knob
            ctx.rotate(-0.7);
            ctx.fillStyle = '#8a5a2b';
            ctx.beginPath(); ctx.moveTo(-34*u,-3.4*u); ctx.lineTo(18*u,-8.6*u); ctx.quadraticCurveTo(40*u,-9.6*u,42*u,0); ctx.quadraticCurveTo(40*u,9.6*u,18*u,8.6*u); ctx.lineTo(-34*u,3.4*u); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#c98d4b';
            ctx.beginPath(); ctx.moveTo(-34*u,-3.4*u); ctx.lineTo(18*u,-8.6*u); ctx.quadraticCurveTo(40*u,-9.6*u,42*u,-2*u); ctx.lineTo(-34*u,0.6*u); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = 'rgba(90,52,18,0.75)'; ctx.lineWidth = 1.7*u;
            ctx.beginPath(); ctx.moveTo(-28*u,-1.6*u); ctx.quadraticCurveTo(8*u,-5.4*u,38*u,-4.2*u); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-28*u,1.8*u); ctx.quadraticCurveTo(8*u,5.2*u,38*u,4.4*u); ctx.stroke();
            ctx.fillStyle = '#3a2410'; ctx.fillRect(-42*u,-4.6*u,9*u,9.2*u); // grip tape
            ctx.fillStyle = '#5e3c17'; ctx.beginPath(); ctx.ellipse(-44*u,0,3.4*u,7*u,0,0,Math.PI*2); ctx.fill(); // knob
          } else { // grenade: olive pineapple, fuse cap, lever, pull ring
            ctx.translate(0, 2 * u);
            ctx.fillStyle = '#4a5537'; ctx.beginPath(); ctx.ellipse(0, 6*u, 15*u, 18*u, 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#74855a'; ctx.beginPath(); ctx.ellipse(-4.6*u, 0, 6.6*u, 11.4*u, 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(20,26,14,0.8)'; ctx.lineWidth = 2.2 * u;
            for (const yy of [-3, 4, 11, 18]) { ctx.beginPath(); ctx.moveTo(-13.6*u, yy*u); ctx.lineTo(13.6*u, yy*u); ctx.stroke(); }
            for (const xx of [-8, 0, 8]) { ctx.beginPath(); ctx.moveTo(xx*u, -10*u); ctx.lineTo(xx*u, 22*u); ctx.stroke(); }
            ctx.fillStyle = '#39422b'; ctx.fillRect(-5.4*u, -18*u, 10.8*u, 9*u);
            ctx.fillStyle = '#9aa184'; ctx.fillRect(-5.4*u, -18*u, 10.8*u, 3.2*u);
            ctx.strokeStyle = '#d8d8d8'; ctx.lineWidth = 2.6 * u;
            ctx.beginPath(); ctx.moveTo(5*u, -15.4*u); ctx.lineTo(17*u, -20*u); ctx.stroke();
            ctx.beginPath(); ctx.arc(21*u, -17.4*u, 5.6*u, 0, Math.PI * 2); ctx.stroke();
          }
          ctx.restore();
        };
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
          const rax = pad.axes[2] ?? 0; const ray = pad.axes[3] ?? 0; // R3 stick: tank target aim (v352)
          inputRef.current.rx = Math.hypot(rax, ray) > 0.18 ? rax : 0;
          inputRef.current.ry = Math.hypot(rax, ray) > 0.18 ? ray : 0;
          // v495 GTA5 CONTROLS (no crouch): X jump/handbrake, Square
          // reload, Circle look back in vehicle, Triangle enter,
          // R2 shoot/gas, L2 aim/brake, L1 wheel on foot / SHOOT in
          // vehicle (right stick = target), L3 run.
          const drv495 = carRef.current.driving;
          const tank495 = drv495 && (carRef.current.kind === 'tank' || carRef.current.kind === 'missilelauncher');
          const l1Now495 = !!pad.buttons[4]?.pressed || inputRef.current.l1Touch;
          if ((!!pad.buttons[7]?.pressed || inputRef.current.r2Touch) && !drv495 && !inputRef.current.r2) inputRef.current.punchAt = performance.now(); // R2 attack edge (punch/melee)
          if (l1Now495 && drv495 && !inputRef.current.r2) inputRef.current.punchAt = performance.now();
          inputRef.current.r2 = drv495 ? l1Now495 : (!!pad.buttons[7]?.pressed || inputRef.current.r2Touch || inputRef.current.fireKey); // internal fire
          inputRef.current.square = drv495 ? (l1Now495 && !tank495) : (!!pad.buttons[6]?.pressed || inputRef.current.l2Touch || inputRef.current.aimKey); // internal aim pop-up / L2 aim
          inputRef.current.circle = drv495 && (!!pad.buttons[6]?.pressed || inputRef.current.l2Touch); // internal brake/reverse/down = L2
          inputRef.current.cross = drv495 && (!!pad.buttons[7]?.pressed || inputRef.current.r2Touch); // internal gas/up = R2
          inputRef.current.handbrake = drv495 && (!!pad.buttons[0]?.pressed || inputRef.current.xTouch); // X handbrake
          if (!!pad.buttons[10]?.pressed || inputRef.current.l3Touch) run = true; // v503 L3 run (hold), his correction
          inputRef.current.lookBehind = drv495 && (!!pad.buttons[1]?.pressed || inputRef.current.circleBtnTouch); // Circle look back
          if (!!pad.buttons[2]?.pressed && !(draw as any)._sqWas495) inputRef.current.reloadAt = performance.now(); // Square reload
          (draw as any)._sqWas495 = !!pad.buttons[2]?.pressed;
          const xNow495 = !!pad.buttons[0]?.pressed || inputRef.current.xTouch;
          if (xNow495 && !(draw as any)._xWas495 && !drv495) inputRef.current.jumpAt = performance.now(); // X jump
          (draw as any)._xWas495 = xNow495;
        }
        if (!pads.some(Boolean)) { const drv495b = carRef.current.driving; const tank495b = drv495b && (carRef.current.kind === 'tank' || carRef.current.kind === 'missilelauncher');
          if (((inputRef.current.r2Touch && !drv495b) || (inputRef.current.l1Touch && drv495b)) && !inputRef.current.r2) inputRef.current.punchAt = performance.now();
          inputRef.current.r2 = drv495b ? inputRef.current.l1Touch : (inputRef.current.r2Touch || inputRef.current.fireKey);
          inputRef.current.square = drv495b ? (inputRef.current.l1Touch && !tank495b) : (inputRef.current.l2Touch || inputRef.current.aimKey);
          inputRef.current.circle = drv495b && inputRef.current.l2Touch;
          inputRef.current.cross = drv495b && inputRef.current.r2Touch;
          inputRef.current.handbrake = drv495b && inputRef.current.xTouch;
          if (inputRef.current.l3Touch) run = true; // v503 L3 run
          inputRef.current.lookBehind = drv495b && inputRef.current.circleBtnTouch;
          const xNow495b = inputRef.current.xTouch;
          if (xNow495b && !(draw as any)._xWas495 && !drv495b) inputRef.current.jumpAt = performance.now();
          (draw as any)._xWas495 = xNow495b; }
        // v495 GTA5 L1 weapon wheel on foot: hold L1, right stick
        // (or left stick / joystick) picks, release L1 to equip.
        // Q/E still cycle on keyboard.
        if (!carRef.current.driving) { if (inputRef.current.prevKey) cycleWeapon(-1); if (inputRef.current.nextKey) cycleWeapon(1); }
        inputRef.current.prevKey = false; inputRef.current.nextKey = false;
        {
          const wp495 = weaponRef.current;
          const l1Wheel = !pauseRef.current.open && !carRef.current.driving && (pads.some((pad) => pad?.buttons[4]?.pressed) || inputRef.current.l1Touch); // v506 L1 in pause = tab, no wheel behind menu
          if (l1Wheel && !wp495.wheelOpen) { wp495.wheelOpen = true; wp495.wheelSel = wp495.slot; }
          if (wp495.wheelOpen && l1Wheel) {
            const wx = Math.abs(inputRef.current.rx) > 0.25 ? inputRef.current.rx : ix;
            const wy = Math.abs(inputRef.current.rx) > 0.25 || Math.abs(inputRef.current.ry) > 0.25 ? inputRef.current.ry : iy;
            if (Math.hypot(wx, wy) > 0.35) {
              let ang = Math.atan2(wy, wx) + Math.PI / 2; // 0 = up = slot 0
              if (ang < 0) ang += Math.PI * 2;
              wp495.wheelSel = Math.round(ang / (Math.PI * 2 / 8)) % 8;
            }
          }
          if (wp495.wheelOpen && !l1Wheel) {
            wp495.wheelOpen = false;
            const owned495 = [true, wp495.hasPistol && wp495.pistolAmmo + wp495.mag > 0, wp495.hasMG && wp495.mgAmmo + wp495.mgMag > 0, wp495.hasFlame && wp495.flameFuel + wp495.flameTank > 0, wp495.hasRocket && wp495.rocketAmmo + wp495.rocketMag > 0, wp495.hasShotgun && wp495.shotgunAmmo + wp495.shotgunMag > 0, wp495.hasGrenade && wp495.grenadeAmmo + wp495.grenadeMag > 0, wp495.hasCarBomb && (wp495.carBombAmmo > 0 || wp495.carBombArmed)];
            if (owned495[wp495.wheelSel]) { wp495.slot = wp495.wheelSel; wp495.reloading = false; }
          }
          inputRef.current.l2 = wp495.wheelOpen;
        }
        const l3Now = pads.some((pad) => pad?.buttons[10]?.pressed);
        if (l3Now && !(draw as any)._l3Was && carRef.current.driving) { weaponRef.current.msg = 'HORN'; weaponRef.current.msgUntil = performance.now() + 900; } // GTA5 L3 horn in vehicle; on foot L3 = run (v503)
        (draw as any)._l3Was = l3Now;
        inputRef.current.circleWas = inputRef.current.circle;
        inputRef.current.squareWas = inputRef.current.square;
        // ---- v277 PAUSE MENU: inventory / map / achievement /
        // online / friends. Options/Start, Esc/P, touch PAUSE pill.
        // World/people/cars freeze behind a snapshot of the last
        // frame; resume drops back into the same moment.
        {
          const pz = pauseRef.current;
          const padBtn = (i: number) => pads.some((pad) => pad?.buttons[i]?.pressed);
          const optNow = padBtn(9); // Options / Start
          if ((optNow && !pz.optWas) || inputRef.current.pauseKey) {
            pz.open = !pz.open;
            if (pz.open) { pz.snap = null; pz.msg = ''; weaponRef.current.wheelOpen = false; saveStats(); }
          }
          inputRef.current.pauseKey = false;
          pz.optWas = optNow;
          if (!pz.open) {
            if (pz.hudHidden) {
              pz.hudHidden = false; pz.snap = null; pz.rects = [];
              if (!(indoorRef.current.active && indoorRef.current.shopOpen)) {
                document.querySelectorAll('.shop-hide').forEach((el) => { (el as HTMLElement).style.display = ''; });
              }
            }
            // achievement tracking from real play (never while paused)
            const st: any = statsRef.current;
            const heroT = heroRef.current;
            if (st.lastX !== null && st.lastY !== null) {
              const dd = Math.hypot(heroT.x - st.lastX, heroT.y - st.lastY);
              if (dd > 0 && dd < 6) st.distanceM += dd; // bigger jump = teleport/origin shift, not travel
            }
            st.lastX = heroT.x; st.lastY = heroT.y;
            const wpT = weaponRef.current;
            const ownedCount = [wpT.hasPistol, wpT.hasMG, wpT.hasFlame, wpT.hasRocket, wpT.hasShotgun, wpT.hasGrenade, wpT.hasCarBomb, !!wpT.melee].filter(Boolean).length;
            if (ownedCount > st.weaponsMax) { st.weaponsMax = ownedCount; saveStats(); }
            if (playerRef.current.money > st.cashMax) { st.cashMax = playerRef.current.money; saveStats(); }
            if (now - st.saveAt > 4000) { st.saveAt = now; saveStats(); }
          } else {
            inputRef.current.r2 = false; inputRef.current.punchAt = 0; // no shooting out of the menu
            if (!pz.hudHidden) {
              pz.hudHidden = true;
              document.querySelectorAll('.shop-hide').forEach((el) => { (el as HTMLElement).style.display = 'none'; });
              if (promptRef.current) promptRef.current.style.display = 'none';
              if (loadRef.current) loadRef.current.style.display = 'none';
            }
            const wp = weaponRef.current;
            const pl = playerRef.current;
            const st: any = statsRef.current;
            const weaponRows = [
              { slot: 0, name: wp.melee ? wp.melee.toUpperCase() : 'FIST', ammo: wp.melee ? 'MELEE' : '', has: true }, // melee replaces fist
              { slot: 1, name: 'PISTOL', ammo: wp.mag + ' / ' + fmtN(wp.pistolAmmo), has: wp.hasPistol },
              { slot: 2, name: 'MACHINE GUN', ammo: wp.mgMag + ' / ' + fmtN(wp.mgAmmo), has: wp.hasMG },
              { slot: 3, name: 'FLAME THROWER', ammo: wp.flameTank + ' / ' + fmtN(wp.flameFuel), has: wp.hasFlame },
              { slot: 4, name: 'ROCKET LAUNCHER', ammo: wp.rocketMag + ' / ' + fmtN(wp.rocketAmmo), has: wp.hasRocket },
              { slot: 5, name: 'SHOTGUN', ammo: wp.shotgunMag + ' / ' + fmtN(wp.shotgunAmmo), has: wp.hasShotgun },
              { slot: 6, name: 'GRENADE', ammo: wp.grenadeMag + ' / ' + fmtN(wp.grenadeAmmo), has: wp.hasGrenade },
              { slot: 7, name: 'CAR BOMB', ammo: wp.carBombArmed ? 'ARMED' : fmtN(wp.carBombAmmo), has: wp.hasCarBomb },
            ].filter((r) => r.has);
            const ownedCount = weaponRows.length - 1 + (wp.melee ? 1 : 0); // fist doesn't count, the melee in its slot does
            // INVENTORY separate lists (v278): GUNS / FOOD / MISC.
            // Flat row list for navigation; headers drawn between.
            const invRows = [
              ...weaponRows.map((r) => ({ sec: 'GUNS', icon: '', slot: r.slot, name: r.name, right: (r.ammo ? r.ammo + '   ' : '') + (wp.slot === r.slot ? '● EQUIPPED' : '△ equip'), act: 'equip' })),
              { sec: 'FOOD', icon: '✚', slot: -1, name: 'HEALTH PACK', right: 'x' + fmtN(pl.healthPacks) + '  ·  △ use +50', act: 'health' },
              { sec: 'FOOD', icon: '🍔', slot: -1, name: 'FOOD', right: 'x' + fmtN(pl.food) + '  ·  △ eat +25', act: 'food' },
              { sec: 'MISC', icon: '💵', slot: -1, name: 'CASH', right: '$' + fmtN(pl.money), act: 'misc' },
              { sec: 'MISC', icon: '🛡', slot: -1, name: 'BODY ARMOR', right: Math.round(pl.armor) + ' / 100', act: 'misc' },
            ];
            const achievements = [
              { name: 'FIRST BLOOD', desc: 'Kill 1 person', cur: st.kills, goal: 1 },
              { name: 'STREET SWEEPER', desc: 'Kill 10 gang members', cur: st.gangKills, goal: 10 },
              { name: 'FIRST GUN', desc: 'Own 1 weapon', cur: Math.max(st.weaponsMax, ownedCount), goal: 1 },
              { name: 'FULL ARSENAL', desc: 'Own all 8 weapons', cur: Math.max(st.weaponsMax, ownedCount), goal: 8 },
              { name: 'LOADED', desc: 'Earn $1,000', cur: st.moneyEarned, goal: 1000 },
              { name: 'STACKED', desc: 'Hold $1,000 cash', cur: Math.max(st.cashMax, pl.money), goal: 1000 },
              { name: 'SHOPPER', desc: 'Enter 1 store', cur: st.storesVisited, goal: 1 },
              { name: 'REGULAR', desc: 'Enter 10 stores', cur: st.storesVisited, goal: 10 },
              { name: 'EXPLORER', desc: 'Travel 1 km', cur: Math.floor(st.distanceM), goal: 1000 },
              { name: 'ROAD TRIP', desc: 'Travel 10 km', cur: Math.floor(st.distanceM), goal: 10000 },
              { name: 'TANK CANNON', desc: 'Fire the tank cannon 1 time', cur: st.tankShots || 0, goal: 1 },
              { name: 'MISSILE STRIKE', desc: 'Launch 1 missile', cur: st.missileShots || 0, goal: 1 },
              { name: 'TAKE FLIGHT', desc: 'Fly a helicopter up high 1 time', cur: st.heliFlights || 0, goal: 1 },
            ];
            const rowCount = pz.tab === 0 ? invRows.length : pz.tab === 2 ? achievements.length : 0;
            if (pz.sel >= rowCount) pz.sel = Math.max(0, rowCount - 1);
            // menu controls: stick/dpad/WASD/arrows, Triangle select, Circle back
            const up = iy < -0.5, down = iy > 0.5, left = ix < -0.5, right = ix > 0.5;
            const tri = inputRef.current.triangle || padBtn(3);
            const circ = pads.some((pad) => pad?.buttons[1]?.pressed) || inputRef.current.circleBtnTouch; // Circle back
            const sq = inputRef.current.square;
            // v506 CONTROLLER ON THE MAP LEGEND (his order): stick /
            // d-pad moves the red cursor over the legend icons,
            // Triangle/X selects that type (same as tapping it),
            // Square = GPS line to the closest one, R2/L2 zoom,
            // L1/R1 switch tabs. Other tabs keep left/right tabs.
            const l1Btn = padBtn(4), r1Btn = padBtn(5);
            if (l1Btn && !pz.l1Was) { pz.tab = (pz.tab + 4) % 5; pz.sel = 0; pz.msg = ''; }
            if (r1Btn && !pz.r1Was) { pz.tab = (pz.tab + 1) % 5; pz.sel = 0; pz.msg = ''; }
            pz.l1Was = l1Btn; pz.r1Was = r1Btn;
            if (pz.tab === 1) {
              const lgCols506 = (w - 36) > 330 ? 3 : 2;
              const lgCount506 = 20; // YOU + 19 types
              // hold-to-repeat so a slow frame never eats a d-pad tap
              const navRep506 = (held: boolean, was: boolean) => held && (!was || performance.now() - ((pz as any).navAt || 0) > 260) ? ((pz as any).navAt = performance.now(), true) : false;
              if (navRep506(left, pz.leftWas)) pz.legendSel = (pz.legendSel + lgCount506 - 1) % lgCount506;
              if (navRep506(right, pz.rightWas)) pz.legendSel = (pz.legendSel + 1) % lgCount506;
              if (navRep506(up, pz.upWas)) pz.legendSel = (pz.legendSel + lgCount506 - lgCols506) % lgCount506;
              if (navRep506(down, pz.downWas)) pz.legendSel = (pz.legendSel + lgCols506) % lgCount506;
              const r2Btn = padBtn(7), l2Btn = padBtn(6);
              if (r2Btn && !(pz as any).r2Was) pz.mapZoom = Math.min(6, pz.mapZoom * 1.35);
              if (l2Btn && !(pz as any).l2Was) pz.mapZoom = Math.max(0.35, pz.mapZoom / 1.35);
              (pz as any).r2Was = r2Btn; (pz as any).l2Was = l2Btn;
            } else {
              if (left && !pz.leftWas) { pz.tab = (pz.tab + 4) % 5; pz.sel = 0; pz.msg = ''; }
              if (right && !pz.rightWas) { pz.tab = (pz.tab + 1) % 5; pz.sel = 0; pz.msg = ''; }
              if (up && !pz.upWas && rowCount > 0) pz.sel = (pz.sel + rowCount - 1) % rowCount;
              if (down && !pz.downWas && rowCount > 0) pz.sel = (pz.sel + 1) % rowCount;
            }
            const useHealth = () => {
              if (pl.hp >= 100) pz.msg = 'LIFE FULL';
              else if (pl.healthPacks > 0) { pl.healthPacks--; pl.hp = Math.min(100, pl.hp + 50); pz.msg = 'HEALTH +50 · LIFE ' + Math.round(pl.hp); }
              else pz.msg = 'NO HEALTH PACKS';
            };
            const useFood = () => {
              if (pl.hp >= 100) pz.msg = 'LIFE FULL';
              else if (pl.food > 0) { pl.food--; pl.hp = Math.min(100, pl.hp + 25); pz.msg = 'FOOD +25 · LIFE ' + Math.round(pl.hp); }
              else pz.msg = 'NO FOOD';
            };
            if (sq && !pz.sqWas && pz.tab === 0) {
              const row = invRows[pz.sel];
              if (row?.act === 'food') useFood();
              else if (row?.act === 'health') useHealth();
            }
            const xBtn506 = padBtn(0), sqBtn506 = padBtn(2);
            if (pz.tab === 1 && sqBtn506 && !pz.sqMapWas) { // v506 Square = GPS to closest of cursor type
              const r506 = pz.rects.filter((r: any) => r.legend)[pz.legendSel];
              if (r506 && r506.nearest) {
                setGps(r506.legend, r506.glyph || '▲', r506.color || '#1f8ac9', r506.nearest.g.x, r506.nearest.g.y);
                pz.open = false;
                weaponRef.current.msg = 'GPS → ' + r506.legend; weaponRef.current.msgUntil = performance.now() + 3000;
              } else pz.msg = 'NO ' + (r506 ? r506.legend : '') + ' LOADED NEARBY';
            }
            pz.sqMapWas = sqBtn506;
            if ((tri && !pz.triWas) || (xBtn506 && !pz.xWas && pz.tab === 1) || pz.act) {
              pz.act = false;
              inputRef.current.jumpAt = 0;
              if (pz.tab === 1) { // v506 Triangle/X selects the legend type under the cursor
                const r506 = pz.rects.filter((r: any) => r.legend)[pz.legendSel];
                if (r506) {
                  if (r506.legend === 'YOU' || pz.mapFilter === r506.legend) { pz.mapFilter = ''; pz.mapPanX = 0; pz.mapPanY = 0; pz.mapZoom = 1; pz.msg = ''; }
                  else {
                    pz.mapFilter = r506.legend;
                    if (r506.nearest) {
                      const heroL = heroRef.current;
                      const inc = (r506.nearestList || [r506.nearest]).filter((e2: any, i2: number) => i2 === 0 || e2.d <= Math.max(700, r506.nearest.d * 1.9));
                      let minX = heroL.x, maxX = heroL.x, minY = heroL.y, maxY = heroL.y;
                      for (const e2 of inc) { minX = Math.min(minX, e2.g.x); maxX = Math.max(maxX, e2.g.x); minY = Math.min(minY, e2.g.y); maxY = Math.max(maxY, e2.g.y); }
                      pz.mapPanX = (minX + maxX) / 2 - heroL.x; pz.mapPanY = (minY + maxY) / 2 - heroL.y;
                      const needRange = Math.max((maxX - minX) * 1.45, (maxY - minY) * 1.2) + 320;
                      pz.mapZoom = Math.max(0.35, Math.min(3, 1700 / needRange));
                      pz.msg = r506.legend + ' · CLOSEST ' + (r506.nearest.d >= 1000 ? (r506.nearest.d / 1000).toFixed(1) + 'km' : Math.round(r506.nearest.d) + 'm') + ' · □ = GPS';
                    } else { pz.mapPanX = 0; pz.mapPanY = 0; pz.msg = 'NO ' + r506.legend + ' LOADED NEARBY'; }
                  }
                }
              }
              else if (pz.tab === 0) {
                const row = invRows[pz.sel];
                if (row?.act === 'health') useHealth();
                else if (row?.act === 'food') useFood();
                else if (row?.act === 'equip') { wp.slot = row.slot; wp.reloading = false; pz.msg = row.name + ' EQUIPPED'; }
                else if (row) pz.msg = row.name + '  ' + row.right;
              }
            }
            pz.upWas = up; pz.downWas = down; pz.leftWas = left; pz.rightWas = right;
            pz.triWas = tri; pz.sqWas = sq; pz.xWas = xBtn506;
            if (circ && !pz.circWas) {
              pz.open = false; pz.circWas = true;
              inputRef.current.jumpAt = 0; inputRef.current.circle = false; inputRef.current.circleBtnTouch = false;
              raf = requestAnimationFrame(draw);
              return;
            }
            pz.circWas = circ;
            // ---- draw the menu over the frozen world ----
            if (!pz.snap) {
              const snap = document.createElement('canvas');
              snap.width = canvas.width; snap.height = canvas.height;
              snap.getContext('2d')?.drawImage(canvas, 0, 0);
              pz.snap = snap;
            }
            ctx.drawImage(pz.snap, 0, 0, w, h);
            ctx.fillStyle = 'rgba(5,8,16,0.72)'; ctx.fillRect(0, 0, w, h);
            const pw = w, ph = h; // v504 pause menu fills the whole screen
            const px = 0, py = 0;
            const rr = (x: number, y: number, rw: number, rh: number, r: number) => {
              ctx.beginPath();
              ctx.moveTo(x + r, y); ctx.arcTo(x + rw, y, x + rw, y + rh, r); ctx.arcTo(x + rw, y + rh, x, y + rh, r);
              ctx.arcTo(x, y + rh, x, y, r); ctx.arcTo(x, y, x + rw, y, r); ctx.closePath();
            };
            rr(px, py, pw, ph, 0); // v504 full-bleed, no rounded corners showing the world
            ctx.fillStyle = 'rgba(13,18,30,0.97)'; ctx.fill();
            rr(px + 1.5, py + 1.5, pw - 3, ph - 3, 0);
            ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 3; ctx.stroke();
            ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; // v489 title left: pause pill sits top-center
            ctx.fillStyle = '#ffd23c'; ctx.font = 'bold 26px sans-serif';
            ctx.fillText('⏸ PAUSED', px + 18, py + 30);
            ctx.textAlign = 'center';
            pz.rects = [{ x: px + pw - 52, y: py + 8, w: 44, h: 44, close: true }];
            ctx.fillStyle = '#ffffff'; ctx.font = 'bold 24px sans-serif';
            ctx.fillText('✕', px + pw - 30, py + 30);
            const tabs = ['INVENTORY', 'MAP', 'ACHIEVEMENT', 'ONLINE', 'FRIENDS'];
            const tabW = (pw - 24) / 5, tabY = py + 56;
            tabs.forEach((t, i) => {
              const tx = px + 12 + i * tabW;
              pz.rects.push({ x: tx, y: tabY, w: tabW - 4, h: 42, tab: i });
              rr(tx, tabY, tabW - 4, 42, 9);
              ctx.fillStyle = pz.tab === i ? '#ffd23c' : 'rgba(255,255,255,0.10)'; ctx.fill();
              ctx.fillStyle = pz.tab === i ? '#14141a' : '#ffffff';
              ctx.font = 'bold ' + Math.min(13, Math.max(8, tabW / 8.6)) + 'px sans-serif';
              ctx.fillText(t, tx + (tabW - 4) / 2, tabY + 21);
            });
            const cy0 = tabY + 58, cx0 = px + 18, cw = pw - 36;
            const bar = (x: number, y: number, bw: number, frac: number, color: string) => {
              rr(x, y, bw, 13, 6); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
              if (frac > 0) { rr(x, y, Math.max(13, bw * Math.min(1, frac)), 13, 6); ctx.fillStyle = color; ctx.fill(); }
            };
            if (pz.tab === 0) {
              // INVENTORY: separate GUNS / FOOD / MISC lists, real counts
              ctx.textAlign = 'left'; ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = '#37d353';
              ctx.fillText('LIFE ' + Math.round(pl.hp) + '/100', cx0, cy0 + 8);
              bar(cx0 + 118, cy0 + 1, cw - 118, pl.hp / 100, pl.hp > 50 ? '#37d353' : pl.hp > 25 ? '#ffd23c' : '#ff4030');
              const listTop = cy0 + 26, listBot = py + ph - 96, listH = listBot - listTop;
              type InvItem = { header?: string; rowIdx?: number; y: number; h: number };
              const items: InvItem[] = [];
              let iy2 = 0;
              for (const sec of ['GUNS', 'FOOD', 'MISC']) {
                items.push({ header: sec, y: iy2, h: 28 }); iy2 += 28;
                invRows.forEach((r, i) => { if (r.sec === sec) { items.push({ rowIdx: i, y: iy2, h: 46 }); iy2 += 46; } });
              }
              const selItem = items.find((it) => it.rowIdx === pz.sel);
              let off = 0;
              if (selItem) {
                if (selItem.y + selItem.h > listH) off = selItem.y + selItem.h - listH;
                if (selItem.y - off < 0) off = selItem.y;
              }
              off = Math.max(0, Math.min(off, Math.max(0, iy2 - listH)));
              const listPad = Math.max(0, (listH - iy2) / 2); // v504 center the list in the full-screen menu
              ctx.save(); ctx.beginPath(); ctx.rect(cx0 - 2, listTop, cw + 4, listH); ctx.clip();
              for (const it of items) {
                const y = listTop + listPad + it.y - off;
                if (y + it.h < listTop || y > listBot) continue;
                if (it.header) {
                  ctx.textAlign = 'left'; ctx.fillStyle = '#ffd23c'; ctx.font = 'bold 16px sans-serif';
                  ctx.fillText(it.header, cx0 + 2, y + 15);
                  if (it.header === 'GUNS' && ownedCount === 0) {
                    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = 'bold 12px sans-serif';
                    ctx.fillText('No guns yet — find one, or buy at a store', cx0 + cw - 2, y + 15);
                  }
                  ctx.strokeStyle = 'rgba(255,210,60,0.45)'; ctx.lineWidth = 1.5;
                  ctx.beginPath(); ctx.moveTo(cx0 + 2, y + 25); ctx.lineTo(cx0 + cw - 2, y + 25); ctx.stroke();
                } else {
                  const i = it.rowIdx as number;
                  const r = invRows[i];
                  const ry = y + 2, rowH = 42;
                  pz.rects.push({ x: cx0, y: ry, w: cw, h: rowH, row: i });
                  rr(cx0, ry, cw, rowH, 10);
                  ctx.fillStyle = pz.sel === i ? 'rgba(255,210,60,0.92)' : 'rgba(255,255,255,0.08)'; ctx.fill();
                  const ink = pz.sel === i ? '#14141a' : '#ffffff';
                  if (r.slot >= 0) drawWeaponIcon(r.slot, cx0 + 46, ry + rowH / 2, 0.5, 1);
                  else { ctx.textAlign = 'center'; ctx.font = 'bold 22px sans-serif'; ctx.fillStyle = r.icon === '✚' ? '#37d353' : ink; ctx.fillText(r.icon, cx0 + 46, ry + rowH / 2); }
                  // v279: big ammo counts (50/10,250) must not overlap the name --
                  // shrink right text first, then the name, until both fit the row
                  let rightPx = 14; ctx.font = 'bold ' + rightPx + 'px sans-serif';
                  while (rightPx > 10 && ctx.measureText(r.right).width > cw * 0.52) { rightPx--; ctx.font = 'bold ' + rightPx + 'px sans-serif'; }
                  const rightW = ctx.measureText(r.right).width;
                  let namePx = 16; ctx.font = 'bold ' + namePx + 'px sans-serif';
                  while (namePx > 10 && ctx.measureText(r.name).width > cw - 96 - 14 - rightW - 10) { namePx--; ctx.font = 'bold ' + namePx + 'px sans-serif'; }
                  ctx.textAlign = 'left'; ctx.fillStyle = ink;
                  ctx.fillText(r.name, cx0 + 96, ry + rowH / 2);
                  ctx.textAlign = 'right'; ctx.font = 'bold ' + rightPx + 'px sans-serif';
                  ctx.fillText(r.right, cx0 + cw - 14, ry + rowH / 2);
                }
              }
              ctx.restore();
              ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.font = 'bold 13px sans-serif';
              ctx.fillText('KILLS ' + st.kills + '   ·   GANG KILLS ' + st.gangKills + '   ·   STORES ' + st.storesVisited + '   ·   ' + (st.distanceM >= 1000 ? (st.distanceM / 1000).toFixed(1) + ' km' : Math.floor(st.distanceM) + ' m') + ' TRAVELED', px + pw / 2, py + ph - 78);
            } else if (pz.tab === 1) {
              // v489 MAP: bigger, zoom in/out (+/- buttons, pinch,
              // wheel, up/down), drag to pan, ◎ recenters on YOU.
              // Markers for every placed location type + a legend
              // that matches exactly what is drawn. No gas icon
              // (removed v486, stays removed). No real-world names.
              const hero = heroRef.current;
              const mapPlaces: Array<{ list: any[]; color: string; glyph: string; ink: string; label: string }> = [
                { list: groceryRef.current, color: '#1d9e4b', glyph: '🛒', ink: '#ffffff', label: 'STORE' },
                { list: hospitalRef.current, color: '#ffffff', glyph: '✚', ink: '#d61f1f', label: 'HOSPITAL' },
                { list: policeRef.current, color: '#2456d6', glyph: '★', ink: '#ffffff', label: 'POLICE' },
                { list: fireRef.current, color: '#e63b1f', glyph: '🔥', ink: '#ffffff', label: 'FIRE' },
                { list: bankRef.current, color: '#0f7a4d', glyph: '$', ink: '#ffffff', label: 'BANK' },
                { list: casinoRef.current, color: '#7b2d9e', glyph: '♠', ink: '#ffd23c', label: 'CASINO' },
                { list: airportRef.current, color: '#1f8ac9', glyph: '✈', ink: '#ffffff', label: 'AIRPORT' },
                { list: militaryRef.current, color: '#55663a', glyph: '✪', ink: '#ffffff', label: 'MILITARY' },
                { list: schoolRef.current, color: '#e08a00', glyph: '✎', ink: '#ffffff', label: 'SCHOOL' },
                { list: [...hotelRef.current, ...motelRef.current], color: '#c94f8a', glyph: 'H', ink: '#ffffff', label: 'HOTEL' },
                { list: [...barRef.current, ...clubRef.current], color: '#8a2be2', glyph: '🍸', ink: '#ffffff', label: 'BAR/CLUB' },
                { list: mallRef.current, color: '#d6336c', glyph: '🛍', ink: '#ffffff', label: 'MALL' },
                { list: prisonRef.current, color: '#4a4a55', glyph: '▦', ink: '#ffffff', label: 'PRISON' },
                { list: marinaRef.current, color: '#0e7c86', glyph: '⚓', ink: '#ffffff', label: 'MARINA' },
                { list: [...stadiumRef.current, ...arenaRef.current, ...ballparkRef.current], color: '#2e7d32', glyph: '⚾', ink: '#ffffff', label: 'STADIUM' },
                { list: pharmacyRef.current, color: '#12b76a', glyph: '✚', ink: '#ffffff', label: 'PHARMACY' },
                { list: libraryRef.current, color: '#6d4c2f', glyph: '📚', ink: '#ffffff', label: 'LIBRARY' },
                { list: churchRef.current, color: '#f2e3c6', glyph: '✝', ink: '#6d4c2f', label: 'CHURCH' },
                { list: [...funParkRef.current, ...zooRef.current], color: '#43a047', glyph: '🌳', ink: '#ffffff', label: 'PARK' },
              ];
              const legendCols = cw > 330 ? 3 : 2;
              const legendRows = Math.ceil((mapPlaces.length + 1) / legendCols);
              const lgRowH = 27; // v492 bigger legend tap targets
              const lgH = 32 + legendRows * lgRowH + 6;
              // v492: legend filter -- press a type, the map shows
              // that type's buildings closest to the player (nearest
              // 5 ringed + numbered with distance, rest of that type
              // normal, other types faded out).
              const filterEntry = mapPlaces.find((mp) => mp.label === pz.mapFilter) || null;
              const nearestOf = (mp: any) => [...mp.list].map((g: any) => ({ g, d: Math.hypot(g.x - hero.x, g.y - hero.y) })).sort((a: any, b: any) => a.d - b.d);
              const filterNearest = filterEntry ? nearestOf(filterEntry) : [];
              const rankOf = new Map<any, { rank: number; d: number }>();
              filterNearest.slice(0, 5).forEach((e: any, i: number) => rankOf.set(e.g, { rank: i + 1, d: e.d }));
              const mx = cx0, my = cy0, mw = cw;
              const mh = Math.max(180, (py + ph - 64) - cy0 - 26 - lgH);
              const range = 1700 / pz.mapZoom;
              const scale = mw / range;
              pz.mapScale = scale;
              const mapCx = hero.x + pz.mapPanX, mapCy = hero.y + pz.mapPanY;
              const toMap = (x: number, y: number): [number, number] => [mx + mw / 2 + (x - mapCx) * scale, my + mh / 2 - (y - mapCy) * scale];
              rr(mx, my, mw, mh, 12); ctx.fillStyle = '#ddd3b8'; ctx.fill();
              ctx.save(); rr(mx, my, mw, mh, 12); ctx.clip();
              // v506 streets ON the map (his screenshot: blank map):
              // dark casing + white road + yellow centerline, thick
              // enough to read at every zoom on phone and TV.
              const roadPath506 = () => {
                for (const line of roadsRef.current) {
                  ctx.beginPath();
                  let started = false;
                  for (const [x, y] of line) {
                    if (Math.abs(x - mapCx) > range * 0.85 || Math.abs(y - mapCy) > range * 0.85) { started = false; continue; }
                    const [sx, sy] = toMap(x, y);
                    if (!started) { ctx.moveTo(sx, sy); started = true; } else ctx.lineTo(sx, sy);
                  }
                  ctx.stroke();
                }
              };
              ctx.lineJoin = 'round'; ctx.lineCap = 'round';
              ctx.strokeStyle = '#4a4f4a'; ctx.lineWidth = Math.max(3.2, Math.min(9, scale * 13)); roadPath506();
              ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1.9, Math.min(6, scale * 8.5)); roadPath506();
              ctx.strokeStyle = 'rgba(232,170,30,0.9)'; ctx.lineWidth = Math.max(0.8, Math.min(2, scale * 2.2));
              ctx.setLineDash([7, 6]); roadPath506(); ctx.setLineDash([]);
              // v492 GPS route on the pause map too, under the icons
              if (gpsRef.current.active && gpsRef.current.route.length > 1) {
                ctx.beginPath();
                gpsRef.current.route.forEach(([rx, ry]: [number, number], i: number) => { const [sx, sy] = toMap(rx, ry); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); });
                ctx.strokeStyle = 'rgba(10,30,70,0.85)'; ctx.lineWidth = 6; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
                ctx.strokeStyle = '#1e9bff'; ctx.lineWidth = 3.4; ctx.stroke();
              }
              const markerR = pz.mapZoom >= 2.2 ? 11 : 9;
              for (const mp of mapPlaces) {
                const dimmed = !!filterEntry && mp.label !== pz.mapFilter;
                for (const g of mp.list) {
                  if (Math.hypot(g.x - mapCx, g.y - mapCy) > range * 0.72) continue;
                  const [sx, sy] = toMap(g.x, g.y);
                  if (sx < mx - 14 || sx > mx + mw + 14 || sy < my - 14 || sy > my + mh + 14) continue;
                  const rank = rankOf.get(g);
                  const rHere = rank ? markerR + 3 : dimmed ? Math.max(5, markerR - 3) : markerR;
                  ctx.globalAlpha = dimmed ? 0.14 : 1;
                  if (rank) { // closest buildings ringed so they pop
                    ctx.beginPath(); ctx.arc(sx, sy, rHere + 6 + Math.sin(performance.now() / 260) * 1.6, 0, Math.PI * 2);
                    ctx.strokeStyle = rank.rank === 1 ? '#ffd23c' : 'rgba(255,210,60,0.75)'; ctx.lineWidth = rank.rank === 1 ? 3.4 : 2.4; ctx.stroke();
                  }
                  ctx.beginPath(); ctx.arc(sx, sy, rHere, 0, Math.PI * 2); ctx.fillStyle = mp.color; ctx.fill();
                  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
                  ctx.strokeStyle = 'rgba(20,20,26,0.55)'; ctx.lineWidth = 1; ctx.stroke();
                  ctx.textAlign = 'center'; ctx.fillStyle = mp.ink; ctx.font = 'bold ' + (rHere + 1) + 'px sans-serif'; ctx.fillText(mp.glyph, sx, sy + 0.5);
                  if (rank) { // number + distance on the closest five
                    ctx.beginPath(); ctx.arc(sx + rHere + 3, sy - rHere - 3, 9, 0, Math.PI * 2);
                    ctx.fillStyle = '#ffd23c'; ctx.fill(); ctx.strokeStyle = '#14141a'; ctx.lineWidth = 1.6; ctx.stroke();
                    ctx.fillStyle = '#14141a'; ctx.font = 'bold 11px sans-serif'; ctx.fillText(String(rank.rank), sx + rHere + 3, sy - rHere - 2.5);
                    ctx.font = 'bold 11px sans-serif'; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3;
                    const dTxt = rank.d >= 1000 ? (rank.d / 1000).toFixed(1) + 'km' : Math.round(rank.d) + 'm';
                    ctx.strokeText(dTxt, sx, sy + rHere + 13); ctx.fillStyle = '#14141a'; ctx.fillText(dTxt, sx, sy + rHere + 13);
                  }
                  ctx.globalAlpha = 1;
                  // v492 press a building icon = GPS line in the game
                  if (!dimmed) pz.rects.push({ x: sx - 19, y: sy - 19, w: 38, h: 38, mapIcon: { label: mp.label, glyph: mp.glyph, color: mp.color, x: g.x, y: g.y } });
                }
              }
              // player marker where he really is, pointing where he faces
              const [pcx, pcy] = toMap(hero.x, hero.y);
              ctx.beginPath(); ctx.arc(pcx, pcy, 15, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(255,210,60,0.35)'; ctx.fill();
              ctx.beginPath();
              const pa = hero.angle;
              ctx.moveTo(pcx + Math.cos(pa) * 17, pcy - Math.sin(pa) * 17);
              ctx.lineTo(pcx + Math.cos(pa + 2.5) * 11, pcy - Math.sin(pa + 2.5) * 11);
              ctx.lineTo(pcx + Math.cos(pa - 2.5) * 11, pcy - Math.sin(pa - 2.5) * 11);
              ctx.closePath(); ctx.fillStyle = '#ffd23c'; ctx.fill();
              ctx.strokeStyle = '#14141a'; ctx.lineWidth = 2.4; ctx.stroke();
              ctx.beginPath(); ctx.arc(pcx, pcy, 4, 0, Math.PI * 2); ctx.fillStyle = '#14141a'; ctx.fill();
              ctx.fillStyle = '#14141a'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
              ctx.fillText('YOU', pcx, pcy + 30);
              ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'left';
              ctx.fillText('N ↑', mx + 12, my + 18);
              ctx.restore();
              rr(mx, my, mw, mh, 12); ctx.strokeStyle = 'rgba(20,20,26,0.7)'; ctx.lineWidth = 2; ctx.stroke();
              // zoom controls: + / - / recenter, big touch targets
              const zb = 46;
              const zoomBtn = (bx: number, by: number, label: string, rect: any) => {
                pz.rects.push({ x: bx, y: by, w: zb, h: zb, ...rect });
                rr(bx, by, zb, zb, 12); ctx.fillStyle = 'rgba(13,18,30,0.92)'; ctx.fill();
                ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 2.4; ctx.stroke();
                ctx.textAlign = 'center'; ctx.fillStyle = '#ffd23c'; ctx.font = 'bold 28px sans-serif';
                ctx.fillText(label, bx + zb / 2, by + zb / 2 + 1);
              };
              zoomBtn(mx + mw - zb - 10, my + 10, '+', { mapZoom: 1 });
              zoomBtn(mx + mw - zb - 10, my + 10 + zb + 8, '−', { mapZoom: -1 });
              zoomBtn(mx + mw - zb - 10, my + 10 + (zb + 8) * 2, '◎', { mapCenter: true });
              pz.rects.push({ x: mx, y: my, w: mw, h: mh, mapDrag: true }); // after buttons: buttons win the tap
              ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(20,20,26,0.75)'; ctx.font = 'bold 12px sans-serif';
              ctx.fillText(filterEntry ? 'TAP ICON = GPS LINE' : 'TAP LEGEND TYPE · TAP ICON = GPS', mx + 10, my + mh - 14);
              const lat = originRef.current.lat + hero.y / 110540;
              const lng = originRef.current.lng + hero.x / (111320 * Math.cos(originRef.current.lat * Math.PI / 180));
              ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
              ctx.font = 'bold 12px sans-serif';
              ctx.fillText(lat.toFixed(5) + ', ' + lng.toFixed(5), px + pw / 2, my + mh + 16);
              // LEGEND: YOU + every location type drawn above
              const legend = [{ color: '#ffd23c', glyph: '▲', ink: '#14141a', label: 'YOU' }, ...mapPlaces];
              const lgY = my + mh + 26;
              rr(mx, lgY, mw, lgH, 10); ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill();
              ctx.strokeStyle = 'rgba(255,210,60,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
              ctx.textAlign = 'left'; ctx.fillStyle = '#ffd23c'; ctx.font = 'bold 13px sans-serif';
              ctx.fillText(filterEntry ? 'LEGEND · ' + pz.mapFilter + (filterNearest.length ? ' · CLOSEST ' + (filterNearest[0].d >= 1000 ? (filterNearest[0].d / 1000).toFixed(1) + 'km' : Math.round(filterNearest[0].d) + 'm') : ' · NONE LOADED NEARBY') : 'LEGEND · TAP A TYPE', mx + 14, lgY + 16);
              legend.forEach((e: any, i: number) => {
                const col = i % legendCols, row = Math.floor(i / legendCols);
                const cellW = mw / legendCols;
                const ex = mx + 6 + col * cellW, ey = lgY + 32 + row * lgRowH;
                const selected = pz.mapFilter === e.label;
                // v492 press the legend icon/type: frame the closest
                pz.rects.push({ x: ex, y: ey, w: cellW - 4, h: lgRowH - 2, legend: e.label, glyph: e.glyph, color: e.color, nearest: e.label === 'YOU' ? null : (nearestOf(e)[0] || null), nearestList: e.label === 'YOU' ? [] : nearestOf(e).slice(0, 3) }); // v506 glyph/color for controller GPS
                if (selected) { rr(ex, ey, cellW - 4, lgRowH - 2, 8); ctx.fillStyle = '#ffd23c'; ctx.fill(); }
                if (i === pz.legendSel) { rr(ex - 1, ey - 1, cellW - 2, lgRowH, 8); ctx.strokeStyle = '#ff4030'; ctx.lineWidth = 3; ctx.stroke(); } // v506 controller cursor on the legend
                ctx.beginPath(); ctx.arc(ex + 16, ey + lgRowH / 2 - 1, 10, 0, Math.PI * 2); ctx.fillStyle = e.color; ctx.fill();
                ctx.strokeStyle = selected ? '#14141a' : '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
                ctx.textAlign = 'center'; ctx.fillStyle = e.ink; ctx.font = 'bold 11px sans-serif';
                ctx.fillText(e.glyph, ex + 16, ey + lgRowH / 2 - 0.5);
                ctx.textAlign = 'left'; ctx.fillStyle = selected ? '#14141a' : '#ffffff'; ctx.font = 'bold 12px sans-serif';
                ctx.fillText(e.label, ex + 32, ey + lgRowH / 2 - 1);
              });
            } else if (pz.tab === 2) {
              const unlocked = achievements.filter((a) => a.cur >= a.goal).length;
              ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px sans-serif';
              ctx.fillText(unlocked + ' / ' + achievements.length + ' UNLOCKED', px + pw / 2, cy0 + 8);
              const rowH = 54;
              const visRows = Math.max(1, Math.floor((py + ph - 96 - (cy0 + 30)) / rowH));
              const rowStart = pz.sel < visRows ? 0 : Math.min(achievements.length - visRows, pz.sel - visRows + 1);
              achievements.slice(rowStart, rowStart + visRows).forEach((a, vi) => {
                const i = rowStart + vi;
                const ry = cy0 + 30 + vi * rowH;
                const done = a.cur >= a.goal;
                pz.rects.push({ x: cx0, y: ry, w: cw, h: rowH - 5, row: i });
                rr(cx0, ry, cw, rowH - 5, 10);
                ctx.fillStyle = pz.sel === i ? 'rgba(255,210,60,0.92)' : done ? 'rgba(255,210,60,0.16)' : 'rgba(255,255,255,0.07)'; ctx.fill();
                const ink = pz.sel === i ? '#14141a' : '#ffffff';
                ctx.textAlign = 'center'; ctx.font = 'bold 24px sans-serif';
                ctx.fillStyle = done ? '#ffd23c' : 'rgba(255,255,255,0.35)';
                if (pz.sel === i) ctx.fillStyle = '#14141a';
                ctx.fillText(done ? '★' : '☆', cx0 + 32, ry + rowH / 2 - 2);
                ctx.textAlign = 'left'; ctx.fillStyle = ink; ctx.font = 'bold 16px sans-serif';
                ctx.fillText(a.name, cx0 + 62, ry + rowH / 2 - 11);
                ctx.font = '13px sans-serif'; ctx.globalAlpha = 0.8;
                ctx.fillText(a.desc, cx0 + 62, ry + rowH / 2 + 9);
                ctx.globalAlpha = 1;
                ctx.textAlign = 'right'; ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = ink;
                ctx.fillText(Math.min(a.cur, a.goal) + ' / ' + a.goal, cx0 + cw - 14, ry + rowH / 2 - 11);
                bar(cx0 + cw - 124, ry + rowH / 2 + 4, 110, a.cur / a.goal, done ? '#ffd23c' : '#37d353');
              });
            } else if (pz.tab === 3) {
              ctx.save(); ctx.translate(0, Math.max(0, (ph - 660) / 2)); // v504 center in full-screen menu
              ctx.textAlign = 'center';
              ctx.font = '64px sans-serif'; ctx.fillText('🌐', px + pw / 2, cy0 + 70);
              ctx.fillStyle = '#ffffff'; ctx.font = 'bold 24px sans-serif';
              ctx.fillText('ONLINE', px + pw / 2, cy0 + 130);
              ctx.fillStyle = '#ff9d5c'; ctx.font = 'bold 17px sans-serif';
              ctx.fillText('NOT CONNECTED — COMING SOON', px + pw / 2, cy0 + 164);
              ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = '15px sans-serif';
              const lines = ['Online play is not built yet.', '', 'When it lands, this is where you will:', '· See other real players in the world', '· Fight and race them in real time', '· Join friends where they are'];
              lines.forEach((ln, i) => ctx.fillText(ln, px + pw / 2, cy0 + 208 + i * 28));
              ctx.restore();
            } else {
              ctx.save(); ctx.translate(0, Math.max(0, (ph - 660) / 2)); // v504 center in full-screen menu
              ctx.textAlign = 'center';
              ctx.font = '64px sans-serif'; ctx.fillText('👥', px + pw / 2, cy0 + 70);
              ctx.fillStyle = '#ffffff'; ctx.font = 'bold 24px sans-serif';
              ctx.fillText('FRIENDS', px + pw / 2, cy0 + 130);
              ctx.fillStyle = '#ff9d5c'; ctx.font = 'bold 17px sans-serif';
              ctx.fillText('NO FRIENDS YET', px + pw / 2, cy0 + 164);
              ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = '15px sans-serif';
              const lines = ['Friends come with online play,', 'which is not connected yet.', '', 'Your friends list will live here —', 'empty until you add real people.'];
              lines.forEach((ln, i) => ctx.fillText(ln, px + pw / 2, cy0 + 208 + i * 28));
              ctx.restore();
            }
            ctx.textAlign = 'center';
            if (pz.msg) { ctx.fillStyle = '#ffd23c'; ctx.font = 'bold 15px sans-serif'; ctx.fillText(pz.msg, px + pw / 2, py + ph - 52); }
            ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.font = 'bold 13px sans-serif';
            ctx.font = 'bold 11px sans-serif'; ctx.fillText('GTA5: X jump/handbrake · □ reload · ○ look back · △ enter', px + pw / 2, py + ph - 64); ctx.fillText('R2 shoot/gas · L2 aim/brake · L1 wheel / shoot in car · L3 run · R3 zoom', px + pw / 2, py + ph - 46); ctx.font = 'bold 13px sans-serif';
            ctx.fillText(pz.tab === 1 ? 'dpad legend · △ select · □ GPS · R2/L2 zoom · ○ resume' : '← → tab   ·   ↑ ↓ pick   ·   △ select   ·   ○ resume', px + pw / 2, py + ph - 24);
            raf = requestAnimationFrame(draw);
            return;
          }
        }
        // v495 L1 in vehicle = shoot: player pops up, RIGHT STICK
        // controls the target (touch joystick aims if no right stick)
        if (carRef.current.driving && inputRef.current.square) {
          if (Math.hypot(inputRef.current.rx, inputRef.current.ry) > 0.25) inputRef.current.aimAngle = Math.atan2(-inputRef.current.ry, inputRef.current.rx);
          else if (inputRef.current.kx || inputRef.current.ky) inputRef.current.aimAngle = Math.atan2(-inputRef.current.ky, inputRef.current.kx);
          else if (Math.hypot(ix, iy) > 0.3) inputRef.current.aimAngle = Math.atan2(-iy, ix);
        }
        // v495 L2 aim on foot: right stick points him where he aims
        if (!carRef.current.driving && inputRef.current.square && Math.hypot(inputRef.current.rx, inputRef.current.ry) > 0.25) heroRef.current.angle = Math.atan2(-inputRef.current.ry, inputRef.current.rx);
        // v352 TANK TARGET / v355 MISSILE TARGET: reticle shows on
        // entering, R3 stick points it (direction + push = distance),
        // arrow keys / canvas drag move it, turret/pod follow it.
        // Hides on exit; hull still drives with L stick / R1 / L1.
        {
          const wpT2 = weaponRef.current; const carT = carRef.current;
          if (carT.driving && (carT.kind === 'tank' || carT.kind === 'missilelauncher') && !carFireRef.current.explodedAt) {
            const isMsl = carT.kind === 'missilelauncher';
            if (!wpT2.tankTargetOn) { wpT2.tankTargetOn = true; const id0 = isMsl ? 28 : 15; wpT2.tankTargetX = carT.x + Math.cos(carT.angle) * id0; wpT2.tankTargetY = carT.y + Math.sin(carT.angle) * id0; }
            const rx = inputRef.current.rx, ry = inputRef.current.ry;
            if (Math.hypot(rx, ry) > 0.22) { const m = Math.min(1, Math.hypot(rx, ry)); const d = isMsl ? 16 + 54 * m : 12 + 40 * m; wpT2.tankTargetX = carT.x + (rx / Math.hypot(rx, ry)) * d; wpT2.tankTargetY = carT.y - (ry / Math.hypot(rx, ry)) * d; }
            if (inputRef.current.kx || inputRef.current.ky) { wpT2.tankTargetX += inputRef.current.kx * 36 * dt; wpT2.tankTargetY -= inputRef.current.ky * 36 * dt; }
            const tdx = wpT2.tankTargetX - carT.x, tdy = wpT2.tankTargetY - carT.y; const td = Math.hypot(tdx, tdy) || 1;
            const cd = isMsl ? Math.max(14, Math.min(70, td)) : Math.max(9, Math.min(52, td));
            wpT2.tankTargetX = carT.x + (tdx / td) * cd; wpT2.tankTargetY = carT.y + (tdy / td) * cd;
          } else if (wpT2.tankTargetOn) wpT2.tankTargetOn = false;
        }
        // v495 L1 wheel handled above
        const r3 = pads.some((pad) => pad?.buttons[11]?.pressed) || inputRef.current.r3Touch || inputRef.current.camKey; inputRef.current.camKey = false; // v503 R3 zoom in/out (tap cycles), CAM/V same
        if (r3 && !(draw as any)._r3Was) {
          const step = (((draw as any)._zoomStep ?? 0) + 1) % 4; // v503 R3: in, out, wider, back normal
          (draw as any)._zoomStep = step;
          const base = Math.min(window.innerWidth, window.innerHeight) * 0.98;
          viewRef.current.tilePx = Math.min(1100, Math.max(36, base * [1, 1.7, 0.5, 0.28][step]));
        }
        (draw as any)._r3Was = r3; if (!pads.some((pad) => pad?.buttons[11]?.pressed)) inputRef.current.r3Touch = false; // touch R3 = one tap
        timeRef.current.h = (timeRef.current.h + dt * 24 / 300) % 24; // v280: 5 min per full day
        const hero = heroRef.current;
        const car = carRef.current;
        const crossPad = pads.some((pad) => pad?.buttons[3]?.pressed); // Triangle = enter/exit
        const crossNow = inputRef.current.triangle || crossPad;

        // ---- v272 STORE INDOORS (Final Fantasy style) ----
        const findStore = () => {
          if (car.driving || undergroundRef.current) return null;
          const lists: Array<{ list: GasStation[]; type: string; label: string; half: number }> = [
            { list: gasRef.current, type: 'gas', label: 'GAS STATION', half: 16 },
            { list: gasEatRef.current, type: 'gas', label: 'GAS STATION', half: 19 },
            { list: groceryRef.current, type: 'grocery', label: 'GROCERY STORE', half: 40 },
            { list: pharmacyRef.current, type: 'pharmacy', label: 'PHARMACY', half: 18 },
            { list: dollarRef.current, type: 'dollar', label: 'DOLLAR STORE', half: 16 },
            { list: mallRef.current, type: 'mall', label: 'MALL', half: 23 },
          ];
          let best: { g: GasStation; type: string; label: string; score: number } | null = null;
          for (const L of lists) for (const g of L.list) {
            const dx = hero.x - g.x, dy = hero.y - g.y;
            // front (south) door zone: south half of the building,
            // within reach of the front face
            if (dy > 6 || dy < -(L.half + 20) || Math.abs(dx) > L.half + 10) continue;
            const score = Math.hypot(dx, dy + L.half);
            if (!best || score < best.score) best = { g, type: L.type, label: L.label, score };
          }
          return best;
        };
        if (indoorRef.current.active) {
          const ind = indoorRef.current;
          weaponRef.current.wheelOpen = false; // no weapon wheel indoors
          inputRef.current.r2 = false; // no shooting indoors
          if (hubRef.current) hubRef.current.style.display = 'none';
          if (promptRef.current) promptRef.current.style.display = 'none';
          const RW = 16, RH = 12; // room size in tiles
          const solids: Array<[number, number, number, number]> = [
            [4.6, 3.05, 6.8, 1.05], // counter
            [1.8, 5.3, 4.4, 0.95], [9.8, 5.3, 4.4, 0.95], // shelf row 1
            [1.8, 7.7, 4.4, 0.95], [9.8, 7.7, 4.4, 0.95], // shelf row 2
            [0.95, 4.6, 0.85, 4.4], [14.2, 4.6, 0.85, 4.4], // wall shelves
            [1.0, 1.95, 2.7, 0.95], [12.3, 1.95, 2.7, 0.95], // fridges / back shelves
            [1.15, 9.55, 1.25, 1.0], [13.6, 9.55, 1.25, 1.0], // crates
          ];
          const blockedAt = (x: number, y: number) => {
            const r = 0.30;
            if (x < 1.15 + r || x > RW - 1.15 - r) return true;
            if (y < 2.05 + r) return true; // north wall
            const inDoor = x > 7.05 && x < 8.95;
            if (y > 10.72 - r && !inDoor) return true; // south wall
            for (const [sx, sy, sw, sh] of solids) {
              if (x > sx - r && x < sx + sw + r && y > sy - r && y < sy + sh + r) return true;
            }
            return false;
          };

          // ---- v274 CLERK BUY / SELL INVENTORY WINDOW ----
          // Talk to the clerk (Triangle at the counter) and the
          // window pops up: BUY / SELL guns, health, food, armor.
          // Up/down picks, left/right switches BUY/SELL, Triangle
          // buys/sells, Circle closes, Square uses health/food.
          const wpS = weaponRef.current;
          const plS = playerRef.current;
          const shopSay = (m: string) => { ind.shopMsg = m; ind.shopMsgUntil = now + 2600; };
          const useHealthFood = () => {
            if (plS.hp >= 100) { shopSay('LIFE FULL'); return; }
            if (plS.healthPacks > 0) { plS.healthPacks--; plS.hp = Math.min(100, plS.hp + 50); shopSay('HEALTH +50 · LIFE ' + Math.round(plS.hp)); }
            else if (plS.food > 0) { plS.food--; plS.hp = Math.min(100, plS.hp + 25); shopSay('FOOD +25 · LIFE ' + Math.round(plS.hp)); }
            else shopSay('NO HEALTH OR FOOD');
          };
          const gunItem = (slot: number, name: string, desc: string, buy: number, refill: number, sell: number, has: () => boolean, ammo: () => string, grant: () => void, take: () => void, canBuyFn?: () => boolean) => ({
            slot, name, cat: 'GUN', desc, buy: () => has() ? refill : buy, sell: () => sell,
            owned: () => has() ? ammo() : '—',
            canBuy: () => canBuyFn ? canBuyFn() : true, // v279: no ammo cap -- refills always buyable with cash
            canSell: () => has() && !(slot === 7 && wpS.carBombArmed),
            doBuy: () => { grant(); wpS.slot = slot; wpS.reloading = false; },
            doSell: () => { take(); if (wpS.slot === slot) wpS.slot = 0; },
          });
          const shopItemsAll: any[] = [
            gunItem(1, 'PISTOL', '+24 ammo', 150, 60, 75, () => wpS.hasPistol, () => `${wpS.mag}/${fmtN(wpS.pistolAmmo)}`,
              () => { wpS.hasPistol = true; wpS.pistolAmmo += 24; if (wpS.mag <= 0) { const t = Math.min(12, wpS.pistolAmmo); wpS.mag = t; wpS.pistolAmmo -= t; } },
              () => { wpS.hasPistol = false; wpS.pistolAmmo = 0; wpS.mag = 0; }),
            gunItem(2, 'MACHINE GUN', '+100 ammo', 400, 160, 200, () => wpS.hasMG, () => `${wpS.mgMag}/${fmtN(wpS.mgAmmo)}`,
              () => { wpS.hasMG = true; wpS.mgAmmo += 100; if (wpS.mgMag <= 0) { const t = Math.min(50, wpS.mgAmmo); wpS.mgMag = t; wpS.mgAmmo -= t; } },
              () => { wpS.hasMG = false; wpS.mgAmmo = 0; wpS.mgMag = 0; }),
            gunItem(5, 'SHOTGUN', '+24 shells', 300, 120, 150, () => wpS.hasShotgun, () => `${wpS.shotgunMag}/${fmtN(wpS.shotgunAmmo)}`,
              () => { wpS.hasShotgun = true; wpS.shotgunAmmo += 24; if (wpS.shotgunMag <= 0) { const t = Math.min(6, wpS.shotgunAmmo); wpS.shotgunMag = t; wpS.shotgunAmmo -= t; } },
              () => { wpS.hasShotgun = false; wpS.shotgunAmmo = 0; wpS.shotgunMag = 0; }),
            gunItem(3, 'FLAMETHROWER', '+100 fuel', 500, 200, 250, () => wpS.hasFlame, () => `${wpS.flameTank}/${fmtN(wpS.flameFuel)}`,
              () => { wpS.hasFlame = true; wpS.flameFuel += 100; if (wpS.flameTank <= 0) { const t = Math.min(50, wpS.flameFuel); wpS.flameTank = t; wpS.flameFuel -= t; } },
              () => { wpS.hasFlame = false; wpS.flameFuel = 0; wpS.flameTank = 0; }),
            gunItem(4, 'ROCKET LAUNCHER', '+6 rockets', 1000, 400, 500, () => wpS.hasRocket, () => `${wpS.rocketMag}/${fmtN(wpS.rocketAmmo)}`,
              () => { wpS.hasRocket = true; wpS.rocketAmmo += 6; if (wpS.rocketMag <= 0) { wpS.rocketMag = 1; wpS.rocketAmmo -= 1; } },
              () => { wpS.hasRocket = false; wpS.rocketAmmo = 0; wpS.rocketMag = 0; }),
            gunItem(6, 'GRENADE', '+12 grenades', 75, 30, 35, () => wpS.hasGrenade, () => `${wpS.grenadeMag}/${fmtN(wpS.grenadeAmmo)}`,
              () => { wpS.hasGrenade = true; wpS.grenadeAmmo += 12; if (wpS.grenadeMag <= 0) { const t = Math.min(4, wpS.grenadeAmmo); wpS.grenadeMag = t; wpS.grenadeAmmo -= t; } },
              () => { wpS.hasGrenade = false; wpS.grenadeAmmo = 0; wpS.grenadeMag = 0; }),
            gunItem(7, 'CAR BOMB', '+3 bombs', 250, 100, 125, () => wpS.hasCarBomb, () => wpS.carBombArmed ? 'ARMED' : fmtN(wpS.carBombAmmo),
              () => { wpS.hasCarBomb = true; wpS.carBombAmmo += 3; },
              () => { wpS.hasCarBomb = false; wpS.carBombAmmo = 0; }),
            gunItem(0, 'BAT', 'melee · replaces fist · R2', 50, 50, 25, () => wpS.hasBat, () => 'MELEE',
              () => { equipMelee(wpS, 'bat'); },
              () => { clearMelee(wpS); },
              () => (MELEE_POWER.bat ?? 0) > (wpS.meleePower || 0)), // one melee only: no re-buy / downgrade
            gunItem(0, 'KNIFE', 'melee · better than bat · R2', 80, 80, 40, () => wpS.melee === 'knife', () => 'MELEE',
              () => { equipMelee(wpS, 'knife'); },
              () => { clearMelee(wpS); },
              () => (MELEE_POWER.knife ?? 0) > (wpS.meleePower || 0)), // replaces fist/bat, one melee only
            gunItem(0, 'MACHETE', 'melee · better than knife · R2', 120, 120, 60, () => wpS.melee === 'machete', () => 'MELEE',
              () => { equipMelee(wpS, 'machete'); },
              () => { clearMelee(wpS); },
              () => (MELEE_POWER.machete ?? 0) > (wpS.meleePower || 0)), // replaces fist/bat/knife, one melee only
            gunItem(0, 'CROWBAR', 'melee · better than machete · R2', 150, 150, 75, () => wpS.melee === 'crowbar', () => 'MELEE',
              () => { equipMelee(wpS, 'crowbar'); },
              () => { clearMelee(wpS); },
              () => (MELEE_POWER.crowbar ?? 0) > (wpS.meleePower || 0)), // replaces fist/bat/knife/machete, one melee only
            gunItem(0, 'NIGHTSTICK', 'melee · better than crowbar · R2', 180, 180, 90, () => wpS.melee === 'nightstick', () => 'MELEE',
              () => { equipMelee(wpS, 'nightstick'); },
              () => { clearMelee(wpS); },
              () => (MELEE_POWER.nightstick ?? 0) > (wpS.meleePower || 0)), // replaces weaker melee, one melee only
            gunItem(0, 'GOLF CLUB', 'melee · better than nightstick · R2', 210, 210, 105, () => wpS.melee === 'golf club', () => 'MELEE',
              () => { equipMelee(wpS, 'golf club'); },
              () => { clearMelee(wpS); },
              () => (MELEE_POWER['golf club'] ?? 0) > (wpS.meleePower || 0)), // replaces weaker melee, one melee only
            gunItem(0, 'CHAINSAW', 'melee · better than golf club · R2', 250, 250, 125, () => wpS.melee === 'chainsaw', () => 'MELEE',
              () => { equipMelee(wpS, 'chainsaw'); },
              () => { clearMelee(wpS); },
              () => (MELEE_POWER.chainsaw ?? 0) > (wpS.meleePower || 0)), // strongest melee, one melee only
            { slot: -1, name: 'HEALTH PACK', cat: 'HEALTH', desc: 'use: +50 life (□ / H)', buy: () => 50, sell: () => 25,
              owned: () => 'x' + fmtN(plS.healthPacks), canBuy: () => true, canSell: () => plS.healthPacks > 0,
              doBuy: () => { plS.healthPacks++; }, doSell: () => { plS.healthPacks--; } },
            { slot: -2, name: 'FOOD', cat: 'FOOD', desc: 'eat: +25 life (□ / H)', buy: () => 15, sell: () => 7,
              owned: () => 'x' + fmtN(plS.food), canBuy: () => true, canSell: () => plS.food > 0,
              doBuy: () => { plS.food++; }, doSell: () => { plS.food--; } },
            { slot: -3, name: 'BODY ARMOR', cat: 'ARMOR', desc: 'armor 100, blocks damage', buy: () => 200, sell: () => Math.round(plS.armor),
              owned: () => Math.round(plS.armor) + '/100', canBuy: () => plS.armor < 100, canSell: () => plS.armor > 0,
              doBuy: () => { plS.armor = 100; }, doSell: () => { plS.armor = 0; } },
          ];
          // v286: gas station shop does NOT sell FOOD (no buy, no sell);
          // grocery/pharmacy/dollar/mall keep food as before
          const shopItems: any[] = ind.type === 'gas' ? shopItemsAll.filter((it: any) => it.name !== 'FOOD') : shopItemsAll;
          // hide the DOM pills that would cover the window (stats
          // are in the window); joystick + PS diamond stay for touch
          if (ind.shopHudHidden !== ind.shopOpen) {
            ind.shopHudHidden = ind.shopOpen;
            document.querySelectorAll('.shop-hide').forEach((el) => { (el as HTMLElement).style.display = ind.shopOpen ? 'none' : ''; });
          }
          // keep life/armor/money pill fresh indoors too
          if (lifeBarRef.current) {
            const hpI = Math.max(0, Math.round(plS.hp));
            lifeBarRef.current.style.width = hpI + '%';
            lifeBarRef.current.style.background = hpI > 50 ? '#37d353' : hpI > 25 ? '#ffd23c' : '#ff3b30';
            if (lifeTextRef.current) lifeTextRef.current.textContent = 'LIFE ' + hpI + '/100 · $' + fmtN(plS.money);
            if (armorBarRef.current) armorBarRef.current.style.width = Math.max(0, Math.round(plS.armor)) + '%';
            if (armorTextRef.current) armorTextRef.current.textContent = 'ARMOR ' + Math.round(plS.armor) + '/100' + (plS.healthPacks || plS.food ? ' · ✚x' + fmtN(plS.healthPacks) + ' 🍔x' + fmtN(plS.food) : '');
          }
          const nearCounter = ind.y < 5.45 && ind.y > 3.9 && ind.x > 4.2 && ind.x < 11.8;
          const triEdge = crossNow && !ind.crossWas;
          const circEdge = inputRef.current.r2 && !ind.shopCircleWas;
          const sqEdge = inputRef.current.circle && !ind.shopSquareWas;
          ind.shopCircleWas = inputRef.current.r2;
          ind.shopSquareWas = inputRef.current.circle;
          if (!ind.shopOpen && nearCounter && triEdge) {
            ind.shopOpen = true; ind.shopTab = 0; ind.shopSel = 0;
            shopSay(ind.type === 'gas' ? 'BUY / SELL — guns · health · armor' : 'BUY / SELL — guns · health · food · armor');
          } else if (ind.shopOpen) {
            const up = iy < -0.5, down = iy > 0.5, left = ix < -0.5, right = ix > 0.5;
            if (up && !ind.shopUpWas) ind.shopSel = (ind.shopSel + shopItems.length - 1) % shopItems.length;
            if (down && !ind.shopDownWas) ind.shopSel = (ind.shopSel + 1) % shopItems.length;
            if (left && !ind.shopLeftWas) ind.shopTab = 0;
            if (right && !ind.shopRightWas) ind.shopTab = 1;
            ind.shopUpWas = up; ind.shopDownWas = down; ind.shopLeftWas = left; ind.shopRightWas = right;
            const it = shopItems[ind.shopSel];
            if (sqEdge) useHealthFood();
            else if (circEdge) { ind.shopOpen = false; ind.shopRects = []; }
            else if (triEdge) {
              if (ind.shopTab === 0) {
                if (!it.canBuy()) shopSay(it.slot === 0 ? 'ONE MELEE ONLY — ' + (wpS.melee ? wpS.melee.toUpperCase() + ' KEPT' : it.name) : it.name + ' FULL');
                else if (plS.money < it.buy()) shopSay('NOT ENOUGH CASH — $' + fmtN(plS.money));
                else { const price = it.buy(); plS.money -= price; it.doBuy(); bumpStat('purchases', 1); shopSay('BOUGHT ' + it.name + '  -$' + fmtN(price) + '  ·  $' + fmtN(plS.money) + ' left'); }
              } else {
                if (!it.canSell()) shopSay(it.slot === 7 && wpS.carBombArmed ? 'BOMB ARMED — CAN\'T SELL' : 'YOU DON\'T HAVE ' + it.name);
                else { const price = it.sell(); it.doSell(); plS.money += price; bumpStat('moneyEarned', price); shopSay('SOLD ' + it.name + '  +$' + fmtN(price) + '  ·  $' + fmtN(plS.money)); }
              }
            }
          }
          const magI = ind.shopOpen ? 0 : Math.hypot(ix, iy); // window open: he stands at the counter
          ind.moving = magI > 0.12;
          if (ind.moving) {
            const spd = run ? 5.4 : 3.3; // tiles per second
            const nx = ind.x + (ix / Math.max(1, magI)) * spd * dt;
            const ny = ind.y + (iy / Math.max(1, magI)) * spd * dt;
            if (!blockedAt(nx, ind.y)) ind.x = nx;
            if (!blockedAt(ind.x, ny)) ind.y = ny;
            ind.angle = Math.atan2(-iy, ix);
          }
          // walk south out the door = leave, back to the entry spot
          if (!ind.shopOpen && ind.y > 11.32) {
            ind.active = false;
            hero.x = ind.exitX; hero.y = ind.exitY;
            hero.angle = -Math.PI / 2; // facing out the door (south)
            viewRef.current.cx = hero.x; viewRef.current.cy = hero.y;
            if (hubRef.current) hubRef.current.style.display = '';
            (draw as any)._crossWas = crossNow;
            raf = requestAnimationFrame(draw);
            return;
          }
          // customer browsing the aisles (loop of waypoints)
          const custWps: Array<[number, number]> = [[4, 6.95], [12, 6.95], [12, 9.35], [4, 9.35]];
          let custAngle = -Math.PI / 2, custMoving = false;
          if (now > ind.custWait) {
            const [tx, ty] = custWps[ind.custWp % custWps.length];
            const dx = tx - ind.custX, dy = ty - ind.custY;
            const dd = Math.hypot(dx, dy);
            if (dd < 0.12) { ind.custWp++; ind.custWait = now + 1400 + (ind.seed % 5) * 500; }
            else {
              const step = Math.min(dd, 0.95 * dt);
              ind.custX += (dx / dd) * step; ind.custY += (dy / dd) * step;
              custAngle = Math.atan2(-dy, dx); custMoving = true;
            }
          }
          // v273: no speech box -- shopkeeper does not talk, no dialogue window
          ind.crossWas = crossNow;
          // ---------- draw the room (FF III/IV interior) ----------
          const T = Math.min(w / (RW + 0.6), h / (RH + 3.4)); // tile px, whole room visible
          const ox = (w - RW * T) / 2, oy = Math.max(92, Math.min((h - RH * T) / 2 - T * 0.7, h * 0.145)); // room high enough that the dialogue window clears the touch pills
          const X = (tx: number) => ox + tx * T, Y = (ty: number) => oy + ty * T;
          const palettes: Record<string, { wall: string; wall2: string; floorA: string; floorB: string; shelf: string; goods: string[]; sign: string }> = {
            grocery: { wall: '#e8dcc0', wall2: '#cbb98e', floorA: '#e6ddc8', floorB: '#7fae8e', shelf: '#7a4e24', goods: ['#d94f30', '#f2b134', '#58a05c', '#3e7cb1', '#e8e3d5', '#c94f7c', '#7ac74f', '#f2762e'], sign: '#2e6b34' },
            pharmacy: { wall: '#dcebe8', wall2: '#a9c8c2', floorA: '#eef2ee', floorB: '#8fc1bb', shelf: '#e8ecec', goods: ['#ffffff', '#3e9db1', '#d94f30', '#7ac7c4', '#f2d16b', '#b8d8e8'], sign: '#1d7a6f' },
            dollar: { wall: '#f0e2b6', wall2: '#d9bd7a', floorA: '#e9dfc9', floorB: '#c9a44a', shelf: '#8a8f96', goods: ['#f2c230', '#d94f30', '#3e7cb1', '#58a05c', '#e8e3d5', '#c94f7c'], sign: '#b8860b' },
            gas: { wall: '#f2e3c8', wall2: '#d8b98a', floorA: '#eee4d0', floorB: '#c94f3d', shelf: '#8a8f96', goods: ['#d94f30', '#f2b134', '#3e7cb1', '#58a05c', '#e8e3d5', '#c94f7c', '#f2762e'], sign: '#c22e24' },
            mall: { wall: '#e6d8ea', wall2: '#bfa8cc', floorA: '#eee6f2', floorB: '#a98fc0', shelf: '#5a4a6b', goods: ['#c94f7c', '#3e7cb1', '#f2b134', '#58a05c', '#e8e3d5', '#7a4e9e', '#d94f30'], sign: '#6b3e8e' },
          };
          const pal = palettes[ind.type] ?? palettes.grocery;
          const rnd = (n: number) => { const v = Math.sin((ind.seed + 1) * 127.1 + n * 311.7) * 43758.5453; return v - Math.floor(v); };
          ctx.fillStyle = '#06060c'; ctx.fillRect(0, 0, w, h); // black void around the room
          // floor: checker tiles + border
          for (let fy = 0; fy < RH; fy++) for (let fx = 0; fx < RW; fx++) {
            ctx.fillStyle = (fx + fy) % 2 ? pal.floorA : pal.floorB;
            ctx.fillRect(X(fx), Y(fy), T + 1, T + 1);
          }
          ctx.fillStyle = 'rgba(0,0,0,0.18)';
          for (let fx = 0; fx <= RW; fx++) ctx.fillRect(X(fx), Y(0), 1, RH * T);
          for (let fy = 0; fy <= RH; fy++) ctx.fillRect(X(0), Y(fy), RW * T, 1);
          // red carpet aisle to the counter + door mat
          ctx.fillStyle = '#9e2b25'; ctx.fillRect(X(7.05), Y(4.15), 1.9 * T, 6.6 * T);
          ctx.fillStyle = '#b83a30'; ctx.fillRect(X(7.2), Y(4.15), 1.6 * T, 6.6 * T);
          ctx.fillStyle = '#d9a441'; ctx.fillRect(X(7.05), Y(4.15), 0.09 * T, 6.6 * T); ctx.fillRect(X(8.86), Y(4.15), 0.09 * T, 6.6 * T);
          ctx.fillStyle = '#5a4632'; ctx.fillRect(X(7.0), Y(10.78), 2.0 * T, 0.62 * T);
          ctx.fillStyle = '#e8dcc0'; ctx.font = `bold ${Math.max(8, T * 0.34)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('WELCOME', X(8), Y(11.09));
          // north wall: wallpaper stripes, wainscot, trim
          ctx.fillStyle = pal.wall; ctx.fillRect(X(0), Y(0), RW * T, 2.05 * T);
          ctx.fillStyle = pal.wall2;
          for (let fx = 0; fx < RW * 2; fx++) if (fx % 2 === 0) ctx.fillRect(X(fx / 2), Y(0), T / 4, 1.45 * T);
          ctx.fillStyle = '#6e4f2a'; ctx.fillRect(X(0), Y(1.45), RW * T, 0.6 * T); // wood wainscot
          ctx.fillStyle = '#54391d'; ctx.fillRect(X(0), Y(1.45), RW * T, 0.09 * T); ctx.fillRect(X(0), Y(1.96), RW * T, 0.09 * T);
          ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(X(0), Y(2.05), RW * T, 0.14 * T); // wall shadow on floor
          // side walls (cutaway strips)
          ctx.fillStyle = pal.wall2; ctx.fillRect(X(0), Y(0), 0.55 * T, RH * T); ctx.fillRect(X(RW - 0.55), Y(0), 0.55 * T, RH * T);
          ctx.fillStyle = '#6e4f2a'; ctx.fillRect(X(0), Y(0), 0.14 * T, RH * T); ctx.fillRect(X(RW - 0.14), Y(0), 0.14 * T, RH * T);
          // windows on the north wall with daylight
          for (const wx of [2.1, 12.7]) {
            ctx.fillStyle = '#bfe3f2'; ctx.fillRect(X(wx), Y(0.32), 1.5 * T, 1.0 * T);
            ctx.fillStyle = '#eaf7ff'; ctx.fillRect(X(wx), Y(0.32), 1.5 * T, 0.34 * T);
            ctx.strokeStyle = '#6e4f2a'; ctx.lineWidth = Math.max(2, T * 0.09);
            ctx.strokeRect(X(wx), Y(0.32), 1.5 * T, 1.0 * T);
            ctx.beginPath(); ctx.moveTo(X(wx + 0.75), Y(0.32)); ctx.lineTo(X(wx + 0.75), Y(1.32)); ctx.moveTo(X(wx), Y(0.82)); ctx.lineTo(X(wx + 1.5), Y(0.82)); ctx.stroke();
            ctx.fillStyle = 'rgba(255,244,190,0.20)';
            ctx.beginPath(); ctx.moveTo(X(wx), Y(2.1)); ctx.lineTo(X(wx + 1.5), Y(2.1)); ctx.lineTo(X(wx + 2.1), Y(4.4)); ctx.lineTo(X(wx + 0.4), Y(4.4)); ctx.closePath(); ctx.fill();
          }
          // posters + clock
          const poster = (px: number, bg: string, draw: () => void) => {
            ctx.fillStyle = bg; ctx.fillRect(X(px), Y(0.36), 0.92 * T, 1.05 * T);
            ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(X(px), Y(0.36), 0.92 * T, 1.05 * T);
            draw();
          };
          poster(3.78, '#c22e24', () => { ctx.fillStyle = '#fff'; ctx.font = `bold ${T * 0.42}px sans-serif`; ctx.fillText('SALE', X(4.24), Y(0.78)); ctx.font = `bold ${T * 0.3}px sans-serif`; ctx.fillText('50%', X(4.24), Y(1.14)); });
          poster(11.32, '#20409e', () => { ctx.fillStyle = '#fff'; ctx.font = `bold ${T * 0.34}px sans-serif`; ctx.fillText('OPEN', X(11.78), Y(0.78)); ctx.fillText('★ ★ ★', X(11.78), Y(1.14)); });
          ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(X(8), Y(0.42), T * 0.3, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#333'; ctx.lineWidth = 2; ctx.stroke();
          ctx.beginPath(); ctx.moveTo(X(8), Y(0.42)); ctx.lineTo(X(8), Y(0.22)); ctx.moveTo(X(8), Y(0.42)); ctx.lineTo(X(8.16), Y(0.5)); ctx.stroke();
          // hanging store sign over the counter
          ctx.strokeStyle = '#3a2c18'; ctx.lineWidth = Math.max(2, T * 0.06);
          ctx.beginPath(); ctx.moveTo(X(5.6), Y(0)); ctx.lineTo(X(5.6), Y(0.62)); ctx.moveTo(X(10.4), Y(0)); ctx.lineTo(X(10.4), Y(0.62)); ctx.stroke();
          ctx.fillStyle = pal.sign; ctx.fillRect(X(4.7), Y(0.62), 6.6 * T, 0.78 * T);
          ctx.strokeStyle = '#f2d16b'; ctx.lineWidth = Math.max(2, T * 0.07); ctx.strokeRect(X(4.82), Y(0.7), 6.36 * T, 0.62 * T);
          // v273: the store has no name -- blank sign, stars only
          ctx.fillStyle = '#f2d16b'; ctx.font = `bold ${T * 0.42}px sans-serif`;
          ctx.fillText('★  ★  ★', X(8), Y(1.02));
          // shelf / fixture drawing: top surface + front + goods
          const drawShelf = (sx: number, sy: number, sw: number, sh: number, seedOff: number, fridge = false) => {
            ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(X(sx) + T * 0.09, Y(sy + sh) - T * 0.06, sw * T, T * 0.16);
            ctx.fillStyle = fridge ? '#cfe0e4' : pal.shelf;
            ctx.fillRect(X(sx), Y(sy - 0.34), sw * T, (sh + 0.34) * T); // body
            ctx.fillStyle = fridge ? '#eaf4f6' : '#96682f';
            if (ind.type === 'pharmacy' || ind.type === 'dollar' || ind.type === 'mall') ctx.fillStyle = fridge ? '#eaf4f6' : pal.shelf;
            ctx.fillRect(X(sx), Y(sy - 0.34), sw * T, 0.34 * T); // top surface
            ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(X(sx), Y(sy - 0.34), sw * T, 0.07 * T);
            ctx.fillStyle = 'rgba(0,0,0,0.30)'; ctx.fillRect(X(sx), Y(sy + sh - 0.14), sw * T, 0.14 * T); // kick plate
            // goods: two rows of boxes/bottles on the front + top
            const cols = Math.max(3, Math.floor(sw / 0.34));
            for (let row = 0; row < 2; row++) {
              const gy = row === 0 ? sy - 0.30 : sy + 0.30;
              ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(X(sx + 0.06), Y(gy + 0.34), (sw - 0.12) * T, 0.05 * T); // shelf board
              for (let i = 0; i < cols; i++) {
                const gx = sx + 0.09 + i * ((sw - 0.18) / cols);
                const gw = ((sw - 0.18) / cols) * 0.78;
                const gh = 0.24 + rnd(seedOff + row * 40 + i) * 0.10;
                ctx.fillStyle = pal.goods[Math.floor(rnd(seedOff + row * 90 + i * 3) * pal.goods.length)];
                ctx.fillRect(X(gx), Y(gy + 0.34 - gh), gw * T, gh * T);
                ctx.fillStyle = 'rgba(255,255,255,0.55)';
                ctx.fillRect(X(gx), Y(gy + 0.34 - gh), gw * T, 0.05 * T); // label band
                if (fridge) { ctx.fillStyle = 'rgba(190,230,245,0.5)'; ctx.fillRect(X(gx), Y(gy + 0.34 - gh), gw * T, gh * T); }
              }
            }
            ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1.5; ctx.strokeRect(X(sx), Y(sy - 0.34), sw * T, (sh + 0.34) * T);
          };
          // back fridges / back shelves (behind keeper line)
          drawShelf(1.0, 1.95, 2.7, 0.95, 11, ind.type === 'grocery');
          drawShelf(12.3, 1.95, 2.7, 0.95, 23, ind.type === 'grocery');
          // shopkeeper behind the counter (business sheet, facing down)
          const keeperSheet = images.get(ind.seed % 2 ? 'business2-sheet' : 'business1-sheet');
          const drawActor = (img: HTMLImageElement | undefined, ax: number, ay: number, angle: number, moving: boolean) => {
            const size = T * 1.72;
            ctx.fillStyle = 'rgba(0,0,0,0.35)';
            ctx.beginPath(); ctx.ellipse(X(ax), Y(ay) + size * 0.30, size * 0.27, size * 0.11, 0, 0, Math.PI * 2); ctx.fill();
            if (!img || !img.complete) return;
            const s8 = Math.PI / 8;
            const row = angle > -s8 && angle <= s8 ? 3 : angle > s8 && angle <= 3 * s8 ? 6 : angle > 3 * s8 && angle <= 5 * s8 ? 1 : angle > 5 * s8 && angle <= 7 * s8 ? 7 : angle > 7 * s8 || angle <= -7 * s8 ? 2 : angle > -7 * s8 && angle <= -5 * s8 ? 5 : angle > -5 * s8 && angle <= -3 * s8 ? 0 : 4;
            const frame = moving ? Math.floor(now / 150) % 4 : 0;
            ctx.drawImage(img, frame * 128, row * 128, 128, 128, X(ax) - size / 2, Y(ay) - size / 2, size, size);
          };
          drawActor(keeperSheet, 8, 2.60, -Math.PI / 2, false);
          // counter: wood front, top slab, register, bags
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(X(4.6) + T * 0.09, Y(4.04), 6.8 * T, T * 0.16);
          ctx.fillStyle = '#7a4e24'; ctx.fillRect(X(4.6), Y(3.05), 6.8 * T, 1.05 * T);
          ctx.fillStyle = '#96682f'; ctx.fillRect(X(4.6), Y(3.05), 6.8 * T, 0.30 * T); // counter top
          ctx.fillStyle = '#b98a4a'; ctx.fillRect(X(4.6), Y(3.05), 6.8 * T, 0.08 * T);
          ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2;
          for (let i = 0; i <= 6; i++) { ctx.beginPath(); ctx.moveTo(X(4.85 + i * 1.05), Y(3.48)); ctx.lineTo(X(4.85 + i * 1.05), Y(3.98)); ctx.stroke(); }
          ctx.strokeRect(X(4.6), Y(3.05), 6.8 * T, 1.05 * T);
          // register
          ctx.fillStyle = '#2c2f36'; ctx.fillRect(X(9.55), Y(2.62), 0.85 * T, 0.55 * T);
          ctx.fillStyle = '#9fe8c8'; ctx.fillRect(X(9.66), Y(2.48), 0.62 * T, 0.30 * T);
          ctx.strokeStyle = '#2c2f36'; ctx.strokeRect(X(9.66), Y(2.48), 0.62 * T, 0.30 * T);
          ctx.fillStyle = '#e8e3d5';
          for (let r2 = 0; r2 < 3; r2++) for (let c2 = 0; c2 < 4; c2++) ctx.fillRect(X(9.64 + c2 * 0.17), Y(2.86 + r2 * 0.10), 0.11 * T, 0.06 * T);
          // bags + scale on the counter
          ctx.fillStyle = '#c9a86a'; ctx.fillRect(X(5.15), Y(2.80), 0.5 * T, 0.42 * T);
          ctx.fillStyle = '#a8843f'; ctx.fillRect(X(5.15), Y(2.80), 0.5 * T, 0.1 * T);
          ctx.fillStyle = '#58a05c'; ctx.beginPath(); ctx.arc(X(5.4), Y(2.78), T * 0.13, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#d94f30'; ctx.beginPath(); ctx.arc(X(6.15), Y(3.16), T * 0.12, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#f2b134'; ctx.beginPath(); ctx.arc(X(6.45), Y(3.18), T * 0.12, 0, Math.PI * 2); ctx.fill();
          // aisle shelves + wall shelves
          drawShelf(1.8, 5.3, 4.4, 0.95, 31); drawShelf(9.8, 5.3, 4.4, 0.95, 47);
          drawShelf(1.8, 7.7, 4.4, 0.95, 59); drawShelf(9.8, 7.7, 4.4, 0.95, 71);
          drawShelf(0.95, 4.6, 0.85, 4.4, 83); drawShelf(14.2, 4.6, 0.85, 4.4, 97);
          // crates with goods + plant
          for (const cx2 of [1.15, 13.6]) {
            ctx.fillStyle = '#8a6238'; ctx.fillRect(X(cx2), Y(9.55), 1.25 * T, 1.0 * T);
            ctx.strokeStyle = '#5e3c17'; ctx.lineWidth = 2; ctx.strokeRect(X(cx2), Y(9.55), 1.25 * T, 1.0 * T);
            ctx.beginPath(); ctx.moveTo(X(cx2), Y(9.55)); ctx.lineTo(X(cx2 + 1.25), Y(10.55)); ctx.moveTo(X(cx2 + 1.25), Y(9.55)); ctx.lineTo(X(cx2), Y(10.55)); ctx.stroke();
            for (let i = 0; i < 6; i++) {
              ctx.fillStyle = pal.goods[Math.floor(rnd(cx2 * 10 + i) * pal.goods.length)];
              ctx.beginPath(); ctx.arc(X(cx2 + 0.28 + (i % 3) * 0.36), Y(9.72 + Math.floor(i / 3) * 0.3), T * 0.15, 0, Math.PI * 2); ctx.fill();
            }
          }
          ctx.fillStyle = '#a84e2e'; ctx.fillRect(X(12.35), Y(9.95), 0.55 * T, 0.55 * T);
          ctx.fillStyle = '#3e7a3a';
          for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.ellipse(X(12.62) + Math.cos(i * 0.9) * T * 0.22, Y(9.78) + Math.sin(i * 0.9) * T * 0.14, T * 0.17, T * 0.09, i * 0.9, 0, Math.PI * 2); ctx.fill(); }
          // actors sorted by depth: customer + hero
          const custSheets = ['blackciv1-sheet', 'whiteciv2-sheet', 'hispanicciv1-sheet', 'asianciv2-sheet', 'street2-sheet', 'blackciv2-sheet'];
          const actors = [
            { y: ind.custY, draw: () => drawActor(images.get(custSheets[ind.seed % custSheets.length]), ind.custX, ind.custY, custAngle, custMoving) },
            { y: ind.y, draw: () => {
              const s8 = Math.PI / 8; const a = ind.angle;
              const dir = a > -s8 && a <= s8 ? 'right' : a > s8 && a <= 3 * s8 ? 'upright' : a > 3 * s8 && a <= 5 * s8 ? 'up' : a > 5 * s8 && a <= 7 * s8 ? 'upleft' : a > 7 * s8 || a <= -7 * s8 ? 'left' : a > -7 * s8 && a <= -5 * s8 ? 'downleft' : a > -5 * s8 && a <= -3 * s8 ? 'down' : 'downright';
              const frame = ind.moving ? Math.floor(now / 140) % 4 : 0;
              const img = images.get(`hero-${dir}-${frame}`) ?? images.get('hero-hush');
              const size = T * 1.72;
              ctx.fillStyle = 'rgba(0,0,0,0.35)';
              ctx.beginPath(); ctx.ellipse(X(ind.x), Y(ind.y) + size * 0.30, size * 0.27, size * 0.11, 0, 0, Math.PI * 2); ctx.fill();
              if (img && img.complete) ctx.drawImage(img, X(ind.x) - size / 2, Y(ind.y) - size / 2, size, size);
            } },
          ].sort((a, b) => a.y - b.y);
          for (const ac of actors) ac.draw();
          // south wall (low cutaway) + door opening + EXIT sign
          ctx.fillStyle = pal.wall2;
          ctx.fillRect(X(0), Y(10.72), 7.0 * T, 1.28 * T);
          ctx.fillRect(X(9.0), Y(10.72), 7.0 * T, 1.28 * T);
          ctx.fillStyle = '#6e4f2a';
          ctx.fillRect(X(0), Y(10.72), 7.0 * T, 0.16 * T); ctx.fillRect(X(9.0), Y(10.72), 7.0 * T, 0.16 * T);
          ctx.fillRect(X(0), Y(11.84), RW * T, 0.16 * T);
          // windows in the south wall
          for (const wx of [2.4, 11.9]) {
            ctx.fillStyle = '#bfe3f2'; ctx.fillRect(X(wx), Y(10.98), 1.7 * T, 0.66 * T);
            ctx.strokeStyle = '#6e4f2a'; ctx.lineWidth = Math.max(2, T * 0.08); ctx.strokeRect(X(wx), Y(10.98), 1.7 * T, 0.66 * T);
            ctx.beginPath(); ctx.moveTo(X(wx + 0.85), Y(10.98)); ctx.lineTo(X(wx + 0.85), Y(11.64)); ctx.stroke();
          }
          // door: dark opening, daylight at the bottom, frame
          ctx.fillStyle = '#14100c'; ctx.fillRect(X(7.0), Y(10.72), 2.0 * T, 1.28 * T);
          ctx.fillStyle = 'rgba(255,244,190,0.85)'; ctx.fillRect(X(7.0), Y(11.78), 2.0 * T, 0.22 * T);
          ctx.fillStyle = '#6e4f2a'; ctx.fillRect(X(6.9), Y(10.62), 0.14 * T, 1.38 * T); ctx.fillRect(X(8.96), Y(10.62), 0.14 * T, 1.38 * T); ctx.fillRect(X(6.9), Y(10.62), 2.2 * T, 0.14 * T);
          ctx.fillStyle = '#c22e24'; ctx.fillRect(X(7.55), Y(10.30), 0.9 * T, 0.30 * T);
          ctx.fillStyle = '#fff'; ctx.font = `bold ${T * 0.22}px sans-serif`; ctx.fillText('EXIT', X(8), Y(10.46));
          // warm light vignette
          const vg = ctx.createRadialGradient(w / 2, oy + RH * T * 0.45, T * 3, w / 2, oy + RH * T * 0.45, T * 11);
          vg.addColorStop(0, 'rgba(255,240,200,0.10)'); vg.addColorStop(1, 'rgba(0,0,0,0.34)');
          ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
          // prompt pill (canvas, so it shows in video too)
          const prompt = ind.shopOpen ? '' : nearCounter ? '△ TALK TO CLERK' : ind.y > 9.6 && Math.abs(ind.x - 8) < 1.6 ? '↓ WALK OUT' : ''; // v274: talk to clerk = buy/sell window
          if (prompt) {
            ctx.font = `bold ${Math.max(13, T * 0.52)}px sans-serif`;
            const pw = ctx.measureText(prompt).width + 30;
            ctx.fillStyle = 'rgba(0,0,0,0.72)';
            ctx.beginPath(); ctx.roundRect(w / 2 - pw / 2, oy + RH * T + T * 0.3, pw, T * 0.92, T * 0.46); ctx.fill(); // below the room, clear of the life pill
            ctx.fillStyle = '#fff'; ctx.fillText(prompt, w / 2, oy + RH * T + T * 0.77);
          }
          // v273: speech box removed -- no dialogue window indoors

          // ---- v274 BUY / SELL INVENTORY WINDOW (canvas, FF style) ----
          if (ind.shopOpen) {
            ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, w, h);
            const pw = Math.min(w - 20, 396);
            const rowH = Math.max(38, Math.min(46, (h - 300) / shopItems.length));
            const ph = 104 + shopItems.length * rowH + 54;
            const px = (w - pw) / 2, py = Math.max(14, Math.min(30, (h - ph) / 2 - 90)); // high, clear of the touch diamond
            const grad = ctx.createLinearGradient(px, py, px, py + ph);
            grad.addColorStop(0, '#1c3f9e'); grad.addColorStop(1, '#0a1c52');
            ctx.fillStyle = grad;
            ctx.beginPath(); ctx.roundRect(px, py, pw, ph, 14); ctx.fill();
            ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.roundRect(px + 6, py + 6, pw - 12, ph - 12, 10); ctx.stroke();
            ind.shopRects = [];
            // tabs
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            for (let t = 0; t < 2; t++) {
              const tx = px + 18 + t * ((pw - 36) / 2), tw = (pw - 44) / 2;
              ctx.fillStyle = ind.shopTab === t ? '#ffd23c' : 'rgba(255,255,255,0.16)';
              ctx.beginPath(); ctx.roundRect(tx, py + 14, tw, 40, 9); ctx.fill();
              ctx.fillStyle = ind.shopTab === t ? '#14141a' : '#ffffff';
              ctx.font = 'bold 21px sans-serif';
              ctx.fillText(t === 0 ? 'BUY' : 'SELL', tx + tw / 2, py + 35);
              ind.shopRects.push({ x: tx, y: py + 14, w: tw, h: 40, tab: t });
            }
            // stats line: cash, life, armor, packs/food
            ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px sans-serif';
            ctx.fillText('$' + fmtN(plS.money) + '   LIFE ' + Math.round(plS.hp) + '/100   ARMOR ' + Math.round(plS.armor) + '/100', w / 2, py + 68);
            ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
            ctx.fillText(ind.type === 'gas' ? 'health packs x' + fmtN(plS.healthPacks) : 'health packs x' + fmtN(plS.healthPacks) + '   food x' + fmtN(plS.food), w / 2, py + 88); // v286: no food listed at gas station
            // item rows with a picture of the item
            const drawShopIcon = (slotI: number, cxI: number, cyI: number, u: number) => {
              ctx.save(); ctx.translate(cxI, cyI); ctx.lineJoin = 'round';
              if (slotI === -1) { // health pack: white case, red cross
                ctx.fillStyle = '#f4f4f4'; ctx.beginPath(); ctx.roundRect(-15*u, -11*u, 30*u, 23*u, 4*u); ctx.fill();
                ctx.strokeStyle = '#8a8a8a'; ctx.lineWidth = 2*u; ctx.stroke();
                ctx.fillStyle = '#d92b20'; ctx.fillRect(-3.4*u, -8*u, 6.8*u, 16*u); ctx.fillRect(-8*u, -3.4*u, 16*u, 6.8*u);
              } else if (slotI === -2) { // food: burger
                ctx.fillStyle = '#e8a84c'; ctx.beginPath(); ctx.ellipse(0, -5*u, 16*u, 8*u, 0, Math.PI, 0); ctx.fill();
                ctx.fillStyle = '#58a05c'; ctx.fillRect(-16*u, -4*u, 32*u, 4*u);
                ctx.fillStyle = '#7a4a22'; ctx.fillRect(-15*u, 0, 30*u, 6*u);
                ctx.fillStyle = '#e8a84c'; ctx.beginPath(); ctx.ellipse(0, 7*u, 16*u, 6*u, 0, 0, Math.PI); ctx.fill();
                ctx.fillStyle = '#fff3d0';
                for (const [sx2, sy2] of [[-8,-9],[0,-11],[8,-9],[-4,-7],[5,-7]]) { ctx.beginPath(); ctx.ellipse(sx2*u, sy2*u, 1.8*u, 1.1*u, 0.4, 0, Math.PI * 2); ctx.fill(); }
              } else if (slotI === -3) { // body armor vest
                ctx.fillStyle = '#2e4a3a';
                ctx.beginPath(); ctx.moveTo(-13*u,-13*u); ctx.lineTo(-5*u,-13*u); ctx.quadraticCurveTo(0,-6*u,5*u,-13*u); ctx.lineTo(13*u,-13*u); ctx.lineTo(16*u,2*u); ctx.lineTo(12*u,14*u); ctx.lineTo(-12*u,14*u); ctx.lineTo(-16*u,2*u); ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#4a7a5c'; ctx.fillRect(-11*u, -2*u, 22*u, 5*u); ctx.fillRect(-11*u, 6*u, 22*u, 5*u);
                ctx.strokeStyle = '#16281e'; ctx.lineWidth = 2*u;
                ctx.beginPath(); ctx.moveTo(0,-6*u); ctx.lineTo(0,14*u); ctx.stroke();
              } else if (slotI === 6) { // grenade
                ctx.fillStyle = '#4a5537'; ctx.beginPath(); ctx.ellipse(0, 4*u, 11*u, 13*u, 0, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = 'rgba(20,26,14,0.85)'; ctx.lineWidth = 1.8*u;
                for (const yy of [-3, 3, 9]) { ctx.beginPath(); ctx.moveTo(-10*u, yy*u); ctx.lineTo(10*u, yy*u); ctx.stroke(); }
                ctx.fillStyle = '#39422b'; ctx.fillRect(-4*u, -14*u, 8*u, 7*u);
                ctx.strokeStyle = '#d8d8d8'; ctx.lineWidth = 2*u;
                ctx.beginPath(); ctx.arc(11*u, -12*u, 4.4*u, 0, Math.PI * 2); ctx.stroke();
              } else if (slotI === 7) { // car bomb dynamite + timer
                for (let i = 0; i < 3; i++) { ctx.fillStyle = i === 1 ? '#d63a2c' : '#a0281e'; ctx.fillRect((-14 + i * 9) * u, -10*u, 8*u, 24*u); }
                ctx.fillStyle = '#1d1d28'; ctx.fillRect(-15*u, -3*u, 29*u, 5*u); ctx.fillRect(-15*u, 6*u, 29*u, 5*u);
                ctx.fillStyle = '#23232c'; ctx.beginPath(); ctx.arc(17*u, -8*u, 9*u, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#f2ead8'; ctx.beginPath(); ctx.arc(17*u, -8*u, 6.8*u, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = '#14141a'; ctx.lineWidth = 1.8*u;
                ctx.beginPath(); ctx.moveTo(17*u, -8*u); ctx.lineTo(17*u, -13*u); ctx.moveTo(17*u, -8*u); ctx.lineTo(21*u, -5*u); ctx.stroke();
              } else if (slotI === 3) { // flamethrower tank + wand
                ctx.fillStyle = '#c22e24'; ctx.beginPath(); ctx.ellipse(-11*u, 2*u, 8*u, 13*u, 0.25, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = '#33333f'; ctx.lineWidth = 3*u;
                ctx.beginPath(); ctx.moveTo(-8*u, -9*u); ctx.quadraticCurveTo(4*u, -14*u, 14*u, -4*u); ctx.stroke();
                ctx.fillStyle = '#5c5c72'; ctx.fillRect(0, -4*u, 24*u, 6.4*u);
                ctx.fillStyle = '#2a2a35'; ctx.beginPath(); ctx.moveTo(24*u,-5.4*u); ctx.lineTo(31*u,-1*u); ctx.lineTo(24*u,3.4*u); ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#ffaa28'; ctx.beginPath(); ctx.arc(33*u, -1*u, 2.8*u, 0, Math.PI * 2); ctx.fill();
              } else if (slotI === 4) { // rocket tube
                ctx.fillStyle = '#4a5537'; ctx.fillRect(-24*u, -7*u, 50*u, 13*u);
                ctx.fillStyle = '#74855a'; ctx.fillRect(-24*u, -7*u, 50*u, 4*u);
                ctx.fillStyle = '#39422b'; ctx.fillRect(25*u, -9*u, 6*u, 17*u);
                ctx.fillStyle = '#b03024'; ctx.fillRect(17*u, -7*u, 5*u, 13*u);
                ctx.fillStyle = '#22261c'; ctx.fillRect(-2*u, -13*u, 12*u, 6*u);
                ctx.beginPath(); ctx.moveTo(-6*u,6*u); ctx.lineTo(2*u,6*u); ctx.lineTo(0,16*u); ctx.lineTo(-8*u,16*u); ctx.closePath(); ctx.fill();
              } else { // pistol / machine gun / shotgun
                const long = slotI === 1 ? 30 : 52;
                if (slotI !== 1) { ctx.fillStyle = slotI === 5 ? '#6e4520' : '#3a3a48'; ctx.beginPath(); ctx.moveTo(-26*u,-5*u); ctx.lineTo(-12*u,-6*u); ctx.lineTo(-12*u,3*u); ctx.lineTo(-24*u,8*u); ctx.closePath(); ctx.fill(); }
                ctx.fillStyle = '#5c5c72'; ctx.fillRect(-14*u, -7*u, long*u, 8*u);
                ctx.fillStyle = '#8a8aa2'; ctx.fillRect(-14*u, -7*u, long*u, 3*u);
                ctx.fillStyle = '#2a2a35'; ctx.fillRect((long - 15)*u, -6*u, 5*u, 6*u);
                if (slotI === 5) { ctx.fillStyle = '#7a4e24'; ctx.fillRect(6*u, 0, 16*u, 6*u); ctx.fillStyle = '#454556'; ctx.fillRect(-12*u, 1*u, 44*u, 3.4*u); }
                if (slotI === 2) { ctx.fillStyle = '#454556'; ctx.beginPath(); ctx.moveTo(2*u,1*u); ctx.lineTo(11*u,1*u); ctx.lineTo(15*u,17*u); ctx.lineTo(6*u,18*u); ctx.closePath(); ctx.fill(); }
                ctx.fillStyle = '#33333f';
                ctx.beginPath(); ctx.moveTo(-11*u,1*u); ctx.lineTo(-3*u,1*u); ctx.lineTo(-6*u,16*u); ctx.lineTo(-14*u,16*u); ctx.closePath(); ctx.fill();
              }
              ctx.restore();
            };
            shopItems.forEach((it: any, i: number) => {
              const ry = py + 100 + i * rowH;
              const sel = ind.shopSel === i;
              const price = ind.shopTab === 0 ? it.buy() : it.sell();
              const ok = ind.shopTab === 0 ? it.canBuy() && plS.money >= price : it.canSell();
              if (sel) {
                ctx.fillStyle = 'rgba(255,210,60,0.92)';
                ctx.beginPath(); ctx.roundRect(px + 12, ry + 2, pw - 24, rowH - 4, 9); ctx.fill();
              }
              ind.shopRects.push({ x: px + 12, y: ry + 2, w: pw - 24, h: rowH - 4, row: i });
              ctx.globalAlpha = ok || sel ? 1 : 0.45;
              drawShopIcon(it.slot, px + 46, ry + rowH / 2, Math.min(1.15, rowH / 44));
              ctx.textAlign = 'left';
              ctx.fillStyle = sel ? '#14141a' : '#ffffff';
              ctx.font = 'bold 16px sans-serif';
              ctx.fillText((sel ? '▶ ' : '') + it.name, px + 86, ry + rowH / 2 - 9);
              ctx.font = '12px sans-serif';
              ctx.fillStyle = sel ? 'rgba(20,20,26,0.75)' : 'rgba(255,255,255,0.75)';
              ctx.fillText(it.cat + ' · ' + it.desc + ' · have ' + it.owned(), px + 86, ry + rowH / 2 + 11);
              ctx.textAlign = 'right';
              ctx.font = 'bold 17px sans-serif';
              ctx.fillStyle = sel ? '#14141a' : ok ? '#ffd23c' : 'rgba(255,255,255,0.6)';
              ctx.fillText('$' + fmtN(price), px + pw - 24, ry + rowH / 2);
              ctx.globalAlpha = 1;
            });
            // message + controls footer
            const fy = py + 100 + shopItems.length * rowH + 14;
            ctx.textAlign = 'center';
            ctx.fillStyle = '#9fe8c8'; ctx.font = 'bold 14px sans-serif';
            ctx.fillText(now < ind.shopMsgUntil ? ind.shopMsg : '', w / 2, fy);
            ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = 'bold 12.5px sans-serif';
            ctx.fillText('↑↓ pick · ←→ BUY/SELL · △ ' + (ind.shopTab === 0 ? 'buy' : 'sell') + (ind.type === 'gas' ? ' · □ use health · ○ close' : ' · □ use health/food · ○ close'), w / 2, fy + 24);
          }
          // fade in from black on entry (FF room change)
          const fadeAge = now - ind.fadeAt;
          if (fadeAge < 380) { ctx.fillStyle = `rgba(0,0,0,${(1 - fadeAge / 380).toFixed(3)})`; ctx.fillRect(0, 0, w, h); }
          ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(8, h - 26, 196, 18);
          ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.font = '10px sans-serif'; ctx.textAlign = 'left';
          ctx.fillText('OpenStreetMap · BUILD v2026.12.26.508', 12, h - 14);
          ctx.textAlign = 'center';
          (draw as any)._crossWas = crossNow;
          raf = requestAnimationFrame(draw);
          return;
        }
        if (crossNow && !(draw as any)._crossWas) {
          const nearSubway = subwayRef.current.some((g) => Math.hypot(hero.x - g.x, hero.y - g.y) < 30);
          const storeHit = findStore();
          if (!car.driving && storeHit) {
            // v272: walk into the store (FF interior)
            const ind = indoorRef.current;
            ind.active = true; ind.type = storeHit.type; ind.label = storeHit.label; bumpStat('storesVisited', 1);
            ind.name = ''; // v273: store has no name
            ind.x = 8; ind.y = 10.15; ind.angle = Math.PI / 2; ind.moving = false;
            ind.exitX = hero.x; ind.exitY = hero.y;
            ind.fadeAt = performance.now(); ind.talk = -1; ind.talkAt = 0; ind.shopOpen = false; ind.shopRects = []; // v273: no speech box; v274 shop window closed on entry
            ind.crossWas = true;
            ind.custX = 4; ind.custY = 6.95; ind.custWp = 1; ind.custWait = 0;
            let seed = 0; for (const ch of ind.type) seed = (seed * 31 + ch.charCodeAt(0)) % 997;
            ind.seed = seed + Math.abs(Math.round(storeHit.g.x + storeHit.g.y)) % 89;
          } else if (!car.driving && (undergroundRef.current || nearSubway)) {
            undergroundRef.current = !undergroundRef.current;
          } else if (car.driving && (car.kind === 'policehelicopter' || car.kind === 'newshelicopter' || car.kind === 'medicalhelicopter' || car.kind === 'militaryhelicopter' || car.kind === 'tourhelicopter' || car.kind === 'cargohelicopter' || car.kind === 'smallplane' || car.kind === 'seaplane' || car.kind === 'jet' || car.kind === 'cargoplane' || car.kind === 'fighterjet' || car.kind === 'cropduster' || car.kind === 'glider' || car.kind === 'biplane') && (car.alt || 0) > (car.surfaceAlt || 0) + 0.6) {
            weaponRef.current.msg = 'LAND FIRST · L1 DOWN'; weaponRef.current.msgUntil = performance.now() + 1800; // v447 no exit mid-air
          } else if (car.driving) {
            car.driving = false;
            car.speed = 0; car.vs = 0; // v452 alt stays: landed on ground/roof/vehicle, never under it
            startDoor(car, car.doorSide || 1, 'out'); // v289 door opens, he steps out, door closes
            const dp = doorPosFor(car, car.doorSide || 1);
            hero.x = dp[0]; hero.y = dp[1]; hero.alt = (car.kind === 'seaplane' && (car.alt || 0) < 0.6) ? 2.6 : (car.alt || 0); hero.vs = 0; hero.supportAlt = hero.alt; // v456 steps onto the float/wing over water, re-enter from there
          } else {
            // v280: enter the nearest vehicle -- sedan or pickup.
            // A blown-up wreck / stolen truck can't be driven.
            let bestV: any = null; let bestD = 7.5;
            for (const v of allVehicles()) {
              if (v.explodedAt || v.stolen) continue;
              if (Math.abs((hero.alt || 0) - (v.alt || 0)) > 3.2) continue; // v452 no entering from under a roof/vehicle landing
              const d = Math.hypot(hero.x - v.x, hero.y - v.y);
              if (d < bestD) { bestD = d; bestV = v; }
            }
            if (bestV) {
              let sideIn = doorSideFor(bestV, hero.x, hero.y);
              if (bestV.driver && bestV.driver.act === 'driverSit') sideIn = bestV.driver.doorSide || -1; // pull him out his door
              startDoor(bestV, sideIn, 'in'); // v289 door opens on his side
              // v423 passenger / boat people: get out their side and flee
              const exiters: any[] = [];
              if (bestV.passenger && !bestV.passenger.dead && bestV.passenger.act === 'passengerSit') { exiters.push(bestV.passenger); bestV.passenger = undefined; }
              if (Array.isArray(bestV.occupants)) { for (const oc of bestV.occupants) if (!oc.dead && oc.act === 'passengerSit') exiters.push(oc); bestV.occupants = undefined; }
              for (const ex of exiters) {
                ex.act = 'passengerExit'; ex.actUntil = performance.now() + 1000; ex.stealCar = bestV;
                ex.exitFromX = ex.x; ex.exitFromY = ex.y;
                if ((bestV.kind === 'seaplane' || bestV.kind === 'rowboat' || bestV.kind === 'fishingboat' || bestV.kind === 'speedboat' || bestV.kind === 'pontoon' || bestV.kind === 'yacht' || bestV.kind === 'sailboat' || bestV.kind === 'tugboat' || bestV.kind === 'cargoship') && bestV.shoreX !== undefined) { const off = (ex.seatF || 0) * 0.9; ex.exitX = bestV.shoreX + Math.cos(bestV.angle) * off; ex.exitY = bestV.shoreY + Math.sin(bestV.angle) * off; }
                else { const edp = doorPosFor(bestV, ex.doorSide || 1); ex.exitX = edp[0]; ex.exitY = edp[1]; }
              }
              // v316 CARJACK: driver sitting in it gets pulled out --
              // door opens, driver yanked to the ground beside the
              // car, lies knocked a beat, then flees or fights back.
              if (bestV.driver && !bestV.driver.dead && bestV.driver.act === 'driverSit') {
                const drv = bestV.driver; bestV.driver = undefined;
                drv.act = 'pulledOut'; drv.actUntil = performance.now() + 1400; drv.stealCar = bestV; drv.doorSide = sideIn;
                reportCrime('player', hero.x, hero.y, 'carjack');
              } else if (bestV.kind !== 'sedan' && bestV.kind !== 'rowboat' && bestV.kind !== 'fishingboat' && bestV.kind !== 'speedboat' && bestV.kind !== 'pontoon' && bestV.kind !== 'yacht' && bestV.kind !== 'sailboat' && bestV.kind !== 'tugboat' && bestV.kind !== 'cargoship' && !(bestV.playerUsedAt && performance.now() - bestV.playerUsedAt < 120000)) {
                reportCrime('player', hero.x, hero.y, 'steal'); // stealing a parked car is a violation
              }
              if (bestV.traffic) { // v489 carjack a driving traffic car: it stops, leaves traffic, stays his parked car after
                bestV.traffic = false; bestV.speed = 0;
                const ti = trafficRef.current.indexOf(bestV); if (ti >= 0) trafficRef.current.splice(ti, 1);
                pickupsRef.current.push(bestV);
              }
              bestV.playerUsedAt = performance.now();
              carRef.current = bestV;
              (carFireRef as any).current = bestV; // its own health/fire state
              bestV.driving = true; bestV.vehNameAt = performance.now(); // v466 show fancy vehicle name 10s then fade
              hero.x = bestV.x; hero.y = bestV.y;
            }
          }
        }
        (draw as any)._crossWas = crossNow;
        if (car.driving && carFireRef.current.explodedAt) {
          // it blew up with him in it: thrown out beside the wreck
          car.driving = false; car.speed = 0; car.vs = 0; // v452 wreck stays on the surface it crashed on
          hero.x = car.x + Math.sin(car.angle) * 4.5;
          hero.y = car.y + Math.cos(car.angle) * 4.5; hero.alt = car.alt || 0; hero.vs = 0; hero.supportAlt = car.alt || 0;
        }
        if (promptRef.current) {
          let nearV: any = null; let nearD = 7.5;
          for (const v of allVehicles()) { if (Math.abs((hero.alt || 0) - (v.alt || 0)) > 3.2) continue; const d = Math.hypot(hero.x - v.x, hero.y - v.y); if (d < nearD) { nearD = d; nearV = v; } }
          const near = !car.driving && !!nearV;
          const storeNear = !car.driving ? findStore() : null;
          promptRef.current.style.display = near || car.driving || storeNear ? 'block' : 'none';
          promptRef.current.textContent = car.driving ? ((car.kind === 'smallplane' || car.kind === 'seaplane' || car.kind === 'jet' || car.kind === 'cargoplane' || car.kind === 'fighterjet' || car.kind === 'cropduster' || car.kind === 'glider' || car.kind === 'biplane' ? ((car.alt || 0) > (car.surfaceAlt || 0) + 0.6 ? 'R2 UP · L2 DOWN' : '△ OUT · PUSH + R2 UP') : (car.kind === 'policehelicopter' || car.kind === 'newshelicopter' || car.kind === 'medicalhelicopter' || car.kind === 'militaryhelicopter' || car.kind === 'tourhelicopter' || car.kind === 'cargohelicopter' || car.kind === 'smallplane' || car.kind === 'seaplane' || car.kind === 'jet' || car.kind === 'cargoplane' || car.kind === 'fighterjet' || car.kind === 'cropduster' || car.kind === 'glider' || car.kind === 'biplane') ? ((car.alt || 0) > (car.surfaceAlt || 0) + 0.6 ? 'R2 UP · L2 DOWN' : '△ OUT · R2 UP · L2 DOWN') : (car.kind === 'militarymotorcycle' || car.kind === 'policemotorcycle' || car.kind === 'cruisermotorcycle' || car.kind === 'trike' ||  car.kind === 'chopper' || car.kind === 'sportbike' || car.kind === 'dirtbike' || car.kind === 'scooter' || car.kind === 'moped' || car.kind === 'touringbicycle' || car.kind === 'bicycle' || car.kind === 'atv') ? '△ OFF · R2 GAS · L2 BRAKE/REV · X HANDBRAKE · L1 SHOOT' : car.kind === 'rowboat' ? '△ OUT · R2 ROW · L2 BACK · L1 SHOOT' : car.kind === 'sailboat' ? '△ OUT · R2 SAIL · L2 BACK · L1 SHOOT' : (car.kind === 'fishingboat' || car.kind === 'speedboat' || car.kind === 'pontoon' || car.kind === 'yacht' || car.kind === 'tugboat' || car.kind === 'cargoship') ? '△ OUT · R2 GAS · L2 REV · L1 SHOOT' : car.kind === 'tank' ? '△ OUT · R2 GAS · L2 REV · RIGHT STICK TARGET · L1 CANNON' : car.kind === 'missilelauncher' ? '△ OUT · R2 GAS · L2 REV · RIGHT STICK TARGET · L1 MISSILE' : '△ OUT · R2 GAS · L2 BRAKE/REV · X HANDBRAKE · L1 SHOOT')) : storeNear ? `△ ENTER ${storeNear.label}` : nearV?.explodedAt ? 'WRECKED' : (nearV?.kind === 'cargovan' || nearV?.kind === 'passengervan' || nearV?.kind === 'minivan' || nearV?.kind === 'conversionvan') ? '△ = ENTER VAN' : nearV?.driver && !nearV.driver.dead && nearV.driver.act === 'driverSit' ? ((nearV.kind === 'militarymotorcycle' || nearV.kind === 'policemotorcycle' || nearV.kind === 'cruisermotorcycle' || nearV.kind === 'trike' ||  nearV.kind === 'chopper' || nearV.kind === 'sportbike' || nearV.kind === 'dirtbike' || nearV.kind === 'scooter' || nearV.kind === 'moped' || nearV.kind === 'touringbicycle' || nearV.kind === 'bicycle' || nearV.kind === 'atv') ? '△ PULL RIDER OFF' : '△ PULL DRIVER OUT' + (nearV?.passenger && nearV.passenger.act === 'passengerSit' ? ' · 2 PEOPLE' : '')) : nearV?.kind === 'policehelicopter' ? '△ ENTER POLICE HELICOPTER' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'newshelicopter' ? '△ ENTER NEWS HELICOPTER' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'medicalhelicopter' ? '△ ENTER MEDICAL HELICOPTER' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'militaryhelicopter' ? '△ ENTER MILITARY HELICOPTER' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'biplane' ? '△ ENTER BIPLANE' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'glider' ? '△ ENTER GLIDER' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'cropduster' ? '△ ENTER CROP DUSTER' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'fighterjet' ? '△ ENTER FIGHTER JET' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'cargoplane' ? '△ ENTER CARGO PLANE' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'jet' ? '△ ENTER JET' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'seaplane' ? '△ ENTER SEAPLANE' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'smallplane' ? '△ ENTER SMALL PLANE' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'cargohelicopter' ? '△ ENTER CARGO HELICOPTER' + (nearV.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'tourhelicopter' ? '△ ENTER TOUR HELICOPTER' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'cargoship' ? '△ ENTER CARGO SHIP' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'tugboat' ? '△ ENTER TUGBOAT' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'sailboat' ? '△ ENTER SAILBOAT' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'yacht' ? '△ ENTER YACHT' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'pontoon' ? '△ ENTER PONTOON' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'speedboat' ? '△ ENTER SPEEDBOAT' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'fishingboat' ? '△ ENTER FISHING BOAT' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'rowboat' ? '△ ENTER ROWBOAT' + (nearV?.occupants?.length ? ` · ${nearV.occupants.length} ${nearV.occupants.length === 1 ? 'PERSON' : 'PEOPLE'}` : '') : nearV?.kind === 'musclewagon' ? '△ ENTER MUSCLE WAGON' : nearV?.kind === 'sleepersedan' ? '△ ENTER SLEEPER SEDAN' : nearV?.kind === 'gasser' ? '△ ENTER GASSER' : nearV?.kind === 'prostreet' ? '△ ENTER PRO STREET' : nearV?.kind === 'streetmachine' ? '△ ENTER STREET MACHINE' : nearV?.kind === 'hemicoupe' ? '△ ENTER HEMI COUPE' : nearV?.kind === 'bigblockcoupe' ? '△ ENTER BIG BLOCK COUPE' : nearV?.kind === 'ponycar' ? '△ ENTER PONY CAR' : nearV?.kind === 'mudtruck' ? '△ ENTER MUD TRUCK' : nearV?.kind === 'bajatruck' ? '△ ENTER BAJA TRUCK' : nearV?.kind === 'monstertruck' ? '△ ENTER MONSTER TRUCK' : nearV?.kind === 'rockcrawler' ? '△ ENTER ROCK CRAWLER' : nearV?.kind === 'offroadtruck' ? '△ ENTER OFF-ROAD TRUCK' : nearV?.kind === 'dunebuggy' ? '△ ENTER DUNE BUGGY' : nearV?.kind === 'sidebyside' ? '△ ENTER SIDE-BY-SIDE' : nearV?.kind === 'atv' ? '△ RIDE ATV' : nearV?.kind === 'bicycle' ? '△ RIDE BICYCLE' : nearV?.kind === 'touringbicycle' ? '△ RIDE TOURING BICYCLE' : nearV?.kind === 'moped' ? '△ RIDE MOPED' : nearV?.kind === 'scooter' ? '△ RIDE SCOOTER' : nearV?.kind === 'dirtbike' ? '△ RIDE DIRT BIKE' : nearV?.kind === 'sportbike' ? '△ RIDE SPORT BIKE' : nearV?.kind === 'chopper' ? '△ RIDE CHOPPER' : nearV?.kind === 'trike' ? '△ RIDE TRIKE' : nearV?.kind === 'cruisermotorcycle' ? '△ RIDE CRUISER' : nearV?.kind === 'classicrallycar' ? '△ = ENTER CLASSIC RALLY CAR' : nearV?.kind === 'prewarroadster' ? '△ = ENTER PRE-WAR ROADSTER' : nearV?.kind === 'classicmuscleroadster' ? '△ = ENTER CLASSIC MUSCLE ROADSTER' : nearV?.kind === 'vintageconvertible' ? '△ = ENTER VINTAGE CONVERTIBLE' : nearV?.kind === 'vintagecoupe' ? '△ = ENTER VINTAGE COUPE' : nearV?.kind === 'classicracecar' ? '△ = ENTER CLASSIC RACE CAR' : nearV?.kind === 'classicgt' ? '△ = ENTER CLASSIC GT' : nearV?.kind === 'classicroadster' ? '△ = ENTER CLASSIC ROADSTER' : nearV?.kind === 'turbocoupe' ? '△ = ENTER TURBO COUPE' : nearV?.kind === 'widebodycar' ? '△ = ENTER WIDEBODY CAR' : nearV?.kind === 'stancecar' ? '△ = ENTER STANCE CAR' : nearV?.kind === 'rallycar' ? '△ = ENTER RALLY CAR' : nearV?.kind === 'dragcar' ? '△ = ENTER DRAG CAR' : nearV?.kind === 'driftcar' ? '△ = ENTER DRIFT CAR' : nearV?.kind === 'streetracer' ? '△ = ENTER STREET RACER' : nearV?.kind === 'utecoupe' ? '△ = ENTER UTE COUPE' : nearV?.kind === 'twodoorsedan' ? '△ = ENTER 2-DOOR SEDAN' : nearV?.kind === 'shootingbrake' ? '△ = ENTER SHOOTING BRAKE' : nearV?.kind === 'grandtourer' ? '△ = ENTER GRAND TOURER' : nearV?.kind === 'liftbackcoupe' ? '△ = ENTER LIFTBACK COUPE' : nearV?.kind === 'ttopcoupe' ? '△ = ENTER T-TOP COUPE' : nearV?.kind === 'fastbackcoupe' ? '△ = ENTER FASTBACK COUPE' : nearV?.kind === 'hardtopcoupe' ? '△ = ENTER HARDTOP COUPE' : nearV?.kind === 'coronervan' ? '△ = ENTER CORONER VAN' : nearV?.kind === 'hazmattruck' ? '△ = ENTER HAZMAT TRUCK' : nearV?.kind === 'firechiefsuv' ? '△ = ENTER FIRE CHIEF SUV' : nearV?.kind === 'policemotorcycle' ? '△ = ENTER POLICE MOTORCYCLE' : nearV?.kind === 'swattruck' ? '△ = ENTER SWAT TRUCK' : nearV?.kind === 'telehandler' ? '△ = ENTER TELEHANDLER' : nearV?.kind === 'backhoe' ? '△ = ENTER BACKHOE' : nearV?.kind === 'steamroller' ? '△ = ENTER STEAMROLLER' : nearV?.kind === 'wheelloader' ? '△ = ENTER WHEEL LOADER' : nearV?.kind === 'excavator' ? '△ = ENTER EXCAVATOR' : nearV?.kind === 'bulldozer' ? '△ = ENTER BULLDOZER' : nearV?.kind === 'cranetruck' ? '△ = ENTER CRANE TRUCK' : nearV?.kind === 'cementmixer' ? '△ = ENTER CEMENT MIXER' : nearV?.kind === 'militarymotorcycle' ? '△ = ENTER MILITARY MOTORCYCLE' : nearV?.kind === 'missilelauncher' ? '△ = ENTER MISSILE LAUNCHER' : nearV?.kind === 'militaryambulance' ? '△ = ENTER MILITARY AMBULANCE' : nearV?.kind === 'tank' ? '△ = ENTER TANK' : nearV?.kind === 'apc' ? '△ = ENTER APC' : nearV?.kind === 'militaryjeep' ? '△ = ENTER MILITARY JEEP' : nearV?.kind === 'humvee' ? '△ = ENTER HUMVEE' : nearV?.kind === 'militarytruck' ? '△ = ENTER MILITARY TRUCK' : nearV?.kind === 'newsvan' ? '△ = ENTER NEWS VAN' : nearV?.kind === 'foodtruck' ? '△ = ENTER FOOD TRUCK' : nearV?.kind === 'citybus' ? '△ = ENTER CITY BUS' : nearV?.kind === 'schoolbus' ? '△ = ENTER SCHOOL BUS' : nearV?.kind === 'deliverytruck' ? '△ = ENTER DELIVERY TRUCK' : nearV?.kind === 'mailtruck' ? '△ = ENTER MAIL TRUCK' : nearV?.kind === 'hotrod' ? '△ = ENTER HOT ROD' : nearV?.kind === 'classiccar' ? '△ = ENTER CLASSIC CAR' : nearV?.kind === 'lowrider' ? '△ = ENTER LOWRIDER' : nearV?.kind === 'supercar' ? '△ = ENTER SUPERCAR' : nearV?.kind === 'sportscar' ? '△ = ENTER SPORTS CAR' : nearV?.kind === 'musclecar' ? '△ = ENTER MUSCLE CAR' : nearV?.kind === 'coupe' ? '△ = ENTER COUPE' : nearV?.kind === 'convertible' ? '△ = ENTER CONVERTIBLE' : nearV?.kind === 'wagon' ? '△ = ENTER WAGON' : nearV?.kind === 'hatchback' ? '△ = ENTER HATCHBACK' : nearV?.kind === 'electricsedan' ? '△ = ENTER ELECTRIC SEDAN' : nearV?.kind === 'sportsedan' ? '△ = ENTER SPORT SEDAN' : nearV?.kind === 'luxurysedan' ? '△ = ENTER LUXURY SEDAN' : nearV?.kind === 'fullsizesedan' ? '△ = ENTER FULL-SIZE SEDAN' : nearV?.kind === 'compactsedan' ? '△ = ENTER COMPACT SEDAN' : nearV?.kind === 'taxi' ? '△ = ENTER TAXI' : nearV?.kind === 'threerowsuv' ? '△ = ENTER 3-ROW SUV' : nearV?.kind === 'electricsuv' ? '△ = ENTER ELECTRIC SUV' : nearV?.kind === 'crossover' ? '△ = ENTER CROSSOVER' : nearV?.kind === 'policesuv' ? '△ = ENTER POLICE SUV' : nearV?.kind === 'offroadsuv' ? '△ = ENTER OFF-ROAD SUV' : nearV?.kind === 'luxurysuv' ? '△ = ENTER LUXURY SUV' : (nearV?.kind === 'compactsuv' || nearV?.kind === 'midsizesuv' || nearV?.kind === 'fullsizesuv') ? '△ = ENTER SUV' : nearV?.kind === 'forklift' ? '△ = ENTER FORKLIFT' : nearV?.kind === 'golfcart' ? '△ = ENTER GOLF CART' : nearV?.kind === 'limousine' ? '△ = ENTER LIMOUSINE' : nearV?.kind === 'hearse' ? '△ = ENTER HEARSE' : nearV?.kind === 'armoredtruck' ? '△ = ENTER ARMORED TRUCK' : nearV?.kind === 'buckettruck' ? '△ = ENTER BUCKET TRUCK' : nearV?.kind === 'streetsweeper' ? '△ = ENTER STREET SWEEPER' : nearV?.kind === 'garbagetruck' ? '△ = ENTER GARBAGE TRUCK' : nearV?.kind === 'rv' ? '△ = ENTER RV' : nearV?.kind === 'icecream' ? '△ = ENTER ICE CREAM TRUCK' : nearV?.kind === 'semi' ? '△ = ENTER SEMI' : nearV?.kind === 'boxtruck' ? '△ = ENTER BOX TRUCK' : nearV?.kind === 'dumptruck' ? '△ = ENTER DUMP TRUCK' : nearV?.kind === 'towtruck' ? '△ = ENTER TOW TRUCK' : nearV?.kind === 'flatbed' ? '△ = ENTER FLATBED' : (nearV?.kind === 'pickup' || nearV?.kind === 'pickuplong' || nearV?.kind === 'pickupdually') ? '△ = ENTER PICKUP' : '△ = ENTER CAR';
          if (sirenRef.current) { const lv = wantedRef.current.level; sirenRef.current.style.display = lv > 0 ? 'flex' : 'none'; [...sirenRef.current.children].forEach((el: any, i: number) => { el.style.opacity = i < lv ? '1' : '0.18'; el.style.filter = i < lv ? (Math.floor(performance.now() / 280) % 2 ? 'drop-shadow(0 0 6px rgba(255,40,40,0.95))' : 'drop-shadow(0 0 6px rgba(40,90,255,0.95))') : 'grayscale(1)'; }); }
          if (vehNameRef.current) { const vn = vehNameRef.current; const vnAge = car.driving && car.vehNameAt ? performance.now() - car.vehNameAt : 99999; if (car.driving && vnAge < 10000) { const st = vehicleNameStyle(car.kind); const nm = vehicleName(car.kind); if (vn.textContent !== nm) vn.textContent = nm; vn.style.display = 'block'; vn.style.opacity = String(vnAge < 300 ? vnAge / 300 : vnAge > 8500 ? Math.max(0, 1 - (vnAge - 8500) / 1500) : 1); vn.style.fontFamily = st.fontFamily; vn.style.color = st.color; vn.style.letterSpacing = st.letterSpacing; vn.style.fontSize = st.fontSize; vn.style.fontStyle = st.fontStyle || 'normal'; vn.style.fontWeight = st.fontWeight || '400'; vn.style.textTransform = st.textTransform || 'uppercase'; } else vn.style.display = 'none'; } // v466 name shows 10s then fades, does not stay
        }
        // v270 HOUSE RECTANGLES: the house sprites as actually drawn
        // (recorded in drawStatic below). Street names use them to
        // stay off houses while staying on their street; people use
        // them so nobody spawns, routes, chases or stands on a house.
        // Square lined-up houses reach 13.5m from the street
        // centerline while sidewalk walk points sat at 14m -- that
        // put people on the house edge. Walk points now sit at 12m
        // (still on the sidewalk, clear of the house) AND every
        // point/route/person is checked against these rectangles.
        const setHouseRects = (rects: Array<{ x: number; y: number; half: number }>) => {
          let sig = rects.length + ':';
          let acc = 0;
          for (const r of rects) acc += r.x * 3.1 + r.y * 7.7 + r.half * 13.3;
          sig += Math.round(acc * 10);
          if (sig === houseRectsSigRef.current) return; // same houses: keep identity (ped graph cache)
          houseRectsSigRef.current = sig;
          houseRectsRef.current = rects;
          const grid = new Map<string, Array<{ x: number; y: number; half: number }>>();
          for (const r of rects) {
            const x0 = Math.floor((r.x - r.half - 3) / 32), x1 = Math.floor((r.x + r.half + 3) / 32);
            const y0 = Math.floor((r.y - r.half - 3) / 32), y1 = Math.floor((r.y + r.half + 3) / 32);
            for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) {
              const k = gx + ',' + gy;
              const arr = grid.get(k); if (arr) arr.push(r); else grid.set(k, [r]);
            }
          }
          houseGridRef.current = grid;
        };
        const houseRectAt = (x: number, y: number, pad = 0) => {
          const cell = houseGridRef.current.get(Math.floor(x / 32) + ',' + Math.floor(y / 32));
          if (!cell) return null;
          for (const r of cell) {
            if (Math.abs(x - r.x) <= r.half + pad && Math.abs(y - r.y) <= r.half + pad) return r;
          }
          return null;
        };
        const inHouse = (x: number, y: number, pad = 1.0) => !!houseRectAt(x, y, pad);
        const segmentHitsHouse = (ax: number, ay: number, bx: number, by: number, pad = 0.6) => {
          const cand = new Set<{ x: number; y: number; half: number }>();
          const x0 = Math.floor((Math.min(ax, bx) - 3) / 32), x1 = Math.floor((Math.max(ax, bx) + 3) / 32);
          const y0 = Math.floor((Math.min(ay, by) - 3) / 32), y1 = Math.floor((Math.max(ay, by) + 3) / 32);
          for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) {
            for (const r of houseGridRef.current.get(gx + ',' + gy) ?? []) cand.add(r);
          }
          const dx = bx - ax, dy = by - ay;
          for (const r of cand) {
            // slab test: segment vs expanded house rectangle
            let t0 = 0, t1 = 1, ok = true;
            for (const [start, dir, lo, hi] of [[ax, dx, r.x - r.half - pad, r.x + r.half + pad], [ay, dy, r.y - r.half - pad, r.y + r.half + pad]] as const) {
              if (Math.abs(dir) < 1e-9) { if (start < lo || start > hi) { ok = false; break; } }
              else {
                let ta = (lo - start) / dir, tb = (hi - start) / dir;
                if (ta > tb) { const tt = ta; ta = tb; tb = tt; }
                t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
                if (t0 > t1) { ok = false; break; }
              }
            }
            if (ok) return true;
          }
          return false;
        };
        const pushOutOfHouse = (obj: { x: number; y: number }, pad = 1.0) => {
          for (let iter = 0; iter < 4; iter++) {
            const r = houseRectAt(obj.x, obj.y, pad);
            if (!r) return;
            const left = obj.x - (r.x - r.half - pad), right = (r.x + r.half + pad) - obj.x;
            const down = obj.y - (r.y - r.half - pad), up = (r.y + r.half + pad) - obj.y;
            const m = Math.min(left, right, down, up);
            if (m === left) obj.x = r.x - r.half - pad - 0.05;
            else if (m === right) obj.x = r.x + r.half + pad + 0.05;
            else if (m === down) obj.y = r.y - r.half - pad - 0.05;
            else obj.y = r.y + r.half + pad + 0.05;
          }
        };
        // RULE: car and hero can't go through buildings — only over them
        // (flying/jumping later). Footprint buildings + every placed sprite
        // building block movement.
        // v496 ACTION SPEED: bbox+centroid cached on each polygon.
        // Before, every person every frame re-scanned every building
        // polygon (recomputing its centroid with reduce) and every
        // road segment -- action scenes crawled in slow motion.
        const polyBox = (poly: number[][]) => {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, sx = 0, sy = 0;
          for (const q of poly) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; sx += q[0]; sy += q[1]; }
          return { x0, y0, x1, y1, cx: sx / poly.length, cy: sy / poly.length };
        };
        const inPolyBoxed = (tt: any, x: number, y: number) => {
          const poly = tt.polygon; if (!poly || poly.length < 3) return false;
          const bb = tt._bb || (tt._bb = polyBox(poly));
          if (x < bb.x0 || x > bb.x1 || y < bb.y0 || y > bb.y1) return false;
          let ins = false;
          for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
            const [xi, yi] = poly[a]; const [xj, yj] = poly[b];
            if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins;
          }
          return ins;
        };
        const inAnyBuilding = (x: number, y: number) => {
          if (inHouse(x, y, 0.35)) return true; // drawn house sprites are solid too (v270)
          // v498 NO INVISIBLE WALLS (his order): plain map building
          // footprints are NOT drawn (erased houses / plain buildings
          // off in drawStatic), so they must never block walking,
          // driving, bullets or landing. Only buildings you can SEE
          // collide: drawn house rects above + placed sprite
          // buildings below.
          // v496 placed buildings in a 32m grid, rebuilt only when
          // the lists change -- was 27 full list scans per person
          // per frame
          const placedLists = [gasRef.current, whackRef.current, burgerRef.current, tacoRef.current, dizzyRef.current, pizzaRef.current, cfkRef.current, dinerRef.current, gasEatRef.current, policeRef.current, prisonRef.current, hospitalRef.current, fireRef.current, groceryRef.current, pharmacyRef.current, carLotRef.current, mallRef.current, motelRef.current, hotelRef.current, barRef.current, clubRef.current, airportRef.current, schoolRef.current, collegeRef.current, stadiumRef.current, funParkRef.current, libraryRef.current, dollarRef.current, bankRef.current];
          let sig = 0; for (const l of placedLists) sig += l.length * 131 + (l[0] ? Math.round(l[0].x) : 0);
          if ((inAnyBuilding as any)._sig !== sig) {
            (inAnyBuilding as any)._sig = sig;
            const grid = new Map<string, any[]>();
            for (const list of placedLists) for (const g of list) {
              const k = Math.floor(g.x / 32) + ',' + Math.floor(g.y / 32);
              const arr = grid.get(k); if (arr) arr.push(g); else grid.set(k, [g]);
            }
            (inAnyBuilding as any)._grid = grid;
          }
          const gx0 = Math.floor(x / 32), gy0 = Math.floor(y / 32);
          for (let gx = gx0 - 1; gx <= gx0 + 1; gx++) for (let gy = gy0 - 1; gy <= gy0 + 1; gy++) {
            const cell = (inAnyBuilding as any)._grid.get(gx + ',' + gy);
            if (cell) for (const g of cell) if (Math.abs(g.x - x) < 10.2 && g.y - y < 10.2 && g.y - y > -8.6) return true; // v494 tight to visible building front
          }
          return false;
        };
        const rawInWater = (x: number, y: number) => terrainRef.current.some((tt) => ['water','river','lake','pond','ocean'].includes(tt.kind) && inPolyBoxed(tt, x, y));
        const inWater = (x: number, y: number) => {
          if (!rawInWater(x, y)) return false; // v496: land is the common case, no road scan
          const nearRoad = roadsRef.current.some((line) => {
            for (let i = 0; i < line.length - 1; i++) {
              const [x1, y1] = line[i]; const [x2, y2] = line[i + 1];
              const dx = x2 - x1; const dy = y2 - y1; const len2 = dx * dx + dy * dy || 1;
              const tt = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
              if (Math.hypot(x - (x1 + dx * tt), y - (y1 + dy * tt)) < 19) return true; // v497 street+curb+sidewalk (17m bed) always walkable, even where a water polygon laps the road
            }
            return false;
          });
          return !nearRoad; // bridge over water is fine
        };
        // v452 AIR VEHICLE SURFACES: a helicopter lands ON things --
        // house roofs, building roofs (real OSM height), vehicle roofs --
        // never under/inside them. surfaceAt = highest solid top at x,y.
        const vehicleRoofH = (kindIn: string) => { const kind = kindIn || ''; return (
          kind === 'cargoship' ? 6.5 : kind === 'tugboat' ? 4.6 : kind === 'yacht' ? 3.8 : kind === 'sailboat' ? 3.2
          : (kind === 'citybus' || kind === 'schoolbus' || kind === 'semi' || kind === 'boxtruck' || kind === 'rv' || kind === 'garbagetruck' || kind === 'cementmixer' || kind === 'hazmattruck' || kind === 'swattruck' || kind === 'armoredtruck' || kind === 'firetruck') ? 3.9
          : (kind === 'tank' || kind === 'missilelauncher' || kind === 'apc' || kind === 'bulldozer' || kind === 'excavator' || kind === 'wheelloader' || kind === 'monstertruck' || kind === 'mudtruck' || kind === 'buckettruck' || kind === 'cranetruck') ? 3.4
          : (kind.includes('van') || kind.includes('suv') || kind === 'humvee' || kind === 'militarytruck' || kind === 'militaryambulance' || kind === 'pickupdually' || kind === 'offroadtruck' || kind === 'bajatruck') ? 2.7
          : (kind.includes('motorcycle') || kind === 'chopper' || kind === 'sportbike' || kind === 'dirtbike' || kind === 'scooter' || kind === 'moped' || kind === 'bicycle' || kind === 'touringbicycle' || kind === 'atv') ? 1.6
          : 2.25); }; // cars + everything else
        const surfaceAt = (x: number, y: number, ignore?: any): { h: number; kind: string; veh: any } => {
          let best: { h: number; kind: string; veh: any } = { h: 0, kind: 'ground', veh: null };
          if (houseRectAt(x, y, -0.4)) best = { h: 7, kind: 'house', veh: null }; // house roof
          // v498: no invisible footprint roofs either -- erased map
          // buildings are not a floor/wall for aircraft.
          for (const list of [gasRef.current, whackRef.current, burgerRef.current, tacoRef.current, dizzyRef.current, pizzaRef.current, cfkRef.current, dinerRef.current, gasEatRef.current, policeRef.current, prisonRef.current, hospitalRef.current, fireRef.current, groceryRef.current, pharmacyRef.current, carLotRef.current, mallRef.current, motelRef.current, hotelRef.current, barRef.current, clubRef.current, airportRef.current, schoolRef.current, collegeRef.current, stadiumRef.current, funParkRef.current, libraryRef.current, dollarRef.current, bankRef.current]) {
            for (const g of list) if (Math.hypot(g.x - x, g.y - y) < 10.5 && 8.5 > best.h) best = { h: 8.5, kind: 'building', veh: null }; // placed building roof
          }
          const vehs: any[] = [...allVehicles(), ...(copCarsRef.current as any[])];
          for (const v of vehs) {
            if (v === ignore) continue;
            const dx = x - v.x, dy = y - v.y;
            if (Math.abs(dx) > 11 || Math.abs(dy) > 11) continue;
            const ca = Math.cos(v.angle || 0), sa = Math.sin(v.angle || 0);
            const fwd = dx * ca + dy * sa, lat = -dx * sa + dy * ca;
            const isHeliV = v.kind === 'policehelicopter' || v.kind === 'newshelicopter' || v.kind === 'medicalhelicopter' || v.kind === 'militaryhelicopter' || v.kind === 'tourhelicopter' || v.kind === 'cargohelicopter';
            const halfL = v.kind === 'biplane' ? 6.8 : v.kind === 'glider' ? 6.2 : v.kind === 'cropduster' ? 6.8 : v.kind === 'fighterjet' ? 7.2 : v.kind === 'cargoplane' ? 8.0 : v.kind === 'jet' ? 6.4 : v.kind === 'smallplane' || v.kind === 'seaplane' ? 5.0 : isHeliV ? 5.6 : v.kind === 'cargoship' ? 7.3 : (v.kind === 'citybus' || v.kind === 'schoolbus' || v.kind === 'semi') ? 5.6 : 3.1;
            const halfW = v.kind === 'biplane' ? 7.8 : v.kind === 'glider' ? 9.5 : v.kind === 'cropduster' ? 7.2 : v.kind === 'fighterjet' ? 6.4 : v.kind === 'cargoplane' ? 7.8 : v.kind === 'jet' ? 6.2 : v.kind === 'smallplane' || v.kind === 'seaplane' ? 5.5 : isHeliV ? 2.6 : 1.55;
            if (Math.abs(fwd) <= halfL && Math.abs(lat) <= halfW) {
              const vh = (v.alt || 0) + (v.kind === 'biplane' ? 3.4 : v.kind === 'glider' ? 3.0 : v.kind === 'cropduster' ? 3.2 : v.kind === 'fighterjet' ? 3.4 : v.kind === 'cargoplane' ? 4.2 : v.kind === 'jet' ? 3.1 : v.kind === 'smallplane' || v.kind === 'seaplane' ? 2.6 : isHeliV ? 3.2 : vehicleRoofH(v.kind)); // roof of a landed heli counts too
              if (vh > best.h) best = { h: vh, kind: 'vehicle', veh: v };
            }
          }
          return best;
        };
        if (car.driving) {
          const aiming = inputRef.current.square; // v495 L1 shoot in vehicle, right stick aims, left stick still steers
          let gas = -iy; // keyboard/joystick W-S
          if (inputRef.current.cross) gas = 1; // GTA5 R2 = gas
          if (inputRef.current.circle) gas = -1; // GTA5 L2 = brake/reverse
          const handbrake = inputRef.current.handbrake; // GTA5 X = handbrake
          const brake = inputRef.current.circle || handbrake || doorAge(car) < 1400;
          const steer = ix; // v495 steering stays live while L1 shooting (right stick aims)
          if (car.kind === 'policehelicopter' || car.kind === 'newshelicopter' || car.kind === 'medicalhelicopter' || car.kind === 'militaryhelicopter' || car.kind === 'tourhelicopter' || car.kind === 'cargohelicopter' || car.kind === 'smallplane' || car.kind === 'seaplane' || car.kind === 'jet' || car.kind === 'cargoplane' || car.kind === 'fighterjet' || car.kind === 'cropduster' || car.kind === 'glider' || car.kind === 'biplane') {
            // v447-v452 HELICOPTER flight: R1 up / L1 down (Shift/Ctrl),
            // stick/WASD flies + turns, Circle brakes to a hover.
            // v452: lands ON ground / house + building roofs / vehicle
            // roofs, never under them. Flying into a house or vehicle
            // below its roof at speed = crash + explode. Slow bump =
            // blocked + damage. Fast touchdown = crash + explode.
            car.alt = car.alt || 0; car.vs = car.vs || 0;
            const liftIn = Math.max(-1, Math.min(1,
              (inputRef.current.cross ? 1 : 0) // GTA5 R2 up/throttle
              - (inputRef.current.circle ? 1 : 0))); // GTA5 L2 down/brake
            const surfHere = surfaceAt(car.x, car.y, car);
            car.surfaceAlt = surfHere.h;
            const clearance = car.alt - surfHere.h;
            const airborne = clearance > 0.6;
            const crashExplode = (hitSurf: { h: number; kind: string; veh: any }, restAlt: number) => {
              const nowC = performance.now();
              car.health = -999; car.onFire = true; car.fireAt = nowC; car.explodedAt = nowC;
              car.alt = restAlt; car.surfaceAlt = restAlt; car.speed = 0; car.vs = 0;
              weaponRef.current.blasts.push({ x: car.x, y: car.y, at: nowC }); // fireball + debris
              if (hitSurf.veh && !hitSurf.veh.explodedAt) { hitSurf.veh.health = -999; hitSurf.veh.onFire = true; hitSurf.veh.fireAt = nowC; hitSurf.veh.explodedAt = nowC; weaponRef.current.blasts.push({ x: hitSurf.veh.x, y: hitSurf.veh.y, at: nowC }); }
              const pl = playerRef.current;
              if (pl.deadUntil <= nowC && pl.protectUntil <= nowC) {
                let dmg = 30; const absorbed = Math.min(pl.armor, dmg); pl.armor -= absorbed; dmg -= absorbed;
                pl.hp = Math.max(0, pl.hp - dmg); pl.hitAt = nowC;
                if (pl.hp <= 0) pl.deadUntil = nowC + 2500;
              }
              weaponRef.current.msg = pl.hp <= 0 ? 'WASTED' : 'CRASH!';
              weaponRef.current.msgUntil = nowC + 2500;
              reportCrime('player', hero.x, hero.y, 'crash');
            };
            const isPlane = car.kind === 'smallplane' || car.kind === 'seaplane' || car.kind === 'jet' || car.kind === 'cargoplane' || car.kind === 'fighterjet' || car.kind === 'cropduster' || car.kind === 'glider' || car.kind === 'biplane'; const isSeaplane = car.kind === 'seaplane'; const isJet = car.kind === 'jet'; const isCargoPlane = car.kind === 'cargoplane'; const isFighter = car.kind === 'fighterjet'; const isCrop = car.kind === 'cropduster'; const isGlider = car.kind === 'glider'; const isBiplane = car.kind === 'biplane'; // v455-v461 planes; v462 biplane slow, nimble, last plane
            let targetVs = liftIn * 9;
            if (isPlane && !airborne && Math.abs(car.speed) < (isBiplane ? 15 : isGlider ? 12 : isCrop ? 14 : isFighter ? 28 : isJet ? 24 : isCargoPlane ? 22 : isSeaplane ? 15 : 17) && targetVs > 0) { targetVs = 0; if (performance.now() - (car.needSpeedAt || 0) > 1600) { car.needSpeedAt = performance.now(); weaponRef.current.msg = 'NEED SPEED · PUSH FORWARD'; weaponRef.current.msgUntil = performance.now() + 1400; } }
            if (isPlane && airborne && Math.abs(car.speed) < (isBiplane ? 13 : isGlider ? 10 : isCrop ? 12 : isFighter ? 24 : isJet ? 20 : isCargoPlane ? 18 : isSeaplane ? 13 : 15)) { targetVs = Math.min(targetVs, -4); if (performance.now() - (car.stallAt || 0) > 1600) { car.stallAt = performance.now(); weaponRef.current.msg = 'STALL!'; weaponRef.current.msgUntil = performance.now() + 1200; } }
            if (isGlider && airborne) targetVs = targetVs > 0 ? targetVs * 0.55 : Math.min(targetVs, -1.2); // v461 no engine: gentle sink, R1 rides a thermal up slower
            car.vs += (targetVs - car.vs) * Math.min(1, dt * 2.2);
            // gentle flare in the last metres so a held L1 settles on
            // the surface instead of slamming it (fast forward speed
            // at touchdown still crashes, below)
            if (car.vs < 0 && clearance < 6) car.vs = Math.max(car.vs, -(1.4 + clearance * 0.85));
            let newAlt = Math.max(0, Math.min(55, car.alt + car.vs * dt));
            const fwdIn = isPlane ? Math.max(-iy, liftIn > 0 && !airborne ? 1 : 0) : airborne || liftIn > 0 ? -iy : 0; // v455 plane rolls on ground to take off; heli landed: no taxi
            if (brake) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 26 * dt);
            else car.speed += fwdIn * (isBiplane ? 20 : isGlider ? (airborne ? 2 : 11) : isCrop ? 19 : isFighter ? 34 : isJet ? 27 : isCargoPlane ? 18 : isSeaplane ? 20 : isPlane ? 22 : car.kind === 'newshelicopter' ? 24 : car.kind === 'medicalhelicopter' ? 23 : car.kind === 'militaryhelicopter' ? 21 : car.kind === 'tourhelicopter' ? 20 : car.kind === 'cargohelicopter' ? 19 : 22) * dt;
            car.speed -= car.speed * (isPlane ? (airborne ? (isGlider ? 0.08 : 0.18) : isSeaplane && inWater(car.x, car.y) ? 0.42 : 0.55) : airborne ? 0.55 : 2.2) * dt; // v456 floats drag on water
            car.speed = Math.max(isPlane ? -6 : -14, Math.min(isBiplane ? 56 : isGlider ? 48 : isCrop ? 52 : isFighter ? 92 : isJet ? 78 : isCargoPlane ? 66 : isSeaplane ? 58 : isPlane ? 62 : car.kind === 'newshelicopter' ? 58 : car.kind === 'medicalhelicopter' ? 57 : car.kind === 'militaryhelicopter' ? 54 : car.kind === 'tourhelicopter' ? 55 : car.kind === 'cargohelicopter' ? 52 : 56, car.speed));
            if (airborne) car.angle -= steer * (isBiplane ? 0.95 : isGlider ? 0.9 : isCrop ? 0.85 : isFighter ? 0.65 : isJet ? 0.55 : isCargoPlane ? 0.45 : isPlane ? 0.75 : 1.05) * dt * (car.speed < -1 ? -1 : 1);
            else if (isPlane && Math.abs(car.speed) > 0.5) car.angle -= steer * (0.25 + Math.min(1, Math.abs(car.speed) / 20) * 0.75) * dt * (car.speed < 0 ? -1 : 1); // v455 taxi steering
            const hnx = car.x + Math.cos(car.angle) * car.speed * dt;
            const hny = car.y + Math.sin(car.angle) * car.speed * dt;
            let crashed = false;
            if (airborne || Math.abs(car.speed) > 0.5) {
              // sample the nose + center at the next spot: anything
              // taller than the heli there is a wall, not a floor
              const noseX = hnx + Math.cos(car.angle) * Math.sign(car.speed || 1) * 4.2;
              const noseY = hny + Math.sin(car.angle) * Math.sign(car.speed || 1) * 4.2;
              const surfNext = surfaceAt(hnx, hny, car);
              const surfNose = surfaceAt(noseX, noseY, car);
              const wall = surfNose.h > surfNext.h ? surfNose : surfNext;
              if (wall.h > car.alt + 0.35 && wall.h > surfHere.h + 0.35) {
                if (Math.abs(car.speed) > 7) { crashExplode(wall, surfHere.h); crashed = true; } // ran into it: crash + explode, wreck drops to the surface it was over
                else { // slow bump: blocked, never goes under/inside; damage only on a real impact, not pushing against it
                  const impact = Math.abs(car.speed); car.speed = 0;
                  if (impact > 3 && performance.now() - (car.bumpAt || 0) > 700) { car.bumpAt = performance.now(); car.health = (car.health ?? 200) - 18; weaponRef.current.msg = 'BUMP!'; weaponRef.current.msgUntil = performance.now() + 1400; if (car.health <= 0 && !car.onFire) { car.onFire = true; car.fireAt = performance.now(); } }
                }
              } else { car.x = hnx; car.y = hny; }
            }
            if (!crashed) {
              const surfNow = surfaceAt(car.x, car.y, car);
              car.surfaceAlt = surfNow.h;
              const overWater = inWater(car.x, car.y) && surfNow.kind === 'ground';
              if (overWater && !isSeaplane && newAlt < 3.4 && car.vs < 0) { newAlt = Math.max(newAlt, 3.4); car.vs = Math.max(car.vs, 0); } // no landing on water (seaplane floats land on it)
              else if (newAlt <= surfNow.h) {
                // touchdown ON the surface (ground / roof / vehicle)
                if (Math.abs(car.speed) > 15 && surfNow.kind !== 'ground') { car.alt = surfNow.h; crashExplode(surfNow, surfNow.h); crashed = true; }
                else {
                  if (clearance > 0.6 && Math.abs(car.speed) <= 15 && (surfNow.h > 0 || (isSeaplane && overWater))) { weaponRef.current.msg = isSeaplane && overWater && surfNow.h === 0 ? 'LANDED ON WATER' : surfNow.kind === 'vehicle' ? 'LANDED ON VEHICLE' : 'LANDED ON ROOF'; weaponRef.current.msgUntil = performance.now() + 2000; }
                  newAlt = surfNow.h; car.vs = Math.max(car.vs, 0);
                  if (surfNow.kind !== 'ground' && Math.abs(car.speed) > 6) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 30 * dt); // skid out on a roof/vehicle (not ground roll)
                }
              }
              if (!crashed) car.alt = newAlt;
            }
            if (car.alt > 8 && !car.flewHigh) { car.flewHigh = true; bumpStat('heliFlights', 1); }
            if (car.alt - (car.surfaceAlt || 0) < 1) car.flewHigh = false;
            hero.x = car.x; hero.y = car.y; hero.alt = car.alt; hero.supportAlt = car.surfaceAlt || 0;
            viewRef.current.cx = car.x; viewRef.current.cy = car.y;
            hero.moving = false;
          } else {
          const isCart = car.kind === 'golfcart' || car.kind === 'forklift'; // v304 golf cart / v308 forklift: slow, nimble, low
          const isFork = car.kind === 'forklift'; // v308 forklift slowest, forks forward
          const isMail = car.kind === 'mailtruck' || car.kind === 'deliverytruck' || car.kind === 'foodtruck'; // v321/v322/v326 mail + delivery + food step vans
          const isVan = isMail || car.kind === 'threerowsuv' || car.kind === 'policesuv' || car.kind === 'firechiefsuv' || car.kind === 'fullsizesuv' || car.kind === 'limousine' || car.kind === 'hearse' || car.kind === 'cargovan' || car.kind === 'passengervan' || car.kind === 'conversionvan' || car.kind === 'icecream' || car.kind === 'newsvan'; // v288/v289/v291/v292: cargo + passenger + conversion + ice cream vans
          const isSemi = car.kind === 'semi'; // v287: semi slowest/heaviest, wide turns
          const isFlat = isSemi || car.kind === 'citybus' || car.kind === 'schoolbus' || car.kind === 'armoredtruck' || car.kind === 'buckettruck' || car.kind === 'streetsweeper' || car.kind === 'garbagetruck' || car.kind === 'rv' || car.kind === 'flatbed' || car.kind === 'towtruck' || car.kind === 'dumptruck' || car.kind === 'boxtruck' || car.kind === 'militarytruck'; // v283-v286/v328 military heavy: flatbed + tow + dump + box truck, heaviest, slowest
          const isLux = car.kind === 'luxurysuv'; // v314 luxury SUV: faster than other SUVs
          const isLuxSedan = car.kind === 'luxurysedan'; // v332 luxury sedan: fast sedan
          const isSportSedan = car.kind === 'sportsedan'; // v333 sport sedan: fastest sedan
          const isEV = car.kind === 'electricsuv'; // v318 electric SUV: quick/quiet, instant torque
          const isEVSedan = car.kind === 'electricsedan'; // v334 electric sedan: quick, instant torque
          const isConvertible = car.kind === 'convertible'; // v337 convertible: fast open-top
          const isCoupe = car.kind === 'coupe'; // v340 coupe: fast 2-door
          const isMuscle = car.kind === 'musclecar'; // v342 muscle: fastest, heavy steering
          const isSports = car.kind === 'sportscar'; // v343 sports car: fastest handling
          const isSuper = car.kind === 'supercar'; // v344 supercar: fastest top speed
          const isHyper = car.kind === 'hypercar'; // v465 hypercar: fastest car, long tail + dorsal fin
          const isRoadsterSuper = car.kind === 'roadstersupercar'; // v467 roadster supercar: open top, twin humps, occupants visible
          const isTrackSuper = car.kind === 'tracksupercar'; // v468 track supercar: GT wing, splitter, roof scoop, closed cabin
          const isElectricHyper = car.kind === 'electrichypercar'; // v469 electric hypercar: light bars, aero wheels, no exhaust, instant torque
          const isV12Super = car.kind === 'v12supercar'; // v470 V12 supercar: Y lights, glass V12 engine cover, side intakes, quad exhaust
          const isTwinTurbo = car.kind === 'twinturbosupercar'; // v471 twin-turbo supercar: twin lights, hood ducts, two turbo snails
          const isCarbonSuper = car.kind === 'carbonsupercar'; // v472 carbon supercar: exposed weave, accent stripe, ducktail
          const isWingSuper = car.kind === 'wingsupercar'; // v473 wing supercar: huge swan-neck wing, front wing, shark fin
          const isLowrider = car.kind === 'lowrider'; // v345 lowrider: slow smooth cruise
          const isClassic = car.kind === 'classiccar'; // v346 classic: slow-medium 50s cruise
          const isHotRod = car.kind === 'hotrod'; // v347 hot rod: fast accel, heavy steering
          const isHumvee = car.kind === 'humvee'; // v348 humvee: medium, tough, heavy steering
          const isJeep = car.kind === 'militaryjeep'; // v349 military jeep: nimble medium, quick steering
          const isAPC = car.kind === 'apc'; // v350 APC: slow, tough, heavy steering
          const isTank = car.kind === 'tank'; // v351 tank: slowest, toughest, turns in place
          const isMilAmb = car.kind === 'militaryambulance'; // v353 military ambulance: medium slow, tough
          const isMissile = car.kind === 'missilelauncher';
          const isBike = car.kind === 'militarymotorcycle' || car.kind === 'policemotorcycle' || car.kind === 'cruisermotorcycle' || car.kind === 'trike' ||  car.kind === 'chopper' || car.kind === 'sportbike' || car.kind === 'dirtbike' || car.kind === 'scooter' || car.kind === 'moped' || car.kind === 'touringbicycle' || car.kind === 'bicycle'; // v404 lean incl touring bicycle (+scooter/moped fix) // v400 lean incl sport/dirt
          const isCruiser = car.kind === 'cruisermotorcycle'; const isTrike = car.kind === 'trike'; const isChopper = car.kind === 'chopper'; const isSportBike = car.kind === 'sportbike'; const isDirtBike = car.kind === 'dirtbike'; const isScooter = car.kind === 'scooter'; const isMoped = car.kind === 'moped'; const isTouring = car.kind === 'touringbicycle'; const isBicycle = car.kind === 'bicycle'; const isAtv = car.kind === 'atv'; const isUtv = car.kind === 'sidebyside'; const isBuggy = car.kind === 'dunebuggy'; const isOffTruck = car.kind === 'offroadtruck'; const isCrawler = car.kind === 'rockcrawler'; const isMonster = car.kind === 'monstertruck'; const isBaja = car.kind === 'bajatruck'; const isRowboat = car.kind === 'rowboat'; const isFishing = car.kind === 'fishingboat'; const isSpeedboat = car.kind === 'speedboat'; const isPontoon = car.kind === 'pontoon'; const isYacht = car.kind === 'yacht'; const isSail = car.kind === 'sailboat'; const isTug = car.kind === 'tugboat'; const isCargo = car.kind === 'cargoship'; const isBoat = isRowboat || isFishing || isSpeedboat || isPontoon || isYacht || isSail || isTug || isCargo; const isMuscleWagon = car.kind === 'musclewagon'; const isSleeper = car.kind === 'sleepersedan'; const isGasser = car.kind === 'gasser'; const isProStreet = car.kind === 'prostreet'; const isStreetMachine = car.kind === 'streetmachine'; const isHemi = car.kind === 'hemicoupe'; const isBigBlock = car.kind === 'bigblockcoupe'; const isPony = car.kind === 'ponycar'; const isMud = car.kind === 'mudtruck'; // v414 PONY CAR compact long hood short deck // v413 MUD TRUCK tractor tires mud, last off-road // v412 BAJA TRUCK long travel light bar fast // v411 MONSTER TRUCK giant tires flatten // v410 ROCK CRAWLER tube frame huge tires slow // v409 OFF-ROAD TRUCK lifted knobby light bar medium // v408 DUNE BUGGY open frame paddle tires fast
 // v407 SIDE-BY-SIDE UTV roll cage 2 seats medium // v406 ATV QUAD: 4 knobby wheels, racks, medium, off-road start, trike kept later // v405 plain BICYCLE: basket+swept bars+pedals, slowest, trike next // v404 touring BICYCLE: drop bars+pedals+racks+panniers, slowest, fragile // v402 moped: pedals + thin frame, slowest // v401 scooter: step-through + leg shield + small wheels, slow // v400 dirt bike: knobby + high fender + number plate, fast nimble // v399 sport bike: full fairing + upswept tail, fastest bike // v398 chopper: long forks + ape hangers, medium, heavier steering // v397 cruiser motorcycle: low seat + saddlebags, medium, cycles start // v356/v368 motorcycles: fast, nimble, lean in turns
          const isPoliceBike = car.kind === 'policemotorcycle'; // v368 police motorcycle: quicker pursuit bike, pods flash
          const isMixer = car.kind === 'cementmixer'; // v357 cement mixer: slow, tough, drum rotates
          const isCrane = car.kind === 'cranetruck'; // v359 crane truck: slow, tough, heavy steering
          const isDozer = car.kind === 'bulldozer'; // v360 bulldozer: very slow, tough, tracks turn in place
          const isExcavator = car.kind === 'excavator'; // v361 excavator: very slow, tough, tracks turn in place
          const isLoader = car.kind === 'wheelloader'; // v362 wheel loader: slow, tough, articulated steering feel
          const isRoller = car.kind === 'steamroller'; // v363 steamroller: very slow, tough, heavy steering
          const isBackhoe = car.kind === 'backhoe'; // v365 backhoe: slow tractor, front bucket + rear digger
          const isTele = car.kind === 'telehandler'; // v366 telehandler: slow, boom + forks, last industrial (skid steer skipped)
          const isSwat = car.kind === 'swattruck'; // v367 SWAT truck: tough medium, light bar flashes
          const isChief = car.kind === 'firechiefsuv'; // v369 fire chief SUV: fast command SUV, light bar flashes (K-9 skipped)
          const isHazmat = car.kind === 'hazmattruck'; // v370 hazmat truck: slow tough box, light bar flashes (ladder skipped)
          const isCoroner = car.kind === 'coronervan'; // v371 coroner van: medium plain van, small light bar flashes (emergency done)
          const isHardtop = car.kind === 'hardtopcoupe'; // v372 hardtop coupe: fast formal pillarless
          const isFastback = car.kind === 'fastbackcoupe'; // v373 fastback coupe: fast, sloping roof + louvers
          const isTtop = car.kind === 'ttopcoupe'; // v374 T-top coupe: fast, center bar + glass panels
          const isLiftback = car.kind === 'liftbackcoupe'; // v375 liftback coupe: fast, sloping hatch glass, short tail
          const isGT = car.kind === 'grandtourer'; // v376 grand tourer: very fast smooth, long hood luxury
          const isBrake = car.kind === 'shootingbrake'; // v377 shooting brake: fast 2-door wagon roof
          const is2Door = car.kind === 'twodoorsedan'; // v378 2-door sedan: medium upright formal, trunk deck
          const isUte = car.kind === 'utecoupe'; // v379 ute coupe: fast car front + pickup bed, coupe list done
          const isRacer = car.kind === 'streetracer'; // v380 street racer tuner: very fast, body kit + GT wing + neon
          const isDrift = car.kind === 'driftcar'; // v381 drift car tuner: angle kit + hydro handbrake, slides in turns
          const isDrag = car.kind === 'dragcar'; // v382 drag car tuner: huge slicks + blower + parachute + wheelie bars, fastest accel, poor steering
          const isRally = car.kind === 'rallycar'; // v383 rally car tuner: light pod + roof scoop + mud flaps, fast, grippy steering
          const isStance = car.kind === 'stancecar'; // v385 stance tuner: slammed, camber, deep dish, slow smooth cruise
          const isWidebody = car.kind === 'widebodycar'; // v386 widebody tuner: bolted flares + wide tires, very fast
          const isTurbo = car.kind === 'turbocoupe'; // v387 turbo coupe tuner: intercooler + hood scoop + TURBO badge, very fast, tuners done
          const isRoadster = car.kind === 'classicroadster'; // v388 classic roadster sports classic: open top + wire wheels, medium
          const isClassicGT = car.kind === 'classicgt'; // v389 classic GT sports classic: long hood + fastback roof + wire wheels, fast
          const isClassicRace = car.kind === 'classicracecar'; // v390 classic race car sports classic: open cockpit + stripes + roundel, fast
          const isMuscleRoadster = car.kind === 'classicmuscleroadster'; // v394 classic muscle roadster: open top + V8 scoop + wide rear tires, fast
          const isPreWar = car.kind === 'prewarroadster'; // v395 pre-war roadster: 1930s mafia boat-tail open, long hood, slow
          const isClassicRally = car.kind === 'classicrallycar'; // v396 classic rally car: 70s boxy coupe, quad lamps + mudflaps + livery, fast, sports classics done
          const isVintageConv = car.kind === 'vintageconvertible'; // v393 vintage convertible: 1930s mafia open top, folded top + side spares, slow
          const isVintage = car.kind === 'vintagecoupe'; // v392 vintage coupe redo: 1930s mafia car, slow
          car.lean = ((car.lean || 0) + ((isBike ? (isTrike ? 0.25 : 1) * steer * Math.max(-1, Math.min(1, car.speed / 30)) : 0) - (car.lean || 0)) * Math.min(1, dt * 6)); // v356 lean follows steering at speed // v354/v355 missile launcher: slow, tough, fires arcing missiles at R3 target
          const isMini = isEV || isLux || car.kind === 'offroadsuv' || car.kind === 'minivan' || car.kind === 'crossover' || car.kind === 'compactsuv' || car.kind === 'midsizesuv'; // v312 mid-size SUV: pickup/minivan-class driving, a touch heavier than compact // v290: mini van faster/lighter than passenger van (pickup stats)
          const isPickup = isFlat || isVan || isMini || car.kind === 'pickup' || car.kind === 'pickuplong' || car.kind === 'pickupdually'; // v280-v283: bigger, a bit slower than the sedan
          const isLong = isFlat || car.kind === 'pickuplong' || car.kind === 'pickupdually'; // v281-v283: long bed + dually + flatbed, heavier than short bed
          // v508 CAR STUCK (his order): L2 brakes while rolling
          // forward, then KEEPS holding = reverse (GTA5). Before,
          // brake swallowed L2 forever, so on controller/touch he
          // could never back up -- nose against anything = stuck.
          const l2Reverse = inputRef.current.circle && !handbrake && doorAge(car) >= 1400 && car.speed <= 0.5;
          if (brake && !l2Reverse) car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), (isCargo ? 10 : isTug ? 18 : isSail ? 12 : isYacht ? 16 : isPontoon ? 12 : isSpeedboat ? 22 : isFishing ? 14 : isRowboat ? 6 : isWingSuper ? 38 : isCarbonSuper ? 38 : isTwinTurbo ? 37 : isV12Super ? 37 : isElectricHyper ? 36 : isTrackSuper ? 38 : isMuscleWagon ? 33 : isSleeper ? 35 : isGasser ? 32 : isProStreet ? 36 : isStreetMachine ? 33 : isHemi ? 35 : isBigBlock ? 34 : isPony ? 34 : isMud ? 30 : isBaja ? 36 : isMonster ? 32 : isCrawler ? 30 : isOffTruck ? 33 : isBuggy ? 36 : isUtv ? 35 : isAtv ? 34 : isBicycle ? 20 : isTouring ? 22 : isMoped ? 25 : isScooter ? 28 : isDirtBike ? 36 : isSportBike ? 39 : isChopper ? 32 : isTrike ? 32 : isCruiser ? 34 : isClassicRally ? 34 : isPreWar ? 27 : isMuscleRoadster ? 33 : isVintageConv ? 28 : isVintage ? 29 : isClassicRace ? 34 : isClassicGT ? 33 : isRoadster ? 31 : isTurbo ? 36 : isWidebody ? 36 : isStance ? 30 : isRally ? 35 : isDrag ? 30 : isDrift ? 35 : isRacer ? 36 : isUte ? 34 : is2Door ? 32 : isBrake ? 35 : isGT ? 36 : isLiftback ? 35 : isTtop ? 34 : isFastback ? 34 : isHardtop ? 33 : isCoroner ? 30 : isHazmat ? 26 : isChief ? 32 : isSwat ? 28 : isTele ? 26 : isBackhoe ? 26 : isRoller ? 24 : isLoader ? 26 : isExcavator ? 24 : isDozer ? 24 : isCrane ? 26 : isMixer ? 26 : isBike ? 38 : isMissile ? 26 : isMilAmb ? 28 : isTank ? 24 : isAPC ? 26 : isJeep ? 33 : isHumvee ? 30 : isHotRod ? 32 : isClassic ? 30 : isLowrider ? 28 : isCart ? 24 : isSemi ? 22 : isFlat ? 26 : isVan ? 28 : isLong ? 28 : isPickup ? 30 : 34) * dt);
          else car.speed += gas * (isCargo ? 8 : isTug ? 16 : isSail ? 10 : isYacht ? 14 : isPontoon ? 9 : isSpeedboat ? 24 : isFishing ? 13 : isRowboat ? 5 : isMuscleWagon ? 35 : isSleeper ? 39 : isGasser ? 40 : isProStreet ? 42 : isStreetMachine ? 37 : isHemi ? 38 : isBigBlock ? 36 : isPony ? 33 : isMud ? 24 : isBaja ? 38 : isMonster ? 26 : isCrawler ? 20 : isOffTruck ? 28 : isBuggy ? 36 : isUtv ? 32 : isAtv ? 30 : isBicycle ? 10 : isTouring ? 11 : isMoped ? 14 : isScooter ? 18 : isDirtBike ? 36 : isSportBike ? 40 : isChopper ? 27 : isTrike ? 25 : isCruiser ? 28 : isClassicRally ? 33 : isPreWar ? 18 : isMuscleRoadster ? 36 : isVintageConv ? 19 : isVintage ? 20 : isClassicRace ? 34 : isClassicGT ? 31 : isRoadster ? 26 : isTurbo ? 39 : isWidebody ? 37 : isStance ? 20 : isRally ? 36 : isDrag ? 46 : isDrift ? 37 : isRacer ? 38 : isUte ? 34 : is2Door ? 27 : isBrake ? 34 : isGT ? 35 : isLiftback ? 34 : isTtop ? 33 : isFastback ? 34 : isHardtop ? 30 : isCoroner ? 20 : isHazmat ? 14 : isChief ? 30 : isSwat ? 18 : isTele ? 14 : isBackhoe ? 14 : isRoller ? 9 : isLoader ? 13 : isExcavator ? 10 : isDozer ? 11 : isCrane ? 14 : isMixer ? 15 : isBike ? (isPoliceBike ? 37 : 34) : isMissile ? 15 : isMilAmb ? 18 : isTank ? 13 : isAPC ? 16 : isJeep ? 27 : isHumvee ? 23 : isHotRod ? 38 : isClassic ? 22 : isLowrider ? 20 : isWingSuper ? 43 : isCarbonSuper ? 44 : isTwinTurbo ? 45 : isV12Super ? 43 : isElectricHyper ? 46 : isHyper ? 44 : isTrackSuper ? 43 : isRoadsterSuper ? 42 : isSuper ? 40 : isSports ? 36 : isMuscle ? 34 : isSportSedan ? 34 : isCoupe ? 32 : isConvertible ? 31 : isEVSedan ? 32 : isLuxSedan ? 29 : isEV ? 27 : isCart ? 13 : isSemi ? 11 : isFlat ? 16 : isVan ? 18 : isLong ? 19 : isPickup ? 21 : 26) * dt;
          car.speed -= car.speed * (isBoat ? 0.35 : 0.9) * dt; // v422 rowboat glides
          if (Math.abs(gas) < 0.1) car.speed -= car.speed * (isBoat ? 0.5 : 1.6) * dt;
          car.speed = Math.max(isCargo ? -5 : isTug ? -7 : isSail ? -4 : isYacht ? -6 : isPontoon ? -5 : isSpeedboat ? -8 : isFishing ? -6 : isRowboat ? -3 : isMuscleWagon ? -14 : isSleeper ? -14 : isGasser ? -12 : isProStreet ? -13 : isStreetMachine ? -14 : isHemi ? -15 : isBigBlock ? -14 : isPony ? -14 : isMud ? -11 : isBaja ? -14 : isMonster ? -12 : isCrawler ? -10 : isOffTruck ? -12 : isBuggy ? -13 : isUtv ? -12 : isAtv ? -11 : isBicycle ? -5 : isTouring ? -6 : isMoped ? -8 : isScooter ? -9 : isDirtBike ? -11 : isSportBike ? -11 : isChopper ? -11 : isTrike ? -10 : isCruiser ? -11 : isClassicRally ? -15 : isPreWar ? -11 : isMuscleRoadster ? -15 : isVintageConv ? -11 : isVintage ? -11 : isClassicRace ? -15 : isClassicGT ? -14 : isRoadster ? -13 : isTurbo ? -16 : isWidebody ? -16 : isStance ? -12 : isRally ? -16 : isDrag ? -12 : isDrift ? -16 : isRacer ? -17 : isUte ? -16 : is2Door ? -14 : isBrake ? -16 : isGT ? -16 : isLiftback ? -16 : isTtop ? -16 : isFastback ? -16 : isHardtop ? -15 : isCoroner ? -12 : isHazmat ? -10 : isChief ? -14 : isSwat ? -11 : isTele ? -10 : isBackhoe ? -10 : isRoller ? -7 : isLoader ? -9 : isExcavator ? -7 : isDozer ? -8 : isCrane ? -10 : isMixer ? -10 : isBike ? -11 : isMissile ? -10 : isMilAmb ? -11 : isTank ? -9 : isAPC ? -10 : isJeep ? -13 : isHumvee ? -12 : isHotRod ? -15 : isClassic ? -12 : isLowrider ? -11 : isHyper ? -18 : isWingSuper ? -17 : isCarbonSuper ? -17 : isTwinTurbo ? -17 : isV12Super ? -17 : isElectricHyper ? -17 : isTrackSuper ? -17 : isRoadsterSuper ? -17 : isSuper ? -17 : isSports ? -16 : isMuscle ? -15 : isSportSedan ? -16 : isCoupe ? -15 : isConvertible ? -15 : isEVSedan ? -15 : isLuxSedan ? -15 : isFork ? -5 : isCart ? -6 : isSemi ? -7 : isFlat ? -10 : isVan ? -11 : isLong ? -11 : isEV ? -13 : isLux ? -13 : isPickup ? -12 : -14, Math.min(isCargo ? 17 : isTug ? 20 : isSail ? 18 : isYacht ? 24 : isPontoon ? 16 : isSpeedboat ? 34 : isFishing ? 19 : isRowboat ? 7 : isMuscleWagon ? 48 : isSleeper ? 50 : isGasser ? 50 : isProStreet ? 51 : isStreetMachine ? 49 : isHemi ? 50 : isBigBlock ? 49 : isPony ? 47 : isMud ? 38 : isBaja ? 52 : isMonster ? 42 : isCrawler ? 32 : isOffTruck ? 45 : isBuggy ? 50 : isUtv ? 46 : isAtv ? 44 : isBicycle ? 22 : isTouring ? 24 : isMoped ? 28 : isScooter ? 32 : isDirtBike ? 49 : isSportBike ? 53 : isChopper ? 46 : isTrike ? 42 : isCruiser ? 44 : isClassicRally ? 47 : isPreWar ? 34 : isMuscleRoadster ? 48 : isVintageConv ? 35 : isVintage ? 36 : isClassicRace ? 48 : isClassicGT ? 46 : isRoadster ? 41 : isWidebody ? 51 : isStance ? 36 : isRally ? 49 : isDrag ? 53 : isDrift ? 50 : isRacer ? 52 : isUte ? 47 : is2Door ? 42 : isBrake ? 48 : isGT ? 50 : isLiftback ? 47 : isTtop ? 46 : isHardtop ? 45 : isCoroner ? 38 : isHazmat ? 30 : isChief ? 44 : isSwat ? 36 : isTele ? 30 : isBackhoe ? 29 : isRoller ? 21 : isLoader ? 27 : isExcavator ? 22 : isDozer ? 24 : isCrane ? 32 : isMixer ? 33 : isBike ? (isPoliceBike ? 51 : 48) : isMissile ? 33 : isMilAmb ? 36 : isTank ? 30 : isAPC ? 34 : isJeep ? 41 : isHumvee ? 38 : isHotRod ? 49 : isClassic ? 37 : isLowrider ? 35 : isHyper ? 58 : isWingSuper ? 56 : isCarbonSuper ? 57 : isTwinTurbo ? 57 : isV12Super ? 57 : isElectricHyper ? 57 : isTrackSuper ? 56 : isRoadsterSuper ? 55 : isSuper ? 54 : isSports ? 50 : isMuscle ? 48 : isSportSedan ? 47 : isCoupe ? 46 : isConvertible ? 45 : isEVSedan ? 44 : isLuxSedan ? 43 : isFork ? 13 : isCart ? 16 : isSemi ? 25 : isFlat ? 29 : isVan ? 31 : isLong ? 32 : isEV ? 38 : isLux ? 37 : isPickup ? 34 : 40, car.speed)); // v332 luxury sedan top 43, reverse -15 // v314 luxury top 37 // v304 cart top 16, reverse -6
          if (Math.abs(car.speed) > 0.4 || isBoat || isTank || isDozer || isExcavator) { // v351/v360 tracks turn in place
            car.angle -= steer * (isCargo ? 0.62 : isTug ? 0.90 : isSail ? 0.95 : isYacht ? 0.80 : isPontoon ? 0.85 : isSpeedboat ? 1.25 : isFishing ? 1.05 : isRowboat ? 1.15 : isMuscleWagon ? 1.48 : isSleeper ? 1.60 : isGasser ? 1.38 : isProStreet ? 1.42 : isStreetMachine ? 1.50 : isHemi ? 1.58 : isBigBlock ? 1.52 : isPony ? 1.68 : isMud ? 1.25 : isBaja ? 1.60 : isMonster ? 1.30 : isCrawler ? 1.35 : isOffTruck ? 1.45 : isBuggy ? 1.85 : isUtv ? 1.65 : isAtv ? 1.70 : isBicycle ? 1.85 : isTouring ? 1.80 : isMoped ? 1.85 : isScooter ? 1.90 : isDirtBike ? 2.00 : isSportBike ? 2.05 : isChopper ? 1.55 : isTrike ? 1.45 : isCruiser ? 1.75 : isClassicRally ? 1.80 : isPreWar ? 1.38 : isMuscleRoadster ? 1.58 : isVintageConv ? 1.40 : isVintage ? 1.42 : isClassicRace ? 1.70 : isClassicGT ? 1.60 : isRoadster ? 1.58 : isTurbo ? 1.78 : isWidebody ? 1.8 : isStance ? 1.35 : isRally ? 1.85 : isDrag ? 0.95 : isDrift ? 1.95 : isRacer ? 1.75 : isUte ? 1.62 : is2Door ? 1.5 : isBrake ? 1.62 : isGT ? 1.55 : isLiftback ? 1.70 : isTtop ? 1.68 : isFastback ? 1.66 : isHardtop ? 1.58 : isCoroner ? 1.25 : isHazmat ? 1.0 : isChief ? 1.45 : isSwat ? 1.15 : isTele ? 1.0 : isBackhoe ? 1.05 : isRoller ? 0.8 : isLoader ? 0.95 : isExcavator ? 0.75 : isDozer ? 0.8 : isCrane ? 0.95 : isMixer ? 1.0 : isBike ? 2.0 : isMissile ? 1.0 : isMilAmb ? 1.15 : isTank ? 0.85 : isAPC ? 1.05 : isJeep ? 1.62 : isHumvee ? 1.32 : isHotRod ? 1.45 : isClassic ? 1.42 : isLowrider ? 1.35 : isHyper ? 1.90 : isWingSuper ? 1.94 : isCarbonSuper ? 1.93 : isTwinTurbo ? 1.89 : isV12Super ? 1.87 : isElectricHyper ? 1.88 : isTrackSuper ? 1.95 : isRoadsterSuper ? 1.92 : isSuper ? 1.85 : isSports ? 1.78 : isMuscle ? 1.58 : isSportSedan ? 1.68 : isCoupe ? 1.64 : isConvertible ? 1.6 : isCart ? 1.7 : isSemi ? 0.72 : isFlat ? 1.05 : isVan ? 1.18 : isLong ? 1.2 : isPickup ? 1.3 : 1.55) * dt * ((isTank || isDozer || isExcavator) ? (Math.sign(car.speed) || 1) : Math.sign(car.speed)) * ((isTank || isDozer || isExcavator) ? Math.max(0.55, Math.min(1, Math.abs(car.speed) / 7)) : Math.min(1, Math.abs(car.speed) / 7));
          }
          // v381 drift slide: nose turns in, travel direction lags -> car slides sideways, tire smoke in draw
          const slideTarget = isDrift && Math.abs(car.speed) > 9 ? steer * 0.55 * Math.min(1, Math.abs(car.speed) / 38) * Math.sign(car.speed) : 0;
          car.slide = (car.slide || 0) + (slideTarget - (car.slide || 0)) * Math.min(1, dt * 2.6);
          if (isDrift) car.speed -= Math.abs(car.slide) * Math.abs(car.speed) * 0.12 * dt; // drift scrub
          const moveAngle = car.angle + (isDrift ? car.slide : 0);
          const nx = car.x + Math.cos(moveAngle) * car.speed * dt;
          const ny = car.y + Math.sin(moveAngle) * car.speed * dt;
          const fx = nx + Math.cos(car.angle) * ((car.kind === 'schoolbus' || car.kind === 'citybus') ? 5.8 : isFork ? 2.05 : isCart ? 2.3 : isSemi ? 3.4 : isFlat ? 4.0 : isVan ? 3.4 : isLong ? 3.6 : isPickup ? 3.1 : car.kind === 'electricsedan' ? 2.7 : car.kind === 'sportsedan' ? 2.7 : car.kind === 'luxurysedan' ? 2.75 : car.kind === 'fullsizesedan' ? 2.85 : car.kind === 'twodoorsedan' ? 2.8 : car.kind === 'grandtourer' ? 2.85 : car.kind === 'liftbackcoupe' ? 2.7 : car.kind === 'ttopcoupe' ? 2.7 : car.kind === 'fastbackcoupe' ? 2.75 : car.kind === 'hardtopcoupe' ? 2.8 : car.kind === 'coronervan' ? 3.7 : car.kind === 'hazmattruck' ? 4.9 : car.kind === 'firechiefsuv' ? 3.35 : car.kind === 'swattruck' ? 3.9 : car.kind === 'telehandler' ? 3.6 : car.kind === 'backhoe' ? 3.8 : car.kind === 'steamroller' ? 3.0 : car.kind === 'wheelloader' ? 3.9 : car.kind === 'excavator' ? 4.3 : car.kind === 'bulldozer' ? 3.55 : car.kind === 'cranetruck' ? 4.55 : car.kind === 'cementmixer' ? 4.15 : car.kind === 'cargoship' ? 7.3 : car.kind === 'tugboat' ? 4.4 : car.kind === 'sailboat' ? 4.7 : car.kind === 'yacht' ? 5.2 : car.kind === 'pontoon' ? 4.0 : car.kind === 'speedboat' ? 3.6 : car.kind === 'fishingboat' ? 3.3 : car.kind === 'rowboat' ? 2.3 : car.kind === 'musclewagon' ? 2.9 : car.kind === 'sleepersedan' ? 2.75 : car.kind === 'gasser' ? 2.85 : car.kind === 'prostreet' ? 2.95 : car.kind === 'streetmachine' ? 2.85 : car.kind === 'musclewagon' ? 2.9 : car.kind === 'hemicoupe' ? 2.85 : car.kind === 'bigblockcoupe' ? 2.85 : car.kind === 'ponycar' ? 2.6 : car.kind === 'mudtruck' ? 4.3 : car.kind === 'bajatruck' ? 4.0 : car.kind === 'monstertruck' ? 4.0 : car.kind === 'rockcrawler' ? 2.65 : car.kind === 'offroadtruck' ? 3.9 : car.kind === 'dunebuggy' ? 2.2 : car.kind === 'sidebyside' ? 2.35 : car.kind === 'atv' ? 1.85 : car.kind === 'dirtbike' ? 1.55 : car.kind === 'sportbike' ? 1.5 : car.kind === 'chopper' ? 1.85 : (car.kind === 'militarymotorcycle' || car.kind === 'policemotorcycle' || car.kind === 'cruisermotorcycle') ? 1.45 : car.kind === 'missilelauncher' ? 4.2 : car.kind === 'militaryambulance' ? 3.9 : car.kind === 'tank' ? 4.4 : car.kind === 'apc' ? 3.8 : car.kind === 'militaryjeep' ? 2.0 : car.kind === 'humvee' ? 2.85 : car.kind === 'hotrod' ? 2.65 : car.kind === 'classiccar' ? 2.85 : car.kind === 'lowrider' ? 2.9 : car.kind === 'supercar' ? 2.95 : car.kind === 'sportscar' ? 2.6 : car.kind === 'musclecar' ? 2.75 : car.kind === 'coupe' ? 2.6 : car.kind === 'convertible' ? 2.65 : car.kind === 'driftcar' ? 2.7 : car.kind === 'streetracer' ? 2.65 : car.kind === 'utecoupe' ? 2.85 : car.kind === 'shootingbrake' ? 2.9 : car.kind === 'wagon' ? 2.65 : car.kind === 'hatchback' ? 2.15 : car.kind === 'compactsedan' ? 2.2 : 2.4); const fy = ny + Math.sin(car.angle) * ((car.kind === 'schoolbus' || car.kind === 'citybus') ? 5.8 : isFork ? 2.05 : isCart ? 2.3 : isSemi ? 3.4 : isFlat ? 4.0 : isVan ? 3.4 : isLong ? 3.6 : isPickup ? 3.1 : car.kind === 'electricsedan' ? 2.7 : car.kind === 'sportsedan' ? 2.7 : car.kind === 'luxurysedan' ? 2.75 : car.kind === 'fullsizesedan' ? 2.85 : car.kind === 'liftbackcoupe' ? 2.7 : car.kind === 'ttopcoupe' ? 2.7 : car.kind === 'fastbackcoupe' ? 2.75 : car.kind === 'hardtopcoupe' ? 2.8 : car.kind === 'coronervan' ? 3.7 : car.kind === 'hazmattruck' ? 4.9 : car.kind === 'firechiefsuv' ? 3.35 : car.kind === 'swattruck' ? 3.9 : car.kind === 'telehandler' ? 3.6 : car.kind === 'backhoe' ? 3.8 : car.kind === 'steamroller' ? 3.0 : car.kind === 'wheelloader' ? 3.9 : car.kind === 'excavator' ? 4.3 : car.kind === 'bulldozer' ? 3.55 : car.kind === 'cranetruck' ? 4.55 : car.kind === 'cementmixer' ? 4.15 : car.kind === 'hemicoupe' ? 2.85 : car.kind === 'bigblockcoupe' ? 2.85 : car.kind === 'ponycar' ? 2.6 : car.kind === 'mudtruck' ? 4.3 : car.kind === 'bajatruck' ? 4.0 : car.kind === 'monstertruck' ? 4.0 : car.kind === 'rockcrawler' ? 2.65 : car.kind === 'dunebuggy' ? 2.2 : car.kind === 'sidebyside' ? 2.35 : car.kind === 'atv' ? 1.85 : car.kind === 'dirtbike' ? 1.55 : car.kind === 'sportbike' ? 1.5 : car.kind === 'chopper' ? 1.85 : (car.kind === 'militarymotorcycle' || car.kind === 'policemotorcycle' || car.kind === 'cruisermotorcycle') ? 1.45 : car.kind === 'missilelauncher' ? 4.2 : car.kind === 'militaryambulance' ? 3.9 : car.kind === 'tank' ? 4.4 : car.kind === 'apc' ? 3.8 : car.kind === 'militaryjeep' ? 2.0 : car.kind === 'humvee' ? 2.85 : car.kind === 'hotrod' ? 2.65 : car.kind === 'classiccar' ? 2.85 : car.kind === 'lowrider' ? 2.9 : car.kind === 'supercar' ? 2.95 : car.kind === 'sportscar' ? 2.6 : car.kind === 'musclecar' ? 2.75 : car.kind === 'coupe' ? 2.6 : car.kind === 'convertible' ? 2.65 : car.kind === 'driftcar' ? 2.7 : car.kind === 'streetracer' ? 2.65 : car.kind === 'utecoupe' ? 2.85 : car.kind === 'shootingbrake' ? 2.9 : car.kind === 'wagon' ? 2.65 : car.kind === 'hatchback' ? 2.15 : car.kind === 'compactsedan' ? 2.2 : 2.4);
          // v508: real body contact only, and only while closing --
          // never a bubble that traps him beside a parked car
          const vehGapAt = (x: number, y: number) => {
            let best = 1e9;
            const test = (v: any, body?: { half: number; r: number }) => {
              if (!v || v === car || (v.alt || 0) > 2.5) return;
              if (Math.abs(v.x - x) > 18 || Math.abs(v.y - y) > 18) return;
              const vk = vehKindOf(v);
              const vBoat = vk.includes('boat') || vk === 'pontoon' || vk === 'sailboat' || vk === 'tugboat' || vk === 'cargoship' || vk === 'yacht';
              if (vBoat !== isBoat) return; // boats and road cars never block each other
              const g = vehCapsuleGap(car, x, y, car.angle, v, body);
              if (g < best) best = g;
            };
            for (const v of allVehicles()) test(v);
            for (const v of copCarsRef.current as any[]) test(v);
            for (const v of vehiclesRef.current as any[]) test(v, { half: v.half || 5.6, r: 1.45 }); // route bus/train body
            return best;
          };
          const gapNow = vehGapAt(car.x, car.y);
          const gapNext = vehGapAt(nx, ny);
          const vehBlocked = gapNext < -0.02 && gapNext < gapNow - 0.001;
          const crashSpeed = Math.abs(car.speed);
          const waterBlocked = isBoat ? !(rawInWater(nx, ny) && rawInWater(fx, fy)) : (inWater(nx, ny) || inWater(fx, fy)); // v422 rowboat water-only, land blocks it
          const houseBlocked = !vehMoveOk(car, nx, ny); // v499 whole body (front/rear/sides/trailer), reversing too -- never through a house
          const blocked = waterBlocked || houseBlocked || vehBlocked;
          // v316 crashing into the police is a violation too
          if (blocked && crashSpeed > 4 && (copCarsRef.current as any[]).some((c: any) => Math.hypot(c.x - nx, c.y - ny) < 8.5 || Math.hypot(c.x - fx, c.y - fy) < 8.5)) reportCrime('player', hero.x, hero.y, 'crash-police');
          // v497 crash damage: repeated hard crashes smoke, then fire,
          // then blow up (existing timer). Weaker vehicle takes more;
          // light taps (<=5) do nothing. Building/water hits hurt only
          // his vehicle, scaled by how fragile it is.
          if (blocked && crashSpeed > 5 && performance.now() - (car._crashAt || 0) > 450) {
            car._crashAt = performance.now();
            const hitVeh = [...allVehicles().filter((v: any) => v !== car), ...(copCarsRef.current as any[])]
              .find((v: any) => Math.hypot(v.x - nx, v.y - ny) < 7.5 || Math.hypot(v.x - fx, v.y - fy) < 7.5);
            const base = crashBase(crashSpeed);
            if (hitVeh) {
              applyCrashDamage(car, base * Math.max(0.35, Math.min(2.6, Math.sqrt(vehMaxHealth(hitVeh) / vehMaxHealth(car)))));
              applyCrashDamage(hitVeh, base * Math.max(0.35, Math.min(2.6, Math.sqrt(vehMaxHealth(car) / vehMaxHealth(hitVeh)))));
              hitVeh._crashAt = performance.now();
            } else {
              applyCrashDamage(car, base * Math.max(0.4, Math.min(2.2, Math.sqrt(140 / vehMaxHealth(car)))));
            }
          }
          if (!waterBlocked && !houseBlocked && !vehBlocked) { car.x = nx; car.y = ny; }
          else if (vehBlocked) { car.speed = 0; }
          else if (Math.abs(nx - car.x) > 0.01 && (isBoat ? rawInWater(nx, car.y) : !inWater(nx, car.y)) && vehMoveOk(car, nx, car.y)) { car.x = nx; car.speed *= 0.4; }
          else if (Math.abs(ny - car.y) > 0.01 && (isBoat ? rawInWater(car.x, ny) : !inWater(car.x, ny)) && vehMoveOk(car, car.x, ny)) { car.y = ny; car.speed *= 0.4; } // v499 no-op slide against a house wall = full stop, not repeated crash damage
          else car.speed = 0;
          hero.x = car.x; hero.y = car.y;
          viewRef.current.cx = car.x;
          viewRef.current.cy = car.y;
          hero.moving = false;
          }
        }
        if (!car.driving && (hero.alt || 0) < 6) pushOutOfHouse(hero, 0.35); // v270 off houses; v452 on a roof he stays on it
        const mag = car.driving ? 0 : Math.hypot(ix, iy);
        hero.moving = mag > 0.12;
        if (hero.moving) {
          const speed = run ? 17 : 9.5; // v495 L3 run, no crouch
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
          // v498 NO INVISIBLE WALLS: erased/plain map footprints
          // never block the hero (see inAnyBuilding). Drawn houses
          // and placed buildings still do, via inAnyBuilding.
          const inBuilding = (_x: number, _y: number) => false;
          // v497 CURB WALK (his order): curbs, sidewalks, crosswalks,
          // driveway aprons and parking lots NEVER block walking --
          // only actual building walls, vehicle bodies and water do.
          // Root cause of the invisible curb wall: south-side lined
          // houses sat with their collision rectangle reaching 14.4m
          // from the centerline (front at 13.5m + rect shifted toward
          // the street), i.e. across the outer sidewalk, and
          // pushOutOfHouse shoved him out every frame. Houses now sit
          // behind the sidewalk (18.5m+) and stale ones are evicted.
          const bodyBlocks = (x: number, y: number) => {
            for (const v of [...allVehicles(), ...(copCarsRef.current as any[])]) {
              if (v === carRef.current && v.driving) continue;
              const dx = x - v.x, dy = y - v.y;
              if (Math.abs(dx) > 9 || Math.abs(dy) > 9) continue;
              const ca = Math.cos(v.angle || 0), sa = Math.sin(v.angle || 0);
              const fwd = dx * ca + dy * sa, lat = -dx * sa + dy * ca;
              const bd = vehBody(v);
              if (Math.abs(fwd) < bd.half - 0.4 && Math.abs(lat) < bd.r + 0.15) return true;
            }
            for (const v of vehiclesRef.current as any[]) { // route bus/train bodies
              const dx = x - v.x, dy = y - v.y;
              if (Math.abs(dx) > 10 || Math.abs(dy) > 10) continue;
              const ca = Math.cos(v.angle || 0), sa = Math.sin(v.angle || 0);
              if (Math.abs(dx * ca + dy * sa) < (v.half || 5.6) && Math.abs(-dx * sa + dy * ca) < 1.45) return true;
            }
            return false;
          };
          const walkable = (x: number, y: number) =>
            (hero.alt || 0) > 0.6
              ? surfaceAt(x, y).h <= (hero.alt || 0) + 0.6 && !(surfaceAt(x, y).h === 0 && inWater(x, y)) // v452 walking a roof/vehicle top: no walking into a taller wall
              : !inWater(x, y) && !inBuilding(x, y) && !inAnyBuilding(x, y) && (performance.now() - inputRef.current.jumpAt < 480 || !bodyBlocks(x, y));
          if (walkable(nx, ny)) { hero.x = nx; hero.y = ny; }
          else if (walkable(nx, hero.y)) hero.x = nx;
          else if (walkable(hero.x, ny)) hero.y = ny;
          hero.angle = Math.atan2(-iy, ix);
          viewRef.current.cx = hero.x;
          viewRef.current.cy = hero.y;
        }
        if (!car.driving && ((hero.alt || 0) > 0 || (hero.vs || 0) < 0)) {
          // v452 hero support: stands on roof/vehicle top, falls off the edge to the next surface
          const sup = surfaceAt(hero.x, hero.y);
          const support = sup.h <= (hero.alt || 0) + 0.6 ? sup.h : 0;
          hero.supportAlt = support;
          if ((hero.alt || 0) > support + 0.02) {
            hero.vs = (hero.vs || 0) - 24 * dt;
            hero.alt = Math.max(support, (hero.alt || 0) + hero.vs * dt);
            if (hero.alt <= support + 0.02) { hero.alt = support; hero.vs = 0; }
          } else { hero.alt = support; hero.vs = 0; }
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
          for (const v of allVehicles()) if (v !== car) { v.x -= shiftX; v.y -= shiftY; if (v.trX !== undefined) { v.trX -= shiftX; v.trY -= shiftY; } if (v.traffic) { v.tCur = undefined; v.tPrev = undefined; } } (trafficRef.current as any)._graph = null; // v489 traffic re-routes after origin shift if (car.trX !== undefined) { car.trX -= shiftX; car.trY -= shiftY; } // v280 parked sedan/pickups, v287 semi trailer shifts too
          // people (incl. dead bodies) and the ambulance live in the
          // same coordinates: shift them too, or a dead body is left
          // ~900m behind in the old origin and the medic walks to it
          for (const q of peopleRef.current) { q.x -= shiftX; q.y -= shiftY; q.tx -= shiftX; q.ty -= shiftY; if (q.homeX !== undefined) { q.homeX -= shiftX; q.homeY -= shiftY; } }
          if (ambulanceRef.current) { const a = ambulanceRef.current; a.x -= shiftX; a.y -= shiftY; a.medicX -= shiftX; a.medicY -= shiftY; a.homeX -= shiftX; a.homeY -= shiftY; }
          for (const c of copCarsRef.current as any[]) { c.x -= shiftX; c.y -= shiftY; c.tx -= shiftX; c.ty -= shiftY; }
          for (const b of weaponRef.current.bullets) { b.x -= shiftX; b.y -= shiftY; } for (const sh of weaponRef.current.shots) { sh.x -= shiftX; sh.y -= shiftY; } for (const fl of weaponRef.current.flames) { fl.x -= shiftX; fl.y -= shiftY; fl.ox -= shiftX; fl.oy -= shiftY; } for (const sm of weaponRef.current.smokes) { sm.x -= shiftX; sm.y -= shiftY; } for (const rk of weaponRef.current.rockets) { rk.x -= shiftX; rk.y -= shiftY; } for (const bl of weaponRef.current.blasts) { bl.x -= shiftX; bl.y -= shiftY; } for (const gr of weaponRef.current.grenades) { gr.x -= shiftX; gr.y -= shiftY; } for (const dr of weaponRef.current.drops) { dr.x -= shiftX; dr.y -= shiftY; } for (const bl2 of weaponRef.current.blood) { bl2.x -= shiftX; bl2.y -= shiftY; } for (const bt of weaponRef.current.bloodTrail) { bt.x -= shiftX; bt.y -= shiftY; } weaponRef.current.tankTargetX -= shiftX; weaponRef.current.tankTargetY -= shiftY; for (const ms of weaponRef.current.missiles) { ms.sx -= shiftX; ms.sy -= shiftY; ms.tx -= shiftX; ms.ty -= shiftY; }
          if (fireTruckRef.current) { const f = fireTruckRef.current; f.x -= shiftX; f.y -= shiftY; f.homeX -= shiftX; f.homeY -= shiftY; }
          { const gps = gpsRef.current; if (gps.active) { gps.x -= shiftX; gps.y -= shiftY; gps.fromX -= shiftX; gps.fromY -= shiftY; gps.route = gps.route.map(([rx, ry]: [number, number]) => [rx - shiftX, ry - shiftY]); } } // v492 GPS shifts with the world
          viewRef.current.cx = 0; viewRef.current.cy = 0;
          // v493 SEAMLESS ORIGIN SHIFT: the old code cleared every
          // road/building/place here and waited for the reload, so
          // the whole world disappeared and reappeared every 900m
          // he walked. Now the loaded world is SHIFTED into the new
          // origin coordinates and keeps drawing; loadRoads swaps in
          // the fresh tiles when they arrive (cached tiles are
          // translated in worldStreets, so they land in the same
          // place -- no jump).
          {
            const shLine = (l: number[][]) => l.map(([x, y]) => [x - shiftX, y - shiftY]);
            roadsRef.current = roadsRef.current.map(shLine);
            railwaysRef.current = railwaysRef.current.map(shLine);
            subwayLinesRef.current = subwayLinesRef.current.map(shLine);
            labelsRef.current = labelsRef.current.map((g) => ({ ...g, x: g.x - shiftX, y: g.y - shiftY }));
            roundaboutsRef.current = roundaboutsRef.current.map((g) => ({ ...g, x: g.x - shiftX, y: g.y - shiftY }));
            buildingsRef.current = buildingsRef.current.map((b) => ({ ...b, polygon: shLine(b.polygon) }));
            terrainRef.current = terrainRef.current.map((t) => ({ ...t, polygon: shLine(t.polygon) }));
            for (const r of [gasRef, whackRef, burgerRef, tacoRef, dizzyRef, pizzaRef, cfkRef, dinerRef, gasEatRef, policeRef, prisonRef, hospitalRef, fireRef, groceryRef, pharmacyRef, carLotRef, mallRef, motelRef, hotelRef, barRef, clubRef, airportRef, schoolRef, collegeRef, stadiumRef, soccerRef, arenaRef, hockeyRef, ballparkRef, funParkRef, libraryRef, dollarRef, bankRef, casinoRef, railroadRef, subwayRef, trailerRef, busRef, busStopRef, marinaRef, militaryRef, churchRef, theaterRef, zooRef, autoRef, postRef, courtRef, farmRef, wareRef, lightRef] as Array<{ current: GasStation[] }>) {
              r.current = r.current.map((g) => ({ ...g, x: g.x - shiftX, y: g.y - shiftY }));
            }
            houseRectsRef.current = houseRectsRef.current.map((r) => ({ ...r, x: r.x - shiftX, y: r.y - shiftY }));
            houseGridRef.current = new Map(); houseRectsSigRef.current = '';
            parkSpotsRef.current = parkSpotsRef.current.map((sp) => ({ ...sp, x: sp.x - shiftX, y: sp.y - shiftY, ex: sp.ex - shiftX, ey: sp.ey - shiftY }));
            const hs = houseStoreRef.current;
            const rekey = (m: Map<string, any>, fn: (v: any) => void) => {
              const out = new Map<string, any>();
              for (const v of m.values()) { fn(v); out.set(Math.round(v.x) + ',' + Math.round(v.y), v); }
              return out;
            };
            hs.houses = rekey(hs.houses, (v) => { v.x -= shiftX; v.y -= shiftY; });
            hs.drives = rekey(hs.drives, (v) => { v.x -= shiftX; v.y -= shiftY; v.ax -= shiftX; v.ay -= shiftY; v.spot.x -= shiftX; v.spot.y -= shiftY; v.spot.ex -= shiftX; v.spot.ey -= shiftY; });
            hs.lots = rekey(hs.lots, (v) => { v.x -= shiftX; v.y -= shiftY; v.ax -= shiftX; v.ay -= shiftY; for (const sp of v.spots) { sp.x -= shiftX; sp.y -= shiftY; sp.ex -= shiftX; sp.ey -= shiftY; } });
            const sc = new Map<string, { kind: string; color: string }>();
            for (const [k, v] of spotCarRef.current) { const [kx, ky] = k.split(',').map(Number); sc.set(Math.round(kx - shiftX) + ',' + Math.round(ky - shiftY), v); }
            spotCarRef.current = sc;
            bakeRef.current = null; pedGraphRef.current = null;
          }
          loadRoads();
        }
        let { cx, cy } = viewRef.current; const { tilePx } = viewRef.current;
        // v506 aircraft in the MIDDLE of the screen when flying: the
        // body is drawn lifted by alt*0.55m, so the camera shifts by
        // the same amount and the plane/heli sits dead center (its
        // shadow stays on the ground below it).
        { const ac506 = carRef.current;
          if (ac506.driving && (ac506.alt || 0) > 0 && ['policehelicopter','newshelicopter','medicalhelicopter','militaryhelicopter','tourhelicopter','cargohelicopter','smallplane','seaplane','jet','cargoplane','fighterjet','cropduster','glider','biplane'].includes(ac506.kind)) cy += (ac506.alt || 0) * 0.55; }
        { // v495 GTA5 Circle look back in vehicle
          const fa = carRef.current.driving ? carRef.current.angle : heroRef.current.angle;
          if (inputRef.current.lookBehind) { cx -= Math.cos(fa) * 26; cy -= Math.sin(fa) * 26; }
        }
        const pxPerM = tilePx / TILE_M;
        ctx.fillStyle = '#7d9a55';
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
        // v450: NO stacked slabs under houses/buildings. The old v309
        // look extruded a brown silhouette in 5 steps under the lifted
        // sprite -- he called it stacks of wood and ordered it off.
        // Now the sprite sits on the ground at its footprint, its own
        // wall/base is the bottom (landing where the slab stack used
        // to end), nothing drawn under it. A silhouette shadow was
        // tried first and still read as a grey slab, so it is gone too.
        const drawBuilding3D = (img: HTMLImageElement, sx: number, sy: number, size: number, _liftFrac = 0.12, cleanShadow = false) => {
          const src = cleanShadow && img.complete && img.naturalWidth ? cleanHouseSprite(img) : img;
          ctx.drawImage(src, sx - size / 2, sy - size / 2, size, size);
        };
        const sidewalkImg = images.get('sidewalk');
        const asphaltImg = images.get('straight-h');
        const sidewalkPattern =
          sidewalkImg && sidewalkImg.complete ? ctx.createPattern(sidewalkImg, 'repeat') : null;
        const drawStatic = () => {
        { // v494 GROUND TEXTURE BACK: mottled grass/dirt under the whole world (was flat beige when no terrain polygon covered the block); terrain/roads paint over it
          const pc = ((window as any).__groundPattern494 ??= (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d')!; g.fillStyle = '#7d9a55'; g.fillRect(0,0,128,128); let seed = 494; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
            for (let i = 0; i < 46; i++) { g.fillStyle = ['rgba(106,140,70,0.55)','rgba(143,170,92,0.50)','rgba(122,106,72,0.34)','rgba(94,124,62,0.55)'][i % 4]; g.beginPath(); g.ellipse(rnd()*128, rnd()*128, 9+rnd()*24, 6+rnd()*15, rnd()*3, 0, 7); g.fill(); }
            for (let i = 0; i < 2600; i++) { g.strokeStyle = ['#5f8c3e','#86b45e','#6b9a48','#92c06a','#7a6a48'][Math.floor(rnd()*5)]; g.lineWidth = 1.3; const x = rnd()*128, y = rnd()*128; g.beginPath(); g.moveTo(x,y); g.lineTo(x+(rnd()-0.5)*3, y-3-rnd()*4); g.stroke(); }
            for (let i = 0; i < 260; i++) { g.fillStyle = ['rgba(90,72,44,0.5)','rgba(160,145,105,0.45)','rgba(70,95,50,0.5)'][i%3]; g.fillRect(rnd()*128, rnd()*128, 2.4, 1.6); }
            return c; })());
          const pat = ctx.createPattern(pc, 'repeat'); if (pat && (pat as any).setTransform) { const sc = Math.max(0.35, pxPerM * 9 / 128); (pat as any).setTransform(new DOMMatrix().translate(((drawW / 2 - drawCx * pxPerM) % (128 * sc) + 9 * pxPerM) % (128 * sc), ((drawH / 2 + drawCy * pxPerM) % (128 * sc) + 9 * pxPerM) % (128 * sc)).scale(sc)); }
          ctx.fillStyle = pat ?? '#7d9a55'; ctx.fillRect(0, 0, drawW, drawH); }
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
        const concreteCanvas498 = () => ((window as any).__concretePattern498 ??= (() => {
          const c = document.createElement('canvas'); c.width = 128; c.height = 128;
          const g = c.getContext('2d')!;
          g.fillStyle = '#8e8a80'; g.fillRect(0, 0, 128, 128);
          let seed = 498;
          const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
          for (let i = 0; i < 42; i++) { g.fillStyle = ['rgba(122,118,108,0.55)','rgba(158,152,140,0.50)','rgba(104,102,96,0.45)','rgba(140,134,122,0.50)'][i % 4]; g.beginPath(); g.ellipse(rnd()*128, rnd()*128, 10+rnd()*26, 7+rnd()*16, rnd()*3, 0, 7); g.fill(); }
          for (let i = 0; i < 5200; i++) { g.fillStyle = ['#7c786e','#9d988c','#6e6c64','#aaa496','#5f5e58','#b5b0a2'][Math.floor(rnd()*6)]; g.fillRect(rnd()*128, rnd()*128, 1.8, 1.4); }
          for (let i = 0; i < 14; i++) { g.strokeStyle = 'rgba(70,68,62,0.5)'; g.lineWidth = 1.1; g.beginPath(); let x = rnd()*128, y = rnd()*128; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (rnd()-0.5)*34; y += (rnd()-0.5)*34; g.lineTo(x, y); } g.stroke(); }
          for (let i = 0; i < 10; i++) { g.fillStyle = 'rgba(52,52,50,0.20)'; g.beginPath(); g.ellipse(rnd()*128, rnd()*128, 5+rnd()*12, 3+rnd()*7, rnd()*3, 0, 7); g.fill(); }
          return c;
        })());
        const viewHalfW = drawW / 2 / pxPerM + 60; // bake margin included: houses + their rects cover the sliding screen
        const viewHalfH = drawH / 2 / pxPerM + 60;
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
              // v498 CONCRETE/ASPHALT ground (his order): commercial
              // ground is real concrete/asphalt -- dark aggregate,
              // stains, cracks, NO tile border. The old pattern
              // stroked a border on every 64px tile, which read as
              // big beige squares all over the block.
              const pc = concreteCanvas498();
              const pat = ctx.createPattern(pc, 'repeat');
              if (pat && (pat as any).setTransform) { const sc = Math.max(0.3, pxPerM * 8 / 128); (pat as any).setTransform(new DOMMatrix().translate(((drawW / 2 - drawCx * pxPerM) % (128 * sc) + 8 * pxPerM) % (128 * sc), ((drawH / 2 + drawCy * pxPerM) % (128 * sc) + 8 * pxPerM) % (128 * sc)).scale(sc)); } // v501 world-anchored: texture/seams stay put across re-bakes
              ctx.fillStyle = pat ?? color;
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
        // v507 STREETS STAY ON TAKEOFF: a long road segment crossing the
        // bake with both endpoints far away was filtered OUT, so the
        // asphalt vanished under a fast plane. Keep any line whose
        // segment box crosses the bake area.
        const roads = roadsRef.current.filter((line) => { for (let i = 0; i + 1 < line.length; i++) { const [ax, ay] = line[i]; const [bx, by] = line[i + 1]; if (Math.max(ax, bx) >= drawCx - viewHalfW - 90 && Math.min(ax, bx) <= drawCx + viewHalfW + 90 && Math.max(ay, by) >= drawCy - viewHalfH - 90 && Math.min(ay, by) <= drawCy + viewHalfH + 90) return true; } return false; });
        // v309 CLEANER LOOK: sidewalk bed, curb, asphalt -- smoother
        // blue-gray road, pale sidewalk, soft tire wear (own palette)
        // v498 ASPHALT roads + CONCRETE sidewalks (his order:
        // "what happened to the asphalt" / squares = concrete).
        // Asphalt: dark aggregate pattern, no flat grey, no tiles.
        const asphaltPat = (() => {
          const pc = ((window as any).__asphaltPattern498 ??= (() => {
            const c = document.createElement('canvas'); c.width = 128; c.height = 128;
            const g = c.getContext('2d')!;
            g.fillStyle = '#454e56'; g.fillRect(0, 0, 128, 128);
            let seed = 499;
            const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
            for (let i = 0; i < 36; i++) { g.fillStyle = ['rgba(58,66,74,0.55)','rgba(72,80,88,0.45)','rgba(40,46,52,0.55)'][i % 3]; g.beginPath(); g.ellipse(rnd()*128, rnd()*128, 10+rnd()*24, 6+rnd()*14, rnd()*3, 0, 7); g.fill(); }
            for (let i = 0; i < 6200; i++) { g.fillStyle = ['#39414a','#525c64','#2f363e','#5f6a72','#6b767e'][Math.floor(rnd()*5)]; g.fillRect(rnd()*128, rnd()*128, 1.7, 1.3); }
            for (let i = 0; i < 12; i++) { g.strokeStyle = 'rgba(24,28,32,0.55)'; g.lineWidth = 1.1; g.beginPath(); let x = rnd()*128, y = rnd()*128; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (rnd()-0.5)*36; y += (rnd()-0.5)*36; g.lineTo(x, y); } g.stroke(); }
            return c;
          })());
          const pat = ctx.createPattern(pc, 'repeat');
          if (pat && (pat as any).setTransform) { const sc = Math.max(0.3, pxPerM * 8 / 128); (pat as any).setTransform(new DOMMatrix().translate(((drawW / 2 - drawCx * pxPerM) % (128 * sc) + 8 * pxPerM) % (128 * sc), ((drawH / 2 + drawCy * pxPerM) % (128 * sc) + 8 * pxPerM) % (128 * sc)).scale(sc)); } // v501 world-anchored: texture/seams stay put across re-bakes
          return pat ?? '#454e56';
        })();
        const concretePat = (() => {
          const pc = concreteCanvas498();
          const pat = ctx.createPattern(pc, 'repeat');
          if (pat && (pat as any).setTransform) { const sc = Math.max(0.3, pxPerM * 8 / 128); (pat as any).setTransform(new DOMMatrix().translate(((drawW / 2 - drawCx * pxPerM) % (128 * sc) + 8 * pxPerM) % (128 * sc), ((drawH / 2 + drawCy * pxPerM) % (128 * sc) + 8 * pxPerM) % (128 * sc)).scale(sc)); } // v501 world-anchored: texture/seams stay put across re-bakes
          return pat ?? '#b0aa9c';
        })();
        for (const line of roads) strokeRoad(line, 34, '#a79f8c');
        for (const line of roads) strokeRoad(line, 27, concretePat);
        for (const line of roads) strokeRoad(line, 21.6, '#8f8a7c');
        for (const line of roads) strokeRoad(line, 20, asphaltPat);
        for (const line of roads) strokeRoad(line, 13, 'rgba(255,255,255,0.045)');
        // soft tire-wear bands in each lane
        for (const line of roads) {
          strokeRoad(offsetLine(line, 4.6), 3.2, 'rgba(28,34,40,0.34)');
          strokeRoad(offsetLine(line, -4.6), 3.2, 'rgba(28,34,40,0.34)');
        }
        // sidewalk tile seams along both edges, faint
        for (const line of roads) {
          strokeRoad(offsetLine(line, 13.5), 0.24, 'rgba(96,88,68,0.34)', [3.2 * pxPerM, 0.001]);
          strokeRoad(offsetLine(line, -13.5), 0.24, 'rgba(96,88,68,0.34)', [3.2 * pxPerM, 0.001]);
          strokeRoad(offsetLine(line, 16.6), 0.3, 'rgba(96,88,68,0.28)');
          strokeRoad(offsetLine(line, -16.6), 0.3, 'rgba(96,88,68,0.28)');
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
        // v501 lane lines are NOT baked anymore (see live draw
        // after the bake blit): baked lines disappeared in
        // stretches whenever the cached bake was stale or
        // shift-reused -- "why do these lines disappear, they
        // supposed to be part of the street".
        // STREET NAMES PAINTED ON THE STREET (v271, his word:
        // name under the objects like paint on the street).
        // Painted here in the static bake, right after the lane
        // lines and BEFORE buildings/houses -- so houses,
        // placed buildings, cars, people and the hero all draw
        // OVER the name, never under it. The label point is
        // snapped to the street centerline, then slid along its
        // own street until the WHOLE name clears every known
        // house rectangle (v270); if no spot clears, that label
        // instance is skipped and the next one down the street
        // draws. Flat paint: thin dark edge, near-white fill.
        const labelFontPx = Math.max(11, tilePx * 0.11);
        ctx.font = `bold ${labelFontPx}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const drawnLabels: Array<{ x: number; y: number; name: string }> = [];
        // road segments near the screen, for label centerline checks
        const labelSegs: Array<[number, number, number, number]> = [];
        {
          const halfWm = drawW / 2 / pxPerM + 160, halfHm = drawH / 2 / pxPerM + 160;
          for (const line of roadsRef.current) {
            for (let i = 0; i + 1 < line.length; i++) {
              const [ax, ay] = line[i]; const [bx, by] = line[i + 1];
              if (Math.max(ax, bx) < drawCx - halfWm || Math.min(ax, bx) > drawCx + halfWm) continue;
              if (Math.max(ay, by) < drawCy - halfHm || Math.min(ay, by) > drawCy + halfHm) continue;
              labelSegs.push([ax, ay, bx, by]);
            }
          }
        }
        const nearestLabelRoad = (x: number, y: number) => {
          let bestD = Infinity, nx = x, ny = y;
          for (const [ax, ay, bx, by] of labelSegs) {
            if (x < Math.min(ax, bx) - 30 || x > Math.max(ax, bx) + 30) continue;
            if (y < Math.min(ay, by) - 30 || y > Math.max(ay, by) + 30) continue;
            const vx = bx - ax, vy = by - ay; const vv = vx * vx + vy * vy || 1;
            const tt = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / vv));
            const qx = ax + vx * tt, qy = ay + vy * tt;
            const d = Math.hypot(x - qx, y - qy);
            if (d < bestD) { bestD = d; nx = qx; ny = qy; }
          }
          return { d: bestD, nx, ny };
        };
        for (const label of labelsRef.current) {
          const osx = drawW / 2 + (label.x - drawCx) * pxPerM;
          const osy = drawH / 2 - (label.y - drawCy) * pxPerM;
          if (osx < -260 || osy < -260 || osx > drawW + 260 || osy > drawH + 260) continue;
          if (drawnLabels.some((d) => d.name === label.name && Math.hypot(d.x - osx, d.y - osy) < 460)) continue;
          let angle = label.angle;
          if (angle > Math.PI / 2) angle -= Math.PI;
          if (angle < -Math.PI / 2) angle += Math.PI;
          const text = label.name.toUpperCase();
          const textLenM = ctx.measureText(text).width / pxPerM;
          const textHalfHM = labelFontPx / pxPerM / 2;
          // world direction of the text (screen angle -> world: y flips)
          const ux = Math.cos(angle), uy = -Math.sin(angle);
          const pxn = -uy, pyn = ux;
          // snap the label point onto its street centerline
          const snapped = nearestLabelRoad(label.x, label.y);
          const baseX = snapped.d < 18 ? snapped.nx : label.x;
          const baseY = snapped.d < 18 ? snapped.ny : label.y;
          const step = textLenM / 2 + 8;
          let placed: { sx: number; sy: number } | null = null;
          for (const off of [0, step, -step, step * 2, -step * 2, step * 3, -step * 3, step * 4, -step * 4]) {
            const candX = baseX + ux * off, candY = baseY + uy * off;
            const sx = drawW / 2 + (candX - drawCx) * pxPerM;
            const sy = drawH / 2 - (candY - drawCy) * pxPerM;
            if (sx < -60 || sy < -40 || sx > drawW + 60 || sy > drawH + 40) continue;
            if (drawnLabels.some((d) => Math.hypot(d.x - sx, d.y - sy) < (d.name === label.name ? 460 : 90))) continue;
            if (nearestLabelRoad(candX, candY).d > 7) continue; // center stays on the street
            // whole name clear of every house?
            let onHouse = false;
            for (let t = -textLenM / 2; t <= textLenM / 2 && !onHouse; t += 3) {
              for (const po of [-textHalfHM, 0, textHalfHM]) {
                if (inHouse(candX + ux * t + pxn * po, candY + uy * t + pyn * po, 0.3)) { onHouse = true; break; }
              }
            }
            if (onHouse) continue;
            placed = { sx, sy };
            break;
          }
          if (!placed) continue;
          drawnLabels.push({ x: placed.sx, y: placed.sy, name: label.name });
          ctx.save();
          ctx.translate(placed.sx, placed.sy);
          ctx.rotate(angle);
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = 'rgba(20,24,20,0.45)';
          ctx.strokeText(text, 0, 0);
          ctx.fillStyle = 'rgba(255,255,255,0.94)';
          ctx.fillText(text, 0, 0);
          ctx.restore();
        }
        // ONE building per Open Map footprint, redesigned to look like the
        // real building (Google Earth reference look): real shape, real
        // height, facade windows, parapet roof, AC units. No layers.
        const housePlaced: { x: number; y: number; s: number }[] = [];
        const drawnHouseRects: { x: number; y: number; half: number }[] = []; // v270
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
              const nearRoads = roadsRef.current.filter((line) => line.some(([rx, ry], ri) => { const q = line[Math.min(ri + 1, line.length - 1)]; return bcx >= Math.min(rx, q[0]) - 160 && bcx <= Math.max(rx, q[0]) + 160 && bcy >= Math.min(ry, q[1]) - 160 && bcy <= Math.max(ry, q[1]) + 160; }));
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
              drawnHouseRects.push({ x: px2, y: py2 + sizeM * 0.06, half: sizeM * 0.40 }); // v494 collision on visible walls, can walk right up to front
              const [hx, hy] = toScreen(px2, py2);
              const size = sizeM * pxPerM;
              drawBuilding3D(houseImg, hx, hy, size); // face south, front down, clean base, no slabs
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
        // 18.5m from every street/rail centerline (asphalt edge 10m,
        // curb/sidewalk bed ends 17m) -- v497 his order: no houses in
        // the street, on the curb/sidewalk, or on intersection corners
        // anywhere; a candidate that can't clear is dropped, never
        // shrunk. The row
        // offset grows on diagonal streets so the nearest corner, not just
        // the center, clears the asphalt. Spacing keeps the 22m units
        // 1m apart without overlapping on diagonal streets.
        {
          const sq = images.get('house-square');
          if (sq && sq.complete) {
            // v493: remembered houses/driveways/lots (see houseStoreRef).
            // Prune only far off-screen; seed suppression with what is
            // already placed so new candidates fit around it and
            // nothing already standing ever loses its lot.
            const hStore = houseStoreRef.current;
            for (const m of [hStore.houses, hStore.drives, hStore.lots]) {
              for (const [k, v] of m) if (Math.hypot(v.x - drawCx, v.y - drawCy) > 700) m.delete(k);
            }
            const storedNear = [...hStore.houses.values()].filter((hh) => Math.abs(hh.x - drawCx) < viewHalfW + 60 && Math.abs(hh.y - drawCy) < viewHalfH + 60);
            const drawnStore = new Set<string>();
            const fillPlaced: { x: number; y: number }[] = storedNear.map((hh) => ({ x: hh.x, y: hh.y }));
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
                  if (Math.hypot(s.ax + vx * tt - qx, s.ay + vy * tt - qy) < 18.5) return false; // v497 clear of asphalt (10m) + curb + whole sidewalk (17m)
                }
              }
              return true;
            };
            // v490 DRIVEWAYS + MID-BLOCK PARKING LOTS (his order:
            // "Put driveways on the side of some houses and parking
            // lot in the middle of the blocks with houses that have
            // room behind the houses"). A driveway takes the lot
            // beside a house (that house slot stays empty, concrete
            // strip runs from the curb, over the sidewalk, back
            // beside the house). A parking lot sits in the middle
            // of the block BEHIND the house row, only where the
            // block is deep enough (far from every street, no house
            // in the way), with an entrance drive through a gap in
            // the row. Car spots are recorded for the spawner.
            const hash2 = (x: number, y: number) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
            const streetDist = (x: number, y: number) => {
              let best = 1e9;
              const gx2 = Math.floor(x / CELL), gy2 = Math.floor(y / CELL);
              for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
                for (const sg of segGrid.get((gx2 + a) + ',' + (gy2 + b)) ?? []) {
                  const vx = sg.bx - sg.ax, vy = sg.by - sg.ay; const vv = vx * vx + vy * vy || 1;
                  const tt = Math.max(0, Math.min(1, ((x - sg.ax) * vx + (y - sg.ay) * vy) / vv));
                  const dd = Math.hypot(sg.ax + vx * tt - x, sg.ay + vy * tt - y);
                  if (dd < best) best = dd;
                }
              }
              return best;
            };
            const lotRects: any[] = []; // mid-block lots placed this bake
            const driveCenters: { x: number; y: number }[] = [];
            const parkSpots: Array<{ x: number; y: number; ang: number; kind: string; ex: number; ey: number }> = [];
            const polyWorld = (pts: Array<[number, number]>, fill: string, stroke?: string) => {
              ctx.beginPath();
              pts.forEach(([x, y], i) => { const [sx, sy] = toScreen(x, y); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); });
              ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
              if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(1, 0.3 * pxPerM); ctx.stroke(); }
            };
            const lineWorld = (x1: number, y1: number, x2: number, y2: number, style: string, wM: number) => {
              const [ax2, ay2] = toScreen(x1, y1); const [bx2, by2] = toScreen(x2, y2);
              ctx.beginPath(); ctx.moveTo(ax2, ay2); ctx.lineTo(bx2, by2);
              ctx.strokeStyle = style; ctx.lineWidth = Math.max(1, wM * pxPerM); ctx.stroke();
            };
            // run-local point: a = along the street, d = depth from centerline on `side`
            const runPt = (ax: number, ay: number, ux: number, uy: number, nx: number, ny: number, side: number, a: number, d: number): [number, number] =>
              [ax + ux * a + nx * side * d, ay + uy * a + ny * side * d];
            // v497 REVALIDATE remembered houses/driveways/lots against
            // the streets as loaded now: a stale remembered house that
            // sits in a street/on a sidewalk/intersection corner (the
            // old 12.5m clearance put fronts at 13.5m, on the sidewalk,
            // and corners clipped cross streets) is EVICTED from the
            // store, never redrawn. Only judged where this bake has
            // the road data to judge it.
            for (const [k, v] of hStore.houses) {
              if (Math.abs(v.x - drawCx) < viewHalfW + 60 && Math.abs(v.y - drawCy) < viewHalfH + 60 && !clearOfStreets(v.x, v.y)) hStore.houses.delete(k);
            }
            // v502 PARKING LOTS + DRIVEWAYS BACK (his order): v497
            // judged remembered driveways/lots with the HOUSE test
            // (every corner 18.5m+ off every street) -- a driveway
            // runs from the curb over the sidewalk beside the house,
            // so it can never pass that test and every remembered
            // driveway was evicted; new ones failed the same test at
            // exactly 18.5m. Pavement gets its own test: the strip
            // itself (past the curb apron) must stay out of asphalt
            // (9.5m+ off every centerline = clear of the 10m road
            // edge, cross streets included), nothing more.
            const driveStripClear = (ax: number, ay: number, ux: number, uy: number, nx: number, ny: number, side: number, aC: number, offset: number) => {
              for (const da of [-2.9, 0, 2.9]) for (const d of [11, 15, 19, offset, offset + 9.5]) {
                const [qx, qy] = runPt(ax, ay, ux, uy, nx, ny, side, aC + da, d);
                if (streetDist(qx, qy) < 9.5) return false;
              }
              return true;
            };
            for (const [k, v] of hStore.drives) {
              if (Math.abs(v.x - drawCx) < viewHalfW + 60 && Math.abs(v.y - drawCy) < viewHalfH + 60 && !driveStripClear(v.ax, v.ay, v.ux, v.uy, v.nx, v.ny, v.side, v.aC, v.offset)) hStore.drives.delete(k);
            }
            for (const [k, v] of hStore.lots) {
              if (Math.abs(v.x - drawCx) >= viewHalfW + 60 || Math.abs(v.y - drawCy) >= viewHalfH + 60) continue;
              let lotOk = true;
              for (const [da, dd] of [[-19, -8.5], [19, -8.5], [-19, 8.5], [19, 8.5]] as const) {
                const [qx, qy] = runPt(v.ax, v.ay, v.ux, v.uy, v.nx, v.ny, v.side, v.alongC + da, v.depthC + dd);
                if (streetDist(qx, qy) < 17) { lotOk = false; break; } // v502 lot pavement behind the sidewalk (17m), entrance drive exempt
              }
              if (!lotOk) hStore.lots.delete(k);
            }
            storedNear.length = 0;
            for (const hh of hStore.houses.values()) if (Math.abs(hh.x - drawCx) < viewHalfW + 60 && Math.abs(hh.y - drawCy) < viewHalfH + 60) storedNear.push(hh);
            fillPlaced.length = 0;
            for (const hh of storedNear) fillPlaced.push({ x: hh.x, y: hh.y });
            const drawDriveway = (ax: number, ay: number, ux: number, uy: number, nx: number, ny: number, side: number, aC: number, offset: number) => {
              const P = (a: number, d: number) => runPt(ax, ay, ux, uy, nx, ny, side, a, d);
              // concrete strip: curb apron -> over sidewalk -> beside the house to near its back
              polyWorld([P(aC - 2.9, 8.5), P(aC + 2.9, 8.5), P(aC + 2.9, offset + 9.5), P(aC - 2.9, offset + 9.5)], '#a39a86', 'rgba(74,68,54,0.65)');
              polyWorld([P(aC - 2.9, 8.5), P(aC + 2.9, 8.5), P(aC + 2.9, 10.6), P(aC - 2.9, 10.6)], '#8f8672'); // curb apron
              for (const d of [15, 21, 27, offset + 3]) {
                if (d > offset + 8.5) continue;
                const [x1, y1] = P(aC - 2.9, d); const [x2, y2] = P(aC + 2.9, d);
                lineWorld(x1, y1, x2, y2, 'rgba(90,84,70,0.40)', 0.16); // expansion joints
              }
            };
            const drawLot = (ax: number, ay: number, ux: number, uy: number, nx: number, ny: number, side: number, aC: number, depthC: number) => {
              const P = (a: number, d: number) => runPt(ax, ay, ux, uy, nx, ny, side, a, d);
              // entrance drive through the gap in the house row
              polyWorld([P(aC - 3.6, 8.5), P(aC + 3.6, 8.5), P(aC + 3.6, depthC - 8.5), P(aC - 3.6, depthC - 8.5)], '#6a7076', 'rgba(40,44,48,0.5)');
              // lot asphalt behind the houses
              polyWorld([P(aC - 19, depthC - 8.5), P(aC + 19, depthC - 8.5), P(aC + 19, depthC + 8.5), P(aC - 19, depthC + 8.5)], '#596066', 'rgba(40,44,48,0.65)');
              // stall lines both rows, center aisle between
              for (let si = -5; si <= 5; si++) {
                const a = aC + si * 3.6;
                let [x1, y1] = P(a, depthC - 8.5); let [x2, y2] = P(a, depthC - 2.6);
                lineWorld(x1, y1, x2, y2, 'rgba(245,247,244,0.55)', 0.15);
                [x1, y1] = P(a, depthC + 2.6); [x2, y2] = P(a, depthC + 8.5);
                lineWorld(x1, y1, x2, y2, 'rgba(245,247,244,0.55)', 0.15);
              }
              const [ax1, ay1] = P(aC - 17, depthC); const [ax2, ay2] = P(aC + 17, depthC);
              lineWorld(ax1, ay1, ax2, ay2, 'rgba(232,185,58,0.35)', 0.16); // aisle line
            };
            const tryHouse = (gx: number, gy: number): boolean => {
              if (Math.abs(gx - drawCx) > viewHalfW || Math.abs(gy - drawCy) > viewHalfH) return false;
              // v493: this house already stands here -- draw the
              // remembered one, never re-decide it away.
              const already = storedNear.find((hh) => Math.hypot(hh.x - gx, hh.y - gy) < 3);
              if (already) {
                const ak = 'h:' + Math.round(already.x) + ',' + Math.round(already.y);
                if (!drawnStore.has(ak)) {
                  drawnStore.add(ak);
                  drawnHouseRects.push({ x: already.x, y: already.y + 1.3, half: 8.8 });
                  const [ahx, ahy] = toScreen(already.x, already.y);
                  drawBuilding3D(sq, ahx, ahy, 22 * pxPerM, 0.12, true);
                }
                return true;
              }
              if (fillPlaced.some((q) => Math.abs(q.x - gx) < 23 && Math.abs(q.y - gy) < 23)) return false;
              if (housePlaced.some((q) => Math.abs(q.x - gx) < q.s / 2 + 12 && Math.abs(q.y - gy) < q.s / 2 + 12)) return false;
              if (businessLists.some((list) => list.some((g) => Math.hypot(g.x - gx, g.y - gy) < 27))) return false;
              if (inNoFill(gx, gy)) return false;
              if (trailerRef.current.some((g) => Math.hypot(g.x - gx, g.y - gy) < 260)) return false;
              if (inParkGrounds(gx, gy) || nearFunPark(gx, gy)) return false;
              if (!clearOfStreets(gx, gy)) return false;
              // v490: never put a house in a mid-block lot or on a driveway
              for (const r of lotRects) {
                const a = (gx - r.ax) * r.ux + (gy - r.ay) * r.uy;
                const d = ((gx - r.ax) * r.nx + (gy - r.ay) * r.ny) * r.side;
                if (Math.abs(a - r.alongC) < r.halfAlong + 10 && d > r.depthC - r.halfDepth - 10 && d < r.depthC + r.halfDepth + 10) return false;
              }
              if (driveCenters.some((q) => Math.hypot(q.x - gx, q.y - gy) < 17)) return false;
              fillPlaced.push({ x: gx, y: gy });
              const hk = Math.round(gx) + ',' + Math.round(gy);
              hStore.houses.set(hk, { x: gx, y: gy });
              storedNear.push({ x: gx, y: gy });
              drawnStore.add('h:' + hk);
              drawnHouseRects.push({ x: gx, y: gy + 1.3, half: 8.8 });
              const [hx, hy] = toScreen(gx, gy);
              const unit = 22 * pxPerM;
              drawBuilding3D(sq, hx, hy, unit, 0.12, true); // face south, front down, clean base, no slabs
              return true;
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
                const offset = 19.1 + 11 * (Math.abs(nx) + Math.abs(ny)); // v502 front wall 19.1m off centerline: behind the sidewalk, mid-block (v497 used exactly 18.5, so the <18.5 clearance test failed on float rounding and NO lined houses/driveways placed at all)
                const spacing = 23 / Math.max(Math.abs(ux), Math.abs(uy));
                // v490 mid-block parking lots first (so the house row
                // leaves the entrance gap and no house lands in a lot):
                // behind the houses, only where the block has room --
                // lot center 40m+ from every street, corners 27m+,
                // no house/business/park/water in the way.
                const lots: Array<{ along: number; side: number }> = [];
                if (len > 130) {
                  for (const side of [1, -1]) {
                    for (let along0 = 62; along0 < len - 42; along0 += 118) {
                      const lotAlong = along0 + hash2(ax + along0 * side, ay - side * 17) * 34 - 17;
                      if (hash2(ax * 0.37 + lotAlong, ay * 0.37 + side * 91) > 0.62) continue;
                      const depthC = offset + 21; // v502 lot near edge just behind the house backs (offset+11), not pushed into the next street
                      const [cxL, cyL] = runPt(ax, ay, ux, uy, nx, ny, side, lotAlong, depthC);
                      if (Math.abs(cxL - drawCx) > viewHalfW || Math.abs(cyL - drawCy) > viewHalfH) continue;
                      // v493: lot already placed here -- redraw it as-is
                      const storedLot = [...hStore.lots.values()].find((r) => Math.hypot(r.x - cxL, r.y - cyL) < 46);
                      if (storedLot) {
                        const lk = 'l:' + Math.round(storedLot.x) + ',' + Math.round(storedLot.y);
                        if (!drawnStore.has(lk)) { drawnStore.add(lk); drawLot(storedLot.ax, storedLot.ay, storedLot.ux, storedLot.uy, storedLot.nx, storedLot.ny, storedLot.side, storedLot.alongC, storedLot.depthC); }
                        lotRects.push(storedLot);
                        lots.push({ along: lotAlong, side });
                        continue;
                      }
                      if (streetDist(cxL, cyL) < 34) continue; // v502 shallow block: no room behind the houses (was 40 -- with the deeper v497 house offset almost no block qualified, lots vanished)
                      let roomOk = true;
                      for (const [da, dd] of [[-19, -8.5], [19, -8.5], [-19, 8.5], [19, 8.5], [0, 8.5]] as const) {
                        const [qx, qy] = runPt(ax, ay, ux, uy, nx, ny, side, lotAlong + da, depthC + dd);
                        if (streetDist(qx, qy) < 24 || inNoFill(qx, qy)) { roomOk = false; break; } // v502 corners behind sidewalk + house row, clear of every street
                      }
                      if (!roomOk || inNoFill(cxL, cyL)) continue;
                      if (businessLists.some((list) => list.some((g) => Math.hypot(g.x - cxL, g.y - cyL) < 46))) continue;
                      if (trailerRef.current.some((g) => Math.hypot(g.x - cxL, g.y - cyL) < 260)) continue;
                      if (inParkGrounds(cxL, cyL) || nearFunPark(cxL, cyL)) continue;
                      const houseInLot = (hx: number, hy: number, pad: number) => {
                        const a = (hx - ax) * ux + (hy - ay) * uy;
                        const d = ((hx - ax) * nx + (hy - ay) * ny) * side;
                        return Math.abs(a - lotAlong) < 19 + pad && d > depthC - 8.5 - pad && d < depthC + 8.5 + pad;
                      };
                      if (fillPlaced.some((q) => houseInLot(q.x, q.y, 11))) continue;
                      if (housePlaced.some((q) => houseInLot(q.x, q.y, q.s / 2))) continue;
                      if (lotRects.some((r) => Math.hypot(r.cx - cxL, r.cy - cyL) < 46)) continue; // one lot per mid-block
                      lotRects.push({ ax, ay, ux, uy, nx, ny, side, alongC: lotAlong, depthC, halfAlong: 19, halfDepth: 8.5, cx: cxL, cy: cyL });
                      lots.push({ along: lotAlong, side });
                      drawLot(ax, ay, ux, uy, nx, ny, side, lotAlong, depthC);
                      const lotSpotStart = parkSpots.length;
                      const [ex, ey] = runPt(ax, ay, ux, uy, nx, ny, side, lotAlong, 8.4);
                      for (let si = -5; si < 5; si++) {
                        for (const rowSide of [-1, 1]) {
                          const [sx2, sy2] = runPt(ax, ay, ux, uy, nx, ny, side, lotAlong + (si + 0.5) * 3.6, depthC + rowSide * 5.4);
                          // nose toward the aisle, some backed in
                          const faceAisle = Math.atan2(-ny * side * rowSide, -nx * side * rowSide);
                          parkSpots.push({ x: sx2, y: sy2, ang: faceAisle + (hash2(sx2, sy2) < 0.4 ? Math.PI : 0), kind: 'lot', ex, ey });
                        }
                      }
                      const lotRec = { x: cxL, y: cyL, ax, ay, ux, uy, nx, ny, side, alongC: lotAlong, depthC, halfAlong: 19, halfDepth: 8.5, cx: cxL, cy: cyL, spots: parkSpots.slice(lotSpotStart) };
                      hStore.lots.set(Math.round(cxL) + ',' + Math.round(cyL), lotRec);
                      drawnStore.add('l:' + Math.round(cxL) + ',' + Math.round(cyL));
                    }
                  }
                }
                const skipSlot: Record<number, number> = { 1: 0, [-1]: 0 };
                for (let along = spacing / 2; along < len - 8; along += spacing) {
                  for (const side of [1, -1]) {
                    if (skipSlot[side] > 0) { skipSlot[side]--; continue; } // driveway lot beside the last house
                    if (lots.some((l) => l.side === side && Math.abs(l.along - along) < 13)) continue; // lot entrance gap
                    const gx = ax + ux * along + nx * side * offset;
                    const gy = ay + uy * along + ny * side * offset;
                    if (!tryHouse(gx, gy)) continue;
                    // v490 driveway on the side of some houses: the
                    // next lot over stays empty, concrete beside this
                    // house, car spot recorded for the spawner.
                    const dAlong = along + spacing;
                    if (dAlong >= len - 8) continue;
                    if (hash2(Math.round(gx) * 3.1, Math.round(gy) * 7.7) >= 0.34) continue;
                    if (lots.some((l) => l.side === side && Math.abs(l.along - dAlong) < 17)) continue;
                    const [dx, dy] = runPt(ax, ay, ux, uy, nx, ny, side, dAlong, offset);
                    // v493: driveway already placed here -- redraw as-is
                    const storedDrive = [...hStore.drives.values()].find((r) => Math.hypot(r.x - dx, r.y - dy) < 10);
                    if (storedDrive) {
                      const dk = 'd:' + Math.round(storedDrive.x) + ',' + Math.round(storedDrive.y);
                      if (!drawnStore.has(dk)) { drawnStore.add(dk); drawDriveway(storedDrive.ax, storedDrive.ay, storedDrive.ux, storedDrive.uy, storedDrive.nx, storedDrive.ny, storedDrive.side, storedDrive.aC, storedDrive.offset); }
                      driveCenters.push({ x: storedDrive.x, y: storedDrive.y });
                      skipSlot[side] = 1;
                      continue;
                    }
                    if (!driveStripClear(ax, ay, ux, uy, nx, ny, side, dAlong - spacing * 0.26, offset) || inNoFill(dx, dy)) continue; // v502 driveway pavement test (see driveStripClear)
                    if (businessLists.some((list) => list.some((g) => Math.hypot(g.x - dx, g.y - dy) < 27))) continue;
                    if (housePlaced.some((q) => Math.hypot(q.x - dx, q.y - dy) < q.s / 2 + 14)) continue;
                    if (fillPlaced.some((q) => Math.hypot(q.x - dx, q.y - dy) < 19)) continue;
                    drawDriveway(ax, ay, ux, uy, nx, ny, side, dAlong - spacing * 0.26, offset); // strip hugs the house side
                    driveCenters.push({ x: dx, y: dy });
                    const [px3, py3] = runPt(ax, ay, ux, uy, nx, ny, side, dAlong - spacing * 0.26, offset + 1);
                    const [ex, ey] = runPt(ax, ay, ux, uy, nx, ny, side, dAlong - spacing * 0.26, 8.4);
                    const faceStreet = Math.atan2(-ny * side, -nx * side);
                    const driveSpot = { x: px3, y: py3, ang: faceStreet + (hash2(dx, dy) < 0.5 ? 0 : Math.PI), kind: 'driveway', ex, ey };
                    parkSpots.push(driveSpot);
                    hStore.drives.set(Math.round(dx) + ',' + Math.round(dy), { x: dx, y: dy, ax, ay, ux, uy, nx, ny, side, aC: dAlong - spacing * 0.26, offset, spot: driveSpot });
                    drawnStore.add('d:' + Math.round(dx) + ',' + Math.round(dy));
                    skipSlot[side] = 1;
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
            // v493: redraw every remembered lot/driveway/house in the
            // bake area even if this bake's road window did not
            // generate it -- once standing, it stays standing.
            for (const r of hStore.lots.values()) {
              if (Math.abs(r.x - drawCx) > viewHalfW + 30 || Math.abs(r.y - drawCy) > viewHalfH + 30) continue;
              const lk = 'l:' + Math.round(r.x) + ',' + Math.round(r.y);
              if (!drawnStore.has(lk)) { drawnStore.add(lk); drawLot(r.ax, r.ay, r.ux, r.uy, r.nx, r.ny, r.side, r.alongC, r.depthC); }
            }
            for (const r of hStore.drives.values()) {
              if (Math.abs(r.x - drawCx) > viewHalfW + 30 || Math.abs(r.y - drawCy) > viewHalfH + 30) continue;
              const dk = 'd:' + Math.round(r.x) + ',' + Math.round(r.y);
              if (!drawnStore.has(dk)) { drawnStore.add(dk); drawDriveway(r.ax, r.ay, r.ux, r.uy, r.nx, r.ny, r.side, r.aC, r.offset); }
            }
            for (const hh of storedNear) {
              if (Math.abs(hh.x - drawCx) > viewHalfW || Math.abs(hh.y - drawCy) > viewHalfH) continue;
              const hk2 = 'h:' + Math.round(hh.x) + ',' + Math.round(hh.y);
              if (drawnStore.has(hk2)) continue;
              drawnStore.add(hk2);
              drawnHouseRects.push({ x: hh.x, y: hh.y + 1.3, half: 8.8 });
              const [hhx, hhy] = toScreen(hh.x, hh.y);
              drawBuilding3D(sq, hhx, hhy, 22 * pxPerM, 0.12, true);
            }
            // car spots from the remembered driveways/lots (stable
            // across bakes, not just this bake's strip)
            const storeSpots: typeof parkSpots = [];
            for (const r of hStore.drives.values()) if (Math.hypot(r.x - drawCx, r.y - drawCy) < 320) storeSpots.push(r.spot);
            for (const r of hStore.lots.values()) if (Math.hypot(r.x - drawCx, r.y - drawCy) < 320) storeSpots.push(...r.spots);
            parkSpotsRef.current = storeSpots.length ? storeSpots : parkSpots; // v490 driveway/lot car spots for the spawner
          }
        }
        // v270: mobile homes are houses too -- record their drawn
        // rectangles with the same placement rules the mobile-home
        // drawing below uses, then publish every house rectangle.
        if (images.get('house-mobile')?.complete) {
          for (const g of trailerRef.current) {
            if (Math.abs(g.x - drawCx) > viewHalfW + 160 || Math.abs(g.y - drawCy) > viewHalfH + 160) continue;
            for (let row = -4; row <= 4; row++) for (let col = -5; col <= 5; col++) {
              const mx = g.x + col * 25; const my = g.y + row * 28;
              if (Math.abs(mx - drawCx) > viewHalfW || Math.abs(my - drawCy) > viewHalfH) continue;
              if (nearestRoadPt(mx, my, roadsRef.current).d < 31 /* v497 24m mobile home: edge 19m+ off centerline, off street+sidewalk */) continue;
              if (terrainRef.current.some((tt) => ['water','river','lake','pond','ocean'].includes(tt.kind) && (()=>{let ins=false;const poly=tt.polygon;for(let a=0,b=poly.length-1;a<poly.length;b=a++){const [xi,yi]=poly[a];const [xj,yj]=poly[b];if(((yi>my)!==(yj>my))&&(mx<(xj-xi)*(my-yi)/(yj-yi)+xi))ins=!ins;}return ins;})())) continue;
              drawnHouseRects.push({ x: mx, y: my + 1.4, half: 9.6 });
            }
          }
        }
        setHouseRects(drawnHouseRects);
        };
        // BAKE: paint terrain+streets+buildings once into a saved picture,
        // slide it while moving. Re-bake when camera nears edge / zoom / new tiles.
        const BAKE_M = 900;
        const bake = bakeRef.current;
        let imgsReady = 0;
        images.forEach((im) => { if (im.complete && im.naturalWidth > 0) imgsReady++; });
        // v339: sprite/data-driven re-bakes batched to at most one
        // per 12s (was a full 8MP re-bake per decoded sprite / tile
        // batch while walking = the lag spikes). Camera-edge moves
        // reuse the old bake shifted, redrawing only the exposed
        // strip instead of the whole picture.
        const dataStale = !!bake && (bake.imgs !== imgsReady ||
          bake.roads !== roadsRef.current.length || bake.terrain !== terrainRef.current.length ||
          bake.buildings !== buildingsRef.current.length || bake.funParks !== funParkRef.current.length ||
          bake.trailers !== trailerRef.current.length || bake.labels !== labelsRef.current.length);
        const softStale = dataStale && performance.now() - (bake?.at || 0) > 12000; // v339: full re-bake at most every 12s; edge moves shift-reuse meanwhile
        const edgeOut = !!bake && (Math.abs(cx - bake.cx) * pxPerM >= BAKE_M - 60 || Math.abs(cy - bake.cy) * pxPerM >= BAKE_M - 60);
        const hardInvalid = !bake || bake.pxPerM !== pxPerM || (bake as any).scale !== renderScale;
        if (hardInvalid || softStale || edgeOut) {
          const bw2 = Math.round((w + BAKE_M * 2) * renderScale), bh2 = Math.round((h + BAKE_M * 2) * renderScale);
          const bc = document.createElement('canvas');
          bc.width = bw2; bc.height = bh2;
          const bctx = bc.getContext('2d');
          if (bctx) {
            const mainCtx = ctx;
            ctx = bctx; drawCx = cx; drawCy = cy; drawW = w + BAKE_M * 2; drawH = h + BAKE_M * 2;
            ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
            const shiftX = bake && !hardInvalid && !softStale ? -(cx - bake.cx) * pxPerM : 0;
            const shiftY = bake && !hardInvalid && !softStale ? (cy - bake.cy) * pxPerM : 0;
            const canShift = !!bake && !hardInvalid && !softStale && Math.abs(shiftX) < w + BAKE_M * 2 && Math.abs(shiftY) < h + BAKE_M * 2;
            if (canShift && bake) {
              ctx.drawImage(bake.canvas, shiftX, shiftY, w + BAKE_M * 2, h + BAKE_M * 2);
              // redraw only the exposed L-shaped strip
              ctx.beginPath();
              if (shiftX > 0) ctx.rect(0, 0, shiftX, h + BAKE_M * 2);
              if (shiftX < 0) ctx.rect(w + BAKE_M * 2 + shiftX, 0, -shiftX, h + BAKE_M * 2);
              if (shiftY > 0) ctx.rect(0, 0, w + BAKE_M * 2, shiftY);
              if (shiftY < 0) ctx.rect(0, h + BAKE_M * 2 + shiftY, w + BAKE_M * 2, -shiftY);
              ctx.clip();
              ctx.fillStyle = '#bfb9a8'; ctx.fillRect(0, 0, w + BAKE_M * 2, h + BAKE_M * 2);
              drawStatic();
            } else {
              ctx.fillStyle = '#bfb9a8'; ctx.fillRect(0, 0, w + BAKE_M * 2, h + BAKE_M * 2);
              drawStatic();
            }
            ctx = mainCtx; drawCx = cx; drawCy = cy; drawW = w; drawH = h;
            bakeRef.current = { canvas: bc, cx, cy, pxPerM, roads: roadsRef.current.length, terrain: terrainRef.current.length, buildings: buildingsRef.current.length, imgs: imgsReady, funParks: funParkRef.current.length, trailers: trailerRef.current.length, labels: labelsRef.current.length, at: canShift ? (bake?.at || performance.now()) : performance.now(), scale: renderScale } as any;
          }
        }
        if (bakeRef.current) {
          const b = bakeRef.current;
          const srcX = (BAKE_M + (cx - b.cx) * pxPerM) * renderScale;
          const srcY = (BAKE_M - (cy - b.cy) * pxPerM) * renderScale;
          ctx.drawImage(b.canvas, srcX, srcY, w * renderScale, h * renderScale, 0, 0, w, h);
        } else {
          drawStatic();
        }
        perfMark('bake');
        // v501 STREET LINES STAY (his order): double-yellow center
        // lines + white dashed lane lines drawn LIVE every frame on
        // top of the bake, so they are always part of the street --
        // no stale bake, shift-reuse strip, parking-lot paint or
        // re-bake can erase a stretch of them. Crosswalks (drawn
        // next) still paint over them at intersections. Batched:
        // one path for yellow, one for white dashes, roads near
        // the screen only.
        if (!undergroundRef.current) {
          const lvHalfW = w / 2 / pxPerM + 80, lvHalfH = h / 2 / pxPerM + 80;
          const lvRoads: number[][][] = [];
          for (const line of roadsRef.current) {
            for (let i = 0; i + 1 < line.length; i++) {
              const [ax, ay] = line[i]; const [bx, by] = line[i + 1];
              if (Math.max(ax, bx) < cx - lvHalfW || Math.min(ax, bx) > cx + lvHalfW) continue;
              if (Math.max(ay, by) < cy - lvHalfH || Math.min(ay, by) > cy + lvHalfH) continue;
              lvRoads.push(line); break;
            }
          }
          const lvPath = (off: number) => {
            for (const line of lvRoads) {
              const ol = offsetLine(line, off);
              ol.forEach(([x, y], i) => { const [sx, sy] = toScreen(x, y); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); });
            }
          };
          ctx.lineJoin = 'round'; ctx.lineCap = 'round';
          ctx.beginPath(); lvPath(0.7); lvPath(-0.7);
          ctx.lineWidth = Math.max(0.38 * pxPerM, 1.6); ctx.strokeStyle = 'rgba(232,185,58,0.95)'; ctx.setLineDash([]); ctx.stroke();
          ctx.beginPath(); lvPath(5.2); lvPath(-5.2);
          ctx.lineWidth = Math.max(0.38 * pxPerM, 1.6); ctx.strokeStyle = 'rgba(245,247,244,0.94)';
          ctx.setLineDash([2.4 * pxPerM, 2.2 * pxPerM]); ctx.stroke(); ctx.setLineDash([]);
        }
        // v492 GPS LINE in the game: routed along the real roads
        // from the player to the building icon he pressed on the
        // pause map. Re-routes as he moves, pin + distance at the
        // building, edge arrow when it is off screen, clears on
        // arrival.
        if (gpsRef.current.active && !undergroundRef.current) {
          const gps = gpsRef.current;
          const heroG = heroRef.current;
          const dDest = Math.hypot(gps.x - heroG.x, gps.y - heroG.y);
          if (dDest < 22) {
            gps.active = false; gps.route = [];
            weaponRef.current.msg = 'GPS · ARRIVED ' + gps.label; weaponRef.current.msgUntil = performance.now() + 3000;
          } else {
            if (gps.roads !== roadsRef.current || Math.hypot(heroG.x - gps.fromX, heroG.y - gps.fromY) > 35 || (performance.now() - gps.routeAt > 4000 && Math.hypot(heroG.x - gps.fromX, heroG.y - gps.fromY) > 12)) computeGpsRoute();
            const route: Array<[number, number]> = gps.route.length > 1 ? gps.route : [[heroG.x, heroG.y], [gps.x, gps.y]];
            const drawRoute = (style: string, width: number, dash: number[], off: number) => {
              ctx.beginPath();
              route.forEach(([rx, ry], i) => { const [sx, sy] = toScreen(rx, ry); if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy); });
              ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
              ctx.setLineDash(dash); ctx.lineDashOffset = off; ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
            };
            drawRoute('rgba(8,28,66,0.88)', Math.max(9, 2.1 * pxPerM), [], 0);
            drawRoute('#1e9bff', Math.max(5.5, 1.25 * pxPerM), [], 0);
            drawRoute('rgba(255,255,255,0.95)', Math.max(2.4, 0.5 * pxPerM), [16, 14], -(performance.now() / 28) % 30); // moving dashes toward the building
            // destination pin + label
            const [dxs, dys] = toScreen(gps.x, gps.y);
            const bob = Math.sin(performance.now() / 300) * 3;
            if (dxs > -70 && dxs < w + 70 && dys > -90 && dys < h + 70) {
              ctx.beginPath(); ctx.arc(dxs, dys, Math.max(13, 2.6 * pxPerM), 0, Math.PI * 2);
              ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 3.4; ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(dxs, dys - 6 + bob); ctx.lineTo(dxs - 13, dys - 34 + bob); ctx.lineTo(dxs + 13, dys - 34 + bob); ctx.closePath();
              ctx.fillStyle = gps.color; ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4; ctx.stroke();
              ctx.beginPath(); ctx.arc(dxs, dys - 40 + bob, 17, 0, Math.PI * 2);
              ctx.fillStyle = gps.color; ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
              ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff'; ctx.font = 'bold 16px sans-serif';
              ctx.fillText(gps.glyph, dxs, dys - 39 + bob);
              ctx.font = 'bold 13px sans-serif'; ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.lineWidth = 4;
              const pinTxt = gps.label + ' · ' + (dDest >= 1000 ? (dDest / 1000).toFixed(1) + 'km' : Math.round(dDest) + 'm');
              ctx.strokeText(pinTxt, dxs, dys - 66 + bob); ctx.fillStyle = '#ffffff'; ctx.fillText(pinTxt, dxs, dys - 66 + bob);
            } else {
              // edge arrow toward the next stretch of route
              let nxt: [number, number] = [gps.x, gps.y];
              for (const pt of route) { if (Math.hypot(pt[0] - heroG.x, pt[1] - heroG.y) > 26) { nxt = pt; break; } }
              const [nxs, nys] = toScreen(nxt[0], nxt[1]);
              const angE = Math.atan2(nys - h / 2, nxs - w / 2);
              const ex = Math.max(42, Math.min(w - 42, w / 2 + Math.cos(angE) * (w / 2 - 42)));
              const ey = Math.max(170, Math.min(h - 270, h / 2 + Math.sin(angE) * (h / 2 - 220)));
              ctx.save(); ctx.translate(ex, ey); ctx.rotate(angE);
              ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-12, -13); ctx.lineTo(-6, 0); ctx.lineTo(-12, 13); ctx.closePath();
              ctx.fillStyle = '#1e9bff'; ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6; ctx.stroke(); ctx.restore();
              ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 12px sans-serif';
              ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.lineWidth = 4;
              const eTxt = gps.label + ' ' + (dDest >= 1000 ? (dDest / 1000).toFixed(1) + 'km' : Math.round(dDest) + 'm');
              ctx.strokeText(eTxt, ex, ey + 26); ctx.fillStyle = '#ffffff'; ctx.fillText(eTxt, ex, ey + 26);
            }
            // GPS pill under the pause button
            const pillTxt = '➤ GPS · ' + gps.label + ' · ' + (gps.dist >= 1000 ? (gps.dist / 1000).toFixed(1) + 'km' : Math.round(gps.dist) + 'm');
            ctx.font = 'bold 14px sans-serif';
            const pillW = ctx.measureText(pillTxt).width + 30;
            ctx.beginPath(); ctx.roundRect(w / 2 - pillW / 2 - 26, 148, pillW, 30, 15);
            ctx.fillStyle = 'rgba(8,28,66,0.88)'; ctx.fill(); ctx.strokeStyle = '#1e9bff'; ctx.lineWidth = 2.2; ctx.stroke();
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff';
            ctx.fillText(pillTxt, w / 2 - 26, 164);
          }
        }
        // v503 CROSSWALK LINES STAY (his order): part of the street,
        // drawn live every frame like the lane lines. They were
        // disappearing because (1) a stale intersection list (new
        // tiles / origin shift) skipped the whole draw until the
        // people pass recomputed it later, and (2) junctions were
        // culled by a fixed 140px margin -- zoomed in, the junction
        // center sat off-screen while its crosswalk was on-screen.
        // Now: recompute here first if stale, cull per crosswalk
        // with a zoom-scaled margin.
        if (!undergroundRef.current && roadsRef.current.length && (!intersectionsRef.current || intersectionsRef.current.roads !== roadsRef.current)) {
          const nodes503 = new Map<string, { x: number; y: number; lines: Set<number>; arms: Map<number, { dx: number; dy: number }> }>();
          roadsRef.current.forEach((line, li) => {
            for (let i = 0; i < line.length; i++) {
              const [x, y] = line[i];
              const key = Math.round(x / 2) + ':' + Math.round(y / 2);
              let node = nodes503.get(key);
              if (!node) { node = { x, y, lines: new Set(), arms: new Map() }; nodes503.set(key, node); }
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
          const list503: { x: number; y: number; arms: { dx: number; dy: number }[] }[] = [];
          for (const node of nodes503.values()) {
            if (node.lines.size < 2 || node.arms.size < 3) continue;
            if (list503.some((q) => Math.hypot(q.x - node.x, q.y - node.y) < 40)) continue;
            list503.push({ x: node.x, y: node.y, arms: [...node.arms.values()].slice(0, 5) });
          }
          intersectionsRef.current = { roads: roadsRef.current, list: list503 };
        }
        if (!undergroundRef.current && intersectionsRef.current && intersectionsRef.current.roads === roadsRef.current) {
          const cwMargin = 34 * pxPerM + 60; // v503 zoom-scaled: crosswalk on-screen = drawn
          for (const jn of intersectionsRef.current.list) {
            const [jx, jy] = toScreen(jn.x, jn.y);
            if (jx < -cwMargin || jy < -cwMargin || jx > w + cwMargin || jy > h + cwMargin) continue;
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
        // v309 STREET LIGHTS: real lamp posts along the streets.
        // Placed by arc length every 24m, alternating sides, pole on
        // the sidewalk 13.2m from the centerline (asphalt ends 10m,
        // sidewalk ends 17m), arm reaching over the curb. Skipped
        // near intersections/crosswalks and inside house rectangles,
        // deduped 20m. Cached per 40m camera cell, near camera only.
        const streetLamps: Array<{ x: number; y: number; dx: number; dy: number }> = (() => {
          if (undergroundRef.current) return [];
          const viewR2 = Math.hypot(w, h) / pxPerM / 2 + 80;
          const key = roadsRef.current.length + '|' + Math.round(cx / 40) + '|' + Math.round(cy / 40) + '|' + Math.round(pxPerM * 2);
          const cached = lampCacheRef.current;
          if (cached && cached.key === key) return cached.lamps;
          const lamps: Array<{ x: number; y: number; dx: number; dy: number }> = [];
          const jns = (intersectionsRef.current && intersectionsRef.current.roads === roadsRef.current) ? intersectionsRef.current.list : [];
          for (const line of roadsRef.current) {
            if (lamps.length >= 160 || line.length < 2) continue;
            // skip whole line if far from camera
            let nearLine = false;
            for (const [lx0, ly0] of line) { if (Math.abs(lx0 - cx) < viewR2 + 120 && Math.abs(ly0 - cy) < viewR2 + 120) { nearLine = true; break; } }
            if (!nearLine) continue;
            const hash = Math.abs(Math.sin(line[0][0] * 12.9898 + line[0][1] * 78.233) * 43758.5453) % 1;
            let acc = 0; let nextAt = 8 + hash * 20; let idx = hash > 0.5 ? 1 : 0;
            for (let seg = 0; seg + 1 < line.length && lamps.length < 160; seg++) {
              const [ax, ay] = line[seg]; const [bx, by] = line[seg + 1];
              const segLen = Math.hypot(bx - ax, by - ay);
              if (segLen < 0.5) continue;
              const ux = (bx - ax) / segLen, uy = (by - ay) / segLen;
              while (nextAt <= acc + segLen) {
                const tt = (nextAt - acc) / segLen;
                const px0 = ax + (bx - ax) * tt, py0 = ay + (by - ay) * tt;
                const side = idx % 2 ? 1 : -1; idx++; nextAt += 24;
                const nx = -uy * side, ny = ux * side;
                const lx = px0 + nx * 13.2, ly = py0 + ny * 13.2;
                if (Math.abs(lx - cx) > viewR2 || Math.abs(ly - cy) > viewR2) continue;
                if (lamps.some((q) => Math.hypot(q.x - lx, q.y - ly) < 20)) continue;
                if (jns.some((j) => Math.hypot(j.x - lx, j.y - ly) < 19)) continue;
                if (houseRectsRef.current.some((r) => Math.abs(lx - r.x) < r.half + 1.5 && Math.abs(ly - r.y) < r.half + 1.5)) continue;
                lamps.push({ x: lx, y: ly, dx: -nx, dy: -ny });
              }
              acc += segLen;
            }
          }
          lampCacheRef.current = { key, lamps };
          return lamps;
        })();
        // lamp posts (visible day + night; glow comes after the tint)
        if (!undergroundRef.current) {
          const poleH = Math.max(24, Math.min(58, 3.4 * pxPerM));
          const armLen = Math.max(14, Math.min(44, 2.7 * pxPerM));
          for (const lamp of streetLamps) {
            const [sx, sy] = toScreen(lamp.x, lamp.y);
            if (sx < -90 || sy < -110 || sx > w + 90 || sy > h + 60) continue;
            const adx = lamp.dx, ady = -lamp.dy; // arm dir, screen space
            const hx = sx + adx * armLen, hy = sy - poleH + ady * armLen * 0.35;
            // soft ground shadow
            ctx.fillStyle = 'rgba(10,14,20,0.16)';
            ctx.beginPath(); ctx.ellipse(sx + 5, sy + 3, armLen * 0.55, Math.max(3, 0.32 * pxPerM), Math.atan2(ady, adx), 0, Math.PI * 2); ctx.fill();
            // base + pole
            ctx.fillStyle = '#22272e';
            ctx.beginPath(); ctx.ellipse(sx, sy, Math.max(3, 0.42 * pxPerM), Math.max(2, 0.24 * pxPerM), 0, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#39424c'; ctx.lineCap = 'round';
            ctx.lineWidth = Math.max(3.5, Math.min(6, 0.38 * pxPerM));
            ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx, sy - poleH); ctx.stroke();
            ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(sx - 1.2, sy - 2); ctx.lineTo(sx - 1.2, sy - poleH + 2); ctx.stroke();
            // curved arm over the curb
            ctx.strokeStyle = '#39424c'; ctx.lineWidth = Math.max(3, Math.min(5, 0.30 * pxPerM));
            ctx.beginPath(); ctx.moveTo(sx, sy - poleH);
            ctx.quadraticCurveTo(sx + adx * armLen * 0.55, sy - poleH - 3 + ady * armLen * 0.18, hx, hy); ctx.stroke();
            // lamp head: dark housing + pale lens (warm glow at night)
            ctx.save(); ctx.translate(hx, hy); ctx.rotate(Math.atan2(ady, adx));
            const hl = Math.max(15, Math.min(26, 1.55 * pxPerM));
            ctx.fillStyle = '#23282f';
            ctx.beginPath(); ctx.roundRect(-hl / 2, -3.2, hl, 6.4, 3); ctx.fill();
            ctx.fillStyle = '#f7e7ba';
            ctx.beginPath(); ctx.ellipse(hl * 0.12, 2.6, hl * 0.34, 2.4, 0, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          }
        }
        // car on fire: fire truck comes from the fire station,
        // sprays water from the spout, puts it out, leaves
        if (!undergroundRef.current) {
          const nowF = performance.now();
          const carF = carRef.current;
          if (carFireRef.current.explodedAt && nowF - carFireRef.current.explodedAt > 120000) {
            // pieces burned 2 minutes: wreck finally cleared/restored
            carFireRef.current.onFire = false;
            carFireRef.current.explodedAt = 0;
            carFireRef.current.outAt = nowF;
            carFireRef.current.health = 20;
          }
          if (carFireRef.current.onFire && !carFireRef.current.explodedAt && nowF - carFireRef.current.fireAt > 90000) {
            // fire grew slow for 90 seconds, then blows up fast:
            // big blast, people around die and catch on fire
            carFireRef.current.explodedAt = nowF;
            carFireRef.current.fireAt = nowF;
            weaponRef.current.blasts.push({ x: carF.x, y: carF.y, at: nowF }); // fireball + debris over the wreck
            for (const c of [...(copCarsRef.current as any[]), ...allVehicles().filter((v: any) => v !== carF)]) {
              if (Math.hypot(c.x - carF.x, c.y - carF.y) < 34 && !c.onFire) { c.onFire = true; c.fireAt = nowF; }
            }
            for (const q of peopleRef.current as any[]) {
              if (Math.hypot(q.x - carF.x, q.y - carF.y) < 30) {
                q.health = 0; q.dead = true; q.act = 'dead'; q.deadAt = nowF; q.onFire = true; q.fireAt = nowF;
              }
            }
          }
          // v268: explosion fireball, flames and smoke for his car
          // are drawn ON TOP of the wreck with the car sprite below
          // (drawing them here put them BEHIND the car -- it looked
          // intact red after blowing up).
          let ft = fireTruckRef.current as any;
          const burningCop = () => [...allVehicles().filter((v: any) => v !== carRef.current), ...(copCarsRef.current as any[])].find((c: any) => c.onFire); // v280: parked pickup/sedan fires too
          if (!ft && (carFireRef.current.onFire || burningCop())) {
            const tgt0 = carFireRef.current.onFire ? carF : burningCop();
            let hx = tgt0.x + 170, hy = tgt0.y; let bestD = Infinity;
            for (const h of fireRef.current) { const d = Math.hypot(h.x - tgt0.x, h.y - tgt0.y); if (d < bestD) { bestD = d; hx = h.x; hy = h.y; } }
            fireTruckRef.current = ft = { x: hx, y: hy, stage: 'come', until: 0, homeX: hx, homeY: hy, t: nowF, angle: 0, target: carFireRef.current.onFire ? 'car' : tgt0 };
          }
          if (ft) {
            const dtF = Math.min(0.1, Math.max(0, (nowF - ft.t) / 1000)); ft.t = nowF;
            const moveTo = (tx: number, ty: number, spd: number, arrive = 1.5) => {
              const dx = tx - ft.x, dy = ty - ft.y; const d = Math.hypot(dx, dy);
              if (d < arrive) return true;
              // v497 fire truck queues behind vehicles too (its spray
              // spot is 13m off the burning car, outside this range)
              const ftBlocked = [...(copCarsRef.current as any[]), ...allVehicles()].some((o: any) => { const ox = o.x - ft.x, oy = o.y - ft.y; const od = Math.hypot(ox, oy); return od < 9.5 && (ox * dx + oy * dy) / (d * (od || 1)) > 0.4; });
              if (ftBlocked && d > 4) return false;
              const step = Math.min(d, spd * dtF);
              // v499 steer around houses, never through; if a house
              // blocks the exact spot, close enough counts as arrived
              const moved = steerVehMove(ft, tx, ty, step);
              if (!moved) return d < 18;
              return Math.hypot(tx - ft.x, ty - ft.y) < arrive;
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
              if (moveTo(tgt.x + 13, tgt.y, 26, 4)) { ft.stage = 'spray'; ft.until = nowF + 4500; }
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
                  if (!carFireRef.current.explodedAt) carFireRef.current.health = 45; // wreck stays wrecked, just not burning
                } else {
                  tgt.onFire = false;
                  tgt.outAt = nowF;
                }
                // another car still burning: go spray that one next
                ft.stage = (carFireRef.current.onFire || burningCop()) ? 'come' : 'leave';
              }
            } else if (ft.stage === 'leave') {
              if (moveTo(ft.homeX, ft.homeY, 26, 15) || Math.hypot(ft.x - heroRef.current.x, ft.y - heroRef.current.y) > 250) fireTruckRef.current = null;
            }
            const ftImg = images.get('fire-truck');
            if (ftImg && ftImg.complete && fireTruckRef.current) {
              const [sx2, sy2] = toScreen(ft.x, ft.y);
              const len = 12 * pxPerM;
              ctx.save(); ctx.translate(sx2, sy2); ctx.rotate(-ft.angle + Math.PI / 2);
              ctx.drawImage(ftImg, -len / 2, -len / 2, len, len);
              if (ftImg.naturalWidth > 0) drawnVehicles.add(ft); // v341
              ctx.restore();
              ctx.fillStyle = Math.floor(nowF / 250) % 2 ? 'rgba(255,40,40,0.9)' : 'rgba(40,80,255,0.9)';
              ctx.beginPath(); ctx.arc(sx2, sy2 - len * 0.30, Math.max(3, len * 0.06), 0, Math.PI * 2); ctx.fill();
            }
          }
        }
        // cop cars patrol the streets around the player
        if (!undergroundRef.current) {
          const nowC = performance.now();
          const dtC = Math.min(0.1, Math.max(0, (nowC - ((draw as any)._copT || nowC)) / 1000)); (draw as any)._copT = nowC; // v483 clock runs even with no cop cars (water)
          const cops = copCarsRef.current as any[];
          const heroC = heroRef.current;
          // v507 NO POPPING UP: while they lost him (searching the red
          // circle / countdown running) no new cop cars spawn around
          // him -- the ones already here patrol/search the circle
          // until another cop spots him. Patrol cars also spawn
          // farther out so they don't pop in on screen.
          const searching507 = wantedRef.current.level > 0 && !wantedRef.current.seenNow && nowC - wantedRef.current.lastSeenAt > 4000;
          const wantCars = wantedRef.current.level > 0 ? [0,2,4,4,5,6][wantedRef.current.level] : 3; if (!searching507 && cops.length < Math.max(3, wantCars)) {
            for (const line of roadsRef.current) {
              if (cops.length >= Math.max(3, wantCars)) break;
              for (let seg = 0; seg + 1 < line.length; seg += 3) {
                const [ax, ay] = line[seg];
                const d = Math.hypot(ax - heroC.x, ay - heroC.y);
                if (d > (wantedRef.current.level > 0 ? 55 : 110) && d < 200 && !cops.some((c) => Math.hypot(c.x - ax, c.y - ay) < 50)) {
                  cops.push({ x: ax, y: ay, tx: line[seg + 1][0], ty: line[seg + 1][1], angle: 0, t: nowC });
                  break;
                }
              }
            }
          }
          // v483 WANTED SIRENS response: foot cops/SWAT/military,
          // SWAT truck, helicopter, military vehicles, and on water
          // police boats + Coast Guard + Navy. Escape unseen: sirens drop.
          {
            const w = wantedRef.current;
            if (playerRef.current.deadUntil > nowC && w.level > 0) { w.level = 0; w.points = 0; w.hotR = 0; w.outSince = 0; wantedUnitsRef.current = []; }
            if (w.level > 0) {
              if (!crimeRef.current) crimeRef.current = { violator: 'player', x: heroC.x, y: heroC.y, kind: 'wanted', at: nowC, until: nowC + 90000 };
              crimeRef.current.until = nowC + 90000;
              const units = wantedUnitsRef.current;
              const foot = (peopleRef.current as any[]).filter((q) => q.act === 'copChase' && !q.chaseTarget && !q.dead);
              // v485 INVISIBLE SIGHT: cop/military people + vehicles
              // see in a cone where they face (close = all around),
              // buildings block foot sight. Break sight + leave the
              // hot circle: stay out 2 minutes, circle shrinks to
              // clear and the icons drop down with it.
              const sight = (u: any, range: number) => {
                const dxs = heroC.x - u.x, dys = heroC.y - u.y; const ds = Math.hypot(dxs, dys);
                if (ds > range) return false;
                if (ds > 13) { let da = Math.atan2(dys, dxs) - (u.angle || 0); while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2; if (Math.abs(da) > 1.05) return false; }
                if (!u.type) for (let d = 4; d < ds - 2; d += 3) if (inAnyBuilding(u.x + dxs / (ds || 1) * d, u.y + dys / (ds || 1) * d)) return false;
                return true;
              };
              const lawPeople = (peopleRef.current as any[]).filter((q) => !q.dead && (q.officer || q.wantedRole || (q.kind >= 134 && q.kind <= 149)));
              const seenBy = lawPeople.some((u: any) => sight(u, 58)) || cops.some((u: any) => sight(u, 72)) || units.some((u: any) => sight(u, u.type === 'heli' ? 100 : 72)); w.seenNow = seenBy; // v507 spotted = alerted again, spawning may resume
              if (!w.hotMaxR) { w.hotMaxR = 80 + w.level * 25; w.hotR = w.hotMaxR; w.hotX = w.lastX; w.hotY = w.lastY; }
              if (seenBy) { w.lastSeenAt = nowC; w.lastX = heroC.x; w.lastY = heroC.y; w.hotX = heroC.x; w.hotY = heroC.y; w.hotMaxR = 80 + w.level * 25; w.hotR = w.hotMaxR; w.outSince = 0; }
              else if (Math.hypot(heroC.x - w.hotX, heroC.y - w.hotY) <= w.hotR) { w.outSince = 0; } // still in the hot zone: they keep searching it
              else {
                if (!w.outSince) { w.outSince = nowC; w.hotLevel = w.level; }
                const frac = Math.min(1, (nowC - w.outSince) / 120000); // 2 minutes out
                w.hotR = w.hotMaxR * (1 - frac);
                const nl = frac >= 1 ? 0 : Math.max(1, Math.ceil(w.hotLevel * (1 - frac)));
                if (nl < w.level) { w.level = nl; w.points = [0,1,3,6,10,15][w.level]; weaponRef.current.msg = w.level === 0 ? 'ESCAPED' : 'WANTED DOWN'; weaponRef.current.msgUntil = nowC + 2600; }
                if (w.level === 0) { w.hotR = 0; w.outSince = 0; crimeRef.current = null; wantedUnitsRef.current = []; for (const q of foot) q.actUntil = nowC; }
              }
              // hot circle drawn on the world (red ring, shrinks)
              if (w.level > 0 && w.hotR > 2) {
                const [hxs, hys] = toScreen(w.hotX, w.hotY); const hr = w.hotR * pxPerM;
                ctx.fillStyle = 'rgba(255,40,40,0.07)'; ctx.beginPath(); ctx.arc(hxs, hys, hr, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = Math.floor(nowC / 400) % 2 ? 'rgba(255,50,50,0.85)' : 'rgba(255,140,40,0.85)'; ctx.lineWidth = 3; ctx.setLineDash([14, 9]); ctx.beginPath(); ctx.arc(hxs, hys, hr, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
                ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.lineWidth = 3;
                const hotLabel = w.outSince ? 'HOT ZONE · ' + Math.ceil((120000 - (nowC - w.outSince)) / 1000) + 's' : 'HOT ZONE';
                ctx.strokeText(hotLabel, hxs, hys - hr - 8); ctx.fillText(hotLabel, hxs, hys - hr - 8);
              }
            }
            if (w.level > 0) {
              const lv = w.level;
              const heroBoat = carRef.current.driving && ['rowboat','fishingboat','speedboat','pontoon','yacht','sailboat','tugboat','cargoship'].includes(carRef.current.kind);
              const onWater = heroBoat || rawInWater(heroC.x, heroC.y);
              // foot composition by sirens
              const roles: string[] = lv >= 5 ? ['military','military','military','military','swat','swat','cop','cop','cop','cop','cop','cop'] : lv === 4 ? ['swat','swat','cop','cop','cop','cop','cop','cop'] : lv === 3 ? ['swat','swat','cop','cop','cop','cop'] : lv === 2 ? ['cop','cop','cop','cop'] : ['cop','cop'];
              const footNow = (peopleRef.current as any[]).filter((q) => q.act === 'copChase' && !q.chaseTarget && !q.dead);
              if (!onWater && w.seenNow && footNow.length < roles.length && nowC - w.spawnAt > 900) { // v507 no new foot cops popping up while searching/countdown
                w.spawnAt = nowC;
                const role = roles.find((r) => footNow.filter((q) => (q.wantedRole || 'cop') === r).length < roles.filter((x) => x === r).length) || 'cop';
                let spot: number[] | null = null;
                for (const line of roadsRef.current) { for (const pt of line) { const d = Math.hypot(pt[0] - heroC.x, pt[1] - heroC.y); if (d > 34 && d < 72 && !rawInWater(pt[0], pt[1])) { spot = pt; break; } } if (spot) break; }
                if (!spot) { const a = Math.random() * Math.PI * 2; spot = [heroC.x + Math.cos(a) * 48, heroC.y + Math.sin(a) * 48]; }
                const milKinds = [134,136,146,144,138,140];
                const kind = role === 'swat' ? 144 + (footNow.length % 2) : role === 'military' ? milKinds[footNow.length % milKinds.length] + (footNow.length % 2) : 0;
                (peopleRef.current as any[]).push({ x: spot[0], y: spot[1], tx: heroC.x, ty: heroC.y, kind, officer: role === 'cop', wantedRole: role, personality: 'busy', speed: 2.1, health: role === 'cop' ? 100 : 170, dead: false, act: 'copChase', actUntil: nowC + 60000, angle: Math.atan2(heroC.y - spot[1], heroC.x - spot[0]) });
              }
              // vehicle units by sirens (+ water units even on water)
              const wantUnits: Array<{ type: string; img: string; label: string; len: number; stop: number; speed: number }> = [];
              if (lv >= 3 && !onWater) wantUnits.push({ type: 'swat', img: 'swattruck-black', label: 'SWAT', len: 12.3, stop: 15, speed: 17 });
              if (lv >= 4) wantUnits.push({ type: 'heli', img: lv >= 5 ? 'policehelicopter-darkblue' : 'policehelicopter-blue', label: lv >= 5 ? 'MILITARY HELI' : 'POLICE HELI', len: 14.1, stop: 19, speed: 30 });
              if (lv >= 5 && !onWater) { wantUnits.push({ type: 'military', img: 'humvee-olive', label: 'MILITARY', len: 8.6, stop: 14, speed: 18 }); wantUnits.push({ type: 'military2', img: 'militarytruck-olive', label: 'MILITARY', len: 13.6, stop: 17, speed: 15 }); wantUnits.push({ type: 'tank', img: 'tank-olive', label: 'TANK', len: 13.6, stop: 18, speed: 13 }); }
              if (onWater) {
                for (let bi = 0; bi < Math.min(lv, 3); bi++) wantUnits.push({ type: 'boat' + bi, img: 'speedboat-blue', label: 'POLICE BOAT', len: 9.4, stop: 12, speed: 21 });
                if (lv >= 4) wantUnits.push({ type: 'coast', img: 'speedboat-white', label: 'COAST GUARD', len: 9.4, stop: 13, speed: 22 });
                if (lv >= 5) wantUnits.push({ type: 'navy', img: 'tugboat-blue', label: 'NAVY', len: 11.7, stop: 16, speed: 17 });
              }
              const units = wantedUnitsRef.current;
              for (let i = units.length - 1; i >= 0; i--) if (!wantUnits.some((u) => u.type === units[i].type)) units.splice(i, 1);
              for (const spec of wantUnits) {
                let u = units.find((x: any) => x.type === spec.type);
                if (!u && !w.seenNow) continue; // v507 no SWAT/heli/military/boats popping up while searching/countdown -- existing ones search the circle
                if (!u) {
                  let spot: number[] | null = null;
                  for (let tr = 0; tr < 40 && !spot; tr++) { const a = Math.random() * Math.PI * 2; const d = 55 + Math.random() * 45; const px = heroC.x + Math.cos(a) * d, py = heroC.y + Math.sin(a) * d; const waterUnit = spec.type.startsWith('boat') || spec.type === 'coast' || spec.type === 'navy'; if (spec.type === 'heli' || ((waterUnit ? rawInWater(px, py) : !rawInWater(px, py)) && vehHouseHits({ type: spec.type, x: px, y: py, angle: 0 }) === 0)) spot = [px, py]; } // v499 never spawn in a house
                if (!spot) continue;
                  u = { ...spec, x: spot[0], y: spot[1], angle: Math.atan2(heroC.y - spot[1], heroC.x - spot[0]) };
                  units.push(u);
                }
                const seen = nowC - w.lastSeenAt < 4000;
                const txu = seen ? heroC.x : w.hotX + Math.cos(nowC / 9000 + u.type.length * 2.1) * w.hotR * 0.45, tyu = seen ? heroC.y : w.hotY + Math.sin(nowC / 9000 + u.type.length * 2.1) * w.hotR * 0.45; // search the hot circle
                const dxu = txu - u.x, dyu = tyu - u.y; const du = Math.hypot(dxu, dyu) || 1;
                u.angle = Math.atan2(dyu, dxu);
                const uBlocked = u.type !== 'heli' && (performance.now() < (u._holdUntil || 0) || [...(copCarsRef.current as any[]), ...allVehicles(), ...(wantedUnitsRef.current as any[])].some((o: any) => { if (o === u || o.type === 'heli' || (o.alt || 0) > 2.5) return false; const ox = o.x - u.x, oy = o.y - u.y; const od = Math.hypot(ox, oy); return od < u.len * 0.72 + 4.5 && (ox * dxu + oy * dyu) / (du * (od || 1)) > 0.35; }));
                if (du > u.stop && !uBlocked) { const step = Math.min(du - u.stop, u.speed * dtC); if (u.type === 'heli') { u.x += dxu / du * step; u.y += dyu / du * step; } else steerVehMove(u, txu, tyu, step, (u.type.startsWith('boat') || u.type === 'coast' || u.type === 'navy') ? (x: number, y: number) => !rawInWater(x, y) : undefined); } // v499 ground/water units steer around houses, boats stay in water
                const img = images.get(u.img);
                if (img && img.complete && img.naturalWidth > 0) {
                  const [sxu, syu] = toScreen(u.x, u.y); const len = u.len * pxPerM;
                  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(sxu + 5, syu + (u.type === 'heli' ? 26 : 6), len / 2.6, len / 3.4, 0, 0, Math.PI * 2); ctx.fill();
                  ctx.save(); ctx.translate(sxu, syu - (u.type === 'heli' ? 22 : 0)); ctx.rotate(-u.angle + Math.PI / 2); ctx.drawImage(img, -len / 2, -len / 2, len, len); ctx.restore();
                  if (u.type === 'heli') { ctx.save(); ctx.translate(sxu, syu - 22); ctx.rotate(nowC / 28); ctx.strokeStyle = 'rgba(20,20,20,0.75)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-len * 0.62, 0); ctx.lineTo(len * 0.62, 0); ctx.stroke(); ctx.restore(); }
                  ctx.fillStyle = Math.floor(nowC / 220) % 2 ? 'rgba(255,40,40,0.95)' : 'rgba(40,90,255,0.95)'; ctx.beginPath(); ctx.arc(sxu, syu - (u.type === 'heli' ? 22 : 0) - len * 0.24, Math.max(3.5, len * 0.06), 0, Math.PI * 2); ctx.fill();
                  ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.lineWidth = 3; const ly = syu - (u.type === 'heli' ? 22 : 0) - len * 0.34; ctx.strokeText(u.label, sxu, ly); ctx.fillText(u.label, sxu, ly);
                }
              }
            }
          }
          const copImg = images.get('cop-car');
          for (let i = cops.length - 1; i >= 0; i--) {
            const c = cops[i]; c.t = nowC;
            if (!c.onFire && !c.explodedAt && !c.stolen && Math.hypot(c.x - heroC.x, c.y - heroC.y) > 260) { cops.splice(i, 1); continue; }
            const stolenDriver = (peopleRef.current as any[]).find((q) => q.criminal && !q.dead && q.act === 'drive');
            if (stolenDriver && !c.onFire && cops.indexOf(c) === cops.findIndex((c2) => !c2.onFire)) { c.tx = stolenDriver.x; c.ty = stolenDriver.y; c.chasingStolen = true; } else c.chasingStolen = false;
            // v316 LAW RESPONSE: nearest cop car drives to the
            // violator (player / criminal / gang / dealer -- anybody
            // who violates), stops, officer jumps out and chases on
            // foot. While the officer is out the car stays parked,
            // lights flashing; he gets back in when it's done.
            const crime = crimeRef.current;
            const crimeLive = crime && crime.until > nowC && (crime.violator === 'player' ? playerRef.current.deadUntil <= nowC : crime.violator && !crime.violator.dead && (peopleRef.current as any[]).includes(crime.violator) && !(crime.violator.gang && (crime.violator.violatedUntil || 0) <= nowC)); // v341 peaceful gang: no cop-car dispatch
            if (crime && !crimeLive && !c.officerOut) crimeRef.current = null;
            const respN = crimeLive && crime.violator === 'player' && wantedRef.current.level > 0 ? [0,2,4,4,5,6][wantedRef.current.level] : 1;
            const isResponder = crimeLive && !c.stolen && !c.onFire && !c.explodedAt && cops.filter((c2) => !c2.stolen && !c2.onFire && !c2.explodedAt).sort((a, b) => Math.hypot(a.x - crime.x, a.y - crime.y) - Math.hypot(b.x - crime.x, b.y - crime.y)).slice(0, respN).includes(c);
            c.responding = !!isResponder || !!c.officerOut;
            if (c.officerOut) {
              // parked while officer is on foot; if he is gone/dead, resume
              if (c.officerOut.dead || !(peopleRef.current as any[]).includes(c.officerOut)) { c.officerOut = undefined; c.responding = false; }
            } else if (isResponder) {
              const wSeen = wantedRef.current.level === 0 || nowC - wantedRef.current.lastSeenAt < 4000;
              let vx = crime.violator === 'player' ? (wSeen ? heroC.x : wantedRef.current.lastX) : crime.violator.x;
              let vy = crime.violator === 'player' ? (wSeen ? heroC.y : wantedRef.current.lastY) : crime.violator.y;
              // v507 UNSTICK: a responder that hasn't moved in 4s
              // (wedged on a house/car -- his screenshot) backs off
              // to a side detour point, then comes at the target
              // from another angle instead of sitting stuck.
              if (c.detourUntil && nowC < c.detourUntil) { vx = c.detourX; vy = c.detourY; }
              else if (Math.hypot(vx - c.x, vy - c.y) > 16) {
                if (!c._progAt || Math.hypot(c.x - (c._progX ?? c.x), c.y - (c._progY ?? c.y)) > 2.5) { c._progAt = nowC; c._progX = c.x; c._progY = c.y; }
                else if (nowC - c._progAt > 4000) { const da2 = Math.atan2(vy - c.y, vx - c.x) + (c.x + c.y > vx + vy ? 2.2 : -2.2); c.detourX = c.x + Math.cos(da2) * 26; c.detourY = c.y + Math.sin(da2) * 26; c.detourUntil = nowC + 3500; c._progAt = nowC; c._progX = c.x; c._progY = c.y; vx = c.detourX; vy = c.detourY; }
              }
              crime.x = vx; crime.y = vy;
              const vd = Math.hypot(vx - c.x, vy - c.y);
              const violatorDriving = crime.violator === 'player' ? carRef.current.driving && Math.abs(carRef.current.speed || 0) > 6 : crime.violator.act === 'drive';
              if (vd <= 12 && !violatorDriving && !(c.detourUntil && nowC < c.detourUntil)) {
                // stop + officer jumps out the door, chases on foot
                c.angle = Math.atan2(vy - c.y, vx - c.x);
                const side = doorSideFor(c, vx, vy);
                startDoor(c, side, 'out');
                const dp = doorPosFor(c, side);
                const officer: any = { x: dp[0], y: dp[1], tx: vx, ty: vy, kind: 0, officer: true, personality: 'busy', speed: 2.1, health: 100, dead: false, act: 'copChase', actUntil: nowC + 45000, angle: Math.atan2(vy - dp[1], vx - dp[0]), chaseTarget: crime.violator === 'player' ? undefined : crime.violator, copCar: c, doorSide: side };
                (peopleRef.current as any[]).push(officer);
                c.officerOut = officer;
              } else {
                c.tx = vx; c.ty = vy; c.chasingStolen = true; // lights + fast response drive
              }
            }
            const dx = c.tx - c.x, dy = c.ty - c.y; const d = Math.hypot(dx, dy);
            if (c.stolen) {
              // criminal driving it: position synced by criminal logic
            } else if (c.officerOut || (c.resumeAt && nowC < c.resumeAt)) {
              // officer on foot / getting back in: cop car stays parked
            } else if (c.onFire || c.explodedAt) {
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
              // v497 queue: never drive into/onto another vehicle --
              // stop behind it (responders line up instead of piling
              // into the same spot at an intersection)
              const blockedAhead = performance.now() < (c._holdUntil || 0) || [...(copCarsRef.current as any[]), ...allVehicles(), ...(wantedUnitsRef.current as any[])].some((o: any) => {
                if (o === c || o.type === 'heli' || (o.alt || 0) > 2.5) return false;
                const ox = o.x - c.x, oy = o.y - c.y; const od = Math.hypot(ox, oy);
                return od < 8.6 && (ox * dx + oy * dy) / (d * (od || 1)) > 0.35;
              });
              if (!blockedAhead) { const step = Math.min(d, (c.chasingStolen ? 19 : 13) * dtC);
              steerVehMove(c, c.tx, c.ty, step); } // v499 cop cars steer around houses, never through
            }
            if (c.onFire && nowC - c.fireAt > 90000 && !c.explodedAt) {
              c.explodedAt = nowC; c.fireAt = nowC;
              weaponRef.current.blasts.push({ x: c.x, y: c.y, at: nowC }); // fireball + debris over the wreck
              for (const q of peopleRef.current as any[]) {
                if (Math.hypot(q.x - c.x, q.y - c.y) < 30) { q.health = 0; q.dead = true; q.act = 'dead'; q.deadAt = nowC; q.onFire = true; q.fireAt = nowC; }
              }
              for (const c2 of [...(copCarsRef.current as any[]), ...allVehicles()]) {
                if (c2 !== c && Math.hypot(c2.x - c.x, c2.y - c.y) < 34 && !c2.onFire && !c2.explodedAt) { c2.onFire = true; c2.fireAt = nowC; }
              }
            }
            if (c.explodedAt && nowC - c.explodedAt > 120000) { c.onFire = false; c.explodedAt = 0; c.health = 100; c.outAt = nowC; } // burn-out done, restored
            if (copImg && copImg.complete) {
              const [sx, sy] = toScreen(c.x, c.y);
              const len = 8.9 * pxPerM; // v496 cop car visible length matches sedan
              const wrecked = !!c.explodedAt;
              if (wrecked) { // scorch mark + blown-off debris around it
                ctx.fillStyle = 'rgba(12,10,9,0.38)';
                ctx.beginPath(); ctx.ellipse(sx, sy + len * 0.06, len * 0.62, len * 0.42, 0, 0, Math.PI * 2); ctx.fill();
                for (let di = 0; di < 9; di++) {
                  const da = di * 2.399, dd = len * (0.42 + (di % 4) * 0.13);
                  ctx.fillStyle = di % 3 ? 'rgba(28,25,23,0.95)' : 'rgba(70,64,58,0.95)';
                  ctx.save(); ctx.translate(sx + Math.cos(da) * dd, sy + Math.sin(da) * dd * 0.62); ctx.rotate(da);
                  ctx.fillRect(-len * 0.055, -len * 0.028, len * 0.11, len * 0.056); ctx.restore();
                }
              }
              ctx.save(); ctx.translate(sx, sy); ctx.rotate(-c.angle + Math.PI / 2 + (wrecked ? 0.16 : 0));
              if (wrecked) { const bounce = Math.max(0, 1 - (nowC - c.explodedAt) / 550); ctx.scale(1 + Math.sin(bounce * Math.PI) * 0.10, 0.90); } // blown crooked + squashed
              ctx.fillStyle = 'rgba(0,0,0,0.35)';
              ctx.beginPath(); ctx.ellipse(4, 6, len / 2.6, len / 2, 0, 0, Math.PI * 2); ctx.fill();
              ctx.drawImage(wrecked ? wreckSprite(copImg) : copImg, -len / 2, -len / 2, len, len);
              if (copImg.naturalWidth > 0) drawnVehicles.add(c); // v341
              if (wrecked) { // ash patches + crumpled lines on the burnt body
                ctx.fillStyle = 'rgba(135,126,114,0.65)';
                ctx.beginPath(); ctx.ellipse(-len * 0.10, -len * 0.16, len * 0.13, len * 0.08, 0.5, 0, Math.PI * 2); ctx.fill();
                ctx.beginPath(); ctx.ellipse(len * 0.12, len * 0.20, len * 0.10, len * 0.07, -0.4, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = Math.max(1.5, len * 0.02);
                ctx.beginPath(); ctx.moveTo(-len * 0.18, -len * 0.30); ctx.lineTo(len * 0.05, -len * 0.05); ctx.lineTo(-len * 0.08, len * 0.18); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(len * 0.16, -len * 0.12); ctx.lineTo(len * 0.02, len * 0.10); ctx.lineTo(len * 0.15, len * 0.32); ctx.stroke();
              }
              ctx.restore();
              if (!wrecked && doorAge(c) < 1400) { // v316 GTA flat door on the cop car, officer in/out
                const open = doorOpenAmt(c); const side = c.doorSide || 1;
                ctx.save(); ctx.translate(sx, sy); ctx.rotate(-c.angle);
                ctx.translate(len * 0.14, side * len * 0.19); ctx.rotate(-side * open * 1.15);
                ctx.fillStyle = '#e8e8ec'; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = Math.max(1, len * 0.008);
                ctx.beginPath(); ctx.rect(-len * 0.24, -Math.max(3, len * 0.06) / 2, len * 0.24, Math.max(3, len * 0.06)); ctx.fill(); ctx.stroke();
                ctx.restore();
              }
              if ((c.chasingStolen || c.responding) && !wrecked) { ctx.fillStyle = Math.floor(nowC / 200) % 2 ? 'rgba(255,40,40,0.95)' : 'rgba(40,80,255,0.95)'; ctx.beginPath(); ctx.arc(sx, sy - len * 0.28, Math.max(3, len * 0.07), 0, Math.PI * 2); ctx.fill(); }
              if (c.onFire) { // big flames ON TOP of the car
                for (let fi = 0; fi < 11; fi++) {
                  const ph = (nowC / 170 + fi * 0.61) % 1;
                  ctx.fillStyle = fi % 4 === 0 ? 'rgba(255,190,50,0.85)' : fi % 2 ? 'rgba(255,130,0,0.82)' : 'rgba(240,70,0,0.85)';
                  const flx = sx + ((fi % 5) - 2) * len * 0.13 + Math.sin(fi * 2.2 + nowC / 210) * len * 0.05;
                  const fly = sy - len * 0.02 - ph * len * 0.30;
                  const frx = len * 0.10 * (1 - ph * 0.45), fry = len * 0.21 * (1 - ph * 0.35);
                  ctx.beginPath(); // teardrop flame, pointed tip
                  ctx.moveTo(flx, fly - fry);
                  ctx.quadraticCurveTo(flx + frx, fly - fry * 0.1, flx + frx * 0.82, fly + fry * 0.62);
                  ctx.quadraticCurveTo(flx, fly + fry, flx - frx * 0.82, fly + fry * 0.62);
                  ctx.quadraticCurveTo(flx - frx, fly - fry * 0.1, flx, fly - fry);
                  ctx.fill();
                }
              }
              if (!wrecked && !c.onFire && c.maxHealth && c.health < c.maxHealth * 0.45) { // v497 damaged cop car smokes before it burns
                for (let si2 = 0; si2 < 4; si2++) {
                  const ph = (nowC / 1300 + si2 * 0.27) % 1;
                  ctx.fillStyle = `rgba(70,70,73,${(0.36 * (1 - ph)).toFixed(3)})`;
                  ctx.beginPath();
                  ctx.ellipse(sx + Math.sin(si2 * 2.7 + nowC / 700) * len * 0.11 + ph * len * 0.16, sy - len * (0.24 + ph * 0.48), len * (0.11 + ph * 0.16), len * (0.08 + ph * 0.11), 0, 0, Math.PI * 2);
                  ctx.fill();
                }
              }
              if (wrecked) { // smoke keeps pouring off the wreck
                for (let si2 = 0; si2 < 4; si2++) {
                  const ph = (nowC / 1500 + si2 * 0.27) % 1;
                  ctx.fillStyle = `rgba(55,55,58,${(0.34 * (1 - ph)).toFixed(3)})`;
                  ctx.beginPath();
                  ctx.ellipse(sx + Math.sin(si2 * 2.7 + nowC / 700) * len * 0.13 + ph * len * 0.17, sy - len * (0.25 + ph * 0.50), len * (0.12 + ph * 0.17), len * (0.09 + ph * 0.12), 0, 0, Math.PI * 2);
                  ctx.fill();
                }
              }
            }
          }
        }
        resolveVehicleCollisions(); // v497 cops/responders/fire truck separated before anything else draws
        // blood pools: over the street layer, under people and vehicles
        if (!undergroundRef.current) {
          for (const q of peopleRef.current as any[]) {
            if (!q.dead || q.drowned) continue; // v425 drowned: no blood pool
            const [bx, by] = toScreen(q.x, q.y);
            const size = 4.4 * pxPerM;
            const grow = Math.min(1, (performance.now() - (q.deadAt || performance.now())) / 6000);
            const flatAge = q.flattened ? performance.now() - (q.deadAt || performance.now()) : 0;
            const flatFade = q.flattened && flatAge > 55000 ? Math.max(0, 1 - (flatAge - 55000) / 5000) : 1; // v364 flattened body fades out after ~55s
            ctx.save(); ctx.globalAlpha = flatFade;
            // v430 small pool tight under the body (was ~2x body length
            // wide, offset below it, so bodies looked floating on it).
            // Centered on the torso, just past the body's outline.
            ctx.fillStyle = 'rgba(150,10,15,0.78)';
            ctx.beginPath(); ctx.ellipse(bx, by + size * 0.04, size * (0.14 + 0.24 * grow) * (q.flattened ? 1.55 : 1), size * (0.07 + 0.11 * grow) * (q.flattened ? 1.3 : 1), q.flattened ? -(q.flatAngle || 0) : 0, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(110,5,10,0.85)';
            ctx.beginPath(); ctx.ellipse(bx - size * 0.07 * grow, by + size * 0.06, size * 0.20 * grow * (q.flattened ? 1.5 : 1), size * 0.10 * grow, 0.4, 0, Math.PI * 2); ctx.fill();
            if (q.flattened) { // v364 squashed flat on the ground, under tracks/drum as it passes
              const fimg = personSheet(q);
              if (fimg && fimg.complete) {
                const fa = q.flatAngle || 0; const s8 = Math.PI / 8;
                const frow = fa > -s8 && fa <= s8 ? 3 : fa > s8 && fa <= 3 * s8 ? 6 : fa > 3 * s8 && fa <= 5 * s8 ? 1 : fa > 5 * s8 && fa <= 7 * s8 ? 7 : fa > 7 * s8 || fa <= -7 * s8 ? 2 : fa > -7 * s8 && fa <= -5 * s8 ? 5 : fa > -5 * s8 && fa <= -3 * s8 ? 0 : 4;
                ctx.translate(bx, by); ctx.rotate(Math.PI / 2 - fa); ctx.scale(1.45, 0.30);
                ctx.drawImage(fimg, 0, frow * 128, 128, 128, -size / 2, -size / 2, size, size);
              }
            }
            ctx.restore();
          }
        }
        perfMark('preVehicles');
        // v280-v282 PICKUP TRUCKS: regular cab short bed + long bed +
        // dually (wide rear fenders, dual rear wheels), parked along
        // street edges around the player (blue/red/white/black),
        // recycled when far. Same enter/drive/damage/fire/wreck
        // path as the sedan -- carRef/carFireRef point at whichever
        // vehicle he is using, each carries its own fire fields.
        if (!undergroundRef.current) {
          const heroP = heroRef.current;
          const trucks = pickupsRef.current as any[];
          // v491: NO parked cars on the street (his order) -- his
          // sedan starts in the nearest driveway / parking-lot spot,
          // never at the curb. Waits until spots are baked; if he
          // touches it first, it stays his.
          const sedan0 = sedanRef.current;
          if (sedan0 && !sedan0._spotParked && !sedan0.driving && !sedan0.stolen && parkSpotsRef.current.length) {
            let bestSp: any = null; let bestSpD = 170;
            for (const sp of parkSpotsRef.current) {
              const dd = Math.hypot(sp.x - heroP.x, sp.y - heroP.y);
              if (dd > 12 && dd < bestSpD && vehHouseHits({ kind: 'sedan', x: sp.x, y: sp.y, angle: sp.ang }) === 0) { bestSpD = dd; bestSp = sp; } // v499 not in a house
            }
            if (bestSp) {
              sedan0._spotParked = true;
              sedan0.x = bestSp.x; sedan0.y = bestSp.y; sedan0.angle = bestSp.ang;
            }
          }
          for (let i = trucks.length - 1; i >= 0; i--) {
            const t = trucks[i];
            const tDist = Math.hypot(t.x - heroP.x, t.y - heroP.y);
            const tOffScreen = Math.abs(t.x - cx) > w / 2 / pxPerM + 20 || Math.abs(t.y - cy) > h / 2 / pxPerM + 20; // v484 frustum: never recycle on screen
            if (t !== carRef.current && !t.stolen && !t.onFire && (tDist > 320 || (tDist > 260 && tOffScreen))) trucks.splice(i, 1);
          }
          if (trucks.length < 75 && performance.now() - ((trucks as any)._scanAt || 0) > 2000) { // v491 driveway/lot spots only keep filling after first fill (adds capped 24/scan below)
            (trucks as any)._scanAt = performance.now();
            // nearest street segments first, spread around the player
            const colors = ['blue', 'red', 'white', 'black'];
            // v491: NO parked cars on the street -- the curb-row
            // candidates are gone. Parked vehicles spawn ONLY in
            // driveway and parking-lot spots (below). Traffic still
            // drives the streets; nothing sits parked on them.
            const cand: Array<{ x: number; y: number; ang: number; d: number; segLen: number; spot?: string }> = [];
            // v490 driveway + mid-block lot spots near the player:
            // same spot keeps its car (deterministic hash), some
            // driveways/stalls stay empty like real life.
            const nearSpots = parkSpotsRef.current.filter((sp) => Math.hypot(sp.x - heroP.x, sp.y - heroP.y) < 190);
            for (const sp of nearSpots) {
              const d = Math.hypot(sp.x - heroP.x, sp.y - heroP.y);
              if (d < 14 || d > 170) continue;
              const hh = (() => { const n = Math.sin(sp.x * 127.1 + sp.y * 311.7) * 43758.5453; return n - Math.floor(n); })();
              if (hh > (sp.kind === 'driveway' ? 0.76 : 0.60)) continue; // v491 spots are the only parked source now
              cand.push({ x: sp.x, y: sp.y, ang: sp.ang, d, segLen: 0, spot: sp.kind });
            }
            cand.sort((a, b) => a.d - b.d);
            // v484 frustum culling: after the first fill, spawn only
            // outside the visible rect (+14m) so vehicles never pop
            // in on screen; first fill (near-empty world) may use
            // in-view spots so streets start populated like GTA.
            // v493: in-view first fill ONLY at load. The old code
            // re-ran first fill whenever few cars were near and fell
            // back to in-view spots when zoomed out -- cars popped in
            // on screen while walking. Now: spawn off-screen or wait.
            const vehRoadN = trucks.filter((t: any) => !['rowboat','fishingboat','speedboat','pontoon','yacht','sailboat','tugboat','cargoship','policehelicopter','newshelicopter','medicalhelicopter','militaryhelicopter','tourhelicopter','cargohelicopter','smallplane','seaplane','jet','cargoplane','fighterjet','cropduster','glider','biplane'].includes(t.kind)).length;
            if (vehRoadN >= 4) (trucks as any)._vehEverFilled = true;
            const vehFirstFill = vehRoadN < 4 && !(trucks as any)._vehEverFilled; // road vehicles only: aircraft/boats spawning first must not block the street first-fill
            const vehCand = vehFirstFill ? cand : cand.filter((c) => Math.abs(c.x - cx) > w / 2 / pxPerM + 14 || Math.abs(c.y - cy) > h / 2 / pxPerM + 14);
            const vehUseCand = vehCand; // v493 no in-view fallback: nothing pops in on screen

            // v484 GTA VEHICLE SPAWN LOGIC (his order, GTA spawn
            // screenshots): the old fixed rare-slot cycle + 22-way
            // common mix is replaced by 5 logics working together:
            // 1) NEIGHBORHOOD ZONES -- kind picked from a weighted
            //    population pool for the area type at the spawn
            //    point (downtown/wealthy, industrial/docks,
            //    rural/farm, highway, suburb, beach/coast, military,
            //    emergency, school, airport, gang, commercial,
            //    park, car lot, casino/club, trailer, prison...),
            //    detected from the same placed-building POI refs +
            //    terrain kinds the civilian/military region pools
            //    use. A low-weight everyday background pool mixes
            //    into every zone, and a slow global rare rotation
            //    (8% of spawns, cycling all 108 rare kinds) keeps
            //    every kind reachable somewhere, rare stays rare.
            // 2) TIME OF DAY -- weights shift with the game clock:
            //    commuter/commercial peak day, school bus at school
            //    hours, delivery/food day+evening, bikes and
            //    convertibles day, gang/tuner/street-racer up at
            //    night, work trucks down at night.
            // 3) MEMORY POOL (same-car effect) -- the last ~8 kinds
            //    spawned nearby + the player's current vehicle kind
            //    bias new spawns (x3 weight in-pool, 14% direct
            //    pool pick) so same/similar cars cluster like GTA.
            //    Pool rotates when the player moves 250m+ to a new
            //    area. Heavy/emergency/military kinds never leak
            //    out of their zones through the pool.
            // 4) SCRIPTED/STATIC spawns -- police SUV/bike + SWAT
            //    at police stations, fire chief SUV at fire
            //    stations, coroner van at hospitals (no plain
            //    ambulance/fire-truck parked kind exists; the
            //    responder systems are untouched), school bus at
            //    schools, taxi/bus at airports + hotels,
            //    construction at industrial/quarry, military at
            //    bases, hearse at church/cemetery. One static kind
            //    per spot (no same kind within 60m).
            // 5) CAMERA FRUSTUM CULLING -- after the first fill,
            //    parked vehicles only spawn outside the visible
            //    rect (+14m margin) so nothing pops in on screen;
            //    far vehicles recycle at 320m, or 260m when already
            //    off-screen behind the player. Cap stays 518.
            const vehHash = (n: number) => { let x = (n * 2654435761) >>> 0; x ^= x >> 13; x = (x * 2246822519) >>> 0; x ^= x >> 15; return (x >>> 0) / 4294967296; };
            const VEH_RARE = ['semi','icecream','rv','garbagetruck','streetsweeper','buckettruck','armoredtruck','hearse','limousine','golfcart','forklift','luxurysuv','offroadsuv','policesuv','mailtruck','deliverytruck','schoolbus','citybus','foodtruck','newsvan','militarytruck','luxurysedan','sportsedan','electricsedan','convertible','coupe','musclecar','sportscar','supercar','lowrider','classiccar','hotrod','humvee','militaryjeep','apc','tank','militaryambulance','missilelauncher','militarymotorcycle','cementmixer','cranetruck','bulldozer','excavator','wheelloader','steamroller','backhoe','telehandler','swattruck','policemotorcycle','firechiefsuv','hazmattruck','coronervan','hardtopcoupe','fastbackcoupe','ttopcoupe','liftbackcoupe','grandtourer','shootingbrake','twodoorsedan','utecoupe','streetracer','driftcar','dragcar','rallycar','stancecar','widebodycar','turbocoupe','classicroadster','classicgt','classicracecar','vintagecoupe','vintageconvertible','classicmuscleroadster','prewarroadster','classicrallycar','cruisermotorcycle','chopper','sportbike','dirtbike','scooter','moped','touringbicycle','bicycle','atv','sidebyside','dunebuggy','offroadtruck','rockcrawler','monstertruck','bajatruck','mudtruck','ponycar','bigblockcoupe','hemicoupe','streetmachine','prostreet','gasser','sleepersedan','musclewagon','trike','hypercar','roadstersupercar','tracksupercar','electrichypercar','v12supercar','twinturbosupercar','carbonsupercar','wingsupercar'];
            const VEH_GANG = [[41.67398,-83.55053],[41.66540,-83.54186],[41.66823,-83.56569],[41.62795,-83.56267],[41.65942,-83.53197],[41.65108,-83.59225],[33.96178,-118.35653],[33.97458,-118.30042],[33.89569,-118.22436],[33.94128,-118.23903],[33.76672,-118.19240],[41.74100,-87.66200],[41.77900,-87.64400],[41.76200,-87.61200],[41.89900,-87.76500],[41.64450,-83.56350],[41.67800,-83.56800],[41.86200,-87.71000],[41.87800,-87.73200],[41.90350,-87.71800],[41.92300,-87.70900],[41.85650,-87.65650],[41.97100,-87.72700],[41.76100,-87.57500],[41.73500,-87.57500],[41.78300,-87.59600],[41.83100,-87.61700],[41.74200,-87.61200],[41.71200,-87.62600],[35.69380,139.70340],[35.66280,139.73140],[35.72950,139.71090],[34.66270,135.50130],[34.69010,135.19550],[35.16750,136.90860],[33.59350,130.40580],[43.05560,141.35360],[34.39550,132.45590],[22.31930,114.16940],[22.29880,114.17220],[22.27700,114.17300],[22.28000,114.18500],[22.33000,114.16200],[22.31300,114.22600],[22.37100,114.11400],[22.44400,114.02200],[22.45100,114.16400],[24.80910,-107.39400],[20.67670,-103.34750],[32.52250,-117.02800],[31.73940,-106.48690],[25.67200,-100.30900],[26.09210,-98.27790],[19.70600,-101.19500],[16.86340,-99.89010],[21.16190,-86.85150],[38.11570,13.36150],[37.50790,15.08300],[40.85180,14.26810],[40.68240,14.76810],[38.11130,15.66130],[41.11710,16.87190],[41.90280,12.49640],[45.46420,9.19000],[45.07030,7.68690],[-23.66230,-46.77910],[-23.54190,-46.45690],[-23.59590,-46.47920],[-23.45380,-46.53330],[-23.53290,-46.79180],[-23.96180,-46.33220],[-22.90990,-47.06260],[-25.42840,-49.27330],[-23.30450,-51.16960],[-22.85900,-43.27600],[-22.98800,-43.24800],[-22.85600,-43.24200],[-22.88800,-43.26100],[-22.87700,-43.24700],[-22.84500,-43.28400],[-22.94900,-43.36300],[-22.83800,-43.27300],[-22.94500,-43.19100],[-34.03900,18.67300],[-34.04900,18.62300],[-33.96500,18.64200],[-33.93200,18.58900],[-33.94800,18.57400],[-33.96200,18.55200],[-33.98800,18.52700],[-33.98400,18.56800],[-33.99400,18.58900],[-33.98760,18.55560],[-33.96790,18.53500],[-33.96160,18.50530],[-34.01690,18.50780],[-34.04690,18.49810],[-34.06440,18.49530],[-34.05170,18.47280],[-34.07580,18.46330],[-34.00220,18.46890],[-1.25900,36.85800],[-1.27200,36.90200],[-1.14500,36.96100],[-1.03300,37.06900],[-0.71700,37.15200],[-0.43700,36.95800],[-0.48700,37.12700],[-0.30300,36.08000],[-0.76600,36.43100],[6.33500,5.60300],[7.07000,6.27000],[6.75000,6.14000],[5.51600,5.75000],[5.89000,5.68000],[6.20000,6.73000],[6.14000,6.79000],[6.21000,7.07000],[6.44000,7.49000],[6.52700,3.35900],[6.44800,3.33300],[6.61900,3.32100],[6.61900,3.51000],[7.37700,3.94700],[7.14700,3.36100],[7.78200,4.54100],[8.13300,4.25800],[7.25700,5.20500],[-39.63960,176.85190],[-39.49280,176.91200],[-38.66230,178.01760],[-39.93010,175.04790],[-40.35230,175.60820],[-38.13680,176.24970],[-37.78700,175.27930],[-41.12400,174.84000],[-46.41320,168.35380],[-36.96800,174.87900],[-36.96700,174.78500],[-36.97700,174.85400],[-36.87800,174.85500],[-41.26000,174.94700],[-41.20900,174.90800],[-35.72500,174.32300],[-37.68700,176.16500],[-43.51700,172.71100],[-33.91700,151.03500],[-33.87200,150.95500],[-33.84900,151.03300],[-33.81500,151.00100],[-33.76800,150.90600],[-33.92000,150.92300],[-32.92700,151.78100],[-34.42400,150.89300],[-35.28100,149.13000],[37.80440,-122.27120],[37.33870,-121.88530],[36.73780,-119.78710],[38.58160,-121.49440],[33.41520,-111.83150],[36.16990,-115.13980],[39.73920,-104.99030],[47.60620,-122.33210],[45.51520,-122.67840],[42.33140,-83.04580],[43.03890,-87.90650],[39.76840,-86.15810],[41.49930,-81.69440],[39.96120,-82.99880],[40.44060,-79.99590],[38.25270,-85.75850],[36.16270,-86.78160],[33.74900,-84.38800],[29.42410,-98.49360],[29.76040,-95.36980],[32.77670,-96.79700],[30.26720,-97.74310],[27.80060,-97.39640],[33.57790,-101.85520],[35.19820,-101.83130],[35.46760,-97.51640],[35.08440,-106.65040],[34.01170,-118.11360],[34.05510,-117.75000],[33.95330,-117.39620],[34.10830,-117.28980],[35.37330,-119.01870],[37.63910,-120.99690],[37.95770,-121.29080],[38.44040,-122.71410],[36.67770,-121.65550],[33.74750,-116.97190],[34.53620,-117.29120],[34.89580,-117.01730],[34.68680,-118.15420],[33.72060,-116.21560],[34.11420,-116.43200],[32.79200,-115.56310],[32.22170,-110.92650],[35.19820,-111.65130],[39.29040,-76.61220],[39.95260,-75.16520],[40.27320,-76.88670],[40.60230,-75.47140],[40.73570,-74.17240],[39.73910,-75.53980],[37.54070,-77.43600],[37.27100,-79.94140],[38.34980,-81.63260],[38.83390,-104.82140],[38.27190,-104.60910],[40.58530,-105.08440],[39.06390,-108.55060],[41.14000,-104.82020],[41.25650,-95.93450],[41.58680,-93.62500],[37.68720,-97.33010],[36.15400,-95.99280],[41.84400,-87.71100],[41.82400,-87.69400],[41.81500,-87.64800],[41.80100,-87.68100],[41.81300,-87.70800],[41.91900,-87.73100],[41.93900,-87.70800],[41.73700,-87.55500],[41.69200,-87.53500]]; // gang territory centers (same list as gang people)
            const VEH_BG: Array<[string, number]> = [['compactsedan',6],['fullsizesedan',5],['hatchback',4],['wagon',3],['compactsuv',5],['midsizesuv',5],['crossover',5],['fullsizesuv',3],['minivan',3],['pickup',4],['electricsuv',2],['electricsedan',2],['passengervan',1.5],['cargovan',1.5],['taxi',0.8]];
            const VEH_ZONES: Record<string, Array<[string, number]>> = {
              downtown: [['luxurysedan',8],['luxurysuv',7],['limousine',3],['convertible',4],['sportscar',5],['coupe',4],['grandtourer',3],['supercar',2.5],['hypercar',0.7],['roadstersupercar',0.8],['v12supercar',0.4],['twinturbosupercar',0.4],['carbonsupercar',0.4],['wingsupercar',0.4],['tracksupercar',0.4],['electrichypercar',0.4],['sportsedan',5],['electricsedan',4],['taxi',6],['citybus',2],['newsvan',1.5],['deliverytruck',2],['mailtruck',1.5],['armoredtruck',0.8],['hearse',0.5],['hardtopcoupe',2],['shootingbrake',1.5],['classiccar',1],['cruisermotorcycle',1],['sportbike',1],['fullsizesuv',3],['threerowsuv',2]],
              industrial: [['semi',5],['boxtruck',6],['cargovan',6],['flatbed',4],['dumptruck',4],['forklift',4],['deliverytruck',5],['pickup',5],['pickupdually',3],['towtruck',2],['garbagetruck',2],['cementmixer',2.5],['cranetruck',1.2],['bulldozer',1.2],['excavator',1.2],['wheelloader',1],['steamroller',0.8],['backhoe',1.2],['telehandler',1],['buckettruck',1.5],['streetsweeper',1],['hazmattruck',0.7],['armoredtruck',1],['passengervan',2],['conversionvan',1],['pickuplong',3]],
              rural: [['pickup',9],['pickuplong',6],['pickupdually',4],['offroadsuv',5],['atv',3],['sidebyside',2],['mudtruck',2.5],['bajatruck',1.5],['offroadtruck',3],['rockcrawler',1.5],['dunebuggy',1.5],['dirtbike',2.5],['wagon',3],['fullsizesuv',3],['flatbed',3],['dumptruck',2],['rv',1.5],['monstertruck',0.5],['cruisermotorcycle',2],['chopper',1.5],['classiccar',1],['utecoupe',2],['conversionvan',2],['minivan',2],['bicycle',1],['threerowsuv',2]],
              highway: [['compactsedan',7],['fullsizesedan',7],['midsizesuv',6],['crossover',6],['semi',4],['citybus',2],['passengervan',3],['minivan',4],['pickup',4],['electricsedan',3],['sportsedan',3],['wagon',3],['hatchback',4],['deliverytruck',2],['rv',1.5],['cruisermotorcycle',2],['sportbike',1.5],['threerowsuv',3],['boxtruck',2]],
              suburb: [['minivan',7],['midsizesuv',7],['compactsuv',6],['crossover',6],['compactsedan',6],['fullsizesedan',5],['wagon',4],['hatchback',4],['pickup',4],['threerowsuv',4],['electricsuv',3],['fullsizesuv',3],['bicycle',2],['scooter',1.5],['conversionvan',2],['passengervan',2],['icecream',0.8],['golfcart',0.5],['electricsedan',2]],
              beach: [['convertible',7],['roadstersupercar',1.5],['classicroadster',2],['scooter',5],['moped',3],['bicycle',5],['touringbicycle',3],['dunebuggy',2.5],['atv',2],['offroadsuv',3],['pickup',3],['sportscar',3],['coupe',3],['rv',2],['icecream',2],['foodtruck',2],['cruisermotorcycle',2],['trike',1.5],['vintageconvertible',1],['compactsuv',3]],
              military: [['militarytruck',8],['humvee',7],['militaryjeep',6],['apc',3],['tank',1.2],['militaryambulance',2.5],['missilelauncher',0.8],['militarymotorcycle',3],['pickup',2],['cargovan',2],['boxtruck',2],['forklift',2],['semi',1.5]],
              airport: [['taxi',8],['citybus',4],['deliverytruck',4],['cargovan',4],['passengervan',4],['boxtruck',3],['luxurysuv',2],['limousine',2],['compactsedan',4],['midsizesuv',3],['foodtruck',1],['mailtruck',1.5],['forklift',1.5],['semi',1],['fullsizesedan',3]],
              school: [['schoolbus',6],['compactsedan',6],['hatchback',5],['bicycle',4],['scooter',3],['moped',2],['compactsuv',4],['minivan',3],['sportbike',1.5],['streetracer',1],['crossover',3]],
              gang: [['lowrider',7],['musclecar',6],['streetracer',5],['driftcar',3],['stancecar',3],['widebodycar',2.5],['turbocoupe',3],['ponycar',3],['bigblockcoupe',2],['hemicoupe',1.5],['streetmachine',2.5],['prostreet',1.5],['gasser',1],['sleepersedan',2],['musclewagon',2],['hotrod',2],['classiccar',2.5],['chopper',2],['cruisermotorcycle',2],['compactsedan',4],['hatchback',3],['pickup',3],['fullsizesedan',3],['dragcar',1],['rallycar',1],['liftbackcoupe',2],['fastbackcoupe',2],['ttopcoupe',1.5],['twodoorsedan',2]],
              commercial: [['deliverytruck',5],['foodtruck',3],['mailtruck',3],['cargovan',5],['boxtruck',4],['taxi',4],['compactsedan',5],['midsizesuv',5],['minivan',4],['pickup',4],['citybus',2],['armoredtruck',1],['icecream',1],['newsvan',1.5],['buckettruck',1],['streetsweeper',1],['garbagetruck',1.5],['compactsuv',4],['crossover',4]],
              park: [['bicycle',4],['touringbicycle',3],['scooter',2],['golfcart',2.5],['icecream',2],['foodtruck',2],['minivan',4],['midsizesuv',4],['pickup',3],['rv',1.5],['convertible',2],['atv',1],['compactsuv',3]],
              emergency: [['policesuv',3],['policemotorcycle',2],['firechiefsuv',2],['coronervan',1.5],['swattruck',0.6],['compactsedan',4],['midsizesuv',4],['crossover',3],['minivan',3],['pickup',3]],
              carlot: [['sportscar',4],['coupe',4],['musclecar',3],['convertible',3],['classiccar',2],['hotrod',1.5],['pickup',4],['midsizesuv',4],['compactsuv',4],['compactsedan',4],['fullsizesedan',3],['minivan',3],['towtruck',2],['luxurysedan',2],['supercar',1],['lowrider',1.5],['hatchback',3],['wagon',2]],
              nightlife: [['limousine',4],['luxurysedan',5],['luxurysuv',4],['convertible',4],['sportscar',4],['lowrider',3],['taxi',6],['coupe',3],['supercar',1.5],['classiccar',1.5],['chopper',1.5],['fullsizesedan',3]],
              trailer: [['pickup',6],['classiccar',3],['musclecar',3],['conversionvan',3],['rv',2.5],['chopper',2],['atv',2],['compactsedan',4],['hatchback',3],['wagon',3],['minivan',3],['dirtbike',1.5],['utecoupe',1.5]],
              prison: [['policesuv',4],['swattruck',1.5],['passengervan',4],['citybus',2],['pickup',3],['compactsedan',3],['cargovan',2]],
              marina: [['pickup',5],['cargovan',3],['boxtruck',3],['semi',2],['forklift',2.5],['towtruck',2],['convertible',3],['scooter',3],['bicycle',3],['offroadsuv',3],['rv',2],['foodtruck',1.5],['luxurysuv',2]],
            };
            const VEH_NIGHT_UP = new Set(['lowrider','musclecar','streetracer','driftcar','stancecar','widebodycar','turbocoupe','ponycar','bigblockcoupe','hemicoupe','streetmachine','prostreet','gasser','hotrod','dragcar','chopper','cruisermotorcycle','sportbike','supercar','hypercar','taxi']);
            const VEH_DAY_WORK = new Set(['deliverytruck','mailtruck','garbagetruck','streetsweeper','buckettruck','cementmixer','cranetruck','bulldozer','excavator','wheelloader','steamroller','backhoe','telehandler','forklift','boxtruck','semi','flatbed','dumptruck','towtruck','armoredtruck','hazmattruck','newsvan']);
            const VEH_COMMUTER = new Set(['compactsedan','fullsizesedan','midsizesuv','compactsuv','crossover','minivan','citybus','taxi','electricsedan','sportsedan','hatchback','wagon','threerowsuv','passengervan']);
            const VEH_DAY_FUN = new Set(['convertible','classicroadster','vintageconvertible','roadstersupercar','cruisermotorcycle','chopper','sportbike','dirtbike','scooter','moped','touringbicycle','bicycle','trike','icecream','golfcart','atv','dunebuggy','classiccar','classicgt','classicracecar','classicrallycar','prewarroadster','classicmuscleroadster','vintagecoupe','rallycar']);
            const VEH_FOOD = new Set(['foodtruck','icecream']);
            const VEH_AIRBOAT = new Set(['rowboat','fishingboat','speedboat','pontoon','yacht','sailboat','tugboat','cargoship','policehelicopter','newshelicopter','medicalhelicopter','militaryhelicopter','tourhelicopter','cargohelicopter','smallplane','seaplane','jet','cargoplane','fighterjet','cropduster','glider','biplane']); // v484 aircraft/boats keep own systems, never enter road pool
            const VEH_HEAVY = new Set(['tank','apc','missilelauncher','militarytruck','humvee','militaryjeep','militaryambulance','militarymotorcycle','swattruck','policesuv','policemotorcycle','firechiefsuv','coronervan','hazmattruck','bulldozer','excavator','wheelloader','steamroller','backhoe','telehandler','cranetruck','cementmixer','semi','schoolbus','citybus','garbagetruck','armoredtruck','monstertruck']);
            const vehHour = timeRef.current.h;
            const vehNight = vehHour >= 21 || vehHour < 5;
            const vehPeak = (vehHour >= 7 && vehHour < 9.5) || (vehHour >= 16 && vehHour < 19);
            const vehSchoolHrs = (vehHour >= 6.5 && vehHour < 9) || (vehHour >= 14 && vehHour < 16.5);
            const vehTimeFactor = (kind: string) => {
              let f = 1;
              if (vehNight) { if (VEH_NIGHT_UP.has(kind)) f *= 2.2; if (VEH_DAY_WORK.has(kind)) f *= 0.25; if (VEH_DAY_FUN.has(kind)) f *= 0.4; if (kind === 'schoolbus') f *= 0.1; }
              else {
                if (VEH_DAY_WORK.has(kind)) f *= 1.6;
                if (VEH_DAY_FUN.has(kind)) f *= 1.6;
                if (vehPeak && VEH_COMMUTER.has(kind)) f *= 1.8;
                if (kind === 'schoolbus') f *= vehSchoolHrs ? 2.5 : 0.35;
              }
              if (VEH_FOOD.has(kind)) f *= (vehHour >= 10 && vehHour < 21) ? 1.8 : 0.2; // food trucks day + evening
              return f;
            };
            // memory pool: rotate when player moved to a new area
            const vehPool: string[] = ((trucks as any)._vehPool = (trucks as any)._vehPool || []);
            const vehAnchor = ((trucks as any)._vehAnchor = (trucks as any)._vehAnchor || { x: heroP.x, y: heroP.y });
            if (Math.hypot(heroP.x - vehAnchor.x, heroP.y - vehAnchor.y) > 250) {
              vehPool.splice(0, Math.max(0, vehPool.length - 3)); // keep last 3, new area re-seeds the rest
              vehAnchor.x = heroP.x; vehAnchor.y = heroP.y;
            }
            if (!vehPool.length) for (const v of trucks) { if (v.kind && !VEH_HEAVY.has(v.kind) && !VEH_AIRBOAT.has(v.kind) && !vehPool.includes(v.kind) && vehPool.length < 8) vehPool.push(v.kind); }
            const vehZoneCache = new Map<string, any>();
            const vehZoneAt = (x: number, y: number, segLen: number) => {
              const key = Math.floor(x / 50) + ',' + Math.floor(y / 50) + ',' + (segLen >= 120 ? 'h' : '');
              const hit = vehZoneCache.get(key); if (hit) return hit;
              const near2 = (list: any[], r: number) => list.some((b) => { const dx = b.x - x, dy = b.y - y; return dx * dx + dy * dy < r * r; });
              const terrNear = (kinds: string[], r: number) => terrainRef.current.some((tr) => kinds.includes(tr.kind) && tr.polygon?.some(([px3, py3]) => { const dx = px3 - x, dy = py3 - y; return dx * dx + dy * dy < r * r; }));
              let bld = 0, tall = 0;
              for (const b of buildingsRef.current as any[]) { if (!b.polygon?.length) continue; const dx = b.polygon[0][0] - x, dy = b.polygon[0][1] - y; const d2 = dx * dx + dy * dy; if (d2 < 150 * 150) bld++; if (b.height >= 15 && d2 < 180 * 180) tall++; }
              const lat = originRef.current.lat + y / 110540;
              const lng = originRef.current.lng + x / (111320 * Math.cos(originRef.current.lat * Math.PI / 180));
              const gangArea = VEH_GANG.some(([gla, glo]) => Math.abs(gla - lat) < 0.0055 && Math.abs(glo - lng) < 0.0075);
              const downtownPlaces = [bankRef.current, hotelRef.current, mallRef.current, casinoRef.current, courtRef.current, theaterRef.current].filter((l) => near2(l, 150)).length;
              const lowIncome = near2(dollarRef.current, 140) || near2(barRef.current, 140) || near2(clubRef.current, 140) || near2(trailerRef.current, 240);
              // scripted/static kind for this spot (closest POI wins)
              let staticKind: string | null = null;
              if (near2(policeRef.current, 110)) staticKind = ['policesuv','policesuv','policemotorcycle','swattruck'][Math.floor(vehHash(Math.floor(x) * 7 + Math.floor(y) * 13) * 4)];
              else if (near2(fireRef.current, 110)) staticKind = 'firechiefsuv';
              else if (near2(hospitalRef.current, 110)) staticKind = 'coronervan';
              else if (near2(schoolRef.current, 120)) staticKind = 'schoolbus';
              else if (near2(airportRef.current, 150) || near2(hotelRef.current, 110)) staticKind = vehHash(Math.floor(x) + Math.floor(y) * 3) < 0.7 ? 'taxi' : 'citybus';
              else if (near2(militaryRef.current, 200) || terrNear(['military'], 200)) staticKind = ['militarytruck','humvee','militaryjeep'][Math.floor(vehHash(Math.floor(x) * 3 + Math.floor(y)) * 3)];
              else if (terrNear(['quarry','landfill'], 170)) staticKind = ['excavator','bulldozer','dumptruck','wheelloader'][Math.floor(vehHash(Math.floor(x) + Math.floor(y) * 5) * 4)];
              else if (near2(churchRef.current, 100) || terrNear(['cemetery'], 130)) staticKind = 'hearse';
              let zone = 'suburb';
              if (near2(militaryRef.current, 330) || terrNear(['military'], 260)) zone = 'military';
              else if (near2(airportRef.current, 330)) zone = 'airport';
              else if (near2(prisonRef.current, 220)) zone = 'prison';
              else if (near2(schoolRef.current, 190) || near2(collegeRef.current, 190)) zone = 'school';
              else if (near2(policeRef.current, 190) || near2(hospitalRef.current, 190) || near2(fireRef.current, 190)) zone = 'emergency';
              else if (terrNear(['industrial','quarry','landfill','railway'], 170) || near2(wareRef.current, 210) || near2(railroadRef.current, 210)) zone = 'industrial';
              else if (near2(marinaRef.current, 220)) zone = 'marina';
              else if (terrNear(['beach','sand'], 200)) zone = 'beach';
              else if (near2(carLotRef.current, 170) || near2(autoRef.current, 170)) zone = 'carlot';
              else if (near2(casinoRef.current, 180) || near2(clubRef.current, 150) || near2(barRef.current, 130)) zone = vehNight ? 'nightlife' : 'commercial';
              else if (gangArea || (lowIncome && bld >= 5)) zone = 'gang';
              else if (near2(trailerRef.current, 230)) zone = 'trailer';
              else if (tall >= 3 || (tall >= 1 && downtownPlaces >= 2) || downtownPlaces >= 4) zone = 'downtown';
              else if (terrNear(['farmland'], 230) || near2(farmRef.current, 230) || bld <= 3) zone = 'rural';
              else if (terrNear(['commercial','retail'], 160) || near2(mallRef.current, 200) || near2(groceryRef.current, 170) || near2(dollarRef.current, 150)) zone = 'commercial';
              else if (terrNear(['park','pitch','playground','grass'], 160) || near2(funParkRef.current, 220) || near2(zooRef.current, 220) || near2(stadiumRef.current, 240) || near2(arenaRef.current, 240)) zone = 'park';
              else if (segLen >= 120) zone = 'highway';
              const info = { zone, staticKind };
              vehZoneCache.set(key, info);
              return info;
            };
            const pickVehKind = (c: { x: number; y: number; segLen?: number }, spawnedN: number) => {
              const info = vehZoneAt(c.x, c.y, c.segLen || 0);
              const roll = vehHash(spawnedN * 31 + Math.floor(c.x) * 7 + Math.floor(c.y) * 17); // static roll
              const mode = vehHash(spawnedN * 131 + Math.floor(c.x) * 11 + Math.floor(c.y) * 3); // rare/pool/zone roll
              let kind: string;
              // 4) static/scripted: tied to the place, one per spot
              if (info.staticKind && roll < 0.55 && !allVehicles().some((v: any) => v.kind === info.staticKind && Math.hypot(v.x - c.x, v.y - c.y) < 60)) {
                kind = info.staticKind;
              } else if (mode < 0.08 && (() => { const rn = ((trucks as any)._vehRare || 0) + 1; const rk = VEH_RARE[(rn * 37) % VEH_RARE.length]; return !VEH_HEAVY.has(rk) || ['military','industrial','emergency','prison','airport','school','commercial','marina'].includes(info.zone); })()) {
                // 1) global rare rotation: every rare kind stays reachable;
                // heavy rares (tank/SWAT/semi...) only rotate into home zones
                const rareN = ((trucks as any)._vehRare = ((trucks as any)._vehRare || 0) + 1);
                kind = VEH_RARE[(rareN * 37) % VEH_RARE.length];
              } else if (mode < 0.22 && vehPool.length) {
                // 3) memory pool direct pick: same-car clustering
                const playerKind = carRef.current?.kind;
                const poolKinds = playerKind && !VEH_HEAVY.has(playerKind) && !VEH_AIRBOAT.has(playerKind) && !vehPool.includes(playerKind) ? [...vehPool, playerKind] : vehPool;
                kind = poolKinds[Math.floor(vehHash(spawnedN * 101 + 7) * poolKinds.length)];
              } else {
                // 1)+2)+3) zone pool x time-of-day x memory-pool bias
                const table = VEH_ZONES[info.zone] || VEH_ZONES.suburb;
                let total = 0; const weights: number[] = [];
                for (const [k, w] of table) { const ww = w * vehTimeFactor(k) * (vehPool.includes(k) ? 3 : 1) * (carRef.current?.kind === k ? 2 : 1); weights.push(ww); total += ww; }
                for (const [k, w] of VEH_BG) { const ww = w * 0.35 * vehTimeFactor(k) * (vehPool.includes(k) ? 3 : 1); weights.push(ww); total += ww; }
                let r = vehHash(spawnedN * 57 + Math.floor(c.x) * 3) * total;
                kind = table[0][0];
                const all = [...table, ...VEH_BG];
                for (let i = 0; i < all.length; i++) { r -= weights[i]; if (r < 0) { kind = all[i][0]; break; } }
              }
              if (!VEH_HEAVY.has(kind) && !VEH_AIRBOAT.has(kind)) { const at = vehPool.indexOf(kind); if (at >= 0) vehPool.splice(at, 1); vehPool.push(kind); if (vehPool.length > 8) vehPool.shift(); }
              return kind;
            };
            let vehAdded = 0;
            for (const c of vehUseCand) {
              if (vehAdded >= 24 && !vehFirstFill) break; // v484 bounded refill per scan (perf)
              if (trucks.length >= 518) break; // v473 cap 518, wing rare slot 1284 // v472 cap 514, carbon rare slot 1272 // v471 cap 510, twin-turbo rare slot 1260 // v421 cap 482, muscle wagon rare slot 1176, sleeper slot 1164 kept, muscle list done, trike later
              if (allVehicles().some((v: any) => !VEH_AIRBOAT.has(v.kind) && Math.hypot(v.x - c.x, v.y - c.y) < 3.3)) continue; // v491 driveway/lot spots only; aircraft/boats off-street don't block
              if ((copCarsRef.current as any[]).some((v: any) => Math.hypot(v.x - c.x, v.y - c.y) < 7)) continue;
              const spawned = ((trucks as any)._spawned = ((trucks as any)._spawned || 0) + 1); // v288: semi rarer (1 in 16), rest short/long/dually/flatbed/tow/dump/box/cargo van mix
              let truckKind = pickVehKind(c, spawned); // v484 GTA spawn logic (zones/time/memory/static/frustum above)
              { // v491 driveway/lot: everyday home cars, no tank in the
                // driveway -- but a spot beside its place (police /
                // military / industrial / airport / school / prison /
                // car lot / emergency) keeps that place's zone kind,
                // so those vehicles still park off-street at their lot.
                const spotZone = vehZoneAt(c.x, c.y, 0);
                const placeZone = spotZone.staticKind || ['military','industrial','emergency','airport','school','prison','carlot','marina'].includes(spotZone.zone);
                if (!placeZone) {
                  const homeKinds = ['compactsedan','fullsizesedan','hatchback','wagon','compactsuv','midsizesuv','crossover','minivan','pickup','electricsuv','threerowsuv','coupe','musclecar','classiccar','lowrider','convertible','sportsedan','luxurysedan','fullsizesuv','electricsedan'];
                  const hh = (() => { const n = Math.sin(c.x * 269.5 + c.y * 183.3) * 28001.8384; return n - Math.floor(n); })();
                  truckKind = homeKinds[Math.floor(hh * homeKinds.length)];
                }
              }
              const newTruck: any = { x: c.x, y: c.y, angle: c.ang, speed: 0, driving: false, kind: truckKind, color: truckKind === 'musclewagon' ? ['red','blue','green','black','orange'][(spawned >> 2) % 5] : truckKind === 'sleepersedan' ? ['beige','grey','white','darkblue','black'][(spawned >> 2) % 5] : truckKind === 'gasser' ? ['red','blue','black','orange','green'][(spawned >> 2) % 5] : truckKind === 'prostreet' ? ['red','blue','black','orange','green'][(spawned >> 2) % 5] : truckKind === 'streetmachine' ? ['black','red','blue','green','purple'][(spawned >> 2) % 5] : truckKind === 'hemicoupe' ? ['red','blue','green','black','orange'][(spawned >> 2) % 5] : truckKind === 'bigblockcoupe' ? ['red','blue','green','black','orange'][(spawned >> 2) % 5] : truckKind === 'ponycar' ? ['red','blue','green','black','orange'][(spawned >> 2) % 5] : truckKind === 'mudtruck' ? ['green','red','blue','black','orange'][(spawned >> 2) % 5] : truckKind === 'bajatruck' ? ['white','red','blue','black','yellow'][(spawned >> 2) % 5] : truckKind === 'monstertruck' ? ['purple','red','blue','green','black'][(spawned >> 2) % 5] : truckKind === 'rockcrawler' ? ['red','blue','green','orange','yellow'][(spawned >> 2) % 5] : truckKind === 'offroadtruck' ? ['olive','red','blue','black','orange'][(spawned >> 2) % 5] : truckKind === 'dunebuggy' ? ['orange','red','blue','green','yellow'][(spawned >> 2) % 5] : truckKind === 'sidebyside' ? ['green','red','blue','black','orange'][(spawned >> 2) % 5] : truckKind === 'atv' ? ['green','red','blue','black','orange'][(spawned >> 2) % 5] : truckKind === 'bicycle' ? ['red','blue','black','mint','yellow'][(spawned >> 2) % 5] : truckKind === 'touringbicycle' ? ['green','red','blue','black','orange'][(spawned >> 2) % 5] : truckKind === 'moped' ? ['red','blue','green','black','orange'][(spawned >> 2) % 5] : truckKind === 'scooter' ? ['mint','red','cream','blue','yellow'][(spawned >> 2) % 5] : truckKind === 'dirtbike' ? ['red','blue','green','orange','yellow'][(spawned >> 2) % 5] : truckKind === 'sportbike' ? ['red','blue','green','black','orange'][(spawned >> 2) % 5] : truckKind === 'chopper' ? ['black','red','purple','orange','green'][(spawned >> 2) % 5] : truckKind === 'trike' ? ['red','black','blue','cream','green'][(spawned >> 2) % 5] : truckKind === 'cruisermotorcycle' ? ['black','red','darkblue','cream','green'][(spawned >> 2) % 5] : truckKind === 'classicrallycar' ? ['white','red','blue','green','yellow'][(spawned >> 2) % 5] : truckKind === 'prewarroadster' ? ['black','burgundy','darkblue','green','cream'][(spawned >> 2) % 5] : truckKind === 'classicmuscleroadster' ? ['red','black','blue','orange','green'][(spawned >> 2) % 5] : truckKind === 'vintageconvertible' ? ['black','burgundy','darkblue','green','cream'][(spawned >> 2) % 5] : truckKind === 'vintagecoupe' ? ['black','burgundy','darkblue','green','cream'][(spawned >> 2) % 5] : truckKind === 'classicracecar' ? ['green','red','blue','white','silver'][(spawned >> 2) % 5] : truckKind === 'classicgt' ? ['green','red','silver','darkblue','burgundy'][(spawned >> 2) % 5] : truckKind === 'classicroadster' ? ['green','red','cream','darkblue','burgundy'][(spawned >> 2) % 5] : truckKind === 'turbocoupe' ? ['red','blue','white','black','silver'][(spawned >> 2) % 5] : truckKind === 'widebodycar' ? ['red','blue','white','black','yellow'][(spawned >> 2) % 5] : truckKind === 'stancecar' ? ['white','black','burgundy','purple','gold'][(spawned >> 2) % 5] : truckKind === 'rallycar' ? ['white','red','blue','green','black'][(spawned >> 2) % 5] : truckKind === 'dragcar' ? ['red','black','blue','yellow','green'][(spawned >> 2) % 5] : truckKind === 'driftcar' ? ['white','red','black','yellow','blue'][(spawned >> 2) % 5] : truckKind === 'streetracer' ? ['purple','orange','green','blue','pink'][(spawned >> 2) % 5] : truckKind === 'utecoupe' ? ['red','black','blue','white','gold'][(spawned >> 2) % 5] : truckKind === 'twodoorsedan' ? ['blue','black','white','silver','burgundy'][(spawned >> 2) % 5] : truckKind === 'shootingbrake' ? ['green','black','burgundy','silver','darkblue'][(spawned >> 2) % 5] : truckKind === 'grandtourer' ? ['burgundy','black','silver','darkblue','white'][(spawned >> 2) % 5] : truckKind === 'liftbackcoupe' ? ['red','black','blue','white','silver'][(spawned >> 2) % 5] : truckKind === 'ttopcoupe' ? ['red','black','blue','white','gold'][(spawned >> 2) % 5] : truckKind === 'fastbackcoupe' ? ['red','black','blue','green','orange'][(spawned >> 2) % 5] : truckKind === 'hardtopcoupe' ? ['burgundy','black','white','darkblue','silver'][(spawned >> 2) % 5] : truckKind === 'coronervan' ? ['white','white','black','grey'][(spawned >> 2) % 4] : truckKind === 'hazmattruck' ? ['white','white','yellow','grey'][(spawned >> 2) % 4] : truckKind === 'firechiefsuv' ? ['red','red','white','black','burgundy'][(spawned >> 2) % 5] : truckKind === 'policemotorcycle' ? ['white','white','black','grey'][(spawned >> 2) % 4] : truckKind === 'swattruck' ? ['black','black','grey','darkblue'][(spawned >> 2) % 4] : truckKind === 'telehandler' ? ['yellow','orange','red','yellow'][(spawned >> 2) % 4] : truckKind === 'backhoe' ? ['yellow','yellow','orange','orange'][(spawned >> 2) % 4] : truckKind === 'steamroller' ? ['yellow','yellow','orange','orange'][(spawned >> 2) % 4] : truckKind === 'wheelloader' ? ['yellow','yellow','orange','orange'][(spawned >> 2) % 4] : truckKind === 'excavator' ? ['yellow','yellow','orange','orange'][(spawned >> 2) % 4] : truckKind === 'bulldozer' ? ['yellow','yellow','orange','red'][(spawned >> 2) % 4] : truckKind === 'cranetruck' ? ['yellow','orange','white','red'][(spawned >> 2) % 4] : truckKind === 'cementmixer' ? ['white','yellow','red','blue'][(spawned >> 2) % 4] : truckKind === 'militarymotorcycle' ? ['olive','tan','camo'][(spawned >> 2) % 3] : truckKind === 'missilelauncher' ? ['olive','tan','camo'][(spawned >> 2) % 3] : truckKind === 'militaryambulance' ? ['olive','tan'][(spawned >> 2) % 2] : truckKind === 'tank' ? ['olive','tan','camo'][(spawned >> 2) % 3] : truckKind === 'apc' ? ['olive','tan','camo'][(spawned >> 2) % 3] : truckKind === 'militaryjeep' ? ['olive','tan','camo'][(spawned >> 2) % 3] : truckKind === 'humvee' ? ['olive','tan','camo','grey'][(spawned >> 2) % 4] : truckKind === 'hotrod' ? ['black','red','blue','purple','green'][(spawned >> 2) % 5] : truckKind === 'classiccar' ? ['turquoise','red','pink','black','mint'][(spawned >> 2) % 5] : truckKind === 'lowrider' ? ['purple','teal','red','gold','pink'][(spawned >> 2) % 5] : truckKind === 'wingsupercar' ? ['violet','yellow','white','teal','black'][(spawned >> 2) % 5] : truckKind === 'carbonsupercar' ? ['red','gold','cyan','lime','orange'][(spawned >> 2) % 5] : truckKind === 'twinturbosupercar' ? ['blue','red','silver','purple','teal'][(spawned >> 2) % 5] : truckKind === 'v12supercar' ? ['orange','yellow','green','white','black'][(spawned >> 2) % 5] : truckKind === 'electrichypercar' ? ['cyan','silver','white','purple','lime'][(spawned >> 2) % 5] : truckKind === 'tracksupercar' ? ['red','blue','green','orange','black'][(spawned >> 2) % 5] : truckKind === 'roadstersupercar' ? ['red','blue','green','gold','purple'][(spawned >> 2) % 5] : truckKind === 'hypercar' ? ['yellow','teal','magenta','silver','white'][(spawned >> 2) % 5] : truckKind === 'supercar' ? ['orange','lime','purple','red','black'][(spawned >> 2) % 5] : truckKind === 'sportscar' ? ['red','yellow','blue','black','green'][(spawned >> 2) % 5] : truckKind === 'musclecar' ? ['red','black','blue','orange','green'][(spawned >> 2) % 5] : truckKind === 'coupe' ? ['red','black','white','blue','yellow'][(spawned >> 2) % 5] : truckKind === 'convertible' ? ['red','black','white','blue','yellow'][(spawned >> 2) % 5] : truckKind === 'wagon' ? ['black','white','grey','blue','red'][(spawned >> 2) % 5] : truckKind === 'hatchback' ? ['black','white','grey','blue','red'][(spawned >> 2) % 5] : truckKind === 'electricsedan' ? ['white','black','silver','blue','grey'][(spawned >> 2) % 5] : truckKind === 'sportsedan' ? ['red','black','white','blue','yellow'][(spawned >> 2) % 5] : truckKind === 'luxurysedan' ? ['black','white','silver','darkblue','burgundy'][(spawned >> 2) % 5] : truckKind === 'fullsizesedan' ? ['black','white','grey','blue','red','silver'][(spawned >> 2) % 6] : truckKind === 'compactsedan' ? ['black','white','grey','blue','red','silver'][(spawned >> 2) % 6] : truckKind === 'militarytruck' ? ['olive','olive','olive','tan'][(spawned >> 2) % 4] : truckKind === 'newsvan' ? ['blue','red','blue','red'][(spawned >> 2) % 4] : truckKind === 'foodtruck' ? ['red','blue','green','red'][(spawned >> 2) % 4] : truckKind === 'citybus' ? ['white','white','blue','green'][(spawned >> 2) % 4] : truckKind === 'schoolbus' ? ['yellow','yellow','yellow','white'][(spawned >> 2) % 4] : truckKind === 'deliverytruck' ? ['white','white','white','grey'][(spawned >> 2) % 4] : truckKind === 'mailtruck' ? ['white','white','white','grey'][(spawned >> 2) % 4] : truckKind === 'taxi' ? ['yellow','yellow','yellow','white','black'][(spawned >> 2) % 5] : truckKind === 'threerowsuv' ? ['black', 'white', 'grey', 'blue', 'red'][(spawned >> 2) % 5] : truckKind === 'electricsuv' ? ['white', 'black', 'silver', 'blue', 'grey'][(spawned >> 2) % 5] : truckKind === 'policesuv' ? ['blackwhite', 'blackwhite', 'white', 'black', 'blue'][(spawned >> 2) % 5] : truckKind === 'offroadsuv' ? ['green', 'black', 'white', 'red', 'tan'][(spawned >> 2) % 5] : truckKind === 'luxurysuv' ? ['black', 'white', 'silver', 'darkblue', 'burgundy'][(spawned >> 2) % 5] : (truckKind === 'crossover' || truckKind === 'compactsuv' || truckKind === 'midsizesuv' || truckKind === 'fullsizesuv') ? ['black', 'white', 'grey', 'blue', 'red'][(spawned >> 2) % 5] : truckKind === 'forklift' ? ['yellow', 'orange', 'green', 'red'][(spawned >> 2) % 4] : truckKind === 'golfcart' ? ['white', 'green', 'blue', 'red'][(spawned >> 2) % 4] : (truckKind === 'limousine' || truckKind === 'hearse') ? ['black', 'white', 'grey', 'darkblue'][(spawned >> 2) % 4] : truckKind === 'icecream' ? ['pink', 'blue', 'mint', 'purple'][(spawned >> 2) % 4] : truckKind === 'garbagetruck' ? ['green', 'white', 'orange', 'blue'][(spawned >> 2) % 4] : truckKind === 'armoredtruck' ? ['white', 'grey', 'black', 'blue'][(spawned >> 2) % 4] : truckKind === 'buckettruck' ? ['white', 'orange', 'yellow', 'blue'][(spawned >> 2) % 4] : truckKind === 'streetsweeper' ? ['white', 'orange', 'yellow', 'blue'][(spawned >> 2) % 4] : colors[(spawned - 1) % 4], health: truckKind === 'musclewagon' ? 158 : truckKind === 'sleepersedan' ? 154 : truckKind === 'gasser' ? 158 : truckKind === 'prostreet' ? 162 : truckKind === 'streetmachine' ? 156 : truckKind === 'hemicoupe' ? 160 : truckKind === 'bigblockcoupe' ? 158 : truckKind === 'ponycar' ? 142 : truckKind === 'mudtruck' ? 210 : truckKind === 'bajatruck' ? 175 : truckKind === 'monstertruck' ? 240 : truckKind === 'rockcrawler' ? 190 : truckKind === 'offroadtruck' ? 185 : truckKind === 'dunebuggy' ? 115 : truckKind === 'sidebyside' ? 125 : truckKind === 'atv' ? 110 : truckKind === 'bicycle' ? 50 : truckKind === 'touringbicycle' ? 55 : truckKind === 'moped' ? 65 : truckKind === 'scooter' ? 75 : truckKind === 'dirtbike' ? 88 : truckKind === 'sportbike' ? 92 : truckKind === 'chopper' ? 100 : truckKind === 'trike' ? 120 : truckKind === 'cruisermotorcycle' ? 105 : truckKind === 'classicrallycar' ? 140 : truckKind === 'prewarroadster' ? 144 : truckKind === 'classicmuscleroadster' ? 150 : truckKind === 'vintageconvertible' ? 146 : truckKind === 'vintagecoupe' ? 148 : truckKind === 'classicracecar' ? 138 : truckKind === 'classicgt' ? 140 : truckKind === 'classicroadster' ? 132 : truckKind === 'turbocoupe' ? 139 : truckKind === 'widebodycar' ? 141 : truckKind === 'stancecar' ? 143 : truckKind === 'rallycar' ? 148 : truckKind === 'dragcar' ? 135 : truckKind === 'driftcar' ? 136 : truckKind === 'streetracer' ? 138 : truckKind === 'utecoupe' ? 145 : truckKind === 'twodoorsedan' ? 142 : truckKind === 'shootingbrake' ? 146 : truckKind === 'grandtourer' ? 150 : truckKind === 'liftbackcoupe' ? 141 : truckKind === 'ttopcoupe' ? 140 : truckKind === 'fastbackcoupe' ? 142 : truckKind === 'hardtopcoupe' ? 145 : truckKind === 'coronervan' ? 175 : truckKind === 'hazmattruck' ? 320 : truckKind === 'firechiefsuv' ? 210 : truckKind === 'policemotorcycle' ? 95 : truckKind === 'swattruck' ? 340 : truckKind === 'telehandler' ? 300 : truckKind === 'backhoe' ? 320 : truckKind === 'steamroller' ? 380 : truckKind === 'wheelloader' ? 360 : truckKind === 'excavator' ? 400 : truckKind === 'bulldozer' ? 420 : truckKind === 'cranetruck' ? 270 : truckKind === 'cementmixer' ? 260 : truckKind === 'militarymotorcycle' ? 90 : truckKind === 'missilelauncher' ? 280 : truckKind === 'militaryambulance' ? 230 : truckKind === 'tank' ? 600 : truckKind === 'apc' ? 380 : truckKind === 'militaryjeep' ? 165 : truckKind === 'humvee' ? 240 : truckKind === 'hotrod' ? 145 : truckKind === 'classiccar' ? 155 : truckKind === 'lowrider' ? 150 : truckKind === 'wingsupercar' ? 150 : truckKind === 'carbonsupercar' ? 146 : truckKind === 'twinturbosupercar' ? 153 : truckKind === 'v12supercar' ? 154 : truckKind === 'electrichypercar' ? 150 : truckKind === 'tracksupercar' ? 152 : truckKind === 'roadstersupercar' ? 148 : truckKind === 'hypercar' ? 155 : truckKind === 'supercar' ? 150 : truckKind === 'sportscar' ? 140 : truckKind === 'musclecar' ? 155 : truckKind === 'coupe' ? 140 : truckKind === 'convertible' ? 135 : truckKind === 'wagon' ? 130 : truckKind === 'hatchback' ? 120 : truckKind === 'electricsedan' ? 140 : truckKind === 'sportsedan' ? 145 : truckKind === 'luxurysedan' ? 150 : truckKind === 'fullsizesedan' ? 145 : truckKind === 'compactsedan' ? 115 : truckKind === 'militarytruck' ? 260 : truckKind === 'newsvan' ? 155 : truckKind === 'foodtruck' ? 165 : truckKind === 'citybus' ? 225 : truckKind === 'schoolbus' ? 220 : truckKind === 'deliverytruck' ? 165 : truckKind === 'mailtruck' ? 145 : truckKind === 'taxi' ? 130 : truckKind === 'threerowsuv' ? 175 : truckKind === 'electricsuv' ? 150 : truckKind === 'crossover' ? 135 : truckKind === 'policesuv' ? 190 : truckKind === 'offroadsuv' ? 165 : truckKind === 'luxurysuv' ? 170 : truckKind === 'fullsizesuv' ? 185 : truckKind === 'midsizesuv' ? 155 : truckKind === 'compactsuv' ? 140 : truckKind === 'forklift' ? 110 : truckKind === 'golfcart' ? 60 : truckKind === 'limousine' ? 160 : truckKind === 'hearse' ? 150 : truckKind === 'armoredtruck' ? 320 : truckKind === 'buckettruck' ? 180 : truckKind === 'streetsweeper' ? 175 : truckKind === 'garbagetruck' ? 195 : truckKind === 'rv' ? 200 : truckKind === 'minivan' ? 125 : truckKind === 'icecream' ? 150 : truckKind === 'conversionvan' ? 165 : (truckKind === 'cargovan' || truckKind === 'passengervan') ? 155 : truckKind === 'semi' ? 230 : truckKind === 'boxtruck' ? 185 : truckKind === 'dumptruck' ? 190 : truckKind === 'flatbed' ? 180 : truckKind === 'towtruck' ? 175 : truckKind === 'pickupdually' ? 160 : truckKind === 'pickuplong' ? 145 : 130, onFire: false, fireAt: 0, explodedAt: 0, outAt: 0, stolen: false, trX: c.x - Math.cos(c.ang) * 7.65, trY: c.y - Math.sin(c.ang) * 7.65, trAngle: c.ang };
              // v316 occupied cars: about 1 in 4 everyday parked
              // vehicles has a driver sitting in it (visible), who
              // gets pulled out if the player carjacks it.
              if (false && spawned % 4 === 2 && // v491 no driver sitting in a driveway/lot car; carjack the driving traffic
                 ['pickup','pickuplong','pickupdually','cargovan','passengervan','minivan','conversionvan','compactsuv','midsizesuv','fullsizesuv','luxurysuv','offroadsuv','crossover','electricsuv','threerowsuv','taxi','mailtruck','deliverytruck','schoolbus','citybus','foodtruck','newsvan','militarytruck','compactsedan','fullsizesedan','luxurysedan','sportsedan','electricsedan','hatchback','wagon','convertible','coupe','musclecar','sportscar','supercar','hypercar','roadstersupercar','tracksupercar','electrichypercar','v12supercar','twinturbosupercar','carbonsupercar','wingsupercar','lowrider','classiccar','hotrod','humvee','militaryjeep','apc','tank','militaryambulance','missilelauncher','militarymotorcycle','cementmixer','cranetruck','bulldozer','excavator','wheelloader','steamroller','backhoe','telehandler','swattruck','policemotorcycle','firechiefsuv','hazmattruck','coronervan','hardtopcoupe','fastbackcoupe','ttopcoupe','liftbackcoupe','grandtourer','shootingbrake','twodoorsedan','utecoupe','streetracer','driftcar','dragcar','rallycar','stancecar','widebodycar','turbocoupe','classicroadster','classicgt','classicracecar','vintagecoupe','vintageconvertible','classicmuscleroadster','prewarroadster','classicrallycar','cruisermotorcycle','trike','chopper','sportbike','scooter','dirtbike','moped','touringbicycle','bicycle','atv','sidebyside','dunebuggy','offroadtruck','rockcrawler','monstertruck','bajatruck','mudtruck','ponycar','bigblockcoupe','hemicoupe','streetmachine','prostreet','gasser','sleepersedan','musclewagon'].includes(truckKind)) {
                const drv: any = { x: c.x, y: c.y, tx: c.x, ty: c.y, kind: 106 + (spawned % 28), officer: false, personality: 'busy', speed: 1.8, health: 100, dead: false, act: 'driverSit', actUntil: 0, angle: c.ang, stealCar: newTruck, doorSide: -1 };
                newTruck.driver = drv;
                (peopleRef.current as any[]).push(drv);
                // v423: some vehicles carry 2 people -- half the occupied
                // ones (1 in 8 parked) get a passenger in the right seat.
                // Single-seat kinds (bikes, ATV, tank, machines) excluded.
                if (spawned % 8 === 2 && !['tank','apc','missilelauncher','cementmixer','cranetruck','bulldozer','excavator','wheelloader','steamroller','backhoe','telehandler','militarymotorcycle','policemotorcycle','cruisermotorcycle','trike','chopper','sportbike','dirtbike','scooter','moped','touringbicycle','bicycle','atv','mailtruck'].includes(truckKind)) {
                  const pas: any = { x: c.x, y: c.y, tx: c.x, ty: c.y, kind: 106 + ((spawned + 7) % 28), officer: false, personality: 'shy', speed: 1.8, health: 100, dead: false, act: 'passengerSit', actUntil: 0, angle: c.ang, stealCar: newTruck, doorSide: 1 };
                  newTruck.passenger = pas;
                  (peopleRef.current as any[]).push(pas);
                }
              }
              // v493: same spot = same car when he comes back
              {
                const spotKey = Math.round(c.x) + ',' + Math.round(c.y);
                const rememberedCar = spotCarRef.current.get(spotKey);
                if (rememberedCar) { newTruck.kind = rememberedCar.kind; newTruck.color = rememberedCar.color; }
                else {
                  if (spotCarRef.current.size > 6000) { let drop = 2000; for (const k of spotCarRef.current.keys()) { spotCarRef.current.delete(k); if (--drop <= 0) break; } }
                  spotCarRef.current.set(spotKey, { kind: newTruck.kind, color: newTruck.color });
                }
              }
              if (vehHouseHits(newTruck) > 0) continue; // v499 never spawn parked in a house
              trucks.push(newTruck); vehAdded++;
            }
          }
          // v489 TRAFFIC: ambient cars DRIVING the real roads, not
          // just parked sitting there. Right-hand traffic: each car
          // follows the road graph node to node in the right lane
          // (3.4m right of centerline), turns at intersections
          // (straight preferred, no U-turn except dead end), stops
          // for red/yellow lights at the crosswalk, slows/stops for
          // the car ahead, parked cars, people and the player.
          // Driver (+ sometimes passenger) sits in it, hidden in a
          // closed car like parked occupants; Triangle carjacks it
          // through the same pull-driver-out path. Cap 28, spawn
          // outside the view after the first fill, recycle far
          // off-screen. Parked cars, police/wanted responders and
          // the v484 spawn zones are untouched.
          {
            const traffic = trafficRef.current as any[];
            const tNow = performance.now();
            // road graph: shared OSM nodes, cached per roads load
            if (!(traffic as any)._graph || (traffic as any)._graphRoads !== roadsRef.current) {
              const nodes = new Map<string, { x: number; y: number; nbrs: Set<string> }>();
              const edges: Array<[string, string]> = [];
              const keyOf = (x: number, y: number) => Math.round(x / 2) + ':' + Math.round(y / 2);
              for (const line of roadsRef.current) {
                for (let i = 0; i + 1 < line.length; i++) {
                  const [ax, ay] = line[i]; const [bx, by] = line[i + 1];
                  const segLen = Math.hypot(bx - ax, by - ay);
                  if (segLen < 6 || segLen > 260) continue;
                  const ka = keyOf(ax, ay), kb = keyOf(bx, by);
                  if (ka === kb) continue;
                  if (!nodes.has(ka)) nodes.set(ka, { x: ax, y: ay, nbrs: new Set() });
                  if (!nodes.has(kb)) nodes.set(kb, { x: bx, y: by, nbrs: new Set() });
                  if (!nodes.get(ka)!.nbrs.has(kb)) { nodes.get(ka)!.nbrs.add(kb); nodes.get(kb)!.nbrs.add(ka); edges.push([ka, kb]); }
                }
              }
              (traffic as any)._graph = { nodes, edges };
              (traffic as any)._graphRoads = roadsRef.current;
            }
            const graph = (traffic as any)._graph as { nodes: Map<string, { x: number; y: number; nbrs: Set<string> }>; edges: Array<[string, string]> };
            const laneOff = 3.4; // right lane center
            const pickNextNode = (v: any) => {
              const cur = graph.nodes.get(v.tCur);
              if (!cur) { v.tCur = undefined; return; }
              const opts = [...cur.nbrs].filter((k) => k !== v.tPrev);
              const pool = opts.length ? opts : [...cur.nbrs]; // dead end: U-turn
              if (!pool.length) { v.tCur = undefined; return; }
              let bestK = pool[0]; let bestScore = -Infinity;
              for (const k of pool) {
                const n = graph.nodes.get(k)!;
                const dx = n.x - cur.x, dy = n.y - cur.y; const dl = Math.hypot(dx, dy) || 1;
                const straight = (dx / dl) * Math.cos(v.angle) + (dy / dl) * Math.sin(v.angle); // 1 = straight on
                const score = straight * 2.2 + Math.random() * 1.6 - (straight < -0.5 ? 2.5 : 0);
                if (score > bestScore) { bestScore = score; bestK = k; }
              }
              const nxt = graph.nodes.get(bestK)!;
              const dx = nxt.x - cur.x, dy = nxt.y - cur.y; const dl = Math.hypot(dx, dy) || 1;
              v.tPrev = v.tCur; v.tCur = bestK; v.tSegX = dx / dl; v.tSegY = dy / dl;
            };
            const nearestNodeKey = (x: number, y: number) => {
              let bk: string | undefined; let bd = 90;
              for (const [k, n] of graph.nodes) {
                if (Math.abs(n.x - x) > 90 || Math.abs(n.y - y) > 90) continue;
                const d = Math.hypot(n.x - x, n.y - y);
                if (d < bd) { bd = d; bk = k; }
              }
              return bk;
            };
            // recycle far traffic (never the player's, never on screen)
            for (let i = traffic.length - 1; i >= 0; i--) {
              const v = traffic[i];
              const dHero = Math.hypot(v.x - heroP.x, v.y - heroP.y);
              const offScreen = Math.abs(v.x - cx) > w / 2 / pxPerM + 24 || Math.abs(v.y - cy) > h / 2 / pxPerM + 24;
              if (v !== carRef.current && !v.stolen && !v.onFire && (dHero > 300 || (dHero > 220 && offScreen))) { // v493 wider hysteresis: no vanish/reappear at the edge
                const gone = [v.driver, v.passenger].filter(Boolean);
                if (gone.length) peopleRef.current = (peopleRef.current as any[]).filter((q: any) => !gone.includes(q));
                traffic.splice(i, 1);
              }
            }
            // spawn driving cars on road segments around the player
            if (traffic.length < 30 && graph.edges.length && tNow - ((traffic as any)._spawnAt || 0) > 400) {
              (traffic as any)._spawnAt = tNow;
              if (traffic.length >= 8) (traffic as any)._everFilled = true;
              const firstFill = traffic.length < 8 && !(traffic as any)._everFilled; // v493 in-view fill only at load, never again while walking
              const TRAFFIC_KINDS: Array<[string, string[], number]> = [
                ['compactsedan', ['red','blue','white','black','grey','silver'], 7], ['fullsizesedan', ['red','blue','white','black','grey','silver'], 6],
                ['hatchback', ['red','blue','white','black','grey'], 5], ['wagon', ['red','blue','white','black','grey'], 3],
                ['compactsuv', ['red','blue','white','black','grey'], 6], ['midsizesuv', ['red','blue','white','black','grey'], 6],
                ['crossover', ['red','blue','white','black','grey'], 5], ['minivan', ['red','blue','white','black'], 4],
                ['pickup', ['red','blue','white','black'], 5], ['taxi', ['yellow','yellow','white','black'], 3],
                ['cargovan', ['white','white','red','blue','black'], 2.5], ['passengervan', ['white','red','blue','black'], 2],
                ['deliverytruck', ['white','grey'], 1.6], ['citybus', ['blue','white','green'], 1.2],
                ['sportsedan', ['red','blue','white','black','yellow'], 2], ['electricsedan', ['white','grey','silver','blue','black'], 2],
              ];
              const kindTotal = TRAFFIC_KINDS.reduce((a, k) => a + k[2], 0);
              // spawn pool: road segments near the player only
              // (picking from every loaded road almost never lands near)
              const nearEdges = graph.edges.filter(([ka2, kb2]) => {
                const a2 = graph.nodes.get(ka2)!; const b2 = graph.nodes.get(kb2)!;
                const mx2 = (a2.x + b2.x) / 2, my2 = (a2.y + b2.y) / 2;
                return Math.abs(mx2 - heroP.x) < 175 && Math.abs(my2 - heroP.y) < 175;
              });
              let added = 0;
              for (let tries = 0; tries < 150 && nearEdges.length && traffic.length < 30 && added < (firstFill ? 12 : 5); tries++) {
                const [ka, kb] = nearEdges[Math.floor(Math.random() * nearEdges.length)];
                const a = graph.nodes.get(ka)!; const b = graph.nodes.get(kb)!;
                const segLen = Math.hypot(b.x - a.x, b.y - a.y);
                if (segLen < 22) continue;
                const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
                const dHero = Math.hypot(mx - heroP.x, my - heroP.y);
                if (dHero < 26 || dHero > 145 || (dHero > 95 && Math.random() < 0.6)) continue; // traffic lives near the player, GTA-style
                const dir = Math.random() < 0.5 ? 1 : -1;
                const from = dir > 0 ? a : b; const to = dir > 0 ? b : a;
                const ux = (to.x - from.x) / segLen, uy = (to.y - from.y) / segLen;
                const tPos = 0.25 + Math.random() * 0.5;
                // right-hand lane: right of travel = (uy, -ux)
                const sx = from.x + (to.x - from.x) * tPos + uy * laneOff;
                const sy = from.y + (to.y - from.y) * tPos - ux * laneOff;
                if (Math.hypot(sx - heroP.x, sy - heroP.y) < 30) continue;
                const inView = Math.abs(sx - cx) <= w / 2 / pxPerM + 14 && Math.abs(sy - cy) <= h / 2 / pxPerM + 14;
                if (inView && !firstFill) continue; // no pop-in after first fill
                if (allVehicles().some((v: any) => Math.hypot(v.x - sx, v.y - sy) < 14)) continue;
                if ((copCarsRef.current as any[]).some((v: any) => Math.hypot(v.x - sx, v.y - sy) < 17)) continue;
                let roll = Math.random() * kindTotal; let kind = 'compactsedan'; let colors = TRAFFIC_KINDS[0][1];
                for (const [k, cols, wt] of TRAFFIC_KINDS) { roll -= wt; if (roll < 0) { kind = k; colors = cols; break; } }
                const tN = ((traffic as any)._n = ((traffic as any)._n || 0) + 1);
                const cruise = kind === 'citybus' || kind === 'deliverytruck' ? 7 + Math.random() * 2 : 8.5 + Math.random() * 4;
                const carT: any = { x: sx, y: sy, angle: Math.atan2(uy, ux), speed: cruise * 0.75, driving: false, kind, color: colors[tN % colors.length], health: kind === 'citybus' ? 230 : kind === 'deliverytruck' ? 195 : kind.includes('suv') || kind.includes('pickup') || kind === 'minivan' || kind === 'crossover' ? 168 : kind.includes('van') ? 175 : 132, onFire: false, fireAt: 0, explodedAt: 0, outAt: 0, stolen: false, traffic: true, cruise, tPrev: dir > 0 ? ka : kb, tCur: dir > 0 ? kb : ka, tSegX: ux, tSegY: uy };
                const drv: any = { x: sx, y: sy, tx: sx, ty: sy, kind: 106 + (tN % 28), officer: false, personality: 'busy', speed: 1.8, health: 100, dead: false, act: 'driverSit', actUntil: 0, angle: carT.angle, stealCar: carT, doorSide: -1 };
                carT.driver = drv;
                (peopleRef.current as any[]).push(drv);
                if (tN % 3 === 1 && kind !== 'deliverytruck') { // some carry a passenger too
                  const pas: any = { x: sx, y: sy, tx: sx, ty: sy, kind: 106 + ((tN + 9) % 28), officer: false, personality: 'shy', speed: 1.8, health: 100, dead: false, act: 'passengerSit', actUntil: 0, angle: carT.angle, stealCar: carT, doorSide: 1 };
                  carT.passenger = pas;
                  (peopleRef.current as any[]).push(pas);
                }
                if (vehHouseHits(carT) > 0) continue; // v499 traffic never spawns in a house
                traffic.push(carT); added++;
              }
            }
            // drive
            const lightPhaseT = (Date.now() / 1000) % 22; // same cycle as the traffic lights
            const nsLightT = lightPhaseT < 8 ? 'green' : lightPhaseT < 10 ? 'yellow' : 'red';
            const ewLightT = lightPhaseT < 11 ? 'red' : lightPhaseT < 19 ? 'green' : lightPhaseT < 21 ? 'yellow' : 'red';
            for (const v of traffic) {
              if (v === carRef.current || v.driving || v.stolen) continue; // player/criminal has it
              if (v.explodedAt || v.onFire) { v.speed = Math.max(0, (v.speed || 0) - 8 * dt); continue; }
              if (!v.tCur || !graph.nodes.get(v.tCur)) { // re-route (origin shift, abandoned)
                const nk = nearestNodeKey(v.x, v.y);
                if (!nk) { v.speed = 0; continue; }
                v.tCur = nk; v.tPrev = undefined;
                const n0 = graph.nodes.get(nk)!;
                const dl0 = Math.hypot(n0.x - v.x, n0.y - v.y) || 1;
                v.tSegX = (n0.x - v.x) / dl0; v.tSegY = (n0.y - v.y) / dl0;
              }
              const node = graph.nodes.get(v.tCur)!;
              const distNode = Math.hypot(node.x - v.x, node.y - v.y);
              const passed = (node.x - v.x) * (v.tSegX || 0) + (node.y - v.y) * (v.tSegY || 0) < -2;
              if (distNode < 6.5 || (passed && distNode < 14)) { pickNextNode(v); continue; }
              // target: node center shifted into the right lane
              const tx2 = node.x + (v.tSegY || 0) * laneOff;
              const ty2 = node.y - (v.tSegX || 0) * laneOff;
              const wantAng = Math.atan2(ty2 - v.y, tx2 - v.x);
              let dAng = wantAng - v.angle;
              while (dAng > Math.PI) dAng -= Math.PI * 2;
              while (dAng < -Math.PI) dAng += Math.PI * 2;
              const turnRate = 1.5 * dt * (v.speed < 4 ? 1.5 : 1);
              v.angle += Math.max(-turnRate, Math.min(turnRate, dAng));
              let targetSpeed = v.cruise || 9;
              if (Math.abs(dAng) > 0.45) targetSpeed = Math.min(targetSpeed, 4.2); // slow for the turn
              const fx = Math.cos(v.angle), fy = Math.sin(v.angle);
              // red/yellow light at the junction ahead: stop at crosswalk
              if (node.nbrs.size >= 3 && distNode > 8 && distNode < 30) {
                const myLight = Math.abs(v.tSegY || 0) > Math.abs(v.tSegX || 0) ? nsLightT : ewLightT;
                if (myLight === 'red' || (myLight === 'yellow' && distNode > 15)) {
                  targetSpeed = Math.min(targetSpeed, Math.max(0, (distNode - 10.5) * 0.85));
                }
              }
              // obstacle ahead: other vehicles (traffic, parked, player, cops)
              for (const o of [...allVehicles(), ...(copCarsRef.current as any[])]) {
                if (o === v || o.explodedAt) continue;
                const dx = o.x - v.x, dy = o.y - v.y;
                if (dx * dx + dy * dy > 30 * 30) continue;
                const fwd = dx * fx + dy * fy;
                const side = Math.abs(dx * fy - dy * fx);
                if (fwd > 0 && fwd < 27 && side < 3.4) { // v497 crossing/turning cars at intersections count too, not just same-lane (parked driveway cars sit 13m+ off the lane)
                  targetSpeed = Math.min(targetSpeed, fwd < 11.5 ? 0 : (fwd - 11.5) * 0.85);
                }
              }
              // people / player on foot ahead: brake, do not run them down
              const footPts: Array<[number, number]> = carRef.current.driving ? [] : [[heroP.x, heroP.y]];
              for (const q of peopleRef.current as any[]) {
                if (q.dead || q.act === 'driverSit' || q.act === 'passengerSit' || q.act === 'drive') continue;
                if (Math.abs(q.x - v.x) < 16 && Math.abs(q.y - v.y) < 16) footPts.push([q.x, q.y]);
              }
              for (const [px3, py3] of footPts) {
                const dx = px3 - v.x, dy = py3 - v.y;
                const fwd = dx * fx + dy * fy;
                const side = Math.abs(dx * fy - dy * fx);
                if (fwd > 0 && fwd < 15 && side < 2.9) targetSpeed = Math.min(targetSpeed, fwd < 8.5 ? 0 : (fwd - 8.5) * 0.8);
              }
              const accel = targetSpeed > v.speed ? 4.6 : 9.5; // brake harder than go
              v.speed += Math.max(-accel * dt, Math.min(accel * dt, targetSpeed - v.speed));
              if (v.speed < 0.02 && targetSpeed === 0) v.speed = 0;
              // v499 traffic never drives through a house (corner cuts)
              const tnx = v.x + Math.cos(v.angle) * v.speed * dt;
              const tny = v.y + Math.sin(v.angle) * v.speed * dt;
              if (vehMoveOk(v, tnx, tny)) { v.x = tnx; v.y = tny; } else v.speed = 0;
            }
          }
          resolveVehicleCollisions(); // v497 traffic/player/criminal cars separated + crash damage before vehicles draw
          // v422 ROWBOAT: rare water spawn, one at a time, floating just
          // off a real shoreline so he can step in from the bank and row.
          // Water-only movement above keeps it off land; boats list next:
          // boats done v434; melee after boats (cruise routes exist).
          if (!trucks.some((t: any) => (t.kind === 'rowboat' || t.kind === 'fishingboat' || t.kind === 'speedboat' || t.kind === 'pontoon' || t.kind === 'yacht' || t.kind === 'sailboat' || t.kind === 'tugboat' || t.kind === 'cargoship') && Math.hypot(t.x - heroP.x, t.y - heroP.y) < 320) && performance.now() - ((trucks as any)._boatScanAt || 0) > 5000) {
            (trucks as any)._boatScanAt = performance.now();
            const inPoly = (poly: any, x: number, y: number) => { let ins = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const [xi, yi] = poly[a]; const [xj, yj] = poly[b]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins; } return ins; };
            const inAnyWater = (x: number, y: number) => terrainRef.current.some((tt) => ['water','river','lake','pond','ocean'].includes(tt.kind) && inPoly(tt.polygon, x, y));
            let bestBoat: any = null;
            for (const tt of terrainRef.current) {
              if (!['water','river','lake','pond','ocean'].includes(tt.kind)) continue;
              const poly = tt.polygon;
              for (let a = 0; a < poly.length; a++) {
                const [ax, ay] = poly[a]; const [bx, by] = poly[(a + 1) % poly.length];
                const segLen = Math.hypot(bx - ax, by - ay); if (segLen < 8) continue;
                const steps = Math.max(1, Math.floor(segLen / 15));
                for (let st = 0; st <= steps; st++) {
                  const mx = ax + (bx - ax) * (st / steps), my = ay + (by - ay) * (st / steps);
                  const dHero = Math.hypot(mx - heroP.x, my - heroP.y);
                  if (dHero < 30 || dHero > 150) continue; // v493 was 20-55m: boats popped in on screen
                  if (Math.abs(mx - cx) <= w / 2 / pxPerM + 12 && Math.abs(my - cy) <= h / 2 / pxPerM + 12) continue; // spawn off-screen only
                  const nx2 = -(by - ay) / segLen, ny2 = (bx - ax) / segLen;
                  for (const side of [1, -1]) {
                    const cx2 = mx + nx2 * 3.6 * side, cy2 = my + ny2 * 3.6 * side;
                    const shoreX = mx - nx2 * 2.5 * side, shoreY = my - ny2 * 2.5 * side;
                    if (!inAnyWater(cx2, cy2) || inAnyWater(shoreX, shoreY)) continue;
                    if (allVehicles().some((v: any) => Math.hypot(v.x - cx2, v.y - cy2) < 18)) continue;
                    // v435 boat waters: classify this water by shape --
                    // width ray into the water, polygon area, elongation.
                    // row/fishing/pontoon: lakes, ponds, rivers.
                    // speed/sail/yacht: lakes, ocean. tug/cargo: big
                    // rivers, ocean, ports (marina near shore).
                    if (!(tt as any)._wgeo) { let ar = 0, mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9; for (let q = 0; q < poly.length; q++) { const [x1, y1] = poly[q]; const [x2, y2] = poly[(q + 1) % poly.length]; ar += x1 * y2 - x2 * y1; mnx = Math.min(mnx, x1); mxx = Math.max(mxx, x1); mny = Math.min(mny, y1); mxy = Math.max(mxy, y1); } (tt as any)._wgeo = { area: Math.abs(ar / 2), elong: Math.max(mxx - mnx, mxy - mny) / Math.max(1, Math.min(mxx - mnx, mxy - mny)) }; }
                    let waterW = 1000; for (let rw = 20; rw <= 1000; rw += 20) { if (!inPoly(poly, mx + nx2 * rw * side, my + ny2 * rw * side)) { waterW = rw; break; } }
                    const wgeo = (tt as any)._wgeo;
                    const isPort = (marinaRef.current as any[]).some((m: any) => Math.hypot(m.x - shoreX, m.y - shoreY) < 220);
                    let allowed: string[];
                    if (waterW >= 900) allowed = ['speedboat','sailboat','yacht','tugboat','cargoship']; // ocean / huge lake
                    else if (wgeo.elong >= 2.2 && waterW >= 170) allowed = ['fishingboat','rowboat','pontoon','tugboat','cargoship']; // big river
                    else if (waterW >= 140 && wgeo.elong < 3) allowed = ['fishingboat','speedboat','pontoon','sailboat','rowboat','yacht']; // lake
                    else allowed = ['rowboat','fishingboat','pontoon']; // pond / small river
                    if (isPort && !allowed.includes('tugboat')) allowed = [...allowed, 'tugboat', 'cargoship']; // port
                    if (!bestBoat || Math.abs(dHero - 95) < Math.abs(bestBoat.d - 95)) bestBoat = { x: cx2, y: cy2, ang: Math.atan2(by - ay, bx - ax), d: dHero, shoreX, shoreY, allowed };
                  }
                }
              }
            }
                        if (bestBoat) {
              const boatN = ((trucks as any)._boats = ((trucks as any)._boats || 0) + 1);
              const boatKind = bestBoat.allowed[Math.floor(Math.abs(Math.sin(bestBoat.x * 127.1 + bestBoat.y * 311.7)) * bestBoat.allowed.length) % bestBoat.allowed.length]; // v493 same shore = same boat kind (v435 allowed list for this water)
              const boat: any = { x: bestBoat.x, y: bestBoat.y, angle: bestBoat.ang, speed: 0, driving: false, kind: boatKind, color: boatKind === 'cargoship' ? ['red','blue','green','black','rust'][(boatN - 1) % 5] : boatKind === 'tugboat' ? ['red','blue','green','yellow','teal'][(boatN - 1) % 5] : boatKind === 'sailboat' ? ['blue','red','teal','black','gold'][(boatN - 1) % 5] : boatKind === 'yacht' ? ['blue','red','black','gold','teal'][(boatN - 1) % 5] : boatKind === 'pontoon' ? ['blue','red','green','black','white'][(boatN - 1) % 5] : boatKind === 'speedboat' ? ['red','blue','yellow','white','black'][(boatN - 1) % 5] : boatKind === 'fishingboat' ? ['blue','red','green','white','black'][(boatN - 1) % 5] : ['brown','green','blue','red','white'][(boatN - 1) % 5], health: boatKind === 'cargoship' ? 380 : boatKind === 'tugboat' ? 260 : boatKind === 'sailboat' ? 170 : boatKind === 'yacht' ? 220 : boatKind === 'pontoon' ? 150 : boatKind === 'speedboat' ? 130 : boatKind === 'fishingboat' ? 110 : 60, onFire: false, fireAt: 0, explodedAt: 0, outAt: 0, stolen: false, shoreX: bestBoat.shoreX, shoreY: bestBoat.shoreY };
              // v423: some boats have people in them -- 2 aboard, then 1,
              // then empty, on the benches. They get out to shore and flee
              // when the player takes the boat.
              const aboard = boatN % 3 === 1 ? 2 : boatN % 3 === 2 ? 1 : 0;
              if (aboard) {
                boat.occupants = [];
                for (let oi = 0; oi < aboard; oi++) {
                  const oc: any = { x: boat.x, y: boat.y, tx: boat.x, ty: boat.y, kind: 106 + ((boatN * 5 + oi * 7) % 28), officer: false, personality: 'shy', speed: 1.8, health: 100, dead: false, act: 'passengerSit', actUntil: 0, angle: boat.angle, stealCar: boat, doorSide: oi % 2 ? -1 : 1, seatF: boatKind === 'cargoship' ? -6.0 : boatKind === 'tugboat' ? -2.2 : boatKind === 'sailboat' ? -2.35 : boatKind === 'yacht' ? -2.75 : boatKind === 'pontoon' ? 2.4 : boatKind === 'speedboat' ? -0.35 : boatKind === 'fishingboat' ? (oi === 0 ? -0.9 : 2.2) : aboard === 2 ? (oi === 0 ? 1.25 : -1.25) : 1.25, seatL: boatKind === 'cargoship' ? (oi === 0 ? -1.4 : 1.4) : boatKind === 'tugboat' ? (oi === 0 ? -1.2 : 1.2) : boatKind === 'sailboat' ? (oi === 0 ? -1.55 : 1.55) : boatKind === 'yacht' ? (oi === 0 ? -1.2 : 1.2) : boatKind === 'pontoon' ? (oi === 0 ? -1.15 : 1.15) : boatKind === 'speedboat' ? (oi === 0 ? -0.62 : 0.62) : boatKind === 'fishingboat' ? 0.55 : 0 };
                  boat.occupants.push(oc);
                  (peopleRef.current as any[]).push(oc);
                }
              }
              trucks.push(boat);
            }
          }
          // v488 HELICOPTERS + PLANES IN THEIR PROPER PLACES (his
          // order: "put the helicopters and planes where they go,
          // you got them laying all over the place"). The old
          // v447-v462 spawners dropped every aircraft on any open
          // ground near the player. Now each kind only spawns at
          // its own place, one at a time, parked clear of streets,
          // water and buildings beside that place:
          //   police heli   -> police stations (helipad-clear spot)
          //                    + airports
          //   news heli     -> stadiums / arenas / ballparks /
          //                    downtown hotels + airports
          //   medical heli  -> hospitals only
          //   military heli -> military bases only
          //   tour heli     -> hotels / marinas / fun parks / zoos /
          //                    theaters + airports
          //   cargo heli    -> warehouses / ports (marinas) /
          //                    airports
          //   small plane / jet / glider -> airports only
          //   cargo plane   -> airports + military bases
          //   fighter jet   -> military bases + airports
          //   crop duster   -> farms + airports
          //   biplane       -> airports + fun parks
          //   seaplane      -> on the water off a marina / port
          //                    shoreline (step in from the bank)
          // No proper place near the player = no aircraft laying
          // around. Crew aboard cycle 2 -> 1 -> empty like before;
          // they get out and flee if taken; taking one is stealing.
          // Parked strays from the old spawners (no home place, not
          // taken by the player) are cleaned up; an aircraft the
          // player flew and landed stays where he left it.
          {
            const AIR_HOME: Array<{ kind: string; colors: string[]; health: number; officer: boolean; places: any[][]; clear: number; space: number; reach: number }> = [
              { kind: 'policehelicopter', colors: ['blackwhite','blue','darkblue','white','grey'], health: 240, officer: true, places: [policeRef.current, airportRef.current], clear: 6, space: 19, reach: 200 },
              { kind: 'newshelicopter', colors: ['red','blue','orange','teal','black'], health: 210, officer: false, places: [stadiumRef.current, arenaRef.current, ballparkRef.current, hotelRef.current, airportRef.current], clear: 6, space: 19, reach: 220 },
              { kind: 'medicalhelicopter', colors: ['red','blue','orange','teal','green'], health: 225, officer: false, places: [hospitalRef.current], clear: 6, space: 19, reach: 220 },
              { kind: 'militaryhelicopter', colors: ['olive','darkolive','tan','grey','black'], health: 320, officer: false, places: [militaryRef.current], clear: 7, space: 20, reach: 1000 },
              { kind: 'tourhelicopter', colors: ['orange','teal','pink','yellow','purple'], health: 200, officer: false, places: [hotelRef.current, marinaRef.current, funParkRef.current, zooRef.current, theaterRef.current, airportRef.current], clear: 6, space: 19, reach: 260 },
              { kind: 'cargohelicopter', colors: ['red','blue','yellow','green','grey'], health: 300, officer: false, places: [wareRef.current, marinaRef.current, airportRef.current], clear: 7, space: 21, reach: 320 },
              { kind: 'smallplane', colors: ['red','blue','green','yellow','orange'], health: 180, officer: false, places: [airportRef.current], clear: 7, space: 20, reach: 1000 },
              { kind: 'jet', colors: ['red','blue','teal','gold','black'], health: 220, officer: false, places: [airportRef.current], clear: 9, space: 21, reach: 1000 },
              { kind: 'cargoplane', colors: ['olive','grey','tan','blue','orange'], health: 300, officer: false, places: [airportRef.current, militaryRef.current], clear: 11, space: 24, reach: 1000 },
              { kind: 'fighterjet', colors: ['grey','olive','blue','tan','black'], health: 240, officer: false, places: [militaryRef.current, airportRef.current], clear: 10, space: 22, reach: 1000 },
              { kind: 'cropduster', colors: ['yellow','green','red','blue','white'], health: 170, officer: false, places: [farmRef.current, airportRef.current], clear: 9, space: 20, reach: 1000 },
              { kind: 'glider', colors: ['white','red','blue','yellow','green'], health: 150, officer: false, places: [airportRef.current], clear: 12, space: 24, reach: 1000 },
              { kind: 'biplane', colors: ['red','yellow','blue','green','cream'], health: 165, officer: false, places: [airportRef.current, funParkRef.current], clear: 10, space: 21, reach: 1000 },
            ];
            const AIR_KINDS = [...AIR_HOME.map((a) => a.kind), 'seaplane'];
            // clean up strays the old spawners left laying around
            for (let i = trucks.length - 1; i >= 0; i--) {
              const t = trucks[i];
              if (!AIR_KINDS.includes(t.kind) || t === carRef.current || t.stolen || t.driving || t.onFire || (t.alt || 0) > 1) continue;
              if (t.airHome && Math.hypot(t.x - t.airHome.x, t.y - t.airHome.y) < (t.airReach || 220) + 240) continue; // parked at its place
              if (t.kind === 'seaplane' && t.airHome) continue; // floating at its marina
              if (t.occupants) peopleRef.current = (peopleRef.current as any[]).filter((q: any) => !t.occupants.includes(q));
              trucks.splice(i, 1);
            }
            // spawn scan: a few kinds per tick, rotating, so the
            // spot search never hitches a frame
            if (performance.now() - ((trucks as any)._airScanAt || 0) > 600) {
              (trucks as any)._airScanAt = performance.now();
              const startIdx = ((trucks as any)._airScanIdx = (((trucks as any)._airScanIdx || 0) + 3) % AIR_HOME.length);
              for (let n = 0; n < 3; n++) {
                const spec = AIR_HOME[(startIdx + n) % AIR_HOME.length];
                if (trucks.some((t: any) => t.kind === spec.kind && Math.hypot(t.x - heroP.x, t.y - heroP.y) < 320)) continue;
                // nearest proper place to the player (earlier list
                // = more proper, small distance bonus per list)
                let home: any = null;
                spec.places.forEach((list, li) => {
                  for (const g of list) {
                    const d = Math.hypot(g.x - heroP.x, g.y - heroP.y);
                    if (d > spec.reach + 120) continue; // big places (airport/base grounds) reach far from their label point
                    const score = d + li * 60;
                    if (!home || score < home.score) home = { x: g.x, y: g.y, d, score };
                  }
                });
                if (!home) continue; // no proper place here: none spawn
                // parked spot beside the place: rings around it,
                // clear of water/buildings/streets/other vehicles,
                // inside recycle range of the player, preferring a
                // spot a little way off so it does not pop in
                // under his nose
                let spot: any = null;
                const kindSeed = AIR_HOME.indexOf(spec) * 0.83;
                for (let ring = 0; ring < 10; ring++) {
                  const dist = 36 + ring * 17;
                  for (let ai = 0; ai < 24; ai++) {
                    const aa = ai * Math.PI / 12 + ring * 0.29 + kindSeed;
                    const cx3 = heroP.x + Math.cos(aa) * dist, cy3 = heroP.y + Math.sin(aa) * dist;
                    const dHome = Math.hypot(cx3 - home.x, cy3 - home.y);
                    if (dHome < 20 || dHome > spec.reach) continue; // on its own grounds, not on the building
                    if (Math.abs(cx3 - cx) <= w / 2 / pxPerM + 14 && Math.abs(cy3 - cy) <= h / 2 / pxPerM + 14) continue; // v493 spawn off-screen only
                    if (inWater(cx3, cy3) || inAnyBuilding(cx3, cy3)) continue;
                    if (nearestRoadPt(cx3, cy3, roadsRef.current).d < (spec.reach > 500 ? 9 : 6)) continue; // not in the street (helipad-clear spot may sit by a parking-lot edge)
                    const c = spec.clear * 0.6;
                    if ([[c,0],[-c,0],[0,c],[0,-c]].some(([ox,oy]) => inWater(cx3 + ox, cy3 + oy) || inAnyBuilding(cx3 + ox, cy3 + oy))) continue;
                    if (allVehicles().some((v: any) => Math.hypot(v.x - cx3, v.y - cy3) < spec.space)) continue;
                    const score = Math.abs(dist - (spec.reach > 500 ? 115 : 80)) + dHome * 0.08;
                    if (!spot || score < spot.score) spot = { x: cx3, y: cy3, ang: aa + Math.PI / 2, score };
                  }
                  if (spot && ring >= 4) break; // good enough apron spot found
                }
                if (!spot) continue;
                const airN = ((trucks as any)['_air_' + spec.kind] = ((trucks as any)['_air_' + spec.kind] || 0) + 1);
                const craft: any = { x: spot.x, y: spot.y, angle: spot.ang, speed: 0, driving: false, kind: spec.kind,
                  color: spec.colors[(airN - 1) % 5],
                  health: spec.health, onFire: false, fireAt: 0, explodedAt: 0, outAt: 0, stolen: false, alt: 0, vs: 0,
                  airHome: { x: home.x, y: home.y }, airReach: spec.reach };
                const crew = airN % 3 === 1 ? 2 : airN % 3 === 2 ? 1 : 0;
                if (crew) {
                  craft.occupants = [];
                  for (let oi = 0; oi < crew; oi++) {
                    const oc: any = { x: craft.x, y: craft.y, tx: craft.x, ty: craft.y, kind: 106 + ((airN * 7 + oi * 13) % 28), officer: spec.officer, personality: 'busy', speed: 1.8, health: 100, dead: false, act: 'passengerSit', actUntil: 0, angle: craft.angle, stealCar: craft, doorSide: oi % 2 ? -1 : 1, seatF: 1.6, seatL: oi % 2 ? -0.85 : 0.85 };
                    craft.occupants.push(oc);
                    (peopleRef.current as any[]).push(oc);
                  }
                }
                trucks.push(craft);
              }
            }
            // seaplane: on the water off a marina / port shoreline
            // only -- no marina near, no seaplane laying on a pond
            if (!trucks.some((t: any) => t.kind === 'seaplane' && Math.hypot(t.x - heroP.x, t.y - heroP.y) < 320)
                && marinaRef.current.some((m: any) => Math.hypot(m.x - heroP.x, m.y - heroP.y) < 340)
                && performance.now() - ((trucks as any)._seaplaneScanAt || 0) > 4000) {
              (trucks as any)._seaplaneScanAt = performance.now();
              const inPolyS = (poly: any, x: number, y: number) => { let ins = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const [xi, yi] = poly[a]; const [xj, yj] = poly[b]; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins; } return ins; };
              const inAnyWaterS = (x: number, y: number) => terrainRef.current.some((tt) => ['water','river','lake','pond','ocean'].includes(tt.kind) && inPolyS(tt.polygon, x, y));
              let bestSea: any = null;
              for (const tt of terrainRef.current) {
                if (!['water','river','lake','pond','ocean'].includes(tt.kind)) continue;
                const poly = tt.polygon;
                for (let a = 0; a < poly.length; a++) {
                  const [ax, ay] = poly[a]; const [bx, by] = poly[(a + 1) % poly.length];
                  const segLen = Math.hypot(bx - ax, by - ay); if (segLen < 10) continue;
                  const steps = Math.max(1, Math.floor(segLen / 15));
                  for (let st = 0; st <= steps; st++) {
                    const mx = ax + (bx - ax) * (st / steps), my = ay + (by - ay) * (st / steps);
                    const dHero = Math.hypot(mx - heroP.x, my - heroP.y);
                    if (dHero < 18 || dHero > 292) continue;
                    if (Math.abs(mx - cx) <= w / 2 / pxPerM + 14 && Math.abs(my - cy) <= h / 2 / pxPerM + 14) continue; // v493 spawn off-screen only
                    const marina = (marinaRef.current as any[]).find((m: any) => Math.hypot(m.x - mx, m.y - my) < 300);
                    if (!marina) continue; // port water only
                    const nx2 = -(by - ay) / segLen, ny2 = (bx - ax) / segLen;
                    for (const side of [1, -1]) {
                      const cx2 = mx + nx2 * 5.5 * side, cy2 = my + ny2 * 5.5 * side;
                      const shoreX = mx - nx2 * 2.5 * side, shoreY = my - ny2 * 2.5 * side;
                      if (!inAnyWaterS(cx2, cy2) || inAnyWaterS(shoreX, shoreY)) continue;
                      const angS = Math.atan2(by - ay, bx - ax);
                      if (![[6,0],[-6,0],[0,4],[0,-4]].every(([ox,oy]) => inAnyWaterS(cx2 + Math.cos(angS) * ox - Math.sin(angS) * oy, cy2 + Math.sin(angS) * ox + Math.cos(angS) * oy))) continue; // floats + wingtips over water
                      if (allVehicles().some((v: any) => Math.hypot(v.x - cx2, v.y - cy2) < 16)) continue;
                      if (!bestSea || Math.abs(dHero - 90) < Math.abs(bestSea.d - 90)) bestSea = { x: cx2, y: cy2, ang: angS, d: dHero, shoreX, shoreY, marina };
                    }
                  }
                }
              }
              if (bestSea) {
                const seaN = ((trucks as any)._seaplanes = ((trucks as any)._seaplanes || 0) + 1);
                const sea: any = { x: bestSea.x, y: bestSea.y, angle: bestSea.ang, speed: 0, driving: false, kind: 'seaplane',
                  color: ['teal','orange','red','blue','yellow'][(seaN - 1) % 5],
                  health: 190, onFire: false, fireAt: 0, explodedAt: 0, outAt: 0, stolen: false, alt: 0, vs: 0, shoreX: bestSea.shoreX, shoreY: bestSea.shoreY,
                  airHome: { x: bestSea.marina.x, y: bestSea.marina.y } };
                const crew = seaN % 3 === 1 ? 2 : seaN % 3 === 2 ? 1 : 0;
                if (crew) {
                  sea.occupants = [];
                  for (let oi = 0; oi < crew; oi++) {
                    const oc: any = { x: sea.x, y: sea.y, tx: sea.x, ty: sea.y, kind: 106 + ((seaN * 11 + oi * 13) % 28), officer: false, personality: 'busy', speed: 1.8, health: 100, dead: false, act: 'passengerSit', actUntil: 0, angle: sea.angle, stealCar: sea, doorSide: oi % 2 ? -1 : 1, seatF: 1.6, seatL: oi % 2 ? -0.85 : 0.85 };
                    sea.occupants.push(oc);
                    (peopleRef.current as any[]).push(oc);
                  }
                }
                trucks.push(sea);
              }
            }
          }
          // parked vehicle fire timers (active vehicle handled above)
          const nowP = performance.now();
          for (const v of allVehicles()) {
            if (v === carRef.current) continue;
            if (v.onFire && !v.explodedAt && nowP - v.fireAt > 90000) {
              v.explodedAt = nowP; v.fireAt = nowP;
              weaponRef.current.blasts.push({ x: v.x, y: v.y, at: nowP });
              for (const q of peopleRef.current as any[]) if (Math.hypot(q.x - v.x, q.y - v.y) < 30) { q.health = 0; q.dead = true; q.act = 'dead'; q.deadAt = nowP; q.onFire = true; q.fireAt = nowP; }
              for (const c2 of [...(copCarsRef.current as any[]), ...allVehicles()]) if (c2 !== v && Math.hypot(c2.x - v.x, c2.y - v.y) < 34 && !c2.onFire && !c2.explodedAt) { c2.onFire = true; c2.fireAt = nowP; }
            }
            if (v.explodedAt && nowP - v.explodedAt > 120000) { v.onFire = false; v.explodedAt = 0; v.outAt = nowP; v.health = v.kind === 'policehelicopter' ? 72 : v.kind === 'newshelicopter' ? 63 : v.kind === 'medicalhelicopter' ? 68 : v.kind === 'militaryhelicopter' ? 96 : v.kind === 'tourhelicopter' ? 60 : v.kind === 'biplane' ? 50 : v.kind === 'glider' ? 45 : v.kind === 'cropduster' ? 51 : v.kind === 'fighterjet' ? 72 : v.kind === 'cargoplane' ? 90 : v.kind === 'jet' ? 66 : v.kind === 'seaplane' ? 57 : v.kind === 'smallplane' ? 54 : v.kind === 'cargohelicopter' ? 90 : v.kind === 'cargoship' ? 120 : v.kind === 'tugboat' ? 85 : v.kind === 'sailboat' ? 55 : v.kind === 'yacht' ? 70 : v.kind === 'pontoon' ? 50 : v.kind === 'speedboat' ? 42 : v.kind === 'fishingboat' ? 36 : v.kind === 'rowboat' ? 20 : v.kind === 'musclewagon' ? 48 : v.kind === 'sleepersedan' ? 46 : v.kind === 'gasser' ? 48 : v.kind === 'prostreet' ? 49 : v.kind === 'streetmachine' ? 47 : v.kind === 'hemicoupe' ? 48 : v.kind === 'bigblockcoupe' ? 48 : v.kind === 'ponycar' ? 43 : v.kind === 'mudtruck' ? 63 : v.kind === 'bajatruck' ? 53 : v.kind === 'monstertruck' ? 72 : v.kind === 'rockcrawler' ? 57 : v.kind === 'offroadtruck' ? 56 : v.kind === 'dunebuggy' ? 35 : v.kind === 'sidebyside' ? 38 : v.kind === 'atv' ? 34 : v.kind === 'bicycle' ? 15 : v.kind === 'touringbicycle' ? 17 : v.kind === 'moped' ? 20 : v.kind === 'scooter' ? 23 : v.kind === 'dirtbike' ? 27 : v.kind === 'sportbike' ? 28 : v.kind === 'chopper' ? 30 : v.kind === 'trike' ? 34 : v.kind === 'cruisermotorcycle' ? 32 : v.kind === 'classicrallycar' ? 42 : v.kind === 'prewarroadster' ? 43 : v.kind === 'classicmuscleroadster' ? 45 : v.kind === 'vintageconvertible' ? 44 : v.kind === 'vintagecoupe' ? 44 : v.kind === 'classicracecar' ? 41 : v.kind === 'classicgt' ? 42 : v.kind === 'classicroadster' ? 40 : v.kind === 'turbocoupe' ? 42 : v.kind === 'widebodycar' ? 42 : v.kind === 'stancecar' ? 43 : v.kind === 'rallycar' ? 44 : v.kind === 'dragcar' ? 40 : v.kind === 'driftcar' ? 41 : v.kind === 'streetracer' ? 41 : v.kind === 'utecoupe' ? 43 : v.kind === 'twodoorsedan' ? 43 : v.kind === 'shootingbrake' ? 44 : v.kind === 'grandtourer' ? 45 : v.kind === 'liftbackcoupe' ? 42 : v.kind === 'ttopcoupe' ? 42 : v.kind === 'fastbackcoupe' ? 43 : v.kind === 'hardtopcoupe' ? 44 : v.kind === 'coronervan' ? 53 : v.kind === 'hazmattruck' ? 96 : v.kind === 'firechiefsuv' ? 63 : v.kind === 'policemotorcycle' ? 29 : v.kind === 'swattruck' ? 102 : v.kind === 'telehandler' ? 90 : v.kind === 'backhoe' ? 96 : v.kind === 'steamroller' ? 114 : v.kind === 'wheelloader' ? 108 : v.kind === 'excavator' ? 120 : v.kind === 'bulldozer' ? 126 : v.kind === 'cranetruck' ? 81 : v.kind === 'cementmixer' ? 78 : v.kind === 'militarymotorcycle' ? 27 : v.kind === 'missilelauncher' ? 84 : v.kind === 'militaryambulance' ? 69 : v.kind === 'tank' ? 180 : v.kind === 'apc' ? 114 : v.kind === 'militaryjeep' ? 50 : v.kind === 'humvee' ? 72 : v.kind === 'hotrod' ? 44 : v.kind === 'classiccar' ? 47 : v.kind === 'lowrider' ? 45 : v.kind === 'supercar' ? 45 : v.kind === 'sportscar' ? 42 : v.kind === 'musclecar' ? 47 : v.kind === 'coupe' ? 42 : v.kind === 'convertible' ? 41 : v.kind === 'wagon' ? 39 : v.kind === 'hatchback' ? 36 : v.kind === 'electricsedan' ? 42 : v.kind === 'sportsedan' ? 44 : v.kind === 'luxurysedan' ? 45 : v.kind === 'fullsizesedan' ? 44 : v.kind === 'compactsedan' ? 35 : v.kind === 'militarytruck' ? 78 : v.kind === 'newsvan' ? 48 : v.kind === 'foodtruck' ? 50 : v.kind === 'citybus' ? 68 : v.kind === 'schoolbus' ? 66 : v.kind === 'deliverytruck' ? 50 : v.kind === 'mailtruck' ? 44 : v.kind === 'taxi' ? 39 : v.kind === 'threerowsuv' ? 53 : v.kind === 'electricsuv' ? 45 : v.kind === 'crossover' ? 41 : v.kind === 'policesuv' ? 57 : v.kind === 'offroadsuv' ? 50 : v.kind === 'luxurysuv' ? 51 : v.kind === 'fullsizesuv' ? 56 : v.kind === 'midsizesuv' ? 47 : v.kind === 'compactsuv' ? 42 : v.kind === 'forklift' ? 33 : v.kind === 'golfcart' ? 18 : v.kind === 'limousine' ? 48 : v.kind === 'hearse' ? 45 : v.kind === 'armoredtruck' ? 95 : v.kind === 'buckettruck' ? 55 : v.kind === 'streetsweeper' ? 52 : v.kind === 'garbagetruck' ? 59 : v.kind === 'rv' ? 60 : v.kind === 'minivan' ? 38 : v.kind === 'icecream' ? 45 : v.kind === 'conversionvan' ? 50 : (v.kind === 'cargovan' || v.kind === 'passengervan') ? 48 : v.kind === 'semi' ? 70 : v.kind === 'boxtruck' ? 56 : v.kind === 'dumptruck' ? 58 : v.kind === 'flatbed' ? 55 : v.kind === 'towtruck' ? 52 : v.kind === 'pickupdually' ? 50 : v.kind === 'pickuplong' ? 45 : v.kind === 'pickup' ? 40 : 20; }
          }
        }
        // the vehicles: sedan + pickups, same fire/wreck drawing
        const airTop506: any[] = []; // v506 airborne aircraft redrawn after people/cars
        for (const veh of allVehicles()) {
          { const [vx0, vy0] = toScreen(veh.x, veh.y); const cull0 = ((veh.kind === 'policehelicopter' || veh.kind === 'newshelicopter' || veh.kind === 'medicalhelicopter' || veh.kind === 'militaryhelicopter' || veh.kind === 'tourhelicopter' || veh.kind === 'cargohelicopter' || veh.kind === 'smallplane' || veh.kind === 'seaplane' || veh.kind === 'jet' || veh.kind === 'cargoplane' || veh.kind === 'fighterjet' || veh.kind === 'cropduster' || veh.kind === 'glider' || veh.kind === 'biplane') ? 36 : 16) * pxPerM; if (vx0 < -cull0 || vx0 > w + cull0 || vy0 < -cull0 || vy0 > h + cull0) continue; } // v339 cull before sprite decode/draw
          const carImg = images.get(veh.kind === 'biplane' ? `biplane-${veh.color}` : veh.kind === 'glider' ? `glider-${veh.color}` : veh.kind === 'cropduster' ? `cropduster-${veh.color}` : veh.kind === 'fighterjet' ? `fighterjet-${veh.color}` : veh.kind === 'cargoplane' ? `cargoplane-${veh.color}` : veh.kind === 'jet' ? `jet-${veh.color}` : veh.kind === 'seaplane' ? `seaplane-${veh.color}` : veh.kind === 'smallplane' ? `smallplane-${veh.color}` : veh.kind === 'cargohelicopter' ? `cargohelicopter-${veh.color}` : veh.kind === 'tourhelicopter' ? `tourhelicopter-${veh.color}` : veh.kind === 'militaryhelicopter' ? `militaryhelicopter-${veh.color}` : veh.kind === 'medicalhelicopter' ? `medicalhelicopter-${veh.color}` : veh.kind === 'newshelicopter' ? `newshelicopter-${veh.color}` : veh.kind === 'policehelicopter' ? `policehelicopter-${veh.color}` : veh.kind === 'cargoship' ? `cargoship-${veh.color}` : veh.kind === 'tugboat' ? `tugboat-${veh.color}` : veh.kind === 'sailboat' ? `sailboat-${veh.color}` : veh.kind === 'yacht' ? `yacht-${veh.color}` : veh.kind === 'pontoon' ? `pontoon-${veh.color}` : veh.kind === 'speedboat' ? `speedboat-${veh.color}` : veh.kind === 'fishingboat' ? `fishingboat-${veh.color}` : veh.kind === 'rowboat' ? `rowboat-${veh.color}` : veh.kind === 'musclewagon' ? `musclewagon-${veh.color}` : veh.kind === 'sleepersedan' ? `sleepersedan-${veh.color}` : veh.kind === 'gasser' ? `gasser-${veh.color}` : veh.kind === 'prostreet' ? `prostreet-${veh.color}` : veh.kind === 'streetmachine' ? `streetmachine-${veh.color}` : veh.kind === 'hemicoupe' ? `hemicoupe-${veh.color}` : veh.kind === 'bigblockcoupe' ? `bigblockcoupe-${veh.color}` : veh.kind === 'ponycar' ? `ponycar-${veh.color}` : veh.kind === 'mudtruck' ? `mudtruck-${veh.color}` : veh.kind === 'bajatruck' ? `bajatruck-${veh.color}` : veh.kind === 'monstertruck' ? `monstertruck-${veh.color}` : veh.kind === 'rockcrawler' ? `rockcrawler-${veh.color}` : veh.kind === 'offroadtruck' ? `offroadtruck-${veh.color}` : veh.kind === 'dunebuggy' ? `dunebuggy-${veh.color}` : veh.kind === 'sidebyside' ? `sidebyside-${veh.color}` : veh.kind === 'atv' ? `atv-${veh.color}` : veh.kind === 'bicycle' ? `bicycle-${veh.color}` : veh.kind === 'touringbicycle' ? `touringbicycle-${veh.color}` : veh.kind === 'moped' ? `moped-${veh.color}` : veh.kind === 'scooter' ? `scooter-${veh.color}` : veh.kind === 'dirtbike' ? `dirtbike-${veh.color}` : veh.kind === 'sportbike' ? `sportbike-${veh.color}` : veh.kind === 'chopper' ? `chopper-${veh.color}` : veh.kind === 'trike' ? `trike-${veh.color}` : veh.kind === 'cruisermotorcycle' ? `cruisermotorcycle-${veh.color}` : veh.kind === 'classicrallycar' ? `classicrallycar-${veh.color}` : veh.kind === 'prewarroadster' ? `prewarroadster-${veh.color}` : veh.kind === 'classicmuscleroadster' ? `classicmuscleroadster-${veh.color}` : veh.kind === 'vintageconvertible' ? `vintageconvertible-${veh.color}` : veh.kind === 'vintagecoupe' ? `vintagecoupe-${veh.color}` : veh.kind === 'classicracecar' ? `classicracecar-${veh.color}` : veh.kind === 'classicgt' ? `classicgt-${veh.color}` : veh.kind === 'classicroadster' ? `classicroadster-${veh.color}` : veh.kind === 'turbocoupe' ? `turbocoupe-${veh.color}` : veh.kind === 'widebodycar' ? `widebodycar-${veh.color}` : veh.kind === 'stancecar' ? `stancecar-${veh.color}` : veh.kind === 'rallycar' ? `rallycar-${veh.color}` : veh.kind === 'dragcar' ? `dragcar-${veh.color}` : veh.kind === 'driftcar' ? `driftcar-${veh.color}` : veh.kind === 'streetracer' ? `streetracer-${veh.color}` : veh.kind === 'utecoupe' ? `utecoupe-${veh.color}` : veh.kind === 'twodoorsedan' ? `twodoorsedan-${veh.color}` : veh.kind === 'shootingbrake' ? `shootingbrake-${veh.color}` : veh.kind === 'grandtourer' ? `grandtourer-${veh.color}` : veh.kind === 'liftbackcoupe' ? `liftbackcoupe-${veh.color}` : veh.kind === 'ttopcoupe' ? `ttopcoupe-${veh.color}` : veh.kind === 'fastbackcoupe' ? `fastbackcoupe-${veh.color}` : veh.kind === 'hardtopcoupe' ? `hardtopcoupe-${veh.color}` : veh.kind === 'coronervan' ? `coronervan-${veh.color}` : veh.kind === 'hazmattruck' ? `hazmattruck-${veh.color}` : veh.kind === 'firechiefsuv' ? `firechiefsuv-${veh.color}` : veh.kind === 'policemotorcycle' ? `policemotorcycle-${veh.color}` : veh.kind === 'swattruck' ? `swattruck-${veh.color}` : veh.kind === 'telehandler' ? `telehandler-${veh.color}` : veh.kind === 'backhoe' ? `backhoe-${veh.color}` : veh.kind === 'steamroller' ? `steamroller-${veh.color}` : veh.kind === 'wheelloader' ? `wheelloader-${veh.color}` : veh.kind === 'excavator' ? `excavator-${veh.color}` : veh.kind === 'bulldozer' ? `bulldozer-${veh.color}` : veh.kind === 'cranetruck' ? `cranetruck-${veh.color}` : veh.kind === 'cementmixer' ? `cementmixer-${veh.color}` : veh.kind === 'militarymotorcycle' ? `militarymotorcycle-${veh.color}` : veh.kind === 'missilelauncher' ? `missilelauncher-${veh.color}` : veh.kind === 'militaryambulance' ? `militaryambulance-${veh.color}` : veh.kind === 'tank' ? `tank-${veh.color}` : veh.kind === 'apc' ? `apc-${veh.color}` : veh.kind === 'militaryjeep' ? `militaryjeep-${veh.color}` : veh.kind === 'humvee' ? `humvee-${veh.color}` : veh.kind === 'hotrod' ? `hotrod-${veh.color}` : veh.kind === 'classiccar' ? `classiccar-${veh.color}` : veh.kind === 'lowrider' ? `lowrider-${veh.color}` : veh.kind === 'wingsupercar' ? `wingsupercar-${veh.color}` : veh.kind === 'carbonsupercar' ? `carbonsupercar-${veh.color}` : veh.kind === 'twinturbosupercar' ? `twinturbosupercar-${veh.color}` : veh.kind === 'v12supercar' ? `v12supercar-${veh.color}` : veh.kind === 'electrichypercar' ? `electrichypercar-${veh.color}` : veh.kind === 'tracksupercar' ? `tracksupercar-${veh.color}` : veh.kind === 'roadstersupercar' ? `roadstersupercar-${veh.color}` : veh.kind === 'hypercar' ? `hypercar-${veh.color}` : veh.kind === 'supercar' ? `supercar-${veh.color}` : veh.kind === 'sportscar' ? `sportscar-${veh.color}` : veh.kind === 'musclecar' ? `musclecar-${veh.color}` : veh.kind === 'coupe' ? `coupe-${veh.color}` : veh.kind === 'convertible' ? `convertible-${veh.color}` : veh.kind === 'wagon' ? `wagon-${veh.color}` : veh.kind === 'hatchback' ? `hatchback-${veh.color}` : veh.kind === 'electricsedan' ? `electricsedan-${veh.color}` : veh.kind === 'sportsedan' ? `sportsedan-${veh.color}` : veh.kind === 'luxurysedan' ? `luxurysedan-${veh.color}` : veh.kind === 'fullsizesedan' ? `fullsizesedan-${veh.color}` : veh.kind === 'compactsedan' ? `compactsedan-${veh.color}` : veh.kind === 'militarytruck' ? `militarytruck-${veh.color}` : veh.kind === 'newsvan' ? `newsvan-${veh.color}` : veh.kind === 'foodtruck' ? `foodtruck-${veh.color}` : veh.kind === 'citybus' ? `citybus-${veh.color}` : veh.kind === 'schoolbus' ? `schoolbus-${veh.color}` : veh.kind === 'deliverytruck' ? `deliverytruck-${veh.color}` : veh.kind === 'mailtruck' ? `mailtruck-${veh.color}` : veh.kind === 'taxi' ? `taxi-${veh.color}` : veh.kind === 'threerowsuv' ? `threerowsuv-${veh.color}` : veh.kind === 'electricsuv' ? `electricsuv-${veh.color}` : veh.kind === 'crossover' ? `crossover-${veh.color}` : veh.kind === 'policesuv' ? `policesuv-${veh.color}` : veh.kind === 'offroadsuv' ? `offroadsuv-${veh.color}` : veh.kind === 'luxurysuv' ? `luxurysuv-${veh.color}` : veh.kind === 'fullsizesuv' ? `fullsizesuv-${veh.color}` : veh.kind === 'midsizesuv' ? `midsizesuv-${veh.color}` : veh.kind === 'compactsuv' ? `compactsuv-${veh.color}` : veh.kind === 'forklift' ? `forklift-${veh.color}` : veh.kind === 'golfcart' ? `golfcart-${veh.color}` : veh.kind === 'limousine' ? `limousine-${veh.color}` : veh.kind === 'hearse' ? `hearse-${veh.color}` : veh.kind === 'armoredtruck' ? `armoredtruck-${veh.color}` : veh.kind === 'buckettruck' ? `buckettruck-${veh.color}` : veh.kind === 'streetsweeper' ? `streetsweeper-${veh.color}` : veh.kind === 'garbagetruck' ? `garbagetruck-${veh.color}` : veh.kind === 'rv' ? `rv-${veh.color}` : veh.kind === 'icecream' ? `icecream-${veh.color}` : veh.kind === 'conversionvan' ? `conversionvan-${veh.color}` : veh.kind === 'minivan' ? `minivan-${veh.color}` : veh.kind === 'passengervan' ? `passengervan-${veh.color}` : veh.kind === 'cargovan' ? `cargovan-${veh.color}` : veh.kind === 'semi' ? `semitractor-${veh.color}` : veh.kind === 'boxtruck' ? `boxtruck-${veh.color}` : veh.kind === 'dumptruck' ? `dumptruck-${veh.color}` : veh.kind === 'towtruck' ? `towtruck-${veh.color}` : veh.kind === 'flatbed' ? `flatbed-${veh.color}` : veh.kind === 'pickupdually' ? `pickupdually-${veh.color}` : veh.kind === 'pickuplong' ? `pickuplong-${veh.color}` : veh.kind === 'pickup' ? `pickup-${veh.color}` : 'car-red');
          if (!carImg || !carImg.complete) continue;
          const carLen = (veh.kind === 'biplane' ? 19.0 : veh.kind === 'glider' ? 24.0 : veh.kind === 'cropduster' ? 16.8 : veh.kind === 'fighterjet' ? 17.6 : veh.kind === 'cargoplane' ? 19.2 : veh.kind === 'jet' ? 15.8 : veh.kind === 'seaplane' ? 13.4 : veh.kind === 'smallplane' ? 12.8 : veh.kind === 'cargohelicopter' ? 15.2 : veh.kind === 'tourhelicopter' ? 13.0 : veh.kind === 'militaryhelicopter' ? 14.2 : veh.kind === 'medicalhelicopter' ? 13.0 : veh.kind === 'newshelicopter' ? 12.6 : veh.kind === 'policehelicopter' ? 13.4 : veh.kind === 'cargoship' ? 17.0 : veh.kind === 'tugboat' ? 10.2 : veh.kind === 'sailboat' ? 10.7 : veh.kind === 'yacht' ? 11.8 : veh.kind === 'pontoon' ? 9.0 : veh.kind === 'speedboat' ? 8.2 : veh.kind === 'fishingboat' ? 7.8 : veh.kind === 'rowboat' ? 5.4 : veh.kind === 'musclewagon' ? 6.6 : veh.kind === 'sleepersedan' ? 6.2 : veh.kind === 'gasser' ? 6.4 : veh.kind === 'prostreet' ? 6.6 : veh.kind === 'streetmachine' ? 6.4 : veh.kind === 'hemicoupe' ? 6.4 : veh.kind === 'bigblockcoupe' ? 6.4 : veh.kind === 'ponycar' ? 6.0 : veh.kind === 'mudtruck' ? 9.8 : veh.kind === 'bajatruck' ? 9.0 : veh.kind === 'monstertruck' ? 9.4 : veh.kind === 'rockcrawler' ? 5.6 : veh.kind === 'offroadtruck' ? 8.8 : veh.kind === 'dunebuggy' ? 4.9 : veh.kind === 'sidebyside' ? 5.2 : veh.kind === 'atv' ? 4.0 : veh.kind === 'bicycle' ? 3.6 : veh.kind === 'touringbicycle' ? 3.8 : veh.kind === 'moped' ? 3.6 : veh.kind === 'scooter' ? 3.4 : veh.kind === 'dirtbike' ? 4.1 : veh.kind === 'sportbike' ? 4.0 : veh.kind === 'chopper' ? 4.8 : veh.kind === 'trike' ? 4.4 : veh.kind === 'cruisermotorcycle' ? 4.2 : veh.kind === 'classicrallycar' ? 6.3 : veh.kind === 'prewarroadster' ? 6.6 : veh.kind === 'classicmuscleroadster' ? 6.6 : veh.kind === 'vintageconvertible' ? 6.6 : veh.kind === 'vintagecoupe' ? 6.6 : veh.kind === 'classicracecar' ? 6.4 : veh.kind === 'classicgt' ? 6.6 : veh.kind === 'classicroadster' ? 6.0 : veh.kind === 'turbocoupe' ? 6.4 : veh.kind === 'widebodycar' ? 6.6 : veh.kind === 'stancecar' ? 6.6 : veh.kind === 'rallycar' ? 6.2 : veh.kind === 'dragcar' ? 7.4 : veh.kind === 'driftcar' ? 6.4 : veh.kind === 'streetracer' ? 6.3 : veh.kind === 'utecoupe' ? 6.8 : veh.kind === 'twodoorsedan' ? 6.6 : veh.kind === 'shootingbrake' ? 6.9 : veh.kind === 'grandtourer' ? 6.8 : veh.kind === 'liftbackcoupe' ? 6.4 : veh.kind === 'ttopcoupe' ? 6.4 : veh.kind === 'fastbackcoupe' ? 6.4 : veh.kind === 'hardtopcoupe' ? 6.6 : veh.kind === 'coronervan' ? 8.6 : veh.kind === 'hazmattruck' ? 11.4 : veh.kind === 'firechiefsuv' ? 7.3 : veh.kind === 'policemotorcycle' ? 4.0 : veh.kind === 'swattruck' ? 9.6 : veh.kind === 'telehandler' ? 8.8 : veh.kind === 'backhoe' ? 8.8 : veh.kind === 'steamroller' ? 7.5 : veh.kind === 'wheelloader' ? 9.6 : veh.kind === 'excavator' ? 10.8 : veh.kind === 'bulldozer' ? 8.6 : veh.kind === 'cranetruck' ? 11.0 : veh.kind === 'cementmixer' ? 10.6 : veh.kind === 'militarymotorcycle' ? 3.9 : veh.kind === 'missilelauncher' ? 11.0 : veh.kind === 'militaryambulance' ? 10.6 : veh.kind === 'tank' ? 10.6 : veh.kind === 'apc' ? 9.0 : veh.kind === 'militaryjeep' ? 5.2 : veh.kind === 'humvee' ? 6.7 : veh.kind === 'hotrod' ? 6.4 : veh.kind === 'classiccar' ? 6.8 : veh.kind === 'lowrider' ? 6.9 : veh.kind === 'wingsupercar' ? 7.25 : veh.kind === 'carbonsupercar' ? 7.2 : veh.kind === 'twinturbosupercar' ? 7.25 : veh.kind === 'v12supercar' ? 7.3 : veh.kind === 'electrichypercar' ? 7.25 : veh.kind === 'tracksupercar' ? 7.2 : veh.kind === 'roadstersupercar' ? 7.1 : veh.kind === 'hypercar' ? 7.3 : veh.kind === 'supercar' ? 6.8 : veh.kind === 'sportscar' ? 6.4 : veh.kind === 'musclecar' ? 6.6 : veh.kind === 'coupe' ? 6.4 : veh.kind === 'convertible' ? 6.4 : veh.kind === 'wagon' ? 6.4 : veh.kind === 'hatchback' ? 5.5 : veh.kind === 'electricsedan' ? 6.5 : veh.kind === 'sportsedan' ? 6.5 : veh.kind === 'luxurysedan' ? 6.6 : veh.kind === 'fullsizesedan' ? 6.8 : veh.kind === 'compactsedan' ? 5.6 : veh.kind === 'foodtruck' ? 9.6 : veh.kind === 'citybus' ? 13.1 : veh.kind === 'schoolbus' ? 12.8 : veh.kind === 'deliverytruck' ? 8.6 : veh.kind === 'mailtruck' ? 7.6 : veh.kind === 'taxi' ? 6.4 : veh.kind === 'threerowsuv' ? 7.2 : veh.kind === 'electricsuv' ? 6.8 : veh.kind === 'crossover' ? 6.8 : veh.kind === 'policesuv' ? 7.3 : veh.kind === 'offroadsuv' ? 6.7 : veh.kind === 'luxurysuv' ? 7.0 : veh.kind === 'fullsizesuv' ? 7.3 : veh.kind === 'midsizesuv' ? 6.8 : veh.kind === 'compactsuv' ? 6.9 : veh.kind === 'forklift' ? 5.7 : veh.kind === 'golfcart' ? 9.4 : (veh.kind === 'cargovan' || veh.kind === 'passengervan' || veh.kind === 'minivan' || veh.kind === 'conversionvan' || veh.kind === 'icecream' || veh.kind === 'newsvan') ? 10.6 : veh.kind === 'semi' ? 10.6 : veh.kind === 'limousine' || veh.kind === 'hearse' || veh.kind === 'armoredtruck' || veh.kind === 'buckettruck' || veh.kind === 'streetsweeper' || veh.kind === 'garbagetruck' || veh.kind === 'militarytruck' || veh.kind === 'rv' || veh.kind === 'flatbed' || veh.kind === 'towtruck' || veh.kind === 'dumptruck' || veh.kind === 'boxtruck' ? 10.6 : veh.kind === 'pickuplong' || veh.kind === 'pickupdually' ? 10.1 : veh.kind === 'pickup' ? 6.2 : 6.4) * pxPerM * (['bicycle','touringbicycle','moped','scooter','dirtbike','sportbike','chopper','trike','cruisermotorcycle','policemotorcycle','militarymotorcycle'].includes(veh.kind) ? 0.92 : ['rowboat','fishingboat','speedboat','pontoon','yacht','sailboat','tugboat','cargoship'].includes(veh.kind) ? 1.15 : ['biplane','glider','cropduster','fighterjet','cargoplane','jet','seaplane','smallplane','cargohelicopter','tourhelicopter','militaryhelicopter','medicalhelicopter','newshelicopter','policehelicopter'].includes(veh.kind) ? 1.05 : veh.kind === 'golfcart' ? 1.1 : 1.28); // v496 right sizes: cars/trucks up vs people+roads, bikes down // v307 golf cart scaled up: canvas 9.4m, visible ~4.4m (240/512), close to sedan 5.1m but clearly smaller; v306 design unchanged // v283 flatbed 9.8m visible (474/512), v284 tow 8.3m (400/512), v285 dump 8.5m (410/512), v286 box 8.6m (414/512), v288 cargo van 7.2m visible (348/512) same scale, long/dually 8.9m (451/512)
          const nowCar = performance.now();
          const wrecked = !!veh.explodedAt;
          const [carSx, carSy] = toScreen(veh.x, veh.y);
          const cullM = veh.kind === 'semi' ? carLen * 2.4 : carLen; if (carSx < -cullM || carSx > w + cullM || carSy < -cullM || carSy > h + cullM) continue;
          if (wrecked) { // scorch mark + blown-off debris around it
            ctx.fillStyle = 'rgba(12,10,9,0.38)';
            ctx.beginPath(); ctx.ellipse(carSx, carSy - (veh.alt || 0) * pxPerM * 0.55 + carLen * 0.06, carLen * 0.66, carLen * 0.44, 0, 0, Math.PI * 2); ctx.fill(); // v452 scorch on the crash surface
            for (let di = 0; di < 10; di++) {
              const da = di * 2.399 + 0.7, dd = carLen * (0.44 + (di % 4) * 0.14);
              ctx.fillStyle = di % 3 ? 'rgba(28,25,23,0.95)' : 'rgba(72,66,60,0.95)';
              ctx.save(); ctx.translate(carSx + Math.cos(da) * dd, carSy - (veh.alt || 0) * pxPerM * 0.55 + Math.sin(da) * dd * 0.62); ctx.rotate(da);
              ctx.fillRect(-carLen * 0.06, -carLen * 0.03, carLen * 0.12, carLen * 0.06); ctx.restore();
            }
          }
          if (veh.kind === 'semi') { // v287 articulated trailer: hitch-follow physics
            const hx = veh.x - Math.cos(veh.angle) * 2.35, hy = veh.y - Math.sin(veh.angle) * 2.35; // fifth wheel
            if (veh.trX === undefined) { veh.trX = hx - Math.cos(veh.angle) * 5.3; veh.trY = hy - Math.sin(veh.angle) * 5.3; veh.trAngle = veh.angle; }
            const dx = hx - veh.trX, dy = hy - veh.trY, dd = Math.hypot(dx, dy) || 1;
            veh.trX = hx - (dx / dd) * 5.3; veh.trY = hy - (dy / dd) * 5.3; // kingpin 5.3m ahead of trailer center
            veh.trAngle = Math.atan2(dy, dx);
            const trImg = images.get(`semitrailer-${veh.color}`);
            if (trImg && trImg.complete) {
              const trLen = 15.9 * 1.28 * pxPerM; // v496 trailer scales with tractor // 768px canvas, same scale as tractor (trailer ~13m visible)
              const [trSx, trSy] = toScreen(veh.trX, veh.trY);
              ctx.save(); ctx.translate(trSx, trSy); ctx.rotate(-veh.trAngle + (wrecked ? 0.12 : 0));
              ctx.fillStyle = 'rgba(10,14,20,0.13)';
              ctx.beginPath(); ctx.ellipse(5, 8, trLen * 0.46, trLen * 0.16, 0, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = 'rgba(10,14,20,0.20)';
              ctx.beginPath(); ctx.ellipse(4, 6, trLen * 0.41, trLen * 0.13, 0, 0, Math.PI * 2); ctx.fill();
              ctx.drawImage(wrecked ? wreckSprite(trImg) : trImg, -trLen / 2, -trLen / 2, trLen, trLen);
              ctx.restore();
            }
          }
          if ((veh.kind === 'policehelicopter' || veh.kind === 'newshelicopter' || veh.kind === 'medicalhelicopter' || veh.kind === 'militaryhelicopter' || veh.kind === 'tourhelicopter' || veh.kind === 'cargohelicopter' || veh.kind === 'smallplane' || veh.kind === 'seaplane' || veh.kind === 'jet' || veh.kind === 'cargoplane' || veh.kind === 'fighterjet' || veh.kind === 'cropduster' || veh.kind === 'glider' || veh.kind === 'biplane') && !veh.driving && (veh.alt || 0) > 0) {
            const sup = surfaceAt(veh.x, veh.y, veh); veh.surfaceAlt = sup.h; // v452 parked on roof/vehicle: settles if support goes
            if ((veh.alt || 0) > sup.h + 0.02) veh.alt = Math.max(sup.h, (veh.alt || 0) - 0.18);
          }
          const heliAlt = (veh.kind === 'policehelicopter' || veh.kind === 'newshelicopter' || veh.kind === 'medicalhelicopter' || veh.kind === 'militaryhelicopter' || veh.kind === 'tourhelicopter' || veh.kind === 'cargohelicopter' || veh.kind === 'smallplane' || veh.kind === 'seaplane' || veh.kind === 'jet' || veh.kind === 'cargoplane' || veh.kind === 'fighterjet' || veh.kind === 'cropduster' || veh.kind === 'glider' || veh.kind === 'biplane') ? (veh.alt || 0) : 0;
          if ((veh.kind === 'policehelicopter' || veh.kind === 'newshelicopter' || veh.kind === 'medicalhelicopter' || veh.kind === 'militaryhelicopter' || veh.kind === 'tourhelicopter' || veh.kind === 'cargohelicopter' || veh.kind === 'smallplane' || veh.kind === 'seaplane' || veh.kind === 'jet' || veh.kind === 'cargoplane' || veh.kind === 'fighterjet' || veh.kind === 'cropduster' || veh.kind === 'glider' || veh.kind === 'biplane') && !wrecked) { // v452 shadow on the surface below it (ground/roof/vehicle), body rises
            const clear = Math.max(0, heliAlt - (veh.surfaceAlt || 0));
            ctx.fillStyle = `rgba(10,14,20,${Math.max(0.07, 0.30 - clear * 0.007).toFixed(3)})`;
            ctx.beginPath(); ctx.ellipse(carSx + clear * pxPerM * 0.38, carSy - (veh.surfaceAlt || 0) * pxPerM * 0.55 + clear * pxPerM * 0.20, carLen * (0.40 + clear * 0.010), carLen * (0.17 + clear * 0.005), -veh.angle, 0, Math.PI * 2); ctx.fill();
          }
          ctx.save();
          ctx.translate(carSx + (veh.kind === 'tank' && veh.driving && nowCar - weaponRef.current.tankCannonAt < 300 ? Math.sin(nowCar / 16) * 3.2 : 0), carSy + (veh.kind === 'tank' && veh.driving && nowCar - weaponRef.current.tankCannonAt < 300 ? Math.cos(nowCar / 19) * 2.4 : 0) + (veh.kind === 'lowrider' && veh.driving && Math.abs(veh.speed) > 1 && Math.abs(veh.speed) < 14 ? -Math.abs(Math.sin(nowCar / 190)) * 2.5 : 0) - heliAlt * pxPerM * 0.55); // v345 hydraulics bob; v447 heli body rises with altitude
          if (heliAlt > 0) { const hs = 1 + heliAlt * 0.010; ctx.scale(hs, hs); } // closer to camera when high
          ctx.rotate(-veh.angle + (wrecked ? 0.18 : 0));
          if ((veh.kind === 'militarymotorcycle' || veh.kind === 'policemotorcycle' || veh.kind === 'cruisermotorcycle' || veh.kind === 'trike' ||  veh.kind === 'chopper' || veh.kind === 'sportbike' || veh.kind === 'dirtbike' || veh.kind === 'scooter' || veh.kind === 'moped' || veh.kind === 'touringbicycle' || veh.kind === 'bicycle') && !wrecked) { const leanAmt = veh.driving ? (veh.lean || 0) : 0.22; ctx.translate(0, leanAmt * carLen * 0.07); ctx.scale(1, 1 - Math.abs(leanAmt) * 0.10); } // v356 lean into turns; parked leans on kickstand
          if (wrecked) { const bounce = Math.max(0, 1 - (nowCar - veh.explodedAt) / 550); ctx.scale(1 + Math.sin(bounce * Math.PI) * 0.10, 0.90); } // blown crooked + squashed, hops at the blast
          const shadowLen = (veh.kind === 'policehelicopter' || veh.kind === 'newshelicopter' || veh.kind === 'medicalhelicopter' || veh.kind === 'militaryhelicopter' || veh.kind === 'tourhelicopter' || veh.kind === 'cargohelicopter' || veh.kind === 'smallplane' || veh.kind === 'seaplane' || veh.kind === 'jet' || veh.kind === 'cargoplane' || veh.kind === 'fighterjet' || veh.kind === 'cropduster' || veh.kind === 'glider' || veh.kind === 'biplane') ? 0 : veh.kind === 'cargoship' ? carLen * 0.86 : veh.kind === 'tugboat' ? carLen * 0.86 : veh.kind === 'sailboat' ? carLen * 0.86 : veh.kind === 'yacht' ? carLen * 0.86 : veh.kind === 'pontoon' ? carLen * 0.86 : veh.kind === 'speedboat' ? carLen * 0.86 : veh.kind === 'fishingboat' ? carLen * 0.86 : veh.kind === 'rowboat' ? carLen * 0.86 : veh.kind === 'musclewagon' ? carLen * 0.86 : veh.kind === 'sleepersedan' ? carLen * 0.86 : veh.kind === 'gasser' ? carLen * 0.86 : veh.kind === 'prostreet' ? carLen * 0.86 : veh.kind === 'streetmachine' ? carLen * 0.86 : veh.kind === 'hemicoupe' ? carLen * 0.86 : veh.kind === 'bigblockcoupe' ? carLen * 0.86 : veh.kind === 'ponycar' ? carLen * 0.85 : veh.kind === 'mudtruck' ? carLen * 0.88 : veh.kind === 'bajatruck' ? carLen * 0.88 : veh.kind === 'monstertruck' ? carLen * 0.88 : veh.kind === 'rockcrawler' ? carLen * 0.88 : veh.kind === 'offroadtruck' ? carLen * 0.88 : veh.kind === 'dunebuggy' ? carLen * 0.88 : veh.kind === 'sidebyside' ? carLen * 0.88 : veh.kind === 'atv' ? carLen * 0.88 : veh.kind === 'bicycle' ? carLen * 0.80 : veh.kind === 'touringbicycle' ? carLen * 0.82 : veh.kind === 'moped' ? carLen * 0.80 : veh.kind === 'scooter' ? carLen * 0.80 : veh.kind === 'dirtbike' ? carLen * 0.80 : veh.kind === 'sportbike' ? carLen * 0.78 : veh.kind === 'chopper' ? carLen * 0.80 : veh.kind === 'trike' ? carLen * 0.82 : veh.kind === 'cruisermotorcycle' ? carLen * 0.80 : veh.kind === 'classicrallycar' ? carLen * 0.86 : veh.kind === 'prewarroadster' ? carLen * 0.86 : veh.kind === 'classicmuscleroadster' ? carLen * 0.86 : veh.kind === 'vintageconvertible' ? carLen * 0.86 : veh.kind === 'vintagecoupe' ? carLen * 0.86 : veh.kind === 'classicracecar' ? carLen * 0.86 : veh.kind === 'classicgt' ? carLen * 0.86 : veh.kind === 'classicroadster' ? carLen * 0.86 : veh.kind === 'turbocoupe' ? carLen * 0.86 : veh.kind === 'widebodycar' ? carLen * 0.86 : veh.kind === 'stancecar' ? carLen * 0.86 : veh.kind === 'rallycar' ? carLen * 0.86 : veh.kind === 'dragcar' ? carLen * 0.86 : veh.kind === 'driftcar' ? carLen * 0.86 : veh.kind === 'streetracer' ? carLen * 0.86 : veh.kind === 'utecoupe' ? carLen * 0.86 : veh.kind === 'twodoorsedan' ? carLen * 0.86 : veh.kind === 'shootingbrake' ? carLen * 0.86 : veh.kind === 'grandtourer' ? carLen * 0.86 : veh.kind === 'liftbackcoupe' ? carLen * 0.86 : veh.kind === 'ttopcoupe' ? carLen * 0.86 : veh.kind === 'fastbackcoupe' ? carLen * 0.86 : veh.kind === 'hardtopcoupe' ? carLen * 0.86 : veh.kind === 'coronervan' ? carLen * 0.86 : veh.kind === 'hazmattruck' ? carLen * 0.86 : veh.kind === 'firechiefsuv' ? carLen * 0.92 : veh.kind === 'policemotorcycle' ? carLen * 0.78 : veh.kind === 'swattruck' ? carLen * 0.85 : veh.kind === 'telehandler' ? carLen * 0.86 : veh.kind === 'backhoe' ? carLen * 0.86 : veh.kind === 'steamroller' ? carLen * 0.86 : veh.kind === 'wheelloader' ? carLen * 0.86 : veh.kind === 'excavator' ? carLen * 0.86 : veh.kind === 'bulldozer' ? carLen * 0.86 : veh.kind === 'cranetruck' ? carLen * 0.84 : veh.kind === 'cementmixer' ? carLen * 0.82 : veh.kind === 'militarymotorcycle' ? carLen * 0.78 : veh.kind === 'missilelauncher' ? carLen * 0.82 : veh.kind === 'militaryambulance' ? carLen * 0.82 : veh.kind === 'tank' ? carLen * 0.80 : veh.kind === 'apc' ? carLen * 0.84 : veh.kind === 'militaryjeep' ? carLen * 0.74 : veh.kind === 'humvee' ? carLen * 0.84 : veh.kind === 'hotrod' ? carLen * 0.83 : veh.kind === 'classiccar' ? carLen * 0.86 : veh.kind === 'lowrider' ? carLen * 0.86 : veh.kind === 'wingsupercar' ? carLen * 0.90 : veh.kind === 'carbonsupercar' ? carLen * 0.90 : veh.kind === 'twinturbosupercar' ? carLen * 0.90 : veh.kind === 'v12supercar' ? carLen * 0.90 : veh.kind === 'electrichypercar' ? carLen * 0.90 : veh.kind === 'tracksupercar' ? carLen * 0.90 : veh.kind === 'roadstersupercar' ? carLen * 0.90 : veh.kind === 'hypercar' ? carLen * 0.90 : veh.kind === 'supercar' ? carLen * 0.90 : veh.kind === 'sportscar' ? carLen * 0.84 : veh.kind === 'musclecar' ? carLen * 0.86 : veh.kind === 'coupe' ? carLen * 0.82 : veh.kind === 'convertible' ? carLen * 0.83 : veh.kind === 'wagon' ? carLen * 0.84 : veh.kind === 'hatchback' ? carLen * 0.80 : veh.kind === 'electricsedan' ? carLen * 0.83 : veh.kind === 'sportsedan' ? carLen * 0.83 : veh.kind === 'luxurysedan' ? carLen * 0.83 : veh.kind === 'fullsizesedan' ? carLen * 0.84 : veh.kind === 'compactsedan' ? carLen * 0.80 : veh.kind === 'militarytruck' ? carLen * 0.82 : veh.kind === 'newsvan' ? carLen * 0.68 : veh.kind === 'foodtruck' ? carLen * 0.82 : veh.kind === 'citybus' ? carLen * 0.91 : veh.kind === 'schoolbus' ? carLen * 0.90 : veh.kind === 'deliverytruck' ? carLen * 0.76 : veh.kind === 'mailtruck' ? carLen * 0.74 : veh.kind === 'taxi' ? carLen * 0.80 : veh.kind === 'threerowsuv' ? carLen * 0.90 : veh.kind === 'electricsuv' ? carLen * 0.84 : veh.kind === 'crossover' ? carLen * 0.80 : veh.kind === 'policesuv' ? carLen * 0.92 : veh.kind === 'offroadsuv' ? carLen * 0.88 : veh.kind === 'luxurysuv' ? carLen * 0.90 : veh.kind === 'fullsizesuv' ? carLen * 0.92 : veh.kind === 'midsizesuv' ? carLen * 0.90 : veh.kind === 'compactsuv' ? carLen * 0.82 : veh.kind === 'golfcart' ? carLen * 0.47 : veh.kind === 'forklift' ? carLen * 0.70 : carLen; // v306 cart sprite 240/512 of canvas
          if (!wrecked && veh.kind === 'streetracer') { // v380 neon underglow, pulsing cyan/magenta by body color
            const pulse = 0.75 + 0.25 * Math.sin(nowCar / 260);
            const neonCol = (veh.color === 'orange' || veh.color === 'pink') ? '255,30,200' : '0,230,255';
            const ng = ctx.createRadialGradient(0, 0, carLen * 0.10, 0, 0, carLen * 0.62);
            ng.addColorStop(0, `rgba(${neonCol},${0.42 * pulse})`); ng.addColorStop(0.65, `rgba(${neonCol},${0.22 * pulse})`); ng.addColorStop(1, `rgba(${neonCol},0)`);
            ctx.fillStyle = ng; ctx.beginPath(); ctx.ellipse(0, 4, carLen * 0.62, carLen * 0.34, 0, 0, Math.PI * 2); ctx.fill();
          }
          if (!wrecked && veh.kind === 'driftcar' && veh.driving && Math.abs(veh.slide || 0) > 0.15 && Math.abs(veh.speed) > 10) { // v381 tire smoke while sliding
            for (let si3 = 0; si3 < 7; si3++) {
              const ph3 = (nowCar / 650 + si3 * 0.19) % 1;
              ctx.fillStyle = `rgba(225,225,228,${(0.4 * (1 - ph3)).toFixed(3)})`;
              ctx.beginPath();
              ctx.ellipse(-carLen * (0.34 + ph3 * 0.3), (si3 % 2 ? 1 : -1) * carLen * 0.17 + Math.sin(si3 * 2.1) * carLen * 0.03, carLen * (0.07 + ph3 * 0.11), carLen * (0.05 + ph3 * 0.08), 0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.fillStyle = 'rgba(10,14,20,0.12)';
          ctx.beginPath(); ctx.ellipse(5, 8, shadowLen / 1.8, shadowLen / 3.9, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(10,14,20,0.20)';
          ctx.beginPath(); ctx.ellipse(4, 6, shadowLen / 2, shadowLen / 4.4, 0, 0, Math.PI * 2); ctx.fill();
          ctx.drawImage(wrecked ? wreckSprite(carImg) : carImg, -carLen / 2, -carLen / 2, carLen, carLen);
          if (carImg.naturalWidth > 0) drawnVehicles.add(veh); // v341
          // v506 plane/heli in the air is the TOP layer: remember its
          // sprite to redraw after people + traffic, so nobody and no
          // car ever draws over a flying aircraft.
          if (!wrecked && heliAlt > (veh.surfaceAlt || 0) + 0.05) airTop506.push({ img: carImg, sx: carSx, sy: carSy - heliAlt * pxPerM * 0.55, angle: veh.angle, len: carLen * (1 + heliAlt * 0.010), kind: veh.kind });
          if (!wrecked && (veh.kind === 'policehelicopter' || veh.kind === 'newshelicopter' || veh.kind === 'medicalhelicopter' || veh.kind === 'militaryhelicopter' || veh.kind === 'tourhelicopter' || veh.kind === 'cargohelicopter')) { // v447-v451 spinning main rotor + tail blur + strobes
            const hubX = carLen * (veh.kind === 'newshelicopter' ? 0.118 : veh.kind === 'medicalhelicopter' ? 0.127 : veh.kind === 'militaryhelicopter' ? 0.170 : veh.kind === 'tourhelicopter' ? 0.143 : veh.kind === 'cargohelicopter' ? 0.147 : 0.137), rotorR = carLen * 0.41;
            const spin = veh.driving ? nowCar * 0.045 : nowCar * 0.0009; // fast in flight, slow idle parked
            ctx.fillStyle = veh.driving ? 'rgba(25,25,32,0.06)' : 'rgba(25,25,32,0.02)';
            ctx.beginPath(); ctx.ellipse(hubX, 0, rotorR, rotorR * 0.96, 0, 0, Math.PI * 2); ctx.fill();
            ctx.lineCap = 'round';
            const bladeCount = veh.kind === 'newshelicopter' ? 2 : veh.kind === 'tourhelicopter' ? 3 : veh.kind === 'cargohelicopter' ? 5 : 4; // v448 news 2-blade, v453 tour 3-blade, v454 cargo 5-blade
            for (let bi = 0; bi < bladeCount; bi++) {
              const ba = spin + bi * Math.PI * 2 / bladeCount;
              const bx2 = hubX + Math.cos(ba) * rotorR, by2 = Math.sin(ba) * rotorR * 0.96;
              ctx.strokeStyle = 'rgba(16,16,20,0.88)'; ctx.lineWidth = Math.max(2, carLen * 0.020);
              ctx.beginPath(); ctx.moveTo(hubX, 0); ctx.lineTo(bx2, by2); ctx.stroke();
              ctx.strokeStyle = 'rgba(250,200,30,0.95)'; ctx.lineWidth = Math.max(2, carLen * 0.023);
              ctx.beginPath(); ctx.moveTo(hubX + Math.cos(ba) * rotorR * 0.87, Math.sin(ba) * rotorR * 0.84); ctx.lineTo(bx2, by2); ctx.stroke();
            }
            ctx.fillStyle = '#2c3038'; ctx.beginPath(); ctx.arc(hubX, 0, Math.max(2.5, carLen * 0.028), 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = 'rgba(20,20,26,0.35)'; // tail rotor blur
            ctx.beginPath(); ctx.ellipse(-carLen * 0.405, 0, carLen * 0.018, carLen * 0.075, 0, 0, Math.PI * 2); ctx.fill();
            if (veh.driving) { // police red/blue strobes; news white strobes
              const phase = Math.floor(nowCar / 180) % 2 === 0;
              const strobes = veh.kind === 'newshelicopter' ? [[-0.105, '255,255,255', phase], [0.105, '255,255,255', !phase]] : veh.kind === 'medicalhelicopter' ? [[-0.115, '255,40,40', phase], [0.115, '255,255,255', !phase]] : veh.kind === 'militaryhelicopter' ? [[-0.125, '255,40,40', phase], [0.125, '40,230,90', !phase]] : veh.kind === 'cargohelicopter' ? [[-0.13, '255,170,0', phase], [0.13, '255,255,255', !phase]] : veh.kind === 'tourhelicopter' ? [[-0.12, '255,210,40', phase], [0.12, '255,255,255', !phase]] : [[-0.115, '255,40,40', phase], [0.115, '40,80,255', !phase]]; // v449 medical red/white
              for (const [ly, col, on] of strobes as any[]) {
                ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
                ctx.beginPath(); ctx.arc(carLen * 0.26, carLen * ly, Math.max(2.5, carLen * 0.024), 0, Math.PI * 2); ctx.fill();
                if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(carLen * 0.26, carLen * ly, carLen * 0.13, carLen * 0.10, 0, 0, Math.PI * 2); ctx.fill(); }
              }
              const hr = timeRef.current.h; // night searchlight cone ahead-down
              if (veh.kind === 'policehelicopter' && heliAlt > 3 && (hr >= 18.5 || hr < 6)) { // searchlight police only
                const grd = ctx.createLinearGradient(carLen * 0.36, 0, carLen * 1.05, carLen * 0.30);
                grd.addColorStop(0, 'rgba(255,244,190,0.34)'); grd.addColorStop(1, 'rgba(255,244,190,0.02)');
                ctx.fillStyle = grd;
                ctx.beginPath(); ctx.moveTo(carLen * 0.36, 0); ctx.lineTo(carLen * 1.05, carLen * 0.08); ctx.lineTo(carLen * 1.05, carLen * 0.52); ctx.closePath(); ctx.fill();
                ctx.fillStyle = 'rgba(255,244,190,0.20)';
                ctx.beginPath(); ctx.ellipse(carLen * 1.05, carLen * 0.30, carLen * 0.20, carLen * 0.13, 0, 0, Math.PI * 2); ctx.fill();
              }
            }
          }
          if (!wrecked && (veh.kind === 'smallplane' || veh.kind === 'seaplane')) { // v455 prop blur (jet has no prop) + wingtip strobes
            const propX = carLen * 0.415, propR = carLen * 0.17;
            const propSpin = veh.driving ? nowCar * 0.09 : 0.6;
            ctx.fillStyle = veh.driving ? 'rgba(25,25,32,0.16)' : 'rgba(25,25,32,0.05)';
            ctx.beginPath(); ctx.ellipse(propX, 0, propR * 0.16, propR, 0, 0, Math.PI * 2); ctx.fill();
            ctx.lineCap = 'round';
            for (let bi = 0; bi < 2; bi++) {
              const ba = propSpin + bi * Math.PI;
              ctx.strokeStyle = 'rgba(16,16,20,0.85)'; ctx.lineWidth = Math.max(2, carLen * 0.016);
              ctx.beginPath(); ctx.moveTo(propX, 0); ctx.lineTo(propX + Math.cos(ba) * propR * 0.16, Math.sin(ba) * propR); ctx.stroke();
              ctx.strokeStyle = 'rgba(250,200,30,0.95)';
              ctx.beginPath(); ctx.moveTo(propX + Math.cos(ba) * propR * 0.14, Math.sin(ba) * propR * 0.86); ctx.lineTo(propX + Math.cos(ba) * propR * 0.16, Math.sin(ba) * propR); ctx.stroke();
            }
            if (veh.driving) {
              const phase = Math.floor(nowCar / 180) % 2 === 0;
              for (const [ly, col, on] of [[-0.445, '255,40,40', phase], [0.445, '40,230,90', !phase]] as any[]) {
                ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
                ctx.beginPath(); ctx.arc(carLen * 0.07, carLen * ly, Math.max(2.5, carLen * 0.022), 0, Math.PI * 2); ctx.fill();
                if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(carLen * 0.07, carLen * ly, carLen * 0.11, carLen * 0.09, 0, 0, Math.PI * 2); ctx.fill(); }
              }
            }
          }
          if (!wrecked && veh.kind === 'seaplane' && veh.driving && (veh.alt || 0) < 0.6 && Math.abs(veh.speed) > 2) { // v456 float spray + wake on water
            ctx.strokeStyle = 'rgba(220,240,255,0.6)'; ctx.lineWidth = Math.max(1.5, carLen * 0.02);
            for (let wi = 0; wi < 3; wi++) { const wp = ((nowCar / 650) + wi / 3) % 1; ctx.globalAlpha = 0.6 * (1 - wp); ctx.beginPath(); ctx.ellipse(-carLen * (0.40 + wp * 0.38), 0, carLen * (0.12 + wp * 0.18), carLen * (0.20 + wp * 0.34), 0, 0, Math.PI * 2); ctx.stroke(); }
            ctx.fillStyle = 'rgba(235,248,255,0.75)';
            for (const fy of [-0.24, 0.24]) for (let si4 = 0; si4 < 5; si4++) { const sp = ((nowCar / 420) + si4 / 5) % 1; ctx.globalAlpha = 0.75 * (1 - sp); ctx.beginPath(); ctx.ellipse(-carLen * (0.18 + sp * 0.30), carLen * (fy + (fy > 0 ? 1 : -1) * sp * 0.10), carLen * 0.035, carLen * 0.022, 0, 0, Math.PI * 2); ctx.fill(); }
            ctx.globalAlpha = 1;
          }
          if (!wrecked && veh.kind === 'jet' && veh.driving) { // v457 twin engine exhaust + wingtip strobes
            if (Math.abs(veh.speed) > 2) for (const ey of [-0.092, 0.092]) for (let ei = 0; ei < 5; ei++) { const ep = ((nowCar / 380) + ei / 5) % 1; ctx.fillStyle = `rgba(190,220,255,${(0.5 * (1 - ep)).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(-carLen * (0.34 + ep * 0.30), carLen * ey, carLen * (0.05 + ep * 0.09), carLen * (0.025 + ep * 0.04), 0, 0, Math.PI * 2); ctx.fill(); }
            const phaseJ = Math.floor(nowCar / 180) % 2 === 0;
            for (const [ly, col, on] of [[-0.382, '255,40,40', phaseJ], [0.382, '40,230,90', !phaseJ]] as any[]) {
              ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
              ctx.beginPath(); ctx.arc(-carLen * 0.19, carLen * ly, Math.max(2.5, carLen * 0.022), 0, Math.PI * 2); ctx.fill();
              if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(-carLen * 0.19, carLen * ly, carLen * 0.11, carLen * 0.09, 0, 0, Math.PI * 2); ctx.fill(); }
            }
          }
          if (!wrecked && veh.kind === 'cargoplane') { // v458 four turboprop blurs + wingtip strobes
            const propXc = carLen * 0.205, propRc = carLen * 0.105;
            for (const py of [-0.315, -0.158, 0.158, 0.315]) {
              const spinC = veh.driving ? nowCar * 0.11 + py * 20 : 0.6;
              ctx.fillStyle = veh.driving ? 'rgba(25,25,32,0.16)' : 'rgba(25,25,32,0.05)';
              ctx.beginPath(); ctx.ellipse(propXc, carLen * py, propRc * 0.16, propRc, 0, 0, Math.PI * 2); ctx.fill();
              ctx.lineCap = 'round';
              for (let bi = 0; bi < 2; bi++) {
                const ba = spinC + bi * Math.PI;
                ctx.strokeStyle = 'rgba(16,16,20,0.85)'; ctx.lineWidth = Math.max(2, carLen * 0.012);
                ctx.beginPath(); ctx.moveTo(propXc, carLen * py); ctx.lineTo(propXc + Math.cos(ba) * propRc * 0.16, carLen * py + Math.sin(ba) * propRc); ctx.stroke();
                ctx.strokeStyle = 'rgba(250,200,30,0.95)';
                ctx.beginPath(); ctx.moveTo(propXc + Math.cos(ba) * propRc * 0.14, carLen * py + Math.sin(ba) * propRc * 0.86); ctx.lineTo(propXc + Math.cos(ba) * propRc * 0.16, carLen * py + Math.sin(ba) * propRc); ctx.stroke();
              }
            }
            if (veh.driving) {
              const phaseC = Math.floor(nowCar / 180) % 2 === 0;
              for (const [ly, col, on] of [[-0.46, '255,40,40', phaseC], [0.46, '40,230,90', !phaseC]] as any[]) {
                ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
                ctx.beginPath(); ctx.arc(carLen * 0.03, carLen * ly, Math.max(2.5, carLen * 0.02), 0, Math.PI * 2); ctx.fill();
                if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(carLen * 0.03, carLen * ly, carLen * 0.10, carLen * 0.08, 0, 0, Math.PI * 2); ctx.fill(); }
              }
            }
          }
          if (!wrecked && veh.kind === 'fighterjet' && veh.driving) { // v459 twin afterburner flames + wingtip strobes
            if (Math.abs(veh.speed) > 2) for (const ey of [-0.058, 0.058]) {
              const flick = 0.85 + 0.3 * Math.sin(nowCar * 0.09 + ey * 90);
              const flameLen = carLen * (0.07 + Math.min(0.16, Math.abs(veh.speed) * 0.0022)) * flick;
              ctx.fillStyle = 'rgba(255,110,25,0.55)';
              ctx.beginPath(); ctx.moveTo(-carLen * 0.425, carLen * ey - carLen * 0.030); ctx.lineTo(-carLen * 0.425 - flameLen, carLen * ey); ctx.lineTo(-carLen * 0.425, carLen * ey + carLen * 0.030); ctx.closePath(); ctx.fill();
              ctx.fillStyle = 'rgba(255,205,80,0.85)';
              ctx.beginPath(); ctx.moveTo(-carLen * 0.425, carLen * ey - carLen * 0.016); ctx.lineTo(-carLen * 0.425 - flameLen * 0.62, carLen * ey); ctx.lineTo(-carLen * 0.425, carLen * ey + carLen * 0.016); ctx.closePath(); ctx.fill();
              ctx.fillStyle = 'rgba(190,220,255,0.75)';
              ctx.beginPath(); ctx.ellipse(-carLen * 0.43, carLen * ey, carLen * 0.018, carLen * 0.020, 0, 0, Math.PI * 2); ctx.fill();
            }
            const phaseF = Math.floor(nowCar / 180) % 2 === 0;
            for (const [ly, col, on] of [[-0.42, '255,40,40', phaseF], [0.42, '40,230,90', !phaseF]] as any[]) {
              ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
              ctx.beginPath(); ctx.arc(-carLen * 0.22, carLen * ly, Math.max(2.5, carLen * 0.02), 0, Math.PI * 2); ctx.fill();
              if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(-carLen * 0.22, carLen * ly, carLen * 0.10, carLen * 0.08, 0, 0, Math.PI * 2); ctx.fill(); }
            }
          }
          if (!wrecked && veh.kind === 'cropduster') { // v460 prop blur + spray mist off the boom + strobes
            const propXd = carLen * 0.425, propRd = carLen * 0.16;
            const spinD = veh.driving ? nowCar * 0.09 : 0.6;
            ctx.fillStyle = veh.driving ? 'rgba(25,25,32,0.16)' : 'rgba(25,25,32,0.05)';
            ctx.beginPath(); ctx.ellipse(propXd, 0, propRd * 0.16, propRd, 0, 0, Math.PI * 2); ctx.fill();
            ctx.lineCap = 'round';
            for (let bi = 0; bi < 2; bi++) {
              const ba = spinD + bi * Math.PI;
              ctx.strokeStyle = 'rgba(16,16,20,0.85)'; ctx.lineWidth = Math.max(2, carLen * 0.014);
              ctx.beginPath(); ctx.moveTo(propXd, 0); ctx.lineTo(propXd + Math.cos(ba) * propRd * 0.16, Math.sin(ba) * propRd); ctx.stroke();
              ctx.strokeStyle = 'rgba(245,245,245,0.95)';
              ctx.beginPath(); ctx.moveTo(propXd + Math.cos(ba) * propRd * 0.14, Math.sin(ba) * propRd * 0.86); ctx.lineTo(propXd + Math.cos(ba) * propRd * 0.16, Math.sin(ba) * propRd); ctx.stroke();
            }
            if (veh.driving && (veh.alt || 0) > (veh.surfaceAlt || 0) + 1 && Math.abs(veh.speed) > 8) { // spraying while airborne
              for (let si5 = 0; si5 < 14; si5++) {
                const sp5 = ((nowCar / 900) + si5 / 14) % 1;
                const sy5 = -0.42 + (si5 % 7) * 0.14 + (sp5 - 0.5) * 0.06;
                ctx.fillStyle = `rgba(205,235,190,${(0.34 * (1 - sp5)).toFixed(3)})`;
                ctx.beginPath(); ctx.ellipse(-carLen * (0.04 + sp5 * 0.42), carLen * sy5, carLen * (0.05 + sp5 * 0.10), carLen * (0.035 + sp5 * 0.055), 0, 0, Math.PI * 2); ctx.fill();
              }
            }
            if (veh.driving) {
              const phaseD = Math.floor(nowCar / 180) % 2 === 0;
              for (const [ly, col, on] of [[-0.47, '255,40,40', phaseD], [0.47, '40,230,90', !phaseD]] as any[]) {
                ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
                ctx.beginPath(); ctx.arc(carLen * 0.10, carLen * ly, Math.max(2.5, carLen * 0.02), 0, Math.PI * 2); ctx.fill();
                if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(carLen * 0.10, carLen * ly, carLen * 0.10, carLen * 0.08, 0, 0, Math.PI * 2); ctx.fill(); }
              }
            }
          }
          if (!wrecked && veh.kind === 'glider' && veh.driving) { // v461 wingtip vapor trails + strobes (no engine/prop)
            if ((veh.alt || 0) > (veh.surfaceAlt || 0) + 1 && Math.abs(veh.speed) > 10) for (const ty of [-0.43, 0.43]) {
              for (let ti = 0; ti < 6; ti++) { const tp = ((nowCar / 1100) + ti / 6) % 1; ctx.fillStyle = `rgba(240,248,255,${(0.38 * (1 - tp)).toFixed(3)})`; ctx.beginPath(); ctx.ellipse(-carLen * (0.02 + tp * 0.30), carLen * ty, carLen * (0.03 + tp * 0.07), carLen * (0.016 + tp * 0.035), 0, 0, Math.PI * 2); ctx.fill(); }
            }
            const phaseG = Math.floor(nowCar / 180) % 2 === 0;
            for (const [ly, col, on] of [[-0.435, '255,40,40', phaseG], [0.435, '40,230,90', !phaseG]] as any[]) {
              ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
              ctx.beginPath(); ctx.arc(carLen * 0.015, carLen * ly, Math.max(2.5, carLen * 0.016), 0, Math.PI * 2); ctx.fill();
              if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(carLen * 0.015, carLen * ly, carLen * 0.08, carLen * 0.06, 0, 0, Math.PI * 2); ctx.fill(); }
            }
          }
          if (!wrecked && veh.kind === 'biplane') { // v462 prop blur + wingtip strobes
            const propXb = carLen * 0.40, propRb = carLen * 0.17;
            const spinB = veh.driving ? nowCar * 0.09 : 0.6;
            ctx.fillStyle = veh.driving ? 'rgba(25,25,32,0.16)' : 'rgba(25,25,32,0.05)';
            ctx.beginPath(); ctx.ellipse(propXb, 0, propRb * 0.16, propRb, 0, 0, Math.PI * 2); ctx.fill();
            ctx.lineCap = 'round';
            for (let bi = 0; bi < 2; bi++) {
              const ba = spinB + bi * Math.PI;
              ctx.strokeStyle = 'rgba(90,60,30,0.9)'; ctx.lineWidth = Math.max(2, carLen * 0.015);
              ctx.beginPath(); ctx.moveTo(propXb, 0); ctx.lineTo(propXb + Math.cos(ba) * propRb * 0.16, Math.sin(ba) * propRb); ctx.stroke();
              ctx.strokeStyle = 'rgba(245,235,205,0.95)';
              ctx.beginPath(); ctx.moveTo(propXb + Math.cos(ba) * propRb * 0.14, Math.sin(ba) * propRb * 0.86); ctx.lineTo(propXb + Math.cos(ba) * propRb * 0.16, Math.sin(ba) * propRb); ctx.stroke();
            }
            if (veh.driving) {
              const phaseB = Math.floor(nowCar / 180) % 2 === 0;
              for (const [ly, col, on] of [[-0.43, '255,40,40', phaseB], [0.43, '40,230,90', !phaseB]] as any[]) {
                ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
                ctx.beginPath(); ctx.arc(carLen * 0.10, carLen * ly, Math.max(2.5, carLen * 0.018), 0, Math.PI * 2); ctx.fill();
                if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(carLen * 0.10, carLen * ly, carLen * 0.09, carLen * 0.07, 0, 0, Math.PI * 2); ctx.fill(); }
              }
            }
          }
          if (!wrecked && (veh.kind === 'rowboat' || veh.kind === 'fishingboat' || veh.kind === 'speedboat' || veh.kind === 'pontoon' || veh.kind === 'yacht' || veh.kind === 'sailboat' || veh.kind === 'tugboat' || veh.kind === 'cargoship') && veh.driving && Math.abs(veh.speed) > 1) { // v422 wake ripples behind the stern
            ctx.strokeStyle = 'rgba(220,240,255,0.55)'; ctx.lineWidth = Math.max(1.5, carLen * 0.02);
            for (let wi = 0; wi < 3; wi++) { const wp = ((nowCar / 700) + wi / 3) % 1; ctx.globalAlpha = 0.55 * (1 - wp); ctx.beginPath(); ctx.ellipse(-carLen * (0.42 + wp * 0.35), 0, carLen * (0.10 + wp * 0.16), carLen * (0.16 + wp * 0.30), 0, 0, Math.PI * 2); ctx.stroke(); }
            ctx.globalAlpha = 1;
          }
          if (veh.kind === 'tank') { // v352 rotating turret sprite over hull, follows R3 target
            const turImg = images.get(`tankturret-${veh.color}`);
            if (turImg && turImg.complete && turImg.naturalWidth) {
              const wpT3 = weaponRef.current;
              const aimT = veh.driving && wpT3.tankTargetOn ? Math.atan2(wpT3.tankTargetY - veh.y, wpT3.tankTargetX - veh.x) : veh.angle;
              ctx.save();
              ctx.translate(-0.76 * pxPerM, 0); // turret pivot behind hull center
              ctx.rotate(-(aimT - veh.angle));
              const turLen = carLen * 1.25; // 640px pivot-centered canvas vs 512 hull
              ctx.drawImage(wrecked ? wreckSprite(turImg) : turImg, -turLen / 2, -turLen / 2, turLen, turLen);
              ctx.restore();
            }
          }
          if (veh.kind === 'missilelauncher') { // v355 rotating launcher pod, tube mouths face R3 target
            const podImg = images.get(`missilepod-${veh.color}`);
            if (podImg && podImg.complete && podImg.naturalWidth) {
              const wpT4 = weaponRef.current;
              const mouthDir = veh.driving && wpT4.tankTargetOn ? Math.atan2(wpT4.tankTargetY - veh.y, wpT4.tankTargetX - veh.x) : veh.angle + Math.PI;
              ctx.save();
              ctx.translate(0.30 * pxPerM, 0); // turntable pivot ahead of center
              ctx.rotate(-(mouthDir - veh.angle) + Math.PI);
              const podLen = carLen * 1.25; // 640px pivot-centered canvas vs 512 chassis
              ctx.drawImage(wrecked ? wreckSprite(podImg) : podImg, -podLen / 2, -podLen / 2, podLen, podLen);
              ctx.restore();
            }
          }
          if (wrecked) { // ash patches + crumpled lines on the burnt body
            ctx.fillStyle = 'rgba(140,131,118,0.65)';
            ctx.beginPath(); ctx.ellipse(-carLen * 0.14, -carLen * 0.06, carLen * 0.14, carLen * 0.08, 0.4, 0, Math.PI * 2); ctx.fill();
            ctx.beginPath(); ctx.ellipse(carLen * 0.18, carLen * 0.08, carLen * 0.11, carLen * 0.07, -0.5, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = Math.max(1.5, carLen * 0.02);
            ctx.beginPath(); ctx.moveTo(-carLen * 0.34, -carLen * 0.10); ctx.lineTo(-carLen * 0.05, carLen * 0.04); ctx.lineTo(carLen * 0.16, -carLen * 0.08); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(-carLen * 0.10, carLen * 0.14); ctx.lineTo(carLen * 0.14, carLen * 0.02); ctx.lineTo(carLen * 0.34, carLen * 0.12); ctx.stroke();
          }
          if (!wrecked && veh.kind === 'towtruck') { // v284 amber light bar flashing on the cab roof
            const on = Math.floor(nowCar / 320) % 2 === 0;
            ctx.fillStyle = on ? 'rgba(255,165,0,0.95)' : 'rgba(255,165,0,0.25)';
            for (const ly of [-0.055, 0.055]) { ctx.beginPath(); ctx.arc(carLen * 0.147, carLen * ly, Math.max(2.5, carLen * 0.028), 0, Math.PI * 2); ctx.fill(); }
            if (on) { ctx.fillStyle = 'rgba(255,165,0,0.16)'; ctx.beginPath(); ctx.ellipse(carLen * 0.147, 0, carLen * 0.17, carLen * 0.13, 0, 0, Math.PI * 2); ctx.fill(); }
          }
          if (!wrecked && veh.kind === 'dumptruck') { // v285 amber beacon flashing on the cab shield
            const on = Math.floor(nowCar / 420) % 2 === 0;
            ctx.fillStyle = on ? 'rgba(255,165,0,0.95)' : 'rgba(255,165,0,0.25)';
            ctx.beginPath(); ctx.arc(carLen * 0.178, 0, Math.max(2.5, carLen * 0.03), 0, Math.PI * 2); ctx.fill();
            if (on) { ctx.fillStyle = 'rgba(255,165,0,0.16)'; ctx.beginPath(); ctx.ellipse(carLen * 0.178, 0, carLen * 0.15, carLen * 0.12, 0, 0, Math.PI * 2); ctx.fill(); }
          }
          if (!wrecked && veh.kind === 'cementmixer') { // v358 redo drum rotates: spiral stripes sweep across the drum + amber beacon
            const on = Math.floor(nowCar / 420) % 2 === 0;
            ctx.fillStyle = on ? 'rgba(255,165,0,0.95)' : 'rgba(255,165,0,0.25)';
            ctx.beginPath(); ctx.arc(carLen * 0.32, 0, Math.max(2.5, carLen * 0.03), 0, Math.PI * 2); ctx.fill();
            ctx.save();
            ctx.beginPath(); ctx.ellipse(carLen * -0.035, 0, carLen * 0.29, carLen * 0.10, 0, 0, Math.PI * 2); ctx.clip();
            ctx.strokeStyle = veh.color === 'white' ? 'rgba(210,30,30,0.38)' : veh.color === 'yellow' ? 'rgba(240,180,20,0.38)' : veh.color === 'red' ? 'rgba(200,25,25,0.38)' : 'rgba(25,70,185,0.38)';
            ctx.lineWidth = carLen * 0.032; ctx.lineCap = 'round';
            const ph = (nowCar / 650) % 1;
            for (let bi = -2; bi < 4; bi++) {
              const bx = carLen * (-0.36 + (bi + ph) * 0.15);
              ctx.beginPath(); ctx.moveTo(bx, carLen * 0.12); ctx.lineTo(bx + carLen * 0.15, carLen * -0.12); ctx.stroke();
            }
            ctx.restore();
          }
          if (!wrecked && veh.kind === 'buckettruck') { // v298 amber beacon flashing on the cab roof
            const on = Math.floor(nowCar / 420) % 2 === 0;
            ctx.fillStyle = on ? 'rgba(255,165,0,0.95)' : 'rgba(255,165,0,0.25)';
            ctx.beginPath(); ctx.arc(carLen * 0.147, 0, Math.max(2.5, carLen * 0.03), 0, Math.PI * 2); ctx.fill();
            if (on) { ctx.fillStyle = 'rgba(255,165,0,0.16)'; ctx.beginPath(); ctx.ellipse(carLen * 0.147, 0, carLen * 0.15, carLen * 0.12, 0, 0, Math.PI * 2); ctx.fill(); }
          }
          if (!wrecked && veh.kind === 'garbagetruck') { // v294 amber beacon flashing on the cab roof
            const on = Math.floor(nowCar / 420) % 2 === 0;
            ctx.fillStyle = on ? 'rgba(255,165,0,0.95)' : 'rgba(255,165,0,0.25)';
            ctx.beginPath(); ctx.arc(carLen * 0.147, 0, Math.max(2.5, carLen * 0.03), 0, Math.PI * 2); ctx.fill();
            if (on) { ctx.fillStyle = 'rgba(255,165,0,0.16)'; ctx.beginPath(); ctx.ellipse(carLen * 0.147, 0, carLen * 0.15, carLen * 0.12, 0, 0, Math.PI * 2); ctx.fill(); }
          }
          if (!wrecked && veh.kind === 'streetsweeper') { // v296 amber beacon + spinning gutter brushes
            const on = Math.floor(nowCar / 420) % 2 === 0;
            ctx.fillStyle = on ? 'rgba(255,165,0,0.95)' : 'rgba(255,165,0,0.25)';
            ctx.beginPath(); ctx.arc(carLen * 0.147, 0, Math.max(2.5, carLen * 0.03), 0, Math.PI * 2); ctx.fill();
            if (on) { ctx.fillStyle = 'rgba(255,165,0,0.16)'; ctx.beginPath(); ctx.ellipse(carLen * 0.147, 0, carLen * 0.15, carLen * 0.12, 0, 0, Math.PI * 2); ctx.fill(); }
            if (veh.driving || veh.stolen) { // brushes spin while it moves
              ctx.strokeStyle = 'rgba(240,140,10,0.9)'; ctx.lineWidth = Math.max(1.5, carLen * 0.012); ctx.lineCap = 'round';
              for (const bs of [-1, 1]) for (let bi = 0; bi < 9; bi++) {
                const ba = nowCar / 90 + bi * Math.PI / 4.5 + (bs > 0 ? 0.35 : 0);
                ctx.beginPath();
                ctx.moveTo(carLen * 0.035 + Math.cos(ba) * carLen * 0.03, bs * carLen * 0.195 + Math.sin(ba) * carLen * 0.03);
                ctx.lineTo(carLen * 0.035 + Math.cos(ba) * carLen * 0.085, bs * carLen * 0.195 + Math.sin(ba) * carLen * 0.085);
                ctx.stroke();
              }
            }
          }
          if (!wrecked && veh.kind === 'forklift') { // v308 amber beacon flashing on guard top rear
            const on = Math.floor(nowCar / 420) % 2 === 0;
            ctx.fillStyle = on ? 'rgba(255,165,0,0.95)' : 'rgba(255,165,0,0.25)';
            ctx.beginPath(); ctx.arc(carLen * -0.155, carLen * 0.105, Math.max(2.5, carLen * 0.032), 0, Math.PI * 2); ctx.fill();
            if (on) { ctx.fillStyle = 'rgba(255,165,0,0.16)'; ctx.beginPath(); ctx.ellipse(carLen * -0.155, carLen * 0.105, carLen * 0.14, carLen * 0.11, 0, 0, Math.PI * 2); ctx.fill(); }
          }
          if (!wrecked && veh.kind === 'schoolbus') { // v323 red/yellow warning lights flashing front + rear
            const phase = Math.floor(nowCar / 420) % 2 === 0;
            for (const lx of [0.305, -0.435]) for (const [ly, col, on] of [[-0.072, '255,40,40', phase], [-0.026, '255,170,0', !phase], [0.026, '255,170,0', !phase], [0.072, '255,40,40', phase]] as any[]) {
              ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
              ctx.beginPath(); ctx.arc(carLen * lx, carLen * ly, Math.max(2.5, carLen * 0.020), 0, Math.PI * 2); ctx.fill();
              if (on) { ctx.fillStyle = `rgba(${col},0.14)`; ctx.beginPath(); ctx.ellipse(carLen * lx, carLen * ly, carLen * 0.09, carLen * 0.07, 0, 0, Math.PI * 2); ctx.fill(); }
            }
          }
          if (!wrecked && veh.kind === 'policesuv') { // v316 red/blue light bar flashing
            const phase = Math.floor(nowCar / 180) % 2 === 0;
            for (const [ly, col, on] of [[-0.085, '255,40,40', phase], [0.085, '40,80,255', !phase]] as any[]) {
              ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
              ctx.beginPath(); ctx.arc(carLen * 0.115, carLen * ly, Math.max(2.5, carLen * 0.032), 0, Math.PI * 2); ctx.fill();
              if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(carLen * 0.115, carLen * ly, carLen * 0.16, carLen * 0.13, 0, 0, Math.PI * 2); ctx.fill(); }
            }
          }
          if (!wrecked && veh.kind === 'coronervan') { // v371 small amber/red light bar flashing
            const phase = Math.floor(nowCar / 180) % 2 === 0;
            for (const [ly, col, on] of [[-0.06, '255,170,0', phase], [0.06, '255,40,40', !phase]] as any[]) {
              ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
              ctx.beginPath(); ctx.arc(carLen * 0.22, carLen * ly, Math.max(2.5, carLen * 0.026), 0, Math.PI * 2); ctx.fill();
              if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(carLen * 0.22, carLen * ly, carLen * 0.12, carLen * 0.10, 0, 0, Math.PI * 2); ctx.fill(); }
            }
          }
          if (!wrecked && veh.kind === 'hazmattruck') { // v370 red/amber light bar flashing
            const phase = Math.floor(nowCar / 180) % 2 === 0;
            for (const [ly, col, on] of [[-0.075, '255,40,40', phase], [0.075, '255,170,0', !phase]] as any[]) {
              ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
              ctx.beginPath(); ctx.arc(carLen * 0.34, carLen * ly, Math.max(2.5, carLen * 0.028), 0, Math.PI * 2); ctx.fill();
              if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(carLen * 0.34, carLen * ly, carLen * 0.14, carLen * 0.11, 0, 0, Math.PI * 2); ctx.fill(); }
            }
          }
          if (!wrecked && veh.kind === 'firechiefsuv') { // v369 red/white light bar flashing
            const phase = Math.floor(nowCar / 180) % 2 === 0;
            for (const [ly, col, on] of [[-0.085, '255,40,40', phase], [0.085, '255,240,220', !phase]] as any[]) {
              ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
              ctx.beginPath(); ctx.arc(carLen * 0.115, carLen * ly, Math.max(2.5, carLen * 0.032), 0, Math.PI * 2); ctx.fill();
              if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(carLen * 0.115, carLen * ly, carLen * 0.16, carLen * 0.13, 0, 0, Math.PI * 2); ctx.fill(); }
            }
          }
          if (!wrecked && veh.kind === 'swattruck') { // v367 red/blue light bar flashing
            const phase = Math.floor(nowCar / 180) % 2 === 0;
            for (const [ly, col, on] of [[-0.075, '255,40,40', phase], [0.075, '40,80,255', !phase]] as any[]) {
              ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
              ctx.beginPath(); ctx.arc(carLen * 0.17, carLen * ly, Math.max(2.5, carLen * 0.030), 0, Math.PI * 2); ctx.fill();
              if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(carLen * 0.17, carLen * ly, carLen * 0.15, carLen * 0.12, 0, 0, Math.PI * 2); ctx.fill(); }
            }
          }
          if (!wrecked && veh.kind === 'policemotorcycle') { // v368 red/blue pods flash front + rear
            const phase = Math.floor(nowCar / 180) % 2 === 0;
            for (const [lx, ly, col, on] of [[0.34, -0.16, '255,40,40', phase], [0.34, 0.16, '40,80,255', !phase], [-0.40, -0.17, '255,40,40', !phase], [-0.40, 0.17, '40,80,255', phase]] as any[]) {
              ctx.fillStyle = `rgba(${col},${on ? 0.95 : 0.25})`;
              ctx.beginPath(); ctx.arc(carLen * lx, carLen * ly, Math.max(2.5, carLen * 0.035), 0, Math.PI * 2); ctx.fill();
              if (on) { ctx.fillStyle = `rgba(${col},0.15)`; ctx.beginPath(); ctx.ellipse(carLen * lx, carLen * ly, carLen * 0.14, carLen * 0.11, 0, 0, Math.PI * 2); ctx.fill(); }
            }
          }
          if (!wrecked && veh.kind !== 'policehelicopter' && veh.kind !== 'newshelicopter' && veh.kind !== 'medicalhelicopter' && veh.kind !== 'militaryhelicopter' && veh.kind !== 'tourhelicopter' && veh.kind !== 'cargohelicopter' && veh.kind !== 'smallplane' && veh.kind !== 'seaplane' && veh.kind !== 'jet' && veh.kind !== 'cargoplane' && veh.kind !== 'fighterjet' && veh.kind !== 'cropduster' && veh.kind !== 'glider' && veh.kind !== 'biplane' && veh.kind !== 'rowboat' && veh.kind !== 'fishingboat' && veh.kind !== 'speedboat' && veh.kind !== 'pontoon' && veh.kind !== 'yacht' && veh.kind !== 'sailboat' && veh.kind !== 'tugboat' && veh.kind !== 'cargoship' && veh.kind !== 'golfcart' && veh.kind !== 'forklift' && veh.kind !== 'militaryjeep' && veh.kind !== 'militarymotorcycle' && veh.kind !== 'policemotorcycle' && veh.kind !== 'cruisermotorcycle' && veh.kind !== 'trike' && veh.kind !== 'chopper' && veh.kind !== 'sportbike' && veh.kind !== 'dirtbike' && veh.kind !== 'scooter' && veh.kind !== 'moped' && veh.kind !== 'touringbicycle' && veh.kind !== 'bicycle' && veh.kind !== 'atv' && veh.kind !== 'sidebyside' && veh.kind !== 'dunebuggy' && veh.kind !== 'rockcrawler' && doorAge(veh) < 1400) { // v291 GTA1 door; v304 golf cart open, step in no panel: simple flat panel swung open from the body, seen from above
            const open = doorOpenAmt(veh); const side = veh.doorSide || 1;
            const doorBase = carLen;
            const hingeX = doorBase * 0.14, hingeY = side * doorBase * 0.19;
            const doorLen = doorBase * 0.24, doorTh = Math.max(3, doorBase * 0.06); // real door length, thin panel
            const doorPaint: any = { blue: '#4d9ef2', red: '#c42b2b', white: '#e8e8ec', black: '#232328', pink: '#f56b9e', mint: '#59d99e', purple: '#9e73f2', green: '#2e9e4f', orange: '#e8730c', yellow: '#f2c230', grey: '#8a8f96', darkblue: '#1c2f66', silver: '#b9bec6', burgundy: '#6e1220', tan: '#b89a6b', olive: '#5a6338', camo: '#5a6338', blackwhite: '#e8e8ec', gold: '#c9973a', cream: '#e8dcc0', beige: '#c2ad85' };
            ctx.save(); ctx.translate(hingeX, hingeY); ctx.rotate(-side * open * 1.15); // hinged at front edge, swings ~66deg
            ctx.fillStyle = veh.kind === 'sedan' ? doorPaint.red : (doorPaint[veh.color] || doorPaint.blue);
            ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = Math.max(1, carLen * 0.008);
            ctx.beginPath(); ctx.rect(-doorLen, -doorTh / 2, doorLen, doorTh); ctx.fill(); ctx.stroke();
            ctx.restore();
          }
          ctx.restore();
          if (veh.onFire) { // big flames ON TOP of the vehicle
            const fireGrow = wrecked ? 1 : Math.min(1, 0.3 + (nowCar - veh.fireAt) / 90000 * 0.7);
            for (let fi = 0; fi < 11; fi++) {
              const ph = (nowCar / 170 + fi * 0.57) % 1;
              ctx.fillStyle = fi % 4 === 0 ? 'rgba(255,190,50,0.85)' : fi % 2 ? 'rgba(255,130,0,0.82)' : 'rgba(240,70,0,0.85)';
              const flx = carSx + ((fi % 5) - 2) * carLen * 0.15 + Math.sin(fi * 2.4 + nowCar / 210) * carLen * 0.05;
              const fly = carSy - ((veh.kind === 'policehelicopter' || veh.kind === 'newshelicopter' || veh.kind === 'medicalhelicopter' || veh.kind === 'militaryhelicopter' || veh.kind === 'tourhelicopter' || veh.kind === 'cargohelicopter' || veh.kind === 'smallplane' || veh.kind === 'seaplane' || veh.kind === 'jet' || veh.kind === 'cargoplane' || veh.kind === 'fighterjet' || veh.kind === 'cropduster' || veh.kind === 'glider' || veh.kind === 'biplane') ? (veh.alt || 0) * pxPerM * 0.55 : 0) - carLen * 0.02 - ph * carLen * 0.30 * fireGrow;
              const frx = carLen * 0.105 * fireGrow * (1 - ph * 0.45), fry = carLen * 0.22 * fireGrow * (1 - ph * 0.35);
              ctx.beginPath(); // teardrop flame, pointed tip
              ctx.moveTo(flx, fly - fry);
              ctx.quadraticCurveTo(flx + frx, fly - fry * 0.1, flx + frx * 0.82, fly + fry * 0.62);
              ctx.quadraticCurveTo(flx, fly + fry, flx - frx * 0.82, fly + fry * 0.62);
              ctx.quadraticCurveTo(flx - frx, fly - fry * 0.1, flx, fly - fry);
              ctx.fill();
            }
          }
          if (wrecked) { // smoke keeps pouring off the wreck
            for (let si2 = 0; si2 < 5; si2++) {
              const ph = (nowCar / 1500 + si2 * 0.23) % 1;
              ctx.fillStyle = `rgba(55,55,58,${(0.34 * (1 - ph)).toFixed(3)})`;
              ctx.beginPath();
              ctx.ellipse(carSx + Math.sin(si2 * 2.7 + nowCar / 700) * carLen * 0.14 + ph * carLen * 0.18, carSy - carLen * (0.26 + ph * 0.52), carLen * (0.13 + ph * 0.18), carLen * (0.09 + ph * 0.12), 0, 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (!veh.onFire && veh.maxHealth && veh.health < veh.maxHealth * 0.45) {
            // v497 crash damage shows: grey smoke under 45% health,
            // darker/thicker under 25%, fire at 0
            const hurt = veh.health < veh.maxHealth * 0.25;
            for (let si2 = 0; si2 < (hurt ? 5 : 3); si2++) {
              const ph = (nowCar / (hurt ? 1100 : 1500) + si2 * 0.27) % 1;
              ctx.fillStyle = `rgba(${hurt ? '45,45,48' : '95,95,98'},${((hurt ? 0.42 : 0.30) * (1 - ph)).toFixed(3)})`;
              ctx.beginPath();
              ctx.ellipse(carSx + Math.sin(si2 * 2.7 + nowCar / 700) * carLen * 0.10 + ph * carLen * 0.16, carSy - carLen * (0.24 + ph * 0.48), carLen * (0.11 + ph * 0.16), carLen * (0.08 + ph * 0.11), 0, 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (!veh.onFire && veh.outAt && nowCar - veh.outAt < 6000) {
            const fade = 1 - (nowCar - veh.outAt) / 6000;
            ctx.fillStyle = `rgba(70,70,70,${0.55 * fade})`;
            ctx.beginPath(); ctx.ellipse(carSx, carSy - carLen * 0.4, carLen * 0.34, carLen * 0.22, 0, 0, Math.PI * 2); ctx.fill();
          }
          if (!wrecked && veh.stolen) {
            ctx.strokeStyle = 'rgba(255,40,40,0.9)'; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(carSx, carSy, carLen * (0.75 + 0.12 * Math.sin(performance.now() / 180)), 0, Math.PI * 2); ctx.stroke();
          }
        }
        // v495 L1 vehicle shoot TARGET: reticle where the right
        // stick points, so he can see what he is shooting at
        if (carRef.current.driving && inputRef.current.square && weaponRef.current.slot >= 1 && weaponRef.current.slot <= 6) {
          const ta495 = inputRef.current.aimAngle;
          const [tx495, ty495] = toScreen(carRef.current.x + Math.cos(ta495) * 10, carRef.current.y + Math.sin(ta495) * 10);
          const [cx495, cy495] = toScreen(carRef.current.x, carRef.current.y);
          ctx.save();
          ctx.strokeStyle = 'rgba(255,60,60,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([6, 7]);
          ctx.beginPath(); ctx.moveTo(cx495, cy495); ctx.lineTo(tx495, ty495); ctx.stroke(); ctx.setLineDash([]);
          ctx.strokeStyle = '#ff3c3c'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(tx495, ty495, 15, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(tx495 - 22, ty495); ctx.lineTo(tx495 - 7, ty495); ctx.moveTo(tx495 + 7, ty495); ctx.lineTo(tx495 + 22, ty495);
          ctx.moveTo(tx495, ty495 - 22); ctx.lineTo(tx495, ty495 - 7); ctx.moveTo(tx495, ty495 + 7); ctx.lineTo(tx495, ty495 + 22);
          ctx.stroke(); ctx.fillStyle = '#ff3c3c'; ctx.beginPath(); ctx.arc(tx495, ty495, 2.6, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        // character
        const aimingCar = carRef.current.driving && carRef.current.kind !== 'policehelicopter' && carRef.current.kind !== 'newshelicopter' && carRef.current.kind !== 'medicalhelicopter' && carRef.current.kind !== 'militaryhelicopter' && carRef.current.kind !== 'tourhelicopter' && carRef.current.kind !== 'cargohelicopter' && carRef.current.kind !== 'smallplane' && carRef.current.kind !== 'seaplane' && carRef.current.kind !== 'jet' && carRef.current.kind !== 'cargoplane' && carRef.current.kind !== 'fighterjet' && carRef.current.kind !== 'cropduster' && carRef.current.kind !== 'glider' && carRef.current.kind !== 'biplane' && inputRef.current.square && weaponRef.current.slot >= 1 && weaponRef.current.slot <= 6; // car bomb: no aim pop-up
        const drivingConvertible = carRef.current.driving && (carRef.current.kind === 'convertible' || carRef.current.kind === 'roadstersupercar' || carRef.current.kind === 'sidebyside' || carRef.current.kind === 'dunebuggy' || carRef.current.kind === 'rockcrawler' || carRef.current.kind === 'rowboat' || carRef.current.kind === 'fishingboat' || carRef.current.kind === 'speedboat' || carRef.current.kind === 'pontoon' || carRef.current.kind === 'yacht' || carRef.current.kind === 'sailboat') && !carRef.current.explodedAt; // v337 open top / v422 open rowboat: driver visible in the seat
        const ridingBike = carRef.current.driving && (carRef.current.kind === 'militarymotorcycle' || carRef.current.kind === 'policemotorcycle' || carRef.current.kind === 'cruisermotorcycle' || carRef.current.kind === 'trike' ||  carRef.current.kind === 'chopper' || carRef.current.kind === 'sportbike' || carRef.current.kind === 'dirtbike' || carRef.current.kind === 'scooter' || carRef.current.kind === 'moped' || carRef.current.kind === 'touringbicycle' || carRef.current.kind === 'bicycle' || carRef.current.kind === 'atv') && !carRef.current.explodedAt; // v356 rider visible on the bike
        const heroDir = (() => { const a = aimingCar ? inputRef.current.aimAngle : (drivingConvertible || ridingBike) ? carRef.current.angle : heroRef.current.angle; const s = Math.PI / 8;
          if (a > -s && a <= s) return 'right'; if (a > s && a <= 3 * s) return 'upright';
          if (a > 3 * s && a <= 5 * s) return 'up'; if (a > 5 * s && a <= 7 * s) return 'upleft';
          if (a > 7 * s || a <= -7 * s) return 'left'; if (a > -7 * s && a <= -5 * s) return 'downleft';
          if (a > -5 * s && a <= -3 * s) return 'down'; return 'downright'; })();
        const punchAge = performance.now() - inputRef.current.punchAt;
        const punching = (weaponRef.current.slot === 0 || weaponRef.current.slot === 6 || weaponRef.current.slot === 7) && inputRef.current.punchAt > 0 && punchAge < 320 && !carRef.current.driving; // slot 6: throw arm swing
        const heroFrame = heroRef.current.moving ? Math.floor(performance.now() / 140) % 4 : 0;
        const heroImg = (punching ? images.get(`hero-punch-${heroDir}-${punchAge < 130 ? 0 : 1}`) : undefined) ?? images.get(`hero-${heroDir}-${heroFrame}`) ?? images.get('hero-hush');
        const heroDoorAge = doorAge(carRef.current);
        const heroDoorStep = heroDoorAge < 1400 && carRef.current.doorMode;
        if (heroImg && heroImg.complete && (!carRef.current.driving || aimingCar || drivingConvertible || ridingBike || (heroDoorStep && carRef.current.doorMode === 'in' && heroDoorAge < 900)) && !(heroDoorStep && carRef.current.doorMode === 'out' && heroDoorAge < 350)) {
          let heroDrawX = heroRef.current.x, heroDrawY = heroRef.current.y;
          if (heroDoorStep) { // v289 he steps through the open door
            const dp = doorPosFor(carRef.current, carRef.current.doorSide || 1);
            const st = Math.max(0, Math.min(1, (heroDoorAge - 300) / 600)); const se = st * st * (3 - 2 * st);
            if (carRef.current.doorMode === 'in') { heroDrawX = dp[0] + (carRef.current.x - dp[0]) * se; heroDrawY = dp[1] + (carRef.current.y - dp[1]) * se; }
            else { heroDrawX = carRef.current.x + (dp[0] - carRef.current.x) * se; heroDrawY = carRef.current.y + (dp[1] - carRef.current.y) * se; }
          }
          if (drivingConvertible && !heroDoorStep) { // v338 LEFT front seat (US driver side), also Square aim pop-up
            const seatF2 = carRef.current.kind === 'cargoship' ? -4.3 : carRef.current.kind === 'tugboat' ? 1.2 : carRef.current.kind === 'sailboat' ? -2.75 : carRef.current.kind === 'yacht' ? 0.30 : carRef.current.kind === 'pontoon' ? -0.15 : carRef.current.kind === 'speedboat' ? -0.35 : carRef.current.kind === 'fishingboat' ? -0.9 : carRef.current.kind === 'rowboat' ? -0.1 : carRef.current.kind === 'rockcrawler' ? -0.35 : carRef.current.kind === 'dunebuggy' ? -0.35 : carRef.current.kind === 'sidebyside' ? -0.2 : 0.25, seatL2 = carRef.current.kind === 'cargoship' ? -0.8 : carRef.current.kind === 'tugboat' ? -0.7 : carRef.current.kind === 'sailboat' ? 0 : carRef.current.kind === 'yacht' ? -0.65 : carRef.current.kind === 'pontoon' ? -1.05 : carRef.current.kind === 'speedboat' ? -0.62 : carRef.current.kind === 'fishingboat' ? -0.55 : carRef.current.kind === 'rowboat' ? 0 : (carRef.current.kind === 'sidebyside' || carRef.current.kind === 'dunebuggy' || carRef.current.kind === 'rockcrawler') ? 0.62 : 0.5; // v408 driver LEFT bucket seat
            heroDrawX = carRef.current.x + Math.cos(carRef.current.angle) * seatF2 - Math.sin(carRef.current.angle) * seatL2;
            heroDrawY = carRef.current.y + Math.sin(carRef.current.angle) * seatF2 + Math.cos(carRef.current.angle) * seatL2;
          }
          if (ridingBike && !heroDoorStep) { // v356 on the saddle, leaning with the bike
            const leanOff = (carRef.current.lean || 0) * 0.35;
            heroDrawX = carRef.current.x - Math.cos(carRef.current.angle) * 0.15 + Math.sin(carRef.current.angle) * leanOff;
            heroDrawY = carRef.current.y - Math.sin(carRef.current.angle) * 0.15 - Math.cos(carRef.current.angle) * leanOff;
          }
          const [hx, hy0] = toScreen(heroDrawX, heroDrawY);
          const heroAltPx = (carRef.current.driving ? 0 : (heroRef.current.alt || 0)) * pxPerM * 0.55; // v452 hero on roof/vehicle top
          const hy = hy0 - heroAltPx;
          const size = (ridingBike && !heroDoorStep ? 2.9 : drivingConvertible && !aimingCar && !heroDoorStep ? 2.9 : 4.4) * pxPerM;
          const jumpAge = performance.now() - inputRef.current.jumpAt; const jumpLift = jumpAge < 480 ? Math.sin((jumpAge / 480) * Math.PI) : 0; const bob = aimingCar && !ridingBike ? -size * 0.38 : -jumpLift * size * 0.35; // v504 jump lower (was 0.85, too high), still lifts clear with shadow under him
          ctx.fillStyle = `rgba(0,0,0,${(0.35 - jumpLift * 0.08).toFixed(3)})`; // shadow stays on the ground and shrinks as he jumps
          ctx.beginPath(); ctx.ellipse(hx, hy0 - (carRef.current.driving ? 0 : (heroRef.current.supportAlt || 0)) * pxPerM * 0.55 + size * 0.32, size * (0.3 - jumpLift * 0.06), size * (0.13 - jumpLift * 0.025), 0, 0, Math.PI * 2); ctx.fill();
          ctx.drawImage(heroImg, hx - size / 2, hy - size / 2 + bob, size, size); // no crouch
          if ((weaponRef.current.slot >= 1 || (weaponRef.current.slot === 0 && !!weaponRef.current.melee)) && !undergroundRef.current && (!drivingConvertible || aimingCar || heroDoorStep || ridingBike)) { // melee shows in the fist slot
            // gun in hand, pointed where he faces (pistol / machine gun)
            const pa = aimingCar ? inputRef.current.aimAngle : heroRef.current.angle;
            const gx2 = hx + Math.cos(pa) * size * 0.13, gy2 = hy - Math.sin(pa) * size * 0.13 + bob;
            ctx.save(); ctx.translate(gx2, gy2); ctx.rotate(-pa);
            const u = size / 200; // v256: pistol half size, fits his hand
            if (weaponRef.current.slot !== 0 && weaponRef.current.slot !== 6 && weaponRef.current.slot !== 7) { // grenade/car bomb/bat: no pistol shape
            // grip (angled back) + trigger guard
            ctx.fillStyle = '#14141a';
            ctx.beginPath(); ctx.moveTo(2*u,-2*u); ctx.lineTo(11*u,-2*u); ctx.lineTo(7*u,17*u); ctx.lineTo(-2*u,17*u); ctx.closePath(); ctx.fill();
            ctx.strokeStyle = '#14141a'; ctx.lineWidth = 2.4*u;
            ctx.beginPath(); ctx.arc(15*u, 3.5*u, 5*u, 0.15*Math.PI, 0.95*Math.PI); ctx.stroke();
            // slide + barrel + muzzle
            ctx.fillStyle = '#23232c'; ctx.fillRect(0, -7*u, 34*u, 8*u);
            ctx.fillStyle = '#3d3d4a'; ctx.fillRect(0, -7*u, 34*u, 3*u);
            ctx.fillStyle = '#101016'; ctx.fillRect(34*u, -6*u, 5*u, 6*u);
            // rear + front sights, slide serrations
            ctx.fillStyle = '#101016'; ctx.fillRect(1*u, -10*u, 3*u, 3*u); ctx.fillRect(35*u, -9.5*u, 2.4*u, 2.5*u);
            ctx.fillStyle = 'rgba(255,255,255,0.35)';
            for (let i=0;i<3;i++) ctx.fillRect((4+i*3)*u, -6*u, 1.4*u, 6*u);
            ctx.restore();
            } else ctx.restore(); // v264: never leak the gun transform (world slid away)
            // v266: grenade is NOT shown in his hand while walking/
            // standing/aiming. It only appears once thrown (flight/
            // bounce/roll + explosion drawn with wp.grenades below).
            if (weaponRef.current.slot === 4) {
              // rocket launcher: long olive tube on his shoulder,
              // flared back end, sight + grips, red band
              ctx.save(); ctx.translate(gx2, gy2); ctx.rotate(-pa);
              ctx.fillStyle = '#4a5537'; ctx.fillRect(-34*u, -12*u, 86*u, 17*u); // tube
              ctx.fillStyle = '#66754c'; ctx.fillRect(-34*u, -12*u, 86*u, 5*u);
              ctx.fillStyle = '#39422b'; ctx.fillRect(46*u, -14*u, 8*u, 21*u); // front rim
              ctx.beginPath(); ctx.moveTo(-34*u,-12*u); ctx.lineTo(-44*u,-16*u); ctx.lineTo(-44*u,9*u); ctx.lineTo(-34*u,5*u); ctx.closePath(); ctx.fill(); // back flare
              ctx.fillStyle = '#b03024'; ctx.fillRect(34*u, -12*u, 6*u, 17*u); // red band
              ctx.fillStyle = '#22261c'; ctx.fillRect(8*u, -19*u, 16*u, 7*u); ctx.fillRect(20*u, -22*u, 4*u, 4*u); // sight
              ctx.beginPath(); ctx.moveTo(2*u,5*u); ctx.lineTo(11*u,5*u); ctx.lineTo(8*u,20*u); ctx.lineTo(-1*u,20*u); ctx.closePath(); ctx.fill(); // grip
              ctx.beginPath(); ctx.moveTo(28*u,5*u); ctx.lineTo(36*u,5*u); ctx.lineTo(34*u,17*u); ctx.lineTo(27*u,17*u); ctx.closePath(); ctx.fill(); // front grip
              ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(-30*u, -10*u, 70*u, 2*u);
              ctx.restore();
            } else if (weaponRef.current.slot === 3) {
              // flamethrower: red fuel tank on his back side + long
              // nozzle wand in his hand, pilot light at the tip
              ctx.save(); ctx.translate(gx2, gy2); ctx.rotate(-pa);
              ctx.fillStyle = '#8c1d18'; ctx.beginPath(); ctx.ellipse(-13*u, 2*u, 8*u, 13*u, 0.25, 0, Math.PI * 2); ctx.fill(); // tank
              ctx.fillStyle = '#c22e24'; ctx.beginPath(); ctx.ellipse(-15*u, -2*u, 4.5*u, 9*u, 0.25, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = '#2a2a33'; ctx.fillRect(-9*u, -11*u, 5*u, 5*u); // tank cap/valve
              ctx.strokeStyle = '#14141a'; ctx.lineWidth = 3*u;
              ctx.beginPath(); ctx.moveTo(-10*u, -7*u); ctx.quadraticCurveTo(2*u, -13*u, 14*u, -5*u); ctx.stroke(); // hose
              ctx.fillStyle = '#23232c'; ctx.fillRect(2*u, -5*u, 30*u, 7*u); // wand body
              ctx.fillStyle = '#3d3d4a'; ctx.fillRect(2*u, -5*u, 30*u, 2.6*u);
              ctx.fillStyle = '#101016'; ctx.fillRect(32*u, -4*u, 9*u, 5*u); // nozzle
              ctx.beginPath(); ctx.moveTo(41*u,-5.5*u); ctx.lineTo(47*u,-2*u); ctx.lineTo(41*u,1.5*u); ctx.closePath(); ctx.fill(); // nozzle bell
              ctx.fillStyle = '#1d1d28';
              ctx.beginPath(); ctx.moveTo(6*u,2*u); ctx.lineTo(14*u,2*u); ctx.lineTo(11*u,16*u); ctx.lineTo(3*u,16*u); ctx.closePath(); ctx.fill(); // grip
              ctx.fillStyle = 'rgba(255,170,40,0.95)'; ctx.beginPath(); ctx.arc(48*u, -2*u, 2.6*u, 0, Math.PI * 2); ctx.fill(); // pilot light
              ctx.restore();
            } else if (weaponRef.current.slot === 2) {
              // machine gun over the pistol shape: stock, long
              // receiver + barrel, curved magazine, carry handle.
              // Longer than the pistol, still small in his hand.
              ctx.save(); ctx.translate(gx2, gy2); ctx.rotate(-pa);
              ctx.fillStyle = '#17171f';
              ctx.beginPath(); ctx.moveTo(-16*u,-5*u); ctx.lineTo(-4*u,-6*u); ctx.lineTo(-4*u,3*u); ctx.lineTo(-15*u,7*u); ctx.closePath(); ctx.fill(); // stock
              ctx.fillRect(-6*u, -7*u, 38*u, 9*u); // receiver
              ctx.fillStyle = '#343442'; ctx.fillRect(-6*u, -7*u, 38*u, 3.2*u);
              ctx.fillStyle = '#101016'; ctx.fillRect(32*u, -5.4*u, 20*u, 4.4*u); // long barrel
              ctx.fillRect(50*u, -6.4*u, 4*u, 6.4*u); // muzzle
              ctx.fillStyle = '#1d1d28';
              ctx.beginPath(); ctx.moveTo(12*u,2*u); ctx.lineTo(21*u,2*u); ctx.lineTo(25*u,19*u); ctx.lineTo(16*u,20*u); ctx.closePath(); ctx.fill(); // curved magazine
              ctx.beginPath(); ctx.moveTo(-1*u,2*u); ctx.lineTo(7*u,2*u); ctx.lineTo(4*u,16*u); ctx.lineTo(-4*u,16*u); ctx.closePath(); ctx.fill(); // grip
              ctx.strokeStyle = '#101016'; ctx.lineWidth = 2.2*u;
              ctx.beginPath(); ctx.moveTo(2*u,-7*u); ctx.lineTo(4*u,-12*u); ctx.lineTo(22*u,-12*u); ctx.lineTo(24*u,-7*u); ctx.stroke(); // carry handle
              ctx.fillStyle = 'rgba(255,255,255,0.3)';
              for (let i=0;i<4;i++) ctx.fillRect((26+i*3)*u, -4.6*u, 1.3*u, 3*u); // barrel vents
              ctx.restore();
            } else if (weaponRef.current.slot === 0) { // melee, in the fist slot
              // v438/v439 melee IN HIS HAND at his side, never across his
              // back: grip anchored at the right hand (screen right
              // side vector), barrel angled out to that side in
              // every direction; R2 swings it across the front to
              // the other side (punchAge drives it).
              const swingMs = weaponRef.current.melee === 'chainsaw' ? 580 : weaponRef.current.melee === 'golf club' ? 560 : weaponRef.current.melee === 'nightstick' ? 540 : weaponRef.current.melee === 'crowbar' ? 520 : weaponRef.current.melee === 'machete' ? 500 : weaponRef.current.melee === 'knife' ? 460 : 340; // knife slash held longer so it reads
              const swing = inputRef.current.punchAt > 0 && punchAge < swingMs ? Math.sin((punchAge / swingMs) * Math.PI) : 0;
              const fx = Math.cos(pa), fy = -Math.sin(pa); // facing, screen space
              let rx = -fy, ry = fx; // his right side, screen space
              // facing left-ish the right hand is the far side and
              // the grip hides behind his head: carry it in the
              // near-side hand instead, still at his side
              const sideSign = ry < -0.35 ? -1 : 1; rx *= sideSign; ry *= sideSign;
              const sway = heroRef.current.moving && swing === 0 ? Math.sin(performance.now() / 140) * 0.07 : 0;
              let handX = hx + rx * size * 0.23 + fx * size * 0.03;
              let handY = hy + bob + ry * size * 0.13 + fy * size * 0.03 + size * 0.05; // side offset squashed for the tilted view
              let meleeTheta = -pa + sideSign * 0.78 + sway - sideSign * swing * 1.56;
              if (weaponRef.current.melee === 'chainsaw') { // v446 carried in front of his torso, bar forward, both hands on the handles
                meleeTheta = -pa + 0.52 + sway - swing * 1.55; // rest diagonal-front, R2 sweeps across
                handX = hx + Math.cos(meleeTheta) * size * 0.07;
                handY = hy + bob + Math.sin(meleeTheta) * size * 0.045 + size * 0.07;
              }
              ctx.save(); ctx.translate(handX, handY); ctx.rotate(meleeTheta);
              const bu = size / 130;
              if (weaponRef.current.melee === 'chainsaw') { // v446 chainsaw HELD two-handed: rear grip in one fist, front handle in the other, arms to both
                ctx.lineCap = 'round'; ctx.lineJoin = 'round';
                // shoulder point in weapon-local space (hero centre relative to the hand anchor)
                const dxC = hx - handX, dyC = (hy + bob) - handY;
                const shX = (dxC * Math.cos(meleeTheta) + dyC * Math.sin(meleeTheta)) / bu;
                const shY = (-dxC * Math.sin(meleeTheta) + dyC * Math.cos(meleeTheta)) / bu;
                // guide bar forward from the engine
                ctx.fillStyle = '#d7dde6';
                ctx.beginPath(); ctx.moveTo(26*bu,-6*bu); ctx.lineTo(72*bu,-6*bu); ctx.quadraticCurveTo(84*bu,-5*bu,84*bu,0); ctx.quadraticCurveTo(84*bu,5*bu,72*bu,6*bu); ctx.lineTo(26*bu,6*bu); ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#f4f8fc'; ctx.fillRect(28*bu,-4.2*bu,48*bu,2.8*bu);
                ctx.strokeStyle = '#39424f'; ctx.lineWidth = 2*bu; // chain teeth race while swinging
                const toothOff = ((performance.now() / (swing > 0 ? 12 : 34)) % 7);
                for (let i=0;i<8;i++) { const tx=(31+i*7+toothOff)*bu; ctx.beginPath(); ctx.moveTo(tx,-7.2*bu); ctx.lineTo((tx/bu+2.6)*bu,-9.6*bu); ctx.moveTo(tx,7.2*bu); ctx.lineTo((tx/bu+2.6)*bu,9.6*bu); ctx.stroke(); }
                // engine body forward of the rear grip (grip at local 0,0 = his fist)
                ctx.fillStyle = '#e85d04';
                ctx.beginPath(); ctx.moveTo(2*bu,-13*bu); ctx.lineTo(27*bu,-14*bu); ctx.quadraticCurveTo(34*bu,-13*bu,34*bu,-5*bu); ctx.lineTo(34*bu,10*bu); ctx.quadraticCurveTo(33*bu,15*bu,26*bu,15*bu); ctx.lineTo(5*bu,13*bu); ctx.quadraticCurveTo(-2*bu,11*bu,-2*bu,3*bu); ctx.lineTo(-1*bu,-7*bu); ctx.quadraticCurveTo(-1*bu,-12*bu,2*bu,-13*bu); ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#ff8c42'; ctx.fillRect(1*bu,-12*bu,28*bu,5.6*bu);
                ctx.fillStyle = '#7c2d12'; for (let i=0;i<3;i++) ctx.fillRect((5+i*7)*bu,2*bu,3.6*bu,8.6*bu);
                ctx.fillStyle = '#1d1d28'; ctx.beginPath(); ctx.arc(17*bu,-3*bu,5.6*bu,0,Math.PI*2); ctx.fill();
                ctx.fillStyle = '#f8fafc'; ctx.beginPath(); ctx.arc(17*bu,-3*bu,2.4*bu,0,Math.PI*2); ctx.fill();
                // arms from his shoulders to both grips (black sleeves), drawn before the handles/fists
                ctx.strokeStyle = '#17171f'; ctx.lineWidth = 9.5*bu;
                ctx.beginPath(); ctx.moveTo(shX*bu, (shY+14)*bu); ctx.quadraticCurveTo((shX*0.45)*bu, ((shY+14)*0.45+3)*bu, 0, 0); ctx.stroke(); // rear arm: shoulder to rear grip
                ctx.beginPath(); ctx.moveTo(shX*bu, (shY-14)*bu); ctx.quadraticCurveTo(((shX+16)/2)*bu, ((shY-14-24)/2)*bu, 16*bu, -24*bu); ctx.stroke(); // front arm: other shoulder to front handle
                // front handle: loop over the engine, grip bar at (16,-24)
                ctx.strokeStyle = '#14141c'; ctx.lineWidth = 5.4*bu;
                ctx.beginPath(); ctx.moveTo(4*bu,-12*bu); ctx.quadraticCurveTo(7*bu,-26*bu,16*bu,-24*bu); ctx.quadraticCurveTo(27*bu,-22*bu,30*bu,-8*bu); ctx.stroke();
                // rear handle: loop behind the engine, grip bar through local (0,0)
                ctx.beginPath(); ctx.moveTo(2*bu,-6*bu); ctx.quadraticCurveTo(-9*bu,-4*bu,-9*bu,4*bu); ctx.quadraticCurveTo(-9*bu,13*bu,2*bu,12*bu); ctx.stroke();
                ctx.beginPath(); ctx.moveTo(-9*bu,0); ctx.lineTo(3*bu,0); ctx.stroke(); // rear grip bar in his fist
                // fists wrapped on both grips
                ctx.fillStyle = '#9c6a33';
                ctx.beginPath(); ctx.arc(0, 0, 6.4*bu, 0, Math.PI * 2); ctx.fill(); // rear fist
                ctx.beginPath(); ctx.arc(16*bu, -24*bu, 6.4*bu, 0, Math.PI * 2); ctx.fill(); // front fist
                ctx.strokeStyle = 'rgba(40,20,8,0.9)'; ctx.lineWidth = 1.3*bu;
                ctx.beginPath(); ctx.arc(0, 0, 6.4*bu, 0, Math.PI * 2); ctx.stroke();
                ctx.beginPath(); ctx.arc(16*bu, -24*bu, 6.4*bu, 0, Math.PI * 2); ctx.stroke();
                ctx.strokeStyle = 'rgba(40,20,8,0.75)'; ctx.lineWidth = 1.1*bu; // finger lines
                for (let i=-1;i<2;i++) { ctx.beginPath(); ctx.moveTo((i*2.6-2)*bu, -3.4*bu); ctx.lineTo((i*2.6-2)*bu, 3.4*bu); ctx.stroke(); ctx.beginPath(); ctx.moveTo((16+i*2.6-2)*bu, -27.4*bu); ctx.lineTo((16+i*2.6-2)*bu, -20.6*bu); ctx.stroke(); }
                if (swing > 0.25) { ctx.fillStyle = `rgba(210,215,225,${0.30 * swing})`; for (let i=0;i<3;i++) { ctx.beginPath(); ctx.arc((-6-i*7)*bu,(-12-i*4)*bu,(3.5+i*1.7)*bu,0,Math.PI*2); ctx.fill(); } } // exhaust puffs
              } else if (weaponRef.current.melee === 'golf club') { // v444 golf club in hand: thin shaft + driver head at his side
                ctx.lineCap = 'round';
                ctx.strokeStyle = '#9aa4b2'; ctx.lineWidth = 3.6*bu;
                ctx.beginPath(); ctx.moveTo(-8*bu,0); ctx.lineTo(48*bu,0); ctx.stroke();
                ctx.strokeStyle = '#e8edf2'; ctx.lineWidth = 1.4*bu;
                ctx.beginPath(); ctx.moveTo(-8*bu,-1.1*bu); ctx.lineTo(48*bu,-1.1*bu); ctx.stroke();
                ctx.strokeStyle = '#14141c'; ctx.lineWidth = 6.4*bu;
                ctx.beginPath(); ctx.moveTo(-13*bu,0); ctx.lineTo(3*bu,0); ctx.stroke(); // grip in fist
                ctx.fillStyle = '#20242e'; // driver head far end
                ctx.beginPath(); ctx.moveTo(46*bu,-2.4*bu); ctx.quadraticCurveTo(58*bu,-12*bu,66*bu,-7*bu); ctx.quadraticCurveTo(69*bu,2*bu,61*bu,8*bu); ctx.quadraticCurveTo(52*bu,11*bu,46*bu,4*bu); ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#39424f';
                ctx.beginPath(); ctx.moveTo(49*bu,-3*bu); ctx.quadraticCurveTo(58*bu,-9*bu,64*bu,-6*bu); ctx.quadraticCurveTo(62*bu,-1*bu,52*bu,0); ctx.closePath(); ctx.fill();
                ctx.strokeStyle = '#c8d2de'; ctx.lineWidth = 2*bu;
                ctx.beginPath(); ctx.moveTo(61*bu,-7*bu); ctx.quadraticCurveTo(66*bu,0,59*bu,7*bu); ctx.stroke();
                ctx.fillStyle = '#d63a2c'; ctx.beginPath(); ctx.arc(55*bu,3.4*bu,2.4*bu,0,Math.PI*2); ctx.fill();
              } else if (weaponRef.current.melee === 'nightstick') { // v443 nightstick in hand: black baton + side handle at his side
                ctx.lineCap = 'round';
                ctx.strokeStyle = '#17171f'; ctx.lineWidth = 8*bu;
                ctx.beginPath(); ctx.moveTo(-14*bu,0); ctx.lineTo(52*bu,0); ctx.stroke();
                ctx.strokeStyle = '#454556'; ctx.lineWidth = 2.6*bu;
                ctx.beginPath(); ctx.moveTo(-14*bu,-2*bu); ctx.lineTo(52*bu,-2*bu); ctx.stroke();
                ctx.strokeStyle = '#23232e'; ctx.lineWidth = 6*bu;
                ctx.beginPath(); ctx.moveTo(2*bu,0); ctx.lineTo(2*bu,19*bu); ctx.stroke(); // side handle
                ctx.fillStyle = '#0d0d13'; ctx.beginPath(); ctx.arc(2*bu,21*bu,3.8*bu,0,Math.PI*2); ctx.fill();
                ctx.fillStyle = '#55556a'; ctx.beginPath(); ctx.ellipse(54*bu,0,3*bu,4.2*bu,0,0,Math.PI*2); ctx.fill();
              } else if (weaponRef.current.melee === 'crowbar') { // v442 crowbar in hand: red bar, claw far end, chisel at grip
                ctx.lineCap = 'round';
                ctx.strokeStyle = '#c22e24'; ctx.lineWidth = 7*bu;
                ctx.beginPath(); ctx.moveTo(-6*bu,0); ctx.lineTo(38*bu,0); ctx.quadraticCurveTo(52*bu,-1*bu,54*bu,-12*bu); ctx.stroke();
                ctx.strokeStyle = '#e05244'; ctx.lineWidth = 2.6*bu;
                ctx.beginPath(); ctx.moveTo(-6*bu,-1.8*bu); ctx.lineTo(38*bu,-1.8*bu); ctx.quadraticCurveTo(49*bu,-2.4*bu,51*bu,-10*bu); ctx.stroke();
                ctx.strokeStyle = '#d7dde6'; ctx.lineWidth = 4.6*bu; // claw fork
                ctx.beginPath(); ctx.moveTo(54*bu,-12*bu); ctx.lineTo(48*bu,-22*bu); ctx.moveTo(54*bu,-12*bu); ctx.lineTo(59*bu,-22*bu); ctx.stroke();
                ctx.fillStyle = '#d7dde6'; // chisel end behind fist
                ctx.beginPath(); ctx.moveTo(-6*bu,-3.4*bu); ctx.lineTo(-17*bu,-5.4*bu); ctx.lineTo(-17*bu,5.4*bu); ctx.lineTo(-6*bu,3.4*bu); ctx.closePath(); ctx.fill();
              } else if (weaponRef.current.melee === 'machete') { // v441 machete in hand: broad blade longer than knife, shorter than bat
                ctx.fillStyle = '#c9d2dc';
                ctx.beginPath(); ctx.moveTo(1*bu,-5.4*bu); ctx.lineTo(34*bu,-6.6*bu); ctx.quadraticCurveTo(47*bu,-6*bu,51*bu,-1*bu); ctx.quadraticCurveTo(47*bu,4.6*bu,36*bu,6.6*bu); ctx.lineTo(1*bu,5.4*bu); ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.beginPath(); ctx.moveTo(1*bu,-5.4*bu); ctx.lineTo(34*bu,-6.6*bu); ctx.quadraticCurveTo(47*bu,-6*bu,51*bu,-1*bu); ctx.lineTo(1*bu,0.4*bu); ctx.closePath(); ctx.fill();
                ctx.strokeStyle = 'rgba(80,95,115,0.95)'; ctx.lineWidth = 1.4*bu;
                ctx.beginPath(); ctx.moveTo(5*bu,-2*bu); ctx.lineTo(42*bu,-3*bu); ctx.stroke();
                ctx.fillStyle = '#6e4520'; ctx.fillRect(-15*bu,-4.4*bu,16*bu,8.8*bu); // wood grip in fist
                ctx.fillStyle = '#8a5a2b'; ctx.fillRect(-15*bu,-4.4*bu,16*bu,3*bu);
                ctx.fillStyle = '#3a2410'; ctx.beginPath(); ctx.ellipse(-16*bu,1*bu,2.6*bu,5.4*bu,0,0,Math.PI*2); ctx.fill();
              } else if (weaponRef.current.melee === 'knife') { // v440 SMALL knife in hand, not a sword
                ctx.save(); ctx.scale(0.55, 0.72); // ~33bu blade vs bat 53
                ctx.fillStyle = '#d7dde6';
                ctx.beginPath(); ctx.moveTo(2*bu,-4.6*bu); ctx.lineTo(38*bu,-3.6*bu); ctx.quadraticCurveTo(56*bu,-1.6*bu,60*bu,0); ctx.quadraticCurveTo(50*bu,4*bu,36*bu,4.8*bu); ctx.lineTo(2*bu,4.6*bu); ctx.closePath(); ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.beginPath(); ctx.moveTo(2*bu,-4.6*bu); ctx.lineTo(38*bu,-3.6*bu); ctx.quadraticCurveTo(56*bu,-1.6*bu,60*bu,0); ctx.lineTo(2*bu,0.2*bu); ctx.closePath(); ctx.fill();
                ctx.strokeStyle = 'rgba(80,95,115,0.95)'; ctx.lineWidth = 1.5*bu;
                ctx.beginPath(); ctx.moveTo(6*bu,-1.2*bu); ctx.lineTo(46*bu,-0.8*bu); ctx.stroke();
                ctx.fillStyle = '#8a6a2f'; ctx.fillRect(-3*bu,-7*bu,5*bu,14*bu); // brass guard
                ctx.fillStyle = '#1d1d28'; ctx.fillRect(-16*bu,-4.2*bu,13*bu,8.4*bu); // grip in fist
                ctx.restore();
              } else {
              ctx.fillStyle = '#8a5a2b';
              ctx.beginPath(); ctx.moveTo(0,-2.6*bu); ctx.lineTo(34*bu,-6.4*bu); ctx.quadraticCurveTo(52*bu,-7*bu,53*bu,0); ctx.quadraticCurveTo(52*bu,7*bu,34*bu,6.4*bu); ctx.lineTo(0,2.6*bu); ctx.closePath(); ctx.fill();
              ctx.fillStyle = '#c98d4b';
              ctx.beginPath(); ctx.moveTo(0,-2.6*bu); ctx.lineTo(34*bu,-6.4*bu); ctx.quadraticCurveTo(52*bu,-7*bu,53*bu,-1.4*bu); ctx.lineTo(0,0.4*bu); ctx.closePath(); ctx.fill();
              ctx.strokeStyle = 'rgba(90,52,18,0.8)'; ctx.lineWidth = 1.4*bu;
              ctx.beginPath(); ctx.moveTo(4*bu,-1.2*bu); ctx.quadraticCurveTo(30*bu,-4*bu,50*bu,-3*bu); ctx.stroke();
              ctx.fillStyle = '#3a2410'; ctx.fillRect(-7*bu,-3.4*bu,7*bu,6.8*bu); // grip
              ctx.fillStyle = '#5e3c17'; ctx.beginPath(); ctx.ellipse(-8*bu,0,2.4*bu,5*bu,0,0,Math.PI*2); ctx.fill(); // knob
              }
              if (weaponRef.current.melee !== 'chainsaw') { ctx.fillStyle = '#7a4a21'; ctx.beginPath(); ctx.arc(-1*bu, 0, 3.6*bu, 0, Math.PI * 2); ctx.fill(); } // fist wrapped on the grip (chainsaw draws both fists itself)
              ctx.strokeStyle = 'rgba(40,20,8,0.85)'; ctx.lineWidth = 1.1*bu; ctx.beginPath(); ctx.arc(-1*bu, 0, 3.6*bu, 0, Math.PI * 2); ctx.stroke();
              if (swing > 0.15) { ctx.strokeStyle = `rgba(255,255,255,${0.35 * swing})`; ctx.lineWidth = 3*bu; ctx.beginPath(); ctx.arc(0,0,(weaponRef.current.melee === 'knife' ? 36 : weaponRef.current.melee === 'chainsaw' ? 72 : weaponRef.current.melee === 'golf club' ? 68 : weaponRef.current.melee === 'nightstick' ? 58 : weaponRef.current.melee === 'crowbar' ? 56 : weaponRef.current.melee === 'machete' ? 52 : 50)*bu,-0.55,0.25); ctx.stroke(); } // swing arc
              ctx.restore();
            } else if (weaponRef.current.slot === 5) {
              // pump shotgun: wood stock + pump forend, long barrel,
              // tube magazine under the barrel, bead sight. Longer
              // than the pistol, still small in his hand.
              ctx.save(); ctx.translate(gx2, gy2); ctx.rotate(-pa);
              ctx.fillStyle = '#6e4520';
              ctx.beginPath(); ctx.moveTo(-24*u,-6*u); ctx.lineTo(-6*u,-7*u); ctx.lineTo(-6*u,3*u); ctx.lineTo(-22*u,9*u); ctx.closePath(); ctx.fill(); // wood stock
              ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.moveTo(-24*u,-6*u); ctx.lineTo(-6*u,-7*u); ctx.lineTo(-6*u,-3*u); ctx.lineTo(-23*u,-1*u); ctx.closePath(); ctx.fill();
              ctx.fillStyle = '#23232c'; ctx.fillRect(-8*u, -7*u, 26*u, 9*u); // receiver
              ctx.fillStyle = '#3d3d4a'; ctx.fillRect(-8*u, -7*u, 26*u, 3*u);
              ctx.fillStyle = '#101016'; ctx.fillRect(18*u, -6*u, 42*u, 4.6*u); // long barrel
              ctx.fillRect(58*u, -6.8*u, 4*u, 6*u); // muzzle
              ctx.fillStyle = '#1d1d28'; ctx.fillRect(16*u, -1*u, 38*u, 3.6*u); // tube magazine
              ctx.fillStyle = '#7a4e24'; ctx.fillRect(26*u, -1.6*u, 17*u, 6.4*u); // wood pump forend
              ctx.fillStyle = '#5e3c17';
              for (let i=0;i<4;i++) ctx.fillRect((28+i*4)*u, -1.6*u, 1.6*u, 6.4*u); // pump ribs
              ctx.fillStyle = '#1d1d28';
              ctx.beginPath(); ctx.moveTo(0*u,2*u); ctx.lineTo(8*u,2*u); ctx.lineTo(5*u,16*u); ctx.lineTo(-3*u,16*u); ctx.closePath(); ctx.fill(); // grip
              ctx.strokeStyle = '#101016'; ctx.lineWidth = 2.2*u;
              ctx.beginPath(); ctx.arc(13*u, 4*u, 4.6*u, 0.15*Math.PI, 0.95*Math.PI); ctx.stroke(); // trigger guard
              ctx.fillStyle = '#ffd23c'; ctx.beginPath(); ctx.arc(59*u, -8.4*u, 1.7*u, 0, Math.PI * 2); ctx.fill(); // bead sight
              ctx.restore();
            }
          }
        }
        perfMark('vehiclesHero');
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
          const dt = Math.min(0.1, Math.max(0, (nowMs - (peopleClockRef.current || nowMs)) / 1000)); // v496 real time, no slow-mo at low fps
          peopleClockRef.current = nowMs;
          const hero = heroRef.current;
          type Person = { x: number; y: number; tx: number; ty: number; kind: number; officer: boolean; dealer?: boolean; bum?: boolean; pro?: boolean; criminal?: boolean; rich?: boolean; harassTarget?: any; harassCooldownUntil?: number; harassedUntil?: number; scaredBy?: any; gang?: string; gun?: number; lastShot?: number; burst?: number; territory?: string; gangAggroUntil?: number; gangLastSeen?: number; violatedUntil?: number; route?: any[]; routeIdx?: number; routeTx?: number; routeTy?: number; routeFrom?: any; routeFallback?: boolean; waitingLight?: boolean; mugTarget?: any; stealCar?: any; nextCrime?: number; crimeMode?: string; chaseUntil?: number; fleeFromCop?: boolean; chaseTarget?: any; homeX?: number; homeY?: number; paceDir?: number; fightWith?: any; lastHit?: number; chasingDealer?: boolean; personality: string; speed: number; health: number; dead: boolean; act: string; actUntil: number; angle: number; deadAt?: number; flattened?: boolean; flatAngle?: number; onFire?: boolean; fireAt?: number; smoking?: boolean; dropDone?: boolean; copCar?: any; doorSide?: number; seatF?: number; seatL?: number; exitFromX?: number; exitFromY?: number; exitX?: number; exitY?: number; drowned?: boolean; drownUntil?: number; shoreX?: number; shoreY?: number; wantedRole?: string; searchSeed?: number; bleedShotAt?: number; nextDripAt?: number }; // v487 shot wound: blood drips till healed or dead
          const people = peopleRef.current as Person[];

          // ---- v275 KILL DROPS: money + gun ----
          // v429 his rules: cops pistols only, no money. Dealers
          // drop the most, criminals the least. Gangs barely drop
          // money -- mainly their pistol/machine gun. Only some
          // rich and regular people drop money; the rest none.
          {
            const wpD = weaponRef.current;
            const plD = playerRef.current;
            for (const q of people) {
              if (!q.dead || q.dropDone) continue;
              q.dropDone = true;
              if (Math.hypot(q.x - hero.x, q.y - hero.y) > 300) continue; // far-off deaths: no loot field
              if (q.drowned) continue; // v425 drowned body on shore: no loot
              const cash = (q.officer || q.wantedRole || (q.kind >= 134 && q.kind <= 149)) ? 0 // cops/SWAT/military: weapon only, never money
                : q.dealer ? 250 + Math.floor(Math.random() * 351) // dealers drop the most: $250-$600
                : q.gang ? (Math.random() < 0.15 ? 5 + Math.floor(Math.random() * 16) : 0) // gangs barely: 15% drop $5-$20
                : q.criminal ? 2 + Math.floor(Math.random() * 11) // criminals drop the least: $2-$12
                : q.rich ? (Math.random() < 0.5 ? 100 + Math.floor(Math.random() * 200) : 0) // only some rich drop: 50% $100-$299
                : q.bum ? 0 // bums have no money to drop
                : q.pro ? (Math.random() < 0.5 ? 10 + Math.floor(Math.random() * 21) : 0)
                : (Math.random() < 0.5 ? 5 + Math.floor(Math.random() * 16) : 0); // only some regular people drop: 50% $5-$20
              if (cash > 0) wpD.drops.push({ x: q.x + 1.9, y: q.y + 1.3, kind: 'money', amount: cash, slot: 0, at: nowMs });
              const gunSlot = (q.wantedRole === 'swat' || q.wantedRole === 'military' || (q.kind >= 134 && q.kind <= 149)) ? 2 : q.officer || q.wantedRole ? 1 : q.gang ? (q.gun === 2 ? 2 : q.gun === 1 ? 1 : Math.random() < 0.5 ? 2 : 1) : 0; // v505 people drop the weapon they have: cop pistol, SWAT/military machine gun, gang pistol/machine gun
              if (gunSlot) wpD.drops.push({ x: q.x - 1.9, y: q.y + 1.7, kind: 'gun', amount: gunSlot === 2 ? 50 : 12, slot: gunSlot, at: nowMs });
              if (wpD.drops.length > 80) wpD.drops.splice(0, wpD.drops.length - 80);
            }
            // walk over a drop to take it (on foot)
            if (!carRef.current.driving) {
              for (let i = wpD.drops.length - 1; i >= 0; i--) {
                const d = wpD.drops[i];
                if (nowMs - d.at < 400) continue; // let it land first
                if (Math.hypot(d.x - hero.x, d.y - hero.y) > 3.6) continue;
                wpD.drops.splice(i, 1);
                if (d.kind === 'money') {
                  plD.money += d.amount; bumpStat('moneyEarned', d.amount);
                  wpD.msg = '+$' + fmtN(d.amount) + ' · $' + fmtN(plD.money); wpD.msgUntil = nowMs + 2500;
                } else if (d.slot === 1) {
                  if (!wpD.hasPistol) { wpD.hasPistol = true; wpD.pistolAmmo += 24; if (wpD.mag <= 0) { const t = Math.min(12, wpD.pistolAmmo); wpD.mag = t; wpD.pistolAmmo -= t; } wpD.slot = 1; wpD.reloading = false; wpD.msg = 'PISTOL PICKED UP +24'; }
                  else { wpD.pistolAmmo += d.amount; wpD.msg = 'PISTOL AMMO +' + d.amount; }
                  wpD.msgUntil = nowMs + 2500;
                } else if (d.slot === 2) {
                  if (!wpD.hasMG) { wpD.hasMG = true; wpD.mgAmmo += 100; if (wpD.mgMag <= 0) { const t = Math.min(50, wpD.mgAmmo); wpD.mgMag = t; wpD.mgAmmo -= t; } wpD.slot = 2; wpD.reloading = false; wpD.msg = 'MACHINE GUN PICKED UP +100'; }
                  else { wpD.mgAmmo += d.amount; wpD.msg = 'MACHINE GUN AMMO +' + d.amount; }
                  wpD.msgUntil = nowMs + 2500;
                }
              }
            }
            wpD.drops = wpD.drops.filter((d) => nowMs - d.at < 90000); // drops gone after 90s
          }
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
          // v339: this grid + walk points used to rebuild EVERY
          // frame over every road near the player (biggest moving
          // lag). Cache per 20m cell; buffers keep coverage exact.
          const pedKey = roadsRef.current.length + '|' + terrainRef.current.length + '|' + houseRectsSigRef.current + '|' + Math.floor(hero.x / 20) + ',' + Math.floor(hero.y / 20);
          let pedCache = pedCacheRef.current;
          if (!pedCache || pedCache.key !== pedKey) {
            const grid = new Map<string, number[][]>();
            for (const line of roadsRef.current) {
              for (let seg = 0; seg + 1 < line.length; seg++) {
                const [ax, ay] = line[seg]; const [bx, by] = line[seg + 1];
                const segLen = Math.hypot(bx - ax, by - ay); if (!segLen) continue;
                if (Math.hypot((ax + bx) / 2 - hero.x, (ay + by) / 2 - hero.y) > 450 + segLen / 2) continue;
                for (let d = 0; d <= segLen; d += 7) {
                  const x = ax + (bx - ax) * d / segLen, y = ay + (by - ay) * d / segLen;
                  if (Math.hypot(x - hero.x, y - hero.y) > 450) continue;
                  const k = Math.floor(x / 14) + ',' + Math.floor(y / 14);
                  if (!grid.has(k)) grid.set(k, []);
                  grid.get(k)!.push([x, y]);
                }
              }
            }
            pedCache = { key: pedKey, grid, walkPoints: null as number[][] | null };
            pedCacheRef.current = pedCache;
          }
          const roadSampleGrid = pedCache.grid as Map<string, number[][]>;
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
          let walkPoints: number[][] = pedCache.walkPoints ?? [];
          if (!pedCache.walkPoints) {
          for (const line of roadsRef.current) {
            for (let seg = 0; seg + 1 < line.length; seg++) {
              const [ax, ay] = line[seg]; const [bx, by] = line[seg + 1];
              const segLen = Math.hypot(bx - ax, by - ay);
              if (segLen < 20) continue;
              const ux = (bx - ax) / segLen, uy = (by - ay) / segLen;
              for (let along = 10; along < segLen; along += 28) {
                const mx = ax + ux * along, my = ay + uy * along;
                if (Math.hypot(mx - hero.x, my - hero.y) > 190) continue;
                walkPoints.push([mx + uy * 12, my - ux * 12]);
                walkPoints.push([mx - uy * 12, my + ux * 12]);
              }
            }
          }
          const walkKinds = new Set(['grass','park','pitch','playground','residential','school','cemetery','stadium','commercial','retail','industrial','sand','beach']);
          for (const tr of terrainRef.current) {
            if (!walkKinds.has(tr.kind) || !tr.polygon || tr.polygon.length < 3) continue;
            let cx2 = 0, cy2 = 0;
            for (const [px3, py3] of tr.polygon) { cx2 += px3; cy2 += py3; }
            cx2 /= tr.polygon.length; cy2 /= tr.polygon.length;
            if (Math.hypot(cx2 - hero.x, cy2 - hero.y) < 190) walkPoints.push([cx2, cy2]);
            for (const [px3, py3] of tr.polygon) {
              if (Math.hypot(px3 - hero.x, py3 - hero.y) < 190) walkPoints.push([px3, py3]);
            }
          }
          walkPoints = walkPoints.filter(([px3, py3]) => pointRoadDist(px3, py3) > 11 && !inHouse(px3, py3, 0.8) && !inWater(px3, py3)); // v425 people never walk water
          pedCache.walkPoints = walkPoints;
          }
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
            if (segmentHitsHouse(ax, ay, bx, by, 0.6)) return { ok: false }; // v270: routes never cut through a house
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
            if (cache && cache.roads === roadsRef.current && cache.houses === houseRectsRef.current && Math.hypot(cache.cx - hero.x, cache.cy - hero.y) < 60) return cache;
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
                      if (inHouse(mx + uy * 12 * sgn, my - ux * 12 * sgn, 0.6)) { prev[side] = -1; continue; }
                      const idx = addNode(mx + uy * 12 * sgn, my - ux * 12 * sgn);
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
                if (inHouse(cxw - arm.dy * 12, cyw + arm.dx * 12, 0.6) || inHouse(cxw + arm.dy * 12, cyw - arm.dx * 12, 0.6)) continue;
                const a = addNode(cxw - arm.dy * 12, cyw + arm.dx * 12);
                const b = addNode(cxw + arm.dy * 12, cyw - arm.dx * 12);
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
            const graph = { roads: roadsRef.current, houses: houseRectsRef.current, cx: hero.x, cy: hero.y, nodes, adj };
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
          perfMark('p_pedgraph');
          // RICH AREAS v252 (his word: rich people in downtowns
          // and rich neighborhoods): the map does not label either,
          // so both are read off what is actually there.
          // Downtown = tall towers packed together, or a tower with
          // banks/hotels/mall/casino/courthouse/theater around it,
          // or a dense cluster of those downtown places.
          // Rich neighborhood = mansions (same big-footprint
          // 2-level house the mansion sprite uses) or a cluster of
          // big houses, with no dollar store/bar/club/trailer park
          // nearby. Rich spawn ONLY in these areas -- no anywhere
          // fallback -- and their wander targets stay in-area.
          let richCenters: { tall: number[][]; mansion: number[][]; bigHouse: number[][] } | null = null;
          const richAreaAt = (x: number, y: number) => {
            if (!richCenters) {
              const tall: number[][] = []; const mansion: number[][] = []; const bigHouse: number[][] = [];
              for (const b of buildingsRef.current) {
                if (!b.polygon?.length) continue;
                const cx = b.polygon.reduce((a, q) => a + q[0], 0) / b.polygon.length;
                const cy = b.polygon.reduce((a, q) => a + q[1], 0) / b.polygon.length;
                if (Math.hypot(cx - hero.x, cy - hero.y) > 560) continue;
                const xs = b.polygon.map((q) => q[0]); const ys = b.polygon.map((q) => q[1]);
                const bw = Math.max(...xs) - Math.min(...xs); const bh = Math.max(...ys) - Math.min(...ys);
                const area = bw * bh;
                const aspect = Math.max(bw, bh) / Math.max(1, Math.min(bw, bh));
                if (b.height >= 15) tall.push([cx, cy]);
                else if (area >= 520 && b.height >= 5.5 && b.height < 9 && aspect < 2.2) mansion.push([cx, cy]);
                else if (area >= 350 && area <= 1000 && b.height >= 4.5 && b.height < 9 && aspect < 2.2) bigHouse.push([cx, cy]); // big 2-level house, not a church/school/apartment block
              }
              richCenters = { tall, mansion, bigHouse };
            }
            const near = (list: number[][], r: number) => list.filter(([cx, cy]) => Math.hypot(cx - x, cy - y) < r).length;
            const downtownPlaces = [...bankRef.current, ...hotelRef.current, ...mallRef.current, ...casinoRef.current, ...courtRef.current, ...theaterRef.current]
              .filter((b) => Math.hypot(b.x - x, b.y - y) < 140).length;
            const tallNear = near(richCenters.tall, 160);
            const downtown = tallNear >= 3 || (tallNear >= 1 && downtownPlaces >= 2) || downtownPlaces >= 4;
            if (downtown) return true;
            const lowIncomeNear = [...dollarRef.current, ...barRef.current, ...clubRef.current].some((b) => Math.hypot(b.x - x, b.y - y) < 130)
              || trailerRef.current.some((b) => Math.hypot(b.x - x, b.y - y) < 260);
            if (lowIncomeNear) return false;
            return near(richCenters.mansion, 180) >= 1 || near(richCenters.bigHouse, 180) >= 3;
          };
          const pickRichPoint = (nearX: number, nearY: number) => {
            let best: number[] | null = null; let bestScore = Infinity;
            for (let i = 0; i < walkPoints.length; i += 1) {
              const [px3, py3] = walkPoints[(i * 37 + Math.floor(nowMs / 1000)) % walkPoints.length];
              const d = Math.hypot(px3 - nearX, py3 - nearY);
              if (d < 20 || d > 120) continue;
              if (!richAreaAt(px3, py3)) continue;
              const score = d + ((i * 53) % 70);
              if (score < bestScore) { bestScore = score; best = [px3, py3]; }
            }
            return best;
          };
          // CIVILIANS v253 (his approved designs, put in the
          // regions where they belong): plain-civilian slots now
          // draw from a region pool instead of the old civ1-12.
          // Kinds: 106/107 Black, 108/109 White, 110/111
          // Hispanic, 112/113 Asian (male/female each);
          // 116/117 business, 118/119 street, 120-123 beach,
          // 124/125 hippie, 126/127 hillbilly, 128/129 farmer,
          // 130/131 jogger, 132/133 backpacker. Rich 4/5 join
          // Rich 1-3 in the rich cycle (kinds 114/115 below).
          // Demographics are weighted by world region (never a
          // hard wall -- travelers show up anywhere); the type
          // people are gated by what is actually around the
          // spawn point: beach people only near beach/sand/
          // marina, farmers at farmland/farms, hillbillies in
          // rural/Appalachian country, business downtown/
          // commercial, street people in urban/bar/club/dollar
          // areas, hippies at parks/colleges/beaches, joggers
          // at parks/residential/beach, backpackers at hotels/
          // bus/subway/airport/marina/college/downtown.
          let civPickCount = people.filter((q) => q.kind >= 106).length;
          const civKindAt = (pt: number[]) => {
            const lat = originRef.current.lat + pt[1] / 110540;
            const lng = originRef.current.lng + pt[0] / (111320 * Math.cos(originRef.current.lat * Math.PI / 180));
            const inBox = (la1: number, la2: number, lo1: number, lo2: number) => lat >= la1 && lat <= la2 && lng >= lo1 && lng <= lo2;
            const poiNear = (lists: any[][], r: number) => lists.some((list) => list.some((b) => Math.hypot(b.x - pt[0], b.y - pt[1]) < r));
            const terrainNear = (kinds: string[], r: number) => terrainRef.current.some((tr) => kinds.includes(tr.kind) && tr.polygon?.some(([px3, py3]) => Math.hypot(px3 - pt[0], py3 - pt[1]) < r));
            const bldNear = buildingsRef.current.filter((b: any) => b.polygon?.length && Math.hypot(b.polygon[0][0] - pt[0], b.polygon[0][1] - pt[1]) < 150).length;
            const urban = bldNear >= 8 || terrainNear(['commercial','retail'], 130);
            const rural = bldNear <= 3 && !urban;
            const downtown = richAreaAt(pt[0], pt[1]);
            const beach = terrainNear(['beach','sand'], 170) || poiNear([marinaRef.current], 170);
            const park = terrainNear(['park','pitch','playground','grass'], 150);
            const farm = terrainNear(['farmland'], 190) || poiNear([farmRef.current], 190);
            // weighted pool: [base kind (male), weight]; female = +1
            const pool: [number, number][] = [];
            const add = (kind: number, w: number) => { if (w > 0) pool.push([kind, w]); };
            if (inBox(-35, 37, -18, 52) && !(lat > 35 && lng > -11)) { add(106, 10); add(108, 1); add(112, 1); } // Africa
            else if (inBox(36, 44, -10, 4)) { add(110, 10); add(108, 4); add(106, 1); add(112, 1); } // Spain/Portugal
            else if (inBox(36, 71, -11, 45)) { add(108, 10); add(106, 2); add(112, 2); add(110, 2); } // Europe
            else if (inBox(-11, 54, 60, 146)) { add(112, 10); add(108, 1); add(106, 1); } // Asia
            else if (inBox(-56, 33, -118, -34)) { add(110, 10); add(108, 2); add(106, 3); add(112, 1); } // Mexico/Central/South America + Caribbean
            else if (inBox(-50, -10, 112, 180)) { add(108, 8); add(112, 3); add(106, 1); add(110, 1); } // Australia/NZ
            else if (inBox(15, 72, -170, -52)) { // North America
              add(106, 4); add(108, 5); add(112, 2);
              add(110, (lat < 37 && lng > -125 && lng < -103) || (lat < 31 && lng > -88) ? 6 : 3); // Southwest/Florida heavier Hispanic
            } else { add(108, 3); add(112, 3); add(106, 2); add(110, 1); }
            if (downtown || poiNear([bankRef.current, hotelRef.current, courtRef.current, mallRef.current], 140) || terrainNear(['commercial','retail'], 120)) add(116, 6); // business
            if (urban || poiNear([barRef.current, clubRef.current, dollarRef.current], 140)) add(118, 5); // street
            if (beach) add(120, 12); // beach 1-4 (120 + pick%4 below)
            if (park || beach || poiNear([collegeRef.current], 170)) add(124, 4); // hippie
            if (farm) add(128, 12); else if (rural) add(128, 3); // farmer
            if (rural && (inBox(30, 40.5, -92, -75) || poiNear([trailerRef.current, farmRef.current], 220))) add(126, 7); // hillbilly: Appalachia/South rural, trailer/farm country
            else if (rural) add(126, 2);
            if (park || beach || terrainNear(['residential'], 130)) add(130, 4); // jogger
            if (downtown || poiNear([hotelRef.current, busRef.current, busStopRef.current, subwayRef.current, airportRef.current, marinaRef.current, collegeRef.current], 170)) add(132, 4); // backpacker
            // v482 military in their proper areas, worldwide: the map's military
            // land is unnamed, so branch is picked by what the base sits by --
            // Army/Special/MP/Officer at military land (army bases), Marines
            // heavy at coastal military land + ports, Navy at ports/coastal
            // bases, Air Force at airports/air bases, Coast Guard at
            // ports/coast/lighthouses. Inland bases get no Navy/Coast Guard.
            const milBase = poiNear([militaryRef.current], 300);
            const port = poiNear([marinaRef.current], 300);
            const airfield = poiNear([airportRef.current], 300);
            const coast = port || poiNear([lightRef.current], 350) || terrainNear(['beach','sand','water'], 350);
            if (milBase) {
              add(134, 44); // army -- army bases
              add(136, coast ? 44 : 12); // marine -- coastal marine bases heavy, inland few
              if (coast) add(138, 36); // navy -- only coastal/naval bases
              add(140, airfield ? 44 : 12); // air force -- air bases heavy
              if (coast) add(142, 30); // coast guard -- only coastal stations
              add(144, 16); add(146, 22); add(148, 12); // special forces + MP + officer at bases
            }
            if (port) { add(138, 44); add(142, 44); add(136, 18); } // navy + coast guard at ports, marines near ports
            if (airfield) { add(140, 44); add(148, 6); } // air force at airports
            if (poiNear([lightRef.current], 350)) { add(142, 36); add(138, 12); } // coast guard at lighthouses/coast
            const total = pool.reduce((a, [, w]) => a + w, 0);
            civPickCount++;
            let roll = ((civPickCount * 2654435761) % 1000) / 1000 * total;
            for (const [kind, w] of pool) {
              roll -= w;
              if (roll < 0) return kind === 120 ? 120 + (civPickCount % 4) : kind + (civPickCount % 2);
            }
            return 106 + (civPickCount % 2);
          };
          // spawn / recycle around the player, spread apart
          const personalities = ['friendly','shy','busy','lazy','curious','friendly','busy','shy','lazy','friendly','curious','busy'];
          const wantPeople = 50;
          if (people.filter((q) => q.act !== 'driverSit' && q.act !== 'passengerSit').length < wantPeople && walkPoints.length && nowMs - peopleSpawnRef.current > 1500) {
            peopleSpawnRef.current = nowMs;
            for (let tries = 0; tries < 80 && people.filter((q) => q.act !== 'driverSit' && q.act !== 'passengerSit').length < wantPeople; tries++) {
              const pt = walkPoints[(tries * 41 + Math.floor(nowMs / 700)) % walkPoints.length];
              const dHero = Math.hypot(pt[0] - hero.x, pt[1] - hero.y);
              if (dHero < 18 || dHero > 190) continue;
              // v493: people used to spawn 18m away, right on screen.
              // Spawn off-screen only (first fill at load excepted).
              if (people.length >= 6 && Math.abs(pt[0] - cx) <= w / 2 / pxPerM + 8 && Math.abs(pt[1] - cy) <= h / 2 / pxPerM + 8) continue;
              if (people.some((q) => Math.hypot(q.x - pt[0], q.y - pt[1]) < 16)) continue;
              const officer = people.filter((q) => q.officer).length < 20 && people.length % 5 < 2
                && !people.some((q) => q.officer && Math.hypot(q.x - pt[0], q.y - pt[1]) < 55);
              // 1 dealer per 5-block radius (~400m), spread far apart
              const dealer = !officer && people.filter((q) => q.dealer).length < 6
                && !people.some((q) => q.dealer && Math.hypot(q.x - pt[0], q.y - pt[1]) < 400);
              const nearClubBar = [...barRef.current, ...clubRef.current].some((b) => Math.hypot(b.x - pt[0], b.y - pt[1]) < 70);
              // RICH v252 (his approved rich1/rich2/rich3 designs,
              // kinds 103-105, told by their clothes only -- NO $
              // marker): downtowns and rich neighborhoods ONLY
              // (richAreaAt above). Max 6 around the player.
              const richCount = people.filter((q) => q.rich).length;
              const rich = !officer && !dealer && richCount < 6 && richAreaAt(pt[0], pt[1])
                && !people.some((q) => q.rich && Math.hypot(q.x - pt[0], q.y - pt[1]) < 35);
              // near a club/bar the prostitute gets the slot before a bum,
              // so bums filling up first don't block her from spawning there
              const pro = !officer && !dealer && !rich && nearClubBar && people.filter((q) => q.pro).length < 4;
              const bum = !officer && !dealer && !rich && !pro && people.filter((q) => q.bum).length < 6;
              const kind = officer ? 0 : dealer ? 13 + (people.filter((q) => q.dealer).length % 2) : rich ? [103, 104, 105, 114, 115][richCount % 5] : bum ? 15 + (people.filter((q) => q.bum).length % 4) : pro ? 19 + (people.filter((q) => q.pro).length % 4) : civKindAt(pt);
              const personality = officer || rich || kind === 116 || kind === 117 || kind === 130 || kind === 131 || kind >= 134 && kind <= 143 ? 'busy' : kind === 124 || kind === 125 || kind === 126 || kind === 127 ? 'lazy' : kind === 132 || kind === 133 ? 'curious' : personalities[(kind + 12) % 12];
              const speed = bum ? 0.7 : kind === 130 || kind === 131 ? 3.4 : rich ? 1.6 : kind === 132 || kind === 133 ? 1.9 : personality === 'busy' ? 2.1 : personality === 'shy' ? 1.8 : personality === 'lazy' ? 0.85 : personality === 'curious' ? 1.25 : 1.45;
              const target = (rich ? pickRichPoint(pt[0], pt[1]) : pickPoint(pt[0], pt[1])) || pt;
              // prostitute's home is her club/bar corner: she stays around
              // there instead of wandering off across town like a civilian
              people.push({ x: pt[0], y: pt[1], tx: dealer || pro ? pt[0] : target[0], ty: dealer || pro ? pt[1] : target[1], kind, officer, dealer, bum, pro, rich, homeX: pro || rich ? pt[0] : undefined, homeY: pro || rich ? pt[1] : undefined, paceDir: 1, personality, speed, health: 100, dead: false, act: 'walk', actUntil: 0, angle: 0 });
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
                if (Math.abs(pt[0] - cx) <= w / 2 / pxPerM + 8 && Math.abs(pt[1] - cy) <= h / 2 / pxPerM + 8) continue; // v493 off-screen only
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
          // is BLOODS (his correction).
          // v230 (his word): not just the 3 types -- at least 5-8
          // gang MEMBERS from each set in the game at a time AROUND
          // THE PLAYER when the player is in their area. Set size 8,
          // spawned spread on sidewalks 11-42m around the player
          // (still inside the territory), not bunched at the center.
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
            // Yakuza v227 (kinds 37-39, his 3 suit designs):
            // Japan territories -- Tokyo, Osaka, Kobe, Nagoya,
            // Fukuoka, Sapporo, Hiroshima. One gang per
            // neighborhood; no rival gang territories in Japan.
            { name: 'Kabukicho, Tokyo', gang: 'yakuza', lat: 35.69380, lng: 139.70340 },
            { name: 'Roppongi, Tokyo', gang: 'yakuza', lat: 35.66280, lng: 139.73140 },
            { name: 'Ikebukuro, Tokyo', gang: 'yakuza', lat: 35.72950, lng: 139.71090 },
            { name: 'Namba, Osaka', gang: 'yakuza', lat: 34.66270, lng: 135.50130 },
            { name: 'Kobe', gang: 'yakuza', lat: 34.69010, lng: 135.19550 },
            { name: 'Sakae, Nagoya', gang: 'yakuza', lat: 35.16750, lng: 136.90860 },
            { name: 'Nakasu, Fukuoka', gang: 'yakuza', lat: 33.59350, lng: 130.40580 },
            { name: 'Susukino, Sapporo', gang: 'yakuza', lat: 43.05560, lng: 141.35360 },
            { name: 'Hiroshima', gang: 'yakuza', lat: 34.39550, lng: 132.45590 },
            // Triads v228 (kinds 40-42, his 3 tang-jacket designs):
            // Hong Kong territories. One gang per neighborhood;
            // no rival gang territories in Hong Kong.
            { name: 'Mong Kok, Hong Kong', gang: 'triad', lat: 22.31930, lng: 114.16940 },
            { name: 'Tsim Sha Tsui, Hong Kong', gang: 'triad', lat: 22.29880, lng: 114.17220 },
            { name: 'Wan Chai, Hong Kong', gang: 'triad', lat: 22.27700, lng: 114.17300 },
            { name: 'Causeway Bay, Hong Kong', gang: 'triad', lat: 22.28000, lng: 114.18500 },
            { name: 'Sham Shui Po, Hong Kong', gang: 'triad', lat: 22.33000, lng: 114.16200 },
            { name: 'Kwun Tong, Hong Kong', gang: 'triad', lat: 22.31300, lng: 114.22600 },
            { name: 'Tsuen Wan, Hong Kong', gang: 'triad', lat: 22.37100, lng: 114.11400 },
            { name: 'Yuen Long, Hong Kong', gang: 'triad', lat: 22.44400, lng: 114.02200 },
            { name: 'Tai Po, Hong Kong', gang: 'triad', lat: 22.45100, lng: 114.16400 },
            // Cartel v229 (kinds 43-45, his 3 designs): Mexico
            // territories. One gang per neighborhood; no rival
            // gang territories in Mexico.
            { name: 'Culiacan, Mexico', gang: 'cartel', lat: 24.80910, lng: -107.39400 },
            { name: 'Guadalajara, Mexico', gang: 'cartel', lat: 20.67670, lng: -103.34750 },
            { name: 'Tijuana, Mexico', gang: 'cartel', lat: 32.52250, lng: -117.02800 },
            { name: 'Ciudad Juarez, Mexico', gang: 'cartel', lat: 31.73940, lng: -106.48690 },
            { name: 'Monterrey, Mexico', gang: 'cartel', lat: 25.67200, lng: -100.30900 },
            { name: 'Reynosa, Mexico', gang: 'cartel', lat: 26.09210, lng: -98.27790 },
            { name: 'Morelia, Mexico', gang: 'cartel', lat: 19.70600, lng: -101.19500 },
            { name: 'Acapulco, Mexico', gang: 'cartel', lat: 16.86340, lng: -99.89010 },
            { name: 'Cancun, Mexico', gang: 'cartel', lat: 21.16190, lng: -86.85150 },
            // Mafia v231 (kinds 46-48, his 3 designs, Mafia 2
            // grey-suit redo): Italy territories -- Palermo/Catania
            // Sicily, Naples/Salerno, Reggio Calabria, Bari, Rome,
            // Milan, Turin. One gang per neighborhood; no rival
            // gang territories in Italy.
            { name: 'Palermo, Sicily', gang: 'mafia', lat: 38.11570, lng: 13.36150 },
            { name: 'Catania, Sicily', gang: 'mafia', lat: 37.50790, lng: 15.08300 },
            { name: 'Naples, Italy', gang: 'mafia', lat: 40.85180, lng: 14.26810 },
            { name: 'Salerno, Italy', gang: 'mafia', lat: 40.68240, lng: 14.76810 },
            { name: 'Reggio Calabria, Italy', gang: 'mafia', lat: 38.11130, lng: 15.66130 },
            { name: 'Bari, Italy', gang: 'mafia', lat: 41.11710, lng: 16.87190 },
            { name: 'Rome, Italy', gang: 'mafia', lat: 41.90280, lng: 12.49640 },
            { name: 'Milan, Italy', gang: 'mafia', lat: 45.46420, lng: 9.19000 },
            { name: 'Turin, Italy', gang: 'mafia', lat: 45.07030, lng: 7.68690 },
            // PCC v232 (kinds 49-51, his 3 designs): Brazil
            // territories -- Sao Paulo hoods (Capao Redondo,
            // Itaquera, Sao Mateus), Guarulhos, Osasco, Santos,
            // Campinas, Curitiba, Londrina. One gang per
            // neighborhood; no rival gang territories in Brazil.
            { name: 'Capao Redondo, Sao Paulo', gang: 'pcc', lat: -23.66230, lng: -46.77910 },
            { name: 'Itaquera, Sao Paulo', gang: 'pcc', lat: -23.54190, lng: -46.45690 },
            { name: 'Sao Mateus, Sao Paulo', gang: 'pcc', lat: -23.59590, lng: -46.47920 },
            { name: 'Guarulhos, Brazil', gang: 'pcc', lat: -23.45380, lng: -46.53330 },
            { name: 'Osasco, Brazil', gang: 'pcc', lat: -23.53290, lng: -46.79180 },
            { name: 'Santos, Brazil', gang: 'pcc', lat: -23.96180, lng: -46.33220 },
            { name: 'Campinas, Brazil', gang: 'pcc', lat: -22.90990, lng: -47.06260 },
            { name: 'Curitiba, Brazil', gang: 'pcc', lat: -25.42840, lng: -49.27330 },
            { name: 'Londrina, Brazil', gang: 'pcc', lat: -23.30450, lng: -51.16960 },
            // Comando Vermelho v234 (kinds 52-54, red designs he
            // approved): Rio de Janeiro territories, separate from
            // PCC Sao Paulo (~360km) -- one gang per neighborhood,
            // rivals PCC/CV never share a hood.
            { name: 'Complexo do Alemao, Rio', gang: 'comando', lat: -22.85900, lng: -43.27600 },
            { name: 'Rocinha, Rio', gang: 'comando', lat: -22.98800, lng: -43.24800 },
            { name: 'Mare, Rio', gang: 'comando', lat: -22.85600, lng: -43.24200 },
            { name: 'Jacarezinho, Rio', gang: 'comando', lat: -22.88800, lng: -43.26100 },
            { name: 'Manguinhos, Rio', gang: 'comando', lat: -22.87700, lng: -43.24700 },
            { name: 'Penha, Rio', gang: 'comando', lat: -22.84500, lng: -43.28400 },
            { name: 'Cidade de Deus, Rio', gang: 'comando', lat: -22.94900, lng: -43.36300 },
            { name: 'Vila Cruzeiro, Rio', gang: 'comando', lat: -22.83800, lng: -43.27300 },
            { name: 'Santa Marta, Rio', gang: 'comando', lat: -22.94500, lng: -43.19100 },
            // Numbers v235 (kinds 55-57, his 3 designs): South
            // Africa territories -- Cape Town Cape Flats hoods.
            // One gang per neighborhood; no rival gang territories
            // in South Africa yet (Hard Livings next, separate hoods).
            { name: 'Khayelitsha, Cape Town', gang: 'numbers', lat: -34.03900, lng: 18.67300 },
            { name: 'Mitchells Plain, Cape Town', gang: 'numbers', lat: -34.04900, lng: 18.62300 },
            { name: 'Delft, Cape Town', gang: 'numbers', lat: -33.96500, lng: 18.64200 },
            { name: 'Elsies River, Cape Town', gang: 'numbers', lat: -33.93200, lng: 18.58900 },
            { name: 'Bishop Lavis, Cape Town', gang: 'numbers', lat: -33.94800, lng: 18.57400 },
            { name: 'Bonteheuwel, Cape Town', gang: 'numbers', lat: -33.96200, lng: 18.55200 },
            { name: 'Hanover Park, Cape Town', gang: 'numbers', lat: -33.98800, lng: 18.52700 },
            { name: 'Gugulethu, Cape Town', gang: 'numbers', lat: -33.98400, lng: 18.56800 },
            { name: 'Nyanga, Cape Town', gang: 'numbers', lat: -33.99400, lng: 18.58900 },
            // Hard Livings v236 (kinds 58-60, his 3 designs):
            // South Africa territories -- Manenberg side, Cape
            // Town, separate hoods from Numbers (rival guard).
            { name: 'Manenberg, Cape Town', gang: 'hardlivings', lat: -33.98760, lng: 18.55560 },
            { name: 'Heideveld, Cape Town', gang: 'hardlivings', lat: -33.96790, lng: 18.53500 },
            { name: 'Athlone, Cape Town', gang: 'hardlivings', lat: -33.96160, lng: 18.50530 },
            { name: 'Ottery, Cape Town', gang: 'hardlivings', lat: -34.01690, lng: 18.50780 },
            { name: 'Grassy Park, Cape Town', gang: 'hardlivings', lat: -34.04690, lng: 18.49810 },
            { name: 'Lavender Hill, Cape Town', gang: 'hardlivings', lat: -34.06440, lng: 18.49530 },
            { name: 'Retreat, Cape Town', gang: 'hardlivings', lat: -34.05170, lng: 18.47280 },
            { name: 'Steenberg, Cape Town', gang: 'hardlivings', lat: -34.07580, lng: 18.46330 },
            { name: 'Wynberg, Cape Town', gang: 'hardlivings', lat: -34.00220, lng: 18.46890 },
            // Mungiki v237 (kinds 61-63, his 3 designs):
            // Kenya territories -- Nairobi + Central Kenya,
            // one gang per neighborhood (rival guard).
            { name: 'Mathare, Nairobi', gang: 'mungiki', lat: -1.25900, lng: 36.85800 },
            { name: 'Kayole, Nairobi', gang: 'mungiki', lat: -1.27200, lng: 36.90200 },
            { name: 'Ruiru, Kiambu', gang: 'mungiki', lat: -1.14500, lng: 36.96100 },
            { name: 'Thika, Kiambu', gang: 'mungiki', lat: -1.03300, lng: 37.06900 },
            { name: 'Muranga, Muranga', gang: 'mungiki', lat: -0.71700, lng: 37.15200 },
            { name: 'Nyeri, Nyeri', gang: 'mungiki', lat: -0.43700, lng: 36.95800 },
            { name: 'Karatina, Nyeri', gang: 'mungiki', lat: -0.48700, lng: 37.12700 },
            { name: 'Nakuru, Nakuru', gang: 'mungiki', lat: -0.30300, lng: 36.08000 },
            { name: 'Naivasha, Nakuru', gang: 'mungiki', lat: -0.76600, lng: 36.43100 },
            // Black Axe v238 (kinds 64-66, his 3 designs):
            // Nigeria territories -- Benin City/Edo home turf,
            // Delta, Asaba/Onitsha, Awka, Enugu. One gang per
            // neighborhood; Lagos/Ibadan side left free for
            // Aiye next (rival guard).
            { name: 'Benin City, Edo', gang: 'blackaxe', lat: 6.33500, lng: 5.60300 },
            { name: 'Auchi, Edo', gang: 'blackaxe', lat: 7.07000, lng: 6.27000 },
            { name: 'Ekpoma, Edo', gang: 'blackaxe', lat: 6.75000, lng: 6.14000 },
            { name: 'Warri, Delta', gang: 'blackaxe', lat: 5.51600, lng: 5.75000 },
            { name: 'Sapele, Delta', gang: 'blackaxe', lat: 5.89000, lng: 5.68000 },
            { name: 'Asaba, Delta', gang: 'blackaxe', lat: 6.20000, lng: 6.73000 },
            { name: 'Onitsha, Anambra', gang: 'blackaxe', lat: 6.14000, lng: 6.79000 },
            { name: 'Awka, Anambra', gang: 'blackaxe', lat: 6.21000, lng: 7.07000 },
            { name: 'Enugu, Enugu', gang: 'blackaxe', lat: 6.44000, lng: 7.49000 },
            // Aiye v239 (kinds 67-69, his 3 blue/white eagle
            // designs): Nigeria territories -- Lagos hoods +
            // Ibadan/Abeokuta/Osogbo/Akure side, separate from
            // Black Axe Benin/Delta/southeast (100km+ away).
            // One gang per neighborhood (rival guard).
            { name: 'Mushin, Lagos', gang: 'aiye', lat: 6.52700, lng: 3.35900 },
            { name: 'Ajegunle, Lagos', gang: 'aiye', lat: 6.44800, lng: 3.33300 },
            { name: 'Agege, Lagos', gang: 'aiye', lat: 6.61900, lng: 3.32100 },
            { name: 'Ikorodu, Lagos', gang: 'aiye', lat: 6.61900, lng: 3.51000 },
            { name: 'Ibadan, Oyo', gang: 'aiye', lat: 7.37700, lng: 3.94700 },
            { name: 'Abeokuta, Ogun', gang: 'aiye', lat: 7.14700, lng: 3.36100 },
            { name: 'Osogbo, Osun', gang: 'aiye', lat: 7.78200, lng: 4.54100 },
            { name: 'Ogbomosho, Oyo', gang: 'aiye', lat: 8.13300, lng: 4.25800 },
            { name: 'Akure, Ondo', gang: 'aiye', lat: 7.25700, lng: 5.20500 },
            // Mongrel Mob v240 (kinds 70-72, his 3 red/black
            // bulldog designs): New Zealand territories --
            // Hastings home turf + Napier/Gisborne/Whanganui/
            // Palmerston North/Rotorua/Hamilton/Porirua/
            // Invercargill. One gang per neighborhood; no rival
            // gang territories in NZ yet (rival guard).
            { name: 'Hastings, Hawkes Bay', gang: 'mongrelmob', lat: -39.63960, lng: 176.85190 },
            { name: 'Napier, Hawkes Bay', gang: 'mongrelmob', lat: -39.49280, lng: 176.91200 },
            { name: 'Gisborne, Gisborne', gang: 'mongrelmob', lat: -38.66230, lng: 178.01760 },
            { name: 'Whanganui, Manawatu', gang: 'mongrelmob', lat: -39.93010, lng: 175.04790 },
            { name: 'Palmerston North, Manawatu', gang: 'mongrelmob', lat: -40.35230, lng: 175.60820 },
            { name: 'Rotorua, Bay of Plenty', gang: 'mongrelmob', lat: -38.13680, lng: 176.24970 },
            { name: 'Hamilton, Waikato', gang: 'mongrelmob', lat: -37.78700, lng: 175.27930 },
            { name: 'Porirua, Wellington', gang: 'mongrelmob', lat: -41.12400, lng: 174.84000 },
            { name: 'Invercargill, Southland', gang: 'mongrelmob', lat: -46.41320, lng: 168.35380 },
            // Black Power v241 (kinds 73-75, his 3 blue/black
            // fist designs): New Zealand territories -- South
            // Auckland + Glen Innes, Wellington Hutt side,
            // Whangarei, Tauranga, Aranui Christchurch.
            // Separate hoods from Mongrel Mob (nearest center
            // Lower Hutt ~11km from Porirua); one gang per
            // neighborhood (rival guard).
            { name: 'Otara, Auckland', gang: 'blackpower', lat: -36.96800, lng: 174.87900 },
            { name: 'Mangere, Auckland', gang: 'blackpower', lat: -36.96700, lng: 174.78500 },
            { name: 'Papatoetoe, Auckland', gang: 'blackpower', lat: -36.97700, lng: 174.85400 },
            { name: 'Glen Innes, Auckland', gang: 'blackpower', lat: -36.87800, lng: 174.85500 },
            { name: 'Wainuiomata, Wellington', gang: 'blackpower', lat: -41.26000, lng: 174.94700 },
            { name: 'Lower Hutt, Wellington', gang: 'blackpower', lat: -41.20900, lng: 174.90800 },
            { name: 'Whangarei, Northland', gang: 'blackpower', lat: -35.72500, lng: 174.32300 },
            { name: 'Tauranga, Bay of Plenty', gang: 'blackpower', lat: -37.68700, lng: 176.16500 },
            { name: 'Aranui, Christchurch', gang: 'blackpower', lat: -43.51700, lng: 172.71100 },
            // Comanchero v242 (kinds 76-78, his 3 black/gold
            // condor biker designs): Australia territories --
            // western Sydney home turf + Newcastle/Wollongong/
            // Canberra. One gang per neighborhood; no rival
            // gang territories in Australia yet (rival guard).
            { name: 'Bankstown, Sydney', gang: 'comanchero', lat: -33.91700, lng: 151.03500 },
            { name: 'Fairfield, Sydney', gang: 'comanchero', lat: -33.87200, lng: 150.95500 },
            { name: 'Auburn, Sydney', gang: 'comanchero', lat: -33.84900, lng: 151.03300 },
            { name: 'Parramatta, Sydney', gang: 'comanchero', lat: -33.81500, lng: 151.00100 },
            { name: 'Blacktown, Sydney', gang: 'comanchero', lat: -33.76800, lng: 150.90600 },
            { name: 'Liverpool, Sydney', gang: 'comanchero', lat: -33.92000, lng: 150.92300 },
            { name: 'Newcastle, NSW', gang: 'comanchero', lat: -32.92700, lng: 151.78100 },
            { name: 'Wollongong, NSW', gang: 'comanchero', lat: -34.42400, lng: 150.89300 },
            { name: 'Canberra, ACT', gang: 'comanchero', lat: -35.28100, lng: 149.13000 },
            // Hells Angels v243 (kinds 79-81, his 3 red/black
            // winged-skull biker designs): US territories --
            // Oakland home turf + West chapters. Separate
            // neighborhoods from every rival territory (none
            // in these cities; rival guard).
            { name: 'Oakland, CA', gang: 'hellsangels', lat: 37.80440, lng: -122.27120 },
            { name: 'San Jose, CA', gang: 'hellsangels', lat: 37.33870, lng: -121.88530 },
            { name: 'Fresno, CA', gang: 'hellsangels', lat: 36.73780, lng: -119.78710 },
            { name: 'Sacramento, CA', gang: 'hellsangels', lat: 38.58160, lng: -121.49440 },
            { name: 'Mesa, AZ', gang: 'hellsangels', lat: 33.41520, lng: -111.83150 },
            { name: 'Las Vegas, NV', gang: 'hellsangels', lat: 36.16990, lng: -115.13980 },
            { name: 'Denver, CO', gang: 'hellsangels', lat: 39.73920, lng: -104.99030 },
            { name: 'Seattle, WA', gang: 'hellsangels', lat: 47.60620, lng: -122.33210 },
            { name: 'Portland, OR', gang: 'hellsangels', lat: 45.51520, lng: -122.67840 },
            // Outlaws v244 (kinds 82-84, his 3 black/white
            // skull-pistons biker designs): Midwest/East
            // territories, separate neighborhoods from Hells
            // Angels West and every rival territory.
            { name: 'Detroit, MI', gang: 'outlaws', lat: 42.33140, lng: -83.04580 },
            { name: 'Milwaukee, WI', gang: 'outlaws', lat: 43.03890, lng: -87.90650 },
            { name: 'Indianapolis, IN', gang: 'outlaws', lat: 39.76840, lng: -86.15810 },
            { name: 'Cleveland, OH', gang: 'outlaws', lat: 41.49930, lng: -81.69440 },
            { name: 'Columbus, OH', gang: 'outlaws', lat: 39.96120, lng: -82.99880 },
            { name: 'Pittsburgh, PA', gang: 'outlaws', lat: 40.44060, lng: -79.99590 },
            { name: 'Louisville, KY', gang: 'outlaws', lat: 38.25270, lng: -85.75850 },
            { name: 'Nashville, TN', gang: 'outlaws', lat: 36.16270, lng: -86.78160 },
            { name: 'Atlanta, GA', gang: 'outlaws', lat: 33.74900, lng: -84.38800 },
            // Bandidos v245 (kinds 85-87, his 3 red/gold
            // sombrero-man biker designs): Texas home turf,
            // separate neighborhoods from Hells Angels West,
            // Outlaws Midwest/East, Cartel Mexico, every rival.
            { name: 'San Antonio, TX', gang: 'bandidos', lat: 29.42410, lng: -98.49360 },
            { name: 'Houston, TX', gang: 'bandidos', lat: 29.76040, lng: -95.36980 },
            { name: 'Dallas, TX', gang: 'bandidos', lat: 32.77670, lng: -96.79700 },
            { name: 'Austin, TX', gang: 'bandidos', lat: 30.26720, lng: -97.74310 },
            { name: 'Corpus Christi, TX', gang: 'bandidos', lat: 27.80060, lng: -97.39640 },
            { name: 'Lubbock, TX', gang: 'bandidos', lat: 33.57790, lng: -101.85520 },
            { name: 'Amarillo, TX', gang: 'bandidos', lat: 35.19820, lng: -101.83130 },
            { name: 'Oklahoma City, OK', gang: 'bandidos', lat: 35.46760, lng: -97.51640 },
            { name: 'Albuquerque, NM', gang: 'bandidos', lat: 35.08440, lng: -106.65040 },
            // Mongols v246 (kinds 88-90, his 3 black/white/grey
            // khan-head biker designs): California territories --
            // Montebello home turf + SoCal/Central/North chapters.
            // Separate neighborhoods from Hells Angels CA
            // (Oakland/San Jose/Fresno/Sacramento) and LA
            // Bloods/Crips (nearest center Montebello ~16km from
            // Compton Crips); one gang per neighborhood.
            { name: 'Montebello, CA', gang: 'mongols', lat: 34.01170, lng: -118.11360 },
            { name: 'Pomona, CA', gang: 'mongols', lat: 34.05510, lng: -117.75000 },
            { name: 'Riverside, CA', gang: 'mongols', lat: 33.95330, lng: -117.39620 },
            { name: 'San Bernardino, CA', gang: 'mongols', lat: 34.10830, lng: -117.28980 },
            { name: 'Bakersfield, CA', gang: 'mongols', lat: 35.37330, lng: -119.01870 },
            { name: 'Modesto, CA', gang: 'mongols', lat: 37.63910, lng: -120.99690 },
            { name: 'Stockton, CA', gang: 'mongols', lat: 37.95770, lng: -121.29080 },
            { name: 'Santa Rosa, CA', gang: 'mongols', lat: 38.44040, lng: -122.71410 },
            { name: 'Salinas, CA', gang: 'mongols', lat: 36.67770, lng: -121.65550 },
            // Vagos v247 (kinds 91-93, his 3 green/black
            // devil-patch biker designs): SoCal desert + Arizona
            // territories, separate neighborhoods from Mongols
            // (Pomona/Riverside/San Bernardino), Hells Angels
            // (Mesa/Las Vegas), LA Bloods/Crips, Cartel Tijuana;
            // one gang per neighborhood.
            { name: 'Hemet, CA', gang: 'vagos', lat: 33.74750, lng: -116.97190 },
            { name: 'Victorville, CA', gang: 'vagos', lat: 34.53620, lng: -117.29120 },
            { name: 'Barstow, CA', gang: 'vagos', lat: 34.89580, lng: -117.01730 },
            { name: 'Lancaster, CA', gang: 'vagos', lat: 34.68680, lng: -118.15420 },
            { name: 'Indio, CA', gang: 'vagos', lat: 33.72060, lng: -116.21560 },
            { name: 'Yucca Valley, CA', gang: 'vagos', lat: 34.11420, lng: -116.43200 },
            { name: 'El Centro, CA', gang: 'vagos', lat: 32.79200, lng: -115.56310 },
            { name: 'Tucson, AZ', gang: 'vagos', lat: 32.22170, lng: -110.92650 },
            { name: 'Flagstaff, AZ', gang: 'vagos', lat: 35.19820, lng: -111.65130 },
            // Pagans v248 (kinds 94-96, his 3 red/white/blue
            // flame-patch biker designs): east coast territories
            // MD/PA/NJ/DE/VA/WV, separate neighborhoods from
            // Outlaws (Pittsburgh/Atlanta/Nashville/Louisville);
            // one gang per neighborhood.
            { name: 'Baltimore, MD', gang: 'pagans', lat: 39.29040, lng: -76.61220 },
            { name: 'Philadelphia, PA', gang: 'pagans', lat: 39.95260, lng: -75.16520 },
            { name: 'Harrisburg, PA', gang: 'pagans', lat: 40.27320, lng: -76.88670 },
            { name: 'Allentown, PA', gang: 'pagans', lat: 40.60230, lng: -75.47140 },
            { name: 'Newark, NJ', gang: 'pagans', lat: 40.73570, lng: -74.17240 },
            { name: 'Wilmington, DE', gang: 'pagans', lat: 39.73910, lng: -75.53980 },
            { name: 'Richmond, VA', gang: 'pagans', lat: 37.54070, lng: -77.43600 },
            { name: 'Roanoke, VA', gang: 'pagans', lat: 37.27100, lng: -79.94140 },
            { name: 'Charleston, WV', gang: 'pagans', lat: 38.34980, lng: -81.63260 },
            // Sons of Silence v249 (kinds 97-99, his 3 blue/white
            // eagle biker designs): Colorado home turf + Midwest,
            // separate neighborhoods from Hells Angels (Denver) and
            // Outlaws (Detroit/Milwaukee/Indianapolis); one gang
            // per neighborhood.
            { name: 'Colorado Springs, CO', gang: 'sonsofsilence', lat: 38.83390, lng: -104.82140 },
            { name: 'Pueblo, CO', gang: 'sonsofsilence', lat: 38.27190, lng: -104.60910 },
            { name: 'Fort Collins, CO', gang: 'sonsofsilence', lat: 40.58530, lng: -105.08440 },
            { name: 'Grand Junction, CO', gang: 'sonsofsilence', lat: 39.06390, lng: -108.55060 },
            { name: 'Cheyenne, WY', gang: 'sonsofsilence', lat: 41.14000, lng: -104.82020 },
            { name: 'Omaha, NE', gang: 'sonsofsilence', lat: 41.25650, lng: -95.93450 },
            { name: 'Des Moines, IA', gang: 'sonsofsilence', lat: 41.58680, lng: -93.62500 },
            { name: 'Wichita, KS', gang: 'sonsofsilence', lat: 37.68720, lng: -97.33010 },
            { name: 'Tulsa, OK', gang: 'sonsofsilence', lat: 36.15400, lng: -95.99280 },
            // Latin Disciples v250 (kinds 100-102, his 3 black/
            // sky-blue heart-with-horns designs): Chicago Folk
            // nation -- allied with Folk/GD and Latin Kings, never
            // fight them (gangAllied below). Separate Chicago
            // neighborhoods from every other gang (nearest other
            // center 1.7km+), one gang per neighborhood.
            { name: 'Little Village', gang: 'latindisciple', lat: 41.84400, lng: -87.71100 },
            { name: 'Brighton Park', gang: 'latindisciple', lat: 41.82400, lng: -87.69400 },
            { name: 'Back of the Yards', gang: 'latindisciple', lat: 41.81500, lng: -87.64800 },
            { name: 'Gage Park', gang: 'latindisciple', lat: 41.80100, lng: -87.68100 },
            { name: 'Archer Heights', gang: 'latindisciple', lat: 41.81300, lng: -87.70800 },
            { name: 'Hermosa', gang: 'latindisciple', lat: 41.91900, lng: -87.73100 },
            { name: 'Avondale', gang: 'latindisciple', lat: 41.93900, lng: -87.70800 },
            { name: 'South Chicago', gang: 'latindisciple', lat: 41.73700, lng: -87.55500 },
            { name: 'East Side', gang: 'latindisciple', lat: 41.69200, lng: -87.53500 },
          ];
          const GANG_SET_SIZE = 8; // members per set around the player (his 5-8)
          const GANG_AROUND_M = 52; // "around the player" radius
          if (nowMs - gangCheckRef.current > 400) { gangCheckRef.current = nowMs; // v339 spawn/recycle check 2.5x/sec, not every frame
          for (const terr of GANG_TERRITORIES) {
            const cx = (terr.lng - originRef.current.lng) * 111320 * Math.cos(originRef.current.lat * Math.PI / 180);
            const cy = (terr.lat - originRef.current.lat) * 110540;
            if (Math.hypot(cx - hero.x, cy - hero.y) > 330) continue;
            if (!walkPoints.length) continue;
            // rival gang already here = do not spawn (never same hood)
            if (people.some((q) => q.gang && q.gang !== terr.gang && Math.hypot(q.x - cx, q.y - cy) < 500)) continue;
            // Spread point around the PLAYER: slot takes its own
            // compass sector + ring radius, nearest sidewalk/walk
            // point to that spot, still inside the territory, not
            // on top of the player or anybody else. Relax in tiers
            // only if the tight ring has no walk point (sparse area).
            const terrSeed = [...terr.name].reduce((s, ch) => s + ch.charCodeAt(0), 0);
            const pickGangPoint = (slot: number): number[] | null => {
              const ang = (slot / GANG_SET_SIZE) * Math.PI * 2 + (terrSeed % 360) * Math.PI / 180;
              const ring = [16, 24, 32, 20, 28, 36, 18, 30][slot % GANG_SET_SIZE];
              const ix = hero.x + Math.cos(ang) * ring, iy = hero.y + Math.sin(ang) * ring;
              for (const [maxHero, minSep, maxCenter] of [[42, 7, 220], [55, 5, 330], [75, 3.5, 430]]) {
                let best: number[] | null = null; let bestScore = Infinity;
                for (const [px3, py3] of walkPoints) {
                  const dHero = Math.hypot(px3 - hero.x, py3 - hero.y);
                  if (dHero < 11 || dHero > maxHero) continue;
                  // v493: gang members used to pop/teleport in on
                  // screen in a 16-36m ring. Place them off-screen;
                  // they walk in from there.
                  if (Math.abs(px3 - hero.x) <= w / 2 / pxPerM + 6 && Math.abs(py3 - hero.y) <= h / 2 / pxPerM + 6) continue;
                  if (Math.hypot(px3 - cx, py3 - cy) > maxCenter) continue;
                  if (people.some((q) => !q.dead && Math.hypot(q.x - px3, q.y - py3) < minSep)) continue;
                  const score = Math.hypot(px3 - ix, py3 - iy);
                  if (score < bestScore) { bestScore = score; best = [px3, py3]; }
                }
                if (best) return best;
              }
              return null;
            };
            let mine = people.filter((q) => q.gang === terr.gang && q.territory === terr.name && !q.dead);
            let nearby = mine.filter((q) => Math.hypot(q.x - hero.x, q.y - hero.y) <= GANG_AROUND_M);
            // Set already out but the player moved across the area:
            // pull far peaceful members back in around the player
            // (off-screen recycle, never mid-fight/hostile) so the
            // full set is around him, not left at the old corner.
            for (const q of mine) {
              if (nearby.length >= GANG_SET_SIZE) break;
              if (Math.hypot(q.x - hero.x, q.y - hero.y) <= GANG_AROUND_M) continue;
              if (nowMs < (q.nextCrime || 0)) continue; // just placed: no bounce-recycle in sparse areas
              if (q.act !== 'walk' && q.act !== 'stand') continue;
              const pt = pickGangPoint(nearby.length);
              if (!pt) break;
              q.x = pt[0]; q.y = pt[1]; q.tx = pt[0]; q.ty = pt[1];
              q.homeX = pt[0]; q.homeY = pt[1]; q.route = undefined;
              q.act = 'stand'; q.actUntil = nowMs + 2500; q.nextCrime = nowMs + 20000;
              q.angle = Math.atan2(hero.y - q.y, hero.x - q.x);
              nearby.push(q);
            }
            mine = people.filter((q) => q.gang === terr.gang && q.territory === terr.name && !q.dead);
            for (let slot = mine.length; slot < GANG_SET_SIZE && nearby.length < GANG_SET_SIZE; slot++) {
              const pt = pickGangPoint(slot);
              if (!pt) break;
              const kind = (terr.gang === 'blood' || terr.gang === 'pstone' ? 25 : terr.gang === 'crip' ? 28 : terr.gang === 'vice' ? 34 : terr.gang === 'yakuza' ? 37 : terr.gang === 'triad' ? 40 : terr.gang === 'cartel' ? 43 : terr.gang === 'mafia' ? 46 : terr.gang === 'pcc' ? 49 : terr.gang === 'comando' ? 52 : terr.gang === 'numbers' ? 55 : terr.gang === 'hardlivings' ? 58 : terr.gang === 'mungiki' ? 61 : terr.gang === 'blackaxe' ? 64 : terr.gang === 'aiye' ? 67 : terr.gang === 'mongrelmob' ? 70 : terr.gang === 'blackpower' ? 73 : terr.gang === 'comanchero' ? 76 : terr.gang === 'hellsangels' ? 79 : terr.gang === 'outlaws' ? 82 : terr.gang === 'bandidos' ? 85 : terr.gang === 'mongols' ? 88 : terr.gang === 'vagos' ? 91 : terr.gang === 'pagans' ? 94 : terr.gang === 'sonsofsilence' ? 97 : terr.gang === 'latindisciple' ? 100 : 31 /* folk + latinking reuse Folk sheets */) + (slot % 3);
              const aggroUntil = gangAggroRef.current[terr.gang] || 0;
              const stillAggro = aggroUntil > nowMs;
              const member: Person = { x: pt[0], y: pt[1], tx: pt[0], ty: pt[1], kind, officer: false, gang: terr.gang, territory: terr.name, gangAggroUntil: stillAggro ? aggroUntil : undefined, gangLastSeen: stillAggro ? nowMs : undefined, homeX: pt[0], homeY: pt[1], paceDir: slot % 2 ? 1 : -1, gun: slot % 2 === 0 ? 1 : 2, personality: 'busy', speed: 1.5, health: 6, dead: false, act: stillAggro ? 'hostile' : 'stand', actUntil: stillAggro ? aggroUntil : nowMs + 2000 + slot * 400, nextCrime: nowMs + 20000, angle: Math.atan2(hero.y - pt[1], hero.x - pt[0]) };
              people.push(member);
              nearby.push(member);
            }
          }
          }
          for (let i = people.length - 1; i >= 0; i--) {
            if (!people[i].dead && people[i].act !== 'copChase' && people[i].act !== 'copReturn' && Math.hypot(people[i].x - hero.x, people[i].y - hero.y) > (people[i].criminal || people[i].gang ? 460 : 260)) {
              const gone = people[i] as Person;
              if (gone.act === 'driverSit' && gone.stealCar && gone.stealCar.driver === gone) gone.stealCar.driver = undefined;
              if (gone.act === 'passengerSit' && gone.stealCar) { if (gone.stealCar.passenger === gone) gone.stealCar.passenger = undefined; if (Array.isArray(gone.stealCar.occupants)) gone.stealCar.occupants = gone.stealCar.occupants.filter((o: any) => o !== gone); }
              if (gone.criminal && (gone.act === 'drive' || gone.act === 'enterCar' || gone.act === 'exitCar') && gone.stealCar) {
                const ci = copCarsRef.current.indexOf(gone.stealCar);
                if (ci >= 0) copCarsRef.current.splice(ci, 1);
                else gone.stealCar.stolen = false; // parked sedan/pickup stays in the world
              }
              people.splice(i, 1);
            }
          }
          // punch damage, once per punch
          if (weaponRef.current.slot === 0 && inputRef.current.punchAt && inputRef.current.punchAt !== lastPunchRef.current && !carRef.current.driving) {
            lastPunchRef.current = inputRef.current.punchAt;
            let hit: Person | null = null; let hitD = weaponRef.current.melee === 'chainsaw' ? 3.2 : weaponRef.current.melee === 'golf club' ? 3.2 : weaponRef.current.melee === 'nightstick' ? 2.9 : weaponRef.current.melee === 'crowbar' ? 3.0 : weaponRef.current.melee === 'bat' ? 2.9 : weaponRef.current.melee === 'machete' ? 2.9 : weaponRef.current.melee === 'knife' ? 2.5 : 2.1; // v485 touch only: punch/melee must touch the person, no far hits
            for (const q of people) {
              if (q.dead) continue;
              const d = Math.hypot(q.x - hero.x, q.y - hero.y);
              if (d < hitD) { hitD = d; hit = q; }
            }
            if (hit) { reportCrime('player', hero.x, hero.y, 'punch');
              // v489 SHARP melee cuts: knife/machete/chainsaw splash +
              // wound drip like a shot. Blunt (bat/crowbar/nightstick/
              // golf club) and fist: no blood.
              const sharpMelee = weaponRef.current.melee === 'knife' || weaponRef.current.melee === 'machete' || weaponRef.current.melee === 'chainsaw';
              hit.health -= weaponRef.current.melee === 'chainsaw' ? (hit.gang ? 8 : 140) : weaponRef.current.melee === 'golf club' ? (hit.gang ? 7 : 125) : weaponRef.current.melee === 'nightstick' ? (hit.gang ? 6 : 110) : weaponRef.current.melee === 'crowbar' ? (hit.gang ? 5 : 95) : weaponRef.current.melee === 'machete' ? (hit.gang ? 4 : 80) : weaponRef.current.melee === 'knife' ? (hit.gang ? 3 : 65) : weaponRef.current.melee === 'bat' ? (hit.gang ? 2 : 50) : (hit.gang ? 1 : 34); // chainsaw gang 8 others 140; golf club gang 7 others 125; nightstick 6/110; crowbar 5/95; machete 4/80; knife 3/65; bat 2/50; fist 1/34
              if (sharpMelee) {
                const wpB = weaponRef.current;
                const dirB = Math.atan2(hit.y - hero.y, hit.x - hero.x);
                const nB = weaponRef.current.melee === 'chainsaw' ? 26 : weaponRef.current.melee === 'machete' ? 18 : 13;
                for (let bi = 0; bi < nB; bi++) {
                  const aB = dirB + (Math.random() - 0.5) * 1.5;
                  const spB = 1.2 + Math.random() * 3.6;
                  wpB.blood.push({ x: hit.x, y: hit.y, vx: Math.cos(aB) * spB, vy: Math.sin(aB) * spB, z: 0.55 + Math.random() * 0.4, vz: 0.4 + Math.random() * 1.5, at: nowMs, seed: Math.random(), size: 0.11 + Math.random() * 0.14 });
                }
                if (wpB.blood.length > 300) wpB.blood.splice(0, wpB.blood.length - 300);
                if (hit.health > 0) { hit.bleedShotAt = nowMs; hit.nextDripAt = Math.min(hit.nextDripAt || nowMs + 300, nowMs + 300); }
                else hit.bleedShotAt = 0;
              }
              if (hit.health <= 0 && !hit.dead) { hit.dead = true; hit.act = 'dead'; hit.deadAt = nowMs; bumpStat('kills', 1, hit.gang); }
              // danger alert: nearby civilians flee, very close cower.
              // Gang hit (even a killing blow): his whole gang --
              // same gang only -- jumps the player.
              if (hit.gang) aggroGang(hit.gang);
              else if (!hit.dead && !hit.officer && !hit.rich && (hit.criminal || hit.personality === 'busy' || hit.personality === 'curious')) {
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
          perfMark('p_spawn');
          // WEAPONS v259: Flamethrower Slot 3 added (hold R2,
          // continuous flame cone, short range ~14m, sets people
          // and cars on fire, back-alley pickups). Pistol Slot 1 (weakest, slow single
          // shots, outside police stations + hospitals) and
          // Machine Gun Slot 2 (rapid-fire automatic, shreds
          // targets, blows up cars quickly, in crates across most
          // areas of the map). R2 = shoot exactly where he faces.
          // NO tracer line, NO target/auto-aim. Really fast bullets
          // (240 m/s) with his flame/smoke animation. Controls:
          // R2 punch/shoot, X run, Circle jump/brake, Square
          // reload (aim in car), R1 gas, L1 reverse; L1/R1 on foot
          // switch weapon. No ammo = back to fist.
          {
            const wp = weaponRef.current;
            // v505 ONLY DROPPED WEAPONS ARE FOUND (his rule
            // 2026-12-28: "Only weapons to be found is the weapons
            // that people drop that have weapons"). All ground
            // pickups removed: no pistol/MG crate/flamethrower/
            // rocket/shotgun/grenade/car-bomb/melee lying in the
            // world. Weapons come from people who have them
            // dropping theirs (cops pistol, gangs pistol/MG,
            // SWAT/military MG) or buying at the shop.
            if (wp.reloading && nowMs >= wp.reloadUntil) {
              if (wp.slot === 6) { const take = Math.min(4 - wp.grenadeMag, wp.grenadeAmmo); wp.grenadeMag += take; wp.grenadeAmmo -= take; }
              else if (wp.slot === 5) { const take = Math.min(6 - wp.shotgunMag, wp.shotgunAmmo); wp.shotgunMag += take; wp.shotgunAmmo -= take; }
              else if (wp.slot === 4) { if (wp.rocketMag <= 0 && wp.rocketAmmo > 0) { wp.rocketMag = 1; wp.rocketAmmo -= 1; } }
              else if (wp.slot === 3) { const take = Math.min(50 - wp.flameTank, wp.flameFuel); wp.flameTank += take; wp.flameFuel -= take; }
              else if (wp.slot === 2) { const take = Math.min(50 - wp.mgMag, wp.mgAmmo); wp.mgMag += take; wp.mgAmmo -= take; }
              else { const take = Math.min(12 - wp.mag, wp.pistolAmmo); wp.mag += take; wp.pistolAmmo -= take; }
              wp.reloading = false;
            }
            if (inputRef.current.reloadAt && inputRef.current.reloadAt !== (wp as any).lastReloadAt) { (wp as any).lastReloadAt = inputRef.current.reloadAt;
              if (!wp.reloading && ((wp.slot === 1 && wp.mag < 12 && wp.pistolAmmo > 0) || (wp.slot === 2 && wp.mgMag < 50 && wp.mgAmmo > 0) || (wp.slot === 3 && wp.flameTank < 50 && wp.flameFuel > 0) || (wp.slot === 4 && wp.rocketMag < 1 && wp.rocketAmmo > 0) || (wp.slot === 5 && wp.shotgunMag < 6 && wp.shotgunAmmo > 0) || (wp.slot === 6 && wp.grenadeMag < 4 && wp.grenadeAmmo > 0))) { const ms = wp.slot === 6 ? 1200 : wp.slot === 5 ? 1800 : wp.slot === 4 ? 1600 : wp.slot >= 2 ? 1400 : 900; wp.reloading = true; wp.reloadUntil = nowMs + ms; wp.msg = 'RELOADING'; wp.msgUntil = nowMs + ms; } }
            const fallbackSlot = () => wp.hasCarBomb && (wp.carBombAmmo > 0 || wp.carBombArmed) ? 7 : wp.hasGrenade && wp.grenadeAmmo + wp.grenadeMag > 0 ? 6 : wp.hasRocket && wp.rocketAmmo + wp.rocketMag > 0 ? 4 : wp.hasShotgun && wp.shotgunAmmo + wp.shotgunMag > 0 ? 5 : wp.hasMG && wp.mgAmmo + wp.mgMag > 0 ? 2 : wp.hasFlame && wp.flameFuel + wp.flameTank > 0 ? 3 : wp.hasPistol && wp.pistolAmmo + wp.mag > 0 ? 1 : 0;
            if (wp.slot === 1 && wp.mag <= 0 && wp.pistolAmmo <= 0 && !wp.reloading) { wp.slot = fallbackSlot(); wp.msg = 'OUT OF AMMO'; wp.msgUntil = nowMs + 2500; }
            if (wp.slot === 2 && wp.mgMag <= 0 && wp.mgAmmo <= 0 && !wp.reloading) { wp.slot = fallbackSlot(); wp.msg = 'OUT OF AMMO'; wp.msgUntil = nowMs + 2500; }
            if (wp.slot === 3 && wp.flameTank <= 0 && wp.flameFuel <= 0 && !wp.reloading) { wp.slot = fallbackSlot(); wp.msg = 'OUT OF FUEL'; wp.msgUntil = nowMs + 2500; }
            if (wp.slot === 4 && wp.rocketMag <= 0 && wp.rocketAmmo <= 0 && !wp.reloading) { wp.slot = fallbackSlot(); wp.msg = 'OUT OF ROCKETS'; wp.msgUntil = nowMs + 2500; }
            if (wp.slot === 5 && wp.shotgunMag <= 0 && wp.shotgunAmmo <= 0 && !wp.reloading) { wp.slot = fallbackSlot(); wp.msg = 'OUT OF SHELLS'; wp.msgUntil = nowMs + 2500; }
            if (wp.slot === 6 && wp.grenadeMag <= 0 && wp.grenadeAmmo <= 0 && !wp.reloading) { wp.slot = fallbackSlot(); wp.msg = 'OUT OF GRENADES'; wp.msgUntil = nowMs + 2500; }
            if (wp.slot === 7 && wp.carBombAmmo <= 0 && !wp.carBombArmed && !wp.reloading) { wp.slot = fallbackSlot(); wp.msg = 'OUT OF CAR BOMBS'; wp.msgUntil = nowMs + 2500; }
            // v269 player life: 100 hit points. Gang pistol bullet
            // -5, machine gun bullet -3 (bursts from a whole set
            // still drop him fast if he stands in the open).
            // 0 = WASTED, respawn at hospital + 3s protection.
            const damagePlayer = (dmg: number) => {
              const pl = playerRef.current;
              if (pl.deadUntil > nowMs || pl.protectUntil > nowMs || dmg <= 0) return 0;
              const absorbed = Math.min(pl.armor, dmg); pl.armor -= absorbed; dmg -= absorbed; // v274: body armor blocks damage first
              pl.hp = Math.max(0, pl.hp - dmg); pl.hitAt = nowMs;
              if (pl.hp <= 0) { pl.deadUntil = nowMs + 2500; wp.msg = 'WASTED'; wp.msgUntil = nowMs + 2500; }
              return dmg; // v487 hp damage actually taken (armor ate the rest)
            };
            // v487 BLOOD SPLASH: a shot that hits bursts blood out
            // of the body, mostly the way the bullet was travelling,
            // drops arc and land as ground stains. Then the wound
            // DRIPS (below) till the person heals or dies.
            const spawnBloodSplash = (x: number, y: number, dir: number, kind = 1) => {
              const n = kind === 5 ? 9 : 17; // shotgun pellet: smaller burst per pellet
              for (let i = 0; i < n; i++) {
                const back = i >= n - 4; // a few drops spray back out the entry
                const a = dir + (back ? Math.PI : 0) + (Math.random() - 0.5) * (back ? 1.5 : 1.15);
                const sp = (back ? 0.8 : 1.8) + Math.random() * (back ? 1.6 : 4.2);
                wp.blood.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, z: 0.55 + Math.random() * 0.35, vz: 0.6 + Math.random() * 1.7, at: nowMs, seed: Math.random(), size: 0.11 + Math.random() * 0.14 });
              }
              if (wp.blood.length > 300) wp.blood.splice(0, wp.blood.length - 300);
            };
            // bullet lands: damage + reactions, when the fast
            // bullet actually reaches what was in front of him.
            // v269: shooter set = a gang member fired it (at the
            // player, a rival, or an officer) -- reactions point
            // at the shooter, not the player.
            const applyBulletHit = (hitPerson: Person | null, hitCar: any, kind = 1, shooter?: Person, hitHero = false) => {
              if (hitHero) { // v487 player shot: splash + drip till healed/dead (armor stopping it all = no blood)
                if (damagePlayer(kind === 2 ? 3 : 5) > 0) {
                  spawnBloodSplash(hero.x, hero.y, shooter ? Math.atan2(hero.y - shooter.y, hero.x - shooter.x) : hero.angle, kind);
                  const pl2 = playerRef.current;
                  if (pl2.hp > 0) { pl2.bleedShotAt = nowMs; pl2.nextDripAt = Math.min(pl2.nextDripAt || nowMs + 300, nowMs + 300); }
                  else pl2.bleedShotAt = 0;
                }
                return;
              }
              if (hitPerson) {
                const hit = hitPerson;
                if (hit.dead) return;
                reportCrime(shooter || 'player', shooter ? shooter.x : hero.x, shooter ? shooter.y : hero.y, 'shooting');
                hit.health -= kind === 5 ? (hit.gang ? 1 : hit.officer ? 12 : (hit.dealer || hit.criminal) ? 15 : 20) : hit.gang ? 4 : hit.officer ? 40 : (hit.dealer || hit.criminal) ? 50 : 68; // gun shots: double hit points; shotgun pellet: 8 pellets up close kill a gang member (6 HP)
                // v487 blood splash on the hit, then the wound drips
                // till he heals or dies (dead: the blood pool takes over)
                spawnBloodSplash(hit.x, hit.y, Math.atan2(hit.y - (shooter ? shooter.y : hero.y), hit.x - (shooter ? shooter.x : hero.x)), kind);
                if (hit.health > 0) { hit.bleedShotAt = nowMs; hit.nextDripAt = Math.min(hit.nextDripAt || nowMs + 300, nowMs + 300); }
                if (hit.health <= 0 && !hit.dead) { hit.dead = true; hit.act = 'dead'; hit.deadAt = nowMs; hit.bleedShotAt = 0; if (!shooter) bumpStat('kills', 1, hit.gang); }
                const srcX = shooter ? shooter.x : hero.x, srcY = shooter ? shooter.y : hero.y;
                if (shooter) {
                  // gang bullet: rival/officer shoots back at the
                  // shooter, civilians run from the shooter
                  if (!hit.dead && hit !== shooter && (hit.gang || hit.officer) && hit.gang !== shooter.gang) { hit.act = 'fight'; hit.fightWith = shooter; hit.actUntil = nowMs + 999999999; }
                  else if (!hit.dead && !hit.gang && !hit.officer) { hit.act = 'flee'; hit.actUntil = nowMs + 4000; hit.tx = hit.x + (hit.x - srcX) * 3; hit.ty = hit.y + (hit.y - srcY) * 3; }
                } else if (hit.gang) aggroGang(hit.gang); // whole same gang jumps him
                else if (!hit.dead && hit.officer) { hit.act = 'hostile'; hit.actUntil = nowMs + 15000; }
                else if (!hit.dead && !hit.rich && (hit.criminal || hit.dealer || hit.personality === 'busy' || hit.personality === 'curious')) { hit.act = 'hostile'; hit.actUntil = nowMs + 8000; }
                for (const q of people) {
                  if (q.dead || q === hit || q.gang) continue;
                  const dd = Math.hypot(q.x - srcX, q.y - srcY);
                  if (q.officer) {
                    let da = Math.atan2(srcY - q.y, srcX - q.x) - q.angle;
                    while (da > Math.PI) da -= Math.PI * 2;
                    while (da < -Math.PI) da += Math.PI * 2;
                    if (dd < 12 || (dd < 50 && Math.abs(da) < Math.PI / 3)) {
                      if (shooter) { q.act = 'chase'; q.chaseUntil = nowMs + 30000; q.chaseTarget = shooter; q.tx = shooter.x; q.ty = shooter.y; }
                      else { q.act = 'hostile'; q.actUntil = nowMs + 15000; }
                    }
                  } else if (dd < 9) { q.act = 'cower'; q.actUntil = nowMs + 3000; }
                  else if (dd < 45) { q.act = 'flee'; q.actUntil = nowMs + 4000; q.tx = q.x + (q.x - srcX) * 3; q.ty = q.y + (q.y - srcY) * 3; }
                }
              } else if (hitCar) {
                if ((copCarsRef.current as any[]).includes(hitCar)) reportCrime(shooter || 'player', shooter ? shooter.x : hero.x, shooter ? shooter.y : hero.y, 'shoot-police');
                else if (!shooter) reportCrime('player', hero.x, hero.y, 'shooting');
                if (hitCar === carRef.current) {
                  if (!carFireRef.current.explodedAt) { // wreck stays wrecked
                    carFireRef.current.health -= kind === 5 ? 4 : kind === 2 ? 20 : 12; // double hit points; pistol weak on cars, machine gun blows them up quickly
                    if (carFireRef.current.health <= 0 && !carFireRef.current.onFire) { carFireRef.current.onFire = true; carFireRef.current.fireAt = nowMs; }
                  }
                } else if (!hitCar.explodedAt) {
                  hitCar.health = (hitCar.health ?? 100) - (kind === 5 ? 6 : kind === 2 ? 28 : 16); // double hit points
                  if (hitCar.health <= 0 && !hitCar.onFire) { hitCar.onFire = true; hitCar.fireAt = nowMs; }
                }
              }
            };
            // bullets in flight as white dots (v500: 130 m/s so
            // the dots visibly stream out toward people and read
            // as shooting; at 240 they crossed before a frame
            // could draw them -- his "where's the white dots")
            for (const b of [...wp.bullets]) {
              const step = 130 * dt;
              b.x += b.dx * step; b.y += b.dy * step; b.left -= step;
              if (b.left <= 0) { wp.bullets.splice(wp.bullets.indexOf(b), 1); applyBulletHit(b.hitPerson, b.hitCar, b.kind || 1, b.shooter, !!b.hitHero); }
            }
            wp.shots = wp.shots.filter((sh) => nowMs - sh.at < (sh.kind === 4 ? 560 : sh.kind === 5 ? 360 : 280));
            // v487 blood in the air: splash/drip drops arc, fall,
            // and land as ground stains on the drip trail
            for (let i = wp.blood.length - 1; i >= 0; i--) {
              const bd = wp.blood[i];
              bd.x += bd.vx * dt; bd.y += bd.vy * dt; bd.z += bd.vz * dt; bd.vz -= (bd.drip ? 15 : 9.5) * dt; // v489 drip falls straight down, faster as it drops
              bd.vx *= (1 - 1.6 * dt); bd.vy *= (1 - 1.6 * dt);
              if (bd.z <= 0 || nowMs - bd.at > 6000) { // safety only: fall is game-time, expiry must not eat drops mid-air
                wp.blood.splice(i, 1);
                if (bd.z <= 0) {
                  // v489 drip stain: small spot below the feet; a
                  // standing bleeder does not pile a red carpet --
                  // skip if a fresh stain is already right there
                  const stainY = bd.y - (bd.drip ? 0.25 : 0);
                  const pileUp = bd.drip && wp.bloodTrail.some((bt) => nowMs - bt.at < 2600 && Math.hypot(bt.x - bd.x, bt.y - stainY) < 0.55);
                  if (!pileUp) wp.bloodTrail.push({ x: bd.x, y: stainY, at: nowMs, seed: bd.seed, size: bd.size * (bd.drip ? 0.62 : 1.5) });
                }
              }
            }
            if (wp.bloodTrail.length > 420) wp.bloodTrail.splice(0, wp.bloodTrail.length - 420);
            wp.bloodTrail = wp.bloodTrail.filter((bt) => nowMs - bt.at < 30000);
            // v487 wound drip + heal: a shot person keeps dripping
            // blood while wounded. 12s with no new shot hit and he
            // starts healing; dripping stops when healed full or
            // dead. A new hit splashes again and resets the clock.
            for (const q of people) {
              if (!q.bleedShotAt) continue;
              const maxHp = q.gang ? 6 : (q.wantedRole && !q.officer) ? 170 : 100;
              if (q.dead || q.health >= maxHp) { q.bleedShotAt = 0; continue; }
              if (nowMs - q.bleedShotAt > 12000) {
                q.health = Math.min(maxHp, q.health + (q.gang ? 0.3 : 4) * dt);
                if (q.health >= maxHp) { q.bleedShotAt = 0; continue; }
              }
              if (nowMs >= (q.nextDripAt || 0) && q.act !== 'drive' && q.act !== 'driverSit' && q.act !== 'passengerSit' && q.act !== 'drowning') {
                // v489 DRIP DOWN: one drop at a time from the wound
                // (chest height), no sideways scatter, falls straight
                // down past the body to the ground. The old round
                // drops bubbling around him read as boiling.
                q.nextDripAt = nowMs + 380 + Math.random() * 340;
                wp.blood.push({ x: q.x + (Math.random() - 0.5) * 0.22, y: q.y - 0.55, vx: 0, vy: 0, z: 1.5, vz: -0.35, at: nowMs, seed: Math.random(), size: 0.21 + Math.random() * 0.04, drip: true }); // in front of the body, down past the legs
              }
            }
            // v487 player wound drip: same rule, his existing regen /
            // health pack / food is the heal; full life or dead stops it
            {
              const pl3 = playerRef.current;
              if (pl3.bleedShotAt && (pl3.hp >= 100 || pl3.hp <= 0 || pl3.deadUntil > nowMs)) pl3.bleedShotAt = 0;
              else if (pl3.bleedShotAt && nowMs >= (pl3.nextDripAt || 0) && !carRef.current.driving) {
                pl3.nextDripAt = nowMs + 380 + Math.random() * 340; // v489 drip down, same as everybody
                wp.blood.push({ x: hero.x + (Math.random() - 0.5) * 0.22, y: hero.y - 0.55, vx: 0, vy: 0, z: 1.5, vz: -0.35, at: nowMs, seed: Math.random(), size: 0.21 + Math.random() * 0.04, drip: true });
              }
            }
            // ROCKET LAUNCHER (Slot 4): rarest, most powerful.
            // One rocket loaded, Square reloads the next. Rocket
            // flies where he faces (Square aim in car), no target,
            // explodes on building/person/car with heavy splash
            // that destroys vehicles; blast shoves him if too close
            // v269: blast damages his 100 HP life bar too.
            const explodeRocket = (ex: number, ey: number, blastR = 11) => {
              wp.blasts.push({ x: ex, y: ey, at: nowMs });
              for (let i = 0; i < 10 && wp.smokes.length < 120; i++) { const aa = Math.random() * Math.PI * 2; wp.smokes.push({ x: ex + Math.cos(aa) * 2, y: ey + Math.sin(aa) * 2, vx: Math.cos(aa) * 3, vy: Math.sin(aa) * 3, z: 0.6 + Math.random(), at: nowMs, life: 1100 + Math.random() * 700, seed: Math.random() }); }
              const R = blastR;
              for (const q of people) {
                if (q.dead || q.act === 'drive') continue;
                const dd = Math.hypot(q.x - ex, q.y - ey);
                if (dd < R) {
                  q.health -= q.gang ? 6 : 999; // splash kills in the blast
                  q.onFire = true; q.fireAt = nowMs;
                  if (q.health <= 0 && !q.dead) { q.dead = true; q.act = 'dead'; q.deadAt = nowMs; bumpStat('kills', 1, q.gang); }
                  else if (q.gang) aggroGang(q.gang);
                } else if (dd < R + 18 && !q.gang) {
                  if (q.officer) { q.act = 'hostile'; q.actUntil = nowMs + 15000; }
                  else { q.act = 'flee'; q.actUntil = nowMs + 5000; q.tx = q.x + (q.x - ex) * 3; q.ty = q.y + (q.y - ey) * 3; }
                }
              }
              const blastCars: any[] = carTargets(); // v280 parked pickups blow up too
              for (const c of blastCars) {
                if (Math.hypot(c.x - ex, c.y - ey) > R + 3) continue;
                // v268: a car in the blast BLOWS UP right then --
                // blackened wreck, flames/smoke on top -- not just
                // catches fire and waits 90 seconds
                if (c === carRef.current) { if (!carFireRef.current.explodedAt) { carFireRef.current.health -= 999; carFireRef.current.onFire = true; carFireRef.current.fireAt = nowMs; carFireRef.current.explodedAt = nowMs; } }
                else if (!c.explodedAt) { c.health = (c.health ?? 100) - 999; c.onFire = true; c.fireAt = nowMs; c.explodedAt = nowMs; }
              }
              const hd = Math.hypot(hero.x - ex, hero.y - ey);
              if (hd < R && !(carRef.current.driving && (carRef.current.kind === 'tank' || carRef.current.kind === 'missilelauncher'))) damagePlayer(Math.round(15 + 45 * (1 - hd / R))); // v269 blast hurts; v352 tank / v355 missile cab armor protects the driver
              if (hd < R && !carRef.current.driving) { const push = (R - hd) * 0.9 + 2; const ux = (hero.x - ex) / (hd || 1), uy = (hero.y - ey) / (hd || 1); hero.x += ux * push; hero.y += uy * push; if (playerRef.current.hp > 0) { wp.msg = 'BLAST!'; wp.msgUntil = nowMs + 1800; } }
            };
            for (const rk of [...wp.rockets]) {
              // v262: substep <=1m so the rocket explodes ON CONTACT
              // with a person / vehicle / building, never tunnels past
              let boom = false;
              let remain = 55 * dt; // visible rocket, slower than bullets
              while (remain > 0 && !boom) {
                const step = Math.min(1, remain); remain -= step;
                rk.x += rk.dx * step; rk.y += rk.dy * step; rk.left -= step;
                boom = rk.left <= 0 || inAnyBuilding(rk.x, rk.y);
                if (!boom) for (const q of people) { if (!q.dead && q.act !== 'drive' && Math.hypot(q.x - rk.x, q.y - rk.y) < 2.0) { boom = true; break; } }
                if (!boom) { const rc: any[] = carTargets(); for (const c of rc) { if (Math.hypot(c.x - rk.x, c.y - rk.y) < 3.6) { boom = true; break; } } }
              }
              // smoke keeps pouring out the back in flight
              if (wp.smokes.length < 120) wp.smokes.push({ x: rk.x - rk.dx * 2.2, y: rk.y - rk.dy * 2.2, vx: -rk.dx * 2, vy: -rk.dy * 2, z: 0.8, at: nowMs, life: 800, seed: Math.random() });
              if (boom) { wp.rockets.splice(wp.rockets.indexOf(rk), 1); explodeRocket(rk.x, rk.y); }
            }
            wp.blasts = wp.blasts.filter((bl) => nowMs - bl.at < 1100);
            if (wp.slot === 4 && inputRef.current.r2 && !wp.reloading && wp.rocketMag > 0 && (!carRef.current.driving || inputRef.current.square) && nowMs - wp.lastShotAt >= 900) {
              wp.lastShotAt = nowMs; wp.rocketMag -= 1;
              const aim = carRef.current.driving ? inputRef.current.aimAngle : hero.angle;
              const dx = Math.cos(aim), dy = Math.sin(aim);
              const muzzleD = carRef.current.driving ? 4.2 : 2.8;
              wp.rockets.push({ x: hero.x + dx * muzzleD, y: hero.y + dy * muzzleD, dx, dy, angle: aim, left: 90, at: nowMs });
              // v262 launch animation from his picture: fire bursts
              // out the FRONT of the tube, smoke billows out the BACK
              wp.shots.push({ x: hero.x + dx * muzzleD, y: hero.y + dy * muzzleD, angle: aim, at: nowMs, kind: 4 });
              // backblast smoke behind him
              for (let i = 0; i < 6 && wp.smokes.length < 120; i++) wp.smokes.push({ x: hero.x - dx * (2 + i * 0.7), y: hero.y - dy * (2 + i * 0.7), vx: -dx * 4, vy: -dy * 4, z: 0.8, at: nowMs, life: 800, seed: Math.random() });
              if (wp.rocketAmmo > 0) { wp.msg = 'RELOADING'; wp.reloadUntil = nowMs + 900; wp.reloading = true; wp.msgUntil = nowMs + 2500; }
              else { wp.slot = fallbackSlot(); wp.msg = 'OUT OF ROCKETS'; wp.msgUntil = nowMs + 2500; }
            }
            // TANK CANNON (v352): driving the tank, R2 (no Square)
            // fires a rocket out the barrel tip where the tank faces
            // (turret = body angle). No ammo limit, 1.5s reload,
            // muzzle flash/smoke + recoil kick/shake. Same rocket +
            // explosion as the launcher: contact blast wrecks
            // vehicles, kills people in splash, buildings stop it.
            // Square + R2 still pops him up with his own gun.
            if (carRef.current.driving && carRef.current.kind === 'tank' && !carFireRef.current.explodedAt && inputRef.current.r2 && !inputRef.current.square && nowMs - wp.tankCannonAt >= 1500) {
              wp.tankCannonAt = nowMs;
              const aim = wp.tankTargetOn ? Math.atan2(wp.tankTargetY - carRef.current.y, wp.tankTargetX - carRef.current.x) : carRef.current.angle; // turret follows R3 target
              const dx = Math.cos(aim), dy = Math.sin(aim);
              const pvx = carRef.current.x - Math.cos(carRef.current.angle) * 0.76, pvy = carRef.current.y - Math.sin(carRef.current.angle) * 0.76; // turret pivot
              const mx = pvx + dx * 5.6, my = pvy + dy * 5.6; // barrel tip
              const tdist = wp.tankTargetOn ? Math.max(6, Math.hypot(wp.tankTargetX - mx, wp.tankTargetY - my)) : 110;
              wp.rockets.push({ x: mx, y: my, dx, dy, angle: aim, left: tdist, at: nowMs }); // explodes at target or on contact
              wp.shots.push({ x: mx, y: my, angle: aim, at: nowMs, kind: 4 }); // muzzle fire front, smoke back
              for (let i = 0; i < 10 && wp.smokes.length < 120; i++) wp.smokes.push({ x: mx + dx * (i * 0.55) + (Math.random() - 0.5) * 1.6, y: my + dy * (i * 0.55) + (Math.random() - 0.5) * 1.6, vx: dx * 5, vy: dy * 5, z: 0.9, at: nowMs, life: 900 + Math.random() * 500, seed: Math.random() });
              carRef.current.speed -= 3; // recoil kick
              wp.msg = 'RELOADING CANNON'; wp.msgUntil = nowMs + 1500;
              bumpStat('tankShots', 1);
              reportCrime('player', hero.x, hero.y, 'shooting'); // cannon fire is a violation, cops dispatch
            }
            // MISSILE LAUNCHER (v355): driving it, R2 (no Square)
            // launches a missile out the tubes: it arcs UP then
            // down onto the R3 target with a smoke trail and a big
            // blast (14m). Pod turns so tube mouths face the target.
            // 12 tubes, 3s between shots, 6s to reload all 12.
            // Square + R2 still pops him up with his own gun.
            for (const ms of [...wp.missiles]) {
              const mt = (nowMs - ms.at) / ms.dur;
              const mdist = Math.hypot(ms.tx - ms.sx, ms.ty - ms.sy);
              const mxp = ms.sx + (ms.tx - ms.sx) * Math.min(1, mt), myp = ms.sy + (ms.ty - ms.sy) * Math.min(1, mt);
              const mz = Math.sin(Math.min(1, mt) * Math.PI) * (6 + mdist * 0.18);
              if (wp.smokes.length < 140) wp.smokes.push({ x: mxp, y: myp, vx: (Math.random() - 0.5) * 1.5, vy: (Math.random() - 0.5) * 1.5, z: mz, at: nowMs, life: 1100 + Math.random() * 600, seed: Math.random() });
              if (mt >= 1) { wp.missiles.splice(wp.missiles.indexOf(ms), 1); explodeRocket(ms.tx, ms.ty, 14); }
            }
            if (carRef.current.driving && carRef.current.kind === 'missilelauncher' && !carFireRef.current.explodedAt && inputRef.current.r2 && !inputRef.current.square && nowMs - wp.missileAt >= (wp.missileTubes > 0 ? 3000 : 6000)) {
              if (wp.missileTubes <= 0) wp.missileTubes = 12; // tubes reloaded
              wp.missileAt = nowMs; wp.missileTubes -= 1;
              const aim = wp.tankTargetOn ? Math.atan2(wp.tankTargetY - carRef.current.y, wp.tankTargetX - carRef.current.x) : carRef.current.angle;
              const dx = Math.cos(aim), dy = Math.sin(aim);
              const pvx = carRef.current.x + Math.cos(carRef.current.angle) * 0.30, pvy = carRef.current.y + Math.sin(carRef.current.angle) * 0.30; // turntable pivot
              const mx = pvx + dx * 4.6, my = pvy + dy * 4.6; // tube mouths
              const tx3 = wp.tankTargetOn ? wp.tankTargetX : mx + dx * 40, ty3 = wp.tankTargetOn ? wp.tankTargetY : my + dy * 40;
              const fdist = Math.hypot(tx3 - mx, ty3 - my);
              wp.missiles.push({ sx: mx, sy: my, tx: tx3, ty: ty3, at: nowMs, dur: Math.max(1700, Math.min(3200, 1300 + fdist * 26)) });
              wp.shots.push({ x: mx, y: my, angle: aim, at: nowMs, kind: 4 }); // launch fire
              for (let i = 0; i < 16 && wp.smokes.length < 140; i++) wp.smokes.push({ x: mx - dx * (i * 0.5) + (Math.random() - 0.5) * 2.4, y: my - dy * (i * 0.5) + (Math.random() - 0.5) * 2.4, vx: -dx * 6, vy: -dy * 6, z: 1.2 + Math.random(), at: nowMs, life: 1200 + Math.random() * 700, seed: Math.random() });
              carRef.current.speed -= 1.5; // launch kick
              wp.msg = wp.missileTubes > 0 ? `MISSILE AWAY · ${wp.missileTubes}/12 TUBES` : 'RELOADING TUBES'; wp.msgUntil = nowMs + 3000;
              bumpStat('missileShots', 1);
              reportCrime('player', hero.x, hero.y, 'shooting'); // missile fire is a violation, cops dispatch
            }
            // GRENADE (Slot 6): R2 throws it in an arc where he
            // faces (Square aim popping up in car), no target. It
            // bounces and rolls on the ground, fuse 2.2s, then
            // explodes -- blast blows up people and vehicles,
            // gang survivors aggro, officers come for him,
            // witnesses flee, close blast shoves him (BLAST!).
            for (const gr of [...wp.grenades]) {
              gr.x += gr.vx * dt; gr.y += gr.vy * dt;
              gr.vz -= 26 * dt; gr.z += gr.vz * dt; gr.spin += dt * 9;
              if (gr.z <= 0 && gr.vz < 0) { // bounce, lose energy, roll out
                gr.z = 0; gr.vz = Math.abs(gr.vz) > 3.2 ? -gr.vz * 0.42 : 0;
                gr.vx *= 0.68; gr.vy *= 0.68;
              }
              if (gr.z <= 0 && gr.vz === 0) { const fr = Math.max(0, 1 - 3.2 * dt); gr.vx *= fr; gr.vy *= fr; }
              if (nowMs - gr.at >= 2200) { wp.grenades.splice(wp.grenades.indexOf(gr), 1); explodeRocket(gr.x, gr.y, 8.5); }
            }
            if (wp.slot === 6 && inputRef.current.r2 && !wp.reloading && wp.grenadeMag > 0 && (!carRef.current.driving || inputRef.current.square) && nowMs - wp.lastShotAt >= 750) {
              wp.lastShotAt = nowMs; wp.grenadeMag -= 1;
              const aim = carRef.current.driving ? inputRef.current.aimAngle : hero.angle;
              const dx = Math.cos(aim), dy = Math.sin(aim);
              const spd = 17; // throw range ~30m with bounce/roll
              wp.grenades.push({ x: hero.x + dx * 1.6, y: hero.y + dy * 1.6, vx: dx * spd, vy: dy * spd, z: 1.4, vz: 8.5, at: nowMs, spin: 0 });
              if (wp.grenadeMag <= 0 && wp.grenadeAmmo > 0) { wp.msg = 'RELOADING'; wp.reloadUntil = nowMs + 900; wp.reloading = true; wp.msgUntil = nowMs + 2500; }
              else if (wp.grenadeMag <= 0) { wp.slot = fallbackSlot(); wp.msg = 'OUT OF GRENADES'; wp.msgUntil = nowMs + 2500; }
            }
            // CAR BOMB (Slot 7): R2 plants it on the car he is in
            // or the nearest car beside him (his car / a cop car),
            // red light blinks on that car, R2 again detonates it
            // from wherever he is -- blast blows up the car and
            // anybody/anything close. One press = one action
            // (edge-triggered, holding R2 does not plant+detonate).
            if (wp.carBombArmed && wp.carBombCar) {
              const gone = !wp.carBombPlayer && !(copCarsRef.current as any[]).includes(wp.carBombCar) && !allVehicles().includes(wp.carBombCar);
              const alreadyBlown = !!wp.carBombCar.explodedAt;
              if (gone || alreadyBlown) { wp.carBombArmed = false; wp.carBombCar = null; }
            }
            if (wp.slot === 7 && inputRef.current.punchAt && inputRef.current.punchAt !== (wp as any).lastBombPress && nowMs - inputRef.current.punchAt < 400 && nowMs - wp.lastShotAt >= 500) {
              (wp as any).lastBombPress = inputRef.current.punchAt;
              wp.lastShotAt = nowMs;
              if (wp.carBombArmed && wp.carBombCar) {
                const bc = wp.carBombCar, bx = bc.x, by = bc.y;
                wp.carBombArmed = false; wp.carBombCar = null;
                if (wp.carBombPlayer) { bc.health = (bc.health ?? 100) - 999; bc.onFire = true; bc.fireAt = nowMs; bc.explodedAt = nowMs; }
                else { bc.health = (bc.health ?? 100) - 999; bc.onFire = true; bc.fireAt = nowMs; bc.explodedAt = nowMs; }
                explodeRocket(bx, by, 13); // blows up the car + people/vehicles close by
                if (wp.carBombAmmo <= 0) { wp.slot = fallbackSlot(); }
                wp.msg = 'CAR BOMB!'; wp.msgUntil = nowMs + 2500;
              } else if (wp.carBombAmmo > 0) {
                let target: any = carRef.current.driving ? carRef.current : null;
                if (!target) {
                  let bestD = 9;
                  const nearCars: any[] = [...allVehicles().filter((v: any) => !v.explodedAt && !v.onFire && !v.stolen && !v.traffic), /* v489 no rigging moving traffic */ ...(copCarsRef.current as any[]).filter((c) => !c.stolen && !c.onFire && !c.explodedAt)]; // can't rig a wreck; pickups can be rigged
                  for (const c of nearCars) { const dd = Math.hypot(c.x - hero.x, c.y - hero.y); if (dd < bestD) { bestD = dd; target = c; } }
                }
                if (target) {
                  wp.carBombAmmo -= 1;
                  wp.carBombArmed = true; wp.carBombCar = target; wp.carBombPlayer = allVehicles().includes(target); // sedan/pickup: detonate uses its own fire fields
                  wp.msg = 'BOMB ARMED · ○ DETONATE'; wp.msgUntil = nowMs + 3000;
                } else { wp.msg = 'GET BY A CAR'; wp.msgUntil = nowMs + 1800; }
              }
            }
            // FLAMETHROWER: hold R2, steady flame till tank empty.
            // Long cone (~26m, v260) where he faces (Square aim in car),
            // no line, no target. Burns people (they catch fire,
            // flee, die if kept in it) and cars (catch fire).
            // flame tongues bounce off the ground (reference-style):
            // gravity pulls them down, they squash and rebound with
            // less energy, and each bounce / burn-out leaves an
            // animated smoke touch that rises, wobbles and fades.
            for (const fl of wp.flames) {
              const age = (nowMs - fl.at) / 1000;
              // v260: position from real age (drag integral), so the
              // stream reaches its full ~26m even at low frame rates
              const travel = age <= 0.722 ? age - 0.45 * age * age : 0.487 + 0.35 * (age - 0.722);
              fl.x = fl.ox + fl.vx * travel; fl.y = fl.oy + fl.vy * travel;
              fl.vz -= 20 * dt; fl.z += fl.vz * dt;
              if (fl.z <= 0 && fl.vz < 0) {
                fl.z = 0; fl.vz = -fl.vz * 0.42; fl.vx *= 0.82; fl.vy *= 0.82;
                if (wp.smokes.length < 90 && fl.seed > 0.35) wp.smokes.push({ x: fl.x, y: fl.y, vx: fl.vx * 0.12, vy: fl.vy * 0.12, z: 0.25, at: nowMs, life: 750 + fl.seed * 550, seed: fl.seed });
              }
              if (nowMs - fl.at >= fl.life && wp.smokes.length < 90 && fl.seed > 0.55) wp.smokes.push({ x: fl.x, y: fl.y, vx: fl.vx * 0.08, vy: fl.vy * 0.08, z: Math.max(0.3, fl.z), at: nowMs, life: 850 + fl.seed * 600, seed: fl.seed });
            }
            wp.flames = wp.flames.filter((fl) => nowMs - fl.at < fl.life);
            wp.smokes = wp.smokes.filter((sm) => nowMs - sm.at < sm.life);
            for (const sm of wp.smokes) { sm.x += sm.vx * dt; sm.y += sm.vy * dt; sm.z += dt * (1.5 + sm.seed); }
            if (wp.slot === 3 && inputRef.current.r2 && !wp.reloading && wp.flameTank > 0 && (!carRef.current.driving || inputRef.current.square)) {
              const aim = carRef.current.driving ? inputRef.current.aimAngle : hero.angle;
              const dx = Math.cos(aim), dy = Math.sin(aim);
              const muzzleD = carRef.current.driving ? 3.4 : 2.0;
              const mx3 = hero.x + dx * muzzleD, my3 = hero.y + dy * muzzleD;
              // v260 long jet state: continuous stream drawn muzzle->26m
              wp.flameUntil = nowMs + 120; wp.flameAim = aim; wp.flameX = mx3; wp.flameY = my3;
              // spawn flame particles every frame (capped, for bounce/smoke)
              for (let i = 0; i < 2 && wp.flames.length < 120; i++) {
                const spread = (Math.random() - 0.5) * 0.20;
                const spd = 40 + Math.random() * 10; // v260 faster + longer life = ~26m stream
                wp.flames.push({ x: mx3, y: my3, ox: mx3, oy: my3, vx: Math.cos(aim + spread) * spd, vy: Math.sin(aim + spread) * spd, z: 0.85, vz: 1.6 + Math.random() * 3.4, at: nowMs, life: 900 + Math.random() * 420, seed: Math.random() });
              }
              // fuel drain + burn tick every 80ms
              if (nowMs - wp.lastShotAt >= 80) {
                wp.lastShotAt = nowMs;
                wp.flameTank -= 1;
                const RANGE = 26; // v260 longer flamethrower
                let endD = RANGE;
                for (let d = 3; d <= RANGE; d += 1.5) { if (inAnyBuilding(hero.x + dx * d, hero.y + dy * d)) { endD = d; break; } }
                wp.flameEnd = endD; // jet stops at buildings too
                for (const q of people) {
                  if (q.dead || q.act === 'drive') continue;
                  const vx = q.x - hero.x, vy = q.y - hero.y;
                  const along = vx * dx + vy * dy;
                  if (along < 1.5 || along > endD) continue;
                  if (Math.abs(vx * dy - vy * dx) > along * 0.20 + 1.1) continue; // v260 narrower cone at longer range
                  q.health -= q.gang ? 1 : q.officer ? 9 : (q.dealer || q.criminal) ? 11 : 15; // burn tick
                  q.onFire = true; q.fireAt = nowMs;
                  if (q.health <= 0) { q.dead = true; q.act = 'dead'; q.deadAt = nowMs; }
                  else if (q.gang) aggroGang(q.gang);
                  else if (q.officer) { q.act = 'hostile'; q.actUntil = nowMs + 15000; }
                  else { q.act = 'flee'; q.actUntil = nowMs + 4000; q.tx = q.x + (q.x - hero.x) * 3; q.ty = q.y + (q.y - hero.y) * 3; }
                }
                const carTgts: any[] = carTargets();
                for (const c of carTgts) {
                  const vx = c.x - hero.x, vy = c.y - hero.y;
                  const along = vx * dx + vy * dy;
                  if (along < 2 || along > endD + 2) continue;
                  if (Math.abs(vx * dy - vy * dx) > along * 0.20 + 2.4) continue;
                  if (c === carRef.current) { if (!carFireRef.current.explodedAt) { carFireRef.current.health -= 3; if (carFireRef.current.health <= 0 && !carFireRef.current.onFire) { carFireRef.current.onFire = true; carFireRef.current.fireAt = nowMs; } } }
                  else if (!c.explodedAt) { c.health = (c.health ?? 100) - 4; if (c.health <= 0 && !c.onFire) { c.onFire = true; c.fireAt = nowMs; } }
                }
                // witnesses react like gunfire
                for (const q of people) {
                  if (q.dead || q.gang) continue;
                  const dd = Math.hypot(q.x - hero.x, q.y - hero.y);
                  if (q.officer && q.act !== 'hostile' && dd < 45) { q.act = 'hostile'; q.actUntil = nowMs + 15000; }
                  else if (!q.officer && q.act !== 'flee' && dd < 30) { q.act = 'flee'; q.actUntil = nowMs + 4000; q.tx = q.x + (q.x - hero.x) * 3; q.ty = q.y + (q.y - hero.y) * 3; }
                }
                if (wp.flameTank <= 0 && wp.flameFuel > 0) { wp.msg = 'RELOADING'; wp.reloadUntil = nowMs + 900; wp.reloading = true; wp.msgUntil = nowMs + 2500; }
                else if (wp.flameTank <= 0) { wp.slot = fallbackSlot(); wp.msg = 'OUT OF FUEL'; wp.msgUntil = nowMs + 2500; }
              }
            }
            // fire: hold R2. Pistol one shot every 450ms (slow,
            // single); machine gun rapid-fire every 90ms; shotgun
            // pumps every 850ms and throws 8 pellets in a spread
            // cone, short range -- devastating up close, weak far.
            const gunMag = wp.slot === 5 ? wp.shotgunMag : wp.slot === 2 ? wp.mgMag : wp.mag;
            if ((wp.slot === 1 || wp.slot === 2 || wp.slot === 5) && inputRef.current.r2 && !wp.reloading && gunMag > 0 && (!carRef.current.driving || inputRef.current.square) && nowMs - wp.lastShotAt >= (wp.slot === 5 ? 850 : wp.slot === 2 ? 90 : 450)) { // R2 = shoot, Square aim in car
              wp.lastShotAt = nowMs;
              if (wp.slot === 5) wp.shotgunMag -= 1; else if (wp.slot === 2) wp.mgMag -= 1; else wp.mag -= 1;
              const RANGE = wp.slot === 5 ? 34 : wp.slot === 2 ? 70 : 55;
              const baseAim = carRef.current.driving ? inputRef.current.aimAngle : hero.angle; // where he faces / aims, no target
              const muzzleD = (carRef.current.driving ? 2.9 : 1.5) + (wp.slot === 5 ? 0.7 : wp.slot === 2 ? 0.8 : 0);
              const bdx = Math.cos(baseAim), bdy = Math.sin(baseAim);
              const mx3 = hero.x + bdx * muzzleD, my3 = hero.y + bdy * muzzleD; // muzzle of the gun in his hand
              wp.shots.push({ x: mx3, y: my3, angle: baseAim, at: nowMs, kind: wp.slot });
              // shotgun: 8 pellets spread across a cone; pistol/MG: 1 bullet
              const pelletOffsets = wp.slot === 5 ? [-0.13, -0.09, -0.05, -0.018, 0.018, 0.05, 0.09, 0.13] : [0];
              for (const off of pelletOffsets) {
                const aim = baseAim + off + (wp.slot === 5 ? (Math.random() - 0.5) * 0.024 : wp.slot === 2 ? (Math.random() - 0.5) * 0.05 : 0); // MG kicks a little, shotgun spreads
                const dx = Math.cos(aim), dy = Math.sin(aim);
                // first thing the bullet/pellet meets: building, person, car
                let endD = RANGE; let hitPerson: Person | null = null; let hitCar: any = null;
                for (let d = 3; d <= RANGE; d += 1.5) {
                  if (inAnyBuilding(hero.x + dx * d, hero.y + dy * d)) { endD = d; break; }
                }
                for (const q of people) {
                  if (q.dead || q.act === 'drive') continue;
                  const vx = q.x - hero.x, vy = q.y - hero.y;
                  const along = vx * dx + vy * dy;
                  if (along < 1.5 || along > endD) continue;
                  if (Math.abs(vx * dy - vy * dx) < 1.7) { endD = along; hitPerson = q; hitCar = null; }
                }
                const carTgts: any[] = carTargets();
                for (const c of carTgts) {
                  const vx = c.x - hero.x, vy = c.y - hero.y;
                  const along = vx * dx + vy * dy;
                  if (along < 2 || along > endD) continue;
                  if (Math.abs(vx * dy - vy * dx) < 3.4) { endD = along; hitCar = c; hitPerson = null; }
                }
                wp.bullets.push({ x: mx3, y: my3, dx, dy, angle: aim, left: Math.max(0.5, endD - muzzleD), hitPerson, hitCar, kind: wp.slot });
              }
              const magLeft = wp.slot === 5 ? wp.shotgunMag : wp.slot === 2 ? wp.mgMag : wp.mag;
              const reserveLeft = wp.slot === 5 ? wp.shotgunAmmo : wp.slot === 2 ? wp.mgAmmo : wp.pistolAmmo;
              if (magLeft <= 0 && reserveLeft > 0) { wp.msg = 'RELOADING'; wp.reloadUntil = nowMs + 900; wp.reloading = true; wp.msgUntil = nowMs + 2500; }
              else if (magLeft <= 0) { wp.slot = fallbackSlot(); wp.msg = wp.slot === 5 ? 'OUT OF SHELLS' : 'OUT OF AMMO'; wp.msgUntil = nowMs + 2500; }
            }
            // v269 GANG GUNS: every gang member armed (half pistol
            // Slot-1 style, half machine gun Slot-2 style, gun in
            // hand drawn below). Hostile set SHOOTS the player from
            // range; rival fight shoots the rival; fighting an
            // officer shoots the officer. Same fast bullet + his
            // flame/smoke animation, no line. Aim spread grows with
            // distance so shots miss, hit bystanders/cars, or stop
            // on buildings -- same first-thing-met ray as his guns.
            // Pistol: a shot every ~750ms. Machine gun: bursts of
            // 6 every 110ms, then a ~900ms pause.
            for (const q of people) {
              // v485 police + military SHOOT at wanted level 2+
              // (not level 1), on sight, bullet dots + animation.
              const lawShooter = wantedRef.current.level >= 2 && !q.chaseTarget && (q.act === 'copChase' || q.officer || q.wantedRole || (q.kind >= 134 && q.kind <= 149));
              if (q.dead || (!q.gang && !lawShooter)) continue;
              const gun = lawShooter ? ((q.wantedRole === 'military' || q.wantedRole === 'swat' || (q.kind >= 134 && q.kind <= 149)) ? 2 : 1) : (q.gun || (q.kind % 2 === 0 ? 1 : 2)); q.gun = gun;
              let tx2: number | null = null, ty2 = 0, targetPerson: Person | null = null, targetHero = false;
              if ((q.act === 'hostile' || lawShooter) && playerRef.current.deadUntil <= nowMs) { tx2 = hero.x; ty2 = hero.y; targetHero = true; }
              else if (q.act === 'fight' && q.fightWith && !q.fightWith.dead) { targetPerson = q.fightWith as Person; tx2 = targetPerson.x; ty2 = targetPerson.y; }
              if (tx2 === null) continue;
              const tdx = tx2 - q.x, tdy = ty2 - q.y, td = Math.hypot(tdx, tdy);
              const RANGE = gun === 2 ? 52 : 42;
              if (td < 4 || td > RANGE) continue;
              if (lawShooter && td > 13) { let da2 = Math.atan2(tdy, tdx) - (q.angle || 0); while (da2 > Math.PI) da2 -= Math.PI * 2; while (da2 < -Math.PI) da2 += Math.PI * 2; if (Math.abs(da2) > 1.05) continue; } // invisible sight cone
              let blocked = false;
              for (let d = 4; d < td - 2; d += 3) { if (inAnyBuilding(q.x + tdx / td * d, q.y + tdy / td * d)) { blocked = true; break; } }
              if (blocked) continue;
              const interval = gun === 2 ? 120 : 900;
              if (nowMs - (q.lastShot || 0) < interval) continue;
              if (gun === 2) {
                q.burst = (q.burst || 0) + 1;
                if (q.burst > 5) { q.burst = 0; q.lastShot = nowMs + 1200; continue; } // burst pause
              }
              q.lastShot = nowMs + Math.random() * (gun === 2 ? 40 : 350);
              if (q.gang) q.violatedUntil = nowMs + 30000; // v341 shooting = violation, officers may chase THIS member
              const baseAim = Math.atan2(tdy, tdx);
              q.angle = baseAim;
              const spread = (Math.random() - 0.5) * 2 * (gun === 2 ? 0.085 : 0.07) * (0.5 + td / RANGE);
              const aim = baseAim + spread;
              const dx = Math.cos(aim), dy = Math.sin(aim);
              const muzzleD = gun === 2 ? 2.3 : 1.5;
              const mx3 = q.x + dx * muzzleD, my3 = q.y + dy * muzzleD;
              wp.shots.push({ x: mx3, y: my3, angle: aim, at: nowMs, kind: gun });
              let endD = RANGE; let hitPerson: Person | null = null; let hitCar: any = null; let hitHero = false;
              for (let d = 3; d <= RANGE; d += 1.5) { if (inAnyBuilding(q.x + dx * d, q.y + dy * d)) { endD = d; break; } }
              for (const o2 of people) {
                if (o2 === q || o2.dead || o2.act === 'drive') continue;
                const vx = o2.x - q.x, vy = o2.y - q.y;
                const along = vx * dx + vy * dy;
                if (along < 1.5 || along > endD) continue;
                if (Math.abs(vx * dy - vy * dx) < 1.7) { endD = along; hitPerson = o2; hitCar = null; hitHero = false; }
              }
              if (!carRef.current.driving && playerRef.current.deadUntil <= nowMs) {
                const vx = hero.x - q.x, vy = hero.y - q.y;
                const along = vx * dx + vy * dy;
                if (along >= 1.5 && along <= endD && Math.abs(vx * dy - vy * dx) < 1.6) { endD = along; hitHero = true; hitPerson = null; hitCar = null; }
              }
              const gangCarTargets: any[] = carTargets();
              for (const c of gangCarTargets) {
                const vx = c.x - q.x, vy = c.y - q.y;
                const along = vx * dx + vy * dy;
                if (along < 2 || along > endD) continue;
                if (Math.abs(vx * dy - vy * dx) < 3.4) { endD = along; hitCar = c; hitPerson = null; hitHero = false; }
              }
              wp.bullets.push({ x: mx3, y: my3, dx, dy, angle: aim, left: Math.max(0.5, endD - muzzleD), hitPerson, hitCar, kind: gun, shooter: q, hitHero });
              // gunfire scares civilians, officers come for the shooter
              for (const o2 of people) {
                if (o2.dead || o2.gang || o2 === targetPerson) continue;
                const dd = Math.hypot(o2.x - q.x, o2.y - q.y);
                if (o2.officer && dd < 50 && o2.act !== 'fight') { o2.act = 'chase'; o2.chaseUntil = nowMs + 30000; o2.chaseTarget = q; o2.tx = q.x; o2.ty = q.y; }
                else if (!o2.officer && dd < 35 && o2.act !== 'flee') { o2.act = 'flee'; o2.actUntil = nowMs + 4000; o2.tx = o2.x + (o2.x - q.x) * 3; o2.ty = o2.y + (o2.y - q.y) * 3; }
              }
              void targetHero;
            }
            // v269 life: slow regen when safe (8s without a hit),
            // WASTED respawn at the nearest hospital, full 100.
            {
              const pl = playerRef.current;
              if (pl.deadUntil && nowMs >= pl.deadUntil) {
                pl.deadUntil = 0; pl.hp = 100; pl.armor = 0; pl.hitAt = nowMs; pl.bleedShotAt = 0; // WASTED: armor gone pl.protectUntil = nowMs + 3000; wp.bullets = wp.bullets.filter((b) => !b.hitHero);
                let hx = 0, hy = 30, bestD = Infinity;
                for (const h of hospitalRef.current) { const d = Math.hypot(h.x - hero.x, h.y - hero.y); if (d < bestD) { bestD = d; hx = h.x; hy = h.y - 32; } } // front (south) of the hospital
                hero.x = hx; hero.y = hy; carRef.current.driving = false; carRef.current.alt = 0; carRef.current.vs = 0;
                for (const g of Object.keys(gangAggroRef.current)) delete gangAggroRef.current[g];
                for (const q of people) if (q.gang && q.act === 'hostile') { q.act = 'walk'; q.gangAggroUntil = undefined; q.gangLastSeen = undefined; if (q.homeX !== undefined) { q.tx = q.homeX; q.ty = q.homeY ?? q.y; } }
                wp.msg = 'HOSPITAL · LIFE 100'; wp.msgUntil = nowMs + 3000;
              } else if (!pl.deadUntil && pl.hp > 0 && pl.hp < 100 && nowMs - pl.hitAt > 8000) {
                pl.hp = Math.min(100, pl.hp + 1.5 * dt);
              }
              if (lifeBarRef.current) {
                const hp = Math.max(0, Math.round(pl.hp));
                lifeBarRef.current.style.width = hp + '%';
                lifeBarRef.current.style.background = hp > 50 ? '#37d353' : hp > 25 ? '#ffd23c' : '#ff3b30';
                if (lifeTextRef.current) lifeTextRef.current.textContent = 'LIFE ' + hp + '/100 · $' + fmtN(pl.money);
                if (armorBarRef.current) armorBarRef.current.style.width = Math.max(0, Math.round(pl.armor)) + '%';
                if (armorTextRef.current) armorTextRef.current.textContent = 'ARMOR ' + Math.round(pl.armor) + '/100' + (pl.healthPacks || pl.food ? ' · ✚x' + fmtN(pl.healthPacks) + ' 🍔x' + fmtN(pl.food) : '');
              }
            }
            // weapon HUD pill (tap to switch)
            if (weaponHudRef.current) {
              const label = wp.reloading ? 'RELOADING' : nowMs < wp.msgUntil ? wp.msg : wp.slot === 7 ? (wp.carBombArmed ? 'CAR BOMB ARMED · R2' : `CAR BOMB · ${fmtN(wp.carBombAmmo)}`) : wp.slot === 6 ? (wp.grenadeMag <= 0 && wp.grenadeAmmo > 0 ? 'RELOADING' : `GRENADE · ${wp.grenadeMag}/${fmtN(wp.grenadeAmmo)}`) : wp.slot === 5 ? (wp.shotgunMag <= 0 && wp.shotgunAmmo > 0 ? 'RELOADING' : `SHOTGUN · ${wp.shotgunMag}/${fmtN(wp.shotgunAmmo)}`) : wp.slot === 4 ? (wp.rocketMag <= 0 && wp.rocketAmmo > 0 ? 'RELOADING' : `ROCKET · ${wp.rocketMag}/${fmtN(wp.rocketAmmo)}`) : wp.slot === 3 ? (wp.flameTank <= 0 && wp.flameFuel > 0 ? 'RELOADING' : `FLAMETHROWER · ${wp.flameTank}/${fmtN(wp.flameFuel)}`) : wp.slot === 2 ? (wp.mgMag <= 0 && wp.mgAmmo > 0 ? 'RELOADING' : `MACHINE GUN · ${wp.mgMag}/${fmtN(wp.mgAmmo)}`) : wp.slot === 1 ? (wp.mag <= 0 && wp.pistolAmmo > 0 ? 'RELOADING' : `PISTOL · ${wp.mag}/${fmtN(wp.pistolAmmo)}`) : (wp.hasPistol && wp.pistolAmmo + wp.mag > 0) || (wp.hasMG && wp.mgAmmo + wp.mgMag > 0) || (wp.hasFlame && wp.flameFuel + wp.flameTank > 0) || (wp.hasRocket && wp.rocketAmmo + wp.rocketMag > 0) || (wp.hasShotgun && wp.shotgunAmmo + wp.shotgunMag > 0) || (wp.hasGrenade && wp.grenadeAmmo + wp.grenadeMag > 0) || (wp.hasCarBomb && (wp.carBombAmmo > 0 || wp.carBombArmed)) ? (wp.melee ? wp.melee.toUpperCase() + ' · tap: weapon' : 'FIST · tap: weapon') : wp.melee ? wp.melee.toUpperCase() + ' · R2 SWING' : 'FIST';
              if (weaponHudRef.current.textContent !== label) weaponHudRef.current.textContent = label;
            }
          }
          perfMark('p_weapons');
          // car hit kills; running over a gang member aggros his gang
          // v364 tank tracks / steamroller drum FLATTEN people at any
          // speed above a crawl; other vehicles unchanged (speed > 6)
          {
            const cv = carRef.current;
            const flattenKind = cv.driving && (cv.kind === 'tank' || cv.kind === 'steamroller' || cv.kind === 'monstertruck'); // v411 monster giant tires flatten
            if (cv.driving && !((cv.kind === 'policehelicopter' || cv.kind === 'newshelicopter' || cv.kind === 'medicalhelicopter' || cv.kind === 'militaryhelicopter' || cv.kind === 'tourhelicopter' || cv.kind === 'cargohelicopter' || cv.kind === 'smallplane' || cv.kind === 'seaplane' || cv.kind === 'jet' || cv.kind === 'cargoplane' || cv.kind === 'fighterjet' || cv.kind === 'cropduster' || cv.kind === 'glider' || cv.kind === 'biplane') && (cv.alt || 0) > (cv.surfaceAlt || 0) + 2) && Math.abs(cv.speed || 0) > (flattenKind ? 1 : 6)) { // v447 airborne heli hits nobody
              const gangsHit = new Set<string>();
              for (const q of people) {
                if (q.dead || q.act === 'driverSit' || q.act === 'passengerSit') continue;
                let flat = false; let hit = false;
                if (flattenKind) {
                  const dx = q.x - cv.x, dy = q.y - cv.y;
                  const fwd = dx * Math.cos(cv.angle) + dy * Math.sin(cv.angle);
                  const lat = -dx * Math.sin(cv.angle) + dy * Math.cos(cv.angle);
                  flat = cv.kind === 'monstertruck'
                    ? Math.abs(fwd) < 4.4 && Math.abs(lat) > 1.2 && Math.abs(lat) < 3.6 // under giant tires
                    : cv.kind === 'tank'
                    ? Math.abs(fwd) < 4.2 && Math.abs(lat) < 2.2 // under the tracks/hull
                    : ((fwd > 1.4 && fwd < 3.8 && Math.abs(lat) < 2.1) || (fwd < -1.6 && fwd > -3.4 && Math.abs(lat) > 0.7 && Math.abs(lat) < 2.1)); // front drum, or rear tires
                  hit = flat;
                } else hit = Math.hypot(q.x - cv.x, q.y - cv.y) < 3.2;
                if (hit) { q.health = 0; q.dead = true; q.act = 'dead'; q.deadAt = nowMs; if (flat) { q.flattened = true; q.flatAngle = cv.angle; document.title = 'FLATTENED ' + cv.kind; } bumpStat('kills', 1, q.gang); if (q.gang) gangsHit.add(q.gang); reportCrime('player', hero.x, hero.y, q.officer ? 'crash-police' : 'run-over'); }
              }
              for (const g of gangsHit) aggroGang(g);
            }
            // v364 flattened body stays ~60s (fading last 5s), then the
            // person recycles back into the world alive, far from hero
            for (const q of people) {
              if (!q.flattened || !q.dead || nowMs - (q.deadAt || nowMs) < 60000) continue;
              const ra = Math.random() * Math.PI * 2;
              q.x = hero.x + Math.cos(ra) * 200; q.y = hero.y + Math.sin(ra) * 200;
              q.tx = q.x; q.ty = q.y; q.dead = false; q.flattened = false; q.dropDone = false;
              q.onFire = false; q.smoking = false; q.health = q.gang ? 6 : 100;
              q.act = 'walk'; q.actUntil = nowMs + 120000; q.fightWith = undefined;
            }
          }
          // ambulance + medic revive
          const amb = ambulanceRef.current as null | { x: number; y: number; stage: string; target: Person; medicX: number; medicY: number; until: number; homeX: number; homeY: number };
          if (!amb) {
            const deadPerson = people.find((q) => q.dead && q.drowned) || people.find((q) => q.dead && !q.flattened); // v425 drowned body on shore first; v364 medic cannot un-flatten
            if (deadPerson) {
              let hx = deadPerson.x + 170, hy = deadPerson.y;
              let bestD = Infinity;
              for (const h of hospitalRef.current) {
                const d = Math.hypot(h.x - deadPerson.x, h.y - deadPerson.y);
                if (d < bestD) { bestD = d; hx = h.x; hy = h.y; }
              }
              // v425 drowned body: ambulance dispatched toward shore,
              // starts offscreen (<=90m) so revive actually arrives
              if (deadPerson.drowned && bestD > 90) { const hd2 = Math.hypot(hx - deadPerson.x, hy - deadPerson.y) || 1; hx = deadPerson.x + (hx - deadPerson.x) / hd2 * 90; hy = deadPerson.y + (hy - deadPerson.y) / hd2 * 90; }
              ambulanceRef.current = { kind: 'ambulance', x: hx, y: hy, stage: 'come', target: deadPerson, medicX: hx, medicY: hy, until: 0, homeX: hx, homeY: hy };
            }
          } else {
            const moveToward = (obj: any, tx: number, ty: number, spd: number) => {
              const dx = tx - obj.x, dy = ty - obj.y; const d = Math.hypot(dx, dy);
              if (d < 0.5) return true;
              const step = Math.min(d, spd * dt);
              if (obj === amb) { // v499 ambulance steers around houses; close + blocked = arrived (medic gets out)
                if (d < 13 && vehHouseHits(amb, tx, ty) > 0) return true;
                const moved = steerVehMove(amb, tx, ty, step);
                if (!moved) return d < 16;
                return Math.hypot(tx - amb.x, ty - amb.y) < 1.5;
              }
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
                amb.target.dead = false; amb.target.flattened = false; amb.target.dropDone = false; amb.target.onFire = false; amb.target.smoking = false; amb.target.drowned = false; amb.target.drownUntil = 0; document.title = 'REVIVED'; amb.target.health = amb.target.gang ? 6 : 100; amb.target.act = amb.target.criminal ? 'flee' : 'walk'; amb.target.actUntil = nowMs + (amb.target.criminal ? 12000 : 120000); amb.target.nextCrime = nowMs + 60000; amb.target.fightWith = undefined;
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
                for (const q of people) { if (!q.dead || q.flattened) continue; const d = Math.hypot(q.x - amb.x, q.y - amb.y); if (d < nextD) { nextD = d; nextDead = q; } }
                if (nextDead && nextD <= 60) { amb.target = nextDead; amb.stage = 'medic-out'; }
                else if (nextDead) { amb.target = nextDead; amb.stage = 'medic-back'; }
                else amb.stage = 'medic-back';
              }
            } else if (amb.stage === 'medic-back') {
              const m = { x: amb.medicX, y: amb.medicY };
              if (moveToward(m, amb.x, amb.y, 4.5)) amb.stage = amb.target.dead ? 'come' : 'leave';
              amb.medicX = m.x; amb.medicY = m.y;
            } else if (amb.stage === 'leave') {
              const newDead = people.find((q) => q.dead && !q.flattened);
              if (newDead) { amb.target = newDead; amb.stage = 'come'; }
              else if (Math.hypot(amb.x - amb.homeX, amb.y - amb.homeY) < 15 || moveToward(amb, amb.homeX, amb.homeY, 26) || Math.hypot(amb.x - hero.x, amb.y - hero.y) > 240) ambulanceRef.current = null; // v499 home is inside the hospital: arriving at its edge counts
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
            if (q.officer && q.act !== 'fight' && q.act !== 'harassGang') {
              if (q.act === 'chase' && q.chaseTarget) {
                const tgt = q.chaseTarget as Person;
                const dd = Math.hypot(tgt.x - q.x, tgt.y - q.y);
                if (tgt.gang && (tgt.violatedUntil || 0) <= nowMs) { q.act = 'walk'; q.chaseTarget = undefined; const t2 = pickPoint(q.x, q.y); if (t2) { q.tx = t2[0]; q.ty = t2[1]; } } // v341 violation over / never violated: stop, harassment shove only
                else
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

          // CRIMINALS mug rich people first (v251, his approved
          // designs), then business people, and steal cars.
          // Rich told by clothes only, no $ marker over them.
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
                const opts = allVehicles().filter((v: any) => !v.driving && !v.explodedAt && !v.stolen && !v.driver) // can't steal a wreck/occupied; pickups get stolen too
                  .sort((a: any, b: any) => Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y));
                if (opts.length && Math.hypot(opts[0].x - q.x, opts[0].y - q.y) < 220) {
                  q.stealCar = opts[0]; q.act = 'stealChase'; q.actUntil = nowMs + 45000;
                } else { q.crimeMode = 'mug'; q.nextCrime = nowMs + 10000; }
              } else {
                const target = people.filter((o2) => !o2.dead && !o2.officer && !o2.criminal && (o2.rich || o2.kind === 7 || o2.kind === 8 || o2.kind === 116 || o2.kind === 117))
                  .sort((a, b) => (a.rich === b.rich ? Math.hypot(a.x - q.x, a.y - q.y) - Math.hypot(b.x - q.x, b.y - q.y) : a.rich ? -1 : 1))[0];
                if (target && Math.hypot(target.x - q.x, target.y - q.y) < 180) {
                  q.mugTarget = target; q.act = 'mugChase'; q.actUntil = nowMs + 45000;
                } else q.nextCrime = nowMs + 10000;
              }
            }
          }
          // GANGS pace their turf as a group; rival gang close = fight
          // (territories are separate, so this is border/lured only).
          // Alliances: Latin Kings and Latin Disciples are Folks
          // too, allied with GD/Folk and each other -- allied
          // gangs never fight each other.
          const FOLK_NATION = ['folk', 'latinking', 'latindisciple'];
          const gangAllied = (a?: string, b?: string) =>
            !!a && !!b && a !== b && FOLK_NATION.includes(a) && FOLK_NATION.includes(b);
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
              q.act = 'fight'; q.fightWith = rival; q.actUntil = nowMs + 999999999; q.violatedUntil = nowMs + 45000; // v341 gang fighting = violation
              rival.act = 'fight'; rival.fightWith = q; rival.actUntil = nowMs + 999999999; rival.violatedUntil = nowMs + 45000;
              continue;
            }
            if (q.act === 'harassRich' || q.act === 'flee') continue; // harassment / running off from cops plays out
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
            if (q.officer && q.act !== 'fight' && q.act !== 'chase' && q.act !== 'harassGang') {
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
              const seenCriminal = people.find((o2) => ((o2.criminal && ['mugChase','mugging','stealChase','drive'].includes(o2.act)) || (o2.gang && (o2.violatedUntil || 0) > nowMs && (o2.act === 'fight' || o2.act === 'hostile'))) && !o2.dead && canSee(o2.x, o2.y) // v341 peaceful gang never chased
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
              if (q.gang && foe?.gang && foe.gang !== q.gang) q.violatedUntil = nowMs + 45000; // v341 still gang fighting
              if (q.officer && foe?.gang && (foe.violatedUntil || 0) <= nowMs) { q.act = 'walk'; q.fightWith = undefined; q.chasingDealer = false; q.speed = 2.1; const t2 = pickPoint(q.x, q.y); if (t2) { q.tx = t2[0]; q.ty = t2[1]; } if (foe.act === 'fight' && foe.fightWith === q) { foe.act = 'walk'; foe.fightWith = undefined; if (foe.homeX !== undefined) { foe.tx = foe.homeX; foe.ty = foe.homeY ?? foe.y; } } } // v341 cops don't kill peaceful gangsters
              else if (!foe || foe.dead || (nowMs >= q.actUntil && !(q.gang && foe.gang && q.gang !== foe.gang))) { q.act = 'walk'; q.fightWith = undefined; q.chasingDealer = false; if (q.officer) q.speed = 2.1;
                if ((q.dealer || q.gang) && q.homeX !== undefined) { q.tx = q.homeX; q.ty = q.homeY ?? q.y; }
                else { const t2 = pickPoint(q.x, q.y); if (t2) { q.tx = t2[0]; q.ty = t2[1]; } } }
              else {
                const dx = foe.x - q.x, dy = foe.y - q.y; const d = Math.hypot(dx, dy) || 1;
                q.angle = Math.atan2(dy, dx);
                if (q.gang) {
                  // v269: gang member SHOOTS his foe from range --
                  // close in past 24m, back off under 9m, strafe
                  // between shots. No more punching rivals/cops.
                  if (d > 24) { q.x += dx / d * 3.8 * dt; q.y += dy / d * 3.8 * dt; }
                  else if (d < 9) { q.x -= dx / d * 2.8 * dt; q.y -= dy / d * 2.8 * dt; }
                  else { const sd = (q.paceDir || 1); q.x += -dy / d * sd * 1.1 * dt; q.y += dx / d * sd * 1.1 * dt; }
                }
                else if (d > 2.6) { q.x += dx / d * 3.6 * dt; q.y += dy / d * 3.6 * dt; }
                else if (!q.lastHit || nowMs - q.lastHit > 700) {
                  q.lastHit = nowMs; foe.health -= foe.gang ? 1 : foe.officer ? 10 : (foe.dealer || foe.criminal) ? 12.5 : 12;
                  if (foe.health <= 0) { foe.dead = true; foe.act = 'dead'; foe.deadAt = nowMs; }
                }
              }
            }
          }
          // HARASSMENT v251 (his word): gangs harass rich people,
          // cops harass gangs.
          // Gang -> rich: up to 2 members crowd/shove a rich person
          // on/near their turf; rich cowers then flees, no damage,
          // no kill. Rich then left alone a minute; each member
          // cools down before doing it again.
          if (nowMs - harassCheckRef.current > 400) { harassCheckRef.current = nowMs; // v339 assignment check throttled
          {
            const pairs: { g: Person; r: Person; d: number }[] = [];
            for (const g of people) {
              if (g.dead || !g.gang || (g.act !== 'walk' && g.act !== 'stand')) continue;
              if (g.gangAggroUntil && g.gangAggroUntil > nowMs) continue; // busy jumping the player
              if (nowMs < (g.harassCooldownUntil || 0)) continue;
              for (const r of people) {
                if (!r.rich || r.dead || (r.act !== 'walk' && r.act !== 'stand' && r.act !== 'talk')) continue;
                if (nowMs < (r.harassedUntil || 0)) continue;
                const d = Math.hypot(r.x - g.x, r.y - g.y);
                if (d > 40) continue;
                if (g.homeX !== undefined && Math.hypot(r.x - g.homeX, r.y - (g.homeY ?? g.y)) > 100) continue; // on/near turf
                pairs.push({ g, r, d });
              }
            }
            pairs.sort((a, b) => a.d - b.d);
            for (const { g, r } of pairs) {
              if (g.act === 'harassRich') continue;
              if (people.filter((o2) => o2.act === 'harassRich' && o2.harassTarget === r).length >= 2) continue; // max 2 crowd one rich
              if (people.filter((o2) => o2.gang === g.gang && o2.act === 'harassRich').length >= 4) continue;
              g.act = 'harassRich'; g.harassTarget = r; g.actUntil = nowMs + 20000; g.route = undefined;
            }
          }
          }
          // Cop -> gang: an officer who SEES a peaceful gang member
          // (view cone / close, same as other police seeing) runs up
          // and shoves him; the member runs off, no damage. 1 cop
          // per member, max 2 cops harassing one gang at a time,
          // member left alone 90s, officer cools down 45s.
          if (nowMs - harassCheckRef.current > 400) { harassCheckRef.current = nowMs;
          {
            const pairs: { c: Person; g: Person; d: number }[] = [];
            for (const c of people) {
              if (c.dead || !c.officer || (c.act !== 'walk' && c.act !== 'stand')) continue;
              if (nowMs < (c.harassCooldownUntil || 0)) continue;
              for (const g of people) {
                if (g.dead || !g.gang || (g.act !== 'walk' && g.act !== 'stand')) continue;
                if (g.gangAggroUntil && g.gangAggroUntil > nowMs) continue;
                if (nowMs < (g.harassedUntil || 0)) continue;
                const d = Math.hypot(g.x - c.x, g.y - c.y);
                if (d > 42) continue;
                if (d >= 12) {
                  let da = Math.atan2(g.y - c.y, g.x - c.x) - c.angle;
                  while (da > Math.PI) da -= Math.PI * 2;
                  while (da < -Math.PI) da += Math.PI * 2;
                  if (Math.abs(da) >= Math.PI / 3) continue; // outside view cone
                }
                pairs.push({ c, g, d });
              }
            }
            pairs.sort((a, b) => a.d - b.d);
            for (const { c, g } of pairs) {
              if (c.act === 'harassGang') continue;
              if (people.some((o2) => o2.officer && o2.act === 'harassGang' && o2.harassTarget === g)) continue; // 1 cop per member
              if (people.filter((o2) => o2.officer && o2.act === 'harassGang' && (o2.harassTarget as Person | undefined)?.gang === g.gang).length >= 2) continue; // max 2 per gang
              c.act = 'harassGang'; c.harassTarget = g; c.actUntil = nowMs + 20000; c.route = undefined;
            }
          }
          }
          // v316 LAW scan: anybody violating -- criminal mugging/
          // stealing/driving stolen, gang fighting, dealer dealing
          // (talking a sale) -- dispatches the nearest cop car.
          if (nowMs - ((draw as any)._crimeScanAt || 0) > 600) {
            (draw as any)._crimeScanAt = nowMs;
            const violators = people.filter((q) => !q.dead && Math.hypot(q.x - hero.x, q.y - hero.y) < 190 && (
              (q.criminal && ['mugChase','mugging','stealChase','enterCar','drive'].includes(q.act)) ||
              (q.gang && (q.violatedUntil || 0) > nowMs && (q.act === 'fight' || q.act === 'hostile')) || // v341 only flagged violators dispatch
              (q.dealer && q.act === 'talk')))
              .sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y));
            if (violators.length) reportCrime(violators[0], violators[0].x, violators[0].y, violators[0].criminal ? 'criminal' : violators[0].gang ? 'gang-fight' : 'dealing');
          }
          perfMark('p_premain');
          // v503 PEOPLE WALK AROUND EACH OTHER (his order): nobody
          // walks through anybody. Every living person on foot near
          // the player keeps a body-width gap from every other --
          // overlapping pairs are pushed apart sideways, the moving
          // one taking most of the push so walkers flow around
          // standers/talkers instead of through them. People also
          // step around the player (fighters/chasers excluded --
          // they have to reach him). Seated/driving/dead excluded.
          {
            const foot503 = people.filter((q) => !q.dead && Math.hypot(q.x - hero.x, q.y - hero.y) < 170
              && !['driverSit','passengerSit','drive','passengerExit','enterCar','exitCar','drowning','pulledOut','knocked'].includes(q.act));
            const moving503 = (q: Person) => ['walk','flee','hostile','fight','copChase','copReturn','mugChase','stealChase','harassRich','harassGang'].includes(q.act);
            const MIN503 = 2.3;
            for (let a = 0; a < foot503.length; a++) {
              const qa = foot503[a];
              for (let b = a + 1; b < foot503.length; b++) {
                const qb = foot503[b];
                let dx = qb.x - qa.x, dy = qb.y - qa.y;
                let d = Math.hypot(dx, dy);
                if (d >= MIN503) continue;
                if (d < 0.01) { const ang = (a * 2.399 + b) % (Math.PI * 2); dx = Math.cos(ang); dy = Math.sin(ang); d = 1; }
                const push = Math.min(MIN503 - d, 1.4) / d;
                const wa = moving503(qa) && !moving503(qb) ? 0.85 : !moving503(qa) && moving503(qb) ? 0.15 : 0.5;
                qa.x -= dx * push * wa; qa.y -= dy * push * wa;
                qb.x += dx * push * (1 - wa); qb.y += dy * push * (1 - wa);
              }
              if (!carRef.current.driving && !['hostile','fight','mugging','mugChase','copChase','harassRich','harassGang'].includes(qa.act)) {
                const dx = qa.x - hero.x, dy = qa.y - hero.y; const d = Math.hypot(dx, dy);
                if (d > 0.01 && d < 2.5) { const push = Math.min(2.5 - d, 1.2) / d; qa.x += dx * push; qa.y += dy * push; }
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
            const prevQX = q.x, prevQY = q.y; const wasInWater = !q.dead && q.act !== 'driverSit' && q.act !== 'passengerSit' && q.act !== 'drive' && inWater(q.x, q.y); // v425
            if (!q.dead) {
              if (q.act !== 'walk' && q.act !== 'stand' && q.act !== 'talk') { q.route = undefined; q.waitingLight = false; }

              if (q.act === 'driverSit' || q.act === 'passengerSit') {
                // v316 driver / v423 passenger sitting visible in the vehicle
                const v = q.stealCar;
                if (!v || v.explodedAt || v.driving || v.stolen) { if (v && v.driver === q) v.driver = undefined; if (v && v.passenger === q) v.passenger = undefined; if (v && Array.isArray(v.occupants)) v.occupants = v.occupants.filter((o: any) => o !== q); q.act = 'flee'; q.actUntil = nowMs + 6000; const fp0 = fleePoint(q, hero.x, hero.y); if (fp0) { q.tx = fp0[0]; q.ty = fp0[1]; } else { q.tx = q.x + 40; q.ty = q.y + 25; } }
                else {
                  const side = q.doorSide || -1; // v338 -1 = LEFT/driver, +1 = right/passenger
                  const openSeat = v.kind === 'roadstersupercar' || v.kind === 'convertible' || v.kind === 'sidebyside' || v.kind === 'dunebuggy' || v.kind === 'rockcrawler';
                  const seatF = q.seatF !== undefined ? q.seatF : (v.kind === 'militarymotorcycle' || v.kind === 'policemotorcycle' || v.kind === 'cruisermotorcycle' || v.kind === 'trike' ||  v.kind === 'chopper' || v.kind === 'sportbike' || v.kind === 'dirtbike' || v.kind === 'scooter' || v.kind === 'moped' || v.kind === 'touringbicycle' || v.kind === 'bicycle' || v.kind === 'atv') ? -0.15 : v.kind === 'convertible' ? 0.25 : (v.kind === 'sidebyside' || v.kind === 'dunebuggy' || v.kind === 'rockcrawler') ? -0.3 : 1.05;
                  const seatL = q.seatL !== undefined ? q.seatL : (v.kind === 'militarymotorcycle' || v.kind === 'policemotorcycle' || v.kind === 'cruisermotorcycle' || v.kind === 'trike' ||  v.kind === 'chopper' || v.kind === 'sportbike' || v.kind === 'dirtbike' || v.kind === 'scooter' || v.kind === 'moped' || v.kind === 'touringbicycle' || v.kind === 'bicycle' || v.kind === 'atv') ? 0 : openSeat ? 0.55 : 0.58; // v425 inside cabin, not on roof edges
                  q.x = v.x + Math.cos(v.angle) * seatF + Math.sin(v.angle) * side * seatL;
                  q.y = v.y + Math.sin(v.angle) * seatF - Math.cos(v.angle) * side * seatL;
                  q.angle = v.angle;
                }
              } else if (q.act === 'passengerExit') {
                // v423 passenger / boat person climbs out, then flees
                const st = Math.max(0, Math.min(1, 1 - (q.actUntil - nowMs) / 1000));
                const se = st * st * (3 - 2 * st);
                q.x = (q.exitFromX ?? q.x) + ((q.exitX ?? q.x) - (q.exitFromX ?? q.x)) * se;
                q.y = (q.exitFromY ?? q.y) + ((q.exitY ?? q.y) - (q.exitFromY ?? q.y)) * se;
                q.angle = Math.atan2((q.exitY ?? q.y) - (q.exitFromY ?? q.y), (q.exitX ?? q.x) - (q.exitFromX ?? q.x));
                if (nowMs >= q.actUntil) { q.act = 'flee'; q.actUntil = nowMs + 8000; const fp = fleePoint(q, hero.x, hero.y); if (fp) { q.tx = fp[0]; q.ty = fp[1]; } else { q.tx = q.x + (q.x - hero.x) * 3; q.ty = q.y + (q.y - hero.y) * 3; } q.stealCar = undefined; }
              } else if (q.act === 'pulledOut') {
                // v316 yanked out of the car to the ground beside it
                const v = q.stealCar;
                if (v) {
                  const dp = doorPosFor(v, q.doorSide || 1);
                  const st = Math.max(0, Math.min(1, (1400 - (q.actUntil - nowMs)) / 900));
                  const seatF = (v.kind === 'militarymotorcycle' || v.kind === 'policemotorcycle' || v.kind === 'cruisermotorcycle' || v.kind === 'trike' ||  v.kind === 'chopper' || v.kind === 'sportbike' || v.kind === 'dirtbike' || v.kind === 'scooter' || v.kind === 'moped' || v.kind === 'touringbicycle' || v.kind === 'bicycle' || v.kind === 'atv') ? -0.15 : v.kind === 'convertible' ? 0.25 : 1.05, seatL = (v.kind === 'militarymotorcycle' || v.kind === 'policemotorcycle' || v.kind === 'cruisermotorcycle' || v.kind === 'trike' ||  v.kind === 'chopper' || v.kind === 'sportbike' || v.kind === 'dirtbike' || v.kind === 'scooter' || v.kind === 'moped' || v.kind === 'touringbicycle' || v.kind === 'bicycle' || v.kind === 'atv') ? 0 : v.kind === 'convertible' ? 0.5 : 0.95; // v356 rider sits center on the saddle
                  const sx0 = v.x + Math.cos(v.angle) * seatF + Math.sin(v.angle) * (q.doorSide || -1) * seatL;
                  const sy0 = v.y + Math.sin(v.angle) * seatF - Math.cos(v.angle) * (q.doorSide || -1) * seatL;
                  q.x = sx0 + (dp[0] + Math.sin(v.angle) * (q.doorSide || -1) * 1.6 - sx0) * st;
                  q.y = sy0 + (dp[1] - Math.cos(v.angle) * (q.doorSide || -1) * 1.6 - sy0) * st;
                  q.angle = v.angle + (q.doorSide || 1) * 1.2;
                }
                if (nowMs >= q.actUntil) { q.act = 'knocked'; q.actUntil = nowMs + 2200; }
              } else if (q.act === 'knocked') {
                if (nowMs >= q.actUntil) {
                  // gets up: brave ones fight the carjacker, rest run
                  if ((q.personality === 'busy' || q.personality === 'curious') && Math.hypot(q.x - hero.x, q.y - hero.y) < 30) { q.act = 'hostile'; q.actUntil = nowMs + 9000; }
                  else { q.act = 'flee'; q.actUntil = nowMs + 8000; const fp = fleePoint(q, hero.x, hero.y); if (fp) { q.tx = fp[0]; q.ty = fp[1]; } else { q.tx = q.x + (q.x - hero.x) * 3; q.ty = q.y + (q.y - hero.y) * 3; } }
                  q.stealCar = undefined;
                }
              } else if (q.act === 'copChase') {
                // v316 officer out of the cop car, chasing the violator
                // on foot -- player, criminal, gang, dealer, anybody
                const crime = crimeRef.current;
                const tgt: any = q.chaseTarget;
                const wSeen2 = wantedRef.current.level === 0 || nowMs - wantedRef.current.lastSeenAt < 4000; const tx2 = tgt ? tgt.x : wSeen2 ? hero.x : wantedRef.current.hotX + Math.cos(nowMs / 8000 + q.kind * 1.7 + (q.searchSeed || 0)) * wantedRef.current.hotR * 0.5, ty2 = tgt ? tgt.y : wSeen2 ? hero.y : wantedRef.current.hotY + Math.sin(nowMs / 8000 + q.kind * 1.7 + (q.searchSeed || 0)) * wantedRef.current.hotR * 0.5; // v485 search hot circle if (!tgt && wantedRef.current.level > 0) q.actUntil = Math.max(q.actUntil, nowMs + 20000);
                const dx = tx2 - q.x, dy = ty2 - q.y; const d = Math.hypot(dx, dy) || 1;
                q.angle = Math.atan2(dy, dx);
                const done = nowMs >= q.actUntil || (tgt && tgt.dead) || (!tgt && playerRef.current.deadUntil > nowMs) || d > 110 || !crime || crime.until <= nowMs || (tgt?.gang && (tgt.violatedUntil || 0) <= nowMs); // v341 peaceful gang: officer returns to car
                if (done) { if (!q.copCar) { const ix = people.indexOf(q); if (ix >= 0) people.splice(ix, 1); } else { q.act = 'copReturn'; q.actUntil = nowMs + 30000; } }
                else if (d > 3.1) { q.x += dx / d * 6.8 * dt; q.y += dy / d * 6.8 * dt; }
                else if (!q.lastHit || nowMs - q.lastHit > 800) {
                  q.lastHit = nowMs;
                  if (tgt) {
                    // caught him: fight (gang/criminal/dealer fight back)
                    q.act = 'fight'; q.fightWith = tgt; q.actUntil = nowMs + 30000;
                    tgt.act = 'fight'; tgt.fightWith = q; tgt.actUntil = nowMs + 30000;
                    if (crimeRef.current && crimeRef.current.violator === tgt) crimeRef.current = null;
                  } else {
                    // caught the player: punch, keep chasing while wanted
                    const pl2 = playerRef.current;
                    if (!pl2.deadUntil && pl2.protectUntil <= nowMs) { const ab = Math.min(pl2.armor, 5); pl2.armor -= ab; pl2.hp = Math.max(0, pl2.hp - (5 - ab)); pl2.hitAt = nowMs; if (pl2.hp <= 0) pl2.deadUntil = nowMs + 2500; }
                  }
                }
              } else if (q.act === 'copReturn') {
                // back to his cop car, door opens, gets in, patrol resumes
                const c = q.copCar;
                if (!c || c.explodedAt || c.onFire) { q.act = 'walk'; q.copCar = undefined; const t2 = pickPoint(q.x, q.y); if (t2) { q.tx = t2[0]; q.ty = t2[1]; } }
                else {
                  const dp = doorPosFor(c, q.doorSide || 1);
                  const dx = dp[0] - q.x, dy = dp[1] - q.y; const d = Math.hypot(dx, dy) || 1;
                  q.angle = Math.atan2(dy, dx);
                  if (d > 1.6 && nowMs < q.actUntil) { q.x += dx / d * 4.6 * dt; q.y += dy / d * 4.6 * dt; }
                  else {
                    startDoor(c, q.doorSide || 1, 'in');
                    c.officerOut = undefined; c.responding = false; c.resumeAt = nowMs + 1400;
                    q.dead = true; q.act = 'dead'; q.deadAt = 0; q.dropDone = true; // back in the car, off foot (no body/loot)
                    const idx = people.indexOf(q); if (idx >= 0) people.splice(idx, 1);
                  }
                }
              } else if (q.officer && q.copCar && (q.act === 'walk' || q.act === 'stand')) {
                // fight over / chase lost: head back to the cop car
                q.act = 'copReturn'; q.actUntil = nowMs + 30000;
              } else if (q.act === 'harassRich' || q.act === 'harassGang') {
                // run up and shove: gang crowds a rich person, cop
                // crowds a gang member. Shove only -- no damage.
                const tgt = q.harassTarget as Person | undefined;
                const stop = () => {
                  q.harassTarget = undefined;
                  q.harassCooldownUntil = nowMs + (q.officer ? 45000 : 25000);
                  if (q.gang && q.homeX !== undefined) { q.act = 'walk'; q.tx = q.homeX; q.ty = q.homeY ?? q.y; }
                  else { q.act = 'walk'; const t2 = pickPoint(q.x, q.y); if (t2) { q.tx = t2[0]; q.ty = t2[1]; } }
                };
                if (!tgt || tgt.dead || nowMs >= q.actUntil
                  || (q.act === 'harassRich' && (tgt.act === 'flee' || tgt.act === 'cower' || tgt.act === 'dead'))
                  || (q.act === 'harassGang' && (tgt.act === 'fight' || tgt.act === 'hostile' || tgt.act === 'flee'))) stop();
                else {
                  const dx = tgt.x - q.x, dy = tgt.y - q.y; const d = Math.hypot(dx, dy) || 1;
                  q.angle = Math.atan2(dy, dx);
                  if (d > 3.2) { q.x += dx / d * 4.6 * dt; q.y += dy / d * 4.6 * dt; }
                  else if (q.act === 'harassRich') {
                    // shove: rich cowers, then flees away from the gang
                    tgt.act = 'cower'; tgt.actUntil = nowMs + 2500; tgt.scaredBy = q;
                    tgt.angle = Math.atan2(q.y - tgt.y, q.x - tgt.x);
                    tgt.harassedUntil = nowMs + 60000;
                    q.act = 'stand'; q.actUntil = nowMs + 2000; q.harassTarget = undefined;
                    q.harassCooldownUntil = nowMs + 25000;
                  } else {
                    // shove: gang member runs off from the cop, then
                    // walks back to his turf (flee expiry goes home)
                    tgt.act = 'flee'; tgt.fleeFromCop = true; tgt.actUntil = nowMs + 7000;
                    tgt.tx = tgt.x + (tgt.x - q.x) / d * 70; tgt.ty = tgt.y + (tgt.y - q.y) / d * 70;
                    tgt.harassedUntil = nowMs + 90000;
                    q.act = 'stand'; q.actUntil = nowMs + 2000; q.harassTarget = undefined;
                    q.harassCooldownUntil = nowMs + 45000;
                  }
                }
              } else if (q.act === 'mugChase' || q.act === 'stealChase') {
                const tgt: any = q.act === 'mugChase' ? q.mugTarget : q.stealCar;
                if (!tgt || tgt.dead || (q.act === 'stealChase' && (tgt.driving || tgt.explodedAt)) || nowMs >= q.actUntil) {
                  q.act = 'walk'; q.nextCrime = nowMs + 15000; const target = pickPoint(q.x, q.y); if (target) { q.tx = target[0]; q.ty = target[1]; }
                } else {
                  const dx = tgt.x - q.x, dy = tgt.y - q.y; const d = Math.hypot(dx, dy) || 1;
                  q.angle = Math.atan2(dy, dx);
                  if (d > 3) { q.x += dx / d * 4.6 * dt; q.y += dy / d * 4.6 * dt; }
                  else if (q.act === 'mugChase') {
                    q.act = 'mugging'; q.actUntil = nowMs + 3000;
                    tgt.act = 'cower'; tgt.actUntil = nowMs + 3500;
                  } else {
                    q.act = 'enterCar'; q.actUntil = nowMs + 1400; // v289 door opens, he gets in, door closes
                    tgt.stolen = true;
                    startDoor(tgt, doorSideFor(tgt, q.x, q.y), 'in');
                  }
                }
              } else if (q.act === 'mugging') {
                if (q.mugTarget) q.angle = Math.atan2(q.mugTarget.y - q.y, q.mugTarget.x - q.x);
                if (nowMs >= q.actUntil) {
                  if (q.mugTarget && !q.mugTarget.dead) { q.mugTarget.act = 'flee'; q.mugTarget.actUntil = nowMs + 4000; q.mugTarget.tx = q.mugTarget.x + (q.mugTarget.x - q.x) * 3; q.mugTarget.ty = q.mugTarget.y + (q.mugTarget.y - q.y) * 3; }
                  q.act = 'flee'; q.actUntil = nowMs + 12000; q.crimeMode = 'steal'; q.nextCrime = nowMs + 20000;
                  const fp = fleePoint(q, hero.x, hero.y); if (fp) { q.tx = fp[0]; q.ty = fp[1]; }
                }
              } else if (q.act === 'enterCar' || q.act === 'exitCar') {
                const v = q.stealCar;
                if (!v) { q.act = 'walk'; }
                else {
                  const dp = doorPosFor(v, v.doorSide || 1);
                  const st = Math.max(0, Math.min(1, (1400 - (q.actUntil - nowMs) - 350) / 550));
                  if (q.act === 'enterCar') { q.x = dp[0] + (v.x - dp[0]) * st; q.y = dp[1] + (v.y - dp[1]) * st; }
                  else { q.x = v.x + (dp[0] - v.x) * st; q.y = v.y + (dp[1] - v.y) * st; }
                  q.angle = v.angle;
                  if (nowMs >= q.actUntil) {
                    if (q.act === 'enterCar') {
                      q.act = 'drive'; q.actUntil = nowMs + 25000; q.x = v.x; q.y = v.y;
                      const rp = roadPointNear(q.x, q.y, hero.x, hero.y, 30, 140);
                      if (rp) { q.tx = rp[0]; q.ty = rp[1]; }
                    } else {
                      v.stolen = false; q.stealCar = undefined;
                      q.act = 'flee'; q.actUntil = nowMs + 12000; q.crimeMode = 'mug'; q.nextCrime = nowMs + 30000;
                      const fp = fleePoint(q, hero.x, hero.y); if (fp) { q.tx = fp[0]; q.ty = fp[1]; }
                    }
                  }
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
                  // v499 stolen car steers around houses, never through
                  if (q.stealCar) {
                    q.stealCar.x = q.x; q.stealCar.y = q.y; q.stealCar.angle = q.angle;
                    if (!steerVehMove(q.stealCar, q.tx, q.ty, step)) { const rp2 = roadPointNear(q.x, q.y, hero.x, hero.y, 35, 130); if (rp2) { q.tx = rp2[0]; q.ty = rp2[1]; } }
                    q.x = q.stealCar.x; q.y = q.stealCar.y; q.angle = q.stealCar.angle;
                  } else { q.x += dx / d * step; q.y += dy / d * step; }
                }
                if (q.stealCar) { q.stealCar.x = q.x; q.stealCar.y = q.y; q.stealCar.angle = q.angle; }
                if (nowMs >= q.actUntil) {
                  // abandon car ON the road, reachable, then flee on foot
                  const rp = roadPointNear(q.x, q.y, q.x, q.y, 0, 60);
                  if (rp && q.stealCar) { q.stealCar.x = rp[0]; q.stealCar.y = rp[1]; q.stealCar.angle = q.angle; q.x = rp[0]; q.y = rp[1]; }
                  if (q.stealCar) { q.act = 'exitCar'; q.actUntil = nowMs + 1400; startDoor(q.stealCar, q.stealCar.doorSide || 1, 'out'); } // v289 door opens, he gets out, door closes
                  else { q.act = 'flee'; q.actUntil = nowMs + 12000; }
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
                  // v269: whole set SHOOTS him -- run in past 24m
                  // (or if a building blocks the shot), back off
                  // under 9m, strafe at shooting range
                  let shotBlocked = false;
                  for (let bd = 4; bd < d - 2; bd += 4) { if (inAnyBuilding(q.x + dx / d * bd, q.y + dy / d * bd)) { shotBlocked = true; break; } }
                  if (d > 24 || shotBlocked) { if (d > 3) { q.x += dx / d * 4.2 * dt; q.y += dy / d * 4.2 * dt; } }
                  else if (d < 9) { q.x -= dx / d * 2.8 * dt; q.y -= dy / d * 2.8 * dt; }
                  else { const sd = (q.paceDir || 1); q.x += -dy / d * sd * 1.2 * dt; q.y += dx / d * sd * 1.2 * dt; }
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
                else if (!q.lastHit || nowMs - q.lastHit > 800) { // v269: punches hurt his 100 HP too
                  q.lastHit = nowMs;
                  const pl2 = playerRef.current;
                  if (!pl2.deadUntil && pl2.protectUntil <= nowMs) { const ab = Math.min(pl2.armor, 5); pl2.armor -= ab; pl2.hp = Math.max(0, pl2.hp - (5 - ab)); pl2.hitAt = nowMs; if (pl2.hp <= 0) pl2.deadUntil = nowMs + 2500; } // v274 armor blocks punches too
                }
                if (nowMs >= q.actUntil) { q.act = 'walk'; const target = pickPoint(q.x, q.y); if (target) { q.tx = target[0]; q.ty = target[1]; } }
              } else if (q.act === 'cower') {
                if (nowMs >= q.actUntil) { const from = (q.scaredBy as Person | undefined) || hero; q.scaredBy = undefined; q.act = 'flee'; q.actUntil = nowMs + 4000; q.tx = q.x + (q.x - from.x) * 3; q.ty = q.y + (q.y - from.y) * 3; }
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
                  else if (q.rich) { const target = pickRichPoint(q.homeX ?? q.x, q.homeY ?? q.y) || (q.homeX !== undefined ? [q.homeX, q.homeY ?? q.y] : null); if (target) { q.tx = target[0]; q.ty = target[1]; } }
                  else { const target = pickPoint(q.x, q.y); if (target) { q.tx = target[0]; q.ty = target[1]; } } }
              } else if (q.act === 'talk' || q.act === 'stand' || q.act === 'chase') {
                if (q.act !== 'chase' && nowMs >= q.actUntil && !q.dealer) {
                  q.act = 'walk';
                  if (q.pro && q.homeX !== undefined) { q.tx = q.homeX; q.ty = q.homeY ?? q.y; }
                  else if (q.rich) { const target = pickRichPoint(q.homeX ?? q.x, q.homeY ?? q.y) || (q.homeX !== undefined ? [q.homeX, q.homeY ?? q.y] : null); if (target) { q.tx = target[0]; q.ty = target[1]; } }
                  else { const target = pickPoint(q.x, q.y); if (target) { q.tx = target[0]; q.ty = target[1]; } }
                }
              } else {
                const dx = q.tx - q.x, dy = q.ty - q.y; const d = Math.hypot(dx, dy);
                // normal walking follows the sidewalk/crosswalk
                // route; running/chasing/fleeing/fighting acts above
                // stay direct and may cross anywhere
                let moveX = q.tx, moveY = q.ty, moveSpeed = q.speed, arrived = d < 2;
                if (q.act === 'walk' && !arrived) {
                  // v496 max 2 route plans per frame; rest wait a
                  // frame instead of all replanning in one hitch
                  if (!q.route || Math.hypot(q.tx - (q.routeTx ?? q.tx), q.ty - (q.routeTy ?? q.ty)) > 15) {
                    const budget = ((draw as any)._planBudget ??= { at: 0, n: 0 });
                    if (budget.at !== nowMs) { budget.at = nowMs; budget.n = 0; }
                    if (budget.n < 2) { budget.n++; planRoute(q); }
                    else moveSpeed = 0;
                  }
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
                  } else if (q.rich) {
                    // rich stay in their downtown / rich neighborhood
                    const target = pickRichPoint(q.homeX ?? q.x, q.homeY ?? q.y) || (q.homeX !== undefined ? [q.homeX, q.homeY ?? q.y] : null);
                    if (target) { q.tx = target[0]; q.ty = target[1]; }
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
            // v425 WATER RULE: people never walk on water. Voluntary
            // movement into water is blocked at the shore (slide along
            // it); anyone already in water (boat exit, knocked in,
            // spawned there) drowns, body washes to shore, and the
            // ambulance/medic revive below brings them back.
            if (!q.dead && q.act !== 'driverSit' && q.act !== 'passengerSit' && q.act !== 'drive' && q.act !== 'passengerExit' && (q.act === 'drowning' || Math.hypot(q.x - hero.x, q.y - hero.y) < 170)) { // v496 far people skip water checks
              if (q.act === 'drowning') {
                const sx3 = q.shoreX ?? q.x, sy3 = q.shoreY ?? q.y;
                const dd = Math.hypot(sx3 - q.x, sy3 - q.y) || 1;
                const drift = Math.min(dd, 1.6 * dt);
                q.x += (sx3 - q.x) / dd * drift; q.y += (sy3 - q.y) / dd * drift;
                q.angle = Math.atan2(sy3 - q.y, sx3 - q.x);
                if (nowMs >= (q.drownUntil || 0)) {
                  q.x = sx3; q.y = sy3; q.tx = sx3; q.ty = sy3;
                  q.health = 0; q.dead = true; q.act = 'dead'; q.deadAt = nowMs; q.drowned = true;
                  q.onFire = false; q.dropDone = true; q.fightWith = undefined; q.stealCar = undefined;
                  document.title = 'DROWNED SHORE';
                }
              } else if (inWater(q.x, q.y)) {
                if (!wasInWater && q.act !== 'pulledOut' && q.act !== 'knocked') {
                  // walked/fled/chased into the shore: stop, slide, retarget on land
                  if (!inWater(q.x, prevQY)) q.y = prevQY;
                  else if (!inWater(prevQX, q.y)) q.x = prevQX;
                  else { q.x = prevQX; q.y = prevQY; }
                  const landPt = fleePoint(q, q.x + (q.x - prevQX) * 40, q.y + (q.y - prevQY) * 40) || pickPoint(q.x, q.y);
                  if (landPt) { q.tx = landPt[0]; q.ty = landPt[1]; }
                  if (q.act === 'walk' || q.act === 'flee') q.actUntil = Math.min(q.actUntil || nowMs + 4000, nowMs + 4000);
                } else {
                  // already in the water: drown, wash to nearest shore
                  let bestShore: number[] | null = null; let bestShoreD = Infinity;
                  for (const tt of terrainRef.current) {
                    if (!['water','river','lake','pond','ocean'].includes(tt.kind)) continue;
                    const poly = tt.polygon;
                    for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
                      const [ax, ay] = poly[b]; const [bx, by] = poly[a];
                      const dx = bx - ax, dy = by - ay; const len2 = dx * dx + dy * dy || 1;
                      const tt2 = Math.max(0, Math.min(1, ((q.x - ax) * dx + (q.y - ay) * dy) / len2));
                      const ex = ax + dx * tt2, ey = ay + dy * tt2;
                      const d = Math.hypot(q.x - ex, q.y - ey);
                      if (d < bestShoreD) {
                        const len = Math.sqrt(len2) || 1; const nx3 = -dy / len, ny3 = dx / len;
                        for (const side of [1, -1]) {
                          const lx = ex + nx3 * 2.6 * side, ly = ey + ny3 * 2.6 * side;
                          if (!rawInWater(lx, ly)) { bestShoreD = d; bestShore = [lx, ly]; }
                        }
                      }
                    }
                  }
                  q.shoreX = bestShore ? bestShore[0] : q.x; q.shoreY = bestShore ? bestShore[1] : q.y;
                  q.act = 'drowning'; q.drownUntil = nowMs + 3200; q.actUntil = q.drownUntil;
                  q.fightWith = undefined;
                  document.title = 'DROWNING';
                }
              }
            }
            if (q.onFire && !q.dead && q.fireAt && nowMs - q.fireAt > 6000) { q.onFire = false; } // survivor puts himself out after escaping the flame
            if (q.onFire && q.fireAt && nowMs - q.fireAt > 90000) { q.onFire = false; q.smoking = true; }
            const img = personSheet(q);
            if (q.act !== 'drive') pushOutOfHouse(q, 1.0); // v270: nobody on a house, whatever moved them
            if (!img || !img.complete) continue;
            if (q.act === 'drive') continue; // inside the stolen car
            if (q.flattened) continue; // v364 drawn squashed under vehicles in blood-pool pass
            const [sx, sy] = toScreen(q.x, q.y);
            const seatedKind = (q.act === 'driverSit' || q.act === 'passengerSit') ? (q.stealCar?.kind || '') : '';
            const openSeated = ['rowboat','fishingboat','speedboat','pontoon','yacht','sailboat','tugboat','cargoship','convertible','roadstersupercar','hotrod','classicracecar','classicroadster','vintageconvertible','classicmuscleroadster','prewarroadster','militaryjeep','golfcart','forklift','sidebyside','dunebuggy','rockcrawler','militarymotorcycle','policemotorcycle','cruisermotorcycle','trike','chopper','sportbike','dirtbike','scooter','moped','touringbicycle','bicycle','atv'].includes(seatedKind);
            const hiddenSeated = !!seatedKind && !openSeated; // v427 closed hide occupants (no window cutout); convertible/open show seated inside; count/exit/flee unchanged
            if (hiddenSeated) continue;
            const size = ((q.act === 'driverSit' || q.act === 'passengerSit') ? 2.7 : 4.4) * pxPerM;
            if (sx < -60 || sy < -60 || sx > w + 60 || sy > h + 60) continue;
            if (q.act !== 'driverSit' && q.act !== 'passengerSit' && !q.dead && q.act !== 'knocked') { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(sx, sy + size * 0.32, size * 0.3, size * 0.13, 0, 0, Math.PI * 2); ctx.fill(); } // v425 no shadow on roof; v430 dead grounded by tight pool, no offset shadow
            const row = rowFor(q.angle);
            const punchingBack = (!q.gang && q.act === 'hostile' && Math.hypot(q.x - hero.x, q.y - hero.y) <= 3.5) || (!q.gang && q.act === 'fight') || q.act === 'mugging' || ((q.act === 'harassRich' || q.act === 'harassGang') && !!q.harassTarget && Math.hypot(q.x - q.harassTarget.x, q.y - q.harassTarget.y) <= 3.6);
            const frame = punchingBack ? 4 + (Math.floor(nowMs / 180) % 4) : (q.gang && (q.act === 'hostile' || q.act === 'fight') && Math.hypot(q.x - hero.x, q.y - hero.y) <= 26) ? 0 : q.waitingLight ? 0 : q.dead || (q.act !== 'walk' && q.act !== 'flee' && q.act !== 'hostile' && q.act !== 'mugChase' && q.act !== 'stealChase' && q.act !== 'harassRich' && q.act !== 'harassGang' && q.act !== 'copChase' && q.act !== 'copReturn' && q.act !== 'pulledOut') ? 0 : Math.floor(nowMs / 150 + i * 2) % 4;
            if (q.onFire) {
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
            if (q.dead || q.act === 'knocked') {
              ctx.save(); ctx.translate(sx, sy); ctx.rotate(Math.PI / 2);
              ctx.drawImage(img, 0, row * 128, 128, 128, -size / 2, -size / 2, size, size);
              ctx.restore();
            } else if (q.act === 'drowning') {
              // v425 only head/shoulders above water, ripples + bubbles
              ctx.save();
              ctx.beginPath(); ctx.rect(sx - size / 2, sy - size / 2, size, size * 0.58); ctx.clip();
              ctx.drawImage(img, 0, row * 128, 128, 128, sx - size / 2, sy - size / 2 + Math.sin(nowMs / 160 + i) * size * 0.03, size, size);
              ctx.restore();
              for (let ri = 0; ri < 3; ri++) { ctx.strokeStyle = `rgba(210,240,255,${0.75 - ri * 0.2})`; ctx.lineWidth = Math.max(1.5, pxPerM * 0.16); ctx.beginPath(); ctx.ellipse(sx, sy + size * 0.10, size * (0.30 + ri * 0.16 + 0.04 * Math.sin(nowMs / 200 + ri)), size * (0.11 + ri * 0.06), 0, 0, Math.PI * 2); ctx.stroke(); }
              ctx.fillStyle = 'rgba(230,250,255,0.9)';
              for (let bi = 0; bi < 5; bi++) { ctx.beginPath(); ctx.arc(sx + Math.sin(nowMs / 130 + bi * 2.4) * size * 0.22, sy + size * 0.02 - ((nowMs / 9 + bi * 17) % 22), Math.max(1.5, size * 0.035), 0, Math.PI * 2); ctx.fill(); }
            } else {
              ctx.drawImage(img, frame * 128, row * 128, 128, 128, sx - size / 2, sy - size / 2, size, size);
            }
            if (!q.dead && (q.gang || (wantedRef.current.level >= 2 && (q.officer || q.wantedRole || (q.kind >= 134 && q.kind <= 149))))) {
              // v269/v485: gun in his hand, pointed where he faces --
              // pistol (half the set) or machine gun (other half),
              // same small shapes as the player's guns
              const ggun = q.gun || ((q.wantedRole === 'military' || q.wantedRole === 'swat' || (q.kind >= 134 && q.kind <= 149)) ? 2 : q.gang && q.kind % 2 !== 0 ? 2 : 1);
              const gx2 = sx + Math.cos(q.angle) * size * 0.13, gy2 = sy - Math.sin(q.angle) * size * 0.13;
              ctx.save(); ctx.translate(gx2, gy2); ctx.rotate(-q.angle);
              const u = size / 200;
              if (ggun === 2) {
                ctx.fillStyle = '#17171f';
                ctx.beginPath(); ctx.moveTo(-16*u,-5*u); ctx.lineTo(-4*u,-6*u); ctx.lineTo(-4*u,3*u); ctx.lineTo(-15*u,7*u); ctx.closePath(); ctx.fill();
                ctx.fillRect(-6*u, -7*u, 38*u, 9*u);
                ctx.fillStyle = '#343442'; ctx.fillRect(-6*u, -7*u, 38*u, 3.2*u);
                ctx.fillStyle = '#101016'; ctx.fillRect(32*u, -5.4*u, 20*u, 4.4*u); ctx.fillRect(50*u, -6.4*u, 4*u, 6.4*u);
                ctx.fillStyle = '#1d1d28';
                ctx.beginPath(); ctx.moveTo(12*u,2*u); ctx.lineTo(21*u,2*u); ctx.lineTo(25*u,19*u); ctx.lineTo(16*u,20*u); ctx.closePath(); ctx.fill();
                ctx.beginPath(); ctx.moveTo(-1*u,2*u); ctx.lineTo(7*u,2*u); ctx.lineTo(4*u,16*u); ctx.lineTo(-4*u,16*u); ctx.closePath(); ctx.fill();
                ctx.strokeStyle = '#101016'; ctx.lineWidth = 2.2*u;
                ctx.beginPath(); ctx.moveTo(2*u,-7*u); ctx.lineTo(4*u,-12*u); ctx.lineTo(22*u,-12*u); ctx.lineTo(24*u,-7*u); ctx.stroke();
              } else {
                ctx.fillStyle = '#14141a';
                ctx.beginPath(); ctx.moveTo(2*u,-2*u); ctx.lineTo(11*u,-2*u); ctx.lineTo(7*u,17*u); ctx.lineTo(-2*u,17*u); ctx.closePath(); ctx.fill();
                ctx.strokeStyle = '#14141a'; ctx.lineWidth = 2.4*u;
                ctx.beginPath(); ctx.arc(15*u, 3.5*u, 5*u, 0.15*Math.PI, 0.95*Math.PI); ctx.stroke();
                ctx.fillStyle = '#23232c'; ctx.fillRect(0, -7*u, 34*u, 8*u);
                ctx.fillStyle = '#3d3d4a'; ctx.fillRect(0, -7*u, 34*u, 3*u);
                ctx.fillStyle = '#101016'; ctx.fillRect(34*u, -6*u, 5*u, 6*u);
                ctx.fillRect(1*u, -10*u, 3*u, 3*u); ctx.fillRect(35*u, -9.5*u, 2.4*u, 2.5*u);
              }
              ctx.restore();
            }
            if ((q.act === 'talk' || q.act === 'panhandle' || q.act === 'solicit' || q.act === 'mugging' || q.act === 'harassRich' || q.act === 'harassGang' || q.act === 'copChase' || q.act === 'pulledOut' || (q.rich && q.act === 'cower')) && !q.dead) {
              ctx.fillStyle = 'rgba(255,255,255,0.92)';
              ctx.beginPath(); ctx.ellipse(sx + size * 0.32, sy - size * 0.52, size * 0.30, size * 0.20, 0, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = '#222'; ctx.font = `bold ${Math.max(9, size * 0.28)}px sans-serif`; ctx.textAlign = 'center';
              ctx.fillText(q.act === 'panhandle' || q.act === 'mugging' ? '$' : (q.act === 'harassRich' || q.act === 'harassGang' || q.act === 'cower' || q.act === 'copChase' || q.act === 'pulledOut') ? '!' : '...', sx + size * 0.32, sy - size * 0.42);
            }
          }
          // draw ambulance + medic
          const amb2 = ambulanceRef.current as typeof amb;
          if (amb2) {
            const ambImg = images.get('ambulance');
            if (ambImg && ambImg.complete) {
              const [ax, ay] = toScreen(amb2.x, amb2.y);
              const ambLen = 10.4 * pxPerM; // v496 ambulance visible ~8.7m, van class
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
                { const mp = { x: amb2.medicX, y: amb2.medicY }; pushOutOfHouse(mp, 1.0); amb2.medicX = mp.x; amb2.medicY = mp.y; }
              const [mx2, my2] = toScreen(amb2.medicX, amb2.medicY);
                const size = 4.4 * pxPerM;
                const row = rowFor(Math.atan2(amb2.target.y - amb2.medicY, amb2.target.x - amb2.medicX));
                const frame = amb2.stage === 'revive' ? 0 : Math.floor(nowMs / 150) % 4;
                ctx.drawImage(medicImg, frame * 128, row * 128, 128, 128, mx2 - size / 2, my2 - size / 2, size, size);
              }
            }
          }
            // pistol pickups, machine gun crates + his flame/smoke bullet animation (no line, no target)
          {
            const wp = weaponRef.current;

            // v275 kill drops: money stack + dropped gun on the ground
            for (const d of wp.drops) {
              const [sx, sy] = toScreen(d.x, d.y);
              if (sx < -90 || sy < -90 || sx > w + 90 || sy > h + 90) continue;
              const bob = Math.sin(nowMs / 280 + d.x) * Math.max(1.5, pxPerM * 0.18);
              const ps = Math.max(16, 2.0 * pxPerM);
              const pulse = 0.30 + 0.16 * Math.sin(nowMs / 220 + d.y);
              ctx.fillStyle = d.kind === 'money' ? `rgba(70,220,110,${pulse})` : `rgba(255,210,60,${pulse})`;
              ctx.beginPath(); ctx.ellipse(sx, sy + ps * 0.34, ps * 0.85, ps * 0.34, 0, 0, Math.PI * 2); ctx.fill();
              if (d.kind === 'money') {
                ctx.save(); ctx.translate(sx, sy + bob); ctx.rotate(-0.14);
                const pu = ps / 52;
                for (let i = 0; i < 3; i++) {
                  ctx.fillStyle = i === 2 ? '#3fae5a' : '#2c7a40';
                  ctx.fillRect((-20 + i * 2.4) * pu, (-8 - i * 4.4) * pu, 40 * pu, 17 * pu);
                  ctx.strokeStyle = '#17452a'; ctx.lineWidth = 1.8 * pu;
                  ctx.strokeRect((-20 + i * 2.4) * pu, (-8 - i * 4.4) * pu, 40 * pu, 17 * pu);
                }
                ctx.fillStyle = '#e8f6dc'; ctx.beginPath(); ctx.ellipse(4.8 * pu, -8.4 * pu, 8.4 * pu, 6.2 * pu, 0, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#17452a'; ctx.font = `bold ${15 * pu}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText('$', 4.8 * pu, -8 * pu);
                ctx.fillStyle = '#f2d16b'; ctx.fillRect(-2 * pu, -17.2 * pu, 13 * pu, 17 * pu); // money band
                ctx.restore();
                ctx.font = `bold ${Math.max(11, pxPerM * 1.6)}px sans-serif`; ctx.textAlign = 'center';
                ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.fillStyle = '#7dff9a';
                ctx.strokeText('$' + d.amount, sx, sy - ps * 0.78 + bob); ctx.fillText('$' + d.amount, sx, sy - ps * 0.78 + bob);
              } else {
                ctx.save(); ctx.translate(sx, sy + bob); ctx.rotate(-0.3);
                const pu = ps / (d.slot === 2 ? 78 : 52);
                ctx.fillStyle = '#14141a';
                if (d.slot === 2) {
                  ctx.beginPath(); ctx.moveTo(-36*pu,-3*pu); ctx.lineTo(-22*pu,-5*pu); ctx.lineTo(-22*pu,3*pu); ctx.lineTo(-35*pu,7*pu); ctx.closePath(); ctx.fill(); // stock
                  ctx.fillRect(-24*pu, -6*pu, 36*pu, 9*pu);
                  ctx.fillStyle = '#343442'; ctx.fillRect(-24*pu, -6*pu, 36*pu, 3*pu);
                  ctx.fillStyle = '#101016'; ctx.fillRect(12*pu, -4.4*pu, 24*pu, 4.4*pu); ctx.fillRect(34*pu, -5.4*pu, 5*pu, 6.4*pu);
                  ctx.fillStyle = '#1d1d28';
                  ctx.beginPath(); ctx.moveTo(-6*pu,3*pu); ctx.lineTo(3*pu,3*pu); ctx.lineTo(7*pu,18*pu); ctx.lineTo(-2*pu,19*pu); ctx.closePath(); ctx.fill(); // magazine
                  ctx.beginPath(); ctx.moveTo(-19*pu,3*pu); ctx.lineTo(-11*pu,3*pu); ctx.lineTo(-14*pu,16*pu); ctx.lineTo(-22*pu,16*pu); ctx.closePath(); ctx.fill(); // grip
                } else {
                  ctx.beginPath(); ctx.moveTo(-20*pu,-4*pu); ctx.lineTo(-11*pu,-4*pu); ctx.lineTo(-15*pu,15*pu); ctx.lineTo(-24*pu,15*pu); ctx.closePath(); ctx.fill(); // grip
                  ctx.strokeStyle = '#14141a'; ctx.lineWidth = 2.4*pu;
                  ctx.beginPath(); ctx.arc(-7*pu, 1.5*pu, 5*pu, 0.15*Math.PI, 0.95*Math.PI); ctx.stroke();
                  ctx.fillStyle = '#23232c'; ctx.fillRect(-20*pu, -9*pu, 34*pu, 8*pu);
                  ctx.fillStyle = '#3d3d4a'; ctx.fillRect(-20*pu, -9*pu, 34*pu, 3*pu);
                  ctx.fillStyle = '#101016'; ctx.fillRect(14*pu, -8*pu, 5*pu, 6*pu);
                }
                ctx.restore();
                ctx.font = `bold ${Math.max(10, pxPerM * 1.5)}px sans-serif`; ctx.textAlign = 'center';
                ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.fillStyle = '#ffd23c';
                const gl = d.slot === 2 ? 'MACHINE GUN' : 'PISTOL';
                ctx.strokeText(gl, sx, sy - ps * 0.78 + bob); ctx.fillText(gl, sx, sy - ps * 0.78 + bob);
              }
            }
            // car bomb pickups: dynamite bundle + timer, car lots
            // and auto shops; armed bomb blinks red on its car
            if (wp.carBombArmed && wp.carBombCar) { // blinking red light on the rigged car
              const [sx, sy] = toScreen(wp.carBombCar.x, wp.carBombCar.y);
              const armU = Math.min(pxPerM, 9); // label stays readable zoomed in or out
              if (Math.floor(nowMs / 300) % 2 === 0) {
                ctx.fillStyle = 'rgba(255,50,40,0.98)';
                ctx.beginPath(); ctx.arc(sx, sy - armU * 1.5, Math.max(3.5, armU * 0.42), 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2; ctx.stroke();
              }
              ctx.font = `bold ${Math.max(11, armU * 1.7)}px sans-serif`; ctx.textAlign = 'center';
              ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.fillStyle = '#ff7a5c';
              ctx.strokeText('ARMED', sx, sy - armU * 2.6); ctx.fillText('ARMED', sx, sy - armU * 2.6);
            }
            // grenades in flight / bouncing / rolling: shadow on
            // the ground, body lifts with height, spins, red blink
            // speeds up as the fuse runs down
            for (const gr of wp.grenades) {
              const [sx, sy] = toScreen(gr.x, gr.y);
              const gs = Math.max(9, 0.85 * pxPerM);
              ctx.fillStyle = 'rgba(0,0,0,0.4)';
              ctx.beginPath(); ctx.ellipse(sx, sy, gs * 0.42, gs * 0.18, 0, 0, Math.PI * 2); ctx.fill();
              ctx.save(); ctx.translate(sx, sy - gr.z * pxPerM * 0.55); ctx.rotate(gr.spin);
              ctx.fillStyle = '#4a5537'; ctx.beginPath(); ctx.ellipse(0, 0, gs * 0.34, gs * 0.46, 0, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = '#66754c'; ctx.beginPath(); ctx.ellipse(-gs * 0.11, -gs * 0.14, gs * 0.16, gs * 0.3, 0, 0, Math.PI * 2); ctx.fill();
              ctx.strokeStyle = 'rgba(20,26,14,0.8)'; ctx.lineWidth = Math.max(1, gs * 0.05);
              for (const yy of [-0.22, 0, 0.22]) { ctx.beginPath(); ctx.moveTo(-gs * 0.32, gs * yy); ctx.lineTo(gs * 0.32, gs * yy); ctx.stroke(); }
              ctx.beginPath(); ctx.moveTo(0, -gs * 0.44); ctx.lineTo(0, gs * 0.44); ctx.stroke();
              ctx.fillStyle = '#39422b'; ctx.fillRect(-gs * 0.13, -gs * 0.68, gs * 0.26, gs * 0.26);
              ctx.strokeStyle = '#c8c8c8'; ctx.lineWidth = Math.max(1.2, gs * 0.06);
              ctx.beginPath(); ctx.moveTo(gs * 0.13, -gs * 0.62); ctx.lineTo(gs * 0.42, -gs * 0.78); ctx.stroke();
              ctx.beginPath(); ctx.arc(gs * 0.5, -gs * 0.72, gs * 0.14, 0, Math.PI * 2); ctx.stroke();
              ctx.restore();
              const fuseLeft = 2200 - (nowMs - gr.at);
              if (fuseLeft < 900 && Math.floor(nowMs / (fuseLeft < 350 ? 70 : 160)) % 2 === 0) {
                ctx.fillStyle = 'rgba(255,50,40,0.95)';
                ctx.beginPath(); ctx.arc(sx, sy - gr.z * pxPerM * 0.55 - gs * 0.62, Math.max(2.4, gs * 0.13), 0, Math.PI * 2); ctx.fill();
              }
            }
            // v352 tank target reticle + dashed aim line from barrel
            if (wp.tankTargetOn && carRef.current.driving && (carRef.current.kind === 'tank' || carRef.current.kind === 'missilelauncher')) {
              const [tx2, ty2] = toScreen(wp.tankTargetX, wp.tankTargetY);
              const isMsl2 = carRef.current.kind === 'missilelauncher';
              const pvx2 = carRef.current.x + Math.cos(carRef.current.angle) * (isMsl2 ? 0.30 : -0.76), pvy2 = carRef.current.y + Math.sin(carRef.current.angle) * (isMsl2 ? 0.30 : -0.76);
              const aim2 = Math.atan2(wp.tankTargetY - carRef.current.y, wp.tankTargetX - carRef.current.x);
              const [bx2, by2] = toScreen(pvx2 + Math.cos(aim2) * (isMsl2 ? 4.6 : 5.6), pvy2 + Math.sin(aim2) * (isMsl2 ? 4.6 : 5.6));
              ctx.save();
              ctx.strokeStyle = 'rgba(255,60,40,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([7, 7]);
              ctx.beginPath(); ctx.moveTo(bx2, by2 - pxPerM * 0.55); ctx.lineTo(tx2, ty2); ctx.stroke(); ctx.setLineDash([]);
              const pr = pxPerM * (1.55 + 0.18 * Math.sin(nowMs / 160));
              ctx.strokeStyle = '#ff3c28'; ctx.lineWidth = 3.5;
              ctx.beginPath(); ctx.arc(tx2, ty2, pr, 0, Math.PI * 2); ctx.stroke();
              ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6;
              ctx.beginPath(); ctx.arc(tx2, ty2, pr + 3, 0, Math.PI * 2); ctx.stroke();
              ctx.strokeStyle = '#ff3c28'; ctx.lineWidth = 3;
              for (const [lx, ly] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) { ctx.beginPath(); ctx.moveTo(tx2 + lx * pr * 0.45, ty2 + ly * pr * 0.45); ctx.lineTo(tx2 + lx * pr * 1.35, ty2 + ly * pr * 1.35); ctx.stroke(); }
              ctx.fillStyle = '#ff3c28'; ctx.beginPath(); ctx.arc(tx2, ty2, 3.4, 0, Math.PI * 2); ctx.fill();
              if (isMsl2) { // tube count / reload under the reticle
                const readyIn = Math.max(0, (wp.missileTubes > 0 ? 3000 : 6000) - (nowMs - wp.missileAt));
                const lab = readyIn > 0 ? `RELOADING ${Math.ceil(readyIn / 1000)} · ${wp.missileTubes}/12` : `MISSILES ${wp.missileTubes}/12 · L1 FIRE`;
                ctx.font = `bold ${Math.max(11, pxPerM * 1.35)}px sans-serif`; ctx.textAlign = 'center';
                ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.fillStyle = readyIn > 0 ? '#ffd23c' : '#7dff6a';
                ctx.strokeText(lab, tx2, ty2 + pr + pxPerM * 1.9); ctx.fillText(lab, tx2, ty2 + pr + pxPerM * 1.9);
              }
              ctx.restore();
            }
            // rockets in flight v262: HIS animation picture --
            // white smoke cloud out the BACK, orange/yellow fire
            // streak to the FRONT, rocket body riding the fire tip
            for (const rk of wp.rockets) {
              const [sx, sy] = toScreen(rk.x, rk.y);
              ctx.save(); ctx.translate(sx, sy - pxPerM * 0.55); ctx.rotate(-rk.angle);
              const ru = Math.max(0.32, pxPerM * 0.048); // rocket sized to the hero, not bigger than him
              const fl = images.get('rocket-anim');
              if (fl && fl.complete && fl.naturalWidth) { const bw = pxPerM * 9.5 * (0.94 + 0.08 * Math.sin(nowMs / 40)), bh = bw * fl.naturalHeight / fl.naturalWidth; ctx.drawImage(fl, -bw * 0.9, -bh / 2, bw, bh); }
              ctx.fillStyle = '#5a6148'; ctx.fillRect(-16*ru, -5*ru, 30*ru, 10*ru);
              ctx.fillStyle = '#79825f'; ctx.fillRect(-16*ru, -5*ru, 30*ru, 3.4*ru);
              ctx.fillStyle = '#b03024'; ctx.beginPath(); ctx.moveTo(14*ru,-5*ru); ctx.lineTo(26*ru,0); ctx.lineTo(14*ru,5*ru); ctx.closePath(); ctx.fill();
              ctx.fillStyle = '#39422b';
              ctx.beginPath(); ctx.moveTo(-16*ru,-5*ru); ctx.lineTo(-24*ru,-13*ru); ctx.lineTo(-10*ru,-5*ru); ctx.closePath(); ctx.fill();
              ctx.beginPath(); ctx.moveTo(-16*ru,5*ru); ctx.lineTo(-24*ru,13*ru); ctx.lineTo(-10*ru,5*ru); ctx.closePath(); ctx.fill();
              ctx.restore();
            }
            // v355 missiles arcing to target: ground shadow, body
            // lifted by arc height, nose up then down, smoke trail
            for (const ms of wp.missiles) {
              const mt = Math.min(1, (nowMs - ms.at) / ms.dur);
              const mdist = Math.hypot(ms.tx - ms.sx, ms.ty - ms.sy);
              const mxp = ms.sx + (ms.tx - ms.sx) * mt, myp = ms.sy + (ms.ty - ms.sy) * mt;
              const mz = Math.sin(mt * Math.PI) * (6 + mdist * 0.18);
              const mang = Math.atan2(ms.ty - ms.sy, ms.tx - ms.sx);
              const [gx, gy] = toScreen(mxp, myp);
              ctx.fillStyle = 'rgba(0,0,0,0.35)';
              ctx.beginPath(); ctx.ellipse(gx, gy, pxPerM * 1.1, pxPerM * 0.4, 0, 0, Math.PI * 2); ctx.fill();
              const [sx, sy] = toScreen(mxp, myp);
              ctx.save(); ctx.translate(sx, sy - mz * pxPerM * 0.55); ctx.rotate(-mang - Math.cos(mt * Math.PI) * 0.55);
              const msc = 1 + mz * 0.035; ctx.scale(msc, msc);
              const mu = Math.max(0.5, pxPerM * 0.085);
              const fl2 = images.get('rocket-anim');
              if (fl2 && fl2.complete && fl2.naturalWidth) { const bw = pxPerM * 7.5, bh = bw * fl2.naturalHeight / fl2.naturalWidth; ctx.drawImage(fl2, -bw * 0.92, -bh / 2, bw, bh); }
              ctx.fillStyle = '#6a7057'; ctx.fillRect(-20*mu, -5.5*mu, 38*mu, 11*mu);
              ctx.fillStyle = '#8a9077'; ctx.fillRect(-20*mu, -5.5*mu, 38*mu, 3.6*mu);
              ctx.fillStyle = '#b03024'; ctx.beginPath(); ctx.moveTo(18*mu,-5.5*mu); ctx.lineTo(32*mu,0); ctx.lineTo(18*mu,5.5*mu); ctx.closePath(); ctx.fill();
              ctx.fillStyle = '#39422b';
              ctx.beginPath(); ctx.moveTo(-20*mu,-5.5*mu); ctx.lineTo(-30*mu,-15*mu); ctx.lineTo(-13*mu,-5.5*mu); ctx.closePath(); ctx.fill();
              ctx.beginPath(); ctx.moveTo(-20*mu,5.5*mu); ctx.lineTo(-30*mu,15*mu); ctx.lineTo(-13*mu,5.5*mu); ctx.closePath(); ctx.fill();
              ctx.restore();
            }
            // explosions: big fireball over the car + ring +
            // debris chunks blown outward (v268: it BLOWS UP)
            for (const bl of wp.blasts) {
              const t = (nowMs - bl.at) / 1100; if (t < 0 || t > 1) continue;
              const [sx, sy] = toScreen(bl.x, bl.y);
              const R = pxPerM * (3.2 + t * 2.9);
              ctx.fillStyle = `rgba(255,${Math.floor(170 - t * 110)},30,${(0.9 * (1 - t)).toFixed(3)})`;
              ctx.beginPath(); ctx.arc(sx, sy - pxPerM * 0.7, R, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = `rgba(255,235,170,${(0.95 * (1 - t)).toFixed(3)})`;
              ctx.beginPath(); ctx.arc(sx, sy - pxPerM * 0.7, R * 0.58, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = `rgba(70,66,62,${(0.55 * (1 - t)).toFixed(3)})`;
              ctx.beginPath(); ctx.arc(sx + R * 0.25, sy - pxPerM * 0.7 - R * 0.55, R * 0.5, 0, Math.PI * 2); ctx.fill();
              ctx.strokeStyle = `rgba(255,120,40,${(0.85 * (1 - t)).toFixed(3)})`; ctx.lineWidth = Math.max(3, pxPerM * 0.55);
              ctx.beginPath(); ctx.ellipse(sx, sy, R * 1.18, R * 0.54, 0, 0, Math.PI * 2); ctx.stroke();
              for (let di = 0; di < 14; di++) { // blown-off pieces flying out, falling
                const da = di * 2.399 + (bl.at % 7) * 0.31;
                const dd = pxPerM * (1.2 + t * (5 + (di % 5) * 1.2));
                const dx2 = sx + Math.cos(da) * dd;
                const dy2 = sy + Math.sin(da) * dd * 0.6 - Math.sin(Math.min(1, t * 1.15) * Math.PI) * pxPerM * (2.2 + (di % 4));
                ctx.fillStyle = di % 3 ? 'rgba(30,27,24,0.96)' : 'rgba(255,140,30,0.95)';
                ctx.save(); ctx.translate(dx2, dy2); ctx.rotate(da + t * 7);
                const ds = Math.max(2.5, pxPerM * (0.42 - t * 0.14));
                ctx.fillRect(-ds, -ds * 0.45, ds * 2, ds * 0.9); ctx.restore();
              }
            }
            // flamethrower flame stream v260: HIS flame pictures
            // (flame-anim-1/2 extracted from his reference image,
            // pink jet tail + orange/yellow head), bouncing back
            // and forth between the 2 frames to look animated.
            // Height lifts them off the ground, squash on the
            // bounce; smoke touches rise after.
            if (nowMs < wp.flameUntil) {
              // continuous long jet: his 2 flame pictures repeated
              // muzzle -> flameEnd (~26m), alternating every 110ms
              // (bounce back and forth), growing as they go out
              const dxj = Math.cos(wp.flameAim), dyj = Math.sin(wp.flameAim);
              const steps = 10;
              for (let i = steps - 1; i >= 0; i--) { // far first, near heads on top
                const d = 0.6 + (wp.flameEnd - 0.6) * (i / (steps - 1));
                const wob = Math.sin(nowMs / 70 + i * 2.1) * 0.22 * (d / 26);
                const jx = wp.flameX + dxj * d - dyj * wob, jy = wp.flameY + dyj * d + dxj * wob;
                const [sx, sy] = toScreen(jx, jy);
                const frame = ((i + Math.floor(nowMs / 110)) % 2) + 1;
                const img = images.get(`flame-anim-${frame}`);
                if (!img || !img.complete || !img.naturalWidth) continue;
                const bw = pxPerM * (3.2 + (d / 26) * 8.0); // big reference flames, growing out
                const bh = bw * img.naturalHeight / img.naturalWidth;
                ctx.save();
                ctx.globalAlpha = d > wp.flameEnd - 4 ? 0.75 : 0.94;
                ctx.translate(sx, sy - pxPerM * 0.45); ctx.rotate(-wp.flameAim);
                ctx.drawImage(img, -bw * 0.62, -bh / 2, bw, bh);
                ctx.restore();
              }
            }
            for (const fl of wp.flames) {
              const t = (nowMs - fl.at) / fl.life;
              if (t < 0 || t > 1) continue;
              const [sx, sy0] = toScreen(fl.x, fl.y);
              const sy = sy0 - fl.z * pxPerM * 0.55;
              const squash = fl.z < 0.12 && fl.vz < 0 ? 0.62 : 1;
              const frame = ((Math.floor(nowMs / 110) + (fl.seed > 0.5 ? 1 : 0)) % 2) + 1; // bounce 1<->2
              const img = images.get(`flame-anim-${frame}`);
              const flick = 0.9 + 0.18 * Math.sin(nowMs / 45 + fl.seed * 40);
              if (img && img.complete && img.naturalWidth) {
                const bw = pxPerM * (1.7 + t * 4.2) * flick; // grows as it flies, long stream
                const bh = bw * img.naturalHeight / img.naturalWidth * squash;
                ctx.save();
                ctx.globalAlpha = t < 0.75 ? 0.88 : Math.max(0, 0.88 * (1 - (t - 0.75) / 0.25));
                ctx.translate(sx, sy); ctx.rotate(-Math.atan2(fl.vy, fl.vx));
                ctx.drawImage(img, -bw * 0.62, -bh / 2, bw, bh); // head forward, pink tail behind
                ctx.restore();
              } else {
                const r = Math.max(2, pxPerM * (0.34 + t * 0.95) * flick);
                ctx.fillStyle = `rgba(255,125,15,${(0.72 * (1 - t * 0.5)).toFixed(3)})`;
                ctx.beginPath(); ctx.ellipse(sx, sy, r * 1.9, r * 0.8 * squash, Math.atan2(-fl.vy, fl.vx), 0, Math.PI * 2); ctx.fill();
              }
            }
            // animated smoke touches: puffs rise, expand, wobble, fade
            for (const sm of wp.smokes) {
              const t = (nowMs - sm.at) / sm.life;
              if (t < 0 || t > 1) continue;
              const [sx0, sy0] = toScreen(sm.x, sm.y);
              const wob = Math.sin(nowMs / 160 + sm.seed * 30) * pxPerM * 0.22 * t;
              const sx = sx0 + wob, sy = sy0 - sm.z * pxPerM * 0.55;
              const r = Math.max(3, pxPerM * (0.32 + t * 1.05));
              const grey = 95 + Math.floor(sm.seed * 55);
              ctx.fillStyle = `rgba(${grey},${grey},${grey + 6},${(0.34 * (1 - t)).toFixed(3)})`;
              ctx.beginPath(); ctx.ellipse(sx, sy, r * 1.15, r * 0.82, sm.seed * 2, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = `rgba(${grey + 35},${grey + 35},${grey + 40},${(0.22 * (1 - t)).toFixed(3)})`;
              ctx.beginPath(); ctx.ellipse(sx - r * 0.35, sy - r * 0.3, r * 0.62, r * 0.45, sm.seed * 3, 0, Math.PI * 2); ctx.fill();
            }
            // his animation at the muzzle: flame bullet -> smoke
            for (const sh of wp.shots) {
              if (sh.kind === 4) { // v262 rocket launch: fire front, smoke back
                const t = (nowMs - sh.at) / 560; if (t < 0 || t > 1) continue;
                const [sx, sy] = toScreen(sh.x, sh.y);
                ctx.save(); ctx.translate(sx, sy - pxPerM * 0.55); ctx.rotate(-sh.angle); ctx.globalAlpha = 1 - t * 0.75;
                const fire = images.get('rocket-fire');
                if (fire && fire.complete && fire.naturalWidth) { const bw = pxPerM * (4 + t * 5), bh = bw * fire.naturalHeight / fire.naturalWidth; ctx.drawImage(fire, -bw * 0.12, -bh / 2, bw, bh); } // fire out the front
                const smoke = images.get('rocket-smoke');
                if (smoke && smoke.complete && smoke.naturalWidth) { const bw = pxPerM * (3.4 + t * 4.4), bh = bw * smoke.naturalHeight / smoke.naturalWidth; ctx.save(); ctx.scale(-1, 1); ctx.drawImage(smoke, pxPerM * 1.2, -bh / 2, bw, bh); ctx.restore(); } // smoke out the back
                ctx.restore();
                continue;
              }
              const frame = Math.min(3, Math.floor((nowMs - sh.at) / (sh.kind === 5 ? 90 : 70))) + 1;
              const img = images.get(`${sh.kind === 5 ? 'shotgun-anim' : sh.kind === 2 ? 'mg-anim' : 'bullet-anim'}-${frame}`); // v263: shotgun uses his shotgun animation (starburst -> streak -> smoke), MG his MG one, pistol his first one
              if (!img || !img.complete || !img.naturalWidth) continue;
              const [sx, sy] = toScreen(sh.x, sh.y);
              const bw = (sh.kind === 5 ? [2.3, 2.7, 2.9, 3.1][frame - 1] : frame === 1 ? 1.3 : 1.8) * pxPerM; // v256 animation half size; shotgun blast bigger, smoke grows
              const bh = bw * img.naturalHeight / img.naturalWidth;
              ctx.save(); ctx.translate(sx, sy); ctx.rotate(-sh.angle);
              ctx.drawImage(img, -bw * (sh.kind === 5 ? (frame >= 3 ? 0.38 : 0.30) : 0.18), -bh / 2, bw, bh); // shotgun blast sits on the muzzle
              ctx.restore();
            }
            // v487 drip trail on the ground (over shadows so the
            // blood trail reads), fading out over ~30s
            for (const bt of wp.bloodTrail) {
              const age = performance.now() - bt.at;
              if (age > 30000) continue;
              const [tx2, ty2] = toScreen(bt.x, bt.y);
              if (tx2 < -40 || ty2 < -40 || tx2 > w + 40 || ty2 > h + 40) continue;
              const ts = bt.size * pxPerM;
              ctx.fillStyle = `rgba(145,8,14,${(age > 22000 ? 0.78 * (1 - (age - 22000) / 8000) : 0.78).toFixed(3)})`;
              ctx.beginPath(); ctx.ellipse(tx2, ty2, ts, ts * 0.62, bt.seed * 3, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = 'rgba(105,4,9,0.55)';
              ctx.beginPath(); ctx.ellipse(tx2 + ts * 0.55, ty2 + ts * 0.3, ts * 0.42, ts * 0.28, bt.seed * 5, 0, Math.PI * 2); ctx.fill();
            }
            // v487 blood splash in the air, over the bodies;
            // v489 wound DRIP drawn as a falling teardrop: pointed
            // top, round bottom, thin streak trailing UP to the
            // wound, stretching longer the faster it falls. It
            // reads dripping DOWN, never bubbling/boiling.
            for (const bd of wp.blood) {
              const [bx2, by2] = toScreen(bd.x, bd.y);
              if (bx2 < -40 || by2 < -40 || bx2 > w + 40 || by2 > h + 40) continue;
              const sy2 = by2 - bd.z * pxPerM * 0.55;
              const br = Math.max(1.8, bd.size * pxPerM);
              if (bd.drip) {
                const fall = Math.min(1, Math.abs(bd.vz) / 6);
                const streak = (0.20 + fall * 0.55) * pxPerM; // trail above the drop, toward the wound
                const grad = ctx.createLinearGradient(bx2, sy2 - streak, bx2, sy2);
                grad.addColorStop(0, 'rgba(150,8,14,0)');
                grad.addColorStop(1, 'rgba(150,8,14,0.85)');
                ctx.strokeStyle = grad; ctx.lineWidth = Math.max(1.6, br * 0.55); ctx.lineCap = 'round';
                ctx.beginPath(); ctx.moveTo(bx2, sy2 - streak); ctx.lineTo(bx2, sy2 - br * 0.4); ctx.stroke();
                const dw = br * 0.62, dh = br * (1.5 + fall * 0.9); // elongated teardrop
                ctx.fillStyle = 'rgba(165,10,16,0.97)';
                ctx.beginPath();
                ctx.moveTo(bx2, sy2 - dh); // pointed top
                ctx.quadraticCurveTo(bx2 + dw, sy2 - dh * 0.25, bx2 + dw * 0.92, sy2 + dh * 0.35);
                ctx.quadraticCurveTo(bx2 + dw * 0.55, sy2 + dh * 0.85, bx2, sy2 + dh * 0.85); // round bottom
                ctx.quadraticCurveTo(bx2 - dw * 0.55, sy2 + dh * 0.85, bx2 - dw * 0.92, sy2 + dh * 0.35);
                ctx.quadraticCurveTo(bx2 - dw, sy2 - dh * 0.25, bx2, sy2 - dh);
                ctx.fill();
                ctx.fillStyle = 'rgba(225,55,60,0.85)';
                ctx.beginPath(); ctx.ellipse(bx2 - dw * 0.32, sy2 + dh * 0.28, dw * 0.30, dh * 0.30, 0, 0, Math.PI * 2); ctx.fill();
                continue;
              }
              ctx.fillStyle = bd.seed < 0.3 ? 'rgba(190,14,20,0.95)' : 'rgba(150,8,14,0.95)';
              ctx.beginPath(); ctx.ellipse(bx2, sy2, br * (1 + Math.min(0.6, Math.abs(bd.vx) * 0.12)), br * 0.82, Math.atan2(-bd.vy, bd.vx), 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = 'rgba(220,40,45,0.8)';
              ctx.beginPath(); ctx.arc(bx2 - br * 0.3, sy2 - br * 0.3, br * 0.34, 0, Math.PI * 2); ctx.fill();
            }
            // v500 WHITE DOT BULLETS (his correction 2026-12-28:
            // "Go back to the original animation. But also use
            // white dots not circles dots. Gun supposed to shoot
            // dots out toward people. They supposed to represent
            // bullets flying at people so it look like shooting.
            // Not this" -- the v498 copper projectile is gone).
            // Original muzzle animation above stays as-is. Each
            // bullet in flight is a small plain white DOT (solid
            // fill, no outline ring, no casing/tip) travelling
            // toward whoever it was fired at, with two smaller
            // fading dots trailing behind so the flight reads.
            for (const b of wp.bullets) {
              const [sx, sy] = toScreen(b.x, b.y);
              if (sx < -30 || sy < -30 || sx > w + 30 || sy > h + 30) continue;
              const pellet = b.kind === 5;
              const r = Math.max(pellet ? 2.2 : 3, (pellet ? 0.13 : 0.18) * pxPerM);
              // trailing dots behind the flight path (screen y flips)
              for (let i = 2; i >= 1; i--) {
                const gap = i * 0.55 * pxPerM;
                ctx.fillStyle = `rgba(255,255,255,${(0.55 - i * 0.18).toFixed(2)})`;
                ctx.beginPath();
                ctx.arc(sx - b.dx * gap, sy + b.dy * gap, Math.max(1.2, r * (1 - i * 0.28)), 0, Math.PI * 2);
                ctx.fill();
              }
              ctx.fillStyle = '#ffffff';
              ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
            }
          }
        }
        perfMark('p_mainloop');
        // designed 24/7 gas station at every solo gas station in the world
        const gasImg = images.get('gas-station-247');
        if (gasImg && gasImg.complete) {
          for (const g of gasRef.current) {
            const [sx, sy] = toScreen(g.x, g.y);
            const size = 32 * pxPerM;
            if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
            // face the nearest street (v339: cached on the station,
            // was a full road scan per visible station per frame)
            let bestD = Infinity;
            let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
            if ((g as any)._nearX !== undefined) { nearX = (g as any)._nearX; nearY = (g as any)._nearY; }
            for (const line of [] as number[][][]) { // v339 dead scan removed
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
          (g as any)._nearX = nearX; (g as any)._nearY = nearY;
          ctx.save();
          ctx.translate(sx, sy);
          const ux = nearX - g.x; const uy = -(nearY - g.y); const ul = Math.hypot(ux, uy) || 1; ctx.rotate(0); // face south, front down
          drawBuilding3D(gasImg, 0, 0, size, 0.08);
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
            for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(whackImg, 0, 0, size, 0.08);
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
            for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(burgerImg, 0, 0, size, 0.08);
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
            for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(tacoImg, 0, 0, size, 0.08);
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
            for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(dizzyImg, 0, 0, size, 0.08);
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
            for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(pizzaImg, 0, 0, size, 0.08);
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
            for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(cfkImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(dinerImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(gasEatImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(policeImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(prisonImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(hospitalImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(fireImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(groceryImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(pharmacyImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(carLotImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(mallImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(motelImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(hotelImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(barImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(clubImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(airportImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(schoolImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(collegeImg, 0, 0, size, 0.08);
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
      // v325: old route buses now wear the NEW city bus design
      // (white/blue/green, CITY BUS, destination sign, roof AC pods);
      // Greyhound below stays Greyhound. Enterable city bus unchanged.
      const localBusImgs = ['citybus-white', 'citybus-white', 'citybus-blue', 'citybus-green'].map((k) => images.get(k));
      if (localBusImgs.some((im) => im && im.complete) && !undergroundRef.current) {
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
            let geom = routeGeomRef.current.get(coords);
            if (!geom || geom.oLat !== o.lat || geom.oLng !== o.lng) {
              const pts0 = coords.map(([lng, lat]) => [(lng - o.lng) * 111320 * Math.cos((o.lat * Math.PI) / 180), (lat - o.lat) * 110540] as [number, number]);
              let total0 = 0; const cum0 = [0];
              for (let s = 1; s < pts0.length; s++) { total0 += Math.hypot(pts0[s][0] - pts0[s-1][0], pts0[s][1] - pts0[s-1][1]); cum0.push(total0); }
              geom = { oLat: o.lat, oLng: o.lng, pts: pts0, cum: cum0, total: total0 };
              routeGeomRef.current.set(coords, geom);
            }
            const pts = geom.pts; const cum = geom.cum; const total = geom.total;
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
            const localBusImg = localBusImgs[ri % 4];
            if (!localBusImg || !localBusImg.complete) return;
            const size = Math.max(13.1 * pxPerM, 58); // v325 new city bus canvas 13.1m, visible ~11.9m, same as enterable
            if (sx < -size || sy < -size || sx > w + size || sy > h + size) return;
            ctx.save(); ctx.translate(sx, sy); ctx.rotate(-ang); // new sprite front faces east (old sprite faced north, needed +PI/2)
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
          drawBuilding3D(hockeyImg, 0, 0, size, 0.08);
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
          drawBuilding3D(funParkImg, 0, 0, size, 0.08);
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
          drawBuilding3D(ballparkImg, 0, 0, size, 0.08);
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
          drawBuilding3D(arenaImg, 0, 0, size, 0.08);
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
          drawBuilding3D(soccerImg, 0, 0, size, 0.08);
          ctx.restore();
        }
      }
      // Stadium on every stadium, biggest
      const stadiumImg = images.get('stadium');
      if (stadiumImg && stadiumImg.complete) {
        for (const g of stadiumRef.current) {
          const size = 46 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(stadiumImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(libraryImg, 0, 0, size, 0.08);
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
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(dollarImg, 0, 0, size, 0.08);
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
          drawBuilding3D(casinoImg, 0, 0, size, 0.08);
          ctx.restore();
        }
      }
      // Bank on every bank
      const bankImg = images.get('bank');
      if (bankImg && bankImg.complete) {
        for (const g of bankRef.current) {
          const size = 34 * pxPerM;
          let bestD = Infinity; let roadAngle = 0; let nearX = g.x; let nearY = g.y - 1;
          for (const line of [] as number[][][]) { // v339: was a full road scan per building per frame; result unused (buildings face south, rotate(0))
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
          drawBuilding3D(bankImg, 0, 0, size, 0.08);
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
          // v339: route geometry cached (was remapping thousands of
          // coords x4 buses x~100 routes every frame = GC lag)
          let geom = routeGeomRef.current.get(coords);
          if (!geom || geom.oLat !== o.lat || geom.oLng !== o.lng) {
            const pts0 = coords.map(([lng, lat]) => [(lng - o.lng) * 111320 * Math.cos((o.lat * Math.PI) / 180), (lat - o.lat) * 110540] as [number, number]);
            let total0 = 0; const segs0: number[] = [];
            for (let i = 0; i < pts0.length - 1; i++) { const L = Math.hypot(pts0[i+1][0]-pts0[i][0], pts0[i+1][1]-pts0[i][1]); segs0.push(L); total0 += L; }
            geom = { oLat: o.lat, oLng: o.lng, pts: pts0, segs: segs0, total: total0 };
            routeGeomRef.current.set(coords, geom);
          }
          const pts = geom.pts; const segs = geom.segs; const total = geom.total;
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
          vehiclesRef.current.push({x:bx,y:by,angle:Math.atan2(-Math.sin(ang),Math.cos(ang)),half:6.2} as any); // v497 route bus body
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
          vehiclesRef.current.push({x:bx,y:by,angle:Math.atan2(-Math.sin(ang),Math.cos(ang)),half:9} as any); // v497 train body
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
            { const [msx, msy] = toScreen(mx, my); const msz = 24 * pxPerM; if (msx < -msz || msy < -msz || msx > w + msz || msy > h + msz) continue; } // v339 cull before road scan
            if (nearestRoadPt(mx, my, roadsRef.current).d < 31 /* v497 24m mobile home: edge 19m+ off centerline, off street+sidewalk */) continue;
            if (terrainRef.current.some((tt) => ['water','river','lake','pond','ocean'].includes(tt.kind) && (()=>{let ins=false;const poly=tt.polygon;for(let a=0,b=poly.length-1;a<poly.length;b=a++){const [xi,yi]=poly[a];const [xj,yj]=poly[b];if(((yi>my)!==(yj>my))&&(mx<(xj-xi)*(my-yi)/(yj-yi)+xi))ins=!ins;}return ins;})())) continue;
            const [sx, sy] = toScreen(mx, my);
            const size = 24 * pxPerM;
            if (sx < -size || sy < -size || sx > w + size || sy > h + size) continue;
            ctx.save(); ctx.translate(sx, sy); ctx.rotate(0);
            drawBuilding3D(mobileImg, 0, 0, size, 0.08);
            ctx.restore();
          }
        }
      }
      // v486: red gas station pin/edge icon removed (stations stay)
      // v280 DAY-TO-NIGHT: tint over the world (dawn/day/dusk/
      // night), then streetlights, lit windows and headlights
      // glow on top. Night is dark blue but people/cars/streets
      // stay visible. Clock in the HUD under the minimap.
      {
        const hour = timeRef.current.h;
        const keys: Array<[number, number, number, number, number]> = [
          [0, 10, 18, 52, 0.50], [4.5, 10, 18, 52, 0.50], [6, 70, 50, 95, 0.38],
          [7, 255, 150, 70, 0.20], [8.5, 255, 195, 115, 0.06], [10, 0, 0, 0, 0],
          [16, 0, 0, 0, 0], [17.5, 255, 170, 90, 0.10], [19, 255, 110, 60, 0.26],
          [20, 52, 44, 102, 0.42], [21, 10, 18, 52, 0.50], [24, 10, 18, 52, 0.50],
        ];
        let ki = 0;
        while (ki < keys.length - 2 && hour >= keys[ki + 1][0]) ki++;
        const [h0, r0, g0, b0, a0] = keys[ki]; const [h1, r1, g1, b1, a1] = keys[ki + 1];
        const f = Math.min(1, Math.max(0, (hour - h0) / Math.max(0.01, h1 - h0)));
        const tintA = a0 + (a1 - a0) * f;
        if (tintA > 0.01) {
          ctx.fillStyle = `rgba(${Math.round(r0 + (r1 - r0) * f)},${Math.round(g0 + (g1 - g0) * f)},${Math.round(b0 + (b1 - b0) * f)},${tintA.toFixed(3)})`;
          ctx.fillRect(0, 0, w, h);
        }
        const dark = Math.min(1, tintA / 0.50); // 0 day .. 1 full night
        if (!undergroundRef.current) {
          // v309 cleaner grade: warm day wash, soft vignette always
          if (dark <= 0.22) { ctx.fillStyle = 'rgba(255,214,150,0.045)'; ctx.fillRect(0, 0, w, h); }
          const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.max(w, h) * 0.78);
          vg.addColorStop(0, 'rgba(6,10,24,0)');
          vg.addColorStop(1, `rgba(6,10,24,${(0.10 + 0.15 * dark).toFixed(3)})`);
          ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
        }
        if (dark > 0.22 && !undergroundRef.current) {
          const viewR = Math.max(w, h) / pxPerM / 2 + 40;
          // v309 street light glow: warm pool on the ground under
          // each lamp head, light cone from the head, wet streak
          {
            const poleH = Math.max(24, Math.min(58, 3.4 * pxPerM));
            const armLen = Math.max(14, Math.min(44, 2.7 * pxPerM));
            for (const lamp of streetLamps) {
              const gx = lamp.x + lamp.dx * 2.7, gy = lamp.y + lamp.dy * 2.7;
              const [sx, sy] = toScreen(gx, gy);
              const glowR = 12 * pxPerM;
              if (sx < -glowR || sy < -glowR - 70 || sx > w + glowR || sy > h + glowR) continue;
              const [bsx, bsy] = toScreen(lamp.x, lamp.y);
              const hx = bsx + lamp.dx * armLen, hy = bsy - poleH + (-lamp.dy) * armLen * 0.35;
              // cone from head down to the pool
              const cone = ctx.createLinearGradient(hx, hy, sx, sy);
              cone.addColorStop(0, `rgba(255,214,130,${(0.20 * dark).toFixed(3)})`);
              cone.addColorStop(1, 'rgba(255,214,130,0)');
              ctx.fillStyle = cone;
              ctx.beginPath(); ctx.moveTo(hx, hy);
              ctx.lineTo(sx - glowR * 0.62, sy); ctx.lineTo(sx + glowR * 0.62, sy);
              ctx.closePath(); ctx.fill();
              // warm pool (slightly squashed for the tilted view)
              ctx.save(); ctx.translate(sx, sy); ctx.scale(1, 0.82);
              const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, glowR);
              grad.addColorStop(0, `rgba(255,228,175,${(0.58 * dark).toFixed(3)})`);
              grad.addColorStop(0.45, `rgba(255,205,120,${(0.26 * dark).toFixed(3)})`);
              grad.addColorStop(1, 'rgba(255,196,100,0)');
              ctx.fillStyle = grad;
              ctx.beginPath(); ctx.arc(0, 0, glowR, 0, Math.PI * 2); ctx.fill();
              ctx.restore();
              // bright core at the lamp head
              const haloR = Math.max(10, 1.7 * pxPerM);
              const halo = ctx.createRadialGradient(hx, hy, 0, hx, hy, haloR);
              halo.addColorStop(0, `rgba(255,238,200,${(0.85 * dark).toFixed(3)})`);
              halo.addColorStop(1, 'rgba(255,230,170,0)');
              ctx.fillStyle = halo;
              ctx.beginPath(); ctx.arc(hx, hy, haloR, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = `rgba(255,246,215,${(0.98 * dark).toFixed(3)})`;
              ctx.beginPath(); ctx.arc(hx, hy, Math.max(2, 0.34 * pxPerM), 0, Math.PI * 2); ctx.fill();
            }
          }
          // lit windows on houses + stores
          let wins = 0;
          const litWindow = (wx: number, wy: number, seed: number) => {
            const [sx, sy] = toScreen(wx, wy);
            ctx.fillStyle = `rgba(255,196,92,${(0.20 * dark).toFixed(3)})`;
            ctx.fillRect(sx - Math.max(5, 1.5 * pxPerM), sy - Math.max(4, 1.1 * pxPerM), Math.max(10, 3 * pxPerM), Math.max(8, 2.2 * pxPerM));
            ctx.fillStyle = `rgba(255,205,110,${(0.90 * dark).toFixed(3)})`;
            const ww = Math.max(3, 1.15 * pxPerM), wh = Math.max(3, 0.85 * pxPerM);
            ctx.fillRect(sx - ww / 2, sy - wh / 2, ww, wh);
            wins++;
            void seed;
          };
          for (const r of houseRectsRef.current) {
            if (wins > 380) break;
            if (Math.abs(r.x - cx) > viewR || Math.abs(r.y - cy) > viewR) continue;
            const hash = Math.abs(Math.sin(r.x * 12.9898 + r.y * 78.233) * 43758.5453) % 1;
            const n = 2 + Math.floor(hash * 3);
            for (let wi = 0; wi < n; wi++) {
              const hx = r.x + ((((hash * (wi + 3) * 7.13) % 1) - 0.5) * r.half * 1.1);
              const hy = r.y + ((((hash * (wi + 5) * 3.71) % 1) - 0.5) * r.half * 1.1);
              litWindow(hx, hy, hash);
            }
          }
          for (const list of [gasRef.current, groceryRef.current, pharmacyRef.current, dollarRef.current, mallRef.current, hotelRef.current, barRef.current, clubRef.current]) {
            for (const g of list) {
              if (wins > 460) break;
              if (Math.abs(g.x - cx) > viewR || Math.abs(g.y - cy) > viewR) continue;
              for (let wi = -1; wi <= 1; wi++) litWindow(g.x + wi * 7, g.y - 6, wi);
            }
          }
          // headlights: cone + lamps in front of every vehicle
          const headlight = (veh: any, vx: number, vy: number, ang: number, frontD: number) => {
            if (!drawnVehicles.has(veh)) return; // v341 no sprite drawn = no cone/lamps
            // v506 helicopter/plane lights stay ON the aircraft: in
            // the air there is no car-style cone + pool left on the
            // ground under it -- just the lamp dots at its nose,
            // lifted with the body. Landed aircraft light normally.
            if (['policehelicopter','newshelicopter','medicalhelicopter','militaryhelicopter','tourhelicopter','cargohelicopter','smallplane','seaplane','jet','cargoplane','fighterjet','cropduster','glider','biplane'].includes(veh.kind) && (veh.alt || 0) > (veh.surfaceAlt || 0) + 0.6) {
              const adx = Math.cos(ang), ady = Math.sin(ang);
              const [abx, aby] = toScreen(vx + adx * frontD, vy + ady * frontD);
              const liftY = aby - (veh.alt || 0) * pxPerM * 0.55;
              if (abx < -40 || abx > w + 40 || liftY < -40 || liftY > h + 40) return;
              ctx.fillStyle = `rgba(255,246,205,${(0.95 * dark).toFixed(3)})`;
              for (const so of [-0.85, 0.85]) {
                ctx.beginPath(); ctx.arc(abx - ady * so * pxPerM, liftY + adx * so * pxPerM * 0.55, Math.max(2, 0.4 * pxPerM), 0, Math.PI * 2); ctx.fill();
              }
              return;
            }
            { const tNow = performance.now(); if (!veh._hlAt || tNow - veh._hlAt > 1000 || Math.hypot(vx - (veh._hlX ?? vx), vy - (veh._hlY ?? vy)) > 6) { veh._hlAt = tNow; veh._hlX = vx; veh._hlY = vy; veh._hlBlock = inAnyBuilding(vx, vy); } if (veh._hlBlock) return; } // v341 car hidden under a building = no orphan cone (cached 1s, perf)
            { const [hvx, hvy] = toScreen(vx, vy); const hm = 4 * pxPerM; if (hvx < -hm || hvx > w + hm || hvy < -hm || hvy > h + hm) return; } // v341 car itself on screen
            const dx = Math.cos(ang), dy = Math.sin(ang);
            const fx2 = vx + dx * frontD, fy2 = vy + dy * frontD;
            const ex = vx + dx * (frontD + 17), ey = vy + dy * (frontD + 17);
            const px3 = -dy, py3 = dx;
            const [sfx, sfy] = toScreen(fx2, fy2);
            const [sex, sey] = toScreen(ex, ey);
            const grad = ctx.createLinearGradient(sfx, sfy, sex, sey);
            grad.addColorStop(0, `rgba(255,240,190,${(0.36 * dark).toFixed(3)})`);
            grad.addColorStop(1, 'rgba(255,240,190,0)');
            ctx.fillStyle = grad;
            const [c1x, c1y] = toScreen(ex + px3 * 4.6, ey + py3 * 4.6);
            const [c2x, c2y] = toScreen(ex - px3 * 4.6, ey - py3 * 4.6);
            ctx.beginPath(); ctx.moveTo(sfx, sfy); ctx.lineTo(c1x, c1y); ctx.lineTo(c2x, c2y); ctx.closePath(); ctx.fill();
            // pool where the beam lands
            ctx.save(); ctx.translate(sex, sey); ctx.scale(1, 0.7);
            const poolR = Math.max(14, 4.4 * pxPerM);
            const pool = ctx.createRadialGradient(0, 0, 0, 0, 0, poolR);
            pool.addColorStop(0, `rgba(255,238,185,${(0.26 * dark).toFixed(3)})`);
            pool.addColorStop(1, 'rgba(255,238,185,0)');
            ctx.fillStyle = pool; ctx.beginPath(); ctx.arc(0, 0, poolR, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
            ctx.fillStyle = `rgba(255,246,205,${(0.95 * dark).toFixed(3)})`;
            for (const so of ((veh.kind === 'militarymotorcycle' || veh.kind === 'policemotorcycle' || veh.kind === 'cruisermotorcycle' || veh.kind === 'trike' ||  veh.kind === 'chopper' || veh.kind === 'sportbike' || veh.kind === 'dirtbike' || veh.kind === 'scooter' || veh.kind === 'moped' || veh.kind === 'touringbicycle' || veh.kind === 'bicycle' || veh.kind === 'atv') ? [0] : [-0.85, 0.85])) { // v356 bike: one center headlight
              const [hx2, hy2] = toScreen(fx2 + px3 * so, fy2 + py3 * so);
              ctx.beginPath(); ctx.arc(hx2, hy2, Math.max(2, 0.4 * pxPerM), 0, Math.PI * 2); ctx.fill();
            }
          };
          for (const v of allVehicles()) if (!v.explodedAt && v.kind !== 'rowboat' && v.kind !== 'fishingboat' && v.kind !== 'speedboat' && v.kind !== 'pontoon' && v.kind !== 'yacht' && v.kind !== 'sailboat' && v.kind !== 'tugboat' && v.kind !== 'cargoship') headlight(v, v.x, v.y, v.angle, v.kind === 'musclewagon' ? 2.85 : v.kind === 'sleepersedan' ? 2.65 : v.kind === 'gasser' ? 2.75 : v.kind === 'prostreet' ? 2.85 : v.kind === 'streetmachine' ? 2.75 : v.kind === 'hemicoupe' ? 2.75 : v.kind === 'bigblockcoupe' ? 2.75 : v.kind === 'ponycar' ? 2.55 : v.kind === 'mudtruck' ? 4.25 : v.kind === 'bajatruck' ? 4.05 : v.kind === 'monstertruck' ? 4.1 : v.kind === 'rockcrawler' ? 2.65 : v.kind === 'offroadtruck' ? 3.85 : v.kind === 'dunebuggy' ? 2.2 : v.kind === 'sidebyside' ? 2.35 : v.kind === 'atv' ? 1.75 : v.kind === 'bicycle' ? 1.25 : v.kind === 'touringbicycle' ? 1.30 : v.kind === 'moped' ? 1.45 : v.kind === 'scooter' ? 1.35 : v.kind === 'dirtbike' ? 1.60 : v.kind === 'sportbike' ? 1.55 : v.kind === 'chopper' ? 1.95 : v.kind === 'trike' ? 1.85 : v.kind === 'cruisermotorcycle' ? 1.65 : v.kind === 'classicrallycar' ? 2.7 : v.kind === 'prewarroadster' ? 2.8 : v.kind === 'classicmuscleroadster' ? 2.8 : v.kind === 'vintageconvertible' ? 2.8 : v.kind === 'vintagecoupe' ? 2.8 : v.kind === 'classicracecar' ? 2.75 : v.kind === 'classicgt' ? 2.8 : v.kind === 'classicroadster' ? 2.65 : v.kind === 'turbocoupe' ? 2.8 : v.kind === 'widebodycar' ? 2.85 : v.kind === 'stancecar' ? 2.8 : v.kind === 'rallycar' ? 2.75 : v.kind === 'dragcar' ? 2.95 : v.kind === 'driftcar' ? 2.7 : v.kind === 'streetracer' ? 2.65 : v.kind === 'utecoupe' ? 2.85 : v.kind === 'twodoorsedan' ? 2.8 : v.kind === 'shootingbrake' ? 2.9 : v.kind === 'grandtourer' ? 2.85 : v.kind === 'liftbackcoupe' ? 2.7 : v.kind === 'ttopcoupe' ? 2.7 : v.kind === 'fastbackcoupe' ? 2.75 : v.kind === 'hardtopcoupe' ? 2.8 : v.kind === 'coronervan' ? 3.7 : v.kind === 'hazmattruck' ? 4.9 : v.kind === 'firechiefsuv' ? 3.35 : v.kind === 'policemotorcycle' ? 1.55 : v.kind === 'swattruck' ? 3.9 : v.kind === 'telehandler' ? 3.0 : v.kind === 'backhoe' ? 3.7 : v.kind === 'steamroller' ? 3.1 : v.kind === 'wheelloader' ? 2.6 : v.kind === 'excavator' ? 2.3 : v.kind === 'bulldozer' ? 3.55 : v.kind === 'cranetruck' ? 4.55 : v.kind === 'cementmixer' ? 4.15 : v.kind === 'militarymotorcycle' ? 1.5 : v.kind === 'missilelauncher' ? 4.2 : v.kind === 'militaryambulance' ? 3.9 : v.kind === 'tank' ? 4.4 : v.kind === 'apc' ? 3.8 : v.kind === 'militaryjeep' ? 2.0 : v.kind === 'humvee' ? 2.85 : v.kind === 'hotrod' ? 2.65 : v.kind === 'classiccar' ? 2.85 : v.kind === 'lowrider' ? 2.9 : v.kind === 'supercar' ? 2.95 : v.kind === 'sportscar' ? 2.6 : v.kind === 'musclecar' ? 2.75 : v.kind === 'coupe' ? 2.6 : v.kind === 'convertible' ? 2.65 : v.kind === 'wagon' ? 2.7 : v.kind === 'hatchback' ? 2.2 : v.kind === 'electricsedan' ? 2.7 : v.kind === 'sportsedan' ? 2.7 : v.kind === 'luxurysedan' ? 2.75 : v.kind === 'fullsizesedan' ? 2.85 : v.kind === 'compactsedan' ? 2.25 : v.kind === 'militarytruck' ? 4.35 : v.kind === 'foodtruck' ? 3.75 : v.kind === 'citybus' ? 5.9 : v.kind === 'schoolbus' ? 5.6 : v.kind === 'deliverytruck' ? 3.25 : v.kind === 'mailtruck' ? 2.8 : v.kind === 'taxi' ? 2.55 : v.kind === 'threerowsuv' ? 3.25 : v.kind === 'electricsuv' ? 2.8 : v.kind === 'crossover' ? 2.65 : v.kind === 'policesuv' ? 3.35 : v.kind === 'offroadsuv' ? 2.95 : v.kind === 'luxurysuv' ? 3.15 : v.kind === 'fullsizesuv' ? 3.35 : v.kind === 'midsizesuv' ? 3.0 : v.kind === 'compactsuv' ? 2.75 : v.kind === 'forklift' ? 1.55 : v.kind === 'golfcart' ? 2.3 : v.kind === 'limousine' ? 4.7 : v.kind === 'hearse' ? 4.15 : v.kind === 'armoredtruck' ? 4.3 : v.kind === 'buckettruck' ? 4.3 : v.kind === 'streetsweeper' ? 4.3 : v.kind === 'garbagetruck' ? 4.3 : v.kind === 'rv' ? 4.5 : v.kind === 'minivan' ? 3.1 : (v.kind === 'cargovan' || v.kind === 'passengervan' || v.kind === 'conversionvan' || v.kind === 'icecream' || v.kind === 'newsvan') ? 3.6 : v.kind === 'semi' ? 3.6 : v.kind === 'boxtruck' ? 4.3 : v.kind === 'dumptruck' ? 4.85 : v.kind === 'towtruck' ? 4.15 : v.kind === 'flatbed' ? 4.9 : v.kind === 'pickuplong' || v.kind === 'pickupdually' ? 4.45 : v.kind === 'pickup' ? 3.9 : 3.2);
          for (const c of copCarsRef.current as any[]) if (!c.explodedAt) headlight(c, c.x, c.y, c.angle, 4.2);
          if (fireTruckRef.current) headlight(fireTruckRef.current, fireTruckRef.current.x, fireTruckRef.current.y, fireTruckRef.current.angle, 6);
        }
        // clock HUD
        if (clockRef.current) {
          const hh = Math.floor(hour), mm = Math.floor((hour - hh) * 60);
          const label = `${hour >= 6 && hour < 19 ? '☀' : '🌙'} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
          if (label !== timeRef.current.shown) { timeRef.current.shown = label; clockRef.current.textContent = label; }
        }
      }
      // v507 PLANE TOP LAYER (his order, again): a flying plane/heli
      // draws LAST over every world layer -- people, cars, traffic,
      // mobile homes, night tint, headlight cones, lamp glow.
      // Nothing on the ground ever draws over it. (Shadow stays on
      // the ground from the vehicle pass.)
      for (const a506 of airTop506) {
        ctx.save(); ctx.translate(a506.sx, a506.sy); ctx.rotate(-a506.angle);
        ctx.drawImage(a506.img, -a506.len / 2, -a506.len / 2, a506.len, a506.len);
        ctx.restore();
      }
      // L1 weapon wheel overlay: all 8 weapons, stick picks,
      // release L1 to equip. Dim = not picked up yet.
      if (weaponRef.current.wheelOpen) {
        const wpW = weaponRef.current;
        const names = [wpW.melee ? wpW.melee.toUpperCase() : 'FIST', 'PISTOL', 'MACHINE GUN', 'FLAME THROWER', 'ROCKET', 'SHOTGUN', 'GRENADE', 'CAR BOMB']; // melee replaces fist
        const ammo = [wpW.melee ? 'MELEE' : '', `${wpW.mag}/${fmtN(wpW.pistolAmmo)}`, `${wpW.mgMag}/${fmtN(wpW.mgAmmo)}`, `${wpW.flameTank}/${fmtN(wpW.flameFuel)}`, `${wpW.rocketMag}/${fmtN(wpW.rocketAmmo)}`, `${wpW.shotgunMag}/${fmtN(wpW.shotgunAmmo)}`, `${wpW.grenadeMag}/${fmtN(wpW.grenadeAmmo)}`, wpW.carBombArmed ? 'ARMED' : fmtN(wpW.carBombAmmo)];
        const owned = [true, wpW.hasPistol && wpW.pistolAmmo + wpW.mag > 0, wpW.hasMG && wpW.mgAmmo + wpW.mgMag > 0, wpW.hasFlame && wpW.flameFuel + wpW.flameTank > 0, wpW.hasRocket && wpW.rocketAmmo + wpW.rocketMag > 0, wpW.hasShotgun && wpW.shotgunAmmo + wpW.shotgunMag > 0, wpW.hasGrenade && wpW.grenadeAmmo + wpW.grenadeMag > 0, wpW.hasCarBomb && (wpW.carBombAmmo > 0 || wpW.carBombArmed)];
        const cxw2 = w / 2, cyw2 = h * 0.44;
        const R = Math.min(w, h) * 0.37, rIn = R * 0.40;
        const stepA = Math.PI * 2 / 8;
        ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 8; i++) {
          const a0 = -Math.PI / 2 + i * stepA - stepA / 2 + 0.035;
          const a1 = -Math.PI / 2 + i * stepA + stepA / 2 - 0.035;
          const sel = wpW.wheelSel === i;
          ctx.beginPath();
          ctx.arc(cxw2, cyw2, sel ? R * 1.07 : R, a0, a1);
          ctx.arc(cxw2, cyw2, rIn, a1, a0, true);
          ctx.closePath();
          ctx.fillStyle = sel ? (owned[i] ? 'rgba(255,210,60,0.92)' : 'rgba(200,90,70,0.85)') : owned[i] ? 'rgba(18,18,26,0.86)' : 'rgba(52,52,60,0.55)';
          ctx.fill();
          ctx.strokeStyle = sel ? '#ffffff' : 'rgba(255,255,255,0.5)'; ctx.lineWidth = sel ? 3.5 : 1.6; ctx.stroke();
          const am = -Math.PI / 2 + i * stepA;
          const lx = cxw2 + Math.cos(am) * R * 0.72, ly = cyw2 + Math.sin(am) * R * 0.72;
          drawWeaponIcon(i, lx, ly - R * 0.11, R * 0.0044, owned[i] ? 1 : 0.38); // picture on the slot
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.font = `bold ${Math.max(10, R * 0.092)}px sans-serif`;
          ctx.fillStyle = sel ? '#14141a' : owned[i] ? '#ffffff' : 'rgba(255,255,255,0.45)';
          const words = names[i].split(' ');
          if (words.length > 1) { ctx.fillText(words[0], lx, ly + R * 0.035); ctx.fillText(words.slice(1).join(' '), lx, ly + R * 0.125); }
          else ctx.fillText(names[i], lx, ly + R * 0.055);
          if (ammo[i]) { ctx.font = `bold ${Math.max(10, R * 0.09)}px sans-serif`; ctx.fillText(owned[i] ? ammo[i] : '—', lx, ly + (words.length > 1 ? R * 0.205 : R * 0.145)); }
          if (wpW.slot === i) { ctx.fillStyle = sel ? '#14141a' : '#ffd23c'; ctx.beginPath(); ctx.arc(lx, ly - R * 0.245, Math.max(3, R * 0.028), 0, Math.PI * 2); ctx.fill(); }
        }
        ctx.beginPath(); ctx.arc(cxw2, cyw2, rIn * 0.92, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(10,10,16,0.92)'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.stroke();
        drawWeaponIcon(wpW.wheelSel, cxw2, cyw2 - R * 0.15, R * 0.0052, owned[wpW.wheelSel] ? 1 : 0.4); // big picture of the picked weapon
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#ffd23c'; ctx.font = `bold ${Math.max(13, R * 0.13)}px sans-serif`;
        const selName = names[wpW.wheelSel].split(' ');
        if (selName.length > 1) { ctx.fillText(selName[0], cxw2, cyw2 + R * 0.035); ctx.fillText(selName.slice(1).join(' '), cxw2, cyw2 + R * 0.155); }
        else ctx.fillText(names[wpW.wheelSel], cxw2, cyw2 + R * 0.075);
        ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = `bold ${Math.max(10, R * 0.085)}px sans-serif`;
        ctx.fillText(owned[wpW.wheelSel] ? 'release L1' : 'not picked up', cxw2, cyw2 + R * (selName.length > 1 ? 0.26 : 0.20));
      }
        perfMark('buildingsTransport');
      // map hub (corner minimap): real streets + viewport box
      const hub = hubRef.current;
      if (hub && performance.now() - hubAtRef.current > 150) { // v339 minimap ~7fps is plenty, was full road redraw every frame
        hubAtRef.current = performance.now();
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
          // v486: red gas station minimap icon removed
          // v485 hot circle on the minimap: shrinks while he stays out
          if (wantedRef.current.level > 0 && wantedRef.current.hotR > 2) {
            const hx2 = S / 2 + (wantedRef.current.hotX - cx) * scale;
            const hy2 = S / 2 - (wantedRef.current.hotY - cy) * scale;
            hctx.fillStyle = 'rgba(255,40,40,0.16)'; hctx.beginPath(); hctx.arc(hx2, hy2, wantedRef.current.hotR * scale, 0, Math.PI * 2); hctx.fill();
            hctx.strokeStyle = '#ff2e2e'; hctx.lineWidth = 3; hctx.beginPath(); hctx.arc(hx2, hy2, wantedRef.current.hotR * scale, 0, Math.PI * 2); hctx.stroke();
          }
          // v492 GPS line + destination on the minimap
          if (gpsRef.current.active && gpsRef.current.route.length > 1) {
            hctx.beginPath();
            gpsRef.current.route.forEach(([rx, ry]: [number, number], i: number) => { const hx3 = S / 2 + (rx - cx) * scale; const hy3 = S / 2 - (ry - cy) * scale; if (i === 0) hctx.moveTo(hx3, hy3); else hctx.lineTo(hx3, hy3); });
            hctx.strokeStyle = '#1e9bff'; hctx.lineWidth = 5; hctx.lineJoin = 'round'; hctx.lineCap = 'round'; hctx.stroke();
            const gx3 = S / 2 + (gpsRef.current.x - cx) * scale, gy3 = S / 2 - (gpsRef.current.y - cy) * scale;
            hctx.beginPath(); hctx.arc(Math.max(10, Math.min(S - 10, gx3)), Math.max(10, Math.min(S - 10, gy3)), 9, 0, Math.PI * 2);
            hctx.fillStyle = gpsRef.current.color; hctx.fill(); hctx.strokeStyle = '#ffffff'; hctx.lineWidth = 3; hctx.stroke();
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
      // v464 big vehicle-name banner removed; name sits small under armor
      perfMark('rest');
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    const pointers = new Map<number, { x: number; y: number }>();
    let pinchDist = 0;
    const onDown = (e: PointerEvent) => {
      // v277: tap the pause menu -- tab, row (tap again = select), X close
      const pzT = pauseRef.current;
      if (pzT.open) {
        // v492 building icon tap (a real tap, not a map drag):
        // nearest icon to the finger wins; zoom buttons win over it
        const onBtn = pzT.rects.some((r: any) => (r.mapZoom || r.mapCenter) && e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h);
        if (!onBtn && pzT.tab === 1) {
          let bestIcon: any = null; let bestIconD = Infinity;
          for (const r of pzT.rects) {
            if (!r.mapIcon) continue;
            if (e.clientX < r.x || e.clientX > r.x + r.w || e.clientY < r.y || e.clientY > r.y + r.h) continue;
            const dd = Math.hypot(e.clientX - (r.x + r.w / 2), e.clientY - (r.y + r.h / 2));
            if (dd < bestIconD) { bestIconD = dd; bestIcon = r; }
          }
          if (bestIcon) {
            pzT.mapTap = { icon: bestIcon.mapIcon, x: e.clientX, y: e.clientY, at: performance.now() };
            canvas.setPointerCapture(e.pointerId);
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            return;
          }
        }
        for (const r of pzT.rects) {
          if (e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h) {
            if (r.close) pzT.open = false;
            else if (r.tab !== undefined) { pzT.tab = r.tab; pzT.sel = 0; pzT.msg = ''; }
            else if (r.mapZoom) pzT.mapZoom = Math.max(0.35, Math.min(6, pzT.mapZoom * (r.mapZoom > 0 ? 1.45 : 1 / 1.45))); // v489 + / - zoom
            else if (r.mapCenter) { pzT.mapPanX = 0; pzT.mapPanY = 0; } // v489 back to YOU
            else if (r.legend) { // v492 press legend type: show its closest buildings, framed with YOU
              if (r.legend === 'YOU' || pzT.mapFilter === r.legend) { pzT.mapFilter = ''; pzT.mapPanX = 0; pzT.mapPanY = 0; pzT.mapZoom = 1; pzT.msg = ''; }
              else {
                pzT.mapFilter = r.legend;
                if (r.nearest) {
                  const heroL = heroRef.current;
                  // frame YOU + the closest few of that type (the
                  // next ones only if they are not way farther)
                  const inc = (r.nearestList || [r.nearest]).filter((e2: any, i2: number) => i2 === 0 || e2.d <= Math.max(700, r.nearest.d * 1.9));
                  let minX = heroL.x, maxX = heroL.x, minY = heroL.y, maxY = heroL.y;
                  for (const e2 of inc) { minX = Math.min(minX, e2.g.x); maxX = Math.max(maxX, e2.g.x); minY = Math.min(minY, e2.g.y); maxY = Math.max(maxY, e2.g.y); }
                  pzT.mapPanX = (minX + maxX) / 2 - heroL.x; pzT.mapPanY = (minY + maxY) / 2 - heroL.y;
                  const needRange = Math.max((maxX - minX) * 1.45, (maxY - minY) * 1.2) + 320;
                  pzT.mapZoom = Math.max(0.35, Math.min(3, 1700 / needRange));
                  pzT.msg = r.legend + ' · CLOSEST ' + (r.nearest.d >= 1000 ? (r.nearest.d / 1000).toFixed(1) + 'km' : Math.round(r.nearest.d) + 'm') + ' · TAP ITS ICON = GPS';
                } else { pzT.mapPanX = 0; pzT.mapPanY = 0; pzT.msg = 'NO ' + r.legend + ' LOADED NEARBY'; }
              }
            }
            else if (r.mapDrag) { // v489 drag to pan, second finger pinches
              canvas.setPointerCapture(e.pointerId);
              pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinchDist = Math.hypot(a.x - b.x, a.y - b.y); }
            }
            else if (r.row !== undefined) { if (pzT.sel === r.row) pzT.act = true; else pzT.sel = r.row; }
            return;
          }
        }
        return;
      }
      // v274: tap the clerk window -- tap a tab to switch, tap a
      // row to pick it, tap the picked row again to buy/sell
      const indT = indoorRef.current;
      if (indT.active && indT.shopOpen) {
        for (const r of indT.shopRects) {
          if (e.clientX >= r.x && e.clientX <= r.x + r.w && e.clientY >= r.y && e.clientY <= r.y + r.h) {
            if (r.tab !== undefined) indT.shopTab = r.tab;
            else if (r.row !== undefined) {
              if (indT.shopSel === r.row) { inputRef.current.triangle = true; setTimeout(() => { inputRef.current.triangle = false; }, 220); }
              else indT.shopSel = r.row;
            }
            return;
          }
        }
      }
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
      const pzM = pauseRef.current;
      if (pzM.open) { // v489 pause map: drag pans, pinch zooms, world stays frozen
        if (pzM.mapTap && Math.hypot(e.clientX - pzM.mapTap.x, e.clientY - pzM.mapTap.y) > 12) pzM.mapTap = null; // v492 drag, not an icon press
        const dxM = e.clientX - prev.x, dyM = e.clientY - prev.y;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pzM.tab === 1) {
          if (pointers.size === 2) {
            const [a, b] = [...pointers.values()];
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            if (pinchDist > 0) pzM.mapZoom = Math.max(0.35, Math.min(6, pzM.mapZoom * (dist / pinchDist)));
            pinchDist = dist;
          } else if (pzM.mapScale > 0) {
            pzM.mapPanX = Math.max(-2600, Math.min(2600, pzM.mapPanX - dxM / pzM.mapScale));
            pzM.mapPanY = Math.max(-2600, Math.min(2600, pzM.mapPanY + dyM / pzM.mapScale));
          }
        }
        return;
      }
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
      } else if (carRef.current.driving && (carRef.current.kind === 'tank' || carRef.current.kind === 'missilelauncher') && weaponRef.current.tankTargetOn) {
        const pxPerM = view.tilePx / TILE_M; // v352/v355 drag aims the tank/missile target
        weaponRef.current.tankTargetX += dx / pxPerM;
        weaponRef.current.tankTargetY -= dy / pxPerM;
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
      const pzU = pauseRef.current;
      if (pzU.open && pzU.mapTap) {
        const tap = pzU.mapTap; pzU.mapTap = null;
        if (e.type !== 'pointercancel' && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= 14 && performance.now() - tap.at < 900) {
          const gps = gpsRef.current;
          if (gps.active && gps.label === tap.icon.label && Math.hypot(gps.x - tap.icon.x, gps.y - tap.icon.y) < 2) {
            gps.active = false; gps.route = []; pzU.msg = 'GPS OFF'; // press the same icon again to cancel
          } else {
            setGps(tap.icon.label, tap.icon.glyph, tap.icon.color, tap.icon.x, tap.icon.y);
            pzU.open = false; // GPS line pops up in the game
            weaponRef.current.msg = 'GPS → ' + tap.icon.label; weaponRef.current.msgUntil = performance.now() + 3000;
          }
        }
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const pzW = pauseRef.current;
      if (pzW.open && pzW.tab === 1) { pzW.mapZoom = Math.max(0.35, Math.min(6, pzW.mapZoom * (e.deltaY < 0 ? 1.18 : 0.85))); return; } // v489 wheel zooms pause map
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
    <div className="fixed inset-0 bg-[#7d9a55] select-none"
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
        className="shop-hide fixed top-3 right-3 w-[132px] h-[132px] rounded-full border-2 border-black/70 shadow-lg pointer-events-none"
        aria-label="Map hub"
      />
      {/* game controller: joystick + RUN */}
      <div
        ref={joyRef}
        className="shop-hide fixed bottom-8 left-4 landscape:bottom-3 landscape:scale-[0.8] landscape:origin-bottom-left w-[172px] h-[172px] rounded-full bg-black/35 border-2 border-white/50 touch-none select-none"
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
      <div className="shop-hide fixed bottom-6 right-4 landscape:bottom-2 landscape:scale-[0.72] landscape:origin-bottom-right w-[232px] h-[232px] select-none" aria-label="PlayStation buttons">
        <button
          className="absolute left-1/2 top-0 -ml-[43px] w-[86px] h-[86px] rounded-full bg-black/55 border-2 border-emerald-400 text-emerald-400 text-[36px] font-bold touch-none active:bg-emerald-400/40"
          aria-label="Triangle enter exit"
          onPointerDown={() => { inputRef.current.triangle = true; }}
          onPointerUp={() => { inputRef.current.triangle = false; }}
          onPointerLeave={() => { inputRef.current.triangle = false; }}
        >△</button>
        <button
          className="absolute right-0 top-1/2 -mt-[43px] w-[86px] h-[86px] rounded-full bg-black/55 border-2 border-red-500 text-red-500 text-[36px] font-bold touch-none active:bg-red-500/40"
          aria-label="Circle look back"
          onPointerDown={() => { inputRef.current.circleBtnTouch = true; }}
          onPointerUp={() => { inputRef.current.circleBtnTouch = false; }}
          onPointerLeave={() => { inputRef.current.circleBtnTouch = false; }}
        >○</button>
        <button
          className="absolute left-1/2 bottom-0 -ml-[43px] w-[86px] h-[86px] rounded-full bg-black/55 border-2 border-sky-400 text-sky-400 text-[36px] font-bold touch-none active:bg-sky-400/40"
          aria-label="Cross jump or handbrake"
          onPointerDown={() => { inputRef.current.xTouch = true; if (!carRef.current.driving) inputRef.current.jumpAt = performance.now(); }}
          onPointerUp={() => { inputRef.current.xTouch = false; }}
          onPointerLeave={() => { inputRef.current.xTouch = false; }}
        >✕</button>
        <button
          className="absolute left-0 top-1/2 -mt-[43px] w-[86px] h-[86px] rounded-full bg-black/55 border-2 border-pink-400 text-pink-400 text-[30px] font-bold touch-none active:bg-pink-400/40"
          aria-label="Square reload"
          onPointerDown={() => { inputRef.current.reloadAt = performance.now(); }}
        >□</button>
        <button
          className="shop-hide absolute right-0 -top-[62px] w-[72px] h-[52px] rounded-full bg-black/55 border-2 border-white/70 text-white text-[24px] font-bold touch-none active:bg-white/40"
          aria-label="R2 shoot or gas"
          onPointerDown={() => { inputRef.current.r2Touch = true; if (!carRef.current.driving) inputRef.current.punchAt = performance.now(); }}
          onPointerUp={() => { inputRef.current.r2Touch = false; }}
          onPointerLeave={() => { inputRef.current.r2Touch = false; }}
        >R2</button>
        <button
          className="shop-hide absolute left-0 -top-[62px] w-[72px] h-[52px] rounded-full bg-black/55 border-2 border-white/70 text-white text-[24px] font-bold touch-none active:bg-white/40"
          aria-label="L1 weapon wheel or shoot from vehicle"
          onPointerDown={() => { inputRef.current.l1Touch = true; }}
          onPointerUp={() => { inputRef.current.l1Touch = false; }}
          onPointerLeave={() => { inputRef.current.l1Touch = false; }}
        >L1</button>
        <button
          className="shop-hide absolute left-0 -top-[122px] w-[72px] h-[52px] rounded-full bg-black/55 border-2 border-amber-300 text-amber-300 text-[24px] font-bold touch-none active:bg-amber-300/40"
          aria-label="L2 aim or brake"
          onPointerDown={() => { inputRef.current.l2Touch = true; }}
          onPointerUp={() => { inputRef.current.l2Touch = false; }}
          onPointerLeave={() => { inputRef.current.l2Touch = false; }}
          onPointerCancel={() => { inputRef.current.l2Touch = false; }}
        >L2</button>
        <button
          className="shop-hide absolute left-[80px] -top-[62px] w-[72px] h-[52px] rounded-full bg-black/55 border-2 border-white/70 text-white text-[24px] font-bold touch-none active:bg-white/40"
          aria-label="R3 zoom"
          onPointerDown={() => { inputRef.current.r3Touch = true; }}
>R3</button>
        <button className="shop-hide absolute left-0 -top-[182px] w-[72px] h-[46px] rounded-full bg-black/55 border-2 border-white/50 text-white text-[18px] font-bold touch-none active:bg-white/40" aria-label="L3 run or horn"
          onPointerDown={() => { inputRef.current.l3Touch = true; if (carRef.current.driving) { weaponRef.current.msg = 'HORN'; weaponRef.current.msgUntil = performance.now() + 900; } }} onPointerUp={() => { inputRef.current.l3Touch = false; }} onPointerLeave={() => { inputRef.current.l3Touch = false; }}>L3</button>
        <button className="shop-hide absolute right-0 -top-[122px] w-[72px] h-[52px] rounded-full bg-black/55 border-2 border-white/50 text-white text-[18px] font-bold touch-none active:bg-white/40" aria-label="Select camera"
          onPointerDown={() => { inputRef.current.camKey = true; }}>CAM</button>
      </div>
      <button
        ref={weaponHudRef}
        onClick={() => { const wp = weaponRef.current; const order = [0, ...(wp.hasPistol && wp.pistolAmmo + wp.mag > 0 ? [1] : []), ...(wp.hasMG && wp.mgAmmo + wp.mgMag > 0 ? [2] : []), ...(wp.hasFlame && wp.flameFuel + wp.flameTank > 0 ? [3] : []), ...(wp.hasRocket && wp.rocketAmmo + wp.rocketMag > 0 ? [4] : []), ...(wp.hasShotgun && wp.shotgunAmmo + wp.shotgunMag > 0 ? [5] : []), ...(wp.hasGrenade && wp.grenadeAmmo + wp.grenadeMag > 0 ? [6] : []), ...(wp.hasCarBomb && (wp.carBombAmmo > 0 || wp.carBombArmed) ? [7] : [])]; wp.slot = order[(order.indexOf(wp.slot) + 1) % order.length] ?? 0; wp.reloading = false; }}
        className="shop-hide fixed left-3 top-3 bg-black/70 text-white font-bold px-4 py-2 rounded-full border-2 border-white/40"
        aria-label="Weapon: tap to switch between fist or melee, pistol, machine gun, flamethrower, rocket launcher, shotgun, grenade and car bomb"
      >FIST</button>
      <button
        onClick={() => { const pl = playerRef.current; if (pl.hp < 100 && pl.healthPacks > 0) { pl.healthPacks--; pl.hp = Math.min(100, pl.hp + 50); weaponRef.current.msg = 'HEALTH +50'; weaponRef.current.msgUntil = performance.now() + 2000; } else if (pl.hp < 100 && pl.food > 0) { pl.food--; pl.hp = Math.min(100, pl.hp + 25); weaponRef.current.msg = 'FOOD +25'; weaponRef.current.msgUntil = performance.now() + 2000; } }}
        className="shop-hide fixed left-3 top-[62px] w-[200px] bg-black/70 border-2 border-white/40 rounded-2xl px-2.5 py-1.5 text-left"
        aria-label="Life and armor bars, tap to use health pack or food"
      >
        <div ref={lifeTextRef} className="text-white text-[12px] font-bold leading-none mb-1">LIFE 100/100 · $500</div>
        <div className="w-full h-[12px] bg-white/20 rounded-full overflow-hidden">
          <div ref={lifeBarRef} className="h-full rounded-full" style={{ width: '100%', background: '#37d353' }} />
        </div>
        <div ref={armorTextRef} className="text-sky-200 text-[11px] font-bold leading-none mt-1.5 mb-1">ARMOR 0/100</div>
        <div className="w-full h-[9px] bg-white/20 rounded-full overflow-hidden">
          <div ref={armorBarRef} className="h-full rounded-full" style={{ width: '0%', background: '#38bdf8' }} />
        </div>
      </button>
      <div ref={vehNameRef} className="shop-hide fixed left-4 top-[140px] leading-tight whitespace-nowrap pointer-events-none" style={{ display: 'none', textShadow: '0 2px 0 rgba(0,0,0,0.9), 0 0 14px rgba(0,0,0,0.75), 2px 0 0 rgba(0,0,0,0.55), -2px 0 0 rgba(0,0,0,0.55)' }} aria-label="Current vehicle name"></div>
      <div ref={sirenRef} className="shop-hide fixed right-3 top-[232px] bg-black/55 rounded-full px-2.5 py-1 pointer-events-none" style={{ display: 'none', gap: 4 }} aria-label="Wanted level: cop, police car, SWAT van, helicopter, tank">
        {[0,1,2,3,4].map((i) => (<svg key={i} width="34" height="27" viewBox="0 0 34 27" aria-hidden="true">
          {i === 0 && (<g><circle cx="17" cy="8" r="5.2" fill="#f2c79b" stroke="#fff" strokeWidth="1.4" /><path d="M10.5 7 A6.5 6.5 0 0 1 23.5 7 L23.5 8.5 L10.5 8.5 Z" fill="#173a7d" stroke="#fff" strokeWidth="1.2" /><rect x="13.8" y="3.2" width="6.4" height="3" rx="1" fill="#ffd94d" /><path d="M8 25 L10 15 Q17 12 24 15 L26 25 Z" fill="#1d4f9c" stroke="#fff" strokeWidth="1.4" /><circle cx="21.5" cy="18.5" r="2" fill="#ffd94d" stroke="#fff" /></g>)}
          {i === 1 && (<g><path d="M3 19 L6 12 L11 11 L14 6 L23 6 L27 11 L31 13 L31 19 Z" fill="#eef1f6" stroke="#fff" strokeWidth="1.3" /><rect x="14.5" y="7.5" width="7" height="4.5" fill="#7fd4ff" /><rect x="10" y="13.5" width="14" height="3.6" fill="#173a7d" /><rect x="13" y="3.4" width="4" height="3" fill="#ff2e2e" /><rect x="17.4" y="3.4" width="4" height="3" fill="#2f6bff" /><circle cx="10" cy="20.5" r="3.4" fill="#15181e" stroke="#fff" /><circle cx="25" cy="20.5" r="3.4" fill="#15181e" stroke="#fff" /></g>)}
          {i === 2 && (<g><path d="M3 20 L3 8 L24 8 L31 14 L31 20 Z" fill="#20242c" stroke="#fff" strokeWidth="1.3" /><rect x="24.5" y="10.5" width="5" height="4" fill="#7fd4ff" /><text x="13" y="17.5" textAnchor="middle" fontSize="7.5" fontWeight="bold" fill="#fff">SWAT</text><rect x="8" y="4.8" width="4" height="3" fill="#ff2e2e" /><rect x="12.4" y="4.8" width="4" height="3" fill="#2f6bff" /><circle cx="10" cy="21" r="3.4" fill="#15181e" stroke="#fff" /><circle cx="25" cy="21" r="3.4" fill="#15181e" stroke="#fff" /></g>)}
          {i === 3 && (<g><line x1="3" y1="4" x2="31" y2="4" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" /><rect x="15.8" y="4" width="2.4" height="4" fill="#dfe6f2" /><ellipse cx="15" cy="14" rx="9" ry="6" fill="#1d4f9c" stroke="#fff" strokeWidth="1.3" /><ellipse cx="11.5" cy="13.5" rx="4.6" ry="4" fill="#7fd4ff" /><path d="M23 13 L32 10 L32 15 L23.5 16 Z" fill="#173a7d" stroke="#fff" strokeWidth="1.1" /><line x1="8" y1="23" x2="22" y2="23" stroke="#fff" strokeWidth="2" strokeLinecap="round" /><line x1="11" y1="19" x2="10" y2="23" stroke="#fff" strokeWidth="1.6" /><line x1="19" y1="19" x2="20" y2="23" stroke="#fff" strokeWidth="1.6" /></g>)}
          {i === 4 && (<g><rect x="17" y="8.5" width="15" height="3.4" fill="#3d4a2a" stroke="#fff" strokeWidth="1" /><path d="M9 16 L12 10 L21 10 L24 16 Z" fill="#55663a" stroke="#fff" strokeWidth="1.3" /><rect x="2.5" y="16" width="27" height="7.5" rx="3.6" fill="#46552f" stroke="#fff" strokeWidth="1.3" /><circle cx="8" cy="19.8" r="2.3" fill="#20242c" stroke="#c9d4ae" /><circle cx="14" cy="19.8" r="2.3" fill="#20242c" stroke="#c9d4ae" /><circle cx="20" cy="19.8" r="2.3" fill="#20242c" stroke="#c9d4ae" /><circle cx="26" cy="19.8" r="2.3" fill="#20242c" stroke="#c9d4ae" /><path d="M14.5 5.5 L15.6 8 L18.2 8 L16.1 9.6 L16.9 12.1 L14.5 10.6 L12.1 12.1 L12.9 9.6 L10.8 8 L13.4 8 Z" fill="#ffd94d" /></g>)}
        </svg>))}
      </div>
      <div ref={clockRef} className="shop-hide fixed right-3 top-[150px] bg-black/70 text-white font-bold px-3 py-1 rounded-full border-2 border-white/40 pointer-events-none" aria-label="Time of day clock">☀ 10:00</div>
      <button onClick={() => { const h = heroRef.current; viewRef.current.cx = h.x; viewRef.current.cy = h.y; viewRef.current.tilePx = Math.min(window.innerWidth, window.innerHeight) * 0.98; }} className="shop-hide fixed right-3 top-[190px] landscape:top-[130px] bg-black/70 text-white font-bold px-3 py-2 rounded-full">◎ BACK TO PLAYER</button>
      <button
        onClick={() => { const pz = pauseRef.current; pz.open = !pz.open; if (pz.open) { pz.snap = null; pz.msg = ''; weaponRef.current.wheelOpen = false; } }}
        className="shop-hide fixed left-1/2 -translate-x-1/2 top-2 bg-black/70 text-white font-bold px-4 py-2 rounded-full border-2 border-amber-300/70"
        aria-label="Pause menu: inventory, map, achievement, online, friends"
      >⏸ PAUSE</button>
      <div ref={promptRef} className="fixed left-1/2 bottom-[210px] landscape:bottom-[150px] -translate-x-1/2 bg-black/70 text-white font-bold text-[13px] whitespace-nowrap px-4 py-2 rounded-full pointer-events-none" style={{ display: 'none' }}>△ = ENTER CAR</div>
      <div ref={loadRef} className="fixed left-1/2 top-[18%] -translate-x-1/2 bg-black/75 text-white font-bold px-5 py-2.5 rounded-full pointer-events-none whitespace-nowrap">LOADING WORLD...</div>
      <div className="shop-hide fixed bottom-2 left-2 bg-black/60 text-white/90 text-[10px] px-2 py-0.5 pointer-events-none">
        OpenStreetMap · BUILD v2026.12.26.508
      </div>
    </div>
  );
};
