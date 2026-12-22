/** Every number that shapes the game lives here. Section marks (§) point to docs/CONCEPT.md. */

export const TIME = {
  /** Ticks per phase, in the order they happen; a day starts at dawn (§4.1). */
  phaseTicks: { dawn: 60, day: 300, dusk: 60, night: 180 },
  daysPerSeason: 12,
  ticksPerSecond: 10,
} as const;

/** Multipliers of the base pace (§4.1). */
export const SPEEDS = { paused: 0, normal: 1, fast: 3, fastest: 10 } as const;

export const MAP = {
  size: 96,
  zoneSize: 8,
  /** Cost of entering a cell sideways; 10 is one step on bare ground. Stone and water are impassable. */
  stepCost: { earth: 10, litter: 12, grass: 15, root: 20 },
  /** Cover below this is open ground; at or above `shelteredCover` it is well hidden. */
  openCover: 0.35,
  shelteredCover: 0.6,
} as const;

export const MAPGEN = {
  maxAttempts: 50,
  /** Furthest the nest can be from the middle of the map, on each axis. */
  nestMaxOffset: 6,
  nestClearRadius: 4,
  /** The clearing that stands between the nest and part of the food. */
  mainClearing: { distance: [20, 23], radius: [9, 11], shelterRing: 6 },
  extraClearings: { count: [1, 2], radius: [6, 9], minNestGap: 6 },
  /** Shares of the map that are low ground and high ground. */
  lowShare: 0.25,
  highShare: 0.25,
  stones: { count: [12, 18], radius: [0.8, 2.4] },
  roots: { count: [7, 11], length: [10, 22], cover: 0.65 },
  ponds: { count: [1, 2], radius: [3, 5], minNestDistance: 14 },
  grassThreshold: 0.56,
} as const;

export const FOOD_SITES = {
  /** Walking distance from the nest, in steps on bare ground, and how many sites each band gets. */
  bands: {
    near: { distance: [8, 17], count: 4 },
    medium: { distance: [18, 31], count: 4 },
    far: { distance: [32, 60], count: 5 },
  },
  /** How many of the far sites lie beyond a clearing. */
  beyondClearing: 3,
  /** Open cells in a row on the shortest way that make a clearing worth the name. */
  clearingCrossing: 8,
  spacing: 6,
} as const;

/** What a generated map must respect (§4.2). */
export const MAP_GUARANTEES = {
  openShare: [0.15, 0.55],
  minShelteredShare: 0.25,
} as const;

export const FOOD = {
  loads: { seeds: 15, fruit: 80, carcass: 60, honeydew: 12 },
  /** Relative chance of each source by season (§4.6). */
  seasonWeights: {
    spring: { seeds: 2, fruit: 0, carcass: 4, honeydew: 4 },
    summer: { seeds: 2, fruit: 5, carcass: 2, honeydew: 1 },
    autumn: { seeds: 6, fruit: 1, carcass: 1, honeydew: 0 },
  },
  atStart: 3,
  dawnChance: 0.6,
  maxSources: 8,
} as const;

/** Ticks before a painted pheromone is gone (§5.2). */
export const PHEROMONE_TICKS = { recall: 300, repulsion: 600, alarm: 30 } as const;
