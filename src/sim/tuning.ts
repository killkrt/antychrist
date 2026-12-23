/** Every number that shapes the game lives here. Section marks (§) point to docs/CONCEPT.md. */

export const TIME = {
  /** Ticks per phase, in the order they happen; a day starts at dawn (§4.1). Every day has 600, shared out by season (§4.7). */
  phaseTicks: {
    spring: { dawn: 60, day: 300, dusk: 60, night: 180 },
    summer: { dawn: 60, day: 360, dusk: 60, night: 120 },
    autumn: { dawn: 60, day: 230, dusk: 60, night: 250 },
  },
  daysPerSeason: 12,
  ticksPerSecond: 10,
} as const;

/** Multipliers of the base pace (§4.1). */
export const SPEEDS = { paused: 0, normal: 1, fast: 3, fastest: 10 } as const;

export const MAP = {
  size: 144,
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
  extraClearings: { count: [3, 5], radius: [6, 9], minNestGap: 6 },
  /** Shares of the map that are low ground and high ground. */
  lowShare: 0.25,
  highShare: 0.25,
  stones: { count: [27, 40], radius: [0.8, 2.4] },
  roots: { count: [10, 16], length: [10, 22], cover: 0.65 },
  ponds: { count: [2, 4], radius: [3, 5], minNestDistance: 14 },
  grassThreshold: 0.56,
} as const;

/** The great trees (§4.2). Lengths in cells; `clear` ones are measured from the bark. */
export const TREES = {
  count: [6, 8],
  radius: [4.2, 6.2],
  /** The first stands where the opening view shows it; the others further out. */
  firstClear: [13, 19],
  nestClear: 16,
  /** Bark to bark. */
  apart: 16,
  /** Between the bark and the edge of the map, a clearing, and stones or water. */
  edgeClear: 4,
  clearingClear: 6,
  obstacleClear: 5,
  roots: { count: [5, 7], length: [7, 13], bend: 0.22 },
  /** Shade under the crown: as far as this from the bark, and how thick. */
  crown: { reach: 8, cover: [0.62, 0.82] },
  /** Places where its fruit lands: how many, and how far from the bark. */
  feet: { count: 3, clear: [1.8, 5] },
} as const;

export const FOOD_SITES = {
  /** Walking distance from the nest, in steps on bare ground, and how many sites each band gets. */
  bands: {
    near: { distance: [8, 17], count: 4 },
    medium: { distance: [18, 31], count: 4 },
    far: { distance: [32, 60], count: 5 },
    remote: { distance: [61, 92], count: 6 },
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
  dawnChance: { spring: 0.6, summer: 0.6, autumn: 0.6 },
  /** At dawn there are never fewer sources than this: with nothing to find there is nothing to decide. */
  minSources: 2,
  maxSources: 8,
  /** The remote places have food of their own, on top of the rest. */
  remote: { dawnChance: 0.3, maxSources: 3 },
  /** What falls from each tree, in its own season: chance at each dawn, and how much. */
  trees: {
    pine: { season: 'spring', kind: 'seeds', loads: 30, dawnChance: 0.17 },
    cherry: { season: 'summer', kind: 'fruit', loads: 80, dawnChance: 0.14 },
    oak: { season: 'autumn', kind: 'seeds', loads: 45, dawnChance: 0.17 },
  },
} as const;

/** Rain and heat (§4.7). */
export const WEATHER = {
  rainChance: { spring: 0.17, summer: 0.12, autumn: 0.3 },
  /** The colony has a few dry days to settle in. */
  firstRainDay: 4,
  /** Ticks after dawn at which it can start, and how long it lasts. */
  rainStarts: [40, 300],
  rainTicks: [110, 170],
  /** Low ground goes under this long after the first drop, and stays so for a day. */
  floodAfter: 70,
  floodTicks: 600,
  /** Share of the scent that rain takes from bare ground at each update of the trail, and ticks it takes from the player's scents. */
  washes: 0.14,
  washesPainted: 40,
  /** Walking a flooded cell counts as this many times its length for an ant going home; others keep out of it. */
  wading: 25,
  wadingLiking: 0.0005,
  /** The part of a summer day in which the sun kills, as shares of it. */
  scorching: [0.25, 0.75],
  /** In the sun trail fades this many times faster. */
  dries: 2,
  /** Ticks in the full sun that kill an ant, and after which one that is searching gives up. Shade restores it this fast. */
  deadlySun: 130,
  tiringSun: 60,
  coolsBy: 3,
} as const;

/** The winter that ends the game (§7). */
export const WINTER = {
  storesPerWorker: 2,
  /** With fewer than this the queen does not see the spring. */
  minWorkers: 20,
} as const;

export const COLONY = {
  startWorkers: 40,
  maxWorkers: 400,
  startStores: 30,
  eatenPerDay: 0.2,
  /** The queen raises brood only above this many days of food: more and more as the winter draws near. */
  reserveDays: { spring: 3, summer: 8, autumn: 13 },
  /** Below this many days of food brood stops and workers start to die. */
  hungerDays: 1,
  /** Share of the workers that dies in a day: at the hunger threshold, and with no food at all. */
  starvingPerDay: [0.1, 0.5],
  broodCost: 2,
  broodDays: 3,
  /** Each worker can look after this much brood: a colony that has lost many is slow to recover. */
  broodPerWorker: 0.24,
  /** The queen lays at most one egg in this many ticks. */
  layingTicks: 15,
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

/** The player's reserve (§5.1). */
export const ESSENCE = { max: 100, perDay: 100 } as const;

/** Ticks before a painted pheromone is gone (§5.2). */
export const PHEROMONE_TICKS = { recall: 300, repulsion: 600, alarm: 30 } as const;

export const PHEROMONE = {
  /** Essence for a cell of Recall or Repulsion, and for one Alarm. */
  costPerCell: 1,
  alarmCost: 20,
  alarmRadius: 4,
  /** Fresh Recall pulls searching ants like this much trail: more than the busiest one, so that it wins them over. */
  recallPull: 30,
  /** Ants off the Recall notice it from this many cells away, more faintly the further they are. */
  recallReach: 3,
  /** Walking a cell of fresh Recall counts as this share of its length for an ant going home. */
  recallShortcut: 0.25,
  /** Recall works in full until its strength falls to this, so that a road does not break up while it is still plain to see. */
  recallHolds: 0.5,
  /** Crossing a repelled or alarmed cell counts as this many times its length for an ant going home. */
  repulsionDetour: 10,
  alarmDetour: 6,
  /** How much a searching ant likes a repelled or alarmed cell, compared with a clean one. */
  repelledLiking: 0.01,
  /** Ants running from an Alarm cover this many times the usual ground. */
  fleePace: 3,
  /** Ways home are worked out again this often while the player's scents fade. */
  refreshTicks: 30,
} as const;

/** What the predators read (§4.5), and how much of it each lets pass. */
export const TRACE = {
  /** Trail at which a cell starts counting as used, and below which it is abandoned. */
  usedFrom: 1,
  abandonedBelow: 0.25,
  /** Fresh Recall smells like this much trail: harmless by itself, not on top of a busy trail. */
  recallAsTrail: 5,
  /** An Alarm smells like this much trail. */
  alarmAsTrail: 36,
  /** Bird: ants in the open in one zone. Spider: days of use. Fly: scent in one cell. */
  thresholds: { density: 8, age: 3, intensity: 7 },
  /** Rivals: steps of trail without a gap, up to the nest. */
  link: 14,
} as const;

/** The predators (§6). What each number means is in `Habits`, in predators/predator.ts. */
export const PREDATORS = {
  bird: {
    seasons: ['spring', 'summer', 'autumn'],
    /** The colony gets two quiet days to settle in. */
    fromDay: 3,
    looks: ['day'],
    comes: ['day'],
    hidesFromRain: true,
    everyTicks: 1,
    noticeTicks: 40,
    forgetTicks: 240,
    /** Three seconds at normal speed: time to see the shadow, take the Alarm and lay it. */
    signalTicks: 30,
    restTicks: 90,
    atOnce: 1,
    memoryTicks: 1200,
    memoryReach: 6,
    /** How far its beak gets, how many ants it eats, and how long it stays on the ground. */
    radius: 3,
    mostEaten: 8,
    stayTicks: 14,
  },
  spider: {
    seasons: ['spring', 'summer', 'autumn'],
    fromDay: 1,
    looks: ['dawn', 'day', 'dusk', 'night'],
    comes: ['dusk'],
    everyTicks: 5,
    noticeTicks: 120,
    forgetTicks: 300,
    signalTicks: 60,
    restTicks: 0,
    atOnce: 3,
    memoryTicks: 1800,
    memoryReach: 6,
    /** Size of the web, the same that is drawn, and distance between two webs. */
    radius: 2.5,
    spacing: 10,
    /** It stays as long as it feels an old trail this close: a small patch of Repulsion does not fool it. */
    feels: 4,
    /** It hangs its web this close to grass or roots, and this far from the nest. */
    hangsWithin: 1.5,
    nestGap: 6,
    /** Every ant that walks in gets tangled for a second. */
    tangleTicks: 10,
    /** One in this many is caught: it dies when the spider has reached it, and takes a while to wrap up. */
    oneIn: 5,
    seizeTicks: 15,
    wrapTicks: 50,
    /** It moves on when there has been no trail under it for this long. */
    staysTicks: 1200,
  },
  fly: {
    seasons: ['summer', 'autumn'],
    fromDay: 1,
    looks: ['day'],
    comes: ['day'],
    hidesFromRain: true,
    everyTicks: 5,
    noticeTicks: 25,
    forgetTicks: 200,
    signalTicks: 40,
    restTicks: 40,
    atOnce: 1,
    memoryTicks: 1200,
    memoryReach: 6,
    /** Ants this close stop, and one every so many ticks gets an egg. */
    radius: 2,
    layTicks: 20,
    /** An ant with an egg dies a day later. */
    killsAfter: 600,
    /** It gives up, or leaves, when the scent has been weak for this long. */
    givesUpTicks: 15,
    staysTicks: 60,
  },
  rival: {
    seasons: ['summer', 'autumn'],
    /** A few days after the flies: one new danger at a time. */
    fromDay: 16,
    looks: ['dawn', 'day', 'dusk', 'night'],
    comes: ['dawn', 'day'],
    everyTicks: 10,
    noticeTicks: 500,
    forgetTicks: 400,
    /** The signal lasts as long as the walk of the scout. */
    signalTicks: 0,
    restTicks: 0,
    atOnce: 1,
    memoryTicks: 1800,
    memoryReach: 200,
    /** A carcass within this many cells of the trail draws scouts this many times faster (§4.6). */
    carcassReach: 3,
    carcassHaste: 2,
    /** Ticks for a cell: the scout sniffs about, the raiders march. */
    scoutPace: 4,
    raidPace: 2,
    /** The scout smells the trail this many cells ahead; a longer gap and it is lost. */
    feels: 2,
    /** The raid sets out this long after the next dawn, one ant behind the other. */
    raidAfterDawn: 70,
    raiders: 16,
    spacing: 2,
    /** A raider kills an ant this close, then takes a while before the next. */
    reach: 1.3,
    fightTicks: 20,
    /** Share of the stores they carry off, and what is left of it when the trail is broken at the end. */
    steals: 0.3,
    brokenTrail: 0.5,
    /** The last stretch before the nest, in cells, where a broken trail slows them. */
    lastStretch: 10,
    /** After a raid they have enough for a while. */
    sated: 1500,
  },
} as const;
