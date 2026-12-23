import { describe, expect, it } from 'vitest';
import type { Ant } from '../src/sim/ants.ts';
import { moveAnts } from '../src/sim/ants.ts';
import { runNest, workersOf } from '../src/sim/colony.ts';
import { settle } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { cellsWithin, Terrain } from '../src/sim/map.ts';
import { act } from '../src/sim/player.ts';
import { PREDATOR_KINDS, runPredators } from '../src/sim/predators/index.ts';
import type { PredatorKind } from '../src/sim/predators/predator.ts';
import { deserializeGame, serializeGame } from '../src/sim/save.ts';
import { intensityAt } from '../src/sim/trace.ts';
import { PREDATORS, TRACE } from '../src/sim/tuning.ts';
import { at, bareMap } from './bareGround.ts';

const HERE = at(20, 20);
const DAY = 600;
/** The hundredth tick of a summer day, when every predator is about. */
const SUMMER_MORNING = 16 * DAY + 100;
const SUMMER_DUSK = 16 * DAY + 420;

function wood(tick: number): GameState {
  const map = bareMap();
  // Grass beside the place of the test, so that a web can hang there.
  for (const cell of [at(20, 21), at(21, 21)]) map.terrain[cell] = Terrain.grass;
  const state = settle(1, map);
  state.tick = tick;
  return state;
}

function putAnts(state: GameState, cells: readonly number[]): Ant[] {
  const ants = cells.map((cell): Ant => ({
    id: state.nextAntId++, from: cell, cell, cost: 0, left: 0, heading: 0, goal: 'search', scout: false, led: 0, load: null, richness: 0, patience: 9999, age: 0, sun: 0,
  }));
  state.ants.push(...ants);
  return ants;
}

/** Only the predators live, while the rest of the world is kept as `keep` says. */
function watch(state: GameState, ticks: number, keep: () => void = () => {}): void {
  for (let i = 0; i < ticks; i++) {
    state.tick++;
    keep();
    runPredators(state);
  }
}

const crowd = cellsWithin(bareMap(), HERE, 2);
/** Four trails, each past one threshold only. */
const TRAILS: Record<PredatorKind, (state: GameState) => () => void> = {
  bird: (state) => {
    putAnts(state, crowd);
    return () => {};
  },
  spider: (state) => () => {
    state.scents.trail[HERE] = 1;
    state.scents.usedSince[HERE] = state.tick - 4 * DAY;
  },
  fly: (state) => () => {
    state.scents.trail[HERE] = 11;
    state.scents.usedSince[HERE] = state.tick - 10;
  },
  rival: (state) => () => {
    // Young and faint, but without a gap from the nest on.
    for (let x = 48; x < 66; x++) {
      state.scents.trail[at(x, 48)] = 1.5;
      state.scents.usedSince[at(x, 48)] = state.tick - 10;
    }
  },
};

describe('each predator reads one measure and ignores the others (CONCEPT §6.2)', () => {
  it.each(PREDATOR_KINDS)('only the %s notices a trail past its own threshold', (kind) => {
    const state = wood(SUMMER_MORNING);
    watch(state, 24, TRAILS[kind](state));
    for (const other of PREDATOR_KINDS) {
      const { attention, visits } = state.predators[other];
      const noticed = visits.length > 0 || attention.some((level) => level > 0);
      expect(noticed, other).toBe(other === kind);
    }
  });

  it('attention fades slowly when the measure falls', () => {
    const state = wood(SUMMER_MORNING);
    putAnts(state, crowd);
    watch(state, 20);
    const level = Math.max(...state.predators.bird.attention);
    state.ants = [];
    watch(state, 20);
    const later = Math.max(...state.predators.bird.attention);
    expect(later).toBeLessThan(level);
    expect(later).toBeGreaterThan(level * 0.6);
    watch(state, 240);
    expect(Math.max(...state.predators.bird.attention)).toBe(0);
    expect(Math.max(...state.predators.bird.since)).toBe(-1);
  });

  it('comes sooner where it has eaten, and tells so', () => {
    const waits = (remembers: boolean): number => {
      const state = wood(SUMMER_MORNING);
      putAnts(state, crowd);
      if (remembers) state.predators.bird.memory.push({ cell: HERE, untilTick: state.tick + 1000 });
      while (state.predators.bird.visits.length === 0) watch(state, 1);
      const [visit] = state.predators.bird.visits;
      expect(visit.cause.remembered).toBe(remembers);
      return visit.tick;
    };
    expect(waits(true)).toBeLessThan(waits(false));
  });
});

describe('bird', () => {
  /** Runs up to the tick in which the shadow falls. */
  function shadow(state: GameState) {
    while (state.predators.bird.visits.length === 0) watch(state, 1);
    return state.predators.bird.visits[0];
  }

  it('gives 30 ticks of shadow, then eats 8 ants within 3 cells, only in the open', () => {
    const state = wood(SUMMER_MORNING);
    const covered = at(20, 19);
    state.map.cover[covered] = 0.9;
    putAnts(state, crowd.filter((cell) => cell !== covered));
    const [safe] = putAnts(state, [covered]);
    const [far] = putAnts(state, [at(26, 20)]);
    const before = state.ants.length;
    const visit = shadow(state);
    watch(state, PREDATORS.bird.signalTicks - 1);
    expect(state.ants).toHaveLength(before);
    watch(state, 1);
    expect(state.ants).toHaveLength(before - 8);
    expect(state.ants).toEqual(expect.arrayContaining([safe, far]));
    expect(state.colony.losses.bird).toBe(8);
    expect(state.chronicle[visit.entry]).toMatchObject({ kind: 'birdStruck', count: 8 });
    watch(state, PREDATORS.bird.stayTicks);
    expect(state.predators.bird.visits).toHaveLength(0);
    expect(state.predators.bird.memory).toHaveLength(1);
  });

  it('comes down on nobody when the ants have gone, and does not remember the place', () => {
    const state = wood(SUMMER_MORNING);
    putAnts(state, crowd);
    const visit = shadow(state);
    state.ants = [];
    watch(state, PREDATORS.bird.signalTicks + PREDATORS.bird.stayTicks);
    expect(state.chronicle[visit.entry].kind).toBe('birdMissed');
    expect(state.predators.bird.memory).toHaveLength(0);
  });

  it('leaves the colony alone for the first two days, and at night', () => {
    for (const tick of [DAY + 100, SUMMER_DUSK]) {
      const state = wood(tick);
      putAnts(state, crowd);
      watch(state, 60);
      expect(Math.max(...state.predators.bird.attention)).toBe(0);
    }
  });
});

describe('spider', () => {
  /** An old trail watched all afternoon, up to the first thread of the web. */
  function weaving(): { state: GameState; keep: () => void } {
    const state = wood(SUMMER_DUSK - 200);
    const keep = TRAILS.spider(state);
    watch(state, 199, keep);
    expect(state.predators.spider.visits, 'nothing before dusk').toHaveLength(0);
    watch(state, 6, keep);
    expect(state.predators.spider.visits).toHaveLength(1);
    return { state, keep };
  }

  /** A finished web with the trail kept old under it. */
  function ready() {
    const { state, keep } = weaving();
    watch(state, PREDATORS.spider.signalTicks, keep);
    const [web] = state.predators.spider.visits;
    expect(web.stage).toBe('action');
    return { state, keep, web };
  }

  it('weaves through dusk, catches the first ant, then one in five', () => {
    const { state, keep } = weaving();
    const passes = (count: number) => {
      for (let i = 0; i < count; i++) {
        state.ants = [];
        putAnts(state, [HERE]);
        watch(state, 1, keep);
      }
    };
    passes(PREDATORS.spider.signalTicks - 10);
    expect(state.colony.losses.spider, 'an unfinished web holds nobody').toBe(0);
    state.ants = [];
    watch(state, 10, keep);
    const [web] = state.predators.spider.visits;
    expect(web.stage).toBe('action');
    const { seizeTicks, wrapTicks } = PREDATORS.spider;
    putAnts(state, [HERE]);
    watch(state, seizeTicks, keep);
    expect(state.colony.losses.spider, 'the spider has not reached it yet').toBe(0);
    watch(state, 1, keep);
    expect(state.colony.losses.spider).toBe(1);
    expect(state.chronicle.at(-1)).toMatchObject({ kind: 'webCaught', count: 1, origin: web.entry });
    passes(4);
    expect(web.held.some(({ caught }) => caught), 'it is still wrapping up the first').toBe(false);
    state.ants = [];
    watch(state, wrapTicks, keep);
    putAnts(state, [HERE]);
    watch(state, 1, keep);
    expect(web.held).toMatchObject([{ caught: true }]);
    state.ants = [];
    watch(state, wrapTicks, keep);
    for (let i = 1; i <= 5; i++) {
      state.ants = [];
      putAnts(state, [HERE]);
      watch(state, 1, keep);
      expect(web.held[0].caught, `ant ${i} after the catch`).toBe(i === 5);
    }
  });

  it('tangles every ant that comes in, anywhere under the web that is drawn, and lets it go after a second', () => {
    const { state, keep, web } = ready();
    putAnts(state, [HERE]);
    watch(state, 1, keep);
    const rim = at(22, 20);
    const [passer] = putAnts(state, [rim]);
    const [outside] = putAnts(state, [at(24, 20)]);
    watch(state, 1, keep);
    expect(web.held.map(({ ant, caught }) => [ant, caught])).toContainEqual([passer.id, false]);
    for (let i = 0; i < PREDATORS.spider.tangleTicks - 1; i++) {
      moveAnts(state);
      watch(state, 1, keep);
    }
    expect(passer.cell).toBe(rim);
    expect(outside.cell).not.toBe(at(24, 20));
    watch(state, 1, keep);
    moveAnts(state);
    expect(passer.cell).not.toBe(rim);
  });

  it('a fright frees a tangled ant, but not the one the spider is coming for', () => {
    const { state, keep } = ready();
    const [prey] = putAnts(state, [HERE]);
    watch(state, 1, keep);
    const [tangled] = putAnts(state, [HERE]);
    watch(state, 1, keep);
    act(state, { type: 'alarm', cell: HERE });
    moveAnts(state);
    expect(tangled.cell).not.toBe(HERE);
    expect(prey.cell).toBe(HERE);
    watch(state, PREDATORS.spider.seizeTicks, keep);
    expect(state.ants).toEqual([tangled]);
  });

  it('forgets an ant that a bird has taken from the web', () => {
    const { state, keep, web } = ready();
    putAnts(state, [HERE]);
    watch(state, 1, keep);
    state.ants = [];
    watch(state, 20, keep);
    expect(web).toMatchObject({ held: [], prey: 0 });
    expect(state.colony.losses.spider).toBe(0);
  });

  it('an ant that stays under the web counts once', () => {
    const { state, keep, web } = ready();
    putAnts(state, [HERE]);
    watch(state, 1, keep);
    putAnts(state, [HERE]);
    watch(state, 50, keep);
    expect(web.passes).toBe(1);
  });

  it('gives up when the trail is covered while it weaves', () => {
    const { state, keep } = weaving();
    const [web] = state.predators.spider.visits;
    act(state, { type: 'paint', pheromone: 'repulsion', cells: cellsWithin(state.map, web.cell, 2) });
    watch(state, 1, keep);
    expect(state.predators.spider.visits).toHaveLength(0);
    expect(state.chronicle[web.entry].kind).toBe('webGivenUp');
  });

  it('leaves after two days without a trail', () => {
    const { state, keep } = weaving();
    watch(state, 70, keep);
    state.scents.usedSince.fill(-1);
    watch(state, 2 * DAY - 5);
    expect(state.predators.spider.visits).toHaveLength(1);
    watch(state, 5);
    expect(state.predators.spider.visits).toHaveLength(0);
    expect(state.chronicle.at(-1)?.kind).toBe('webLeft');
  });

  it('never hangs a web on bare ground or on the doorstep of the nest', () => {
    const state = wood(SUMMER_MORNING);
    const bare = at(70, 70);
    const doorstep = at(50, 48);
    state.map.terrain[doorstep + 1] = Terrain.grass;
    watch(state, 100, () => {
      for (const cell of [bare, doorstep]) state.scents.usedSince[cell] = state.tick - 5 * DAY;
    });
    expect(Math.max(...state.predators.spider.attention)).toBe(0);
  });
});

describe('fly', () => {
  function landed(state: GameState) {
    const keep = TRAILS.fly(state);
    while (state.predators.fly.visits.length === 0) watch(state, 1, keep);
    const [visit] = state.predators.fly.visits;
    watch(state, PREDATORS.fly.signalTicks, keep);
    expect(visit.stage).toBe('action');
    return { visit, keep };
  }

  it('holds the ants around it and lays an egg every 20 ticks; those ants die a day later', () => {
    const state = wood(SUMMER_MORNING);
    state.colony.resting = 10;
    state.colony.stores = 1000;
    const { visit, keep } = landed(state);
    putAnts(state, [HERE, at(21, 20), at(19, 20)]);
    moveAnts(state);
    expect(state.ants.map((ant) => ant.cell)).toEqual([HERE, at(21, 20), at(19, 20)]);
    watch(state, 2 * PREDATORS.fly.layTicks, keep);
    expect(state.colony.infected).toHaveLength(2);
    expect(state.chronicle[visit.entry]).toMatchObject({ kind: 'flyLanded', count: 2 });

    const before = workersOf(state);
    state.tick = state.colony.infected[0].diesTick - 1;
    runNest(state);
    expect(state.colony.losses.fly).toBe(0);
    state.tick += PREDATORS.fly.layTicks + 1;
    runNest(state);
    expect(state.colony.losses.fly).toBe(2);
    expect(workersOf(state)).toBe(before - 2);
    expect(state.chronicle.at(-1)).toMatchObject({ kind: 'infectedDied', count: 2, origin: visit.entry });
  });

  it('an Alarm frees the ants it holds', () => {
    const state = wood(SUMMER_MORNING);
    landed(state);
    putAnts(state, [HERE]);
    act(state, { type: 'alarm', cell: HERE });
    moveAnts(state);
    expect(state.ants[0].goal).toBe('flee');
    expect(state.ants[0].cell).not.toBe(HERE);
  });

  it('leaves 60 ticks after the scent has weakened', () => {
    const state = wood(SUMMER_MORNING);
    landed(state);
    state.scents.trail.fill(1);
    watch(state, PREDATORS.fly.staysTicks - 1);
    expect(state.predators.fly.visits).toHaveLength(1);
    watch(state, 1);
    expect(state.predators.fly.visits).toHaveLength(0);
  });

  it('does not come in spring', () => {
    const state = wood(5 * DAY + 100);
    watch(state, 100, TRAILS.fly(state));
    expect(Math.max(...state.predators.fly.attention)).toBe(0);
  });

  it('is told how much of the scent was the player’s, and fresh Recall alone does not call it', () => {
    const state = wood(SUMMER_MORNING);
    act(state, { type: 'paint', pheromone: 'recall', cells: [HERE] });
    expect(intensityAt(state, HERE)).toBeLessThan(TRACE.thresholds.intensity);
    watch(state, 60, () => (state.scents.trail[HERE] = 6));
    const [visit] = state.predators.fly.visits;
    expect(visit.cause.fromPlayer).toBeGreaterThan(3);
    expect(visit.cause.fromPlayer).toBeLessThan(TRACE.recallAsTrail);
  });
});

it('a game saved with a web, a shadow and an egg goes on as if it had never stopped', () => {
  const state = wood(SUMMER_MORNING);
  const keep = TRAILS.fly(state);
  putAnts(state, crowd);
  watch(state, 95, keep);
  expect(state.colony.infected.length).toBeGreaterThan(0);
  const restored = deserializeGame(serializeGame(state));
  watch(state, 100);
  watch(restored, 100);
  expect(serializeGame(restored)).toBe(serializeGame(state));
});
