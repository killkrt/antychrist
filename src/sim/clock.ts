import { TIME } from './tuning.ts';

export type Season = keyof typeof TIME.phaseTicks;
export type Phase = keyof (typeof TIME.phaseTicks)[Season];

export const SEASONS = Object.keys(TIME.phaseTicks) as readonly Season[];
/** The phases of a day in each season, with the ticks after dawn at which they begin and end. */
const SPANS = Object.fromEntries(
  SEASONS.map((season) => {
    let from = 0;
    return [season, Object.entries(TIME.phaseTicks[season]).map(([phase, ticks]) => ({ phase: phase as Phase, from, until: (from += ticks) }))];
  }),
) as Record<Season, { phase: Phase; from: number; until: number }[]>;

export const TICKS_PER_DAY = 600;
for (const spans of Object.values(SPANS)) if (spans.at(-1)!.until !== TICKS_PER_DAY) throw new Error('Every day must have 600 ticks');
export const DAYS_PER_YEAR = SEASONS.length * TIME.daysPerSeason;
export const TICKS_PER_YEAR = DAYS_PER_YEAR * TICKS_PER_DAY;

export function phaseSpan(season: Season, phase: Phase): { from: number; until: number } {
  return SPANS[season].find((span) => span.phase === phase)!;
}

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
  const time = tick % TICKS_PER_DAY;
  for (const { phase, from, until } of SPANS[season]) {
    if (time < until) return { day: dayIndex + 1, phase, season, phaseProgress: (time - from) / (until - from) };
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
