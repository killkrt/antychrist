import type { GameState } from '../sim/game.ts';
import { signalsAt } from '../sim/predators/index.ts';
import type { PredatorKind, Visit } from '../sim/predators/predator.ts';
import { button, element, picture, setText } from './dom.ts';
import { STRINGS } from './strings.ts';

/** Seconds it stays in sight. */
const STAYS = 6;

/** The line that says a predator has just given its signal, wherever the view is. */
export function createAlert(goTo: (cell: number) => void) {
  let last: { kind: PredatorKind; visit: Visit } | null = null;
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
    if (last) goTo(last.visit.cell);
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
    /** Call it after each tick. Returns true when a signal has just begun. */
    notice(state: GameState, fast: boolean): boolean {
      const signal = signalsAt(state).at(-1);
      if (!signal) return false;
      last = signal;
      left = STAYS;
      holder.replaceChildren(picture(signal.kind, 28));
      setText(text, STRINGS.alert[signal.kind]);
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
