import { describe, expect, it } from 'vitest';
import { workersOf } from '../src/sim/colony.ts';
import type { FoodKind } from '../src/sim/food.ts';
import { advance, createGame, settle } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { gap, Terrain } from '../src/sim/map.ts';
import { layTrail, updateTrail } from '../src/sim/scents.ts';
import { FOOD, TRAIL } from '../src/sim/tuning.ts';
import { at, bareMap, putFood } from './bareGround.ts';

function run(state: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) advance(state);
}

describe('trail scent (CONCEPT §4.5)', () => {
  it('halves every 150 ticks and spreads a little', () => {
    const state = settle(1, bareMap());
    const cell = at(20, 20);
    layTrail(state.scents, cell, 8);
    const total = () => state.scents.trail.reduce((sum, scent) => sum + scent, 0);
    const start = total();
    for (let tick = 1; tick <= 150; tick++) updateTrail(state.map, state.scents, tick);
    expect(total() / start).toBeCloseTo(0.5, 1);
    expect(state.scents.trail[cell + 1]).toBeGreaterThan(0);
    expect(state.scents.trail[cell + 1]).toBeLessThan(state.scents.trail[cell] / 2);
  });

  it('never goes over its limit, and never onto obstacles', () => {
    const map = bareMap();
    map.terrain[at(21, 20)] = Terrain.stone;
    const state = settle(1, map);
    for (let tick = 1; tick <= 500; tick++) {
      layTrail(state.scents, at(20, 20), 1.2);
      updateTrail(map, state.scents, tick);
    }
    expect(Math.max(...state.scents.trail)).toBeLessThanOrEqual(TRAIL.max);
    expect(state.scents.trail[at(21, 20)]).toBe(0);
  });

  it('is laid only by loaded ants, more strongly from a rich source', () => {
    const laid = (kind: FoodKind | null) => {
      const state = settle(3, bareMap());
      if (kind) putFood(state, kind, at(58, 48));
      run(state, 300);
      return Math.max(...state.scents.trail);
    };
    expect(laid(null)).toBe(0);
    expect(laid('carcass')).toBeGreaterThan(laid('seeds'));
  });
});

describe('food (CONCEPT §4.6)', () => {
  /** A map where nobody goes out, so food is left to itself. */
  const untouched = () => {
    const state = settle(1, bareMap());
    state.colony.resting = 0;
    state.colony.extinctTick = 0;
    return state;
  };

  it('fruit rots in three days, seeds and carcasses wait', () => {
    const state = untouched();
    putFood(state, 'fruit', at(10, 10));
    putFood(state, 'seeds', at(20, 10));
    putFood(state, 'carcass', at(30, 10));
    run(state, 1799);
    expect(state.food.map((source) => source.kind)).toEqual(['fruit', 'seeds', 'carcass']);
    run(state, 3000);
    expect(state.food.map((source) => source.kind)).toEqual(['seeds', 'carcass']);
  });

  it('honeydew is lost after two days without a visit', () => {
    const state = untouched();
    putFood(state, 'honeydew', at(10, 10));
    run(state, 1199);
    expect(state.food).toHaveLength(1);
    run(state, 1);
    expect(state.food).toHaveLength(0);
  });

  it('honeydew that is visited lasts and gives a dozen loads a day', () => {
    const state = settle(2, bareMap());
    const source = putFood(state, 'honeydew', at(58, 48));
    run(state, 6000);
    expect(state.food).toContain(source);
    expect(state.colony.loadsCollected).toBeGreaterThan(60);
    expect(state.colony.loadsCollected).toBeLessThanOrEqual(12 + 6000 / FOOD.honeydew.refillTicks);
  });
});

describe('the nest (CONCEPT §4.3)', () => {
  it('without food eats its stores, stops raising brood and dies out', () => {
    const state = settle(1, bareMap());
    run(state, 600);
    expect(state.colony.stores).toBeLessThan(30);
    expect(workersOf(state)).toBe(40);
    run(state, 30 * 600);
    expect(state.colony.extinctTick).not.toBeNull();
    expect(workersOf(state)).toBe(0);
    expect(state.colony.brood).toEqual([]);
  });

  it('turns two units of stores into a worker three days later', () => {
    const state = settle(1, bareMap());
    state.colony.stores = 1000;
    run(state, 15);
    expect(state.colony.brood).toHaveLength(1);
    expect(state.colony.stores).toBeCloseTo(1000 - 2 - (15 * 8) / 600, 5);
    run(state, 1799);
    expect(workersOf(state)).toBe(40);
    run(state, 1);
    expect(workersOf(state)).toBe(41);
  });

  it('never goes over 400 workers', () => {
    const state = settle(1, bareMap());
    state.colony.stores = 100_000;
    state.colony.resting = 390;
    run(state, 5000);
    expect(workersOf(state)).toBe(400);
  });

  it('sends out more explorers when stores are low, and more workers when food comes in', () => {
    const out = (stores: number, food: boolean) => {
      const state = settle(1, bareMap());
      state.colony.stores = stores;
      if (food) putFood(state, 'carcass', at(58, 48), 100_000);
      run(state, 500);
      return state.ants.length;
    };
    expect(out(20, false)).toBeGreaterThan(out(200, false));
    expect(out(200, true)).toBeGreaterThan(out(200, false));
  });
});

it('an ant that gives up on the entrance just goes in', () => {
  const state = settle(1, bareMap());
  run(state, 20);
  const ant = state.ants[0];
  Object.assign(ant, { from: at(49, 48), cell: state.map.nest, cost: 10, left: 1, age: 5000, goal: 'search', load: null });
  advance(state);
  expect(state.ants).not.toContain(ant);
});

it('the first food includes a source close to the nest', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { map, food } = createGame(seed);
    expect(Math.min(...food.map((source) => gap(map, source.cell, map.nest)))).toBeLessThan(17);
  }
});
