import { SPEEDS, TIME } from '../sim/tuning.ts';

export type Speed = keyof typeof SPEEDS;

/** After a hiccup or a hidden tab the game resumes from where it was instead of racing to catch up. */
const MAX_ELAPSED_MS = 250;

/** Turns real time into simulation ticks at the chosen speed. */
export class Pacer {
  speed: Speed = 'normal';
  private owed = 0;

  ticksFor(elapsedMs: number): number {
    if (this.speed === 'paused') return 0;
    this.owed += (Math.min(elapsedMs, MAX_ELAPSED_MS) / 1000) * TIME.ticksPerSecond * SPEEDS[this.speed];
    const ticks = Math.floor(this.owed);
    this.owed -= ticks;
    return ticks;
  }
}
