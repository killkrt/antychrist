import type { Phase, Season } from '../clock.ts';
import type { FoodKind } from '../food.ts';
import type { GameState } from '../game.ts';
import type { GameMap } from '../map.ts';
import type { Measure } from '../trace.ts';

export type PredatorKind = 'bird' | 'spider' | 'fly';

/** What brought a predator to a place, as it was when the predator made up its mind (§5.3, "Why?"). */
export interface Cause {
  measure: Measure;
  cell: number;
  value: number;
  threshold: number;
  /** Tick from which the place has held the predator's attention. */
  since: number;
  /** What the ants were carrying there; null when there was no telling. */
  food: FoodKind | null;
  /** It had eaten around here not long before. */
  remembered: boolean;
  /** How much of the value comes from the player's own scents. */
  fromPlayer: number;
}

/** A predator that has come: first it gives its signal, then it acts. */
export interface Visit {
  id: number;
  cell: number;
  stage: 'signal' | 'action';
  /** When it showed up, and when it began to act. */
  tick: number;
  actedTick: number | null;
  cause: Cause;
  /** The entry of the chronicle that tells of it. */
  entry: number;
  prey: number;
  /** Last time there was still something here worth staying for. */
  lastWorthTick: number;
  /** It takes nothing more before this tick. */
  readyTick: number;
  /** Only for the web: the ants in it, by id, how many have come in since the last catch, and those it holds. */
  inside: number[];
  passes: number;
  held: Hold[];
}

/** An ant stuck in a web: it frees itself at that tick, or, if it is the one caught, it dies. */
export interface Hold {
  ant: number;
  untilTick: number;
  caught: boolean;
}

/** What one kind of predator has in mind. All of it is plain data and is saved with the game. */
export interface Mind {
  /** How much each place has caught its eye: 0 not at all, 1 enough to come. */
  attention: Float32Array;
  /** Tick from which each place has had some attention; -1 where it has none. */
  since: Int32Array;
  visits: Visit[];
  /** Places where it has eaten: it comes back to them more easily for a while. */
  memory: { cell: number; untilTick: number }[];
  /** It starts nothing new before this tick. */
  restUntil: number;
}

/** The numbers every predator has, in `PREDATORS` (tuning.ts). */
export interface Habits {
  seasons: readonly Season[];
  /** It never shows up before this day. */
  fromDay: number;
  /** When it looks around, and when it can come. */
  looks: readonly Phase[];
  comes: readonly Phase[];
  /** It looks once every so many ticks. */
  everyTicks: number;
  /** Ticks at the threshold before it comes, and ticks to forget a place that no longer deserves it. */
  noticeTicks: number;
  forgetTicks: number;
  signalTicks: number;
  restTicks: number;
  atOnce: number;
  memoryTicks: number;
  memoryReach: number;
}

/**
 * The one shape of all predators (§6.1). `runPredators` takes each through the same five steps:
 * sense, attention, signal, action, memory. A predator only says what is its own.
 */
export interface Predator {
  kind: PredatorKind;
  measure: Measure;
  habits: Habits;
  /** How many places it tells apart, and a cell that stands for each. */
  places(map: GameMap): number;
  cellOf(map: GameMap, place: number): number;
  /** Its measure right now in every place where it can hunt, 0 in the others. */
  sense(state: GameState): ArrayLike<number>;
  /** Where exactly it goes, in a place that has caught its eye. */
  aim(state: GameState, place: number): number;
  /** False when, during the signal, what it came for is no longer there. */
  stillWorth(state: GameState, visit: Visit): boolean;
  /** One tick of action; false when it leaves. */
  act(state: GameState, visit: Visit): boolean;
}
