import { beforeEach, expect, test, vi } from 'vitest';
import { advance, createGame } from '../src/sim/game.ts';
import { fingerprint, SAVE_VERSION } from '../src/sim/save.ts';
import { clearSlot, labelOf, loadGame, loadSlot, storeGame, storeInSlot } from '../src/ui/savedGame.ts';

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

test('a finished game is not offered again', () => {
  const state = createGame(7);
  storeGame(state);
  storeGame({ ...state, outcome: { kind: 'extinct', workers: 0, stores: 0, survivors: 0 } });
  expect(loadGame()).toBeNull();
});

test('each place keeps a game of its own, apart from the one in progress', () => {
  const [first, second] = [createGame(7), createGame(8)];
  for (let i = 0; i < 700; i++) advance(first);
  expect(storeInSlot(1, first)).toBe(true);
  expect(storeInSlot(3, second)).toBe(true);
  storeGame(second);
  expect(fingerprint(loadSlot(1)!)).toBe(fingerprint(first));
  expect(fingerprint(loadSlot(3)!)).toBe(fingerprint(second));
  expect(labelOf(1)).toMatchObject({ seed: 7, day: 2, season: 'spring' });
  expect(labelOf(2)).toBeNull();
  expect(loadSlot(2)).toBeNull();
  clearSlot(1);
  expect(labelOf(1)).toBeNull();
  expect(loadSlot(1)).toBeNull();
  expect(fingerprint(loadGame()!)).toBe(fingerprint(second));
});

test('when there is no room, what was in the place stays there', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  storeInSlot(1, createGame(7));
  const { setItem } = localStorage;
  let full = true;
  localStorage.setItem = (key, value) => {
    if (full) {
      full = false;
      throw new Error('QuotaExceededError');
    }
    setItem(key, value);
  };
  expect(storeInSlot(1, createGame(8))).toBe(false);
  expect(loadSlot(1)!.seed).toBe(7);
  expect(labelOf(1)!.seed).toBe(7);
});

test('a game from another version is ignored', () => {
  storeGame(createGame(7));
  for (const [key, text] of kept) kept.set(key, text.replace(`"version":${SAVE_VERSION}`, '"version":1'));
  expect(loadGame()).toBeNull();
});
