import { describe, expect, it } from 'vitest';
import { advance, settle } from '../src/sim/game.ts';
import { cellsWithin, Terrain } from '../src/sim/map.ts';
import { act, strengthOf, ticksLeft } from '../src/sim/player.ts';
import { layTrail } from '../src/sim/scents.ts';
import { ageAt, densityByZone, intensityAt } from '../src/sim/trace.ts';
import { TRACE } from '../src/sim/tuning.ts';
import { at, bareMap } from './bareGround.ts';
import { run } from './helpers.ts';

const HERE = at(20, 20);
const row = (length: number) => Array.from({ length }, (_, i) => at(i, 5));

describe('Essence (CONCEPT §5.1)', () => {
  it('pays for each cell, and paints only as far as it goes', () => {
    const state = settle(1, bareMap());
    act(state, { type: 'paint', pheromone: 'recall', cells: row(60) });
    expect(state.essence).toBe(40);
    act(state, { type: 'paint', pheromone: 'repulsion', cells: row(90).slice(0, 60).map((cell) => cell + 960) });
    expect(state.essence).toBe(0);
    expect(state.actions.map((action) => (action.type === 'paint' ? action.cells.length : 0))).toEqual([60, 40]);
    expect(act(state, { type: 'paint', pheromone: 'recall', cells: [HERE] })).toBe(false);
    expect(state.actions).toHaveLength(2);
  });

  it('comes back in a day, and never goes over its limit', () => {
    const state = settle(1, bareMap());
    act(state, { type: 'paint', pheromone: 'recall', cells: row(90) });
    run(state, 300);
    expect(state.essence).toBeCloseTo(60, 5);
    run(state, 600);
    expect(state.essence).toBe(100);
  });

  it('is not spent on obstacles or on fresh paint, and only in part on fading paint', () => {
    const map = bareMap();
    map.terrain[HERE] = Terrain.stone;
    const state = settle(1, map);
    expect(act(state, { type: 'paint', pheromone: 'recall', cells: [HERE] })).toBe(false);
    act(state, { type: 'paint', pheromone: 'recall', cells: row(50) });
    expect(act(state, { type: 'paint', pheromone: 'recall', cells: row(50) })).toBe(false);
    run(state, 150);
    const before = state.essence;
    act(state, { type: 'paint', pheromone: 'recall', cells: row(50) });
    expect(before - state.essence).toBeCloseTo(25, 5);
  });

  it('an Alarm costs 20, or does not go off', () => {
    const state = settle(1, bareMap());
    for (let i = 0; i < 5; i++) expect(act(state, { type: 'alarm', cell: at(10 + i * 10, 80) })).toBe(true);
    expect(act(state, { type: 'alarm', cell: HERE })).toBe(false);
    expect(ticksLeft(state, 'alarm', HERE)).toBe(0);
  });
});

describe('scents on the ground (CONCEPT §5.2)', () => {
  it('fade, and are gone after 300, 600 and 30 ticks', () => {
    const state = settle(1, bareMap());
    act(state, { type: 'paint', pheromone: 'recall', cells: [at(1, 1)] });
    act(state, { type: 'paint', pheromone: 'repulsion', cells: [at(2, 1)] });
    act(state, { type: 'alarm', cell: HERE });
    const seen = () => [strengthOf(state, 'recall', at(1, 1)), strengthOf(state, 'repulsion', at(2, 1)), strengthOf(state, 'alarm', HERE)];
    expect(seen()).toEqual([1, 1, 1]);
    run(state, 29);
    expect(seen().every((strength) => strength > 0 && strength < 1)).toBe(true);
    run(state, 1);
    expect(seen()[2]).toBe(0);
    run(state, 270);
    expect(seen()[0]).toBe(0);
    expect(seen()[1]).toBeGreaterThan(0);
    run(state, 300);
    expect(seen()).toEqual([0, 0, 0]);
  });

  it('can be erased for free, one replaces the other, and trail is left alone', () => {
    const state = settle(1, bareMap());
    layTrail(state.scents, HERE, 5);
    act(state, { type: 'paint', pheromone: 'recall', cells: [HERE] });
    act(state, { type: 'paint', pheromone: 'repulsion', cells: [HERE] });
    expect(ticksLeft(state, 'recall', HERE)).toBe(0);
    expect(ticksLeft(state, 'repulsion', HERE)).toBe(600);
    const before = state.essence;
    expect(act(state, { type: 'erase', cells: [HERE] })).toBe(true);
    expect(ticksLeft(state, 'repulsion', HERE)).toBe(0);
    expect(state.essence).toBe(before);
    expect(state.scents.trail[HERE]).toBe(5);
    expect(act(state, { type: 'erase', cells: [HERE] })).toBe(false);
  });

  it('once gone, leave the ways home as they were', () => {
    const state = settle(1, bareMap());
    act(state, { type: 'paint', pheromone: 'recall', cells: row(40) });
    act(state, { type: 'alarm', cell: at(48, 60) });
    run(state, 2);
    expect(state.influence.wayHome).not.toEqual(state.scents.home);
    run(state, 340);
    expect(state.influence.wayHome).toEqual(state.scents.home);
    expect(state.influence.refreshTick).toBe(-1);
  });
});

describe('the three measures of the trail (CONCEPT §4.5)', () => {
  it('density counts the ants in the open, zone by zone', () => {
    const map = bareMap();
    for (const cell of cellsWithin(map, map.nest, 60)) if (cell % 96 < 48) map.cover[cell] = 0.9;
    const state = settle(1, map);
    run(state, 200);
    const inOpen = state.ants.filter((ant) => ant.cell % 96 >= 48).length;
    expect(inOpen).toBeGreaterThan(0);
    expect(inOpen).toBeLessThan(state.ants.length);
    expect(densityByZone(state).reduce((sum, ants) => sum + ants, 0)).toBe(inOpen);
  });

  it('age counts the days a trail has lasted, and starts again after a break', () => {
    const state = settle(1, bareMap());
    state.colony.resting = 0;
    state.colony.extinctTick = 0;
    for (let i = 0; i < 1200; i++) {
      if (i % 50 === 0) layTrail(state.scents, HERE, 3);
      advance(state);
    }
    expect(ageAt(state, HERE)).toBeCloseTo(2, 1);
    run(state, 900);
    expect(ageAt(state, HERE)).toBe(0);
    layTrail(state.scents, HERE, 3);
    run(state, 60);
    expect(ageAt(state, HERE)).toBeLessThan(0.2);
  });

  it('intensity adds up trail, Recall and Alarm, and Repulsion covers it', () => {
    const state = settle(1, bareMap());
    layTrail(state.scents, HERE, 5);
    expect(intensityAt(state, HERE)).toBe(5);
    act(state, { type: 'paint', pheromone: 'recall', cells: [HERE] });
    expect(intensityAt(state, HERE)).toBe(5 + TRACE.recallAsTrail);
    act(state, { type: 'alarm', cell: HERE });
    expect(intensityAt(state, HERE)).toBeGreaterThan(TRACE.thresholds.intensity * 3);
    act(state, { type: 'erase', cells: [HERE] });
    act(state, { type: 'paint', pheromone: 'repulsion', cells: [HERE] });
    expect(intensityAt(state, HERE)).toBe(0);
    expect(ageAt(state, HERE)).toBe(0);
  });
});
