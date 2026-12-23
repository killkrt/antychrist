import { isYearOver } from '../sim/clock.ts';
import type { GameState } from '../sim/game.ts';
import { deserializeGame, serializeGame } from '../sim/save.ts';

const KEY = 'antychrist.game';

/** The one game in progress, kept by the browser. Choosing among several saves is T5.7. */
export function storeGame(state: GameState): void {
  if (isYearOver(state.tick) || state.colony.extinctTick !== null) {
    localStorage.removeItem(KEY);
    return;
  }
  try {
    localStorage.setItem(KEY, serializeGame(state));
  } catch (problem) {
    console.warn('The game could not be saved', problem);
  }
}

/** Null when there is none, or when it comes from an older version of the game. */
export function loadGame(): GameState | null {
  const text = localStorage.getItem(KEY);
  if (text === null) return null;
  try {
    return deserializeGame(text);
  } catch {
    return null;
  }
}
