import { describe, expect, it } from 'vitest';
import { advance, createGame, settle } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { cellsWithin, forEachStep, gap, isOpen, weighedCosts, yOf } from '../src/sim/map.ts';
import { act } from '../src/sim/player.ts';
import { ANT, PHEROMONE } from '../src/sim/tuning.ts';
import { at, bareMap, putFood, SIZE } from './bareGround.ts';
import { run } from './helpers.ts';

/** The closing criteria of M3, each on many colonies. */
const seeds = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

/** A colony of a hundred, busy with a source that never ends. */
function atWork(state: GameState, food: number): GameState {
  state.food = [];
  putFood(state, 'carcass', food, 100_000);
  state.colony.resting = 100;
  state.colony.stores = 200;
  while (state.colony.loadsCollected < 30 && state.tick < 6000) advance(state);
  run(state, 300);
  return state;
}

const justStepped = (ant: GameState['ants'][number]) => ant.left > ant.cost - ANT.pace;

describe('Recall moves a trail under cover within half a day', () => {
  /** On a real map, the source whose direct way is the most exposed compared with the sheltered one. */
  function exposedSource({ map }: GameState) {
    const cells = map.terrain.length;
    const direct = weighedCosts(map, map.nest, new Float32Array(cells).fill(1));
    const sheltered = weighedCosts(map, map.nest, Float32Array.from({ length: cells }, (_, cell) => (isOpen(map, cell) ? 6 : 1)));
    const way = (costs: Int32Array, food: number) => {
      const passed = [food];
      while (passed[0] !== map.nest) {
        let best = passed[0];
        forEachStep(map, passed[0], (next) => {
          if (costs[next] < costs[best]) best = next;
        });
        passed.unshift(best);
      }
      return passed;
    };
    const open = (passed: number[]) => passed.filter((cell) => isOpen(map, cell)).length;
    return map.foodSites
      .map(({ cell }) => ({ cell, direct: way(direct, cell), shelter: way(sheltered, cell) }))
      .filter((site) => site.direct.length < 45)
      .map((site) => ({ ...site, saved: open(site.direct) - open(site.shelter) }))
      .sort((a, b) => b.saved - a.saved)[0];
  }

  /** Shares of the steps taken in the open, over a while: by loaded ants, and by those following the scents out. */
  function exposure(state: GameState, food: number, ticks: number) {
    const steps = { loaded: 0, loadedOpen: 0, out: 0, outOpen: 0 };
    for (let i = 0; i < ticks; i++) {
      advance(state);
      for (const ant of state.ants) {
        if (!justStepped(ant) || gap(state.map, ant.cell, state.map.nest) < 5 || gap(state.map, ant.cell, food) < 4) continue;
        const open = Number(isOpen(state.map, ant.cell));
        if (ant.load) {
          steps.loaded++;
          steps.loadedOpen += open;
        } else if (ant.goal === 'search' && !ant.scout) {
          steps.out++;
          steps.outOpen += open;
        }
      }
    }
    return { loaded: steps.loadedOpen / steps.loaded, out: steps.outOpen / steps.out };
  }

  const colonies = seeds(14).map((seed) => {
    const state = createGame(seed);
    const { cell, shelter } = exposedSource(state);
    atWork(state, cell);
    const before = exposure(state, cell, 150);
    state.essence = 100;
    act(state, { type: 'paint', pheromone: 'recall', cells: shelter });
    run(state, 150);
    return { seed, before, after: exposure(state, cell, 150) };
  });
  // Where the ants already keep under cover by themselves there is nothing to move.
  const measured = colonies.filter(({ before }) => before.loaded > 0.2);
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

  it.each(measured)('ants with a load keep under cover (map $seed)', ({ before, after }) => {
    expect(after.loaded).toBeLessThan(before.loaded / 2);
  });

  it('on enough maps to say so', () => {
    expect(measured.length).toBeGreaterThanOrEqual(10);
  });

  it('and so do most of those that go out for more', () => {
    expect(mean(measured.map(({ after }) => after.out))).toBeLessThan(mean(measured.map(({ before }) => before.out)) / 2);
  });
});

it('Recall leads explorers to food they have not found yet', () => {
  const ticksToFind = (seed: number, painted: boolean) => {
    const state = settle(seed, bareMap());
    run(state, 100);
    const food = putFood(state, 'fruit', at(78, 48));
    const cells = Array.from({ length: 26 }, (_, i) => at(49 + i, 48));
    if (painted) act(state, { type: 'paint', pheromone: 'recall', cells });
    const start = state.tick;
    while (food.lastVisitTick === food.bornTick && state.tick < start + 1500) advance(state);
    return state.tick - start;
  };
  const median = (painted: boolean) => seeds(30).map((seed) => ticksToFind(seed, painted)).sort((a, b) => a - b)[15];
  expect(median(true)).toBeLessThan(median(false) / 2);
});

it.each(seeds(20))('Repulsion splits one flow into two (case %i)', (seed) => {
  const state = atWork(settle(seed, bareMap()), at(72, 48));
  const radius = 2;
  state.essence = 100;
  act(state, { type: 'paint', pheromone: 'repulsion', cells: cellsWithin(state.map, at(60, 48), radius) });
  run(state, 100);
  const passed = { above: 0, below: 0, through: 0 };
  for (let i = 0; i < 400; i++) {
    advance(state);
    for (const ant of state.ants) {
      if (!justStepped(ant) || ant.cell % SIZE !== 60) continue;
      const side = yOf(state.map, ant.cell) - 48;
      if (Math.abs(side) > 12) continue;
      passed[side < -radius ? 'above' : side > radius ? 'below' : 'through']++;
    }
  }
  const all = passed.above + passed.below + passed.through;
  expect(all).toBeGreaterThan(100);
  expect(Math.min(passed.above, passed.below) / all, 'share of the weaker side').toBeGreaterThan(0.25);
  expect(passed.through / all, 'share that still goes through').toBeLessThan(0.05);
});

describe('Alarm', () => {
  const crowd = (state: GameState, cell: number) => state.ants.filter((ant) => gap(state.map, ant.cell, cell) <= PHEROMONE.alarmRadius);

  it.each(seeds(20))('empties an area in under 20 steps, loads left behind (map %i)', (seed) => {
    const state = createGame(seed);
    atWork(state, state.food[0].cell);
    const busiest = Array.from(state.map.terrain.keys())
      .filter((cell) => gap(state.map, cell, state.map.nest) > 6)
      .reduce((best, cell) => (crowd(state, cell).length > crowd(state, best).length ? cell : best));
    const caught = crowd(state, busiest);
    expect(caught.length).toBeGreaterThan(3);
    state.essence = 100;
    act(state, { type: 'alarm', cell: busiest });
    let ticks = 0;
    do {
      advance(state);
      ticks++;
      if (ticks === 1) expect(caught.every((ant) => ant.goal === 'flee' && ant.load === null)).toBe(true);
    } while (crowd(state, busiest).length > 0 && ticks < 30);
    expect(ticks).toBeLessThan(20);
    run(state, 400);
    expect(state.ants.some((ant) => caught.includes(ant)), 'everyone who fled is home').toBe(false);
  });

  it('on the entrance keeps the others inside', () => {
    const state = atWork(settle(1, bareMap()), at(60, 48));
    act(state, { type: 'alarm', cell: state.map.nest });
    const last = state.nextAntId;
    run(state, 29);
    expect(state.nextAntId).toBe(last);
    run(state, 30);
    expect(state.nextAntId).toBeGreaterThan(last);
  });
});

it('Repulsion all around the nest slows the ants but never locks them out', () => {
  const state = atWork(settle(2, bareMap()), at(64, 48));
  state.essence = 100;
  const ring = cellsWithin(state.map, state.map.nest, 5).filter((cell) => gap(state.map, cell, state.map.nest) > 3.5);
  act(state, { type: 'paint', pheromone: 'repulsion', cells: ring });
  const before = state.colony.loadsCollected;
  run(state, 500);
  expect(state.colony.loadsCollected).toBeGreaterThan(before);
});
