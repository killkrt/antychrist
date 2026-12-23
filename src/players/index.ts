import type { GameState } from '../sim/game.ts';
import { xOf, yOf } from '../sim/map.ts';
import { PAINTS } from '../sim/player.ts';
import type { PlayerOrder } from '../sim/player.ts';
import { createRng, intBetween, nextFloat, pick } from '../sim/rng.ts';
import { PHEROMONE } from '../sim/tuning.ts';

/** An automatic player: looks at the game before each tick and says what to do. */
export type AutoPlayer = (state: Readonly<GameState>) => PlayerOrder[];

/** Does nothing: shows what the colony manages by itself. */
const none: AutoPlayer = () => [];

/** Lays scents with no plan, anywhere, spending all its Essence: shows whether painting at all is an advantage. */
const random: AutoPlayer = (state) => {
  // Drawn from the seed and the tick alone, so the same game always gets the same strokes.
  const rng = createRng(state.seed, 1000 + state.tick);
  if (state.essence < RANDOM.stroke[1] || nextFloat(rng) > RANDOM.chance) return [];
  const { map } = state;
  const start = intBetween(rng, [0, map.terrain.length - 1]);
  if (state.essence >= PHEROMONE.alarmCost && nextFloat(rng) < RANDOM.alarmShare) return [{ type: 'alarm', cell: start }];
  const [dx, dy] = pick(rng, DIRECTIONS);
  const cells: number[] = [];
  for (let i = intBetween(rng, RANDOM.stroke); i > 0; i--) {
    const x = xOf(map, start) + dx * i;
    const y = yOf(map, start) + dy * i;
    if (x >= 0 && y >= 0 && x < map.size && y < map.size) cells.push(y * map.size + x);
  }
  return cells.length > 0 ? [{ type: 'paint', pheromone: pick(rng, PAINTS), cells }] : [];
};

const RANDOM = { chance: 0.05, stroke: [6, 24], alarmShare: 0.2 } as const;
const DIRECTIONS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;

export const PLAYERS = { none, random } as const satisfies Record<string, AutoPlayer>;
export type PlayerName = keyof typeof PLAYERS;
