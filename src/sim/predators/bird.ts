import { dies } from '../colony.ts';
import type { GameState } from '../game.ts';
import { cellAt, gap, isOpen, zoneOf } from '../map.ts';
import { densityByZone } from '../trace.ts';
import { MAP, PREDATORS, TRACE } from '../tuning.ts';
import type { Predator } from './predator.ts';

const HABITS = PREDATORS.bird;

/** Reads how many ants are in the open in a zone, by day; eats once and flies away (§6.2). */
export const bird: Predator = {
  kind: 'bird',
  measure: 'density',
  threshold: TRACE.thresholds.density,
  habits: HABITS,
  places: ({ size }) => (size / MAP.zoneSize) * (size / MAP.zoneSize),
  cellOf(map, zone) {
    const perRow = map.size / MAP.zoneSize;
    const middle = (index: number) => (index + 0.5) * MAP.zoneSize;
    return cellAt(map, middle(zone % perRow), middle(Math.floor(zone / perRow)));
  },
  sense: (state) => Float32Array.from(densityByZone(state)),
  /** The thick of the crowd. */
  aim(state, zone) {
    const { map } = state;
    let best = bird.cellOf(map, zone);
    let most = 0;
    for (const { cell } of state.ants) {
      if (zoneOf(map, cell) !== zone || !isOpen(map, cell)) continue;
      const crowd = inReach(state, cell).length;
      if (crowd > most) [best, most] = [cell, crowd];
    }
    return best;
  },
  // Once its shadow is on the ground it comes down, even on nobody.
  stillWorth: () => true,
  act(state, visit) {
    if (visit.actedTick === state.tick) {
      const caught = inReach(state, visit.cell)
        .sort((a, b) => gap(state.map, a.cell, visit.cell) - gap(state.map, b.cell, visit.cell) || a.id - b.id)
        .slice(0, HABITS.mostEaten);
      for (const ant of caught) dies(state, ant, 'bird');
      visit.prey = caught.length;
    }
    return state.tick - visit.actedTick! < HABITS.stayTicks;
  },
};

/** Ants it can peck from a place: under cover they are safe. */
function inReach({ ants, map }: GameState, place: number) {
  return ants.filter((ant) => isOpen(map, ant.cell) && gap(map, ant.cell, place) <= HABITS.radius);
}
