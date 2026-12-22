import { advance } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { act, PHEROMONES } from '../src/sim/player.ts';
import type { PlayerOrder } from '../src/sim/player.ts';
import { createRng, intBetween, nextFloat, pick } from '../src/sim/rng.ts';
import type { Rng } from '../src/sim/rng.ts';

/** A busy player whose choices depend only on its own seed and the tick. */
export function busyPlayer(seed: number): (state: GameState) => PlayerOrder[] {
  return (state) => {
    const rng = createRng(seed, 1000 + state.tick);
    if (nextFloat(rng) > 0.05) return [];
    const cells = brush(rng, state.map.size);
    return nextFloat(rng) < 0.2
      ? [{ type: 'erase', cells }]
      : [{ type: 'paint', pheromone: pick(rng, PHEROMONES), cells }];
  };
}

function brush(rng: Rng, size: number): number[] {
  const x = intBetween(rng, [0, size - 4]);
  const y = intBetween(rng, [0, size - 4]);
  return [0, 1, 2, 3].flatMap((dy) => [0, 1, 2, 3].map((dx) => (y + dy) * size + x + dx));
}

export function playUntil(state: GameState, tick: number, player: (state: GameState) => PlayerOrder[]): GameState {
  while (state.tick < tick) {
    for (const order of player(state)) act(state, order);
    advance(state);
  }
  return state;
}
