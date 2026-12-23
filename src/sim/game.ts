import { moveAnts } from './ants.ts';
import type { Ant } from './ants.ts';
import { record } from './chronicle.ts';
import type { ChronicleEntry } from './chronicle.ts';
import { isDawnStart, isYearOver } from './clock.ts';
import { createColony, runNest, welcome } from './colony.ts';
import type { Colony } from './colony.ts';
import { ageFood, growFoodAtDawn, placeFirstFood } from './food.ts';
import type { FoodSource } from './food.ts';
import type { GameMap } from './map.ts';
import { generateMap } from './mapgen.ts';
import { createInfluence, updateInfluence } from './influence.ts';
import type { Influence } from './influence.ts';
import { act, createPlayerScents, refillEssence } from './player.ts';
import type { PlayerAction, PlayerScents } from './player.ts';
import { createMinds, isInSeason, runPredators } from './predators/index.ts';
import type { Mind, PredatorKind } from './predators/predator.ts';
import { createRng } from './rng.ts';
import type { Rng } from './rng.ts';
import { createColonyScents, updateTrail } from './scents.ts';
import type { ColonyScents } from './scents.ts';
import { ESSENCE } from './tuning.ts';
import { createWeather, runWeather } from './weather.ts';
import type { Weather } from './weather.ts';
import { passWinter } from './winter.ts';
import type { Outcome } from './winter.ts';

const EVENTS_STREAM = 2;
const ANTS_STREAM = 3;

/**
 * A whole game. Everything that affects what happens next is in here, as plain
 * data and typed arrays, so that saving it saves the game (see save.ts).
 */
export interface GameState {
  seed: number;
  tick: number;
  /** Chance in the world: what appears, and where. */
  rng: Rng;
  /** Chance in the ants, kept apart so that what they do does not change what appears. */
  antRng: Rng;
  map: GameMap;
  weather: Weather;
  food: FoodSource[];
  nextFoodId: number;
  colony: Colony;
  /** The workers outside the nest. */
  ants: Ant[];
  nextAntId: number;
  scents: ColonyScents;
  playerScents: PlayerScents;
  influence: Influence;
  predators: Record<PredatorKind, Mind>;
  /** Everything worth telling so far, in order (§8). */
  chronicle: ChronicleEntry[];
  /** What the player can still spend on scents (§5.1). */
  essence: number;
  /** Every action of the player so far, in order. */
  actions: PlayerAction[];
  /** Null until the year is over or the colony is gone (§7). */
  outcome: Outcome | null;
}

export function createGame(seed: number): GameState {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new Error(`A seed is a whole number from 0 to ${0xffffffff}, not ${seed}`);
  }
  const state = settle(seed, generateMap(seed));
  placeFirstFood(state);
  return state;
}

/** A new colony on a given map, with no food yet. */
export function settle(seed: number, map: GameMap): GameState {
  const scents = createColonyScents(map);
  return {
    seed,
    tick: 0,
    rng: createRng(seed, EVENTS_STREAM),
    antRng: createRng(seed, ANTS_STREAM),
    map,
    weather: createWeather(seed),
    food: [],
    nextFoodId: 1,
    colony: createColony(),
    ants: [],
    nextAntId: 1,
    scents,
    playerScents: createPlayerScents(map.terrain.length),
    influence: createInfluence(scents.home),
    predators: createMinds(map),
    chronicle: [],
    essence: ESSENCE.max,
    actions: [],
    outcome: null,
  };
}

/** Moves the world one tick forward; the last one brings the winter. Does nothing once the year is over. */
export function advance(state: GameState): void {
  if (isYearOver(state.tick)) return;
  state.tick++;
  if (isYearOver(state.tick)) {
    passWinter(state);
    return;
  }
  runWeather(state);
  if (isDawnStart(state.tick)) {
    growFoodAtDawn(state);
    if (isInSeason('fly', state.tick) && !isInSeason('fly', state.tick - 1)) record(state, 'fliesArrived');
  }
  refillEssence(state);
  ageFood(state);
  updateInfluence(state);
  welcome(state, moveAnts(state));
  runPredators(state);
  runNest(state);
  updateTrail(state);
}

/** Plays a game again from its seed and its recorded actions, up to a tick. */
export function replay(seed: number, actions: readonly PlayerAction[], untilTick: number): GameState {
  const state = createGame(seed);
  let next = 0;
  for (;;) {
    while (next < actions.length && actions[next].tick === state.tick) {
      const { tick: _, ...order } = actions[next++];
      act(state, order);
    }
    if (state.tick >= untilTick || isYearOver(state.tick)) return state;
    advance(state);
  }
}
