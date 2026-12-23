import { describe, expect, it } from 'vitest';
import { gap, isPassable, Terrain, xOf, yOf } from '../src/sim/map.ts';
import type { GameMap } from '../src/sim/map.ts';
import { inspectMap } from '../src/sim/mapcheck.ts';
import { generateMap } from '../src/sim/mapgen.ts';

const SEEDS = Array.from({ length: 100 }, (_, i) => i + 1);
/** Drawn once: every test looks at the same hundred and changes none. */
const MAPS = new Map(SEEDS.map((seed) => [seed, generateMap(seed)]));

/** Plain flood fill, written apart from the game's own path search. */
function reachable(map: GameMap, enter: (cell: number) => boolean): Set<number> {
  const seen = new Set([map.nest]);
  for (const cell of seen) {
    const x = cell % map.size;
    const sideways = [x > 0 ? cell - 1 : -1, x < map.size - 1 ? cell + 1 : -1, cell - map.size, cell + map.size];
    for (const next of sideways) {
      if (next >= 0 && next < map.terrain.length && isPassable(map, next) && enter(next)) seen.add(next);
    }
  }
  return seen;
}

describe('generated maps', () => {
  it.concurrent.each([0, 1, 2, 3])('respect the guarantees of CONCEPT §4.2 on 100 seeds (part %i)', (part) => {
    for (const seed of SEEDS.filter((s) => s % 4 === part)) {
      expect(inspectMap(MAPS.get(seed)!).problems, `seed ${seed}`).toEqual([]);
    }
  });

  it('keep the guarantees when measured independently', () => {
    for (const seed of SEEDS) {
      const map = MAPS.get(seed)!;
      expect(map.size).toBe(144);
      const [nestX, nestY] = [xOf(map, map.nest), yOf(map, map.nest)];
      expect(Math.max(Math.abs(nestX - 72), Math.abs(nestY - 72)), `nest of seed ${seed}`).toBeLessThanOrEqual(6);

      const straight = map.foodSites.map((site) => gap(map, site.cell, map.nest));
      expect(Math.min(...straight), `closest food of seed ${seed}`).toBeLessThan(18);
      expect(Math.max(...straight), `furthest food of seed ${seed}`).toBeGreaterThan(42);

      const beyond = map.foodSites.filter((site) => site.beyondClearing);
      expect(beyond.length).toBeGreaterThanOrEqual(3);
      expect(beyond.length).toBeLessThan(map.foodSites.length);
      const everywhere = reachable(map, () => true);
      for (const site of map.foodSites) expect(everywhere.has(site.cell), `food of seed ${seed}`).toBe(true);
    }
  });

  it('have great trees all around, that stand in the shade and leave room to walk', () => {
    for (const seed of SEEDS) {
      const map = MAPS.get(seed)!;
      expect(new Set(map.trees.map(({ kind }) => kind)), `kinds of seed ${seed}`).toEqual(new Set(['pine', 'cherry', 'oak']));
      const everywhere = reachable(map, () => true);
      for (const { x, y, radius, roots, feet } of map.trees) {
        const middle = Math.floor(y) * map.size + Math.floor(x);
        expect(map.terrain[middle]).toBe(Terrain.tree);
        expect(isPassable(map, middle)).toBe(false);
        expect(Math.hypot(x - xOf(map, map.nest), y - yOf(map, map.nest)) - radius, `nest of seed ${seed}`).toBeGreaterThan(11);
        for (const cell of roots.flat()) expect(map.terrain[cell]).toBe(Terrain.root);
        for (const foot of feet) {
          expect(everywhere.has(foot), `fruit of seed ${seed}`).toBe(true);
          expect(map.cover[foot], `shade of seed ${seed}`).toBeGreaterThanOrEqual(0.5);
        }
      }
    }
  });

  it('have every kind of ground, and differ from seed to seed', () => {
    const maps = SEEDS.slice(0, 20).map((seed) => MAPS.get(seed)!);
    for (const terrain of Object.values(Terrain)) {
      expect(maps.filter((map) => map.terrain.includes(terrain)).length).toBeGreaterThanOrEqual(18);
    }
    expect(new Set(maps.map((map) => map.terrain.join())).size).toBe(maps.length);
  });
});

describe('map inspection', () => {
  it('notices a map that breaks the guarantees', () => {
    const uncovered = generateMap(1);
    uncovered.cover.fill(0);
    expect(inspectMap(uncovered).problems.join()).toMatch(/open ground/);

    const cutOff = generateMap(1);
    for (let i = 0; i < cutOff.size; i++) for (const row of [30, 31]) cutOff.terrain[row * cutOff.size + i] = Terrain.stone;
    expect(inspectMap(cutOff).problems.join()).toMatch(/cannot be reached/);

    const noFarFood = generateMap(1);
    noFarFood.foodSites = noFarFood.foodSites.filter((site) => site.band !== 'far');
    expect(inspectMap(noFarFood).problems.join()).toMatch(/far food sites/);

    const treeless = generateMap(1);
    treeless.trees = [];
    expect(inspectMap(treeless).problems.join()).toMatch(/0 trees/);
  });
});
