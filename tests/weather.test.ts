import { describe, expect, it } from 'vitest';
import { momentAt, TICKS_PER_DAY, TICKS_PER_YEAR } from '../src/sim/clock.ts';
import { workersOf } from '../src/sim/colony.ts';
import { settle } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { cellsWithin } from '../src/sim/map.ts';
import { act, ticksLeft } from '../src/sim/player.ts';
import { WEATHER } from '../src/sim/tuning.ts';
import { createWeather, isFlooded, isRaining, isScorching, runWeather } from '../src/sim/weather.ts';
import type { DayWeather } from '../src/sim/weather.ts';
import { at, bareMap, putFood } from './bareGround.ts';
import { run } from './helpers.ts';

/** The weather of a whole year, day by day, with nothing else going on. */
function year(seed: number): { state: GameState; days: DayWeather[]; announced: DayWeather[] } {
  const state = settle(seed, bareMap());
  const days: DayWeather[] = [];
  const announced: DayWeather[] = [];
  for (state.tick = 1; state.tick < TICKS_PER_YEAR; state.tick++) {
    runWeather(state);
    if (state.tick % TICKS_PER_DAY !== 0) continue;
    days.push({ ...state.weather.today });
    announced.push({ ...state.weather.tomorrow });
  }
  return { state, days, announced };
}

/** A colony on bare ground at a given tick, under the sky one asks for. */
function under(sky: DayWeather, tick: number): GameState {
  const state = settle(1, bareMap());
  state.tick = tick;
  state.weather.today = sky;
  return state;
}

describe('the weather (CONCEPT §4.7)', () => {
  it('is told the day before, and never changes its mind', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { state, days, announced } = year(seed);
      expect(days.slice(1)).toEqual(announced.slice(0, -1));
      const told = state.chronicle.filter(({ kind }) => kind === 'rainComing').map(({ tick }) => momentAt(tick).day);
      const fell = state.chronicle.filter(({ kind }) => kind === 'rainStarted').map(({ tick }) => momentAt(tick).day);
      expect(fell).toEqual(told.map((day) => day + 1));
    }
  });

  it('rains most in autumn; heat is for summer only', () => {
    const rainy = { spring: 0, summer: 0, autumn: 0 };
    for (let seed = 1; seed <= 60; seed++) {
      year(seed).days.forEach(({ sky }, i) => {
        const { season } = momentAt((i + 1) * TICKS_PER_DAY);
        if (sky === 'rain') rainy[season]++;
        if (sky === 'heat') expect(season).toBe('summer');
      });
    }
    expect(rainy.autumn).toBeGreaterThan(rainy.spring);
    expect(rainy.spring).toBeGreaterThan(rainy.summer);
    expect(rainy.summer).toBeGreaterThan(0);
  });

  it('is the same on the same map, whatever the colony does', () => {
    const idle = settle(3, bareMap());
    const busy = settle(3, bareMap());
    putFood(busy, 'carcass', at(58, 48), 1000);
    run(idle, 10 * TICKS_PER_DAY);
    run(busy, 10 * TICKS_PER_DAY);
    expect(busy.weather).toEqual(idle.weather);
    expect(idle.weather).not.toEqual(createWeather(3));
  });
});

describe('rain', () => {
  const rain = (tick: number): DayWeather => ({ sky: 'rain', rainFrom: tick + 1, rainUntil: tick + 1 + 150 });

  it('sends everybody home and lets nobody out', () => {
    const tick = 5 * TICKS_PER_DAY + 100;
    const state = under({ sky: 'clear', rainFrom: 0, rainUntil: 0 }, tick - 100);
    run(state, 100);
    expect(state.ants.length).toBeGreaterThan(3);
    state.weather.today = rain(state.tick);
    run(state, 149);
    expect(isRaining(state)).toBe(true);
    expect(state.ants).toHaveLength(0);
    run(state, 100);
    expect(state.ants.length).toBeGreaterThan(0);
  });

  it('washes trails and the player’s scents from open ground, not from under cover', () => {
    const state = under(rain(5 * TICKS_PER_DAY + 100), 5 * TICKS_PER_DAY + 100);
    state.colony.resting = 0;
    const [open, covered] = [at(10, 10), at(30, 10)];
    for (const cell of cellsWithin(state.map, covered, 4)) state.map.cover[cell] = 0.9;
    state.scents.trail[open] = state.scents.trail[covered] = 8;
    act(state, { type: 'paint', pheromone: 'repulsion', cells: [open, covered] });
    state.colony.extinctTick = 0;
    run(state, 60);
    expect(state.scents.trail[open]).toBeLessThan(state.scents.trail[covered] / 3);
    expect(ticksLeft(state, 'repulsion', open)).toBeLessThan(ticksLeft(state, 'repulsion', covered) / 2);
  });

  it('puts low ground under water for a day, and food there out of reach', () => {
    const state = under(rain(5 * TICKS_PER_DAY + 100), 5 * TICKS_PER_DAY + 100);
    const low = at(58, 48);
    for (const cell of cellsWithin(state.map, low, 5)) state.map.elevation[cell] = 0;
    const { cell } = putFood(state, 'seeds', low);
    run(state, WEATHER.floodAfter);
    expect(isFlooded(state, cell)).toBe(false);
    run(state, 1);
    expect(isFlooded(state, cell)).toBe(true);
    expect(isFlooded(state, at(20, 20)), 'higher ground stays dry').toBe(false);
    run(state, WEATHER.floodTicks - 1);
    expect(state.colony.loadsCollected).toBe(0);
    run(state, 1);
    expect(isFlooded(state, cell)).toBe(false);
    run(state, 500);
    expect(state.colony.loadsCollected).toBeGreaterThan(0);
  });
});

describe('heat', () => {
  const HOT: DayWeather = { sky: 'heat', rainFrom: 0, rainUntil: 0 };
  /** Just before the worst hours of a summer day. */
  const NOON = 13 * TICKS_PER_DAY + 60 + Math.round(360 * WEATHER.scorching[0]) - 1;

  it('is for the middle of the day', () => {
    const state = under(HOT, NOON);
    expect(isScorching(state)).toBe(false);
    state.tick++;
    expect(isScorching(state)).toBe(true);
    state.tick += 360 * (WEATHER.scorching[1] - WEATHER.scorching[0]);
    expect(isScorching(state)).toBe(false);
  });

  it('kills an ant that stays in the open, not one in the shade', () => {
    for (const cover of [0, 0.9]) {
      const state = under(HOT, NOON);
      state.map.cover.fill(cover);
      run(state, 170);
      // They would come home by themselves; these are kept outside.
      const before = state.colony.losses.heat;
      for (const ant of state.ants) ant.sun = cover ? ant.sun : WEATHER.deadlySun - 1;
      const outside = state.ants.length;
      const workers = workersOf(state);
      expect(outside).toBeGreaterThan(0);
      run(state, 1);
      if (cover) {
        expect(state.colony.losses.heat).toBe(0);
        expect(state.ants.every(({ sun }) => sun === 0)).toBe(true);
      } else {
        expect(state.colony.losses.heat).toBeGreaterThan(before);
        expect(workersOf(state)).toBe(workers - state.colony.losses.heat);
        expect(state.chronicle.at(-1)).toMatchObject({ kind: 'sunstroke', count: state.colony.losses.heat });
      }
    }
  });

  it('dries trails faster in the open', () => {
    const left = (sky: DayWeather) => {
      const state = under(sky, NOON);
      state.colony.resting = 0;
      state.colony.extinctTick = 0;
      state.scents.trail[at(10, 10)] = 8;
      run(state, 100);
      return state.scents.trail[at(10, 10)];
    };
    expect(left(HOT)).toBeLessThan(left({ ...HOT, sky: 'clear' }) * 0.75);
  });
});
