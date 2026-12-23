import { isAlarmed, sendAnt } from './ants.ts';
import type { Ant } from './ants.ts';
import { countLater, record } from './chronicle.ts';
import type { ChronicleEntry } from './chronicle.ts';
import { momentAt, TICKS_PER_DAY, TICKS_PER_YEAR } from './clock.ts';
import type { GameState } from './game.ts';
import type { PredatorKind } from './predators/predator.ts';
import { intBetween, nextFloat } from './rng.ts';
import { COLONY, WEATHER, WINTER } from './tuning.ts';
import { isRaining } from './weather.ts';

/** What a worker can die of. */
export type Killer = PredatorKind | 'hunger' | 'heat' | 'winter';

/** A worker with the egg of a fly in it. */
interface Infected {
  /** Its id while it is outside; null once it is back in the nest, where workers are only a number. */
  ant: number | null;
  diesTick: number;
  /** The entry of the chronicle that tells of that fly. */
  entry: number;
}

export interface Colony {
  /** Workers inside the nest; the others are `GameState.ants`. */
  resting: number;
  stores: number;
  /** Ticks each future worker still needs, oldest first. */
  brood: number[];
  /** Workers called out by loads brought home, not yet gone. */
  recruits: number;
  /** Builds up while the colony starves; each whole unit is a death. */
  starvation: number;
  infected: Infected[];
  /** Counts for the statistics. */
  peakWorkers: number;
  loadsCollected: number;
  losses: Record<Killer, number>;
  /** Raids of the rival colony, and what they have carried off. */
  raids: number;
  stolen: number;
  /** When the last worker died; null while the colony lives. */
  extinctTick: number | null;
}

export function createColony(): Colony {
  return {
    resting: COLONY.startWorkers,
    stores: COLONY.startStores,
    brood: [],
    recruits: 0,
    starvation: 0,
    infected: [],
    peakWorkers: COLONY.startWorkers,
    loadsCollected: 0,
    losses: { bird: 0, spider: 0, fly: 0, rival: 0, heat: 0, hunger: 0, winter: 0 },
    raids: 0,
    stolen: 0,
    extinctTick: null,
  };
}

export function workersOf(state: GameState): number {
  return state.colony.resting + state.ants.length;
}

/** What the colony eats in a day. */
export function dailyNeed(state: GameState): number {
  return workersOf(state) * COLONY.eatenPerDay;
}

export function isHungry(state: GameState): boolean {
  return state.colony.stores < dailyNeed(state) * COLONY.hungerDays;
}

/** Ants back home put down their load, and call others out if they found food (§4.4). */
export function welcome(state: GameState, arrived: readonly Ant[]): void {
  const { colony } = state;
  for (const ant of arrived) {
    colony.resting++;
    for (const each of colony.infected) if (each.ant === ant.id) each.ant = null;
    if (!ant.load) continue;
    colony.stores++;
    colony.loadsCollected++;
    // One call is for the ant itself, which goes back for more.
    colony.recruits = Math.min(COLONY.maxRecruits, colony.recruits + 1 + COLONY.recruitsPerLoad * ant.richness);
  }
}

/** One tick of life in the nest (§4.3). */
export function runNest(state: GameState): void {
  const { colony } = state;
  if (colony.extinctTick !== null) return;
  hatchFlies(state);
  sunstroke(state);
  colony.stores = Math.max(0, colony.stores - dailyNeed(state) / TICKS_PER_DAY);
  if (isHungry(state)) {
    starve(state);
  } else {
    colony.starvation = 0;
    raiseBrood(state);
  }
  if (workersOf(state) === 0) {
    colony.extinctTick = state.tick;
    colony.brood = [];
    record(state, 'extinct');
    state.outcome = { kind: 'extinct', workers: 0, stores: colony.stores, survivors: 0 };
    return;
  }
  sendOut(state);
}

/** A worker outside the nest dies. */
export function dies(state: GameState, ant: Ant, killer: Killer): void {
  const { colony } = state;
  state.ants = state.ants.filter((other) => other !== ant);
  colony.infected = colony.infected.filter((each) => each.ant !== ant.id);
  colony.losses[killer]++;
}

/** Workers die the day after a fly laid its egg in them, wherever they are (§6.2). */
function hatchFlies(state: GameState): void {
  const { colony } = state;
  while (colony.infected.length > 0 && colony.infected[0].diesTick <= state.tick) {
    const { ant: id, entry } = colony.infected.shift()!;
    const ant = id === null ? undefined : state.ants.find((other) => other.id === id);
    if (!loseWorker(state, 'fly', ant)) return;
    countLater(state, 'infectedDied', entry);
  }
}

/** Takes one worker away: a given ant, or else one in the nest, or else any one outside. False when there is none. */
function loseWorker(state: GameState, killer: Killer, ant?: Ant): boolean {
  const { colony } = state;
  if (!ant && colony.resting > 0) {
    colony.resting--;
    colony.losses[killer]++;
    return true;
  }
  const lost = ant ?? (state.ants.length > 0 ? state.ants[intBetween(state.antRng, [0, state.ants.length - 1])] : undefined);
  if (lost) dies(state, lost, killer);
  return lost !== undefined;
}

function raiseBrood(state: GameState): void {
  const { colony } = state;
  for (let i = 0; i < colony.brood.length; i++) colony.brood[i]--;
  while (colony.brood.length > 0 && colony.brood[0] <= 0) {
    colony.brood.shift();
    colony.resting++;
  }
  colony.peakWorkers = Math.max(colony.peakWorkers, workersOf(state));

  // Brood counts as mouths to feed, or a good day would raise more ants than the colony can keep.
  const future = workersOf(state) + colony.brood.length;
  const reserve = future * COLONY.eatenPerDay * COLONY.reserveDays[momentAt(state.tick).season];
  if (
    state.tick % COLONY.layingTicks === 0 &&
    future < COLONY.maxWorkers &&
    colony.brood.length < workersOf(state) * COLONY.broodPerWorker &&
    // What would not hatch before the winter is not worth the food.
    state.tick + COLONY.broodDays * TICKS_PER_DAY < TICKS_PER_YEAR &&
    colony.stores - COLONY.broodCost >= reserve
  ) {
    colony.stores -= COLONY.broodCost;
    colony.brood.push(COLONY.broodDays * TICKS_PER_DAY);
  }
}

function starve(state: GameState): void {
  const { colony } = state;
  const [mild, severe] = COLONY.starvingPerDay;
  const emptiness = 1 - colony.stores / (dailyNeed(state) * COLONY.hungerDays);
  colony.starvation += (workersOf(state) * (mild + (severe - mild) * emptiness)) / TICKS_PER_DAY;
  while (colony.starvation >= 1) {
    colony.starvation--;
    if (!loseWorker(state, 'hunger')) return;
    todays(state, 'hunger').count++;
  }
}

/** Ants that stay too long in the full sun die (§4.7). */
function sunstroke(state: GameState): void {
  for (const ant of state.ants.filter((each) => each.sun >= WEATHER.deadlySun)) {
    dies(state, ant, 'heat');
    todays(state, 'sunstroke', ant.cell).count++;
  }
}

/** One entry a day tells of the dead of hunger, and one of those of heat. */
function todays(state: GameState, kind: 'hunger' | 'sunstroke', cell = state.map.nest): ChronicleEntry {
  const today = Math.floor(state.tick / TICKS_PER_DAY);
  const last = state.chronicle.findLast((entry) => entry.kind === kind);
  return last && Math.floor(last.tick / TICKS_PER_DAY) === today ? last : record(state, kind, { cell });
}

/** Explorers leave by themselves, more of them when stores are low; the others wait to be called. */
function sendOut(state: GameState): void {
  const { colony } = state;
  // Nobody walks out into the rain, and those called before it forget why.
  if (isRaining(state)) {
    colony.recruits = 0;
    return;
  }
  // Nor into an Alarm.
  if (isAlarmed(state, state.map.nest)) return;
  const workers = workersOf(state);
  if (colony.resting === 0 || state.ants.length >= workers * COLONY.maxOutShare) return;
  if (colony.recruits >= 1) {
    colony.recruits--;
    colony.resting--;
    sendAnt(state, false);
    return;
  }
  const [calm, desperate] = COLONY.explorers;
  // The colony feels safe with what the winter would take.
  const comfort = Math.min(1, colony.stores / (workers * WINTER.storesPerWorker));
  const explorers = workers * (desperate + (calm - desperate) * comfort);
  if (state.ants.length < explorers && nextFloat(state.antRng) < COLONY.leaveChance) {
    colony.resting--;
    sendAnt(state, nextFloat(state.antRng) < COLONY.scoutShare);
  }
}
