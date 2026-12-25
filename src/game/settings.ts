import type { GameSettings, SaveState } from './types';

const SETTINGS_KEY = 'bp2_tlb_settings_v2';
const SAVE_KEY = 'bp2_tlb_save_v2';

export function createDefaultSettings(): GameSettings {
  return {
    resolution: 'high',
    displayMode: '16:9',
    brightness: 1.15,
    shadowQuality: 'high',
    vsync: true,
    masterVol: 0.8,
    musicVol: 0.65,
    sfxVol: 0.85,
    dialogueVol: 0.9,
    subtitleSize: 'medium',
    reduceShake: false,
    reduceFlashing: false,
    binds: {
      forward: 'KeyW',
      backward: 'KeyS',
      left: 'KeyA',
      right: 'KeyD',
      run: 'ShiftLeft',
      crouch: 'ControlLeft',
      interact: 'KeyE',
      flashlight: 'KeyF',
      inventory: 'Tab',
    },
  };
}

export function loadSettings(): GameSettings {
  const defaults = createDefaultSettings();
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      ...defaults,
      ...parsed,
      binds: {
        ...defaults.binds,
        ...(parsed.binds ?? {}),
      },
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / sandbox restrictions
  }
}

export function loadSaveState(): SaveState | null {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SaveState;
  } catch {
    return null;
  }
}

export function persistSaveState(state: SaveState): void {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / sandbox restrictions
  }
}
