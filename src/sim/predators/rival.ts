import { entryOf } from '../chronicle.ts';
import { TICKS_PER_DAY } from '../clock.ts';
import { dies } from '../colony.ts';
import type { GameState } from '../game.ts';
import { cellsWithin, gap, walkFrom, xOf, yOf } from '../map.ts';
import type { GameMap, Walk } from '../map.ts';
import { smelledTrail } from '../trace.ts';
import { PREDATORS, TRACE } from '../tuning.ts';
import { isRaining } from '../weather.ts';
import type { Predator, Visit } from './predator.ts';

const HABITS = PREDATORS.rival;

/** What the rivals are up to. The road goes from the edge of the map to the trail, and along it to the nest. */
export interface Raid {
  road: number[];
  /** Where on the road the trail begins. */
  hook: number;
  /** `lost` and `home` are a scout on its way back, without and with the news; `rest` is the night before the raid. */
  leg: 'coming' | 'home' | 'lost' | 'rest' | 'marching' | 'leaving';
  /** When this leg began, and how far along the road. */
  legTick: number;
  legFrom: number;
  /** Ticks before which each raider has no eyes for another ant. */
  busy: number[];
}

/** Reads whether a trail goes all the way to the nest: a scout follows it, and the raid comes the day after (§6.2). */
export const rival: Predator = {
  kind: 'rival',
  measure: 'link',
  threshold: TRACE.link,
  habits: HABITS,
  places: () => 1,
  cellOf: (map) => map.nest,
  sense(state) {
    return Float32Array.of(farthest(linkedTrail(state)).steps);
  },
  /** The far end of the trail: that is where the scout picks it up. */
  aim: (state) => farthest(linkedTrail(state)).cell,
  haste(state) {
    const { cost } = linkedTrail(state);
    const smelly = state.food.some(({ kind, loads, cell }) => kind === 'carcass' && loads > 0 && cellsWithin(state.map, cell, HABITS.carcassReach).some((near) => cost[near] >= 0));
    return smelly ? HABITS.carcassHaste : 1;
  },
  setOut(state, visit) {
    const { road, hook } = roadTo(state, visit.cell);
    visit.raid = { road, hook, leg: 'coming', legTick: state.tick, legFrom: 0, busy: [] };
    visit.cell = road[0];
  },
  stillWorth(state, visit) {
    scout(state, visit);
    return visit.raid!.leg !== 'lost' || whereabouts(visit.raid!, state.tick) > 0;
  },
  ready: (state, visit) => visit.raid!.leg === 'rest' && state.tick >= visit.readyTick && !isRaining(state),
  act: raid,
};

/** How far along the road the scout, or the first of the raiders, is. */
export function whereabouts({ road, leg, legTick, legFrom }: Raid, tick: number): number {
  const pace = leg === 'marching' || leg === 'leaving' ? HABITS.raidPace : HABITS.scoutPace;
  const gone = (tick - legTick) / pace;
  if (leg === 'rest') return 0;
  return leg === 'coming' || leg === 'marching' ? Math.min(road.length - 1, legFrom + gone) : Math.max(0, legFrom - gone);
}

/** Where each raider is along the road; null for those not on the map. */
export function raidersAlong(raid: Raid, tick: number): (number | null)[] {
  const first = whereabouts(raid, tick);
  const end = raid.road.length - 1;
  return Array.from({ length: HABITS.raiders }, (_, i) => {
    const behind = i * HABITS.spacing;
    if (raid.leg === 'marching') return first - behind < 0 ? null : first - behind;
    // They go into the nest one by one and come out the same way.
    const at = end - (raid.legFrom - first) + behind;
    if (raid.leg !== 'leaving' || at > end || at <= 0) return null;
    return at;
  });
}

function turn(raid: Raid, leg: Raid['leg'], tick: number): void {
  raid.legFrom = whereabouts(raid, tick);
  raid.leg = leg;
  raid.legTick = tick;
}

/** One tick of the scout: along the trail as long as it can smell it, both on the way in and on the way back. */
function scout(state: GameState, visit: Visit): void {
  const raid = visit.raid!;
  if (raid.leg === 'rest' || raid.leg === 'lost') {
    visit.cell = raid.road[Math.round(whereabouts(raid, state.tick))];
    return;
  }
  const at = Math.floor(whereabouts(raid, state.tick));
  visit.cell = raid.road[at];
  const entry = entryOf(state, visit.entry);
  const inwards = raid.leg === 'coming';
  if (at >= raid.hook && (inwards ? at < raid.road.length - 1 : at > raid.hook) && !smellsAhead(state, raid, at, inwards ? 1 : -1)) {
    turn(raid, 'lost', state.tick);
    entry.kind = 'rivalLost';
    entry.cell = visit.cell;
  } else if (inwards && at === raid.road.length - 1) {
    turn(raid, 'home', state.tick);
  } else if (!inwards && at === 0) {
    turn(raid, 'rest', state.tick);
    entry.kind = 'rivalKnows';
    entry.cell = state.map.nest;
    visit.readyTick = (Math.floor(state.tick / TICKS_PER_DAY) + 1) * TICKS_PER_DAY + HABITS.raidAfterDawn;
  }
}

/** False when the next stretch of road has a gap in the trail. */
function smellsAhead(state: GameState, { road, hook }: Raid, at: number, way: 1 | -1): boolean {
  for (let i = at + way, left = HABITS.feels; left > 0 && i >= hook && i < road.length; i += way, left--) if (smells(state, road[i])) return true;
  // Right at the nest, or at the end of the trail, there is nothing more to smell.
  return at + way * HABITS.feels < hook || at + way * HABITS.feels >= road.length;
}

const smells = (state: GameState, cell: number) => cellsWithin(state.map, cell, 1).some((near) => smelledTrail(state, near) >= TRACE.abandonedBelow);

/** One tick of the raid: they kill whom they meet, rob the nest and go. */
function raid(state: GameState, visit: Visit): boolean {
  const raid = visit.raid!;
  if (raid.leg === 'rest') {
    turn(raid, 'marching', state.tick);
    raid.busy = Array(HABITS.raiders).fill(0);
    state.colony.raids++;
  }
  raidersAlong(raid, state.tick).forEach((at, i) => {
    if (at === null || state.tick < raid.busy[i]) return;
    const cell = raid.road[Math.floor(at)];
    const met = state.ants.find((ant) => gap(state.map, ant.cell, cell) <= HABITS.reach);
    if (!met) return;
    dies(state, met, 'rival');
    visit.prey++;
    raid.busy[i] = state.tick + HABITS.fightTicks;
  });
  const first = whereabouts(raid, state.tick);
  visit.cell = raid.road[Math.floor(first)];
  if (raid.leg === 'marching' && first >= raid.road.length - 1) {
    const { colony } = state;
    const stolen = Math.floor(colony.stores * HABITS.steals * (isLinkBroken(state, raid) ? HABITS.brokenTrail : 1));
    colony.stores -= stolen;
    colony.stolen += stolen;
    Object.assign(entryOf(state, visit.entry), { kind: 'raid', stolen });
    turn(raid, 'leaving', state.tick);
  }
  // The last one off the map has the others ahead of it.
  const over = raid.leg === 'leaving' && raid.legFrom - (state.tick - raid.legTick) / HABITS.raidPace + HABITS.raiders * HABITS.spacing <= 0;
  if (over) state.predators.rival.restUntil = state.tick + HABITS.sated;
  return !over;
}

/** The end of the trail is covered, or gone: the raiders have to search for the entrance. */
function isLinkBroken(state: GameState, { road, hook }: Raid): boolean {
  for (let i = Math.max(hook, road.length - HABITS.lastStretch); i < road.length - 1; i++) if (!smells(state, road[i])) return true;
  return false;
}

/** The trail that can be walked from the nest without a gap. */
let lately: { state: GameState; tick: number; actions: number; walk: Walk } | null = null;
function linkedTrail(state: GameState): Walk {
  // Asked for several times in the same tick.
  if (lately?.state === state && lately.tick === state.tick && lately.actions === state.actions.length) return lately.walk;
  const walk = walkFrom(state.map, state.map.nest, (cell) => smelledTrail(state, cell) >= TRACE.usedFrom);
  lately = { state, tick: state.tick, actions: state.actions.length, walk };
  return walk;
}

function farthest({ order, cost }: Walk): { cell: number; steps: number } {
  const cell = order[order.length - 1];
  return { cell, steps: Math.floor(cost[cell] / 10) };
}

/** From the nearest edge of the map to the far end of the trail, then along the trail. */
function roadTo(state: GameState, hook: number): { road: number[]; hook: number } {
  const { map } = state;
  const { order, previous } = walkFrom(map, hook);
  const approach: number[] = [];
  for (let cell = order.find((each) => isOnEdge(map, each)) ?? hook; cell !== hook; cell = previous[cell]) approach.push(cell);
  const trail: number[] = [];
  for (let cell = hook, back = linkedTrail(state).previous; cell !== -1; cell = back[cell]) trail.push(cell);
  return { road: [...approach, ...trail], hook: approach.length };
}

function isOnEdge(map: GameMap, cell: number): boolean {
  const [x, y] = [xOf(map, cell), yOf(map, cell)];
  return x === 0 || y === 0 || x === map.size - 1 || y === map.size - 1;
}
