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
  /** How strongly each kind excites the ants: scales the trail they lay and the helpers they call. */
  richness: { seeds: 0.7, fruit: 1, carcass: 1.2, honeydew: 0.9 },
  /** A source with fewer loads than this excites less, down to `scantRichness` for the last one. */
  plentyLoads: 15,
  scantRichness: 0.4,
  fruitDays: 3,
  honeydew: { refillTicks: 50, abandonedDays: 2 },
  /** Relative chance of each source by season (§4.6). */
  seasonWeights: {
    spring: { seeds: 2, fruit: 0, carcass: 4, honeydew: 4 },
    summer: { seeds: 2, fruit: 5, carcass: 2, honeydew: 1 },
    autumn: { seeds: 6, fruit: 1, carcass: 1, honeydew: 0 },
  },
  atStart: 3,
  dawnChance: 0.6,
  /** At dawn there are never fewer sources than this: with nothing to find there is nothing to decide. */
  minSources: 2,
  maxSources: 8,
} as const;

export const COLONY = {
  startWorkers: 40,
  maxWorkers: 400,
  startStores: 30,
  eatenPerDay: 0.2,
  /** The queen raises brood only above this many days of food. */
  reserveDays: 3,
  /** Below this many days of food brood stops and workers start to die. */
  hungerDays: 1,
  /** Share of the workers that dies in a day: at the hunger threshold, and with no food at all. */
  starvingPerDay: [0.1, 0.5],
  broodCost: 2,
  broodDays: 3,
  /** The queen lays at most one egg in this many ticks. */
  layingTicks: 15,
  /** Stores per worker at which the colony feels safe (what winter takes, §7). */
  comfortPerWorker: 2,
  /** Share of the workers sent exploring: when stores are comfortable, and when they are empty. */
  explorers: [0.2, 0.5],
  /** Share of the explorers that ignore the trails and look for something new. */
  scoutShare: 0.5,
  /** Chance per tick that one more explorer leaves, while there are too few. */
  leaveChance: 0.3,
  /** Workers called out by one load from a source of richness 1, and how many calls can wait. */
  recruitsPerLoad: 3,
  maxRecruits: 20,
  /** Some workers always stay in with the queen. */
  maxOutShare: 0.85,
} as const;

export const ANT = {
  /** Ground covered in a tick, in the units of `MAP.stepCost`: two ticks for a step on bare ground. */
  pace: 5,
  /** Share of steps that ignore scent: they find new food and shortcuts (§4.4). */
  randomSteps: 0.08,
  /** Liking for going straight on, turning by 45°, 90°, 135°, and going back. */
  turnWeights: [12, 6, 1.5, 0.3, 0.05],
  /** Along a trail: liking for steps that lead away from the nest, and for those that lead back to it. */
  outward: 1.5,
  inward: 0.6,
  /** Trail at which a cell becomes four times as attractive as a clean one. */
  trailSense: 0.3,
  /** How much a full trail attracts an ant that is going home, compared with clean ground. */
  returnTrailPull: 3,
  /** Ticks an ant searches before giving up and going home. */
  patience: [300, 700],
  /** An ant touches food from this many cells away, and smells it from a little further. */
  touch: 1,
  smell: 3,
  /** Liking for steps towards food it can smell. */
  smellPull: 20,
} as const;

export const TRAIL = {
  /** Laid on each cell by one ant coming back from a source of richness 1. */
  deposit: 1,
  /** A cell cannot smell more than this; deposits count less as it fills. */
  max: 12,
  /** Evaporation and spreading are worked out once every few ticks. */
  updateTicks: 5,
  /** Halves every 150 ticks (§4.5): 0.5 to the power of 5/150. */
  keptPerUpdate: 0.9771599684342459,
  /** Share of a cell's scent that moves to the cells around it at each update. */
  spread: 0.01,
  /** Less than this is no scent at all. */
  faintest: 0.0005,
} as const;

/** Ticks before a painted pheromone is gone (§5.2). */
export const PHEROMONE_TICKS = { recall: 300, repulsion: 600, alarm: 30 } as const;
