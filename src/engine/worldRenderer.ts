import type { Map as MapLibreMap } from 'maplibre-gl';

/**
 * Custom GTA1/Blender-style renderer. MapLibre supplies real OpenStreetMap
 * geometry (roads, buildings, water, parks); we draw the world ourselves
 * on canvas so streets, sidewalks and buildings match the Blender design
 * instead of looking like a restyled web map.
 */

type Pt = { x: number; y: number };

const ROAD_WIDTH: Record<string, { sidewalk: number; asphalt: number; major: boolean }> = {
  motorway: { sidewalk: 300, asphalt: 185, major: true },
  trunk: { sidewalk: 275, asphalt: 165, major: true },
  secondary: { sidewalk: 245, asphalt: 140, major: true },
  minor: { sidewalk: 205, asphalt: 112, major: false },
  service: { sidewalk: 130, asphalt: 72, major: false },
  path: { sidewalk: 64, asphalt: 0, major: false },
};

function roadClass(layerId: string): keyof typeof ROAD_WIDTH | null {
  if (layerId.includes('path_pedestrian')) return 'path';
  if (layerId.includes('motorway')) return 'motorway';
  if (layerId.includes('trunk_primary')) return 'trunk';
  if (layerId.includes('secondary_tertiary')) return 'secondary';
  if (layerId.includes('minor') || layerId.includes('bridge_street')) return 'minor';
  if (layerId.includes('service_track') || layerId.includes('link')) return 'service';
  return null;
}

const BUILDING_PALETTES = [
  { wall: '#8a4f3e', wallDark: '#6e3e30', roof: '#5d4a42' }, // brick
  { wall: '#b08d58', wallDark: '#8f7145', roof: '#6e5a44' }, // tan
  { wall: '#7c848e', wallDark: '#5f666f', roof: '#4c5258' }, // gray
  { wall: '#5d748c', wallDark: '#475a6e', roof: '#3d4c5c' }, // blue glass
];

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function pathFromPoints(ctx: CanvasRenderingContext2D, pts: Pt[], close = false) {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  if (close) ctx.closePath();
}

function offsetLine(pts: Pt[], offset: number): Pt[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (-dy / len) * offset, y: p.y + (dx / len) * offset };
  });
}

export function drawWorld(
  ctx: CanvasRenderingContext2D,
  map: MapLibreMap,
  width: number,
  height: number,
  roadLayerIds: string[]
) {
  // --- ground: city pavement tile grid ---
  ctx.fillStyle = '#a49d86';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(90,84,64,0.35)';
  ctx.lineWidth = 2;
  const tile = 46;
  const origin = map.project(map.getCenter());
  const ox = ((origin.x % tile) + tile) % tile;
  const oy = ((origin.y % tile) + tile) % tile;
  ctx.beginPath();
  for (let x = ox - tile; x < width + tile; x += tile) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = oy - tile; y < height + tile; y += tile) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();

  const project = (c: number[]): Pt => {
    const p = map.project([c[0], c[1]]);
    return { x: p.x, y: p.y };
  };

  // --- water + parks ---
  for (const [layer, color] of [
    ['park', '#2f7a34'],
    ['landcover_wood', '#27682c'],
    ['landcover_grass', '#3f9142'],
    ['water', '#2456c8'],
  ] as const) {
    if (!map.getLayer(layer)) continue;
    const feats = map.queryRenderedFeatures(undefined, { layers: [layer] });
    ctx.fillStyle = color;
    const seen = new Set<string>();
    for (const f of feats) {
      const key = String(f.id ?? JSON.stringify(f.geometry).slice(0, 90));
      if (seen.has(key)) continue;
      seen.add(key);
      const polys =
        f.geometry.type === 'Polygon'
          ? [f.geometry.coordinates]
          : f.geometry.type === 'MultiPolygon'
            ? f.geometry.coordinates
            : [];
      for (const poly of polys) {
        for (const ring of poly) {
          pathFromPoints(ctx, (ring as number[][]).map(project), true);
          ctx.fill();
        }
      }
    }
  }

  // --- roads: sidewalk band, asphalt, markings ---
  interface RoadSeg {
    pts: Pt[];
    cls: keyof typeof ROAD_WIDTH;
  }
  const roads: RoadSeg[] = [];
  const seenRoad = new Set<string>();
  const roadFeats = roadLayerIds.length
    ? map.queryRenderedFeatures(undefined, { layers: roadLayerIds })
    : [];
  for (const f of roadFeats) {
    const cls = roadClass(f.layer.id);
    if (!cls) continue;
    const lines =
      f.geometry.type === 'LineString'
        ? [f.geometry.coordinates]
        : f.geometry.type === 'MultiLineString'
          ? f.geometry.coordinates
          : [];
    for (const line of lines) {
      const key = cls + JSON.stringify(line).slice(0, 110);
      if (seenRoad.has(key)) continue;
      seenRoad.add(key);
      roads.push({ pts: (line as number[][]).map(project), cls });
    }
  }
  // minor first, major on top
  const order: Array<keyof typeof ROAD_WIDTH> = ['path', 'service', 'minor', 'secondary', 'trunk', 'motorway'];
  roads.sort((a, b) => order.indexOf(a.cls) - order.indexOf(b.cls));

  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  // sidewalks
  for (const r of roads) {
    const w = ROAD_WIDTH[r.cls];
    ctx.strokeStyle = '#cfc7ae';
    ctx.lineWidth = w.sidewalk;
    pathFromPoints(ctx, r.pts);
    ctx.stroke();
    // sidewalk tile seams across the band
    ctx.strokeStyle = 'rgba(96,88,66,0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i];
      const b = r.pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const steps = Math.floor(len / 44);
      for (let s = 1; s <= steps; s++) {
        const u = (s * 44) / len;
        const cx = a.x + (b.x - a.x) * u;
        const cy = a.y + (b.y - a.y) * u;
        const nx = (-(b.y - a.y) / (len || 1)) * (w.sidewalk / 2);
        const ny = ((b.x - a.x) / (len || 1)) * (w.sidewalk / 2);
        ctx.beginPath();
        ctx.moveTo(cx - nx, cy - ny);
        ctx.lineTo(cx + nx, cy + ny);
        ctx.stroke();
      }
    }
  }
  // asphalt
  for (const r of roads) {
    const w = ROAD_WIDTH[r.cls];
    if (!w.asphalt) continue;
    ctx.strokeStyle = '#4e5952';
    ctx.lineWidth = w.asphalt;
    pathFromPoints(ctx, r.pts);
    ctx.stroke();
    // asphalt speckle
    ctx.fillStyle = 'rgba(215,225,210,0.16)';
    for (const p of r.pts) {
      for (let k = 0; k < 6; k++) {
        const h = hashCode(`${Math.round(p.x)}:${Math.round(p.y)}:${k}`);
        ctx.fillRect(p.x + (h % 90) - 45, p.y + ((h >> 4) % 70) - 35, 3, 3);
      }
    }
    // curbs
    ctx.strokeStyle = '#e6dfc8';
    ctx.lineWidth = 4;
    pathFromPoints(ctx, offsetLine(r.pts, w.asphalt / 2));
    ctx.stroke();
    pathFromPoints(ctx, offsetLine(r.pts, -w.asphalt / 2));
    ctx.stroke();
  }
  // lane markings
  for (const r of roads) {
    const w = ROAD_WIDTH[r.cls];
    if (!w.asphalt || r.cls === 'service') continue;
    if (w.major) {
      ctx.strokeStyle = '#f2c230';
      ctx.lineWidth = 5;
      ctx.setLineDash([]);
      pathFromPoints(ctx, offsetLine(r.pts, -6));
      ctx.stroke();
      pathFromPoints(ctx, offsetLine(r.pts, 6));
      ctx.stroke();
      ctx.strokeStyle = '#f4f6f2';
      ctx.lineWidth = 4;
      ctx.setLineDash([26, 30]);
      pathFromPoints(ctx, offsetLine(r.pts, -w.asphalt / 4));
      ctx.stroke();
      pathFromPoints(ctx, offsetLine(r.pts, w.asphalt / 4));
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = '#f2c230';
      ctx.lineWidth = 4;
      ctx.setLineDash([26, 30]);
      pathFromPoints(ctx, r.pts);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // --- intersections: crosswalks + traffic lights + manholes ---
  const endpoints: Array<{ x: number; y: number; n: number }> = [];
  for (const r of roads) {
    if (r.cls === 'path' || r.cls === 'service') continue;
    for (const p of [r.pts[0], r.pts[r.pts.length - 1]]) {
      if (!p) continue;
      const found = endpoints.find((e) => Math.hypot(e.x - p.x, e.y - p.y) < 30);
      if (found) found.n += 1;
      else endpoints.push({ x: p.x, y: p.y, n: 1 });
    }
  }
  for (const e of endpoints) {
    if (e.n < 3) continue;
    if (e.x < -80 || e.y < -80 || e.x > width + 80 || e.y > height + 80) continue;
    // zebra bands on four approaches
    ctx.fillStyle = 'rgba(244,246,242,0.92)';
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      for (let s = -3; s <= 3; s++) {
        const cx = e.x + dx * 92 + (dy !== 0 ? s * 24 : 0);
        const cy = e.y + dy * 92 + (dx !== 0 ? s * 24 : 0);
        if (dx !== 0) ctx.fillRect(cx - 11, cy - 8, 22, 16);
        else ctx.fillRect(cx - 8, cy - 11, 16, 22);
      }
    }
    // traffic light
    const lx = e.x + 86;
    const ly = e.y + 62;
    ctx.strokeStyle = '#22262c';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx, ly - 66);
    ctx.stroke();
    ctx.fillStyle = '#14171c';
    ctx.fillRect(lx - 10, ly - 100, 20, 40);
    for (const [i, color] of ['#ef4444', '#facc15', '#22c55e'].entries()) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(lx, ly - 90 + i * 13, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // manholes
  const manholes: Pt[] = [];
  for (const r of roads) {
    if (r.cls === 'path' || r.cls === 'service') continue;
    for (const p of r.pts) {
      if (manholes.some((m) => Math.hypot(m.x - p.x, m.y - p.y) < 190)) continue;
      manholes.push(p);
      ctx.fillStyle = '#2c3330';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 15, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7d8680';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }

  // --- buildings: extruded walls, windows, roofs ---
  // building layers are invisible, so read geometry straight from source
  let feats: ReturnType<MapLibreMap['querySourceFeatures']> = [];
  try {
    feats = map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' });
  } catch {
    feats = [];
  }
  if (!feats.length && map.getLayer('building-3d')) {
    feats = map.queryRenderedFeatures(undefined, { layers: ['building-3d'] });
  }
  interface Bld {
    ring: Pt[];
    heightPx: number;
    palette: (typeof BUILDING_PALETTES)[number];
    seed: number;
    cy: number;
    faded: boolean;
  }
  const buildings: Bld[] = [];
  const seen = new Set<string>();
  for (const f of feats) {
    const key = String(f.id ?? JSON.stringify(f.geometry).slice(0, 90));
    if (seen.has(key)) continue;
    seen.add(key);
    if (f.geometry.type !== 'Polygon') continue;
    const ring = (f.geometry.coordinates[0] as number[][]).map(project);
    if (ring.length < 4) continue;
    const heightM = Math.max(7, Number(f.properties?.render_height ?? 8) || 8);
    const seed = hashCode(key);
    buildings.push({
      ring,
      heightPx: Math.min(150, heightM * 4.1),
      palette: BUILDING_PALETTES[seed % BUILDING_PALETTES.length],
      seed,
      cy: ring.reduce((s, p) => s + p.y, 0) / ring.length,
      faded: Boolean((f as { state?: { faded?: boolean } }).state?.faded),
    });
  }
  buildings.sort((a, b) => a.cy - b.cy);
  for (const b of buildings) {
    ctx.globalAlpha = b.faded ? 0.35 : 1;
    const cx = b.ring.reduce((s, p) => s + p.x, 0) / b.ring.length;
    const cy = b.cy;
    // front walls
    for (let i = 0; i < b.ring.length - 1; i++) {
      const a = b.ring[i];
      const c = b.ring[i + 1];
      if ((a.y + c.y) / 2 < cy - 3) continue;
      const edgeLen = Math.hypot(c.x - a.x, c.y - a.y);
      if (edgeLen < 14) continue;
      ctx.fillStyle = b.palette.wall;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(c.x, c.y - b.heightPx);
      ctx.lineTo(a.x, a.y - b.heightPx);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(24,28,34,0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // windows
      const cols = Math.max(1, Math.floor(edgeLen / 34));
      const rows = Math.max(1, Math.floor(b.heightPx / 36));
      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          const u = (col + 0.5) / cols;
          const gx = a.x + (c.x - a.x) * u;
          const gy = a.y + (c.y - a.y) * u - ((r + 0.6) / rows) * b.heightPx;
          ctx.fillStyle = '#e8e2d2';
          ctx.fillRect(gx - 8, gy - 11, 16, 22);
          ctx.fillStyle = (r * 7 + col * 3 + b.seed) % 6 === 0 ? '#d9a441' : '#26384c';
          ctx.fillRect(gx - 6, gy - 9, 12, 18);
          ctx.fillStyle = 'rgba(255,255,255,0.8)';
          ctx.fillRect(gx - 1, gy - 9, 2, 18);
        }
      }
      // storefront on long front walls
      if (edgeLen > 130) {
        const mx = (a.x + c.x) / 2;
        const my = (a.y + c.y) / 2;
        ctx.fillStyle = '#f2c230';
        ctx.fillRect(mx - edgeLen * 0.3, my - 74, edgeLen * 0.6, 18);
        ctx.fillStyle = '#0f766e';
        ctx.beginPath();
        ctx.moveTo(mx - edgeLen * 0.35, my - 52);
        ctx.lineTo(mx + edgeLen * 0.35, my - 52);
        ctx.lineTo(mx + edgeLen * 0.31, my - 30);
        ctx.lineTo(mx - edgeLen * 0.31, my - 30);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e8e2d2';
        ctx.fillRect(mx - 11, my - 30, 22, 30);
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(mx - 8, my - 27, 16, 27);
      }
    }
    // roof
    const roofPts = b.ring.map((p) => ({ x: p.x, y: p.y - b.heightPx }));
    pathFromPoints(ctx, roofPts, true);
    ctx.fillStyle = b.palette.roof;
    ctx.fill();
    ctx.strokeStyle = '#20242c';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();
    // rooftop AC + vents
    for (let k = 0; k < 3; k++) {
      const ax = cx + ((b.seed >> (k * 4)) % 110) - 55;
      const ay = cy - b.heightPx + ((b.seed >> (k * 5 + 2)) % 70) - 35;
      ctx.fillStyle = 'rgba(16,20,26,0.35)';
      ctx.fillRect(ax - 15, ay - 8, 34, 20);
      ctx.fillStyle = '#9aa3ad';
      ctx.fillRect(ax - 17, ay - 12, 34, 20);
      ctx.fillStyle = '#6e7780';
      ctx.fillRect(ax - 12, ay - 8, 24, 12);
    }
    ctx.globalAlpha = 1;
  }
}
