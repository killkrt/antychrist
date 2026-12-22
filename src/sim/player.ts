import type { GameState } from './game.ts';
import { isPassable } from './map.ts';
import { PHEROMONE_TICKS } from './tuning.ts';

export type Pheromone = keyof typeof PHEROMONE_TICKS;
export const PHEROMONES = Object.keys(PHEROMONE_TICKS) as Pheromone[];

/** What the player can do, as data: a game is a seed plus the list of these (CONCEPT §10). */
export type PlayerOrder =
  | { type: 'paint'; pheromone: Pheromone; cells: number[] }
  | { type: 'erase'; cells: number[] };

export type PlayerAction = PlayerOrder & {
  /** The action happens before the world moves on from this tick. */
  tick: number;
};

/** For each pheromone, the tick at which it is gone from each cell; 0 where it was never painted. */
export type PlayerScents = Record<Pheromone, Uint16Array>;

export function createPlayerScents(cells: number): PlayerScents {
  return {
    recall: new Uint16Array(cells),
    repulsion: new Uint16Array(cells),
    alarm: new Uint16Array(cells),
  };
}

/** Carries out an order now and writes it in the game's record. */
export function act(state: GameState, order: PlayerOrder): void {
  const cellCount = state.map.terrain.length;
  for (const cell of order.cells) {
    if (!Number.isInteger(cell) || cell < 0 || cell >= cellCount) throw new Error(`No cell ${cell} on the map`);
  }
  if (order.type === 'paint') {
    const layer = state.playerScents[order.pheromone];
    for (const cell of order.cells) {
      if (isPassable(state.map, cell)) layer[cell] = state.tick + PHEROMONE_TICKS[order.pheromone];
    }
  } else {
    for (const pheromone of PHEROMONES) {
      for (const cell of order.cells) state.playerScents[pheromone][cell] = 0;
    }
  }
  state.actions.push({ ...order, cells: [...order.cells], tick: state.tick });
}

/** Ticks left before a painted pheromone is gone from a cell; 0 when there is none. */
export function ticksLeft(state: GameState, pheromone: Pheromone, cell: number): number {
  return Math.max(0, state.playerScents[pheromone][cell] - state.tick);
}
