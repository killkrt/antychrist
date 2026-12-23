import { TICKS_PER_DAY } from './clock.ts';
import type { GameState } from './game.ts';
import { isOpen, zoneOf } from './map.ts';
import { strengthOf, ticksLeft } from './player.ts';
import { MAP, TRACE } from './tuning.ts';

/** The three measures of the trail (§4.5): what predators read, and what the player can look at (§5.3). */
export type Measure = keyof typeof TRACE.thresholds;
export const MEASURES = Object.keys(TRACE.thresholds) as Measure[];

/** Ants in the open right now, for each zone. */
export function densityByZone(state: GameState): Uint16Array {
  const { map } = state;
  const zonesPerRow = map.size / MAP.zoneSize;
  const zones = new Uint16Array(zonesPerRow * zonesPerRow);
  for (const ant of state.ants) {
    if (isOpen(map, ant.cell)) zones[zoneOf(map, ant.cell)]++;
  }
  return zones;
}

/** Days for which a cell has been a trail without a break. Repulsion hides it. */
export function ageAt(state: GameState, cell: number): number {
  const since = state.scents.usedSince[cell];
  return since < 0 || isCovered(state, cell) ? 0 : (state.tick - since) / TICKS_PER_DAY;
}

/** All the scent in a cell: trail, Recall and Alarm. Repulsion covers the first two for everyone. */
export function intensityAt(state: GameState, cell: number): number {
  const alarm = ticksLeft(state, 'alarm', cell) > 0 ? TRACE.alarmAsTrail : 0;
  return smelledTrail(state, cell) + TRACE.recallAsTrail * strengthOf(state, 'recall', cell) + alarm;
}

/** The trail that can be smelled in a cell: none under Repulsion. */
export function smelledTrail(state: GameState, cell: number): number {
  return isCovered(state, cell) ? 0 : state.scents.trail[cell];
}

export function isCovered(state: GameState, cell: number): boolean {
  return ticksLeft(state, 'repulsion', cell) > 0;
}
