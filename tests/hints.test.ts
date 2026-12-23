import { beforeEach, expect, test, vi } from 'vitest';
import { PLAYERS } from '../src/players/index.ts';
import { TICKS_PER_DAY } from '../src/sim/clock.ts';
import { advance, createGame } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { act } from '../src/sim/player.ts';
import { createHints, HINTS } from '../src/ui/hints.ts';
import type { HintName } from '../src/ui/hints.ts';

let kept: Map<string, string>;
beforeEach(() => {
  kept = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
});

type Hints = ReturnType<typeof createHints>;
/** Plays on, reading every hint as soon as it is in sight; tells which came, and on what tick. */
function readAll(state: GameState, hints: Hints, untilTick: number, prudent = false): Map<HintName, number> {
  const came = new Map<HintName, number>();
  while (state.tick < untilTick && !state.outcome) {
    if (prudent) for (const order of PLAYERS.prudent(state)) act(state, order);
    advance(state);
    hints.look(state);
    for (let name = hints.current; name; name = hints.current) {
      expect(came.has(name)).toBe(false);
      came.set(name, state.tick);
      hints.close();
    }
  }
  return came;
}

test('the first lessons come one at a time, in the first three days', () => {
  const state = createGame(1);
  const hints = createHints();
  hints.restart(state);
  const came = readAll(state, hints, 2 * TICKS_PER_DAY + 10);
  expect(came.get('start')).toBe(1);
  expect(came.get('trail')).toBeGreaterThan(1);
  expect(came.get('scents')).toBe(TICKS_PER_DAY);
  expect(came.get('views')).toBe(2 * TICKS_PER_DAY);
});

test('over a year each danger is explained at its first signal, and never again in another game', () => {
  const state = createGame(1);
  const hints = createHints();
  hints.restart(state);
  const came = readAll(state, hints, Infinity, true);
  const firstOf = (...kinds: string[]) => state.chronicle.find(({ kind }) => kinds.includes(kind))!.tick;
  expect(came.get('bird')).toBe(firstOf('birdShadow', 'birdStruck', 'birdMissed'));
  expect(came.get('spider')).toBe(firstOf('webWeaving', 'webReady', 'webGivenUp', 'webLeft'));
  expect(came.get('fly')).toBe(firstOf('flyHovering', 'flyLanded', 'flyGaveUp'));
  expect(came.get('rival')).toBe(firstOf('rivalScout', 'rivalLost', 'rivalKnows'));
  expect(came.get('rain')).toBe(firstOf('rainComing'));
  expect(came.get('heat')).toBe(firstOf('heatArrived'));
  expect(came.has('winter')).toBe(true);

  const next = createGame(1);
  const later = createHints();
  later.restart(next);
  const again = readAll(next, later, 5 * TICKS_PER_DAY);
  for (const name of again.keys()) expect(came.has(name)).toBe(false);
});

test('a danger is read first, and what it pushed aside comes back', () => {
  const state = createGame(1);
  const hints = createHints();
  hints.restart(state);
  hints.look(state);
  expect(hints.current).toBe('start');
  state.colony.stores = 0;
  hints.look(state);
  expect(hints.current).toBe('hunger');
  expect(hints.waiting).toBe(1);
  hints.close();
  expect(hints.current).toBe('start');
});

test('what was not read is given again; what was read only on request', () => {
  const state = createGame(1);
  const hints = createHints();
  hints.restart(state);
  hints.look(state);
  hints.silence();
  expect(hints.current).toBeNull();
  hints.look(state);
  expect(hints.current).toBe('start');
  hints.close();
  hints.look(state);
  expect(hints.current).toBeNull();
  hints.startOver();
  hints.look(state);
  expect(hints.current).toBe('start');
});

test('what happens while hints are not wanted is no news once they are', () => {
  const state = createGame(1);
  const hints = createHints();
  hints.restart(state);
  while (!state.chronicle.some(({ kind }) => kind === 'rainComing')) {
    advance(state);
    hints.look(state, false);
  }
  expect(hints.current).toBeNull();
  hints.look(state);
  for (; hints.current; hints.close()) expect(hints.current).not.toBe('rain');
});

test('a game taken up late skips the first lessons and what has already happened', () => {
  const state = createGame(1);
  while (state.tick < 8 * TICKS_PER_DAY) advance(state);
  const hints = createHints();
  hints.restart(state);
  hints.look(state);
  const early: (HintName | null)[] = ['start', 'trail', 'scents', 'views', 'bird', 'spider', 'rain'];
  for (; hints.current; hints.close()) expect(early).not.toContain(hints.current);
});

test.each(['broken {', 'null', '7', '["nothing"]'])('unreadable notes, %s, count as nothing read', (text) => {
  kept.set('antychrist.hints', text);
  const state = createGame(1);
  const hints = createHints();
  hints.restart(state);
  hints.look(state);
  expect(hints.current).toBe(Object.keys(HINTS)[0]);
});
