import { button, element, picture, setText } from './dom.ts';
import type { News } from './news.ts';
import { STRINGS } from './strings.ts';

/** Seconds it stays in sight. */
const STAYS = 6;

/** The line that says what has just begun, wherever the view is. */
export function createAlert(goTo: (cell: number) => void) {
  let last: News | null = null;
  let left = 0;
  /** The note says that the game is still: true only until it goes on. */
  let stopped = false;
  const holder = element('span', 'holder');
  const text = element('strong');
  const note = element('span', 'note');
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
    /** `effect` is what the news has done to the pace of the game, if anything. */
    tell(news: News, effect: 'stopped' | 'slowed' | null): void {
      last = news;
      left = STAYS;
      stopped = effect === 'stopped';
      holder.replaceChildren(picture(news.icon, 28));
      setText(text, news.text);
      setText(note, effect ? STRINGS.alert[effect] : '');
      note.hidden = effect === null;
      root.hidden = false;
    },
    update(seconds: number, still: boolean): void {
      // While the world is still there is no hurry.
      if (root.hidden || still) return;
      if (stopped) note.hidden = true;
      left -= seconds;
      if (left <= 0) root.hidden = true;
    },
  };
}
