import type { Ant } from '../ants.ts';
import type { GameState } from '../game.ts';
import { gap } from '../map.ts';
import { PREDATORS } from '../tuning.ts';

/**
 * What stops an ant from walking. `loose` is an ant tangled in a web or lying low under a fly: a fright gets it
 * moving again. `firm` is the one the spider is coming for: nothing frees it.
 */
export function gripOn(state: GameState, ant: Ant): 'firm' | 'loose' | null {
  const { spider, fly } = state.predators;
  for (const { held } of spider.visits) {
    const hold = held.find((each) => each.ant === ant.id);
    if (hold) return hold.caught ? 'firm' : 'loose';
  }
  const under = fly.visits.some((visit) => visit.stage === 'action' && gap(state.map, ant.cell, visit.cell) <= PREDATORS.fly.radius);
  return under ? 'loose' : null;
}
