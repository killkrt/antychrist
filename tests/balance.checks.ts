import { expect, it } from 'vitest';
import { TICKS_PER_DAY, TICKS_PER_YEAR } from '../src/sim/clock.ts';
import { createGame } from '../src/sim/game.ts';
import { findImpossible } from '../src/sim/invariants.ts';
import { PLAYERS } from '../src/players/index.ts';
import type { PlayerName } from '../src/players/index.ts';
import { playUntil } from './helpers.ts';

/**
 * A quick guard on the balance (CONCEPT §10): ten whole years for one player. The real measure is on a hundred
 * seeds, with `npm run simulate`; the limits here are wider, because ten games say little.
 */
export function checkBalance(player: PlayerName, atLeast: number, atMost: number): void {
  let survived = 0;
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])(`${player} reaches the end of the year with nothing impossible (seed %i)`, (seed) => {
    const state = createGame(seed);
    for (let day = 1; day * TICKS_PER_DAY <= TICKS_PER_YEAR; day++) {
      playUntil(state, day * TICKS_PER_DAY, PLAYERS[player]);
      expect(findImpossible(state), `day ${day}`).toEqual([]);
    }
    expect(state.outcome).not.toBeNull();
    if (state.outcome!.kind === 'survived') survived++;
  });

  it(`${player} survives the winter between ${atLeast} and ${atMost} times out of ten`, () => {
    expect(survived).toBeGreaterThanOrEqual(atLeast);
    expect(survived).toBeLessThanOrEqual(atMost);
  });
}
