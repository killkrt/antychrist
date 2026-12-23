import type { Season } from './clock.ts';
import type { GameState } from './game.ts';
import { isOpen, walkFrom } from './map.ts';
import type { GameMap } from './map.ts';
import { PHEROMONES } from './player.ts';
import { TRACE, TRAIL, WEATHER } from './tuning.ts';
import { isRaining, isScorching, rainOn } from './weather.ts';

/** The scents of the colony itself (§4.5), one value per cell. */
export interface ColonyScents {
  /** Walking distance to the nest, in tenths of a step: the home scent, stronger where this is lower. */
  home: Int32Array;
  trail: Float32Array;
  /** Tick from which a cell has been a trail without a break; -1 where it is not one. */
  usedSince: Int32Array;
  /** How many loads have come through each cell in each season: the roads of the year, for the final map (§7). */
  roads: Record<Season, Uint16Array>;
}

export function createColonyScents(map: GameMap): ColonyScents {
  const cells = map.terrain.length;
  return {
    home: walkFrom(map, map.nest).cost,
    trail: new Float32Array(cells),
    usedSince: new Int32Array(cells).fill(-1),
    roads: { spring: new Uint16Array(cells), summer: new Uint16Array(cells), autumn: new Uint16Array(cells) },
  };
}

export function layTrail(scents: ColonyScents, cell: number, amount: number): void {
  const before = scents.trail[cell];
  scents.trail[cell] = before + amount * (1 - before / TRAIL.max);
}

/** Trail evaporates and seeps into the cells around it; obstacles hold none. Rain washes it away, the sun dries it (§4.7). */
export function updateTrail(state: GameState): void {
  const { map, scents, tick } = state;
  if (tick % TRAIL.updateTicks !== 0) return;
  const raining = isRaining(state);
  const scorching = isScorching(state);
  if (raining) washPaint(state);
  const { home, trail, usedSince } = scents;
  const { size } = map;
  const before = trail.slice();
  for (let cell = 0; cell < before.length; cell++) {
    if (before[cell] === 0) continue;
    const share = (before[cell] * TRAIL.spread) / 4;
    const x = cell % size;
    if (x > 0) seep(cell, cell - 1, share);
    if (x < size - 1) seep(cell, cell + 1, share);
    if (cell >= size) seep(cell, cell - size, share);
    if (cell < before.length - size) seep(cell, cell + size, share);
  }
  for (let cell = 0; cell < trail.length; cell++) {
    if (trail[cell] === 0) continue;
    let left = trail[cell] * TRAIL.keptPerUpdate;
    if (raining) left *= 1 - WEATHER.washes * rainOn(map, cell);
    else if (scorching && isOpen(map, cell)) for (let more = 1; more < WEATHER.dries; more++) left *= TRAIL.keptPerUpdate;
    trail[cell] = left < TRAIL.faintest ? 0 : left;
    if (left < TRACE.abandonedBelow) usedSince[cell] = -1;
    else if (left >= TRACE.usedFrom && usedSince[cell] < 0) usedSince[cell] = tick;
  }

  function seep(from: number, to: number, share: number): void {
    // Obstacles have no way home.
    if (home[to] < 0) return;
    trail[to] += share;
    trail[from] -= share;
  }
}

/** What the player has laid goes too, where the rain gets to it. */
function washPaint({ map, playerScents, tick, influence }: GameState): void {
  for (const pheromone of PHEROMONES) {
    const until = playerScents[pheromone];
    for (let cell = 0; cell < until.length; cell++) {
      if (until[cell] <= tick) continue;
      until[cell] = Math.max(tick, until[cell] - Math.round(WEATHER.washesPainted * rainOn(map, cell)));
      influence.refreshTick = Math.min(influence.refreshTick, tick + 1);
    }
  }
}
