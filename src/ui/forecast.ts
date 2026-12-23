import { lasting } from '../narrative/index.ts';
import { DAYS_PER_YEAR, momentAt, TICKS_PER_DAY } from '../sim/clock.ts';
import { ticksToLive } from '../sim/food.ts';
import type { FoodSource } from '../sim/food.ts';
import type { GameState } from '../sim/game.ts';
import { WINTER } from '../sim/tuning.ts';
import { isFloodTime, isRaining, isScorching } from '../sim/weather.ts';
import type { Sky } from '../sim/weather.ts';
import { wouldSurvive } from '../sim/winter.ts';
import { button, element, picture, setText } from './dom.ts';
import type { IconName } from './icons.ts';
import { STRINGS } from './strings.ts';

const TEXTS = STRINGS.forecast;
/** Food is worth a line when it has less than this left, in ticks. */
const EXPIRING = 1.5 * TICKS_PER_DAY;
/** The winter line is always there; it turns to a warning only from this many days before. */
const WINTER_IN_SIGHT = 12;
const MOST_FOOD = 3;

/** Weather of today and tomorrow, food about to be lost, and the winter (CONCEPT §9). `goTo` moves the view to a cell. */
export function createForecast(goTo: (cell: number) => void) {
  let shownTick = -1;
  let shownGame: GameState | null = null;
  const today = skyBox(TEXTS.today);
  const tomorrow = skyBox(TEXTS.tomorrow);
  const list = element('ul');
  const winter = element('div', 'winter-line');
  const winterText = element('span');
  const winterNote = element('small');
  winter.append(picture('winter', 22), element('span', '', winterText, winterNote));
  winter.title = TEXTS.winterHint(WINTER.minWorkers);
  const root = element('section', 'panel forecast', element('h2', '', TEXTS.title), element('div', 'skies', today.root, tomorrow.root), list, winter);
  const lines = new Map<number, { root: HTMLElement; note: HTMLElement }>();

  function lineFor(source: FoodSource) {
    const note = element('small');
    const made = button('entry', () => {
      goTo(source.cell);
      made.blur();
    }, picture(source.kind, 22), element('span', '', TEXTS.food[source.kind], note));
    made.title = STRINGS.threats.show;
    return { root: element('li', '', made), note };
  }

  return {
    root,
    update(state: GameState): void {
      if (shownGame === state && shownTick === state.tick) return;
      if (shownGame !== state) {
        list.replaceChildren();
        lines.clear();
      }
      shownGame = state;
      shownTick = state.tick;
      const { weather } = state;
      const now = isRaining(state) ? TEXTS.now.rain : isFloodTime(state) ? TEXTS.now.flood : isScorching(state) ? TEXTS.now.heat : null;
      today.show(weather.today.sky, now);
      tomorrow.show(weather.tomorrow.sky, null);

      // Nobody can lose what was never found.
      const expiring = state.food
        .filter((source) => source.found)
        .map((source) => ({ source, left: ticksToLive(state, source) ?? Infinity }))
        .filter(({ left }) => left < EXPIRING)
        .sort((a, b) => a.left - b.left)
        .slice(0, MOST_FOOD);
      for (const [id, line] of lines) {
        if (expiring.some(({ source }) => source.id === id)) continue;
        line.root.remove();
        lines.delete(id);
      }
      for (const { source, left } of expiring) {
        let line = lines.get(source.id);
        if (!line) {
          lines.set(source.id, (line = lineFor(source)));
          list.append(line.root);
        }
        setText(line.note, TEXTS[source.kind === 'fruit' ? 'fruit' : 'honeydew'](lasting(left)));
      }

      const days = DAYS_PER_YEAR - momentAt(state.tick).day;
      const fed = wouldSurvive(state);
      setText(winterText, `${TEXTS.winter} ${TEXTS.winterIn(days)}`);
      setText(winterNote, TEXTS.winterFed(fed, WINTER.minWorkers));
      winter.dataset.level = days >= WINTER_IN_SIGHT ? 'calm' : fed < WINTER.minWorkers ? 'over' : fed < WINTER.minWorkers * 1.5 ? 'near' : 'calm';
    },
  };
}

function skyBox(label: string) {
  const holder = element('span', 'holder');
  const name = element('strong');
  const note = element('small');
  const root = element('div', 'sky', holder, element('span', '', element('small', '', label), name, note));
  let shown: IconName | null = null;
  return {
    root,
    show(sky: Sky, now: string | null): void {
      if (shown !== sky) {
        holder.replaceChildren(picture(sky, 28));
        shown = sky;
        setText(name, TEXTS.sky[sky]);
        root.title = TEXTS.skyHint[sky];
        root.dataset.sky = sky;
      }
      setText(note, now ?? '');
      note.hidden = now === null;
    },
  };
}
