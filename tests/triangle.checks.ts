import { expect, it } from 'vitest';
import { advance, createGame } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { cellsWithin } from '../src/sim/map.ts';
import { act } from '../src/sim/player.ts';
import { PREDATOR_KINDS } from '../src/sim/predators/index.ts';
import type { PredatorKind, Visit } from '../src/sim/predators/predator.ts';
import { PREDATORS } from '../src/sim/tuning.ts';
import { run } from './helpers.ts';

/** How long the two futures are compared: from the signal to well after the predator has acted. */
const WINDOW: Record<PredatorKind, number> = { bird: 180, spider: 420, fly: 180, rival: 1000 };
const PER_GAME = 4;
/** Spiders come early, flies only in summer. */
const LAST_DAY: Record<PredatorKind, number> = { bird: 24, spider: 14, fly: 24, rival: 30 };
/** More than two seconds at normal speed: a player who saw the signal, thought, and took the tool. */
const REACTION = 22;

const COUNTERMOVES: Record<PredatorKind, (state: GameState, visit: Visit) => boolean> = {
  bird: (state, { cell }) => act(state, { type: 'alarm', cell }),
  spider: (state, { cell }) => act(state, { type: 'paint', pheromone: 'repulsion', cells: cellsWithin(state.map, cell, PREDATORS.spider.feels) }),
  fly: (state, { cell }) => act(state, { type: 'paint', pheromone: 'repulsion', cells: cellsWithin(state.map, cell, 3) }),
  // Across the way of the scout, just outside the nest.
  rival: (state, { raid }) => {
    const { road, hook } = raid!;
    return act(state, { type: 'paint', pheromone: 'repulsion', cells: cellsWithin(state.map, road[Math.max(hook, road.length - 6)], 2) });
  },
};

/** The map never changes, and keeping the same one saves working out its steps again. */
const copy = (state: GameState): GameState => ({ ...structuredClone({ ...state, map: null }), map: state.map });
const taken = ({ colony }: GameState, kind: PredatorKind) => colony.losses[kind] + (kind === 'fly' ? colony.infected.length : 0);

/** The same colony without any predator: what is left is the price of the countermove. */
function quiet(state: GameState): GameState {
  const alone = copy(state);
  for (const kind of PREDATOR_KINDS) Object.assign(alone.predators[kind], { visits: [], restUntil: 1_000_000 });
  return alone;
}

/**
 * One side of the triangle (§6.3) on real colonies: at each signal the game splits in two, with and without
 * an answer. Answering must save ants, and must cost Essence and food. Moving a trail away from a spider costs
 * so little food (about 1% in a day, on 38 signals) that only its Essence is checked: see docs/progress/M4.md.
 * A small patch by the nest against the rivals is just as cheap in food.
 */
export function checkSide(kind: PredatorKind, seeds: readonly number[]): void {
  it(`answering the ${kind} more than two seconds after its signal saves ants, and has a price`, () => {
    const costsFood = kind === 'bird' || kind === 'fly';
    let signals = 0;
    const lost = { idle: 0, answered: 0 };
    const loads = { idle: 0, answered: 0 };
    for (const seed of seeds) {
      const state = createGame(seed);
      for (let seen = 0; seen < PER_GAME && state.tick < LAST_DAY[kind] * 600; ) {
        advance(state);
        const visit = state.predators[kind].visits.find(({ tick }) => tick === state.tick);
        if (!visit) continue;
        seen++;
        signals++;
        for (const [from, sum, of] of [
          [copy(state), lost, (game: GameState) => taken(game, kind)] as const,
          ...(costsFood ? [[quiet(state), loads, (game: GameState) => game.colony.loadsCollected] as const] : []),
        ]) {
          const answered = copy(from);
          const before = of(from);
          run(from, WINDOW[kind]);
          run(answered, REACTION);
          const { essence } = answered;
          expect(COUNTERMOVES[kind](answered, visit)).toBe(true);
          expect(answered.essence).toBeLessThan(essence);
          run(answered, WINDOW[kind] - REACTION);
          sum.idle += of(from) - before;
          sum.answered += of(answered) - before;
        }
      }
    }
    expect(signals).toBeGreaterThan(seeds.length);
    expect(lost.answered, `${lost.idle} ants lost without an answer`).toBeLessThan(lost.idle * 0.75);
    if (costsFood) expect(loads.answered, `${loads.idle} loads without the countermove`).toBeLessThan(loads.idle);
  });
}
