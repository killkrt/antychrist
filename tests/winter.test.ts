import { describe, expect, it } from 'vitest';
import { TICKS_PER_YEAR } from '../src/sim/clock.ts';
import { workersOf } from '../src/sim/colony.ts';
import { advance, settle } from '../src/sim/game.ts';
import type { ChronicleEntry } from '../src/sim/chronicle.ts';
import { wouldSurvive } from '../src/sim/winter.ts';
import { keyMoments } from '../src/ui/ending.ts';
import { bareMap } from './bareGround.ts';

/** The last tick of the year for a colony with so many workers and so much food. */
function winter(resting: number, stores: number) {
  const state = settle(1, bareMap());
  state.tick = TICKS_PER_YEAR - 1;
  Object.assign(state.colony, { resting, stores });
  const foretold = wouldSurvive(state);
  advance(state);
  return { state, foretold, outcome: state.outcome! };
}

describe('the winter (CONCEPT §7)', () => {
  it.each([
    ['food for all', 100, 250, 'survived', 100],
    ['food for some', 100, 90.5, 'survived', 45],
    ['just enough of them', 20, 40, 'survived', 20],
    ['too few', 19, 500, 'frozen', 0],
    ['too little food', 100, 39, 'frozen', 0],
  ] as const)('%s: %i workers, %d stores: %s, %i alive', (_name, workers, stores, kind, survivors) => {
    const { state, foretold, outcome } = winter(workers, stores);
    expect(outcome).toMatchObject({ kind, workers, stores, survivors });
    if (kind === 'survived') expect(foretold).toBe(survivors);
    expect(workersOf(state)).toBe(survivors);
    expect(state.colony.losses.winter).toBe(workers - survivors);
    expect(state.chronicle.at(-1)).toMatchObject({ kind: kind === 'survived' ? 'thaw' : 'frozen', count: workers - survivors });
  });

  it('nothing happens after it', () => {
    const { state } = winter(100, 250);
    const before = structuredClone(state.outcome);
    for (let i = 0; i < 10; i++) advance(state);
    expect(state.tick).toBe(TICKS_PER_YEAR);
    expect(state.outcome).toEqual(before);
    expect(state.chronicle).toHaveLength(1);
  });
});

describe('the moments to remember', () => {
  const entry = (id: number, kind: ChronicleEntry['kind'], count = 0, stolen = 0): ChronicleEntry => ({ id, tick: id * 100, kind, cell: 0, cause: null, food: null, count, stolen, origin: null });

  it('are the first times and the heaviest losses, in order, and end with the end', () => {
    const story = [
      entry(0, 'foodFound'), entry(1, 'birdShadow'), entry(2, 'birdStruck', 1), entry(3, 'foodFound'), entry(4, 'birdStruck', 8), entry(5, 'birdStruck', 2),
      entry(6, 'webCaught', 1), entry(7, 'flyLanded', 3), entry(8, 'raid', 20, 60), entry(9, 'hunger', 30), entry(10, 'frozen', 12),
    ];
    const ids = keyMoments({ chronicle: story }).map(({ id }) => id);
    expect(ids).toHaveLength(6);
    expect(ids[0]).toBe(0);
    expect(ids.at(-1)).toBe(10);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
    expect(ids).toEqual(expect.arrayContaining([8, 9]));
    expect(ids).not.toContain(3);
  });
});
