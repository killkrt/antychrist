/** Every recording, all in `public/assets/sound/<name>.mp3`. Where they come from is in `public/assets/CREDITS.md`. */

/** What goes on without end, with the seconds after which each starts again. */
export const LAYERS = { wind: 20, rain: 11, cicada: 14, treeCricket: 9.2, fieldCricket: 9 } as const;
export type Layer = keyof typeof LAYERS;

/** Who calls now and then: one of its phrases at a time. */
export const VOICES = {
  blackbird: ['blackbird1', 'blackbird2', 'blackbird3'],
  robin: ['robin1', 'robin2'],
  blackcap: ['blackcap'],
  chaffinch: ['chaffinch1', 'chaffinch2'],
  coaltit: ['coaltit1', 'coaltit2'],
  wren: ['wren'],
  nightingale: ['nightingale1', 'nightingale2'],
  tawnyOwl: ['tawny1', 'tawny2'],
  scopsOwl: ['scops'],
} as const;
export type Voice = keyof typeof VOICES;

/** What the player has to know about. */
export const WARNINGS = ['bird', 'spider', 'fly', 'scout', 'raid', 'thunder', 'hunger'] as const;
export type Warning = (typeof WARNINGS)[number];

/** What answers the player's hand. */
export const TOUCHES = ['press', 'paint', 'alarm', 'lack', 'hint'] as const;
export type Touch = (typeof TOUCHES)[number];

export const ALL_FILES: readonly string[] = [...Object.keys(LAYERS), ...Object.values(VOICES).flat(), ...WARNINGS, ...TOUCHES];
export const urlOf = (file: string) => `/assets/sound/${file}.mp3`;
