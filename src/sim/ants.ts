import { momentAt } from './clock.ts';
import { smelledFood, sourceWithinReach, takeLoad } from './food.ts';
import type { FoodKind } from './food.ts';
import type { GameState } from './game.ts';
import { gap, stepsOf } from './map.ts';
import { ticksLeft } from './player.ts';
import { gripOn } from './predators/grip.ts';
import { intBetween, nextFloat } from './rng.ts';
import { layTrail } from './scents.ts';
import { isCovered, smelledTrail } from './trace.ts';
import { ANT, PHEROMONE, TRAIL, WEATHER } from './tuning.ts';
import { isFlooded, isRaining, isSunny } from './weather.ts';

/** An ant outside the nest. Inside, workers are only a number (see colony.ts). */
export interface Ant {
  id: number;
  /** The step under way leads from `from` to `cell`; `left` of its `cost` is still to walk. */
  from: number;
  cell: number;
  cost: number;
  left: number;
  /** Direction of the last step, 0–7 clockwise from east. */
  heading: number;
  goal: 'search' | 'home' | 'flee';
  /** Pays no attention to trail while searching, so the colony never puts all its hopes in one place. */
  scout: boolean;
  /** How far from the nest Recall has led it so far; 0 if it never walked on any. */
  led: number;
  /** What it carries home, and how exciting the source was. */
  load: FoodKind | null;
  richness: number;
  /** Ticks it goes on searching before giving up. */
  patience: number;
  /** Ticks since it left the nest. */
  age: number;
  /** Ticks of full sun it still feels. */
  sun: number;
}

export function sendAnt(state: GameState, scout: boolean): void {
  const { nest } = state.map;
  state.ants.push({
    id: state.nextAntId++,
    from: nest,
    cell: nest,
    cost: 0,
    left: 0,
    heading: 0,
    goal: 'search',
    scout,
    led: 0,
    load: null,
    richness: 0,
    patience: intBetween(state.antRng, ANT.patience),
    age: 0,
    sun: 0,
  });
}

/** Moves every ant for one tick and returns those that have just come home. */
export function moveAnts(state: GameState): Ant[] {
  const arrived: Ant[] = [];
  const raining = isRaining(state);
  const { season } = momentAt(state.tick);
  for (const ant of state.ants) {
    ant.age++;
    if (isSunny(state, ant.cell)) ant.sun++;
    else if (ant.sun > 0) ant.sun = Math.max(0, ant.sun - WEATHER.coolsBy);
    const grip = gripOn(state, ant);
    if (grip === 'firm') continue;
    if (ant.goal !== 'flee' && isAlarmed(state, ant.cell)) takeFright(ant);
    if (ant.goal !== 'flee' && grip) continue;
    ant.left -= ant.goal === 'flee' ? ANT.pace * PHEROMONE.fleePace : ANT.pace;
    if (ant.left > 0) continue;
    // Nobody goes on searching in the rain, or once the sun is too much.
    if (ant.goal === 'search' && (raining || ant.sun >= WEATHER.tiringSun)) ant.goal = 'home';
    if (ant.goal === 'search') lookAround(state, ant);
    // Checked after looking around: an ant can give up right on the entrance.
    if (ant.goal !== 'search' && ant.cell === state.map.nest) {
      arrived.push(ant);
      continue;
    }
    if (ant.goal !== 'search') {
      if (ant.load) {
        layTrail(state.scents, ant.cell, TRAIL.deposit * ant.richness);
        state.scents.roads[season][ant.cell]++;
      }
      step(state, ant, homewardLiking);
    } else {
      const food = smelledFood(state, ant.cell);
      if (food !== undefined) step(state, ant, towards(food));
      else step(state, ant, nextFloat(state.antRng) < ANT.randomSteps ? aimlessLiking : searchLiking);
    }
  }
  if (arrived.length > 0) state.ants = state.ants.filter((ant) => !arrived.includes(ant));
  return arrived;
}

export function isAlarmed(state: GameState, cell: number): boolean {
  return ticksLeft(state, 'alarm', cell) > 0;
}

/** Drops everything and runs for the nest (§5.2). */
function takeFright(ant: Ant): void {
  ant.goal = 'flee';
  ant.load = null;
  ant.richness = 0;
}

/** Picks up food within reach, or gives up when it has searched long enough. */
function lookAround(state: GameState, ant: Ant): void {
  const source = sourceWithinReach(state, ant.cell);
  const richness = source && takeLoad(state, source);
  if (source && richness !== undefined) {
    ant.goal = 'home';
    ant.load = source.kind;
    ant.richness = richness;
  } else if (ant.age >= ant.patience) {
    ant.goal = 'home';
  }
}

/** How much an ant likes a step; 0 rules it out. */
type Liking = (state: GameState, ant: Ant, next: number, cost: number, heading: number) => number;

const aimlessLiking: Liking = (state, ant, next, _cost, heading) => {
  let liking = isShunned(state, next) ? PHEROMONE.repelledLiking : 1;
  if (isFlooded(state, next)) liking *= WEATHER.wadingLiking;
  // Out of the nest every way is as good as another, so the scent alone decides.
  if (ant.from === state.map.nest && ant.cell === state.map.nest) return liking;
  const turn = Math.abs(heading - ant.heading);
  return liking * ANT.turnWeights[Math.min(turn, 8 - turn)];
};

function isShunned(state: GameState, cell: number): boolean {
  return isCovered(state, cell) || isAlarmed(state, cell);
}

/**
 * Follows trail (unless a scout) and Recall, mostly straight on. The way out matters only
 * along a scent: on clean ground it would drive everyone to the edges of the map.
 */
const searchLiking: Liking = (state, ant, next, cost, heading) => {
  const wandering = aimlessLiking(state, ant, next, cost, heading);
  if (isShunned(state, next) || isFlooded(state, next)) return wandering;
  const scent = (ant.scout ? 0 : state.scents.trail[next]) + luringRecall(state, ant, next);
  if (scent === 0) return wandering;
  const { wayHome } = state.influence;
  const pull = 1 + scent / ANT.trailSense;
  return pull * pull * (wayHome[next] > wayHome[ant.cell] ? ANT.outward : ANT.inward) * wandering;
};

/**
 * Recall draws ants in from around it, then leads them ever further from the nest:
 * never back, so that they spill out at the far end instead of crowding there.
 */
function luringRecall(state: GameState, ant: Ant, next: number): number {
  const { lure, wayHome } = state.influence;
  if (lure[next] === 0) return 0;
  const drawn = ant.led === 0 ? lure[next] > lure[ant.cell] : ticksLeft(state, 'recall', next) > 0 && wayHome[next] > ant.led;
  return drawn ? lure[next] : 0;
}

function towards(food: number): Liking {
  return (state, ant, next, cost, heading) => {
    const closer = gap(state.map, next, food) < gap(state.map, ant.cell, food);
    return (closer ? ANT.smellPull : 1) * aimlessLiking(state, ant, next, cost, heading);
  };
}

/**
 * Only steps that bring the nest closer, so every ant gets home. The most direct
 * ones are preferred, and among those the ones with trail.
 */
const homewardLiking: Liking = (state, ant, next, cost) => {
  const { wayHome } = state.influence;
  const gain = (wayHome[ant.cell] - wayHome[next]) / cost;
  if (gain <= 0) return 0;
  return gain * gain * gain * gain * (1 + (ANT.returnTrailPull * smelledTrail(state, next)) / TRAIL.max);
};

const likings = new Float64Array(8);

/** Sets out for one of the cells around, drawn at random in proportion to the liking. */
function step(state: GameState, ant: Ant, likingOf: Liking): void {
  const { first, to, cost, heading } = stepsOf(state.map);
  const start = first[ant.cell];
  const end = first[ant.cell + 1];
  let total = 0;
  for (let i = start; i < end; i++) {
    const liking = Math.max(0, likingOf(state, ant, to[i], cost[i], heading[i]));
    likings[i - start] = liking;
    total += liking;
  }
  let roll = nextFloat(state.antRng) * total;
  let chosen = -1;
  for (let i = start; i < end; i++) {
    if (likings[i - start] === 0) continue;
    // Rounding can leave the roll just short of the end: the last option then wins.
    chosen = i;
    roll -= likings[i - start];
    if (roll < 0) break;
  }
  ant.from = ant.cell;
  ant.cell = to[chosen];
  ant.cost = cost[chosen];
  ant.left += cost[chosen];
  ant.heading = heading[chosen];
  if (ticksLeft(state, 'recall', ant.cell) > 0) ant.led = Math.max(ant.led, state.influence.wayHome[ant.cell]);
}
