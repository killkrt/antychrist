import { isDawnStart, isYearOver } from './clock.ts';
import { growFoodAtDawn, placeFirstFood } from './food.ts';
import type { FoodSource } from './food.ts';
import type { GameMap } from './map.ts';
import { generateMap } from './mapgen.ts';
import { act, createPlayerScents } from './player.ts';
import type { PlayerAction, PlayerScents } from './player.ts';
import { createRng } from './rng.ts';
import type { Rng } from './rng.ts';

const EVENTS_STREAM = 2;

/**
 * A whole game. Everything that affects what happens next is in here, as plain
 * data and typed arrays, so that saving it saves the game (see save.ts).
 */
export interface GameState {
  seed: number;
  tick: number;
  rng: Rng;
  map: GameMap;
  food: FoodSource[];
  nextFoodId: number;
  playerScents: PlayerScents;
  /** Every action of the player so far, in order. */
  actions: PlayerAction[];
}

export function createGame(seed: number): GameState {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new Error(`A seed is a whole number from 0 to ${0xffffffff}, not ${seed}`);
  }
  const map = generateMap(seed);
  const state: GameState = {
    seed,
    tick: 0,
    rng: createRng(seed, EVENTS_STREAM),
    map,
    food: [],
    nextFoodId: 1,
    playerScents: createPlayerScents(map.terrain.length),
    actions: [],
  };
  placeFirstFood(state);
  return state;
}

/** Moves the world one tick forward. Does nothing once the year is over. */
export function advance(state: GameState): void {
  if (isYearOver(state.tick)) return;
  state.tick++;
  if (isDawnStart(state.tick) && !isYearOver(state.tick)) growFoodAtDawn(state);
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
