import { momentAt } from '../sim/clock.ts';
import type { Season } from '../sim/clock.ts';
import { workersOf } from '../sim/colony.ts';
import type { GameState } from '../sim/game.ts';
import { deserializeGame, serializeGame } from '../sim/save.ts';

const KEY = 'antychrist.game';
/** Places where the player keeps games by hand, besides the one in progress that saves itself. */
export const SLOTS = [1, 2, 3, 4] as const;
export type Slot = (typeof SLOTS)[number];

/** What a list of saves shows, kept apart so that the whole game need not be read. */
export interface SaveLabel {
  seed: number;
  day: number;
  season: Season;
  workers: number;
  /** Milliseconds, as `Date.now()`. */
  savedAt: number;
}

const keyOf = (slot: Slot) => `${KEY}.${slot}`;
const labelKeyOf = (slot: Slot) => `${KEY}.${slot}.label`;

/** Keeps the game in progress by itself. A finished one is not kept: there is nothing left to play. */
export function storeGame(state: GameState): void {
  if (state.outcome) {
    localStorage.removeItem(KEY);
    return;
  }
  try {
    localStorage.setItem(KEY, serializeGame(state));
  } catch (problem) {
    console.warn('The game could not be saved', problem);
  }
}

/** Null when there is none, or when it comes from a version of the game that is too old. */
export function loadGame(): GameState | null {
  return read(KEY);
}

/** Keeps a game in a place chosen by the player; false when the browser has no room for it. */
export function storeInSlot(slot: Slot, state: GameState): boolean {
  const { day, season } = momentAt(state.tick);
  const label: SaveLabel = { seed: state.seed, day, season, workers: workersOf(state), savedAt: Date.now() };
  const before = localStorage.getItem(keyOf(slot));
  try {
    localStorage.setItem(keyOf(slot), serializeGame(state));
    localStorage.setItem(labelKeyOf(slot), JSON.stringify(label));
    return true;
  } catch (problem) {
    console.warn('The game could not be saved', problem);
    // What was there is worth more than half a save.
    if (before !== null) localStorage.setItem(keyOf(slot), before);
    else localStorage.removeItem(keyOf(slot));
    return false;
  }
}

export function loadSlot(slot: Slot): GameState | null {
  return read(keyOf(slot));
}

export function clearSlot(slot: Slot): void {
  localStorage.removeItem(keyOf(slot));
  localStorage.removeItem(labelKeyOf(slot));
}

/** What is in a place; null when it is empty. */
export function labelOf(slot: Slot): SaveLabel | null {
  const text = localStorage.getItem(labelKeyOf(slot));
  if (text === null || localStorage.getItem(keyOf(slot)) === null) return null;
  try {
    return JSON.parse(text) as SaveLabel;
  } catch {
    return null;
  }
}

function read(key: string): GameState | null {
  const text = localStorage.getItem(key);
  if (text === null) return null;
  try {
    return deserializeGame(text);
  } catch {
    return null;
  }
}
