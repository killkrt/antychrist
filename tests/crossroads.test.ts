import { describe, expect, it } from 'vitest';
import { advance, settle } from '../src/sim/game.ts';
import { Terrain, walkFrom } from '../src/sim/map.ts';
import { createRng, intBetween } from '../src/sim/rng.ts';
import { ANT } from '../src/sim/tuning.ts';
import { at, bareMap, putFood, SIZE } from './bareGround.ts';

const WALL = 60;
const FOOD = at(72, 48);

/** A wall between nest and food with two gaps, one on each side, at different distances. */
function crossroads(seed: number) {
  const rng = createRng(seed, 77);
  const map = bareMap();
  const side = intBetween(rng, [0, 1]) * 2 - 1;
  const shortY = 48 + side * intBetween(rng, [2, 8]);
  const longY = 48 - side * intBetween(rng, [12, 20]);
  for (let y = 0; y < SIZE; y++) {
    if (Math.abs(y - shortY) > 1 && Math.abs(y - longY) > 1) map.terrain[at(WALL, y)] = Terrain.stone;
  }
  const length = (gapY: number) =>
    walkFrom(map, map.nest, (cell) => cell % SIZE !== WALL || Math.abs(Math.floor(cell / SIZE) - gapY) <= 1).cost[FOOD];
  return { map, shortY, longY, ratio: length(longY) / length(shortY) };
}

describe('two ways to the same food', () => {
  const seeds = Array.from({ length: 50 }, (_, i) => i + 1);
  const shorterWon = new Map<number, boolean>();

  it.each(seeds)('case %i: a trail forms', (seed) => {
    const { map, shortY, longY, ratio } = crossroads(seed);
    expect(ratio).toBeGreaterThan(1.05);
    const state = settle(seed, map);
    putFood(state, 'carcass', FOOD, 100_000);
    // An established colony: the question is which way it takes, not whether it survives on bare ground.
    state.colony.resting = 100;
    state.colony.stores = 200;
    while (state.colony.loadsCollected === 0 && state.tick < 6000) advance(state);
    let short = 0;
    let long = 0;
    // Four days from the first load brought home.
    for (const end = state.tick + 2400; state.tick < end; ) {
      advance(state);
      for (const ant of state.ants) {
        const justStepped = ant.left > ant.cost - ANT.pace;
        if (ant.cell % SIZE !== WALL || !justStepped) continue;
        const y = Math.floor(ant.cell / SIZE);
        if (Math.abs(y - shortY) <= 1) short++;
        else if (Math.abs(y - longY) <= 1) long++;
      }
    }
    expect(short + long).toBeGreaterThan(100);
    shorterWon.set(seed, short > long);
  });

  it('the shorter way carries most of the traffic in at least 80% of cases', () => {
    expect(shorterWon.size).toBe(seeds.length);
    expect([...shorterWon.values()].filter(Boolean).length).toBeGreaterThanOrEqual(seeds.length * 0.8);
  });
});
