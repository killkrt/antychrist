import { VOLUMES } from './sound/index.ts';
import type { Volume } from './sound/index.ts';

type OnOff = 'on' | 'off';

export interface Settings {
  picture: 'high' | 'light';
  softEdges: OnOff;
  textSize: 'normal' | 'large';
  hints: OnOff;
  /** How loud the wood, the warnings and the answers to the player's hand are. */
  soundAmbience: Volume;
  soundDangers: Volume;
  soundTouches: Volume;
  /** What stops the game by itself. */
  stopPredator: OnOff;
  stopRival: OnOff;
  stopRain: OnOff;
  stopHunger: OnOff;
}

const KEY = 'antychrist.settings';
const DEFAULTS: Settings = {
  picture: 'high',
  softEdges: 'on',
  textSize: 'normal',
  hints: 'on',
  soundAmbience: 'medium',
  soundDangers: 'medium',
  soundTouches: 'medium',
  stopPredator: 'on',
  stopRival: 'on',
  stopRain: 'on',
  stopHunger: 'on',
};
const ON_OFF = ['on', 'off'] as const;
const ALLOWED: { [Name in keyof Settings]: readonly Settings[Name][] } = {
  picture: ['high', 'light'],
  softEdges: ON_OFF,
  textSize: ['normal', 'large'],
  hints: ON_OFF,
  soundAmbience: VOLUMES,
  soundDangers: VOLUMES,
  soundTouches: VOLUMES,
  stopPredator: ON_OFF,
  stopRival: ON_OFF,
  stopRain: ON_OFF,
  stopHunger: ON_OFF,
};

/** Anything missing or unknown falls back to the default. */
export function readSettings(text: string | null): Settings {
  const settings = { ...DEFAULTS };
  try {
    const stored = JSON.parse(text ?? '{}') as Record<string, unknown> | null;
    for (const name of Object.keys(ALLOWED) as (keyof Settings)[]) {
      const value = stored?.[name];
      if ((ALLOWED[name] as readonly unknown[]).includes(value)) Object.assign(settings, { [name]: value });
    }
  } catch {
    // Unreadable settings are as good as none.
  }
  return settings;
}

export const loadSettings = (): Settings => readSettings(localStorage.getItem(KEY));
export const storeSettings = (settings: Settings): void => localStorage.setItem(KEY, JSON.stringify(settings));
