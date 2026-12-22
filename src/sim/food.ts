import { momentAt } from './clock.ts';
import type { GameState } from './game.ts';
import { nextFloat, pick, pickWeighted } from './rng.ts';
import { FOOD } from './tuning.ts';

export type FoodKind = keyof typeof FOOD.loads;

export interface FoodSource {
  id: number;
  kind: FoodKind;
  cell: number;
  loads: number;
  bornTick: number;
}

/** Food waiting on the first morning, close enough to be found soon. */
export function placeFirstFood(state: GameState): void {
  for (let i = 0; i < FOOD.atStart; i++) {
    addSource(state, freeSites(state).filter((site) => site.band !== 'far'));
  }
}

export function growFoodAtDawn(state: GameState): void {
  if (state.food.length >= FOOD.maxSources) return;
  if (nextFloat(state.rng) < FOOD.dawnChance) addSource(state, freeSites(state));
}

function freeSites(state: GameState) {
  return state.map.foodSites.filter((site) => state.food.every((source) => source.cell !== site.cell));
}

function addSource(state: GameState, sites: { cell: number }[]): void {
  if (sites.length === 0) return;
  const kind = pickWeighted(state.rng, FOOD.seasonWeights[momentAt(state.tick).season]);
  state.food.push({
    id: state.nextFoodId++,
    kind,
    cell: pick(state.rng, sites).cell,
    loads: FOOD.loads[kind],
    bornTick: state.tick,
  });
}
