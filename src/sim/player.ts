import type { GameState } from './game.ts';
import { TICKS_PER_DAY } from './clock.ts';
import { cellsWithin, isPassable } from './map.ts';
import { ESSENCE, PHEROMONE, PHEROMONE_TICKS } from './tuning.ts';

export type Pheromone = keyof typeof PHEROMONE_TICKS;
/** The ones laid cell by cell; Alarm goes off all at once around a place. */
export type Paint = Exclude<Pheromone, 'alarm'>;
export const PHEROMONES = Object.keys(PHEROMONE_TICKS) as Pheromone[];
export const PAINTS: readonly Paint[] = ['recall', 'repulsion'];

/** What the player can do, as data: a game is a seed plus the list of these (CONCEPT §10). */
export type PlayerOrder =
  | { type: 'paint'; pheromone: Paint; cells: number[] }
  | { type: 'alarm'; cell: number }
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

export function refillEssence(state: GameState): void {
  state.essence = Math.min(ESSENCE.max, state.essence + ESSENCE.perDay / TICKS_PER_DAY);
}

/**
 * Carries out an order now, as far as the Essence goes, and writes in the game's record
 * what was really done. Returns false when nothing was.
 */
export function act(state: GameState, order: PlayerOrder): boolean {
  const done = carryOut(state, order);
  if (!done) return false;
  state.actions.push({ ...done, tick: state.tick });
  // The ants notice at their next step.
  state.influence.refreshTick = state.tick;
  return true;
}

function carryOut(state: GameState, order: PlayerOrder): PlayerOrder | null {
  for (const cell of order.type === 'alarm' ? [order.cell] : order.cells) {
    if (!Number.isInteger(cell) || cell < 0 || cell >= state.map.terrain.length) throw new Error(`No cell ${cell} on the map`);
  }
  switch (order.type) {
    case 'paint':
      return paint(state, order.pheromone, order.cells);
    case 'alarm':
      return soundAlarm(state, order.cell);
    case 'erase':
      return erase(state, order.cells);
  }
}

function paint(state: GameState, pheromone: Paint, cells: readonly number[]): PlayerOrder | null {
  const painted: number[] = [];
  for (const cell of cells) {
    const cost = costOf(state, pheromone, cell);
    if (cost === 0 || cost > state.essence) continue;
    state.essence -= cost;
    // A cell holds one of the two: the last one laid.
    for (const other of PAINTS) state.playerScents[other][cell] = 0;
    state.playerScents[pheromone][cell] = state.tick + PHEROMONE_TICKS[pheromone];
    painted.push(cell);
  }
  return painted.length > 0 ? { type: 'paint', pheromone, cells: painted } : null;
}

function soundAlarm(state: GameState, cell: number): PlayerOrder | null {
  if (state.essence < PHEROMONE.alarmCost) return null;
  state.essence -= PHEROMONE.alarmCost;
  for (const near of cellsWithin(state.map, cell, PHEROMONE.alarmRadius)) {
    if (isPassable(state.map, near)) state.playerScents.alarm[near] = state.tick + PHEROMONE_TICKS.alarm;
  }
  return { type: 'alarm', cell };
}

function erase(state: GameState, cells: readonly number[]): PlayerOrder | null {
  const erased = cells.filter((cell) => PHEROMONES.some((pheromone) => ticksLeft(state, pheromone, cell) > 0));
  for (const pheromone of PHEROMONES) {
    for (const cell of erased) state.playerScents[pheromone][cell] = 0;
  }
  return erased.length > 0 ? { type: 'erase', cells: erased } : null;
}

/** Essence to paint a cell. Going over one's own paint costs only what has evaporated; 0 where there is nothing to add. */
export function costOf(state: GameState, pheromone: Paint, cell: number): number {
  if (!isPassable(state.map, cell)) return 0;
  return PHEROMONE.costPerCell * (1 - ticksLeft(state, pheromone, cell) / PHEROMONE_TICKS[pheromone]);
}

/** Ticks left before a painted pheromone is gone from a cell; 0 when there is none. */
export function ticksLeft(state: GameState, pheromone: Pheromone, cell: number): number {
  return Math.max(0, state.playerScents[pheromone][cell] - state.tick);
}

/** How strong a painted pheromone still is, 1 when fresh and 0 when gone: slow to fade at first, then faster. */
export function strengthOf(state: GameState, pheromone: Pheromone, cell: number): number {
  return Math.sqrt(ticksLeft(state, pheromone, cell) / PHEROMONE_TICKS[pheromone]);
}
