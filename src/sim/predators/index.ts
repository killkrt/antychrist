import { entryOf, record } from '../chronicle.ts';
import { momentAt } from '../clock.ts';
import type { FoodKind } from '../food.ts';
import type { GameState } from '../game.ts';
import { gap } from '../map.ts';
import type { GameMap } from '../map.ts';
import { smelledTrail } from '../trace.ts';
import { ANT } from '../tuning.ts';
import { isRaining } from '../weather.ts';
import { bird } from './bird.ts';
import { fly } from './fly.ts';
import type { Cause, Mind, Predator, PredatorKind, Visit } from './predator.ts';
import { rival } from './rival.ts';
import { spider } from './spider.ts';

export const PREDATOR_LIST: Readonly<Record<PredatorKind, Predator>> = { bird, spider, fly, rival };
export const PREDATOR_KINDS = Object.keys(PREDATOR_LIST) as PredatorKind[];

/** A place far past the threshold is noticed sooner, but never more than this many times. */
const MOST_HASTE = 1.5;
/** A place where it has eaten catches its eye this many times faster. */
const MEMORY_HASTE = 2;
/** Loads carried this close tell which trail it is. */
const TRAIL_REACH = 5;

export function createMinds(map: GameMap): Record<PredatorKind, Mind> {
  const mind = (predator: Predator): Mind => {
    const places = predator.places(map);
    return { attention: new Float32Array(places), since: new Int32Array(places).fill(-1), visits: [], memory: [], restUntil: 0 };
  };
  return { bird: mind(bird), spider: mind(spider), fly: mind(fly), rival: mind(rival) };
}

/** One tick for all the predators. */
export function runPredators(state: GameState): void {
  for (const kind of PREDATOR_KINDS) {
    const predator = PREDATOR_LIST[kind];
    const mind = state.predators[kind];
    if (mind.memory.length > 0) mind.memory = mind.memory.filter((place) => place.untilTick > state.tick);
    for (const visit of [...mind.visits]) carryOn(state, predator, mind, visit);
    if (state.tick % predator.habits.everyTicks !== 0) continue;
    const sensed = lookAround(state, predator, mind);
    if (sensed) come(state, predator, mind, sensed);
  }
}

/** Whether it lives here in this season (§4.7). */
export function isInSeason(kind: PredatorKind, tick: number): boolean {
  return PREDATOR_LIST[kind].habits.seasons.includes(momentAt(tick).season);
}

/** Attention grows where the measure is past the threshold, and fades slowly elsewhere. Null when it is not looking. */
function lookAround(state: GameState, { habits, threshold, cellOf, sense, haste: ownHaste }: Predator, mind: Mind): Float32Array | null {
  const now = momentAt(state.tick);
  const looking = now.day >= habits.fromDay && habits.seasons.includes(now.season) && habits.looks.includes(now.phase) && !(habits.hidesFromRain && isRaining(state));
  const sensed = looking ? sense(state) : null;
  const { attention, since } = mind;
  const lost = habits.everyTicks / habits.forgetTicks;
  for (let place = 0; place < attention.length; place++) {
    const value = sensed ? sensed[place] : 0;
    // Nearly every place, nearly always.
    if (value < threshold && attention[place] === 0) continue;
    if (value >= threshold) {
      if (attention[place] === 0) since[place] = state.tick;
      const haste = Math.min(MOST_HASTE, value / threshold) * (remembers(state, mind, habits.memoryReach, cellOf(state.map, place)) ? MEMORY_HASTE : 1) * (ownHaste?.(state, place) ?? 1);
      attention[place] = Math.min(1, attention[place] + (haste * habits.everyTicks) / habits.noticeTicks);
    } else if (attention[place] > 0) {
      attention[place] = Math.max(0, attention[place] - lost);
      if (attention[place] === 0) since[place] = -1;
    }
  }
  return sensed;
}

function remembers({ map }: GameState, { memory }: Mind, reach: number, cell: number): boolean {
  return memory.some((place) => gap(map, place.cell, cell) <= reach);
}

/** Comes where its attention is full, if it is free to: the place with the highest measure wins. */
function come(state: GameState, predator: Predator, mind: Mind, sensed: Float32Array): void {
  const { habits, kind } = predator;
  if (state.tick < mind.restUntil || mind.visits.length >= habits.atOnce || !habits.comes.includes(momentAt(state.tick).phase)) return;
  let chosen = -1;
  for (let place = 0; place < sensed.length; place++) {
    // The threshold still has to hold now: attention alone lags behind.
    if (mind.attention[place] < 1 || sensed[place] < predator.threshold) continue;
    if (chosen < 0 || sensed[place] > sensed[chosen]) chosen = place;
  }
  if (chosen < 0) return;
  const cause = causeAt(state, kind, chosen, sensed[chosen]);
  const entry = record(state, SIGNALS[kind], { cell: cause.cell, cause, food: cause.food });
  const visit: Visit = {
    id: entry.id,
    cell: cause.cell,
    stage: 'signal',
    tick: state.tick,
    actedTick: null,
    cause,
    entry: entry.id,
    prey: 0,
    lastWorthTick: state.tick,
    readyTick: 0,
    inside: [],
    passes: 0,
    held: [],
    raid: null,
  };
  predator.setOut?.(state, visit);
  mind.visits.push(visit);
  mind.attention[chosen] = 0;
  mind.since[chosen] = -1;
  mind.restUntil = state.tick + habits.signalTicks + habits.restTicks;
}

const SIGNALS = { bird: 'birdShadow', spider: 'webWeaving', fly: 'flyHovering', rival: 'rivalScout' } as const;
const ACTIONS = { bird: 'birdStruck', spider: 'webReady', fly: 'flyLanded', rival: 'raidComing' } as const;
const GIVEN_UP = { bird: 'birdMissed', spider: 'webGivenUp', fly: 'flyGaveUp', rival: 'rivalLost' } as const;

function carryOn(state: GameState, predator: Predator, mind: Mind, visit: Visit): void {
  const { kind, habits } = predator;
  let entry = entryOf(state, visit.entry);
  if (visit.stage === 'signal') {
    if (!predator.stillWorth(state, visit)) {
      entry.kind = GIVEN_UP[kind];
      // It has not eaten: it is free to try somewhere else.
      mind.restUntil = state.tick;
      leave(state, predator, mind, visit);
      return;
    }
    if (predator.ready ? !predator.ready(state, visit) : state.tick - visit.tick < habits.signalTicks) return;
    visit.stage = 'action';
    visit.actedTick = visit.lastWorthTick = state.tick;
    // A raid comes a day after its scout: it is a story of its own.
    if (kind === 'rival') visit.entry = (entry = record(state, 'raidComing', { cause: visit.cause, food: visit.cause.food, origin: entry.id })).id;
    entry.kind = ACTIONS[kind];
  }
  const stays = predator.act(state, visit);
  entry.count = visit.prey;
  if (kind === 'bird' && visit.prey === 0) entry.kind = GIVEN_UP.bird;
  if (!stays) leave(state, predator, mind, visit);
}

function leave(state: GameState, { kind, habits }: Predator, mind: Mind, visit: Visit): void {
  mind.visits = mind.visits.filter((other) => other !== visit);
  if (visit.prey > 0) mind.memory.push({ cell: visit.cell, untilTick: state.tick + habits.memoryTicks });
  if (kind === 'spider' && visit.stage === 'action') record(state, 'webLeft', { cell: visit.cell, count: visit.prey });
}

/** What draws a predator to a place right now. */
export function causeAt(state: GameState, kind: PredatorKind, place: number, value: number): Cause {
  const { measure, threshold, habits, aim } = PREDATOR_LIST[kind];
  const mind = state.predators[kind];
  const cell = aim(state, place);
  return {
    measure,
    cell,
    value,
    threshold,
    since: mind.since[place] < 0 ? state.tick : mind.since[place],
    food: carriedAround(state, cell),
    remembered: remembers(state, mind, habits.memoryReach, cell),
    fromPlayer: measure === 'intensity' ? Math.max(0, value - smelledTrail(state, cell)) : 0,
  };
}

/** The place that has most of a predator's attention; null while nothing interests it. */
export function keenest(state: GameState, kind: PredatorKind): { place: number; attention: number } | null {
  const { attention } = state.predators[kind];
  let place = 0;
  for (let other = 1; other < attention.length; other++) if (attention[other] > attention[place]) place = other;
  return attention[place] > 0 ? { place, attention: attention[place] } : null;
}

/** What most of the ants around a cell are carrying: that is whose trail it is. */
function carriedAround({ ants, map }: GameState, cell: number): FoodKind | null {
  const loads = new Map<FoodKind, number>();
  for (const ant of ants) {
    if (ant.load && gap(map, ant.cell, cell) <= TRAIL_REACH + ANT.touch) loads.set(ant.load, (loads.get(ant.load) ?? 0) + 1);
  }
  let most: FoodKind | null = null;
  for (const [food, count] of loads) if (most === null || count > loads.get(most)!) most = food;
  return most;
}

/** The predators that have begun their signal in this very tick. */
export function signalsAt(state: GameState): { kind: PredatorKind; visit: Visit }[] {
  return PREDATOR_KINDS.flatMap((kind) =>
    state.predators[kind].visits.filter(({ stage, tick }) => stage === 'signal' && tick === state.tick).map((visit) => ({ kind, visit })),
  );
}
