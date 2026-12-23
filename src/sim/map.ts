import { MAP } from './tuning.ts';

export const Terrain = { earth: 0, litter: 1, grass: 2, stone: 3, root: 4, water: 5, tree: 6 } as const;
export type Terrain = (typeof Terrain)[keyof typeof Terrain];

export type DistanceBand = 'near' | 'medium' | 'far' | 'remote';

export type TreeKind = 'pine' | 'cherry' | 'oak';

/** A trunk too wide to be climbed, with its roots spread over the ground. */
export interface Tree {
  kind: TreeKind;
  /** Middle of the trunk, in cells from the corner of the map. */
  x: number;
  y: number;
  radius: number;
  /** Each root as the cells it runs through, from the trunk outwards. */
  roots: number[][];
  /** Where what falls from it can land. */
  feet: number[];
}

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
  trees: Tree[];
}

const STEP_COST: Readonly<Record<Terrain, number>> = {
  [Terrain.earth]: MAP.stepCost.earth,
  [Terrain.litter]: MAP.stepCost.litter,
  [Terrain.grass]: MAP.stepCost.grass,
  [Terrain.root]: MAP.stepCost.root,
  [Terrain.stone]: Infinity,
  [Terrain.water]: Infinity,
  [Terrain.tree]: Infinity,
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

/** How far the middle of a cell is from the bark of a tree; negative inside the trunk. */
export function clearOf(map: GameMap, { x, y, radius }: Pick<Tree, 'x' | 'y' | 'radius'>, cell: number): number {
  const dx = xOf(map, cell) + 0.5 - x;
  const dy = yOf(map, cell) + 0.5 - y;
  return Math.sqrt(dx * dx + dy * dy) - radius;
}

/** Cells within a radius of a place, the place included. */
export function cellsWithin(map: GameMap, place: number, radius: number): number[] {
  const cells: number[] = [];
  const reach = Math.floor(radius);
  const x = xOf(map, place);
  const y = yOf(map, place);
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      if (dx * dx + dy * dy > radius * radius) continue;
      if (x + dx < 0 || y + dy < 0 || x + dx >= map.size || y + dy >= map.size) continue;
      cells.push(cellAt(map, x + dx, y + dy));
    }
  }
  return cells;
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

/** All the steps of a finished map, listed once: what `forEachStep` visits, in the same order. */
export interface Steps {
  /** The steps from a cell are the entries from `first[cell]` up to `first[cell + 1]`. */
  first: Int32Array;
  to: Int32Array;
  cost: Uint8Array;
  /** 0–7 clockwise from east. */
  heading: Uint8Array;
}

/** Heading of a step by (dy + 1) * 3 + dx + 1; the middle entry is never used. */
const HEADINGS = [5, 6, 7, 4, -1, 0, 3, 2, 1];
const listed = new WeakMap<GameMap, Steps>();

/** Only for maps that no longer change: the list is made at the first call. */
export function stepsOf(map: GameMap): Steps {
  const known = listed.get(map);
  if (known) return known;
  const cells = map.size * map.size;
  const steps: Steps = {
    first: new Int32Array(cells + 1),
    to: new Int32Array(cells * 8),
    cost: new Uint8Array(cells * 8),
    heading: new Uint8Array(cells * 8),
  };
  let count = 0;
  for (let cell = 0; cell < cells; cell++) {
    steps.first[cell] = count;
    forEachStep(map, cell, (next, cost) => {
      const dx = xOf(map, next) - xOf(map, cell);
      const dy = yOf(map, next) - yOf(map, cell);
      steps.to[count] = next;
      steps.cost[count] = cost;
      steps.heading[count++] = HEADINGS[(dy + 1) * 3 + dx + 1];
    });
  }
  steps.first[cells] = count;
  listed.set(map, steps);
  return steps;
}

/**
 * Cost of the cheapest way to each cell when entering a cell costs `weight` times the usual,
 * -1 if unreachable. Same result as `walkFrom` with weights of 1, but fast enough to run during play.
 */
export function weighedCosts(map: GameMap, start: number, weight: Float32Array): Int32Array {
  const { first, to, cost: stepCost } = stepsOf(map);
  const cells = weight.length;
  const cost = new Int32Array(cells).fill(-1);
  const { settled, cellOf, after } = scratchFor(cells, first[cells] + 1);
  let dearest = 1;
  for (let cell = 0; cell < cells; cell++) if (weight[cell] > dearest) dearest = weight[cell];
  // One bucket per cost, as in `walkFrom`, but as linked lists of entries and in a ring as long as the dearest step.
  const ring = Math.ceil(dearest * MAX_STEP_COST) + 2;
  const head = new Int32Array(ring).fill(-1);
  let entries = 1;
  let waiting = 1;
  cost[start] = 0;
  cellOf[0] = start;
  after[0] = -1;
  head[0] = 0;
  for (let current = 0, slot = 0; waiting > 0; current++, slot = slot + 1 === ring ? 0 : slot + 1) {
    while (head[slot] >= 0) {
      const entry = head[slot];
      head[slot] = after[entry];
      waiting--;
      const cell = cellOf[entry];
      if (settled[cell] === 1) continue;
      settled[cell] = 1;
      const end = first[cell + 1];
      for (let i = first[cell]; i < end; i++) {
        const next = to[i];
        if (settled[next] === 1) continue;
        const weighed = weight[next] === 1 ? stepCost[i] : Math.max(1, Math.round(stepCost[i] * weight[next]));
        const total = current + weighed;
        if (cost[next] !== -1 && cost[next] <= total) continue;
        cost[next] = total;
        const place = slot + weighed < ring ? slot + weighed : slot + weighed - ring;
        cellOf[entries] = next;
        after[entries] = head[place];
        head[place] = entries++;
        waiting++;
      }
    }
  }
  return cost;
}

/** Working space of `weighedCosts`, kept from one call to the next: it runs often during play. */
let scratch = { settled: new Uint8Array(0), cellOf: new Int32Array(0), after: new Int32Array(0) };

/** Each step is taken at most once, so there are never more entries than steps. */
function scratchFor(cells: number, entries: number): typeof scratch {
  if (scratch.settled.length !== cells || scratch.cellOf.length < entries) {
    scratch = { settled: new Uint8Array(cells), cellOf: new Int32Array(entries), after: new Int32Array(entries) };
  } else scratch.settled.fill(0);
  return scratch;
}

/** The dearest step there is: diagonally onto a root. */
const MAX_STEP_COST = Math.round(MAP.stepCost.root * 1.4);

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
