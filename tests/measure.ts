import type { GameState } from '../src/sim/game.ts';
import type { GameMap } from '../src/sim/map.ts';
import { forEachStep, gap, xOf, yOf } from '../src/sim/map.ts';

/** A trace this strong is what an ant or two have just laid; weaker ones are fading away. */
export const CLEAR_TRAIL = 0.5;

/** Cells that a clear trail joins to the nest without gaps. */
export function joinedToNest(state: GameState): Uint8Array {
  const { map, scents } = state;
  const joined = new Uint8Array(scents.trail.length);
  const queue = [map.nest];
  joined[map.nest] = 1;
  for (const cell of queue) {
    forEachStep(map, cell, (next) => {
      if (joined[next] || scents.trail[next] < CLEAR_TRAIL) return;
      joined[next] = 1;
      queue.push(next);
    });
  }
  return joined;
}

/** Highest value of a layer within a few cells of a place. */
export function highestAround(map: GameMap, layer: ArrayLike<number>, place: number, reach: number): number {
  const far = Math.ceil(reach);
  let highest = 0;
  for (let y = Math.max(0, yOf(map, place) - far); y <= Math.min(map.size - 1, yOf(map, place) + far); y++) {
    for (let x = Math.max(0, xOf(map, place) - far); x <= Math.min(map.size - 1, xOf(map, place) + far); x++) {
      const cell = y * map.size + x;
      if (gap(map, cell, place) <= reach) highest = Math.max(highest, layer[cell]);
    }
  }
  return highest;
}
