import React, { useEffect, useRef } from 'react';
import { STREET_SPRITES } from '../engine/streetSpriteData';
import { fetchWorldRoads, type LatLng, type StreetLabel } from '../engine/worldStreets';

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
function spriteForCell(ci:number,cj:number,roads:number[][][],roundabouts:Array<{x:number;y:number}>):string{
  const cx=ci*TILE_M,cy=cj*TILE_M,half=TILE_M/2;
  const ex={n:false,e:false,s:false,w:false};let any=false;
  if(roundabouts.some(r=>Math.hypot(r.x-cx,r.y-cy)<14))return 'roundabout';
  let diagScore=0,diagSlope=0;
  for(const line of roads)for(let i=0;i<line.length-1;i++){
    const[x1,y1]=line[i],[x2,y2]=line[i+1];
    if(!segRect(x1,y1,x2,y2,cx-half,cy-half,cx+half,cy+half))continue;
    any=true;
    const ang=Math.abs(Math.atan2(y2-y1,x2-x1))*180/Math.PI;
    const folded=ang>90?180-ang:ang;
    if(folded>24&&folded<66){diagScore+=Math.hypot(x2-x1,y2-y1);diagSlope+=(y2-y1)*(x2-x1);}
    if(segRect(x1,y1,x2,y2,cx-7,cy+half-2,cx+7,cy+half+2))ex.n=true;
    if(segRect(x1,y1,x2,y2,cx-7,cy-half-2,cx+7,cy-half+2))ex.s=true;
    if(segRect(x1,y1,x2,y2,cx+half-2,cy-7,cx+half+2,cy+7))ex.e=true;
    if(segRect(x1,y1,x2,y2,cx-half-2,cy-7,cx-half+2,cy+7))ex.w=true;
  }
  if(!any)return 'sidewalk';
  const exitCount=[ex.n,ex.e,ex.s,ex.w].filter(Boolean).length;
  if(diagScore>6&&exitCount<4)return diagSlope>0?'diagonal-ne-sw':'diagonal-nw-se';
  const c=[ex.n,ex.e,ex.s,ex.w].filter(Boolean).length;
  if(c>=4)return 'intersection';
  if(c===3)return ex.n&&ex.e&&ex.w?'t-north':ex.s&&ex.e&&ex.w?'t-south':'intersection';
  if(ex.e&&ex.w)return 'straight-h';
  if(ex.n&&ex.s)return 'straight-v';
  if(ex.n&&ex.e)return 'corner-ne';
  if(ex.n&&ex.w)return 'corner-nw';
  if(ex.s&&ex.e)return 'corner-se';
  if(ex.s&&ex.w)return 'corner-sw';
  return ex.e||ex.w?'straight-h':'straight-v';
}

export const StreetBoard: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hubRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef({ cx: 0, cy: 0, tilePx: 150 });
  const originRef = useRef<LatLng>({ lat: 41.6528, lng: -83.5382 }); // downtown Toledo
  const roadsRef = useRef<number[][][]>([]);
  const labelsRef = useRef<StreetLabel[]>([]);
  const roundaboutsRef = useRef<Array<{x:number;y:number}>>([]);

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
        .then(({ roads, labels, roundabouts }) => { roadsRef.current = roads; labelsRef.current = labels; roundaboutsRef.current = roundabouts; })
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
      const ci0 = Math.floor((cx - w / 2 / pxPerM) / TILE_M) - 1;
      const ci1 = Math.ceil((cx + w / 2 / pxPerM) / TILE_M) + 1;
      const cj0 = Math.floor((cy - h / 2 / pxPerM) / TILE_M) - 1;
      const cj1 = Math.ceil((cy + h / 2 / pxPerM) / TILE_M) + 1;
      for (let cj = cj1; cj >= cj0; cj--) {
        for (let ci = ci0; ci <= ci1; ci++) {
          const img = images.get(spriteForCell(ci, cj, roadsRef.current, roundaboutsRef.current));
          if (!img || !img.complete) continue;
          const sx = w / 2 + (ci * TILE_M - cx) * pxPerM - tilePx / 2;
          const sy = h / 2 - (cj * TILE_M - cy) * pxPerM - tilePx / 2;
          ctx.drawImage(img, sx, sy, tilePx + 1, tilePx + 1);
        }
      }
      // diagonal streets stamped along the real road line (no gaps)
      const diagImg = images.get('diagonal-nw-se');
      if (diagImg && diagImg.complete) {
        for (const line of roadsRef.current) {
          for (let i = 0; i < line.length - 1; i++) {
            const [x1, y1] = line[i];
            const [x2, y2] = line[i + 1];
            const ang = Math.atan2(y2 - y1, x2 - x1);
            const folded = Math.abs(((ang * 180) / Math.PI + 180) % 180);
            const f = folded > 90 ? 180 - folded : folded;
            if (f < 24 || f > 66) continue;
            const segLen = Math.hypot(x2 - x1, y2 - y1);
            const steps = Math.max(1, Math.floor(segLen / 13));
            for (let s = 0; s <= steps; s++) {
              const mx = x1 + ((x2 - x1) * s) / steps;
              const my = y1 + ((y2 - y1) * s) / steps;
              const sx = w / 2 + (mx - cx) * pxPerM;
              const sy = h / 2 - (my - cy) * pxPerM;
              if (sx < -tilePx || sy < -tilePx || sx > w + tilePx || sy > h + tilePx) continue;
              ctx.save();
              ctx.translate(sx, sy);
              ctx.rotate(-ang - Math.PI / 4);
              ctx.drawImage(diagImg, -tilePx / 2, -tilePx / 2, tilePx, tilePx);
              ctx.restore();
            }
          }
        }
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
        OpenStreetMap · BUILD v2026.12.12.17
      </div>
    </div>
  );
};
