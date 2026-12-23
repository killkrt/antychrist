import { button, element, picture, setText } from './dom.ts';
import { hintOf } from './hints.ts';
import type { HintName } from './hints.ts';
import { STRINGS } from './strings.ts';

/** The card that explains something the first time it happens. It stays until the player closes it. */
export function createHintCard(close: () => void) {
  let shown: HintName | null = null;
  const holder = element('span', 'holder');
  const title = element('strong');
  const text = element('p');
  const done = button('option', () => {
    close();
    // Otherwise the space bar would press it again instead of pausing.
    done.blur();
  });
  done.title = STRINGS.hints.closeKey;
  const root = element('section', 'panel hint', holder, element('div', '', title, text), done);
  root.setAttribute('role', 'status');
  root.hidden = true;

  return {
    root,
    /** True when the hint in sight is not the one of before. */
    show(name: HintName | null, waiting: number): boolean {
      setText(done, waiting > 0 ? STRINGS.hints.next : STRINGS.hints.close);
      if (name === shown) return false;
      shown = name;
      root.hidden = name === null;
      if (name === null) return true;
      holder.replaceChildren(picture(hintOf(name).icon, 30));
      setText(title, STRINGS.hints.list[name].title);
      setText(text, STRINGS.hints.list[name].text);
      return true;
    },
  };
}
