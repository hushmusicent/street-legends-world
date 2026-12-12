import type { LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import type { PixelMode } from '../types/game';

export const OPENFREEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

export const PIXEL_RATIO_BY_MODE: Record<PixelMode, number> = {
  '8bit': 0.24,
  '16bit': 0.4,
  // 32-bit: near-native resolution, smooth shading, rich color
  '32bit': typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1.5,
  smooth: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1,
};

/**
 * Street Legends World design (Blender-approved 2026-12-12):
 * wide GTA1-style streets, tiled beige sidewalks, tall real-world-style
 * buildings, fixed tilted bird's-eye camera, no gameplay zoom.
 * Real streets/buildings come from OpenStreetMap via OpenFreeMap;
 * Google Earth is design reference only, never data.
 */

const HIDDEN_EXACT = new Set([
  'natural_earth',
  'airport',
  'road_one_way_arrow',
  'road_one_way_arrow_opposite',
  'highway-name-path',
  'highway-name-minor',
  'highway-shield-non-us',
  'highway-shield-us-interstate',
  'road_shield_us',
  'waterway_line_label',
  'water_name_point_label',
  'water_name_line_label',
]);
const HIDDEN_PREFIXES = ['poi_', 'boundary', 'label_'];

// Road widths in screen px at the fixed zoom (18.25, ~0.35 m/px).
// Casing = sidewalk + curb band around the asphalt.
function roadWidths(id: string): { casing: number; asphalt: number } | null {
  if (id.includes('motorway') && !id.includes('link')) return { casing: 520, asphalt: 285 };
  if (id.includes('trunk_primary')) return { casing: 465, asphalt: 242 };
  if (id.includes('secondary_tertiary')) return { casing: 420, asphalt: 205 };
  if (id.includes('minor') || id.includes('bridge_street')) return { casing: 355, asphalt: 162 };
  if (id.includes('service_track')) return { casing: 235, asphalt: 108 };
  if (id.includes('link')) return { casing: 355, asphalt: 162 };
  return null;
}

const isCasing = (id: string) => id.endsWith('_casing') && !id.includes('rail');
const isAsphalt = (id: string) =>
  (id.startsWith('road_') || id.startsWith('bridge_') || id.startsWith('tunnel_')) &&
  !isCasing(id) &&
  !id.includes('rail') &&
  !id.includes('path') &&
  !id.includes('hatching') &&
  roadWidths(id) !== null;
const isPath = (id: string) => id.includes('path_pedestrian') && !isCasing(id);

function makePattern(
  map: MapLibreMap,
  name: string,
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void
) {
  if (map.hasImage(name)) return;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  draw(ctx, size);
  map.addImage(name, ctx.getImageData(0, 0, size, size), { pixelRatio: 1 });
}

function addPatterns(map: MapLibreMap) {
  // Tiled concrete sidewalk slabs
  makePattern(map, 'slw-sidewalk', 32, (ctx, s) => {
    ctx.fillStyle = '#ddd5ba';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#c4bb9f';
    ctx.fillRect(0, 0, s, 3);
    ctx.fillRect(0, 0, 3, s);
    ctx.fillStyle = 'rgba(90,82,62,0.55)';
    ctx.fillRect(0, s - 2, s, 2);
    ctx.fillRect(s - 2, 0, 2, s);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 26; i++) {
      ctx.fillRect((i * 37) % s, (i * 53) % s, 2, 2);
    }
  });
  // Green-gray asphalt with wear speckles and cracks
  makePattern(map, 'slw-asphalt', 48, (ctx, s) => {
    ctx.fillStyle = '#59645d';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#4e5952';
    ctx.fillRect(0, 0, s, 12);
    ctx.fillRect(24, 24, 24, 12);
    for (let i = 0; i < 130; i++) {
      ctx.fillStyle = i % 3 === 0 ? 'rgba(210,220,205,0.20)' : 'rgba(18,24,20,0.28)';
      ctx.fillRect((i * 29) % s, (i * 41) % s, 2, 2);
    }
    ctx.strokeStyle = 'rgba(20,26,22,0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(6, 40);
    ctx.lineTo(18, 30);
    ctx.lineTo(27, 34);
    ctx.stroke();
  });
  // Facade windows, tinted by building color
  makePattern(map, 'slw-facade', 48, (ctx, s) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, s, s);
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        const x = 5 + c * 16;
        const y = 6 + r * 24;
        ctx.fillStyle = '#e8e2d2';
        ctx.fillRect(x - 2, y - 2, 12, 16);
        ctx.fillStyle = (r * 3 + c) % 5 === 0 ? '#8a6a34' : '#26384c';
        ctx.fillRect(x, y, 8, 12);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.fillRect(x + 3, y, 2, 12);
      }
    }
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 22, s, 2);
    ctx.fillRect(0, 46, s, 2);
  });
}

const BUILDING_COLOR: unknown = [
  'match',
  [
    '%',
    [
      'abs',
      [
        'round',
        [
          '+',
          ['coalesce', ['id'], 0],
          ['*', ['coalesce', ['get', 'render_height'], 5], 13],
          ['length', ['coalesce', ['get', 'colour'], 'roof']],
        ],
      ],
    ],
    4,
  ],
  0,
  '#8a4f3e', // brick
  1,
  '#b08d58', // tan
  2,
  '#7c848e', // gray
  '#5d748c', // blue-gray glass
];

export function applyRetroMapStyle(map: MapLibreMap): void {
  const style = map.getStyle();
  if (!style?.layers) return;
  addPatterns(map);
  // Custom canvas renderer draws the world (Blender/GTA look).
  // MapLibre layers stay queryable for geometry/collision but invisible.
  for (const layer of style.layers) {
    const id = layer.id;
    try {
      if (layer.type === 'fill') map.setPaintProperty(id, 'fill-opacity', 0);
      if (layer.type === 'line') map.setPaintProperty(id, 'line-opacity', 0);
      if (layer.type === 'fill-extrusion')
        map.setPaintProperty(id, 'fill-extrusion-opacity', 0);
      if (layer.type === 'symbol') map.setLayoutProperty(id, 'visibility', 'none');
      if (layer.type === 'raster') map.setPaintProperty(id, 'raster-opacity', 0);
    } catch {
      // layer may not support the property; custom renderer covers it
    }
  }

  for (const layer of style.layers) {
    const id = layer.id;
    if (HIDDEN_EXACT.has(id) || HIDDEN_PREFIXES.some((p) => id.startsWith(p))) {
      map.setLayoutProperty(id, 'visibility', 'none');
      continue;
    }
    if (id === 'background') {
      map.setPaintProperty(id, 'background-color', '#96907a'); // city pavement, not green field
      continue;
    }
    if (['park', 'landcover_wood', 'landuse_cemetery'].includes(id)) {
      map.setPaintProperty(id, 'fill-color', '#2f7a34');
      map.setPaintProperty(id, 'fill-opacity', 1);
      continue;
    }
    if (['landcover_grass', 'landuse_pitch', 'landcover_wetland'].includes(id)) {
      map.setPaintProperty(id, 'fill-color', '#3f9142');
      map.setPaintProperty(id, 'fill-opacity', 1);
      continue;
    }
    if (id.startsWith('landuse_') || id === 'landcover_sand') {
      map.setPaintProperty(id, 'fill-color', '#a49d86');
      map.setPaintProperty(id, 'fill-opacity', 1);
      continue;
    }
    if (id === 'water' || id === 'landcover_ice') {
      map.setPaintProperty(id, 'fill-color', '#2456c8');
      continue;
    }
    if (id.startsWith('waterway_')) {
      map.setPaintProperty(id, 'line-color', '#2456c8');
      continue;
    }
    if (isCasing(id)) {
      const w = roadWidths(id);
      if (!w) continue;
      map.setLayoutProperty(id, 'line-cap', 'square');
      map.setLayoutProperty(id, 'line-join', 'miter');
      map.setPaintProperty(id, 'line-pattern', 'slw-sidewalk');
      map.setPaintProperty(id, 'line-width', w.casing);
      map.setPaintProperty(id, 'line-opacity', 1);
      continue;
    }
    if (isPath(id)) {
      map.setLayoutProperty(id, 'line-cap', 'square');
      map.setPaintProperty(id, 'line-pattern', 'slw-sidewalk');
      map.setPaintProperty(id, 'line-width', 92);
      continue;
    }
    if (isAsphalt(id)) {
      const w = roadWidths(id);
      if (!w) continue;
      map.setLayoutProperty(id, 'line-cap', 'square');
      map.setLayoutProperty(id, 'line-join', 'miter');
      map.setPaintProperty(id, 'line-pattern', 'slw-asphalt');
      map.setPaintProperty(id, 'line-width', w.asphalt);
      map.setPaintProperty(id, 'line-opacity', 1);
      continue;
    }
    if (id.includes('rail')) {
      map.setPaintProperty(id, 'line-color', '#57534e');
      continue;
    }
    if (id === 'building') {
      map.setLayerZoomRange(id, 12.5, 24);
      map.setPaintProperty(id, 'fill-color', BUILDING_COLOR as never);
      map.setPaintProperty(id, 'fill-outline-color', '#20242c');
      map.setPaintProperty(id, 'fill-opacity', 1);
      continue;
    }
    if (id === 'building-3d') {
      map.setLayoutProperty(id, 'visibility', 'visible');
      map.setLayerZoomRange(id, 12.5, 24);
      map.setPaintProperty(id, 'fill-extrusion-color', BUILDING_COLOR as never);
      // No facade pattern: MapLibre patterns cover roofs too. Solid walls + gradient.
      map.setPaintProperty(
        id,
        'fill-extrusion-height',
        ['max', ['coalesce', ['get', 'render_height'], 8], 7] as never
      );
      map.setPaintProperty(id, 'fill-extrusion-base', 0);
      // Occlusion fade: building blocking the hero goes see-through
      map.setPaintProperty(
        id,
        'fill-extrusion-opacity',
        ['case', ['boolean', ['feature-state', 'faded'], false], 0.32, 1] as never
      );
      map.setPaintProperty(id, 'fill-extrusion-vertical-gradient', true);
      continue;
    }
    if (id === 'highway-name-major') {
      map.setLayoutProperty(id, 'text-size', 11);
      map.setPaintProperty(id, 'text-color', '#f8fafc');
      map.setPaintProperty(id, 'text-halo-color', '#14141e');
      map.setPaintProperty(id, 'text-halo-width', 2);
      continue;
    }
  }

  // Lane markings cloned from each asphalt layer, under the buildings
  const before = map.getLayer('building') ? 'building' : undefined;
  for (const layer of style.layers) {
    const id = layer.id;
    if (!isAsphalt(id) || id.startsWith('tunnel_')) continue;
    const base = layer as LayerSpecification & {
      source?: string;
      'source-layer'?: string;
      filter?: unknown;
    };
    if (!base.source) continue;
    const w = roadWidths(id);
    if (!w) continue;
    const major = w.asphalt >= 205;
    const marks: Array<{
      suffix: string;
      color: string;
      width: number;
      offset: number;
      dash?: number[];
    }> = major
      ? [
          { suffix: 'dy1', color: '#f2c230', width: 3.6, offset: -4.6 },
          { suffix: 'dy2', color: '#f2c230', width: 3.6, offset: 4.6 },
          { suffix: 'lane1', color: '#f4f6f2', width: 3, offset: -w.asphalt / 4, dash: [2, 2.4] },
          { suffix: 'lane2', color: '#f4f6f2', width: 3, offset: w.asphalt / 4, dash: [2, 2.4] },
          { suffix: 'edge1', color: '#e8ece6', width: 3, offset: -w.asphalt / 2 + 3 },
          { suffix: 'edge2', color: '#e8ece6', width: 3, offset: w.asphalt / 2 - 3 },
        ]
      : w.asphalt >= 162
        ? [
            { suffix: 'center', color: '#f2c230', width: 3, offset: 0, dash: [2.4, 2.4] },
            { suffix: 'edge1', color: '#e8ece6', width: 2.4, offset: -w.asphalt / 2 + 3 },
            { suffix: 'edge2', color: '#e8ece6', width: 2.4, offset: w.asphalt / 2 - 3 },
          ]
        : []; // service roads / alleys: no lane paint, like Blender
    for (const m of marks) {
      const outId = `slw-mark-${id}-${m.suffix}`;
      if (map.getLayer(outId)) continue;
      map.addLayer(
        {
          id: outId,
          type: 'line',
          source: base.source,
          'source-layer': base['source-layer'] ?? 'transportation',
          ...(base.filter ? { filter: base.filter as never } : {}),
          layout: { 'line-cap': 'butt', 'line-join': 'miter' },
          paint: {
            'line-color': m.color,
            'line-width': m.width,
            'line-offset': m.offset,
            ...(m.dash ? { 'line-dasharray': m.dash } : {}),
          },
        },
        before
      );
    }
  }
}

export function getCollisionLayerIds(map: MapLibreMap): {
  blockingLayers: string[];
  bridgeLayers: string[];
  walkableLayers: string[];
  roadLayers: string[];
} {
  const layers = map.getStyle()?.layers ?? [];
  const blockingLayers: string[] = [];
  const bridgeLayers: string[] = [];
  const walkableLayers: string[] = [];
  const roadLayers: string[] = [];
  for (const l of layers) {
    if (l.id === 'building' || l.id === 'water' || l.id.startsWith('waterway_')) {
      if (l.id !== 'waterway_line_label') blockingLayers.push(l.id);
    }
    if (l.id.startsWith('bridge_') && !l.id.includes('rail') && !l.id.includes('casing')) {
      bridgeLayers.push(l.id);
    }
    if (isCasing(l.id) || isAsphalt(l.id) || isPath(l.id)) walkableLayers.push(l.id);
    if (isAsphalt(l.id)) roadLayers.push(l.id);
  }
  return { blockingLayers, bridgeLayers, walkableLayers, roadLayers };
}

export function getRoadLayerIds(map: MapLibreMap): string[] {
  return getCollisionLayerIds(map).roadLayers;
}
