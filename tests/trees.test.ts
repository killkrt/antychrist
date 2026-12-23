import { describe, expect, it } from 'vitest';
import { tell } from '../src/narrative/index.ts';
import { isDawnStart, momentAt } from '../src/sim/clock.ts';
import { fullLoads } from '../src/sim/food.ts';
import { advance, createGame, settle } from '../src/sim/game.ts';
import { gap } from '../src/sim/map.ts';
import type { TreeKind } from '../src/sim/map.ts';
import { FOOD } from '../src/sim/tuning.ts';
import { at, bareMap } from './bareGround.ts';

const YEAR_OF_DAWNS = 35;

/** What falls in a year from ten trees of one kind on bare ground, with nobody there to eat it. */
function year(kind: TreeKind) {
  const map = bareMap();
  map.trees = Array.from({ length: 10 }, (_, i) => ({ kind, x: 8 * i + 6, y: 10, radius: 2, roots: [], feet: [at(8 * i + 6, 14)] }));
  const state = settle(3, map);
  Object.assign(state.colony, { resting: 1, stores: 1000 });
  const fallen = new Map<number, { tick: number; cell: number; loads: number }>();
  for (let dawns = 0; dawns < YEAR_OF_DAWNS; ) {
    advance(state);
    if (!isDawnStart(state.tick)) continue;
    dawns++;
    for (const source of state.food) if (source.bornTick === state.tick) fallen.set(source.id, { tick: state.tick, cell: source.cell, loads: source.loads });
    // The ground is swept, so that there is always room for more.
    state.food = [];
  }
  return { state, fallen: [...fallen.values()] };
}

describe('the great trees (CONCEPT §4.2, §4.6)', () => {
  it.each(['pine', 'cherry', 'oak'] as const)('a %s lets its food fall at its feet, only in its own season', (kind) => {
    const { state, fallen } = year(kind);
    const { season, loads, dawnChance } = FOOD.trees[kind];
    // Ten trees for eleven or twelve dawns.
    expect(fallen.length).toBeGreaterThan(110 * dawnChance * 0.4);
    expect(fallen.length).toBeLessThan(120 * dawnChance * 1.8);
    for (const each of fallen) {
      expect(momentAt(each.tick).season).toBe(season);
      expect(each.loads).toBe(loads);
      expect(state.map.trees.some(({ feet }) => feet.includes(each.cell))).toBe(true);
    }
    const told = state.chronicle.filter((entry) => entry.kind === `${kind}Shed`);
    expect(told.map(({ tick, cell }) => ({ tick, cell }))).toEqual(fallen.map(({ tick, cell }) => ({ tick, cell })));
    for (const entry of told) expect(tell(entry)).toMatch(/^Da un/);
  });

  it('on a real map its food is within reach of the ants, and never two things in one place', () => {
    const found = new Set<TreeKind>();
    for (const seed of [1, 2]) {
      const state = createGame(seed);
      while (!state.outcome && state.tick < 26 * 600) {
        advance(state);
        expect(new Set(state.food.map(({ cell }) => cell)).size).toBe(state.food.length);
        for (const source of state.food) {
          expect(source.loads).toBeLessThanOrEqual(fullLoads(source));
          if (source.tree && source.found) found.add(source.tree);
        }
      }
      for (const [i, one] of state.food.entries()) for (const other of state.food.slice(i + 1)) expect(gap(state.map, one.cell, other.cell)).toBeGreaterThanOrEqual(5.9);
    }
    expect(found).toContain('pine');
    expect(found).toContain('cherry');
  });
});
