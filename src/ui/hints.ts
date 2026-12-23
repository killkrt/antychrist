import type { EventKind } from '../sim/chronicle.ts';
import { momentAt } from '../sim/clock.ts';
import { isHungry } from '../sim/colony.ts';
import type { GameState } from '../sim/game.ts';
import type { Measure } from '../sim/trace.ts';
import { PREDATORS } from '../sim/tuning.ts';
import type { Tool } from './brush.ts';
import type { IconName } from './icons.ts';

/** The first lessons belong to the first days: a colony already grown does not need them. */
const EARLY_DAYS = 5;
const isEarly = (state: GameState) => momentAt(state.tick).day <= EARLY_DAYS;

interface Hint {
  icon: IconName;
  /** A danger goes before whatever else is waiting to be read. */
  danger?: true;
  /** The buttons it talks about. */
  points?: readonly (Tool | Measure)[];
  /** `fresh` is what the chronicle has begun to tell in this very tick. */
  begins(state: GameState, fresh: ReadonlySet<EventKind>): boolean;
}

/** One lesson each, the first time its moment comes (PLAN, T6.3). The words are in STRINGS.hints. */
export const HINTS = {
  start: { icon: 'workers', begins: isEarly },
  trail: { icon: 'intensity', begins: (state) => isEarly(state) && state.colony.loadsCollected > 0 },
  scents: {
    icon: 'essence',
    points: ['recall', 'repulsion'],
    // Whoever has already laid a scent has found out alone.
    begins: (state) => isEarly(state) && momentAt(state.tick).day >= 2 && state.actions.length === 0,
  },
  views: { icon: 'density', points: ['density'], begins: (state) => isEarly(state) && momentAt(state.tick).day >= PREDATORS.bird.fromDay },
  bird: { icon: 'bird', danger: true, points: ['alarm'], begins: (_, fresh) => fresh.has('birdShadow') },
  spider: { icon: 'spider', danger: true, points: ['repulsion', 'age'], begins: (_, fresh) => fresh.has('webWeaving') },
  fly: { icon: 'fly', danger: true, points: ['repulsion', 'intensity'], begins: (_, fresh) => fresh.has('flyHovering') },
  rival: { icon: 'rival', danger: true, points: ['repulsion'], begins: (_, fresh) => fresh.has('rivalScout') },
  rain: { icon: 'rain', danger: true, points: ['recall'], begins: (_, fresh) => fresh.has('rainComing') },
  hunger: { icon: 'stores', danger: true, points: ['recall'], begins: isHungry },
  heat: { icon: 'heat', points: ['recall'], begins: (_, fresh) => fresh.has('heatArrived') },
  loss: { icon: 'chronicle', begins: ({ colony: { losses } }) => losses.bird + losses.spider + losses.fly + losses.rival > 0 },
  tree: { icon: 'tree', points: ['recall'], begins: (_, fresh) => fresh.has('pineShed') || fresh.has('cherryShed') || fresh.has('oakShed') },
  winter: { icon: 'winter', begins: (state) => momentAt(state.tick).season === 'autumn' },
} as const satisfies Record<string, Hint>;
export type HintName = keyof typeof HINTS;
const NAMES = Object.keys(HINTS) as HintName[];
export const hintOf = (name: HintName): Hint => HINTS[name];

const KEY = 'antychrist.hints';

/** Which hint is to be read now, and which ones wait behind it. Each is given once, whatever the game. */
export function createHints() {
  const read = loadRead();
  /** The first is the one in sight. */
  let line: HintName[] = [];
  /** Entries of the chronicle already looked at. */
  let told = 0;

  return {
    get current(): HintName | null {
      return line[0] ?? null;
    },
    get waiting(): number {
      return Math.max(0, line.length - 1);
    },
    /** Call it when another game is shown: what was not read will come again in its own time. */
    restart(state: GameState): void {
      line = [];
      told = state.chronicle.length;
    },
    /** Call it after each tick, even when hints are not wanted: what happens meanwhile is no news later. */
    look(state: GameState, wanted = true): void {
      const fresh = new Set(state.chronicle.slice(told).map(({ kind }) => kind));
      told = state.chronicle.length;
      if (!wanted || read.size + line.length === NAMES.length) return;
      for (const name of NAMES) {
        if (read.has(name) || line.includes(name) || !hintOf(name).begins(state, fresh)) continue;
        if (hintOf(name).danger) line.unshift(name);
        else line.push(name);
      }
    },
    /** The one in sight has been read. */
    close(): void {
      const name = line.shift();
      if (!name) return;
      read.add(name);
      storeRead(read);
    },
    /** Nothing is to be read now; what was waiting still counts as unread. */
    silence(): void {
      line = [];
    },
    startOver(): void {
      read.clear();
      storeRead(read);
    },
  };
}

/** Anything unreadable is as good as nothing read. */
function loadRead(): Set<HintName> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return new Set(NAMES.filter((name) => Array.isArray(stored) && stored.includes(name)));
  } catch {
    return new Set();
  }
}

function storeRead(read: ReadonlySet<HintName>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...read]));
  } catch (problem) {
    // The browser is full: the hint will only come once more.
    console.warn('The hints read could not be noted', problem);
  }
}
