import { countLater } from '../chronicle.ts';
import { dies } from '../colony.ts';
import type { GameState } from '../game.ts';
import { cellsWithin, gap, isPassable, Terrain } from '../map.ts';
import type { GameMap } from '../map.ts';
import { ageAt } from '../trace.ts';
import { PREDATORS, TRACE } from '../tuning.ts';
import { blankReader } from './predator.ts';
import type { Predator, Visit } from './predator.ts';

const HABITS = PREDATORS.spider;
const blank = blankReader();

/** Reads how old a trail is, where there is something to hang a web on; stays while ants go by (§6.2). */
export const spider: Predator = {
  kind: 'spider',
  measure: 'age',
  threshold: TRACE.thresholds.age,
  habits: HABITS,
  places: ({ terrain }) => terrain.length,
  cellOf: (_map, cell) => cell,
  sense(state) {
    const weavable = weavableCells(state.map);
    const taken = state.predators.spider.visits;
    const { usedSince } = state.scents;
    const ages = blank(weavable.length);
    for (let cell = 0; cell < ages.length; cell++) {
      if (usedSince[cell] < 0 || weavable[cell] === 0) continue;
      if (!taken.some((web) => gap(state.map, web.cell, cell) < HABITS.spacing)) ages[cell] = ageAt(state, cell);
    }
    return ages;
  },
  aim: (_state, cell) => cell,
  stillWorth: (state, { cell }) =>
    cellsWithin(state.map, cell, HABITS.feels).some((near) => ageAt(state, near) >= TRACE.thresholds.age),
  act(state, web) {
    letGo(state, web);
    // `from` is where an ant has already set foot: it gets stuck inside the web, not on its way to it.
    const here = state.ants.filter((ant) => gap(state.map, ant.from, web.cell) <= HABITS.radius);
    const known = new Set(web.inside);
    web.inside = here.map((ant) => ant.id);
    for (const ant of here) {
      if (known.has(ant.id) || ant.goal === 'flee') continue;
      web.passes++;
      // The first to come in is always caught: the player sees at once what the web is for.
      const caught = state.tick >= web.readyTick && (web.passes >= HABITS.oneIn || (web.prey === 0 && web.readyTick === 0));
      web.held.push({ ant: ant.id, untilTick: state.tick + (caught ? HABITS.seizeTicks : HABITS.tangleTicks), caught });
      if (!caught) continue;
      web.passes = 0;
      web.readyTick = state.tick + HABITS.wrapTicks;
    }
    // A stray scout is not worth staying for: there has to be a trail.
    if (cellsWithin(state.map, web.cell, HABITS.feels).some((near) => ageAt(state, near) > 0)) web.lastWorthTick = state.tick;
    return state.tick - web.lastWorthTick < HABITS.staysTicks;
  },
};

/** Ends the struggle of the ants whose time has come: the one caught dies, the others walk on. */
function letGo(state: GameState, web: Visit): void {
  const before = web.held;
  web.held = [];
  for (const hold of before) {
    const ant = state.ants.find(({ id }) => id === hold.ant);
    // A bird may have taken it, or a fright may have set it free.
    if (!ant || (!hold.caught && ant.goal === 'flee')) continue;
    if (state.tick < hold.untilTick) {
      web.held.push(hold);
    } else if (hold.caught) {
      dies(state, ant, 'spider');
      countLater(state, 'webCaught', web.entry);
      web.prey++;
    }
  }
}

const known = new WeakMap<GameMap, Uint8Array>();

/** 1 where a web can hang: next to grass or roots, and not right on the doorstep of the nest. */
export function weavableCells(map: GameMap): Uint8Array {
  let cells = known.get(map);
  if (cells) return cells;
  cells = Uint8Array.from(map.terrain, (_kind, cell) => {
    if (!isPassable(map, cell) || gap(map, cell, map.nest) < HABITS.nestGap) return 0;
    const holds = (near: number) => map.terrain[near] === Terrain.grass || map.terrain[near] === Terrain.root;
    return Number(cellsWithin(map, cell, HABITS.hangsWithin).some(holds));
  });
  known.set(map, cells);
  return cells;
}
