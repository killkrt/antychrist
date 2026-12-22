import { TIME } from './tuning.ts';

export type Phase = keyof typeof TIME.phaseTicks;
export type Season = 'spring' | 'summer' | 'autumn';

const PHASES = Object.entries(TIME.phaseTicks) as [Phase, number][];
const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn'];

export const TICKS_PER_DAY = PHASES.reduce((sum, [, ticks]) => sum + ticks, 0);
export const DAYS_PER_YEAR = SEASONS.length * TIME.daysPerSeason;
export const TICKS_PER_YEAR = DAYS_PER_YEAR * TICKS_PER_DAY;

export interface Moment {
  /** Counted from 1. */
  day: number;
  phase: Phase;
  season: Season;
  /** How far the phase has gone, in [0, 1). */
  phaseProgress: number;
}

export function momentAt(tick: number): Moment {
  const dayIndex = Math.floor(tick / TICKS_PER_DAY);
  const season = SEASONS[Math.min(Math.floor(dayIndex / TIME.daysPerSeason), SEASONS.length - 1)];
  let left = tick % TICKS_PER_DAY;
  for (const [phase, ticks] of PHASES) {
    if (left < ticks) return { day: dayIndex + 1, phase, season, phaseProgress: left / ticks };
    left -= ticks;
  }
  throw new Error(`No phase at tick ${tick}`);
}

export function isDawnStart(tick: number): boolean {
  return tick % TICKS_PER_DAY === 0;
}

/** True once the last day of autumn has ended. */
export function isYearOver(tick: number): boolean {
  return tick >= TICKS_PER_YEAR;
}
