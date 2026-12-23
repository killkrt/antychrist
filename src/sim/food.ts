import { record } from './chronicle.ts';
import { momentAt, TICKS_PER_DAY } from './clock.ts';
import type { GameState } from './game.ts';
import { gap } from './map.ts';
import { nextFloat, pick, pickWeighted } from './rng.ts';
import { ANT, FOOD } from './tuning.ts';
import { isFlooded } from './weather.ts';

export type FoodKind = keyof typeof FOOD.loads;

export interface FoodSource {
  id: number;
  kind: FoodKind;
  cell: number;
  loads: number;
  bornTick: number;
  /** Last time an ant touched it; the birth tick until then. */
  lastVisitTick: number;
  found: boolean;
}

/** Food waiting on the first morning: one source close by, the others not far. */
export function placeFirstFood(state: GameState): void {
  addSource(state, freeSites(state).filter((site) => site.band === 'near'));
  for (let i = 1; i < FOOD.atStart; i++) {
    addSource(state, freeSites(state).filter((site) => site.band !== 'far'));
  }
}

export function growFoodAtDawn(state: GameState): void {
  if (state.food.length >= FOOD.maxSources) return;
  if (nextFloat(state.rng) < FOOD.dawnChance[momentAt(state.tick).season]) addSource(state, freeSites(state));
  for (let missing = FOOD.minSources - state.food.length; missing > 0; missing--) addSource(state, freeSites(state));
}

/** Food changes by itself: fruit rots, honeydew refills while someone comes for it (§4.6). */
export function ageFood(state: GameState): void {
  for (const source of state.food) {
    const age = state.tick - source.bornTick;
    if (
      source.kind === 'honeydew' &&
      source.loads < FOOD.loads.honeydew &&
      age % FOOD.honeydew.refillTicks === 0
    ) {
      source.loads++;
    }
  }
  const gone = state.food.filter((source) => isGone(state, source));
  if (gone.length === 0) return;
  state.food = state.food.filter((source) => !gone.includes(source));
  for (const { found, loads, kind, cell } of gone) {
    // Nobody can miss what was never found.
    if (found) record(state, kind === 'honeydew' ? 'foodAbandoned' : loads === 0 ? 'foodFinished' : 'foodRotted', { cell, food: kind });
  }
}

function isGone(state: GameState, source: FoodSource): boolean {
  switch (source.kind) {
    case 'honeydew':
      return state.tick - source.lastVisitTick >= FOOD.honeydew.abandonedDays * TICKS_PER_DAY;
    case 'fruit':
      return source.loads === 0 || state.tick - source.bornTick >= FOOD.fruitDays * TICKS_PER_DAY;
    default:
      return source.loads === 0;
  }
}

/** Ticks before a source is lost if nobody does anything; null for those that wait. */
export function ticksToLive(state: GameState, source: FoodSource): number | null {
  if (source.kind === 'fruit') return Math.max(0, source.bornTick + FOOD.fruitDays * TICKS_PER_DAY - state.tick);
  if (source.kind === 'honeydew') return Math.max(0, source.lastVisitTick + FOOD.honeydew.abandonedDays * TICKS_PER_DAY - state.tick);
  return null;
}

/** The source an ant on this cell can touch, if any. */
export function sourceWithinReach(state: GameState, cell: number): FoodSource | undefined {
  // Sources stand several cells apart, so at most one is this close. 1.5 takes in the diagonals.
  return state.food.find((source) => gap(state.map, source.cell, cell) <= ANT.touch * 1.5);
}

/** Where the smell of food comes from, for an ant on this cell; undefined when there is none. */
export function smelledFood(state: GameState, cell: number): number | undefined {
  // Food under water draws nobody.
  return state.food.find((source) => source.loads > 0 && !isFlooded(state, source.cell) && gap(state.map, source.cell, cell) <= ANT.smell)?.cell;
}

/** Takes one load and says how exciting the find was; undefined when nothing is left. */
export function takeLoad(state: GameState, source: FoodSource): number | undefined {
  source.lastVisitTick = state.tick;
  if (!source.found) record(state, 'foodFound', { cell: source.cell, food: source.kind });
  source.found = true;
  if (source.loads === 0) return undefined;
  const plenty = Math.min(1, source.loads / FOOD.plentyLoads);
  source.loads--;
  return FOOD.richness[source.kind] * (FOOD.scantRichness + (1 - FOOD.scantRichness) * plenty);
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
    lastVisitTick: state.tick,
    found: false,
  });
}
