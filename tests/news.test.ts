import { expect, test } from 'vitest';
import { PLAYERS } from '../src/players/index.ts';
import { TICKS_PER_YEAR } from '../src/sim/clock.ts';
import { dailyNeed } from '../src/sim/colony.ts';
import { advance, createGame } from '../src/sim/game.ts';
import { act } from '../src/sim/player.ts';
import { createWatch } from '../src/ui/news.ts';
import type { Stop } from '../src/ui/news.ts';

test('over a year every signal, scout and rain of the chronicle is told once, at its own tick', () => {
  const state = createGame(1);
  const watch = createWatch();
  watch.restart(state);
  const told: Record<Stop, number[]> = { predator: [], rival: [], rain: [], hunger: [] };
  const recorded: Record<Exclude<Stop, 'hunger'>, number[]> = { predator: [], rival: [], rain: [] };
  while (state.tick < TICKS_PER_YEAR - 1 && !state.outcome) {
    for (const order of PLAYERS.prudent(state)) act(state, order);
    const before = state.chronicle.length;
    advance(state);
    // An entry changes with its story, so it is read as soon as it is written.
    for (const { kind } of state.chronicle.slice(before)) {
      if (kind === 'birdShadow' || kind === 'webWeaving' || kind === 'flyHovering') recorded.predator.push(state.tick);
      if (kind === 'rivalScout') recorded.rival.push(state.tick);
      if (kind === 'rainComing') recorded.rain.push(state.tick);
    }
    for (const { stop } of watch.look(state)) if (stop) told[stop].push(state.tick);
  }
  for (const stop of ['predator', 'rival', 'rain'] as const) {
    expect(recorded[stop].length).toBeGreaterThan(0);
    expect(told[stop]).toEqual(recorded[stop]);
  }
});

test('hunger is told when it begins, and again only after the colony has been fed', () => {
  const state = createGame(1);
  const watch = createWatch();
  const hungerAt = (days: number) => {
    state.colony.stores = dailyNeed(state) * days;
    return watch.look(state).some(({ stop }) => stop === 'hunger');
  };
  watch.restart(state);
  expect([3, 0.9, 0.5, 1.1, 0.9, 2.1, 0.9].map(hungerAt)).toEqual([false, true, false, false, false, false, true]);
});

test('a game opened while the colony is hungry does not tell it as news', () => {
  const state = createGame(1);
  state.colony.stores = 0;
  const watch = createWatch();
  watch.restart(state);
  expect(watch.look(state)).toEqual([]);
});
