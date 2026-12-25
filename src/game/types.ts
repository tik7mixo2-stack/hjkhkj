import type * as THREE from 'three';

export type GameMode =
  | 'menu'
  | 'cinematic'
  | 'playing'
  | 'pause'
  | 'inspect'
  | 'preview'
  | 'exited';

export type ResolutionMode = 'high' | 'medium' | 'low';
export type DisplayMode = '16:9' | '4:3';
export type ShadowQuality = 'high' | 'off';
export type SubtitleSize = 'small' | 'medium' | 'large';
export type DemonMouthMode = 'closed' | 'partial' | 'full_open';

export type ControlAction =
  | 'forward'
  | 'backward'
  | 'left'
  | 'right'
  | 'run'
  | 'crouch'
  | 'interact'
  | 'flashlight'
  | 'inventory';

export interface KeyBinds {
  forward: string;
  backward: string;
  left: string;
  right: string;
  run: string;
  crouch: string;
  interact: string;
  flashlight: string;
  inventory: string;
}

export interface GameSettings {
  resolution: ResolutionMode;
  displayMode: DisplayMode;
  brightness: number;
  shadowQuality: ShadowQuality;
  vsync: boolean;
  masterVol: number;
  musicVol: number;
  sfxVol: number;
  dialogueVol: number;
  subtitleSize: SubtitleSize;
  reduceShake: boolean;
  reduceFlashing: boolean;
  binds: KeyBinds;
}

export interface InventoryItem {
  id: string;
  name: string;
  desc: string;
}

export type ClosetQuestStage =
  | 'none'
  | 'open_closet'
  | 'find_key'
  | 'unlock_closet'
  | 'revealed';

export interface HorrorEventsState {
  tv: boolean;
  kitchenSteps: boolean;
  hallRed: boolean;
  teddyMoved: boolean;
  mainBedAmbush?: boolean;
  closetQuestStage?: ClosetQuestStage;
  bathroomVisionDone?: boolean;
  closetFlashbackDone?: boolean;
}

export interface SaveState {
  pos: { x: number; z: number };
  yaw: number;
  inventory: InventoryItem[];
  eventsDone: HorrorEventsState;
}

export type CharacterKey = 'redface' | 'lily' | 'ron' | 'mother' | 'doll';
export type CharacterAnimState = 'idle' | 'walk' | 'horror' | 'interact';
export type LilyExpression =
  | 'neutral'
  | 'curious'
  | 'fear'
  | 'crying'
  | 'confusion'
  | 'shock'
  | 'sadness';

export type InspectType =
  | 'photoNormal'
  | 'photoCursed'
  | 'drawing'
  | 'note'
  | 'dollBox'
  | 'remote'
  | 'magazine';

export interface InspectPayload {
  type: InspectType;
  desc: string;
  imageSource?: HTMLCanvasElement | null;
}

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface DoorEntry {
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  isOpen: boolean;
  locked: boolean;
  targetRot: number;
  baseRot: number;
  col: ColliderBox;
}

export interface InteractableEntry {
  mesh: THREE.Object3D;
  label: string;
  onUse: () => void;
}

export interface UISnapshot {
  mode: GameMode;
  room: string;
  flashlightLabel: string;
  objective: string | null;
  interactPrompt: string | null;
  pointerLocked: boolean;
  subtitle: string | null;
  menuWhisper: string;
  inventory: InventoryItem[];
  inspect: InspectPayload | null;
  previewChar: CharacterKey;
  previewAnim: CharacterAnimState;
  previewExpr: LilyExpression;
  previewMouth: DemonMouthMode;
  webglLost: boolean;
  hasSave: boolean;
  blackout: number;
  chokeVignette: number;
  horrorFlash: number;
  glitchAmount: number;
  povLabel: string | null;
  awaitingSpace: boolean;
  settings: GameSettings;
}
