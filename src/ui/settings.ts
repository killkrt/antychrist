export interface Settings {
  picture: 'high' | 'light';
  softEdges: 'on' | 'off';
  textSize: 'normal' | 'large';
}

const KEY = 'antychrist.settings';
const DEFAULTS: Settings = { picture: 'high', softEdges: 'on', textSize: 'normal' };
const ALLOWED: { [Name in keyof Settings]: readonly Settings[Name][] } = {
  picture: ['high', 'light'],
  softEdges: ['on', 'off'],
  textSize: ['normal', 'large'],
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
