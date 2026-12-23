import { tell } from '../narrative/index.ts';
import type { ChronicleEntry, EventKind } from '../sim/chronicle.ts';
import { isYearOver, momentAt } from '../sim/clock.ts';
import type { GameState } from '../sim/game.ts';
import type { PredatorKind } from '../sim/predators/predator.ts';
import { button, element, picture, setText } from './dom.ts';
import type { IconName } from './icons.ts';
import { STRINGS } from './strings.ts';

const TEXTS = STRINGS.chronicle;
/** Entries in sight while the chronicle is folded. */
const LATEST = 3;

const PREDATOR_OF: Partial<Record<EventKind, PredatorKind>> = {
  birdShadow: 'bird', birdStruck: 'bird', birdMissed: 'bird',
  webWeaving: 'spider', webReady: 'spider', webCaught: 'spider', webGivenUp: 'spider', webLeft: 'spider',
  flyHovering: 'fly', flyLanded: 'fly', flyGaveUp: 'fly', fliesArrived: 'fly', infectedDied: 'fly',
  rivalScout: 'rival', rivalLost: 'rival', rivalKnows: 'rival', raidComing: 'rival', raid: 'rival',
};
/** The ones that cost ants. */
const LOSSES: ReadonlySet<EventKind> = new Set(['birdStruck', 'webCaught', 'infectedDied', 'raidComing', 'raid', 'sunstroke', 'hunger', 'extinct', 'frozen']);

const ICON_OF: Partial<Record<EventKind, IconName>> = {
  pineShed: 'tree', cherryShed: 'tree', oakShed: 'tree',
  rainComing: 'forecast', rainStarted: 'rain', heatArrived: 'heat', sunstroke: 'heat', hunger: 'stores', thaw: 'spring', frozen: 'winter',
};

export function iconOf(entry: ChronicleEntry): IconName {
  return predatorOf(entry) ?? ICON_OF[entry.kind] ?? entry.food ?? 'workers';
}

export function predatorOf({ kind }: ChronicleEntry): PredatorKind | null {
  return PREDATOR_OF[kind] ?? null;
}

export function whenOf(entry: ChronicleEntry): string {
  if (isYearOver(entry.tick)) return STRINGS.seasons.winter;
  const { day, phase, phaseProgress } = momentAt(entry.tick);
  // «Giorno 4, giorno» would read badly.
  return TEXTS.when(day, phase !== 'day' ? STRINGS.phases[phase] : phaseProgress < 0.5 ? TEXTS.morning : TEXTS.afternoon);
}

/** What has happened, newest first; an entry takes the view to its place (CONCEPT §8, §9). */
export function createChronicle(choose: (entry: ChronicleEntry) => void) {
  let state: GameState | null = null;
  let shownTick = -1;
  let whole = false;
  let lines: { root: HTMLElement; text: HTMLElement; entry: ChronicleEntry }[] = [];
  const list = element('ol');
  const empty = element('p', 'note', TEXTS.empty);
  const fold = button('key', () => {
    whole = !whole;
    showFold();
    fold.blur();
  }, picture('chronicle', 22));
  const root = element('section', 'panel chronicle', element('header', '', element('h2', '', TEXTS.title), fold), empty, list);
  showFold();

  function showFold(): void {
    const label = whole ? TEXTS.less : TEXTS.more;
    fold.title = label;
    fold.setAttribute('aria-label', label);
    fold.setAttribute('aria-pressed', String(whole));
    root.classList.toggle('whole', whole);
    lines.forEach((line, i) => (line.root.hidden = !whole && i < lines.length - LATEST));
    list.scrollTop = 0;
  }

  function lineFor(entry: ChronicleEntry) {
    const text = element('span');
    const made = button('entry', () => {
      choose(entry);
      made.blur();
    }, picture(iconOf(entry), 22), element('span', '', element('small', '', whenOf(entry)), text));
    return { root: element('li', '', made), text, entry };
  }

  return {
    root,
    update(now: GameState): void {
      if (state === now && shownTick === now.tick) return;
      if (state !== now) {
        list.replaceChildren();
        lines = [];
      }
      state = now;
      shownTick = now.tick;
      const known = lines.length;
      for (const entry of now.chronicle.slice(known)) {
        const line = lineFor(entry);
        lines.push(line);
        list.prepend(line.root);
      }
      // Recent entries can still change: a shadow becomes a strike, a count grows.
      for (const { root: line, text, entry } of lines.slice(-RECENT)) {
        setText(text, tell(entry));
        line.classList.toggle('loss', LOSSES.has(entry.kind));
      }
      if (lines.length > known) {
        empty.hidden = true;
        if (!whole) for (const { root: line } of lines.slice(0, -LATEST)) line.hidden = true;
      }
    },
  };
}

/** No story goes on for longer than this many entries. */
const RECENT = 30;
