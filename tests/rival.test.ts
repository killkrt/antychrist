import { describe, expect, it } from 'vitest';
import { settle } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { cellsWithin } from '../src/sim/map.ts';
import { act } from '../src/sim/player.ts';
import { runPredators } from '../src/sim/predators/index.ts';
import { deserializeGame, serializeGame } from '../src/sim/save.ts';
import { PREDATORS } from '../src/sim/tuning.ts';
import { at, bareMap } from './bareGround.ts';

const DAY = 600;
const HABITS = PREDATORS.rival;

/** A trail of 25 cells that ends at the nest, with only the rivals about. */
function linked(): GameState {
  const state = settle(1, bareMap());
  state.tick = 17 * DAY + 100;
  state.colony.stores = 200;
  return state;
}

function lay(state: GameState): void {
  for (let x = 48; x <= 73; x++) state.scents.trail[at(x, 48)] = 2;
}

function watch(state: GameState, until: () => boolean, keep: () => void = () => lay(state)): void {
  for (let i = 0; i < 3 * DAY; i++) {
    if (until()) return;
    state.tick++;
    keep();
    runPredators(state);
  }
  throw new Error('It never happened');
}

const visitOf = (state: GameState) => state.predators.rival.visits[0];
const lastKind = (state: GameState) => state.chronicle.at(-1)!.kind;

function scouted(): GameState {
  const state = linked();
  watch(state, () => state.predators.rival.visits.length > 0);
  return state;
}

describe('the rival colony (CONCEPT §6.2)', () => {
  it('sends a scout along a trail that reaches the nest, and raids the day after', () => {
    const state = scouted();
    expect(visitOf(state)).toMatchObject({ stage: 'signal', raid: { leg: 'coming' } });
    const [came] = [state.tick];
    watch(state, () => lastKind(state) === 'rivalKnows');
    expect(state.colony.stores).toBe(200);
    watch(state, () => state.colony.stores < 200);
    expect(Math.floor(state.tick / DAY)).toBe(Math.floor(came / DAY) + 1);
    expect(state.colony).toMatchObject({ raids: 1, stolen: 60, stores: 140 });
    expect(state.chronicle.at(-1)).toMatchObject({ kind: 'raid', stolen: 60 });
    watch(state, () => state.predators.rival.visits.length === 0);
    expect(state.predators.rival.restUntil).toBeGreaterThan(state.tick);
  });

  it('is not interested in a trail with a gap near the nest', () => {
    const state = linked();
    for (let i = 0; i < DAY; i++) {
      state.tick++;
      lay(state);
      for (const x of [53, 54, 55, 56]) state.scents.trail[at(x, 48)] = 0;
      runPredators(state);
    }
    expect(state.predators.rival.visits).toHaveLength(0);
  });

  it.each(['coming', 'home'] as const)('loses the scout where the trail is covered (%s)', (leg) => {
    const state = scouted();
    watch(state, () => visitOf(state).raid!.leg === leg);
    act(state, { type: 'paint', pheromone: 'repulsion', cells: cellsWithin(state.map, at(56, 48), 3) });
    watch(state, () => lastKind(state) === 'rivalLost');
    watch(state, () => state.predators.rival.visits.length === 0, () => {});
    expect(state.colony).toMatchObject({ raids: 0, stores: 200 });
  });

  it('robs half as much when the trail is broken at the end', () => {
    const state = scouted();
    watch(state, () => visitOf(state).stage === 'action');
    act(state, { type: 'paint', pheromone: 'repulsion', cells: cellsWithin(state.map, at(53, 48), 2) });
    watch(state, () => state.colony.stolen > 0);
    expect(state.colony.stolen).toBe(30);
  });

  it('comes sooner for a carcass on the trail', () => {
    const wait = (carcass: boolean) => {
      const state = linked();
      const from = state.tick;
      if (carcass) state.food.push({ id: 1, kind: 'carcass', cell: at(73, 48), loads: 60, bornTick: from, lastVisitTick: from, found: true });
      watch(state, () => state.predators.rival.visits.length > 0);
      return state.tick - from;
    };
    expect(wait(true)).toBeLessThan(wait(false) * 0.6);
  });

  it('goes on as if nothing had happened after a save, wherever it was', () => {
    for (const leg of ['coming', 'home', 'rest', 'marching', 'leaving'] as const) {
      const state = scouted();
      watch(state, () => visitOf(state).raid!.leg === leg);
      const restored = deserializeGame(serializeGame(state));
      for (const each of [state, restored]) watch(each, () => each.predators.rival.visits.length === 0);
      expect(serializeGame(restored) === serializeGame(state), leg).toBe(true);
    }
  });

  it('leaves the colony alone in spring', () => {
    const state = linked();
    state.tick = 6 * DAY;
    for (let i = 0; i < DAY; i++) {
      state.tick++;
      lay(state);
      runPredators(state);
    }
    expect(state.predators.rival.visits).toHaveLength(0);
    expect(HABITS.fromDay).toBeGreaterThan(12);
  });
});
