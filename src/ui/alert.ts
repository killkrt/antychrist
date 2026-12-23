import type { GameState } from '../sim/game.ts';
import { signalsAt } from '../sim/predators/index.ts';
import { button, element, picture, setText } from './dom.ts';
import type { IconName } from './icons.ts';
import { STRINGS } from './strings.ts';

/** Seconds it stays in sight. */
const STAYS = 6;

interface News {
  icon: IconName;
  text: string;
  cell: number;
}

/** What begins in this very tick and asks for an answer; the last one wins. */
function newsOf(state: GameState): News | null {
  const signal = signalsAt(state).at(-1);
  if (signal) return { icon: signal.kind, text: STRINGS.alert[signal.kind], cell: signal.visit.cell };
  const raid = state.predators.rival.visits.find(({ actedTick }) => actedTick === state.tick);
  if (raid) return { icon: 'rival', text: STRINGS.alert.raid, cell: raid.cell };
  if (state.weather.today.rainFrom === state.tick && state.tick > 0) return { icon: 'rain', text: STRINGS.alert.rain, cell: state.map.nest };
  return null;
}

/** The line that says what has just begun, wherever the view is. */
export function createAlert(goTo: (cell: number) => void) {
  let last: News | null = null;
  let left = 0;
  const holder = element('span', 'holder');
  const text = element('strong');
  const note = element('span', 'note', STRINGS.alert.slowed);
  const root = button('panel alert', () => {
    show();
    root.blur();
  }, holder, element('span', '', text, note), element('span', 'go', STRINGS.alert.show));
  root.hidden = true;

  function show(): void {
    if (last) goTo(last.cell);
    left = 0;
    root.hidden = true;
  }

  return {
    root,
    /** Goes to the last signal, even when the line is gone. */
    show,
    clear(): void {
      last = null;
      root.hidden = true;
    },
    /** Call it after each tick. Returns true when something has just begun. */
    notice(state: GameState, fast: boolean): boolean {
      const news = newsOf(state);
      if (!news) return false;
      last = news;
      left = STAYS;
      holder.replaceChildren(picture(news.icon, 28));
      setText(text, news.text);
      note.hidden = !fast;
      root.hidden = false;
      return true;
    },
    update(seconds: number, still: boolean): void {
      // While the world is still there is no hurry.
      if (root.hidden || still) return;
      left -= seconds;
      if (left <= 0) root.hidden = true;
    },
  };
}
