import { momentAt } from '../clock.ts';
import type { GameState } from '../game.ts';
import { cellsWithin, gap } from '../map.ts';
import { intensityAt } from '../trace.ts';
import { PREDATORS, TRACE } from '../tuning.ts';
import { isRaining } from '../weather.ts';
import { blankReader } from './predator.ts';
import type { Predator, Visit } from './predator.ts';

const HABITS = PREDATORS.fly;
const blank = blankReader();

/** Reads how strong the scent is; holds the ants around it still and lays its eggs in them, one by one (§6.2). */
export const fly: Predator = {
  kind: 'fly',
  measure: 'intensity',
  threshold: TRACE.thresholds.intensity,
  habits: HABITS,
  places: ({ terrain }) => terrain.length,
  cellOf: (_map, cell) => cell,
  sense(state) {
    const { trail } = state.scents;
    const { recall, alarm } = state.playerScents;
    const smells = blank(trail.length);
    for (let cell = 0; cell < smells.length; cell++) {
      if (trail[cell] > 0 || recall[cell] > state.tick || alarm[cell] > state.tick) smells[cell] = intensityAt(state, cell);
    }
    return smells;
  },
  aim: (_state, cell) => cell,
  stillWorth: (state, visit) => !isRaining(state) && smells(state, visit, HABITS.givesUpTicks),
  act(state, visit) {
    if (state.tick >= visit.readyTick) {
      visit.readyTick = state.tick + HABITS.layTicks;
      // On landing it only settles: the first egg takes as long as the others.
      if (state.tick > visit.actedTick!) layEgg(state, visit);
    }
    return !isRaining(state) && smells(state, visit, HABITS.staysTicks) && HABITS.comes.some((phase) => phase === momentAt(state.tick).phase);
  },
};

/** True until the scent around it has been too weak for this many ticks. */
function smells(state: GameState, visit: Visit, patience: number): boolean {
  const strong = cellsWithin(state.map, visit.cell, HABITS.radius).some((cell) => intensityAt(state, cell) >= TRACE.thresholds.intensity);
  if (strong) visit.lastWorthTick = state.tick;
  return state.tick - visit.lastWorthTick < patience;
}

function layEgg(state: GameState, visit: Visit): void {
  const { infected } = state.colony;
  const away = (cell: number) => gap(state.map, cell, visit.cell);
  let chosen = null;
  for (const ant of state.ants) {
    if (ant.goal === 'flee' || away(ant.cell) > HABITS.radius || infected.some(({ ant: id }) => id === ant.id)) continue;
    if (!chosen || away(ant.cell) < away(chosen.cell)) chosen = ant;
  }
  if (!chosen) return;
  infected.push({ ant: chosen.id, diesTick: state.tick + HABITS.killsAfter, entry: visit.entry });
  visit.prey++;
}
