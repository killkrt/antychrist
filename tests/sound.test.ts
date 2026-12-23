import { readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { momentAt, SEASONS, TICKS_PER_YEAR } from '../src/sim/clock.ts';
import type { Phase, Season } from '../src/sim/clock.ts';
import { createGame } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { ALL_FILES } from '../src/ui/sound/files.ts';
import { soundscapeOf } from '../src/ui/sound/soundscape.ts';

const PHASES: readonly Phase[] = ['dawn', 'day', 'dusk', 'night'];
const DRY = { sky: 'clear', rainFrom: 0, rainUntil: 0 } as const;

/** A game taken to the first tick of a phase in the middle of a season, under a clear sky. */
function gameAt(season: Season, phase: Phase): GameState {
  const state = createGame(1);
  state.weather.today = { ...DRY };
  for (let tick = 0; tick < TICKS_PER_YEAR; tick++) {
    const now = momentAt(tick);
    if (now.season !== season || now.phase !== phase) continue;
    state.tick = tick;
    return state;
  }
  throw new Error(`No ${phase} in ${season}`);
}

test('every recording that is named exists, and none is left over', () => {
  const found = readdirSync('public/assets/sound').map((name) => name.replace(/\.mp3$/, ''));
  expect([...found].sort()).toEqual([...ALL_FILES].sort());
});

test('no two moments of the year sound the same, and none is silent', () => {
  const heard = SEASONS.flatMap((season) => PHASES.map((phase) => JSON.stringify(soundscapeOf(gameAt(season, phase)))));
  expect(new Set(heard).size).toBe(heard.length);
  for (const each of heard) expect(Object.keys(JSON.parse(each).voices).length).toBeGreaterThan(0);
});

test('rain silences animals and insects', () => {
  const state = gameAt('summer', 'day');
  state.weather.today = { sky: 'rain', rainFrom: state.tick, rainUntil: state.tick + 10 };
  const { layers, voices } = soundscapeOf(state);
  expect(voices).toEqual({});
  expect(layers).toMatchObject({ rain: 1, cicada: 0, treeCricket: 0, fieldCricket: 0 });
});

test('the dangerous hours of the heat belong to the cicadas', () => {
  const state = gameAt('summer', 'day');
  const before = soundscapeOf(state).layers.cicada;
  state.weather.today = { ...DRY, sky: 'heat' };
  state.tick += 180;
  expect(soundscapeOf(state).layers.cicada).toBeGreaterThan(before);
  expect(soundscapeOf(state).voices).toEqual({});
});

test('in winter only the wind is left', () => {
  const state = gameAt('autumn', 'night');
  state.outcome = { kind: 'survived' } as GameState['outcome'];
  const { layers, voices } = soundscapeOf(state);
  expect(voices).toEqual({});
  expect(Object.values(layers).filter((loudness) => loudness > 0)).toEqual([1]);
});
