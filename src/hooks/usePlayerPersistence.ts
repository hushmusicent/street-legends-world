import type { Coordinates, PixelMode } from '../types/game';

const STORAGE_KEY = 'slw_state_v4';

export const DEFAULT_TOLEDO_COORDS: Coordinates = {
  lat: 41.6528,
  lng: -83.5382, // Summit St downtown, on the street grid
};

export const DEFAULT_ZOOM = 19.45;
export const MIN_ZOOM = 19.45;
export const MAX_ZOOM = 19.45;
export const FIXED_PITCH = 30;
// Align camera to Toledo's diagonal street grid so streets run
// horizontal/vertical like the Blender design (north is up-left).
export const FIXED_BEARING = 38;
export const DEFAULT_LOCATION_NAME = 'Downtown Toledo, OH';

export interface PersistedPlayerData {
  position: Coordinates;
  zoom: number;
  locationName: string;
  pixelMode: PixelMode;
}

export function loadPersistedPlayerData(): PersistedPlayerData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        position: DEFAULT_TOLEDO_COORDS,
        zoom: DEFAULT_ZOOM,
        locationName: DEFAULT_LOCATION_NAME,
        pixelMode: '32bit',
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedPlayerData>;
    const lat = Number(parsed.position?.lat);
    const lng = Number(parsed.position?.lng);
    const zoom = Number(parsed.zoom);

    const validCoords =
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -85 &&
      lat <= 85 &&
      lng >= -180 &&
      lng <= 180;

    const validZoom = Number.isFinite(zoom) && zoom >= MIN_ZOOM && zoom <= MAX_ZOOM;
    // 32-bit is the default look; older saves upgrade to it
    const validPixelMode: PixelMode =
      parsed.pixelMode === '8bit' || parsed.pixelMode === '32bit'
        ? parsed.pixelMode
        : '32bit';

    return {
      position: validCoords ? { lat, lng } : DEFAULT_TOLEDO_COORDS,
      zoom: DEFAULT_ZOOM, // fixed gameplay camera, no zoom
      locationName:
        typeof parsed.locationName === 'string' && parsed.locationName.trim().length > 0
          ? parsed.locationName
          : DEFAULT_LOCATION_NAME,
      pixelMode: validPixelMode,
    };
  } catch {
    return {
      position: DEFAULT_TOLEDO_COORDS,
      zoom: DEFAULT_ZOOM,
      locationName: DEFAULT_LOCATION_NAME,
      pixelMode: '32bit',
    };
  }
}

export function savePersistedPlayerData(data: PersistedPlayerData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}
