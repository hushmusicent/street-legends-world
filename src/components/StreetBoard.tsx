import React, { useEffect, useRef } from 'react';
import { STREET_SPRITES } from '../engine/streetSpriteData';
import { fetchWorldRoads, type LatLng, type StreetLabel, type Building } from '../engine/worldStreets';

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
  const viewRef = useRef({ cx: 0, cy: 0, tilePx: 150 });
  const originRef = useRef<LatLng>({ lat: 41.6528, lng: -83.5382 }); // downtown Toledo
  const roadsRef = useRef<number[][][]>([]);
  const labelsRef = useRef<StreetLabel[]>([]);
  const roundaboutsRef = useRef<Array<{x:number;y:number}>>([]);
  const buildingsRef = useRef<Building[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const images = new Map<string, HTMLImageElement>();
    for (const [name, src] of Object.entries(STREET_SPRITES)) {
      const img = new Image();
      img.src = src;
      images.set(name, img);
    }
    viewRef.current.tilePx = Math.max(90, window.innerWidth / 3.1);
    let fetching = false;
    const loadRoads = () => {
      if (fetching) return;
      fetching = true;
      fetchWorldRoads(originRef.current)
        .then(({ roads, labels, roundabouts, buildings }) => { roadsRef.current = roads; labelsRef.current = labels; roundaboutsRef.current = roundabouts; buildingsRef.current = buildings; })
        .catch(() => undefined)
        .finally(() => { fetching = false; });
    };
    loadRoads();

    let raf = 0;
    const draw = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const { cx, cy, tilePx } = viewRef.current;
      const pxPerM = tilePx / TILE_M;
      ctx.fillStyle = '#b7ae94';
      ctx.fillRect(0, 0, w, h);
      // Streets drawn right: continuous ribbons along the real Open Map
      // centerlines. No squares, no stamps, one layer.
      const toScreen = (x: number, y: number): [number, number] => [
        w / 2 + (x - cx) * pxPerM,
        h / 2 - (y - cy) * pxPerM,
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
      const roads = roadsRef.current;
      // sidewalk bed, then curb, then asphalt — same centerlines
      for (const line of roads) strokeRoad(line, 20, '#9a9a96');
      for (const line of roads) strokeRoad(line, 12.2, '#b9b2a0');
      for (const line of roads) strokeRoad(line, 11, '#4e5952');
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
        strokeRoad(offsetLine(line, 0.55), 0.35, '#d9a514');
        strokeRoad(offsetLine(line, -0.55), 0.35, '#d9a514');
        strokeRoad(offsetLine(line, 2.9), 0.32, '#ffffff', [2.4 * pxPerM, 2.2 * pxPerM]);
        strokeRoad(offsetLine(line, -2.9), 0.32, '#ffffff', [2.4 * pxPerM, 2.2 * pxPerM]);
      }
      // buildings: exact Open Map footprints, height-extruded roofs
      const roofPalette = ['#8a7f72', '#7d7468', '#96887a', '#6f6a63', '#a08b74', '#7a6f66'];
      for (const b of buildingsRef.current) {
        const pts = b.polygon.map(([x, y]) => toScreen(x, y));
        if (pts.every(([sx, sy]) => sx < -60 || sy < -60 || sx > w + 60 || sy > h + 60)) continue;
        const lift = Math.min(26, b.height * 0.55) * (pxPerM / 6.6);
        const hash = Math.abs(Math.sin(b.polygon[0][0] * 12.9898 + b.polygon[0][1] * 78.233)) % 1;
        const roof = b.colour || roofPalette[Math.floor(hash * roofPalette.length)];
        // shadow
        ctx.beginPath();
        pts.forEach(([sx, sy], i) => (i === 0 ? ctx.moveTo(sx + lift * 0.7, sy + lift * 0.5) : ctx.lineTo(sx + lift * 0.7, sy + lift * 0.5)));
        ctx.closePath(); ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fill();
        // walls (extrude south face)
        ctx.beginPath();
        pts.forEach(([sx, sy], i) => (i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy)));
        ctx.closePath(); ctx.fillStyle = '#5d564d'; ctx.fill();
        // roof, lifted by height
        ctx.beginPath();
        pts.forEach(([sx, sy], i) => (i === 0 ? ctx.moveTo(sx, sy - lift) : ctx.lineTo(sx, sy - lift)));
        ctx.closePath(); ctx.fillStyle = roof; ctx.fill();
        ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(20,18,16,0.75)'; ctx.stroke();
        // rooftop AC unit on bigger roofs
        const cxB = pts.reduce((s, q) => s + q[0], 0) / pts.length;
        const cyB = pts.reduce((s, q) => s + q[1], 0) / pts.length - lift;
        const bw = Math.max(...pts.map((q) => q[0])) - Math.min(...pts.map((q) => q[0]));
        if (bw > 46) {
          ctx.fillStyle = 'rgba(210,210,205,0.9)';
          ctx.fillRect(cxB - 7, cyB - 5, 14, 10);
          ctx.strokeStyle = 'rgba(20,18,16,0.6)'; ctx.lineWidth = 1;
          ctx.strokeRect(cxB - 7, cyB - 5, 14, 10);
        }
      }
      // Blender buildings on the Open Map footprints
      const blenderBuildings = ['building-brick', 'building-tan-store', 'building-gray', 'building-blue-store'];
      for (const b of buildingsRef.current) {
        const pts = b.polygon.map(([x, y]) => toScreen(x, y));
        if (pts.every(([sx, sy]) => sx < -80 || sy < -80 || sx > w + 80 || sy > h + 80)) continue;
        const xs = pts.map((q) => q[0]);
        const ys = pts.map((q) => q[1]);
        const bw = Math.max(...xs) - Math.min(...xs);
        const bh = Math.max(...ys) - Math.min(...ys);
        if (bw < 34 || bh < 24) continue;
        const hash = Math.abs(Math.sin(b.polygon[0][0] * 12.9898 + b.polygon[0][1] * 78.233)) % 1;
        const img = images.get(blenderBuildings[Math.floor(hash * blenderBuildings.length)]);
        if (!img || !img.complete) continue;
        // longest footprint edge = building front direction
        let best = 0;
        let angle = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const dx = pts[i + 1][0] - pts[i][0];
          const dy = pts[i + 1][1] - pts[i][1];
          const len = Math.hypot(dx, dy);
          if (len > best) { best = len; angle = Math.atan2(dy, dx); }
        }
        if (angle > Math.PI / 2) angle -= Math.PI;
        if (angle < -Math.PI / 2) angle += Math.PI;
        const cxB = (Math.min(...xs) + Math.max(...xs)) / 2;
        const cyB = (Math.min(...ys) + Math.max(...ys)) / 2;
        const size = Math.max(bw, bh) * 1.18;
        ctx.save();
        ctx.translate(cxB, cyB);
        ctx.rotate(angle);
        ctx.drawImage(img, -size / 2, -size / 2, size, size);
        ctx.restore();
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
          view.tilePx = Math.min(420, Math.max(36, view.tilePx * (dist / pinchDist)));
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
      view.tilePx = Math.min(420, Math.max(36, view.tilePx * (e.deltaY < 0 ? 1.12 : 0.89)));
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
    <div className="fixed inset-0 bg-[#b7ae94]">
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
      <div className="fixed bottom-2 left-2 bg-black/60 text-white/90 text-[10px] px-2 py-0.5 pointer-events-none">
        OpenStreetMap · BUILD v2026.12.12.22
      </div>
    </div>
  );
};
