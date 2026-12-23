import { isDawnStart } from '../sim/clock.ts';
import { dailyNeed, isHungry } from '../sim/colony.ts';
import type { GameState } from '../sim/game.ts';
import { signalsAt } from '../sim/predators/index.ts';
import type { IconName } from './icons.ts';
import type { Warning } from './sound/files.ts';
import { STRINGS } from './strings.ts';

/** What can stop the game by itself (CONCEPT §4.1); each can be switched off. */
export type Stop = 'predator' | 'rival' | 'rain' | 'hunger';

export interface News {
  icon: IconName;
  text: string;
  cell: number;
  /** Null when the thing makes its own noise, as rain does. */
  sound: Warning | null;
  stop: Stop | null;
  /** There is little time to answer: at the higher speeds it would be gone. */
  urgent: boolean;
}

/** After hunger has been told, it is news again only once there has been food for this many days. */
const FED_DAYS = 2;

/** Looks at each tick for what has just begun. */
export function createWatch() {
  let hungry = false;
  return {
    /** Call it when another game is shown: what is already going on is not news. */
    restart(state: GameState): void {
      hungry = isHungry(state);
    },
    /** What begins in this very tick, the most pressing first. */
    look(state: GameState): News[] {
      const { alert } = STRINGS;
      const nest = state.map.nest;
      const news: News[] = signalsAt(state).map(({ kind, visit }) => ({
        icon: kind, text: alert[kind], cell: visit.cell, sound: kind === 'rival' ? 'scout' : kind, stop: kind === 'rival' ? 'rival' : 'predator', urgent: true,
      }));
      const raid = state.predators.rival.visits.find(({ actedTick }) => actedTick === state.tick);
      if (raid) news.push({ icon: 'rival', text: alert.raid, cell: raid.cell, sound: 'raid', stop: null, urgent: true });
      if (state.weather.today.rainFrom === state.tick && state.tick > 0) news.push({ icon: 'rain', text: alert.rain, cell: nest, sound: null, stop: null, urgent: true });
      if (!hungry && isHungry(state)) {
        hungry = true;
        news.push({ icon: 'stores', text: alert.hunger, cell: nest, sound: 'hunger', stop: 'hunger', urgent: true });
      } else if (hungry && state.colony.stores >= dailyNeed(state) * FED_DAYS) {
        hungry = false;
      }
      if (isDawnStart(state.tick) && state.weather.tomorrow.sky === 'rain') news.push({ icon: 'rain', text: alert.rainComing, cell: nest, sound: 'thunder', stop: 'rain', urgent: false });
      return news;
    },
  };
}
