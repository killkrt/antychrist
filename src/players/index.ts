import type { GameState } from '../sim/game.ts';
import { cellsWithin, isPassable, xOf, yOf } from '../sim/map.ts';
import { PAINTS, ticksLeft } from '../sim/player.ts';
import type { PlayerOrder } from '../sim/player.ts';
import { keenest } from '../sim/predators/index.ts';
import type { Visit } from '../sim/predators/predator.ts';
import { createRng, intBetween, nextFloat, pick } from '../sim/rng.ts';
import { PHEROMONE, PREDATORS } from '../sim/tuning.ts';

/** An automatic player: looks at the game before each tick and says what to do. */
export type AutoPlayer = (state: Readonly<GameState>) => PlayerOrder[];

/** Does nothing: shows what the colony manages by itself. */
const none: AutoPlayer = () => [];

/** Lays scents with no plan, anywhere, spending all its Essence: shows whether painting at all is an advantage. */
const random: AutoPlayer = (state) => {
  // Drawn from the seed and the tick alone, so the same game always gets the same strokes.
  const rng = createRng(state.seed, 1000 + state.tick);
  if (state.essence < RANDOM.stroke[1] || nextFloat(rng) > RANDOM.chance) return [];
  const { map } = state;
  const start = intBetween(rng, [0, map.terrain.length - 1]);
  if (state.essence >= PHEROMONE.alarmCost && nextFloat(rng) < RANDOM.alarmShare) return [{ type: 'alarm', cell: start }];
  const [dx, dy] = pick(rng, DIRECTIONS);
  const cells: number[] = [];
  for (let i = intBetween(rng, RANDOM.stroke); i > 0; i--) {
    const x = xOf(map, start) + dx * i;
    const y = yOf(map, start) + dy * i;
    if (x >= 0 && y >= 0 && x < map.size && y < map.size) cells.push(y * map.size + x);
  }
  return cells.length > 0 ? [{ type: 'paint', pheromone: pick(rng, PAINTS), cells }] : [];
};

const RANDOM = { chance: 0.05, stroke: [6, 24], alarmShare: 0.2 } as const;
const DIRECTIONS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;

/**
 * A few fixed rules (CONCEPT §10): answers the signals after the time a person needs, breaks the trail near the nest
 * before the rivals follow it, and covers trails that are growing old where a spider could weave.
 */
const prudent: AutoPlayer = (state) => {
  const { tick, essence, predators, map } = state;
  // It looks at the game twice a second, and what it has already covered it leaves alone.
  if (tick % 5 !== 0) return [];
  const seen = (visit: Visit) => tick - visit.tick >= PRUDENT.reaction;
  const cover = (cell: number, radius: number): PlayerOrder[] => {
    const cells = cellsWithin(map, cell, radius).filter((each) => isPassable(map, each) && ticksLeft(state, 'repulsion', each) < PRUDENT.stale);
    return cells.length > 0 && cells.length <= essence ? [{ type: 'paint', pheromone: 'repulsion', cells }] : [];
  };
  const [shadow] = predators.bird.visits;
  if (shadow?.stage === 'signal' && seen(shadow) && essence >= PHEROMONE.alarmCost && ticksLeft(state, 'alarm', shadow.cell) === 0) {
    return [{ type: 'alarm', cell: shadow.cell }];
  }
  const [rivals] = predators.rival.visits;
  if (rivals?.stage === 'signal' && seen(rivals)) {
    const { road, leg, hook } = rivals.raid!;
    // Between the scout and where it is going, close to the nest where one patch is enough for every trail.
    if (leg === 'coming') return cover(road[Math.max(hook, road.length - PRUDENT.nestGap)], PRUDENT.gapRadius);
    if (leg === 'home') return cover(road[Math.floor((hook + road.length) / 2)], PRUDENT.gapRadius);
  }
  const [hovering] = predators.fly.visits;
  if (hovering && seen(hovering)) return cover(hovering.cell, PREDATORS.fly.radius + 1);
  for (const web of predators.spider.visits) {
    if (!seen(web)) continue;
    const order = cover(web.cell, PREDATORS.spider.feels);
    if (order.length > 0) return order;
  }
  // Prevention only with what is not needed for answers.
  if (essence < PRUDENT.spare) return [];
  const age = keenest(state, 'spider');
  if (age && age.attention >= PRUDENT.worried && predators.spider.visits.length === 0) return cover(age.place, PRUDENT.gapRadius + 1);
  return [];
};

const PRUDENT = { reaction: 20, stale: 60, spare: 85, worried: 0.9, nestGap: 6, gapRadius: 2 } as const;

export const PLAYERS = { none, random, prudent } as const satisfies Record<string, AutoPlayer>;
export type PlayerName = keyof typeof PLAYERS;
