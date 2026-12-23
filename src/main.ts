import '@fontsource-variable/figtree';
import '@fontsource/young-serif';
import { isYearOver, momentAt, TICKS_PER_DAY } from './sim/clock.ts';
import { workersOf } from './sim/colony.ts';
import { advance, createGame } from './sim/game.ts';
import type { GameState } from './sim/game.ts';
import { element } from './ui/dom.ts';
import { createHud } from './ui/hud.ts';
import { createMenu } from './ui/menu.ts';
import { Pacer } from './ui/pacer.ts';
import type { Speed } from './ui/pacer.ts';
import './ui/page.css';
import { loadGame, storeGame } from './ui/savedGame.ts';
import { loadSettings, storeSettings } from './ui/settings.ts';
import type { Settings } from './ui/settings.ts';
import { STRINGS } from './ui/strings.ts';
import { createStage } from './ui/world/stage.ts';
import type { Stage } from './ui/world/stage.ts';

const SPEED_KEYS: Record<string, Speed> = { Digit1: 'normal', Digit2: 'fast', Digit3: 'fastest' };
/** The colony that lives behind the main menu, already busy when it is first seen. */
const SHOWCASE = { seed: 42, tick: 10 * TICKS_PER_DAY + 40 };

document.title = STRINGS.title;
const canvas = element('canvas', 'waiting');
const waiting = element('div', 'loading', STRINGS.loading);
document.body.append(canvas, waiting);

createStage(canvas).then(play, (problem: unknown) => {
  console.error(problem);
  waiting.textContent = STRINGS.loadingFailed;
});

function play(stage: Stage): void {
  const pacer = new Pacer();
  let settings = loadSettings();
  let state: GameState;
  /** False while the world is only the backdrop of the main menu. */
  let playing = false;
  let speedBeforePause: Speed = 'normal';
  let ended = false;

  const hud = createHud({ setSpeed, openMenu: pause, goHome: () => stage.camera.recentre() });
  const menu = createMenu({
    saved: loadGame,
    settings: () => settings,
    changeSettings(changed) {
      settings = changed;
      storeSettings(settings);
      applySettings(settings);
    },
    start: (seed) => enter(createGame(seed)),
    continueSaved() {
      const saved = loadGame();
      if (saved) enter(saved);
    },
    resume,
    leave() {
      storeGame(state);
      showMain();
    },
  });
  document.body.append(hud.root, menu.root);
  applySettings(settings);

  const seed = chosenSeed();
  if (seed === null) showMain();
  else enter(createGame(seed));
  waiting.remove();

  function show(shown: GameState): void {
    state = shown;
    ended = false;
    stage.show(state);
  }
  function showMain(): void {
    const showcase = createGame(SHOWCASE.seed);
    while (showcase.tick < SHOWCASE.tick) advance(showcase);
    playing = false;
    show(showcase);
    hud.root.hidden = true;
    pacer.speed = 'normal';
    stage.camera.setIdle(true);
    menu.openMain();
  }
  function enter(game: GameState): void {
    playing = true;
    show(game);
    storeGame(state);
    hud.root.hidden = false;
    menu.close();
    stage.camera.setIdle(false);
    setSpeed('normal');
  }
  function pause(): void {
    setSpeed('paused');
    storeGame(state);
    stage.camera.setIdle(true);
    menu.openPause();
  }
  function resume(): void {
    menu.close();
    stage.camera.setIdle(false);
    setSpeed(speedBeforePause);
  }
  function setSpeed(speed: Speed): void {
    if (speed === 'paused' && pacer.speed !== 'paused') speedBeforePause = pacer.speed;
    pacer.speed = speed;
    hud.showSpeed(speed);
  }
  function applySettings({ picture, softEdges, textSize }: Settings): void {
    stage.setQuality({ sharpness: picture === 'high' ? 1.75 : 1.25, softEdges: softEdges === 'on' });
    document.documentElement.dataset.text = textSize;
  }
  function checkEnding(): void {
    const { extinctTick } = state.colony;
    if (ended || (extinctTick === null && !isYearOver(state.tick))) return;
    ended = true;
    if (!playing) {
      showMain();
      return;
    }
    storeGame(state);
    setSpeed('paused');
    stage.camera.setIdle(true);
    if (extinctTick === null) menu.openEnding(STRINGS.ending.yearOver, STRINGS.ending.yearOverText(workersOf(state)));
    else menu.openEnding(STRINGS.ending.extinct, STRINGS.ending.extinctText(momentAt(extinctTick).day));
  }

  addEventListener('keydown', (event) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === 'Escape') {
      if (!menu.isOpen) pause();
      else if (!menu.back() && playing && !ended) resume();
    } else if (menu.isOpen) {
      return;
    } else if (event.code === 'Space') {
      event.preventDefault();
      setSpeed(pacer.speed === 'paused' ? speedBeforePause : 'paused');
    } else if (event.code in SPEED_KEYS) {
      setSpeed(SPEED_KEYS[event.code]);
    }
  });
  // Closing the page is not losing the game.
  addEventListener('pagehide', () => {
    if (playing) storeGame(state);
  });

  let last = performance.now();
  requestAnimationFrame(function frame(now) {
    const elapsed = now - last;
    last = now;
    for (let ticks = pacer.ticksFor(elapsed); ticks > 0; ticks--) {
      if (ticks === 1) stage.beforeLastTick(state);
      advance(state);
      if (playing && state.tick % TICKS_PER_DAY === 0) storeGame(state);
    }
    checkEnding();
    hud.update(state);
    stage.draw(state, pacer.fraction, elapsed / 1000);
    canvas.classList.remove('waiting');
    requestAnimationFrame(frame);
  });

  // For trying things out from the browser console, never in the built game.
  if (import.meta.env.DEV) Object.assign(window, { antychrist: { pacer, stage, advance, menu, get state() { return state; } } });
}

/** `?seed=7` in the address goes straight to that map. */
function chosenSeed(): number | null {
  const text = new URLSearchParams(location.search).get('seed');
  return text !== null && /^\d+$/.test(text) && Number(text) <= 0xffffffff ? Number(text) : null;
}
