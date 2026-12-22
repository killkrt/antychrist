import { MAP } from './tuning.ts';

export const Terrain = { earth: 0, litter: 1, grass: 2, stone: 3, root: 4, water: 5 } as const;
export type Terrain = (typeof Terrain)[keyof typeof Terrain];

export type DistanceBand = 'near' | 'medium' | 'far';

/** A place where food can appear. */
export interface FoodSite {
  cell: number;
  band: DistanceBand;
  /** The shortest way from the nest crosses a clearing. */
  beyondClearing: boolean;
}

/** Cells are numbered row by row: `y * size + x`. */
export interface GameMap {
  size: number;
  terrain: Uint8Array;
  /** 0–1: how hidden the cell is from above. */
  cover: Float32Array;
  /** 0 low (floods), 1 middle, 2 high. */
  elevation: Uint8Array;
  nest: number;
  foodSites: FoodSite[];
}

const STEP_COST: Readonly<Record<Terrain, number>> = {
  [Terrain.earth]: MAP.stepCost.earth,
  [Terrain.litter]: MAP.stepCost.litter,
  [Terrain.grass]: MAP.stepCost.grass,
  [Terrain.root]: MAP.stepCost.root,
  [Terrain.stone]: Infinity,
  [Terrain.water]: Infinity,
};

export function cellAt(map: GameMap, x: number, y: number): number {
  return y * map.size + x;
}

export function xOf(map: GameMap, cell: number): number {
  return cell % map.size;
}

export function yOf(map: GameMap, cell: number): number {
  return Math.floor(cell / map.size);
}

/** Straight-line distance in cells. */
export function gap(map: GameMap, a: number, b: number): number {
  const dx = xOf(map, a) - xOf(map, b);
  const dy = yOf(map, a) - yOf(map, b);
  return Math.sqrt(dx * dx + dy * dy);
}

export function isPassable(map: GameMap, cell: number): boolean {
  return STEP_COST[map.terrain[cell] as Terrain] !== Infinity;
}

export function isOpen(map: GameMap, cell: number): boolean {
  return map.cover[cell] < MAP.openCover;
}

/** Zone (8×8 cells) that predators use to decide where to look. */
export function zoneOf(map: GameMap, cell: number): number {
  const zonesPerRow = map.size / MAP.zoneSize;
  return (
    Math.floor(yOf(map, cell) / MAP.zoneSize) * zonesPerRow + Math.floor(xOf(map, cell) / MAP.zoneSize)
  );
}

/**
 * Calls `visit` for each cell that can be entered from `cell`, diagonals included,
 * with the cost of the step. Nothing squeezes between two obstacles that touch at a corner.
 */
export function forEachStep(map: GameMap, cell: number, visit: (next: number, cost: number) => void): void {
  const { size } = map;
  const x = xOf(map, cell);
  const y = yOf(map, cell);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const next = ny * size + nx;
      const cost = STEP_COST[map.terrain[next] as Terrain];
      if (cost === Infinity) continue;
      const diagonal = dx !== 0 && dy !== 0;
      if (diagonal && !isPassable(map, y * size + nx) && !isPassable(map, ny * size + x)) continue;
      visit(next, diagonal ? Math.round(cost * 1.4) : cost);
    }
  }
}

export interface Walk {
  /** Cost of the cheapest way to each cell, in tenths of a step on bare ground; -1 if unreachable. */
  cost: Int32Array;
  /** Previous cell on that way; -1 for the start and for unreachable cells. */
  previous: Int32Array;
  /** Reachable cells, nearest first. */
  order: number[];
}

/** Cheapest ways from one cell to all the others, optionally only through some cells. */
export function walkFrom(map: GameMap, start: number, allowed: (cell: number) => boolean = () => true): Walk {
  const cells = map.size * map.size;
  const cost = new Int32Array(cells).fill(-1);
  const previous = new Int32Array(cells).fill(-1);
  const order: number[] = [];
  const settled = new Uint8Array(cells);
  // Costs are small integers, so cells wait in one bucket per cost.
  const buckets: number[][] = [[start]];
  cost[start] = 0;
  for (let current = 0; current < buckets.length; current++) {
    const bucket = buckets[current];
    if (!bucket) continue;
    for (const cell of bucket) {
      if (settled[cell]) continue;
      settled[cell] = 1;
      order.push(cell);
      forEachStep(map, cell, (next, step) => {
        if (settled[next] || !allowed(next)) return;
        const total = current + step;
        if (cost[next] !== -1 && cost[next] <= total) return;
        cost[next] = total;
        previous[next] = cell;
        (buckets[total] ??= []).push(next);
      });
    }
  }
  return { cost, previous, order };
}

/** For each cell, the longest run of open cells on the cheapest way to it. */
export function longestOpenRuns(map: GameMap, walk: Walk): Uint16Array {
  const current = new Uint16Array(map.size * map.size);
  const longest = new Uint16Array(map.size * map.size);
  for (const cell of walk.order) {
    const before = walk.previous[cell];
    current[cell] = isOpen(map, cell) ? (before < 0 ? 0 : current[before]) + 1 : 0;
    longest[cell] = Math.max(before < 0 ? 0 : longest[before], current[cell]);
  }
  return longest;
}
