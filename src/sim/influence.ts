import type { GameState } from './game.ts';
import { cellsWithin, gap, weighedCosts } from './map.ts';
import { strengthOf } from './player.ts';
import { PHEROMONE, WEATHER } from './tuning.ts';
import { isFloodTime } from './weather.ts';

/** What the player's scents, and the water, do to the ground, worked out for the ants. */
export interface Influence {
  /** The home scent as ants feel it: shorter along Recall, longer across Repulsion and Alarm. */
  wayHome: Int32Array;
  /** Pull of Recall on searching ants, in the units of trail: full where it was painted, fainter around it. */
  lure: Float32Array;
  /** When to work these out again; -1 while there is nothing on the ground. */
  refreshTick: number;
}

export function createInfluence(home: Int32Array): Influence {
  return { wayHome: home.slice(), lure: new Float32Array(home.length), refreshTick: -1 };
}

export function updateInfluence(state: GameState): void {
  const { influence, map, scents, playerScents, tick } = state;
  if (influence.refreshTick < 0 || tick < influence.refreshTick) return;
  influence.lure.fill(0);
  const weight = new Float32Array(map.terrain.length).fill(1);
  const { recall, repulsion, alarm } = playerScents;
  let any = false;
  if (isFloodTime(state)) {
    any = true;
    for (let cell = 0; cell < weight.length; cell++) if (map.elevation[cell] === 0) weight[cell] = WEATHER.wading;
  }
  for (let cell = 0; cell < weight.length; cell++) {
    if (recall[cell] <= tick && repulsion[cell] <= tick && alarm[cell] <= tick) continue;
    any = true;
    if (recall[cell] > tick) {
      const strength = Math.min(1, strengthOf(state, 'recall', cell) / PHEROMONE.recallHolds);
      spreadLure(state, cell, strength);
      weight[cell] *= 1 - (1 - PHEROMONE.recallShortcut) * strength;
    }
    if (repulsion[cell] > tick) weight[cell] = Math.max(weight[cell], PHEROMONE.repulsionDetour);
    if (alarm[cell] > tick) weight[cell] *= PHEROMONE.alarmDetour;
  }
  influence.wayHome = any ? weighedCosts(map, map.nest, weight) : scents.home.slice();
  influence.refreshTick = any ? tick + PHEROMONE.refreshTicks : -1;
}

function spreadLure({ map, influence: { lure } }: GameState, cell: number, strength: number): void {
  const reach = PHEROMONE.recallReach;
  for (const near of cellsWithin(map, cell, reach)) {
    const away = gap(map, near, cell);
    // Outside the paint the pull starts low, so that the paint itself is always the better place.
    const share = away === 0 ? 1 : (0.3 * (reach + 1 - away)) / reach;
    lure[near] = Math.max(lure[near], PHEROMONE.recallPull * strength * share);
  }
}
