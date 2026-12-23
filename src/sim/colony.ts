import { isAlarmed, sendAnt } from './ants.ts';
import type { Ant } from './ants.ts';
import { countLater, record } from './chronicle.ts';
import type { ChronicleEntry } from './chronicle.ts';
import { TICKS_PER_DAY } from './clock.ts';
import type { GameState } from './game.ts';
import type { PredatorKind } from './predators/predator.ts';
import { intBetween, nextFloat } from './rng.ts';
import { COLONY } from './tuning.ts';

/** What a worker can die of. */
export type Killer = PredatorKind | 'hunger';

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
    losses: { bird: 0, spider: 0, fly: 0, hunger: 0 },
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
  const reserve = future * COLONY.eatenPerDay * COLONY.reserveDays;
  if (
    state.tick % COLONY.layingTicks === 0 &&
    future < COLONY.maxWorkers &&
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
    hungerToday(state).count++;
  }
}

/** One entry a day tells of the dead of hunger. */
function hungerToday(state: GameState): ChronicleEntry {
  const today = Math.floor(state.tick / TICKS_PER_DAY);
  const last = state.chronicle.findLast((entry) => entry.kind === 'hunger');
  return last && Math.floor(last.tick / TICKS_PER_DAY) === today ? last : record(state, 'hunger');
}

/** Explorers leave by themselves, more of them when stores are low; the others wait to be called. */
function sendOut(state: GameState): void {
  const { colony } = state;
  // Nobody walks out into an Alarm.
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
  const comfort = Math.min(1, colony.stores / (workers * COLONY.comfortPerWorker));
  const explorers = workers * (desperate + (calm - desperate) * comfort);
  if (state.ants.length < explorers && nextFloat(state.antRng) < COLONY.leaveChance) {
    colony.resting--;
    sendAnt(state, nextFloat(state.antRng) < COLONY.scoutShare);
  }
}
