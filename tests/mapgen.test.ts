import { describe, expect, it } from 'vitest';
import { isPassable, Terrain } from '../src/sim/map.ts';
import type { GameMap } from '../src/sim/map.ts';
import { inspectMap } from '../src/sim/mapcheck.ts';
import { generateMap } from '../src/sim/mapgen.ts';

const SEEDS = Array.from({ length: 100 }, (_, i) => i + 1);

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
      expect(inspectMap(generateMap(seed)).problems, `seed ${seed}`).toEqual([]);
    }
  });

  it('keep the guarantees when measured independently', () => {
    for (const seed of SEEDS) {
      const map = generateMap(seed);
      const nestX = map.nest % 96;
      const nestY = Math.floor(map.nest / 96);
      expect(Math.max(Math.abs(nestX - 48), Math.abs(nestY - 48)), `nest of seed ${seed}`).toBeLessThanOrEqual(6);

      const straight = map.foodSites.map((site) =>
        Math.hypot((site.cell % 96) - nestX, Math.floor(site.cell / 96) - nestY),
      );
      expect(Math.min(...straight), `closest food of seed ${seed}`).toBeLessThan(18);
      expect(Math.max(...straight), `furthest food of seed ${seed}`).toBeGreaterThan(22);

      const beyond = map.foodSites.filter((site) => site.beyondClearing);
      expect(beyond.length).toBeGreaterThanOrEqual(3);
      expect(beyond.length).toBeLessThan(map.foodSites.length);
      const everywhere = reachable(map, () => true);
      for (const site of map.foodSites) expect(everywhere.has(site.cell), `food of seed ${seed}`).toBe(true);
    }
  });

  it('have every kind of ground, and differ from seed to seed', () => {
    const maps = SEEDS.slice(0, 20).map(generateMap);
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
    for (let i = 0; i < 96; i++) for (const row of [30, 31]) cutOff.terrain[row * 96 + i] = Terrain.stone;
    expect(inspectMap(cutOff).problems.join()).toMatch(/cannot be reached/);

    const noFarFood = generateMap(1);
    noFarFood.foodSites = noFarFood.foodSites.filter((site) => site.band !== 'far');
    expect(inspectMap(noFarFood).problems.join()).toMatch(/far food sites/);
  });
});
