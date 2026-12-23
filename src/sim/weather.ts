import { record } from './chronicle.ts';
import { DAYS_PER_YEAR, isDawnStart, momentAt, phaseSpan, TICKS_PER_DAY } from './clock.ts';
import type { GameState } from './game.ts';
import { isOpen } from './map.ts';
import type { GameMap } from './map.ts';
import { createRng, intBetween, nextFloat } from './rng.ts';
import type { Rng } from './rng.ts';
import { MAP, WEATHER } from './tuning.ts';

export type Sky = 'clear' | 'heat' | 'rain';

/** The weather of one day. Rain falls from one tick to another; both are 0 on a dry day. */
export interface DayWeather {
  sky: Sky;
  rainFrom: number;
  rainUntil: number;
}

export interface Weather {
  /** Kept apart, so that a map always has the same weather whatever the colony does. */
  rng: Rng;
  today: DayWeather;
  /** Known a day ahead (§4.7). */
  tomorrow: DayWeather;
  /** Low ground is under water from one tick to the other. */
  floodFrom: number;
  floodUntil: number;
}

const WEATHER_STREAM = 4;
const DRY: DayWeather = { sky: 'clear', rainFrom: 0, rainUntil: 0 };

export function createWeather(seed: number): Weather {
  return { rng: createRng(seed, WEATHER_STREAM), today: { ...DRY }, tomorrow: { ...DRY }, floodFrom: 0, floodUntil: 0 };
}

export function runWeather(state: GameState): void {
  const { weather, tick } = state;
  if (isDawnStart(tick)) {
    weather.today = weather.tomorrow;
    weather.tomorrow = drawDay(weather.rng, momentAt(tick).day + 1);
    if (weather.tomorrow.sky === 'rain') record(state, 'rainComing');
    if (weather.today.sky === 'heat' && state.chronicle.every(({ kind }) => kind !== 'heatArrived')) record(state, 'heatArrived');
  }
  if (weather.today.sky === 'rain' && tick === weather.today.rainFrom) {
    weather.floodFrom = tick + WEATHER.floodAfter;
    weather.floodUntil = weather.floodFrom + WEATHER.floodTicks;
    record(state, 'rainStarted');
  }
  // The ways home change with the water.
  if (tick === weather.floodFrom || tick === weather.floodUntil) state.influence.refreshTick = tick;
}

function drawDay(rng: Rng, day: number): DayWeather {
  // Drawn in full every time, so that one day never shifts the chances of the next.
  const roll = nextFloat(rng);
  const start = nextFloat(rng);
  const lasts = intBetween(rng, WEATHER.rainTicks);
  if (day > DAYS_PER_YEAR || day < WEATHER.firstRainDay) return { ...DRY };
  const dawn = (day - 1) * TICKS_PER_DAY;
  const { season } = momentAt(dawn);
  if (roll < WEATHER.rainChance[season]) {
    const [from, until] = WEATHER.rainStarts;
    const rainFrom = dawn + Math.floor(from + start * (until - from));
    return { sky: 'rain', rainFrom, rainUntil: rainFrom + lasts };
  }
  return { ...DRY, sky: season === 'summer' ? 'heat' : 'clear' };
}

export function isRaining({ weather: { today }, tick }: GameState): boolean {
  return tick >= today.rainFrom && tick < today.rainUntil;
}

/** The central hours of a hot day. */
export function isScorching({ weather, tick }: GameState): boolean {
  if (weather.today.sky !== 'heat') return false;
  const [from, until] = scorchingHours(tick);
  return tick >= from && tick < until;
}

/** When, on the day of a tick, the sun would be at its worst. */
export function scorchingHours(tick: number): [number, number] {
  const dawn = tick - (tick % TICKS_PER_DAY);
  const { from, until } = phaseSpan(momentAt(tick).season, 'day');
  const at = (share: number) => dawn + Math.round(from + (until - from) * share);
  return [at(WEATHER.scorching[0]), at(WEATHER.scorching[1])];
}

export function isFloodTime({ weather, tick }: GameState): boolean {
  return tick >= weather.floodFrom && tick < weather.floodUntil;
}

/** Under water right now: only the low ground. */
export function isFlooded(state: GameState, cell: number): boolean {
  return state.map.elevation[cell] === 0 && isFloodTime(state);
}

/** How much rain reaches a cell, 0–1: none where it is well covered. */
export function rainOn(map: GameMap, cell: number): number {
  return Math.max(0, 1 - map.cover[cell] / MAP.shelteredCover);
}

/** An ant here is in the full sun. */
export function isSunny(state: GameState, cell: number): boolean {
  return isOpen(state.map, cell) && isScorching(state);
}
