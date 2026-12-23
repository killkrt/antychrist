import { cellAt, clearOf, gap, isOpen, isPassable, longestOpenRuns, Terrain, walkFrom, xOf, yOf } from './map.ts';
import type { DistanceBand, FoodSite, GameMap, Tree, TreeKind } from './map.ts';
import { inspectMap } from './mapcheck.ts';
import { between, createRng, intBetween, nextFloat, pick } from './rng.ts';
import type { Rng } from './rng.ts';
import { FOOD, FOOD_SITES, MAP, MAPGEN, TREES } from './tuning.ts';

const MAP_STREAM = 1;

/** Builds the map of a seed, drawing again until it respects the guarantees of CONCEPT §4.2. */
export function generateMap(seed: number): GameMap {
  const rng = createRng(seed, MAP_STREAM);
  let problems: string[] = [];
  for (let attempt = 0; attempt < MAPGEN.maxAttempts; attempt++) {
    const map = drawMap(rng);
    problems = inspectMap(map).problems;
    if (problems.length === 0) return map;
  }
  throw new Error(`Seed ${seed} gives no valid map; last problems: ${problems.join('; ')}`);
}

interface Disc {
  x: number;
  y: number;
  radius: number;
}

function drawMap(rng: Rng): GameMap {
  const { size } = MAP;
  const cells = size * size;
  const middle = size / 2;
  const offset = [-MAPGEN.nestMaxOffset, MAPGEN.nestMaxOffset] as const;
  const map: GameMap = {
    size,
    terrain: new Uint8Array(cells),
    cover: new Float32Array(cells),
    elevation: new Uint8Array(cells),
    nest: 0,
    foodSites: [],
    trees: [],
  };
  map.nest = cellAt(map, middle + intBetween(rng, offset), middle + intBetween(rng, offset));

  const clearings = placeClearings(map, rng);
  shapeElevation(map, rng);
  shapeCover(map, rng, clearings);
  layGround(map, rng);
  plantTrees(map, rng, clearings);
  growRoots(map, rng);
  dropStones(map, rng);
  fillPonds(map, rng);
  prepareNest(map);
  closePockets(map);
  for (const tree of map.trees) {
    // A stone or a pond that came later cuts a root short.
    tree.roots = tree.roots.map((root) => root.slice(0, firstCut(map, root))).filter((root) => root.length > 2);
    tree.feet = placeFeet(map, rng, tree);
  }
  map.foodSites = placeFoodSites(map, rng);
  return map;
}

/** Smooth random hills in [0, 1], `scale` cells wide. */
function noise(rng: Rng, size: number, scale: number): Float32Array {
  const points = Math.ceil(size / scale) + 2;
  const lattice = Array.from({ length: points * points }, () => nextFloat(rng));
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const values = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / scale);
    const ty = smooth(y / scale - row);
    for (let x = 0; x < size; x++) {
      const column = Math.floor(x / scale);
      const tx = smooth(x / scale - column);
      const corner = row * points + column;
      const top = lattice[corner] + (lattice[corner + 1] - lattice[corner]) * tx;
      const below = corner + points;
      const bottom = lattice[below] + (lattice[below + 1] - lattice[below]) * tx;
      values[y * size + x] = top + (bottom - top) * ty;
    }
  }
  return values;
}

/** Broad shapes with finer detail on top. */
function layeredNoise(rng: Rng, size: number, scale: number): Float32Array {
  const broad = noise(rng, size, scale);
  const fine = noise(rng, size, scale / 3);
  return broad.map((value, cell) => value * 0.7 + fine[cell] * 0.3);
}

/** A random direction, drawn without sine and cosine so that every machine agrees on it. */
function direction(rng: Rng): { dx: number; dy: number } {
  for (;;) {
    const dx = nextFloat(rng) * 2 - 1;
    const dy = nextFloat(rng) * 2 - 1;
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length > 0.1 && length <= 1) return { dx: dx / length, dy: dy / length };
  }
}

/** The first clearing is the one between the nest and part of the food. */
function placeClearings(map: GameMap, rng: Rng): Disc[] {
  const { mainClearing, extraClearings } = MAPGEN;
  const nestX = xOf(map, map.nest);
  const nestY = yOf(map, map.nest);
  const { dx, dy } = direction(rng);
  const distance = between(rng, mainClearing.distance);
  const main: Disc = {
    x: nestX + dx * distance,
    y: nestY + dy * distance,
    radius: between(rng, mainClearing.radius),
  };
  const clearings = [main];
  const wanted = 1 + intBetween(rng, extraClearings.count);
  for (let tries = 0; clearings.length < wanted && tries < 40; tries++) {
    const candidate: Disc = {
      x: nextFloat(rng) * map.size,
      y: nextFloat(rng) * map.size,
      radius: between(rng, extraClearings.radius),
    };
    const fits =
      span(candidate, nestX, nestY) >= candidate.radius + extraClearings.minNestGap &&
      clearings.every(
        (other) => span(candidate, other.x, other.y) >= candidate.radius + other.radius + mainClearing.shelterRing * 1.5,
      );
    if (fits) clearings.push(candidate);
  }
  return clearings;
}

function span(disc: Disc, x: number, y: number): number {
  const dx = disc.x - x;
  const dy = disc.y - y;
  return Math.sqrt(dx * dx + dy * dy);
}

function shapeElevation(map: GameMap, rng: Rng): void {
  const heights = layeredNoise(rng, map.size, 24);
  const sorted = heights.slice().sort();
  const low = sorted[Math.floor(sorted.length * MAPGEN.lowShare)];
  const high = sorted[Math.floor(sorted.length * (1 - MAPGEN.highShare))];
  heights.forEach((height, cell) => {
    map.elevation[cell] = height < low ? 0 : height < high ? 1 : 2;
  });
}

/** Canopy with holes: clearings are bare, and a ring of shelter lets ants go round them. */
function shapeCover(map: GameMap, rng: Rng, clearings: Disc[]): void {
  const canopy = layeredNoise(rng, map.size, 15);
  const edge = noise(rng, map.size, 5);
  for (let cell = 0; cell < canopy.length; cell++) {
    let cover = clamp((canopy[cell] - 0.5) * 2.2 + 0.62);
    for (const clearing of clearings) {
      const distance = span(clearing, xOf(map, cell), yOf(map, cell));
      const rim = clearing.radius + (edge[cell] - 0.5) * 3;
      if (distance < rim) cover = Math.min(cover, 0.05 + 0.2 * (distance / rim));
      else if (distance < rim + MAPGEN.mainClearing.shelterRing) cover = Math.max(cover, 0.55 + 0.2 * edge[cell]);
    }
    map.cover[cell] = cover;
  }
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function layGround(map: GameMap, rng: Rng): void {
  const meadow = layeredNoise(rng, map.size, 10);
  for (let cell = 0; cell < map.terrain.length; cell++) {
    if (meadow[cell] > MAPGEN.grassThreshold) map.terrain[cell] = Terrain.grass;
    else map.terrain[cell] = map.cover[cell] >= 0.5 ? Terrain.litter : Terrain.earth;
  }
}

/** Great trees stand in the wood, never in a clearing: one near the nest, the others all around. */
function plantTrees(map: GameMap, rng: Rng, clearings: Disc[]): void {
  const kinds = Object.keys(FOOD.trees) as TreeKind[];
  const wanted = intBetween(rng, TREES.count);
  // They take turns, so that every season has its trees.
  const turn = intBetween(rng, [0, kinds.length - 1]);
  const nestX = xOf(map, map.nest) + 0.5;
  const nestY = yOf(map, map.nest) + 0.5;
  for (let tries = 0; map.trees.length < wanted && tries < 400; tries++) {
    const radius = between(rng, TREES.radius);
    const first = map.trees.length === 0;
    const { dx, dy } = direction(rng);
    const away = radius + between(rng, TREES.firstClear);
    const spot: Disc = {
      x: first ? nestX + dx * away : nextFloat(rng) * map.size,
      y: first ? nestY + dy * away : nextFloat(rng) * map.size,
      radius,
    };
    const margin = radius + TREES.edgeClear;
    const fits =
      Math.min(spot.x, spot.y) >= margin &&
      Math.max(spot.x, spot.y) <= map.size - margin &&
      (first || span(spot, nestX, nestY) >= radius + TREES.nestClear) &&
      clearings.every((clearing) => span(spot, clearing.x, clearing.y) >= radius + clearing.radius + TREES.clearingClear) &&
      map.trees.every((other) => span(spot, other.x, other.y) >= radius + other.radius + TREES.apart);
    if (fits) map.trees.push(growTree(map, rng, spot, kinds[(turn + map.trees.length) % kinds.length]));
  }
}

function growTree(map: GameMap, rng: Rng, spot: Disc, kind: TreeKind): Tree {
  const { roots, crown } = TREES;
  for (let cell = 0; cell < map.terrain.length; cell++) {
    const clear = clearOf(map, spot, cell);
    if (clear > crown.reach) continue;
    // It stands on firm ground, and the shade thins out towards the edge of the crown.
    map.elevation[cell] = Math.max(1, map.elevation[cell]);
    const [thin, thick] = crown.cover;
    map.cover[cell] = Math.max(map.cover[cell], clear > crown.reach - 2 ? thin - 0.1 : thin + (thick - thin) * nextFloat(rng));
    if (clear <= 0) map.terrain[cell] = Terrain.tree;
    else if (map.terrain[cell] === Terrain.earth) map.terrain[cell] = Terrain.litter;
  }
  const tree: Tree = { kind, ...spot, roots: [], feet: [] };
  const count = intBetween(rng, roots.count);
  const start = direction(rng);
  for (let i = 0; i < count; i++) {
    const root = growTreeRoot(map, rng, spot, turned(start, (i + (nextFloat(rng) - 0.5) * 0.5) / count));
    if (root.length > 2) tree.roots.push(root);
  }
  return tree;
}

/** Turns a direction by a share of a full circle. Along a square and back to length 1: no sine, no cosine. */
function turned({ dx, dy }: { dx: number; dy: number }, share: number): { dx: number; dy: number } {
  const [ax, ay] = aroundSquare(share);
  const length = Math.sqrt(ax * ax + ay * ay);
  const [cos, sin] = [ax / length, ay / length];
  return { dx: dx * cos - dy * sin, dy: dx * sin + dy * cos };
}

function aroundSquare(share: number): [number, number] {
  const at = (((share % 1) + 1) % 1) * 4;
  const along = at - Math.floor(at);
  return ([[1 - along, along], [-along, 1 - along], [along - 1, -along], [along, along - 1]] as [number, number][])[Math.floor(at)];
}

/** It leaves the bark straight, then winds a little, and stops at the open ground, the nest and any other obstacle. */
function growTreeRoot(map: GameMap, rng: Rng, spot: Disc, { dx, dy }: { dx: number; dy: number }): number[] {
  const { roots } = TREES;
  const cells: number[] = [];
  const steps = intBetween(rng, roots.length);
  let x = spot.x + dx * (spot.radius + 0.5);
  let y = spot.y + dy * (spot.radius + 0.5);
  for (let step = 0; step < steps; step++) {
    if (x < 1 || y < 1 || x >= map.size - 1 || y >= map.size - 1) break;
    const cell = cellAt(map, Math.floor(x), Math.floor(y));
    if (isOpen(map, cell) || gap(map, cell, map.nest) < MAPGEN.nestClearRadius + 1) break;
    if (map.terrain[cell] !== Terrain.tree && !cells.includes(cell)) {
      map.terrain[cell] = Terrain.root;
      map.cover[cell] = Math.max(map.cover[cell], MAPGEN.roots.cover);
      cells.push(cell);
    }
    const bend = direction(rng);
    dx += bend.dx * roots.bend;
    dy += bend.dy * roots.bend;
    const length = Math.sqrt(dx * dx + dy * dy);
    dx /= length;
    dy /= length;
    x += dx;
    y += dy;
  }
  return cells;
}

function firstCut(map: GameMap, root: number[]): number {
  const cut = root.findIndex((cell) => map.terrain[cell] !== Terrain.root);
  return cut === -1 ? root.length : cut;
}

/** Free, dry places around the trunk. May be fewer than wanted; the inspection then rejects the map. */
function placeFeet(map: GameMap, rng: Rng, tree: Tree): number[] {
  const { count, clear } = TREES.feet;
  const feet: number[] = [];
  for (let i = 0; i < count; i++) {
    const free: number[] = [];
    for (let cell = 0; cell < map.terrain.length; cell++) {
      const away = clearOf(map, tree, cell);
      if (away < clear[0] || away > clear[1]) continue;
      if (!isPassable(map, cell) || map.terrain[cell] === Terrain.root || map.elevation[cell] === 0) continue;
      if (feet.every((foot) => gap(map, foot, cell) >= FOOD_SITES.spacing)) free.push(cell);
    }
    if (free.length === 0) break;
    feet.push(pick(rng, free));
  }
  return feet;
}

/** Roots wander through sheltered ground and stop where a clearing begins. */
function growRoots(map: GameMap, rng: Rng): void {
  const { roots } = MAPGEN;
  const count = intBetween(rng, roots.count);
  for (let i = 0; i < count; i++) {
    let x = nextFloat(rng) * map.size;
    let y = nextFloat(rng) * map.size;
    let { dx, dy } = direction(rng);
    const steps = intBetween(rng, roots.length);
    for (let step = 0; step < steps; step++) {
      const cell = cellAt(map, Math.floor(x), Math.floor(y));
      if (isOpen(map, cell) || map.terrain[cell] >= Terrain.root) break;
      map.terrain[cell] = Terrain.root;
      map.cover[cell] = Math.max(map.cover[cell], roots.cover);
      const bend = direction(rng);
      dx += bend.dx * 0.4;
      dy += bend.dy * 0.4;
      const length = Math.sqrt(dx * dx + dy * dy);
      dx /= length;
      dy /= length;
      x += dx;
      y += dy;
      if (x < 0 || y < 0 || x >= map.size || y >= map.size) break;
    }
  }
}

function dropStones(map: GameMap, rng: Rng): void {
  const count = intBetween(rng, MAPGEN.stones.count);
  for (let i = 0; i < count; i++) {
    const stone: Disc = {
      x: nextFloat(rng) * map.size,
      y: nextFloat(rng) * map.size,
      radius: between(rng, MAPGEN.stones.radius),
    };
    if (isUnderTree(map, stone)) continue;
    stamp(map, rng, stone, (cell) => {
      map.terrain[cell] = Terrain.stone;
    });
  }
}

/** Water gathers on low ground, away from the nest. */
function fillPonds(map: GameMap, rng: Rng): void {
  const { ponds } = MAPGEN;
  const low: number[] = [];
  map.elevation.forEach((level, cell) => {
    if (level !== 0 || isOpen(map, cell) || gap(map, cell, map.nest) < ponds.minNestDistance) return;
    if (!isUnderTree(map, { x: xOf(map, cell), y: yOf(map, cell), radius: ponds.radius[1] })) low.push(cell);
  });
  if (low.length === 0) return;
  const count = intBetween(rng, ponds.count);
  for (let i = 0; i < count; i++) {
    const centre = pick(rng, low);
    const pond: Disc = { x: xOf(map, centre), y: yOf(map, centre), radius: between(rng, ponds.radius) };
    stamp(map, rng, pond, (cell) => {
      map.terrain[cell] = Terrain.water;
      map.elevation[cell] = 0;
    });
  }
}

/** Too close to a trunk, or on its roots where they are thickest. */
function isUnderTree(map: GameMap, { x, y, radius }: Disc): boolean {
  return map.trees.some((tree) => span({ x, y, radius }, tree.x, tree.y) < tree.radius + radius + TREES.obstacleClear);
}

/** Visits the cells of a disc with an uneven edge. */
function stamp(map: GameMap, rng: Rng, disc: Disc, mark: (cell: number) => void): void {
  const reach = Math.ceil(disc.radius + 1);
  for (let y = Math.floor(disc.y) - reach; y <= disc.y + reach; y++) {
    for (let x = Math.floor(disc.x) - reach; x <= disc.x + reach; x++) {
      if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
      if (span(disc, x, y) <= disc.radius + (nextFloat(rng) - 0.5) * 0.8) mark(cellAt(map, x, y));
    }
  }
}

/** Free, dry ground right around the entrance. */
function prepareNest(map: GameMap): void {
  for (let cell = 0; cell < map.terrain.length; cell++) {
    if (gap(map, cell, map.nest) > MAPGEN.nestClearRadius) continue;
    if (!isPassable(map, cell)) map.terrain[cell] = Terrain.earth;
    map.elevation[cell] = Math.max(1, map.elevation[cell]);
  }
  map.terrain[map.nest] = Terrain.earth;
}

/** Ground cut off from the nest becomes stone, so everything walkable can be reached. */
function closePockets(map: GameMap): void {
  const { cost } = walkFrom(map, map.nest);
  for (let cell = 0; cell < map.terrain.length; cell++) {
    if (cost[cell] < 0 && isPassable(map, cell)) map.terrain[cell] = Terrain.stone;
  }
}

/** May return fewer sites than wanted; the inspection then rejects the map. */
function placeFoodSites(map: GameMap, rng: Rng): FoodSite[] {
  const walk = walkFrom(map, map.nest);
  const hidden = walkFrom(map, map.nest, (cell) => !isOpen(map, cell));
  const openRuns = longestOpenRuns(map, walk);
  const sites: FoodSite[] = [];
  const taken = map.trees.flatMap(({ feet }) => feet);

  const add = (band: DistanceBand, count: number, wantBeyond?: boolean) => {
    const [min, max] = FOOD_SITES.bands[band].distance;
    for (let i = 0; i < count; i++) {
      const candidates = walk.order.filter((cell) => {
        const steps = walk.cost[cell] / 10;
        if (steps < min || steps > max) return false;
        const beyond = openRuns[cell] >= FOOD_SITES.clearingCrossing;
        if (wantBeyond !== undefined && beyond !== wantBeyond) return false;
        // Food beyond a clearing must also have a longer, hidden way: that choice is the game.
        if (beyond && hidden.cost[cell] < 0) return false;
        return taken.every((other) => gap(map, other, cell) >= FOOD_SITES.spacing);
      });
      if (candidates.length === 0) return;
      const cell = pick(rng, candidates);
      taken.push(cell);
      sites.push({ cell, band, beyondClearing: openRuns[cell] >= FOOD_SITES.clearingCrossing });
    }
  };

  const { bands, beyondClearing } = FOOD_SITES;
  add('far', beyondClearing, true);
  add('far', bands.far.count - beyondClearing);
  add('remote', bands.remote.count);
  add('medium', bands.medium.count);
  add('near', bands.near.count, false);
  return sites;
}
