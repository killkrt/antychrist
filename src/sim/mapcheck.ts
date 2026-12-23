import { clearOf, gap, isOpen, isPassable, longestOpenRuns, walkFrom, xOf, yOf } from './map.ts';
import type { DistanceBand, GameMap } from './map.ts';
import { FOOD_SITES, MAP, MAP_GUARANTEES, MAPGEN, TREES } from './tuning.ts';

export interface MapReport {
  /** Shares of the walkable ground. */
  openShare: number;
  shelteredShare: number;
  sites: Record<DistanceBand, number>;
  sitesBeyondClearing: number;
  /** Guarantees of CONCEPT §4.2 the map breaks; empty when the map is good. */
  problems: string[];
}

/** Measures a map from its ground alone, without trusting the labels the generator put on it. */
export function inspectMap(map: GameMap): MapReport {
  const problems: string[] = [];
  const require = (ok: boolean, problem: string) => {
    if (!ok) problems.push(problem);
  };

  const middle = map.size / 2;
  const nestOffset = Math.max(Math.abs(xOf(map, map.nest) - middle), Math.abs(yOf(map, map.nest) - middle));
  require(nestOffset <= MAPGEN.nestMaxOffset, `nest is ${nestOffset} cells from the middle`);
  require(isPassable(map, map.nest), 'nest is on an obstacle');
  require(map.elevation[map.nest] > 0, 'nest is on ground that floods');

  let walkable = 0;
  let open = 0;
  let sheltered = 0;
  for (let cell = 0; cell < map.terrain.length; cell++) {
    if (!isPassable(map, cell)) continue;
    walkable++;
    if (isOpen(map, cell)) open++;
    if (map.cover[cell] >= MAP.shelteredCover) sheltered++;
  }
  const openShare = open / walkable;
  const shelteredShare = sheltered / walkable;
  const [minOpen, maxOpen] = MAP_GUARANTEES.openShare;
  require(openShare >= minOpen && openShare <= maxOpen, `open ground is ${openShare.toFixed(2)}`);
  require(shelteredShare >= MAP_GUARANTEES.minShelteredShare, `sheltered ground is ${shelteredShare.toFixed(2)}`);

  const walk = walkFrom(map, map.nest);
  require(walk.order.length === walkable, `${walkable - walk.order.length} walkable cells cannot be reached`);

  const openRuns = longestOpenRuns(map, walk);
  const hiddenWalk = walkFrom(map, map.nest, (cell) => !isOpen(map, cell));
  const sites: Record<DistanceBand, number> = { near: 0, medium: 0, far: 0, remote: 0 };
  let sitesBeyondClearing = 0;
  map.foodSites.forEach((site, index) => {
    const steps = walk.cost[site.cell] / 10;
    require(steps >= 0, `food site ${index} cannot be reached`);
    const [min, max] = FOOD_SITES.bands[site.band].distance;
    require(steps >= min && steps <= max, `food site ${index} is ${steps} steps away, not ${site.band}`);
    sites[site.band]++;

    const beyond = openRuns[site.cell] >= FOOD_SITES.clearingCrossing;
    require(beyond === site.beyondClearing, `food site ${index} is mislabelled about the clearing`);
    if (beyond) {
      sitesBeyondClearing++;
      require(hiddenWalk.cost[site.cell] >= 0, `food site ${index} has no way round the clearing`);
    }
    for (const other of map.foodSites.slice(index + 1)) {
      require(gap(map, site.cell, other.cell) >= FOOD_SITES.spacing, `food site ${index} is too close to another`);
    }
  });
  for (const band of Object.keys(sites) as DistanceBand[]) {
    const wanted = FOOD_SITES.bands[band].count;
    require(sites[band] === wanted, `${sites[band]} ${band} food sites instead of ${wanted}`);
  }
  require(sitesBeyondClearing >= FOOD_SITES.beyondClearing, `${sitesBeyondClearing} food sites beyond a clearing`);
  require(sitesBeyondClearing < map.foodSites.length, 'every food site is beyond a clearing');

  const [fewest, most] = TREES.count;
  require(map.trees.length >= fewest && map.trees.length <= most, `${map.trees.length} trees`);
  map.trees.forEach((tree, index) => {
    require(clearOf(map, tree, map.nest) >= TREES.firstClear[0] - 1, `tree ${index} stands on the nest`);
    require(tree.roots.length > 0, `tree ${index} has no roots`);
    require(tree.feet.length === TREES.feet.count, `tree ${index} has ${tree.feet.length} places for its fruit`);
    for (const foot of tree.feet) {
      require(walk.cost[foot] >= 0 && map.elevation[foot] > 0, `the fruit of tree ${index} can fall out of reach`);
      require(map.foodSites.every((site) => gap(map, site.cell, foot) >= FOOD_SITES.spacing), `tree ${index} is too close to other food`);
    }
  });

  return { openShare, shelteredShare, sites, sitesBeyondClearing, problems };
}
