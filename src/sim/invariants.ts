import type { GameState } from './game.ts';
import { isPassable } from './map.ts';

/** States that must never happen, whatever the seed or the player; empty when all is well. */
export function findImpossible(state: GameState): string[] {
  const problems: string[] = [];
  const occupied = new Set<number>();
  for (const source of state.food) {
    if (!(source.loads >= 0)) problems.push(`food ${source.id} has ${source.loads} loads`);
    if (!isPassable(state.map, source.cell)) problems.push(`food ${source.id} is on an obstacle`);
    if (occupied.has(source.cell)) problems.push(`two food sources on cell ${source.cell}`);
    occupied.add(source.cell);
  }
  return problems;
}
