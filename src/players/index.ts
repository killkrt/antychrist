import type { GameState } from '../sim/game.ts';
import type { PlayerOrder } from '../sim/player.ts';

/** An automatic player: looks at the game before each tick and says what to do. */
export type AutoPlayer = (state: Readonly<GameState>) => PlayerOrder[];

/** Does nothing: shows what the colony manages by itself. */
const none: AutoPlayer = () => [];

export const PLAYERS = { none } as const satisfies Record<string, AutoPlayer>;
export type PlayerName = keyof typeof PLAYERS;
