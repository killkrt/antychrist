import { describe, expect, it } from 'vitest';
import { TICKS_PER_DAY } from '../src/sim/clock.ts';
import { workersOf } from '../src/sim/colony.ts';
import type { FoodSource } from '../src/sim/food.ts';
import { advance, createGame } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { findImpossible } from '../src/sim/invariants.ts';
import { gap } from '../src/sim/map.ts';
import { ANT, COLONY } from '../src/sim/tuning.ts';
import { CLEAR_TRAIL, highestAround, joinedToNest } from './measure.ts';

const DAYS = 6;
/** How far from an empty source its old trail is looked for. */
const REACH = 2;
/** Trail laid this close seeps in, so the place counts as still in use. */
const SEEP = 2;
/** Every how many ticks trails are measured. */
const LOOK = 5;

interface Ending {
  cell: number;
  tick: number;
  /** Last time an ant laid trail here, for this source or on its way from another one. */
  lastLaid: number;
  faded: number | null;
  nextFood: number | null;
}

interface Watched {
  state: GameState;
  foundNearby: boolean;
  longestTrail: number;
  endings: Ending[];
  oldestAnt: number;
  mostVisits: number;
}

/** Watches the first days of a colony, with nobody playing. */
function watch(seed: number): Watched {
  const state = createGame(seed);
  const near = state.food.filter((source) => bandOf(state, source) === 'near');
  const steady = new Map<number, number>();
  const visits = new Map<number, Map<number, number>>();
  /** What each ant had left to walk a tick ago: walking always changes it. */
  const lefts = new Map<number, number>();
  const endings: Ending[] = [];
  let longestTrail = 0;
  let oldestAnt = 0;
  let mostVisits = 0;

  while (state.tick < DAYS * TICKS_PER_DAY) {
    const before = state.food;
    advance(state);
    const impossible = findImpossible(state);
    if (impossible.length > 0) throw new Error(`Seed ${seed}, tick ${state.tick}: ${impossible.join('; ')}`);

    for (const source of before) {
      if (source.loads > 0 || state.food.includes(source)) continue;
      endings.push({ cell: source.cell, tick: state.tick, lastLaid: state.tick, faded: null, nextFood: null });
    }
    for (const ending of endings) {
      if (state.food.some((source) => source.lastVisitTick > ending.tick)) ending.nextFood ??= state.tick - ending.tick;
      if (ending.faded !== null) continue;
      if (state.ants.some((ant) => ant.load && gap(state.map, ant.from, ending.cell) <= REACH + SEEP)) {
        ending.lastLaid = state.tick;
      } else if (state.tick % LOOK === 0 && highestAround(state.map, state.scents.trail, ending.cell, REACH) < CLEAR_TRAIL) {
        ending.faded = state.tick - ending.lastLaid;
      }
    }
    if (state.tick % LOOK === 0) {
      const joined = joinedToNest(state);
      for (const source of state.food) {
        const ticks = highestAround(state.map, joined, source.cell, 1.5) > 0 ? (steady.get(source.id) ?? 0) + LOOK : 0;
        steady.set(source.id, ticks);
        longestTrail = Math.max(longestTrail, ticks);
      }
    }
    for (const ant of state.ants) {
      oldestAnt = Math.max(oldestAnt, ant.age);
      const stoodStill = lefts.get(ant.id) === ant.left;
      lefts.set(ant.id, ant.left);
      // An ant stuck in a web has not crossed its cell again.
      if (stoodStill || ant.left <= ant.cost - ANT.pace) continue;
      let cells = visits.get(ant.id);
      if (!cells) visits.set(ant.id, (cells = new Map()));
      const count = (cells.get(ant.cell) ?? 0) + 1;
      cells.set(ant.cell, count);
      mostVisits = Math.max(mostVisits, count);
    }
  }
  return {
    state,
    foundNearby: near.every((source) => source.lastVisitTick > source.bornTick),
    longestTrail,
    endings,
    oldestAnt,
    mostVisits,
  };
}

function bandOf(state: GameState, source: FoodSource) {
  return state.map.foodSites.find((site) => site.cell === source.cell)!.band;
}

/** The closing criteria of M1 on 25 seeds; four test files share the hundred, so they run side by side. */
export function checkColonies(firstSeed: number): void {
  const seeds = Array.from({ length: 25 }, (_, i) => firstSeed + i);

  describe(`colonies left alone, seeds ${firstSeed}–${firstSeed + 24}`, () => {
    it.each(seeds)('seed %i: finds food, keeps trails, moves on, never goes in circles', (seed) => {
      const { state, foundNearby, longestTrail, endings, oldestAnt, mostVisits } = watch(seed);
      expect(foundNearby, 'found all the food close to the nest').toBe(true);
      expect(longestTrail, 'an unbroken trail for half a day').toBeGreaterThanOrEqual(TICKS_PER_DAY / 2);
      for (const ending of endings) {
        if (state.tick - ending.lastLaid > TICKS_PER_DAY) expect(ending.faded, 'old trail gone').not.toBeNull();
        if (ending.faded !== null) expect(ending.faded, 'old trail gone within a day').toBeLessThanOrEqual(TICKS_PER_DAY);
        if (state.tick - ending.tick > TICKS_PER_DAY) expect(ending.nextFood, 'other food found').not.toBeNull();
      }
      // The longest search plus the walk home from the far corners of a map.
      expect(oldestAnt, 'every ant comes home').toBeLessThan(ANT.patience[1] + 400);
      expect(mostVisits, 'times one ant crosses one cell').toBeLessThanOrEqual(20);
      // What the predators take afterwards is the business of the balance (balance.checks.ts), not of the colony.
      const eaten = Object.values(state.colony.losses).reduce((sum, count) => sum + count, 0) - state.colony.losses.hunger;
      expect(workersOf(state) + eaten, 'the colony raises new workers').toBeGreaterThan(COLONY.startWorkers);
      expect(state.colony.losses.hunger, 'and feeds them').toBe(0);
    });
  });
}
