import { TICKS_PER_DAY } from './clock.ts';
import type { FoodKind } from './food.ts';
import type { GameState } from './game.ts';
import type { Cause } from './predators/predator.ts';

/** Everything the chronicle can tell (§8). The words are in src/narrative. */
export type EventKind =
  | 'pineShed'
  | 'cherryShed'
  | 'oakShed'
  | 'foodFound'
  | 'foodFinished'
  | 'foodRotted'
  | 'foodAbandoned'
  | 'birdShadow'
  | 'birdStruck'
  | 'birdMissed'
  | 'webWeaving'
  | 'webReady'
  | 'webCaught'
  | 'webGivenUp'
  | 'webLeft'
  | 'flyHovering'
  | 'flyLanded'
  | 'flyGaveUp'
  | 'fliesArrived'
  | 'infectedDied'
  | 'rivalScout'
  | 'rivalLost'
  | 'rivalKnows'
  | 'raidComing'
  | 'raid'
  | 'rainComing'
  | 'rainStarted'
  | 'heatArrived'
  | 'sunstroke'
  | 'hunger'
  | 'extinct'
  | 'thaw'
  | 'frozen';

export interface ChronicleEntry {
  id: number;
  tick: number;
  /** An entry follows its story: a shadow becomes a strike, a web being woven becomes a finished one. */
  kind: EventKind;
  cell: number;
  cause: Cause | null;
  food: FoodKind | null;
  /** Ants lost, or parasitised for a fly that has landed. */
  count: number;
  /** Stores carried off by a raid. */
  stolen: number;
  /** The entry of the predator behind this one, for losses that come later. */
  origin: number | null;
}

export function record(state: GameState, kind: EventKind, facts: Partial<Omit<ChronicleEntry, 'id' | 'tick' | 'kind'>> = {}): ChronicleEntry {
  const entry: ChronicleEntry = {
    id: state.chronicle.length,
    tick: state.tick,
    kind,
    cell: state.map.nest,
    cause: null,
    food: null,
    count: 0,
    stolen: 0,
    origin: null,
    ...facts,
  };
  state.chronicle.push(entry);
  return entry;
}

/** Counts one more ant lost to a predator that has already been told of; each day has its own entry. */
export function countLater(state: GameState, kind: 'webCaught' | 'infectedDied', origin: number): void {
  const today = Math.floor(state.tick / TICKS_PER_DAY);
  const told = state.chronicle.findLast((entry) => entry.kind === kind && entry.origin === origin);
  if (told && Math.floor(told.tick / TICKS_PER_DAY) === today) {
    told.count++;
    return;
  }
  const { cell, cause, food } = state.chronicle[origin];
  record(state, kind, { cell, cause, food, origin, count: 1 });
}

/** Entries are never removed, so their number is also their place. */
export function entryOf(state: GameState, id: number): ChronicleEntry {
  return state.chronicle[id];
}
