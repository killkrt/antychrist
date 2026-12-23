import { momentAt } from '../sim/clock.ts';
import type { Phase } from '../sim/clock.ts';
import { workersOf } from '../sim/colony.ts';
import type { GameState } from '../sim/game.ts';
import { COLONY, SPEEDS } from '../sim/tuning.ts';
import { button, element, picture, setText } from './dom.ts';
import type { IconName } from './icons.ts';
import type { Speed } from './pacer.ts';
import { STRINGS } from './strings.ts';

const SPEED_ICONS: Record<Speed, IconName> = { paused: 'pause', normal: 'normal', fast: 'fast', fastest: 'fastest' };

export interface HudActions {
  setSpeed(speed: Speed): void;
  openMenu(): void;
  goHome(): void;
}

/** The bar at the top (CONCEPT §9). Essence joins it in M3, when it exists. */
export function createHud(actions: HudActions) {
  const phaseIcon = element('div', 'phase');
  const day = element('h1');
  const moment = element('p', 'note');
  const speeds = (Object.keys(SPEEDS) as Speed[]).map((speed) => {
    const made = button('key', () => press(made, () => actions.setSpeed(speed)), picture(SPEED_ICONS[speed]));
    made.title = STRINGS.speeds[speed];
    made.setAttribute('aria-label', STRINGS.speeds[speed]);
    return { speed, made };
  });
  const workers = readout('workers', STRINGS.workers);
  const brood = readout('brood', STRINGS.brood);
  brood.root.title = STRINGS.broodHint;
  const stores = readout('stores', STRINGS.stores);
  const filled = element('i');
  stores.root.append(element('div', 'gauge', filled));

  const home = button('key', () => press(home, actions.goHome), picture('home'));
  home.title = STRINGS.backToNest;
  home.setAttribute('aria-label', STRINGS.backToNest);
  const menu = button('key', () => press(menu, actions.openMenu), picture('menu'));
  menu.title = STRINGS.openMenu;
  menu.setAttribute('aria-label', STRINGS.openMenu);

  const root = element(
    'header',
    'hud',
    element('section', 'panel', phaseIcon, element('div', 'when', day, moment), element('div', 'keys', ...speeds.map(({ made }) => made))),
    element('section', 'panel', workers.root, brood.root, stores.root, element('div', 'keys', home, menu)),
  );
  let shownPhase: Phase | null = null;

  return {
    root,
    showSpeed(current: Speed): void {
      for (const { speed, made } of speeds) made.setAttribute('aria-pressed', String(speed === current));
    },
    update(state: GameState): void {
      const now = momentAt(state.tick);
      if (shownPhase !== now.phase) {
        shownPhase = now.phase;
        phaseIcon.replaceChildren(picture(now.phase, 34));
      }
      setText(day, STRINGS.day(now.day));
      setText(moment, STRINGS.moment(STRINGS.phases[now.phase], STRINGS.seasons[now.season]));
      const all = workersOf(state);
      const need = all * COLONY.comfortPerWorker;
      const kept = Math.floor(state.colony.stores);
      setText(workers.value, String(all));
      workers.root.title = STRINGS.workersHint(state.ants.length);
      setText(brood.value, String(state.colony.brood.length));
      setText(stores.value, STRINGS.outOf(kept, need));
      stores.root.title = STRINGS.storesHint(need);
      filled.style.width = `${need === 0 ? 0 : Math.min(100, Math.round((kept / need) * 100))}%`;
    },
  };
}

function readout(name: IconName, label: string) {
  const value = element('strong');
  const root = element('div', `readout ${name}`, picture(name, 28), element('div', '', value, element('span', 'note', label)));
  return { root, value };
}

/** Otherwise the space bar would press the button again instead of pausing. */
function press(made: HTMLButtonElement, action: () => void): void {
  action();
  made.blur();
}
