import { FOOD } from '../src/sim/tuning.ts';
import type { FoodKind, FoodSource } from '../src/sim/food.ts';
import type { GameState } from '../src/sim/game.ts';
import type { GameMap } from '../src/sim/map.ts';

export const SIZE = 96;
export const at = (x: number, y: number): number => y * SIZE + x;

/** Bare ground everywhere, with the nest in the middle and no place where food appears by itself. */
export function bareMap(): GameMap {
  return {
    size: SIZE,
    terrain: new Uint8Array(SIZE * SIZE),
    cover: new Float32Array(SIZE * SIZE),
    elevation: new Uint8Array(SIZE * SIZE).fill(1),
    nest: at(48, 48),
    foodSites: [],
    trees: [],
  };
}

export function putFood(state: GameState, kind: FoodKind, cell: number, loads: number = FOOD.loads[kind]): FoodSource {
  const source = { id: state.nextFoodId++, kind, cell, loads, bornTick: state.tick, lastVisitTick: state.tick, found: false, tree: null };
  state.food.push(source);
  return source;
}
