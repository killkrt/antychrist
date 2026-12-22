import { smelledFood, sourceWithinReach, takeLoad } from './food.ts';
import type { FoodKind } from './food.ts';
import type { GameState } from './game.ts';
import { forEachStep, gap, xOf, yOf } from './map.ts';
import { intBetween, nextFloat } from './rng.ts';
import { layTrail } from './scents.ts';
import { ANT, TRAIL } from './tuning.ts';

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
  goal: 'search' | 'home';
  /** Pays no attention to trail while searching, so the colony never puts all its hopes in one place. */
  scout: boolean;
  /** What it carries home, and how exciting the source was. */
  load: FoodKind | null;
  richness: number;
  /** Ticks it goes on searching before giving up. */
  patience: number;
  /** Ticks since it left the nest. */
  age: number;
}

/** Heading of a step by (dy + 1) * 3 + dx + 1; the middle entry is never used. */
const HEADINGS = [5, 6, 7, 4, -1, 0, 3, 2, 1];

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
    load: null,
    richness: 0,
    patience: intBetween(state.antRng, ANT.patience),
    age: 0,
  });
}

/** Moves every ant for one tick and returns those that have just come home. */
export function moveAnts(state: GameState): Ant[] {
  const arrived: Ant[] = [];
  for (const ant of state.ants) {
    ant.age++;
    ant.left -= ANT.pace;
    if (ant.left > 0) continue;
    if (ant.goal === 'search') lookAround(state, ant);
    // Checked after looking around: an ant can give up right on the entrance.
    if (ant.goal === 'home' && ant.cell === state.map.nest) {
      arrived.push(ant);
      continue;
    }
    if (ant.goal === 'home') {
      if (ant.load) layTrail(state.scents, ant.cell, TRAIL.deposit * ant.richness);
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

const aimlessLiking: Liking = (state, ant, _next, _cost, heading) => {
  // Out of the nest every way is as good as another, so the scent alone decides.
  if (ant.from === state.map.nest && ant.cell === state.map.nest) return 1;
  const turn = Math.abs(heading - ant.heading);
  return ANT.turnWeights[Math.min(turn, 8 - turn)];
};

/**
 * Follows trail (unless a scout), mostly straight on. The way out matters only along
 * a trail: on clean ground it would drive everyone to the edges of the map.
 */
const searchLiking: Liking = (state, ant, next, cost, heading) => {
  const { home, trail } = state.scents;
  const wandering = aimlessLiking(state, ant, next, cost, heading);
  if (ant.scout || trail[next] === 0) return wandering;
  const pull = 1 + trail[next] / ANT.trailSense;
  const direction = home[next] > home[ant.cell] ? ANT.outward : ANT.inward;
  return pull * pull * direction * wandering;
};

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
  const { home, trail } = state.scents;
  const gain = (home[ant.cell] - home[next]) / cost;
  if (gain <= 0) return 0;
  return gain * gain * gain * gain * (1 + (ANT.returnTrailPull * trail[next]) / TRAIL.max);
};

const options: { next: number; cost: number; heading: number; liking: number }[] = [];

/** Sets out for one of the cells around, drawn at random in proportion to the liking. */
function step(state: GameState, ant: Ant, likingOf: Liking): void {
  const { map } = state;
  const x = xOf(map, ant.cell);
  const y = yOf(map, ant.cell);
  options.length = 0;
  let total = 0;
  forEachStep(map, ant.cell, (next, cost) => {
    const heading = HEADINGS[(yOf(map, next) - y + 1) * 3 + xOf(map, next) - x + 1];
    const liking = likingOf(state, ant, next, cost, heading);
    if (liking <= 0) return;
    total += liking;
    options.push({ next, cost, heading, liking });
  });
  let roll = nextFloat(state.antRng) * total;
  // Rounding can leave the roll just short of the end: the last option then wins.
  const chosen = options.find((option) => (roll -= option.liking) < 0) ?? options[options.length - 1];
  ant.from = ant.cell;
  ant.cell = chosen.next;
  ant.cost = chosen.cost;
  ant.left += chosen.cost;
  ant.heading = chosen.heading;
}
