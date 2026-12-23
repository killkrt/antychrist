import { walkFrom } from './map.ts';
import type { GameMap } from './map.ts';
import { TRACE, TRAIL } from './tuning.ts';

/** The scents of the colony itself (§4.5), one value per cell. */
export interface ColonyScents {
  /** Walking distance to the nest, in tenths of a step: the home scent, stronger where this is lower. */
  home: Int32Array;
  trail: Float32Array;
  /** Tick from which a cell has been a trail without a break; -1 where it is not one. */
  usedSince: Int32Array;
}

export function createColonyScents(map: GameMap): ColonyScents {
  const cells = map.terrain.length;
  return {
    home: walkFrom(map, map.nest).cost,
    trail: new Float32Array(cells),
    usedSince: new Int32Array(cells).fill(-1),
  };
}

export function layTrail(scents: ColonyScents, cell: number, amount: number): void {
  const before = scents.trail[cell];
  scents.trail[cell] = before + amount * (1 - before / TRAIL.max);
}

/** Trail evaporates and seeps into the cells around it; obstacles hold none. */
export function updateTrail(map: GameMap, scents: ColonyScents, tick: number): void {
  if (tick % TRAIL.updateTicks !== 0) return;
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
    const left = trail[cell] * TRAIL.keptPerUpdate;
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
