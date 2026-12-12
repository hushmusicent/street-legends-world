import type { LayerSpecification, Map as MapLibreMap } from 'maplibre-gl';
import type { PixelMode } from '../types/game';

export const OPENFREEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

export const PIXEL_RATIO_BY_MODE: Record<PixelMode, number> = {
  '8bit': 0.24,
  '16bit': 0.4,
  smooth: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1,
};

const HIDDEN_LAYER_EXACT = new Set([
  'building-3d',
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

const HIDDEN_LAYER_PREFIXES = ['poi_', 'boundary', 'label_'];

const PARK_AND_WOOD_LAYERS = new Set(['park', 'landcover_wood', 'landuse_cemetery']);
const GRASS_LAYERS = new Set(['landcover_grass', 'landuse_pitch', 'landcover_wetland']);
const TOWN_GROUND_LAYERS = new Set([
  'landuse_residential',
  'landuse_hospital',
  'landuse_school',
  'landuse_track',
  'landcover_sand',
]);

const WATER_FILL_LAYERS = new Set(['water', 'landcover_ice']);
const WATER_LINE_LAYERS = new Set(['waterway_river', 'waterway_other', 'waterway_tunnel']);

const ROAD_ASPHALT_LAYERS = new Set([
  'road_minor',
  'road_secondary_tertiary',
  'road_trunk_primary',
  'road_motorway',
  'road_link',
  'road_motorway_link',
  'road_service_track',
  'bridge_street',
  'bridge_secondary_tertiary',
  'bridge_trunk_primary',
  'bridge_motorway',
  'bridge_link',
  'bridge_motorway_link',
  'bridge_service_track',
  'tunnel_minor',
  'tunnel_secondary_tertiary',
  'tunnel_trunk_primary',
  'tunnel_motorway',
  'tunnel_link',
  'tunnel_motorway_link',
  'tunnel_service_track',
]);

const ROAD_CASING_LAYERS = new Set([
  'road_minor_casing',
  'road_secondary_tertiary_casing',
  'road_trunk_primary_casing',
  'road_motorway_casing',
  'road_link_casing',
  'road_motorway_link_casing',
  'road_service_track_casing',
  'bridge_street_casing',
  'bridge_path_pedestrian_casing',
  'bridge_secondary_tertiary_casing',
  'bridge_trunk_primary_casing',
  'bridge_motorway_casing',
  'bridge_link_casing',
  'bridge_motorway_link_casing',
  'bridge_service_track_casing',
  'tunnel_street_casing',
  'tunnel_secondary_tertiary_casing',
  'tunnel_trunk_primary_casing',
  'tunnel_motorway_casing',
  'tunnel_link_casing',
  'tunnel_motorway_link_casing',
  'tunnel_service_track_casing',
]);

const PATH_LAYERS = new Set([
  'road_path_pedestrian',
  'bridge_path_pedestrian',
  'tunnel_path_pedestrian',
]);

const HIGHWAY_CENTERLINE_SOURCES = [
  { id: 'road_trunk_primary', outId: 'slw-highway-center-trunk' },
  { id: 'road_motorway', outId: 'slw-highway-center-motorway' },
  { id: 'bridge_trunk_primary', outId: 'slw-bridge-center-trunk' },
  { id: 'bridge_motorway', outId: 'slw-bridge-center-motorway' },
];

/**
 * Restyles the loaded OpenFreeMap Liberty vector style into a crisp 16-bit top-down RPG town aesthetic.
 * Preserves building feature IDs and types so Step 2 doors/interiors can query them directly.
 */
export function applyRetroMapStyle(map: MapLibreMap): void {
  const style = map.getStyle();
  if (!style || !style.layers) return;

  for (const layer of style.layers) {
    const id = layer.id;

    // 1. Hide unwanted real-map clutter
    if (
      HIDDEN_LAYER_EXACT.has(id) ||
      HIDDEN_LAYER_PREFIXES.some((prefix) => id.startsWith(prefix))
    ) {
      map.setLayoutProperty(id, 'visibility', 'none');
      continue;
    }

    // 2. Background & land
    if (id === 'background') {
      map.setPaintProperty(id, 'background-color', '#58a447');
      continue;
    }

    if (PARK_AND_WOOD_LAYERS.has(id)) {
      map.setPaintProperty(id, 'fill-color', '#2e7d32');
      map.setPaintProperty(id, 'fill-opacity', 1);
      continue;
    }

    if (id === 'park_outline') {
      map.setPaintProperty(id, 'line-color', '#1b5e20');
      map.setPaintProperty(id, 'line-width', 1.5);
      continue;
    }

    if (GRASS_LAYERS.has(id)) {
      map.setPaintProperty(id, 'fill-color', '#43a047');
      map.setPaintProperty(id, 'fill-opacity', 1);
      continue;
    }

    if (TOWN_GROUND_LAYERS.has(id)) {
      if (id === 'landuse_residential') {
        map.setLayerZoomRange(id, 0, 24);
      }
      map.setPaintProperty(id, 'fill-color', '#c9b458');
      map.setPaintProperty(id, 'fill-opacity', 0.92);
      continue;
    }

    // 3. Water & rivers
    if (WATER_FILL_LAYERS.has(id)) {
      map.setPaintProperty(id, 'fill-color', '#2456c8');
      map.setPaintProperty(id, 'fill-outline-color', '#183d96');
      continue;
    }

    if (WATER_LINE_LAYERS.has(id)) {
      map.setPaintProperty(id, 'line-color', '#2456c8');
      continue;
    }

    // 4. Roads, casings, paths, and rails
    if (id === 'road_area_pattern') {
      map.setPaintProperty(id, 'fill-color', '#3a3a42');
      continue;
    }

    if (ROAD_CASING_LAYERS.has(id)) {
      map.setPaintProperty(id, 'line-color', '#d8d8d8');
      continue;
    }

    if (ROAD_ASPHALT_LAYERS.has(id)) {
      map.setPaintProperty(id, 'line-color', '#3a3a42');
      continue;
    }

    if (PATH_LAYERS.has(id)) {
      map.setPaintProperty(id, 'line-color', '#d9c49a');
      continue;
    }

    if (id.includes('rail')) {
      map.setPaintProperty(id, 'line-color', '#57534e');
      continue;
    }

    if (id === 'aeroway_fill') {
      map.setPaintProperty(id, 'fill-color', '#78716c');
      continue;
    }

    if (id === 'aeroway_runway' || id === 'aeroway_taxiway') {
      map.setPaintProperty(id, 'line-color', '#3a3a42');
      continue;
    }

    // 5. Flat 16-bit pixel rooftops (extend zoom range from 14 -> 24 since building-3d is hidden)
    if (id === 'building') {
      map.setLayerZoomRange('building', 12.5, 24);
      map.setPaintProperty('building', 'fill-color', [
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
                ['*', ['coalesce', ['get', 'render_min_height'], 1], 29],
                ['length', ['coalesce', ['get', 'colour'], 'roof']],
              ],
            ],
          ],
          4,
        ],
        0,
        '#a34a3a', // brick red
        1,
        '#c9a86a', // warm tan
        2,
        '#8a8f98', // slate gray
        '#5f7386', // blue-gray
      ]);
      map.setPaintProperty('building', 'fill-outline-color', '#1f1f28');
      map.setPaintProperty('building', 'fill-opacity', 1);
      continue;
    }

    // 6. Keep only major street names, styled small and crisp for pixel upscaling
    if (id === 'highway-name-major') {
      map.setLayoutProperty(id, 'visibility', 'visible');
      map.setLayoutProperty(id, 'text-size', [
        'interpolate',
        ['linear'],
        ['zoom'],
        12,
        9.5,
        16,
        11,
        19,
        12,
      ]);
      map.setPaintProperty(id, 'text-color', '#f8fafc');
      map.setPaintProperty(id, 'text-halo-color', '#14141e');
      map.setPaintProperty(id, 'text-halo-width', 2);
      map.setPaintProperty(id, 'text-halo-blur', 0);
      continue;
    }
  }

  // Add tan/yellow highway centerlines (#e8c547) above trunk & motorway layers
  for (const spec of HIGHWAY_CENTERLINE_SOURCES) {
    if (map.getLayer(spec.outId)) continue;
    const baseLayer = style.layers.find((l) => l.id === spec.id) as
      | (LayerSpecification & { source?: string; 'source-layer'?: string; filter?: unknown })
      | undefined;
    if (!baseLayer || !baseLayer.source) continue;

    map.addLayer(
      {
        id: spec.outId,
        type: 'line',
        source: baseLayer.source,
        'source-layer': baseLayer['source-layer'] ?? 'transportation',
        ...(baseLayer.filter ? { filter: baseLayer.filter as never } : {}),
        layout: {
          'line-cap': 'butt',
          'line-join': 'round',
        },
        paint: {
          'line-color': '#e8c547',
          'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 16, 2, 19, 2.5],
          'line-dasharray': [2, 2],
        },
      },
      map.getLayer('building') ? 'building' : undefined
    );
  }

  // Add 16-bit rooftop outline + bevel highlight over 'building' so roofs pop like RPG town buildings
  if (map.getLayer('building') && !map.getLayer('slw-building-outline')) {
    const bldgLayer = style.layers.find((l) => l.id === 'building') as
      | (LayerSpecification & { source?: string; 'source-layer'?: string })
      | undefined;
    const source = bldgLayer?.source ?? 'openmaptiles';
    const sourceLayer = bldgLayer?.['source-layer'] ?? 'building';
    const beforeLabel = map.getLayer('highway-name-major') ? 'highway-name-major' : undefined;

    map.addLayer(
      {
        id: 'slw-building-bevel',
        type: 'line',
        source,
        'source-layer': sourceLayer,
        minzoom: 13.5,
        paint: {
          'line-color': '#ffffff',
          'line-opacity': 0.22,
          'line-width': 1.5,
          'line-offset': 2,
        },
      },
      beforeLabel
    );

    map.addLayer(
      {
        id: 'slw-building-outline',
        type: 'line',
        source,
        'source-layer': sourceLayer,
        minzoom: 12.5,
        paint: {
          'line-color': '#181822',
          'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1, 17, 2.2, 19, 2.8],
        },
      },
      beforeLabel
    );
  }
}

export function getCollisionLayerIds(map: MapLibreMap): {
  blockingLayers: string[];
  bridgeLayers: string[];
} {
  const layers = map.getStyle()?.layers ?? [];
  const blockingLayers: string[] = [];
  const bridgeLayers: string[] = [];

  for (const l of layers) {
    if (l.id === 'building' || l.id === 'water' || l.id === 'waterway_river' || l.id === 'waterway_other') {
      blockingLayers.push(l.id);
    }
    if (l.id.startsWith('bridge_') && !l.id.includes('rail') && !l.id.includes('casing')) {
      bridgeLayers.push(l.id);
    }
  }
  return { blockingLayers, bridgeLayers };
}

export function getRoadLayerIds(map: MapLibreMap): string[] {
  const layers = map.getStyle()?.layers ?? [];
  return layers
    .filter(
      (l) =>
        l.type === 'line' &&
        (l.id.startsWith('road_') || l.id.startsWith('bridge_')) &&
        !l.id.includes('casing') &&
        !l.id.includes('rail') &&
        !l.id.includes('hatching')
    )
    .map((l) => l.id);
}
