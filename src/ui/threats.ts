import { explain } from '../narrative/index.ts';
import { momentAt } from '../sim/clock.ts';
import type { GameState } from '../sim/game.ts';
import { causeAt, isInSeason, keenest, PREDATOR_KINDS, PREDATOR_LIST } from '../sim/predators/index.ts';
import type { Cause, PredatorKind } from '../sim/predators/predator.ts';
import { button, element, picture, setText } from './dom.ts';
import { levelOf } from './levels.ts';
import type { Level } from './levels.ts';
import { STRINGS } from './strings.ts';

/** A predator, what drew it, and until when it was making up its mind (null: it still is). */
export interface Question {
  kind: PredatorKind;
  cause: Cause;
  until: number | null;
}

const TEXTS = STRINGS.threats;
/** From this much attention on, a predator is said to keep an eye on the ants. */
const WATCHING = 0.5;

/** The predators about, how much each has noticed, and why (CONCEPT §9). `goTo` moves the view to a cell. */
export function createThreats(goTo: (cell: number) => void) {
  let state: GameState | null = null;
  let shownTick = -1;
  /** Which of its visits was shown last: pressing again goes to the next. */
  const turns: Record<PredatorKind, number> = { bird: 0, spider: 0, fly: 0 };
  let asked: Question | null = null;

  const rows = PREDATOR_KINDS.map((kind) => {
    const status = element('span', 'note level');
    const filled = element('i');
    const gauge = element('div', 'gauge', filled);
    gauge.title = TEXTS.attention;
    const place = button('threat', () => {
      const question = nextQuestion(kind);
      if (question) goTo(question.cause.cell);
      place.blur();
    }, picture(kind, 30), element('span', '', element('strong', '', TEXTS.names[kind]), status, gauge));
    place.title = TEXTS.show;
    const why = button('why', () => {
      turns[kind] = Math.max(0, turns[kind] - 1);
      const question = nextQuestion(kind);
      if (question) open(question);
      why.blur();
    }, TEXTS.why);
    return { kind, root: element('div', 'row', place, why), place, status, filled, why };
  });
  const list = element('section', 'panel threats', element('h2', '', TEXTS.title), ...rows.map(({ root }) => root));
  const answer = element('section', 'panel answer');
  answer.hidden = true;
  const root = element('aside', 'left-side', list, answer);

  /** What a predator is after: what it has come for, or else what it is looking at. */
  function questions(kind: PredatorKind): Question[] {
    if (!state) return [];
    const come = state.predators[kind].visits.map(({ cause, tick }) => ({ kind, cause, until: tick }));
    if (come.length > 0) return come.reverse();
    const best = keenest(state, kind);
    if (!best) return [];
    return [{ kind, cause: causeAt(state, kind, best.place, PREDATOR_LIST[kind].sense(state)[best.place]), until: null }];
  }
  function nextQuestion(kind: PredatorKind): Question | undefined {
    const all = questions(kind);
    return all[turns[kind]++ % Math.max(1, all.length)];
  }

  function open(question: Question): void {
    asked = question;
    const { kind, cause, until } = question;
    const { reason, value, since, worse, advice } = explain(kind, cause, until ?? state!.tick);
    const close = button('key', shut, picture('close', 20));
    close.title = TEXTS.close;
    close.setAttribute('aria-label', TEXTS.close);
    const filled = element('i');
    const share = cause.value / cause.threshold;
    filled.style.width = `${Math.min(1, share * MARK) * 100}%`;
    const gauge = element('div', 'gauge marked', filled);
    gauge.style.setProperty('--mark', `${MARK * 100}%`);
    const measure = element('div', 'measured', picture(cause.measure, 24), element('div', '', gauge, element('p', '', value)));
    measure.dataset.level = levelOf(share);
    const show = button('option', () => {
      goTo(cause.cell);
      show.blur();
    }, TEXTS.show);
    answer.replaceChildren(
      element('header', '', picture(kind, 28), element('h2', '', TEXTS.whyTitle[kind]), close),
      element('p', '', reason),
      measure,
      element('p', 'note', since),
      ...worse.map((line) => element('p', 'note warning', line)),
      element('p', 'advice', element('strong', '', TEXTS.avoid[kind]), advice),
      show,
    );
    answer.hidden = false;
  }
  function shut(): void {
    asked = null;
    answer.hidden = true;
  }

  function statusOf(now: GameState, kind: PredatorKind): { text: string; share: number; level: Level } {
    const { visits } = now.predators[kind];
    if (visits.some((visit) => visit.stage === 'signal')) return { text: TEXTS.signal[kind], share: 1, level: 'over' };
    if (visits.length > 0) {
      const prey = visits.reduce((sum, visit) => sum + visit.prey, 0);
      return { text: kind === 'spider' ? TEXTS.webs(visits.length, prey) : TEXTS[kind], share: 1, level: 'over' };
    }
    const share = keenest(now, kind)?.attention ?? 0;
    if (!PREDATOR_LIST[kind].habits.looks.includes(momentAt(now.tick).phase)) return { text: TEXTS.asleep[kind], share, level: 'calm' };
    if (share === 0) return { text: TEXTS.unaware, share, level: 'calm' };
    if (share < WATCHING) return { text: TEXTS.glancing, share, level: 'calm' };
    return { text: share === 1 && kind === 'spider' ? TEXTS.waitsForDusk : TEXTS.watching, share, level: 'near' };
  }

  return {
    root,
    open,
    /** Closes the answer; false when there was none to close. */
    shut(): boolean {
      const wasOpen = asked !== null;
      shut();
      return wasOpen;
    },
    update(now: GameState): void {
      if (state === now && shownTick === now.tick) return;
      if (state !== now) shut();
      state = now;
      shownTick = now.tick;
      for (const { kind, root: row, status, filled, why, place } of rows) {
        row.hidden = !isInSeason(kind, now.tick);
        if (row.hidden) continue;
        const { text, share, level } = statusOf(now, kind);
        row.dataset.level = level;
        setText(status, text);
        filled.style.width = `${share * 100}%`;
        const nothing = share === 0;
        place.disabled = nothing;
        why.style.visibility = nothing ? 'hidden' : '';
      }
    },
  };
}

/** Where the threshold stands on the gauge, as in the legend of the views. */
const MARK = 2 / 3;
