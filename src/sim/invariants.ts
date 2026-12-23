import { workersOf } from './colony.ts';
import type { GameState } from './game.ts';
import { isPassable } from './map.ts';
import { PREDATOR_KINDS } from './predators/index.ts';
import { COLONY, ESSENCE, TRAIL } from './tuning.ts';

/** States that must never happen, whatever the seed or the player; empty when all is well. */
export function findImpossible(state: GameState): string[] {
  const problems: string[] = [];
  const occupied = new Set<number>();
  for (const source of state.food) {
    if (!(source.loads >= 0)) problems.push(`food ${source.id} has ${source.loads} loads`);
    if (!isPassable(state.map, source.cell)) problems.push(`food ${source.id} is on an obstacle`);
    if (occupied.has(source.cell)) problems.push(`two food sources on cell ${source.cell}`);
    occupied.add(source.cell);
  }

  const { colony } = state;
  if (!(colony.stores >= 0 && Number.isFinite(colony.stores))) problems.push(`stores are ${colony.stores}`);
  if (!(Number.isInteger(colony.resting) && colony.resting >= 0)) problems.push(`${colony.resting} workers in the nest`);
  if (workersOf(state) > COLONY.maxWorkers) problems.push(`${workersOf(state)} workers`);
  for (const ant of state.ants) {
    // An obstacle or a cell off the map has no way home.
    if (!(state.scents.home[ant.cell] >= 0 && state.influence.wayHome[ant.cell] >= 0)) problems.push(`ant ${ant.id} is on cell ${ant.cell}`);
  }
  for (const { ant: id } of colony.infected) {
    if (id !== null && !state.ants.some((ant) => ant.id === id)) problems.push(`infected ant ${id} is nowhere`);
  }
  for (const kind of PREDATOR_KINDS) {
    const { attention, visits } = state.predators[kind];
    if (attention.some((level) => !(level >= 0 && level <= 1))) problems.push(`the attention of the ${kind} is out of range`);
    for (const { cell } of visits) if (!isPassable(state.map, cell)) problems.push(`the ${kind} is on cell ${cell}`);
  }
  for (const { raid } of state.predators.rival.visits) {
    if (raid!.road.some((cell) => !isPassable(state.map, cell))) problems.push('the road of the rivals crosses an obstacle');
  }
  if (!(state.essence >= 0 && state.essence <= ESSENCE.max)) problems.push(`essence is ${state.essence}`);
  for (const scent of state.scents.trail) {
    if (scent >= 0 && scent <= TRAIL.max) continue;
    problems.push(`trail scent is ${scent}`);
    break;
  }
  return problems;
}
