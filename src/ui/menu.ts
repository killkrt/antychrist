import { momentAt } from '../sim/clock.ts';
import type { GameState } from '../sim/game.ts';
import { button, element, picture } from './dom.ts';
import type { IconName } from './icons.ts';
import { endingSheet } from './ending.ts';
import { SLOTS } from './savedGame.ts';
import type { SaveLabel, Slot } from './savedGame.ts';
import type { Settings } from './settings.ts';
import { STRINGS } from './strings.ts';

export interface MenuActions {
  /** The saved game, if one can be continued. */
  saved(): GameState | null;
  settings(): Settings;
  changeSettings(settings: Settings): void;
  /** The hints already read will be given again. */
  startHintsOver(): void;
  start(seed: number): void;
  continueSaved(): void;
  labelOf(slot: Slot): SaveLabel | null;
  /** False when there was no room. */
  save(slot: Slot): boolean;
  /** False when what is there cannot be read. */
  load(slot: Slot): boolean;
  clear(slot: Slot): void;
  resume(): void;
  leave(): void;
}

type Page = () => HTMLElement;

/** Main menu, pause menu, settings and ending: one sheet over the living diorama. */
export function createMenu(actions: MenuActions) {
  const root = element('div', 'menu');
  root.hidden = true;
  /** Pages under the one shown; going back returns to the last. */
  let under: Page[] = [];
  let current: Page | null = null;

  function show(page: Page): void {
    current = page;
    root.hidden = false;
    root.replaceChildren(page());
    // Before the first click or key, a highlighted choice would only look odd.
    if (navigator.userActivation.hasBeenActive) root.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
  }
  function open(page: Page): void {
    if (current) under.push(current);
    show(page);
  }
  function openFirst(page: Page, veil: 'title' | 'pause'): void {
    under = [];
    root.dataset.veil = veil;
    show(page);
  }
  function back(): boolean {
    const page = under.pop();
    if (page) show(page);
    return page !== undefined;
  }
  function close(): void {
    under = [];
    current = null;
    root.hidden = true;
    root.replaceChildren();
  }

  const choice = (name: IconName, label: string, onClick: () => void, hint?: string) =>
    button('choice', onClick, picture(name, 28), element('span', '', label, ...(hint ? [element('small', '', hint)] : [])));
  const backButton = () => choice('close', STRINGS.menu.back, () => back());
  const first = (made: HTMLElement) => {
    made.dataset.first = '';
    return made;
  };

  const mainPage: Page = () => {
    const saved = actions.saved();
    const choices: HTMLElement[] = [];
    if (saved) {
      const { day, season } = momentAt(saved.tick);
      const hint = STRINGS.menu.continueHint(day, STRINGS.seasons[season], saved.seed);
      choices.push(choice('resume', STRINGS.menu.continue, actions.continueSaved, hint));
    }
    choices.push(choice('newGame', STRINGS.menu.newGame, () => open(newGamePage)));
    if (SLOTS.some((slot) => actions.labelOf(slot))) choices.push(choice('load', STRINGS.menu.load, () => open(loadPage)));
    choices.push(choice('settings', STRINGS.menu.settings, () => open(settingsPage)));
    first(choices[0]);
    return element('div', 'title', element('h1', '', STRINGS.title), element('p', '', STRINGS.subtitle), element('nav', 'choices', ...choices));
  };

  const pausePage: Page = () =>
    element(
      'div',
      'panel sheet wide',
      element(
        'div',
        '',
        element('h2', '', STRINGS.menu.paused),
        element(
          'nav',
          'choices',
          first(choice('resume', STRINGS.menu.resume, actions.resume)),
          choice('save', STRINGS.menu.save, () => open(savePage)),
          choice('load', STRINGS.menu.load, () => open(loadPage)),
          choice('settings', STRINGS.menu.settings, () => open(settingsPage)),
          choice('exit', STRINGS.menu.leave, actions.leave, STRINGS.menu.leaveHint),
        ),
      ),
      element(
        'div',
        'controls',
        element('h3', '', STRINGS.controls.title),
        element('dl', '', ...STRINGS.controls.list.flatMap(([key, effect]) => [element('dt', '', key), element('dd', '', effect)])),
      ),
    );

  const newGamePage: Page = () => {
    const input = element('input');
    input.id = 'seed';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.maxLength = 9;
    input.value = String(randomSeed());
    input.addEventListener('input', () => (input.value = input.value.replace(/\D/g, '')));
    const label = element('label', '', STRINGS.newGame.seed);
    label.htmlFor = input.id;
    const draw = button('key', () => (input.value = String(randomSeed())), picture('dice'));
    draw.title = STRINGS.newGame.draw;
    draw.setAttribute('aria-label', STRINGS.newGame.draw);
    const start = button('main', () => {}, STRINGS.newGame.start);
    start.type = 'submit';
    first(start);
    const form = element(
      'form',
      'panel sheet',
      element('h2', '', STRINGS.menu.newGame),
      label,
      element('div', 'seed', input, draw),
      element('p', 'note', STRINGS.newGame.seedHint),
      ...(actions.saved() ? [element('p', 'note warning', STRINGS.newGame.replaces)] : []),
      start,
      backButton(),
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      actions.start(input.value === '' ? randomSeed() : Number(input.value));
    });
    return form;
  };

  const settingsPage: Page = () => {
    const texts = STRINGS.settings;
    const row = <Name extends keyof Settings>(name: Name, label: string, choices: Record<Settings[Name], string>, hint?: string) => {
      const options = (Object.keys(choices) as Settings[Name][]).map((value) => {
        const option = button('option', () => {
          actions.changeSettings({ ...actions.settings(), [name]: value });
          for (const other of options) other.setAttribute('aria-pressed', String(other === option));
        }, choices[value]);
        option.setAttribute('aria-pressed', String(actions.settings()[name] === value));
        return option;
      });
      const group = element('div', 'options', ...options);
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', label);
      return element('div', 'setting', element('div', '', label, ...(hint ? [element('p', 'note', hint)] : [])), group);
    };
    const hints = row('hints', texts.hints, texts.onOff, texts.hintsHint);
    const again = button('option', () => {
      actions.startHintsOver();
      // Whoever asks for them wants to see them: the first choice is «on».
      hints.querySelector<HTMLElement>('.option')!.click();
      again.textContent = texts.startedOver;
    }, texts.startOver);
    return element(
      'div',
      'panel sheet',
      element('h2', '', STRINGS.menu.settings),
      row('picture', texts.picture, texts.pictureChoices, texts.pictureHint),
      row('softEdges', texts.softEdges, texts.onOff, texts.softEdgesHint),
      row('textSize', texts.textSize, texts.textSizeChoices),
      hints,
      element('div', 'setting', element('div', '', texts.hintsAgain), element('div', 'options', again)),
      element(
        'section',
        'part',
        element('h3', '', texts.sounds),
        row('soundAmbience', texts.soundAmbience, texts.volumes),
        row('soundDangers', texts.soundDangers, texts.volumes),
        row('soundTouches', texts.soundTouches, texts.volumes),
      ),
      element(
        'section',
        'part',
        element('h3', '', texts.stops),
        element('p', 'note', texts.stopsHint),
        row('stopPredator', texts.stopPredator, texts.onOff),
        row('stopRival', texts.stopRival, texts.onOff),
        row('stopRain', texts.stopRain, texts.onOff),
        row('stopHunger', texts.stopHunger, texts.onOff),
      ),
      first(backButton()),
    );
  };

  /** The places for saved games: to write in one, or to take one up again. */
  const slotsPage = (saving: boolean): Page => () => {
    const texts = STRINGS.saves;
    const notice = element('p', 'note warning');
    notice.hidden = true;
    const say = (text: string) => {
      notice.textContent = text;
      notice.hidden = false;
    };
    const again = () => show(slotsPage(saving));
    const rows = SLOTS.map((slot) => {
      const label = actions.labelOf(slot);
      if (!label && !saving) return null;
      const name = label ? texts.game(label.day, STRINGS.seasons[label.season], label.workers) : texts.empty;
      const details = label ? texts.details(label.seed, whenSaved(label.savedAt)) : texts.place(slot);
      let sure = false;
      const made = choice(label ? label.season : 'save', name, () => {
        if (!saving) {
          if (!actions.load(slot)) say(texts.broken);
          return;
        }
        if (label && !sure) {
          // A second press is asked for before anything is lost.
          sure = true;
          made.querySelector('small')!.textContent = texts.replaceHint;
          made.classList.add('sure');
          return;
        }
        if (actions.save(slot)) again();
        else say(texts.failed);
      }, details);
      const row = element('div', 'slot', made);
      if (label) {
        let certain = false;
        const remove = button('key', () => {
          if (certain) {
            actions.clear(slot);
            again();
            return;
          }
          certain = true;
          remove.classList.add('sure');
          remove.title = texts.removeSure;
          remove.replaceChildren(texts.removeSure);
        }, picture('remove', 22));
        remove.title = texts.remove;
        remove.setAttribute('aria-label', `${texts.remove}: ${name}`);
        row.append(remove);
      }
      return row;
    }).filter((row) => row !== null);
    if (rows.length === 0) say(texts.none);
    return element(
      'div',
      'panel sheet slots',
      element('h2', '', saving ? STRINGS.menu.save : STRINGS.menu.load),
      element('div', 'choices', ...rows),
      notice,
      first(backButton()),
    );
  };
  const savePage = slotsPage(true);
  const loadPage = slotsPage(false);

  const endingPage = (state: GameState): Page => () =>
    endingSheet(
      state,
      element(
        'nav',
        'choices across',
        first(choice('newGame', STRINGS.menu.newGame, () => open(newGamePage))),
        choice('repeat', STRINGS.ending.again, () => actions.start(state.seed)),
        choice('exit', STRINGS.menu.leaveEnded, actions.leave),
      ),
    );

  return {
    root,
    get isOpen(): boolean {
      return current !== null;
    },
    openMain: () => openFirst(mainPage, 'title'),
    openPause: () => openFirst(pausePage, 'pause'),
    openEnding: (state: GameState) => openFirst(endingPage(state), 'pause'),
    back,
    close,
  };
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000);
}

const WHEN = new Intl.DateTimeFormat('it', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const whenSaved = (time: number) => WHEN.format(time);
