import { describe, expect, it } from 'vitest';
import { DAYS_PER_YEAR, momentAt, TICKS_PER_DAY, TICKS_PER_YEAR } from '../src/sim/clock.ts';
import { advance, createGame } from '../src/sim/game.ts';
import { act, ticksLeft } from '../src/sim/player.ts';
import { Pacer } from '../src/ui/pacer.ts';
import type { Speed } from '../src/ui/pacer.ts';

describe('the calendar (CONCEPT §4.1)', () => {
  it('has days of 600 ticks and a year of 36 days', () => {
    expect(TICKS_PER_DAY).toBe(600);
    expect(DAYS_PER_YEAR).toBe(36);
  });

  it.each([
    [0, 1, 'dawn', 'spring'],
    [59, 1, 'dawn', 'spring'],
    [60, 1, 'day', 'spring'],
    [360, 1, 'dusk', 'spring'],
    [420, 1, 'night', 'spring'],
    [599, 1, 'night', 'spring'],
    [600, 2, 'dawn', 'spring'],
    [12 * 600, 13, 'dawn', 'summer'],
    [24 * 600, 25, 'dawn', 'autumn'],
    [36 * 600 - 1, 36, 'night', 'autumn'],
  ] as const)('tick %i is day %i, %s, %s', (tick, day, phase, season) => {
    expect(momentAt(tick)).toMatchObject({ day, phase, season });
  });

  it('stops when the year is over', () => {
    const state = createGame(1);
    for (let i = 0; i < TICKS_PER_YEAR + 50; i++) advance(state);
    expect(state.tick).toBe(TICKS_PER_YEAR);
  });
});

describe('speeds (CONCEPT §4.1)', () => {
  /** Ticks in ten real seconds at 60 frames per second. */
  const ticksInTenSeconds = (speed: Speed) => {
    const pacer = new Pacer();
    pacer.speed = speed;
    let ticks = 0;
    for (let frame = 0; frame < 600; frame++) ticks += pacer.ticksFor(1000 / 60);
    return ticks;
  };

  it.each([
    ['paused', 0],
    ['normal', 100],
    ['fast', 300],
    ['fastest', 1000],
  ] as const)('%s runs %i ticks in ten seconds', (speed, expected) => {
    expect(Math.abs(ticksInTenSeconds(speed) - expected)).toBeLessThanOrEqual(1);
  });

  it('does not race ahead after the page was hidden', () => {
    expect(new Pacer().ticksFor(60_000)).toBeLessThan(5);
  });
});

describe('painted pheromones', () => {
  it('last as long as CONCEPT §5.2 says and can be erased', () => {
    const state = createGame(1);
    const cells = [state.map.nest];
    act(state, { type: 'alarm', cell: cells[0] });
    act(state, { type: 'paint', pheromone: 'recall', cells });
    for (let i = 0; i < 29; i++) advance(state);
    expect(ticksLeft(state, 'alarm', cells[0])).toBe(1);
    advance(state);
    expect(ticksLeft(state, 'alarm', cells[0])).toBe(0);
    expect(ticksLeft(state, 'recall', cells[0])).toBe(270);
    act(state, { type: 'erase', cells });
    expect(ticksLeft(state, 'recall', cells[0])).toBe(0);
  });

  it('refuse cells outside the map', () => {
    const state = createGame(1);
    expect(() => act(state, { type: 'erase', cells: [state.map.size ** 2] })).toThrow(/No cell/);
  });
});
