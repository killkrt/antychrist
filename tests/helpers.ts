import { advance } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { act, PAINTS } from '../src/sim/player.ts';
import type { PlayerOrder } from '../src/sim/player.ts';
import { createRng, intBetween, nextFloat, pick } from '../src/sim/rng.ts';
import type { Rng } from '../src/sim/rng.ts';

/** A busy player whose choices depend only on its own seed and the tick. */
export function busyPlayer(seed: number): (state: GameState) => PlayerOrder[] {
  return (state) => {
    const rng = createRng(seed, 1000 + state.tick);
    if (nextFloat(rng) > 0.08) return [];
    const cells = brush(rng, state.map.size);
    const choice = nextFloat(rng);
    if (choice < 0.2) return [{ type: 'erase', cells }];
    if (choice < 0.3) return [{ type: 'alarm', cell: cells[0] }];
    return [{ type: 'paint', pheromone: pick(rng, PAINTS), cells }];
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

export function run(state: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) advance(state);
}
