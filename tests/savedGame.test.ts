import { beforeEach, expect, test, vi } from 'vitest';
import { TICKS_PER_YEAR } from '../src/sim/clock.ts';
import { advance, createGame } from '../src/sim/game.ts';
import { fingerprint, SAVE_VERSION } from '../src/sim/save.ts';
import { loadGame, storeGame } from '../src/ui/savedGame.ts';

let kept: Map<string, string>;
beforeEach(() => {
  kept = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
    removeItem: (key: string) => kept.delete(key),
  });
});

test('a stored game continues exactly where it stopped', () => {
  const state = createGame(7);
  for (let i = 0; i < 900; i++) advance(state);
  storeGame(state);
  const again = loadGame()!;
  for (let i = 0; i < 300; i++) {
    advance(state);
    advance(again);
  }
  expect(fingerprint(again)).toBe(fingerprint(state));
});

test('a finished or extinct game is not offered again', () => {
  const state = createGame(7);
  storeGame(state);
  storeGame({ ...state, tick: TICKS_PER_YEAR });
  expect(loadGame()).toBeNull();
  storeGame(state);
  storeGame({ ...state, colony: { ...state.colony, extinctTick: 5 } });
  expect(loadGame()).toBeNull();
});

test('a game from another version is ignored', () => {
  storeGame(createGame(7));
  for (const [key, text] of kept) kept.set(key, text.replace(`"version":${SAVE_VERSION}`, '"version":1'));
  expect(loadGame()).toBeNull();
});
