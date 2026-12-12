export type Direction = 'down' | 'up' | 'left' | 'right';

export type PixelMode = '8bit' | '16bit' | '32bit' | 'smooth';

export type TimePhase = 'day' | 'dusk' | 'night';

export type TimePreviewMode = 'real' | TimePhase;

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface PlayerState {
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  cash: number;
  position: Coordinates;
  zoom: number;
  facing: Direction;
  isMoving: boolean;
  isRunning: boolean;
  locationName: string;
}

export interface InputVector {
  x: number;
  y: number;
  run: boolean;
  confirmPressed: boolean;
  cancelPressed: boolean;
  menuPressed: boolean;
  zoomInDelta: number;
  zoomOutDelta: number;
  worldMapPressed: boolean;
}

export interface GamepadStatus {
  connected: boolean;
  id: string;
  index: number | null;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'info' | 'gamepad' | 'warn';
}

export interface DialogueBoxState {
  open: boolean;
  speaker: string;
  text: string;
}

/**
 * Extension hooks reserved for Steps 2+:
 * (a) Building doors & interiors: attach door triggers to building footprints by feature id & class
 */
export interface BuildingFootprintRef {
  featureId: string | number | undefined;
  buildingType: string;
  center: Coordinates;
}

/**
 * (b) NPCs & dialogue hooks (Step 2+)
 */
export interface WorldNpcRef {
  id: string;
  name: string;
  position: Coordinates;
  facing: Direction;
}

/**
 * (c) Inventory / World Map / Quests menu screens (Step 2+)
 */
export type FutureMenuSection = 'Items' | 'Map' | 'Quests' | 'Status' | 'Save';

/**
 * (d) Firebase Realtime Database online presence (Step 3+)
 * Real-time player coordinates broadcast by other connected players.
 */
export interface RemotePlayerPresence {
  uid: string;
  name: string;
  lat: number;
  lng: number;
  facing: Direction;
  isMoving: boolean;
  updatedAt: number;
}
