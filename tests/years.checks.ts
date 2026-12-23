import { describe, expect, it } from 'vitest';
import { TICKS_PER_YEAR } from '../src/sim/clock.ts';
import { createGame } from '../src/sim/game.ts';
import { serializeGame } from '../src/sim/save.ts';
import { busyPlayer, playUntil } from './helpers.ts';

/** Whole years played twice; two test files share the seeds, so they run side by side. */
export function checkYears(seeds: readonly number[]): void {
  describe('same seed and same actions', () => {
    it.each(seeds)('give the same year (seed %i)', (seed) => {
      const first = playUntil(createGame(seed), TICKS_PER_YEAR, busyPlayer(seed));
      const second = playUntil(createGame(seed), TICKS_PER_YEAR, busyPlayer(seed));
      expect(first.actions.length).toBeGreaterThan(500);
      expect(serializeGame(second) === serializeGame(first)).toBe(true);
    });
  });
}
