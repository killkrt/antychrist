import { momentAt } from '../../sim/clock.ts';
import type { Phase, Season } from '../../sim/clock.ts';
import type { GameState } from '../../sim/game.ts';
import { isRaining, isScorching } from '../../sim/weather.ts';
import type { Layer, Voice } from './files.ts';

export interface Soundscape {
  /** How loud each layer is, 0–1. */
  layers: Record<Layer, number>;
  /** How many times a minute each voice calls; those left out are silent. */
  voices: Partial<Record<Voice, number>>;
}

/** Who sings when, in a wood of the Ligurian hills. Calls a minute. */
const CALLS: Record<Season, Record<Phase, Soundscape['voices']>> = {
  spring: {
    dawn: { blackbird: 9, robin: 6, blackcap: 4, wren: 3, chaffinch: 4 },
    day: { chaffinch: 4, blackcap: 3, coaltit: 3, wren: 1.5, blackbird: 1 },
    dusk: { blackbird: 7, robin: 5 },
    night: { nightingale: 5, scopsOwl: 4, tawnyOwl: 1.5 },
  },
  summer: {
    dawn: { blackbird: 6, wren: 3, coaltit: 3, blackcap: 2 },
    day: { coaltit: 1.5, chaffinch: 1 },
    dusk: { blackbird: 4, robin: 2 },
    night: { scopsOwl: 9, tawnyOwl: 1 },
  },
  autumn: {
    dawn: { robin: 7, wren: 2, coaltit: 2 },
    day: { robin: 2, coaltit: 2.5 },
    dusk: { robin: 6 },
    night: { tawnyOwl: 5 },
  },
};

/** How loud each insect is through the day. */
const INSECTS: Record<Season, Partial<Record<Exclude<Layer, 'wind' | 'rain'>, Record<Phase, number>>>> = {
  spring: { fieldCricket: { dawn: 0, day: 0.15, dusk: 0.6, night: 0.7 } },
  summer: { cicada: { dawn: 0, day: 0.6, dusk: 0.1, night: 0 }, treeCricket: { dawn: 0.2, day: 0, dusk: 0.6, night: 1 } },
  autumn: { treeCricket: { dawn: 0, day: 0, dusk: 0.3, night: 0.45 } },
};

const WIND: Record<Season, number> = { spring: 0.4, summer: 0.3, autumn: 0.65 };

/** What is heard of the wood right now (T7.2). Only a reading of the game: nothing in the game depends on it. */
export function soundscapeOf(state: GameState): Soundscape {
  const layers: Soundscape['layers'] = { wind: 0, rain: 0, cicada: 0, treeCricket: 0, fieldCricket: 0 };
  // Under the snow only the wind is left.
  if (state.outcome && state.outcome.kind !== 'extinct') return { layers: { ...layers, wind: 1 }, voices: {} };
  const { season, phase } = momentAt(state.tick);
  layers.wind = WIND[season];
  if (isRaining(state)) return { layers: { ...layers, wind: Math.max(0.55, layers.wind), rain: 1 }, voices: {} };
  for (const [insect, loudness] of Object.entries(INSECTS[season])) layers[insect as Layer] = loudness[phase];
  // In the worst of the heat only the cicadas are left: their noise says that the sun is dangerous.
  if (isScorching(state)) return { layers: { ...layers, cicada: 1 }, voices: {} };
  return { layers, voices: CALLS[season][phase] };
}
