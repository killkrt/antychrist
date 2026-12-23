import { countLater, record } from './chronicle.ts';
import { workersOf } from './colony.ts';
import type { GameState } from './game.ts';
import { WINTER } from './tuning.ts';

/** How a game ended (§7). */
export interface Outcome {
  kind: 'survived' | 'frozen' | 'extinct';
  /** Workers and stores when the nest closed for the winter. */
  workers: number;
  stores: number;
  /** Workers alive at the thaw: the score. */
  survivors: number;
}

/** Workers that would see the spring if winter came now, by the stores alone. */
export function wouldSurvive(state: GameState): number {
  return Math.min(workersOf(state), Math.floor(state.colony.stores / WINTER.storesPerWorker));
}

/** The nest closes at the end of the last day: who has no food does not see the spring, and too few cannot keep the queen warm. */
export function passWinter(state: GameState): void {
  const { colony } = state;
  if (state.outcome) return;
  // Everybody comes home; those with the egg of a fly would have died the day after.
  colony.resting += state.ants.length;
  state.ants = [];
  const doomed = Math.min(colony.infected.length, colony.resting);
  colony.resting -= doomed;
  colony.losses.fly += doomed;
  // Each is told with the fly it owes its death to.
  for (const { entry } of colony.infected.slice(0, doomed)) countLater(state, 'infectedDied', entry);
  colony.infected = [];
  colony.brood = [];

  const workers = colony.resting;
  const { stores } = colony;
  const fed = wouldSurvive(state);
  const survivors = fed >= WINTER.minWorkers ? fed : 0;
  colony.losses.winter += workers - survivors;
  colony.resting = survivors;
  colony.stores = Math.max(0, stores - fed * WINTER.storesPerWorker);
  state.outcome = { kind: survivors > 0 ? 'survived' : 'frozen', workers, stores, survivors };
  record(state, survivors > 0 ? 'thaw' : 'frozen', { count: workers - survivors });
}
