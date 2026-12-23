import '@fontsource-variable/figtree';
import '@fontsource/young-serif';
import { TICKS_PER_DAY } from './sim/clock.ts';
import { advance, createGame } from './sim/game.ts';
import type { GameState } from './sim/game.ts';
import { gap } from './sim/map.ts';
import { act } from './sim/player.ts';
import { PREDATOR_KINDS } from './sim/predators/index.ts';
import type { Measure } from './sim/trace.ts';
import { createAlert } from './ui/alert.ts';
import { BRUSH_SIZES, createBrush } from './ui/brush.ts';
import type { BrushSize, Tool } from './ui/brush.ts';
import { createChronicle, predatorOf } from './ui/chronicle.ts';
import { element } from './ui/dom.ts';
import { createForecast } from './ui/forecast.ts';
import { createHud } from './ui/hud.ts';
import { createMenu } from './ui/menu.ts';
import { Pacer } from './ui/pacer.ts';
import type { Speed } from './ui/pacer.ts';
import { onClickCell } from './ui/clicks.ts';
import { createPointerLabel } from './ui/pointerLabel.ts';
import './ui/page.css';
import { clearSlot, labelOf, loadGame, loadSlot, storeGame, storeInSlot } from './ui/savedGame.ts';
import { loadSettings, storeSettings } from './ui/settings.ts';
import type { Settings } from './ui/settings.ts';
import { STRINGS } from './ui/strings.ts';
import { createThreats } from './ui/threats.ts';
import { createTools, MEASURE_KEYS, TOOL_KEYS } from './ui/tools.ts';
import { createStage } from './ui/world/stage.ts';
import type { Stage } from './ui/world/stage.ts';

const SPEED_KEYS: Record<string, Speed> = { Digit1: 'normal', Digit2: 'fast', Digit3: 'fastest' };
const byKey = <Name extends string>(keys: Record<Name, string>) =>
  Object.fromEntries((Object.entries(keys) as [Name, string][]).map(([name, letter]) => [`Key${letter}`, name])) as Record<string, Name>;
const TOOL_BY_KEY = byKey(TOOL_KEYS);
const MEASURE_BY_KEY = byKey(MEASURE_KEYS);
/** The colony that lives behind the main menu, already busy when it is first seen. */
const SHOWCASE = { seed: 42, tick: 10 * TICKS_PER_DAY + 40 };

/** Seconds of winter before the end screen. */
const SNOWFALL = 5;

/** A click this close to a predator, in cells, is a question about it. */
const CLICK_REACH = 3.5;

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
  /** The game was already still when the menu opened, and stays so when it closes. */
  let stillBeforeMenu = false;
  let ended = false;
  /** Seconds of snow left before the end screen. */
  let snowing = 0;

  const hud = createHud({ setSpeed, openMenu: pause, goHome: () => stage.camera.recentre() });
  const brush = createBrush(canvas, stage, () => state, hud.lackEssence);
  const tools = createTools({ take, resize, toggle });
  const measures = new Set<Measure>();
  const label = createPointerLabel(canvas, stage);
  const goTo = (cell: number) => stage.goTo(cell);
  const threats = createThreats(goTo);
  const alert = createAlert(goTo);
  const chronicle = createChronicle((entry) => {
    goTo(entry.cell);
    const kind = predatorOf(entry);
    if (kind && entry.cause) threats.open({ kind, cause: entry.cause, at: entry.cell, until: state.chronicle[entry.origin ?? entry.id].tick });
    else threats.shut();
  });
  const forecast = createForecast(goTo);
  const boards = element('div', 'boards', threats.root, element('aside', 'right-side', forecast.root, chronicle.root));
  const season = element('div', 'winter-title', STRINGS.ending.passing);
  season.hidden = true;
  const inGame = [hud.root, tools.root, boards];
  onClickCell(canvas, stage, () => brush.tool === null && playing, (cell) => {
    for (const kind of PREDATOR_KINDS) {
      const visit = state.predators[kind].visits.find((each) => gap(state.map, each.cell, cell) <= CLICK_REACH);
      if (visit) threats.open({ kind, cause: visit.cause, at: visit.cell, until: visit.tick });
    }
  });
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
    labelOf,
    save: (slot) => storeInSlot(slot, state),
    load(slot) {
      const saved = loadSlot(slot);
      if (saved) enter(saved);
      return saved !== null;
    },
    clear: clearSlot,
    resume,
    leave() {
      storeGame(state);
      showMain();
    },
  });
  document.body.append(hud.root, boards, tools.root, alert.root, label.root, season, menu.root);
  take(null);
  applySettings(settings);

  const seed = chosenSeed();
  if (seed === null) showMain();
  else enter(createGame(seed));
  waiting.remove();

  function show(shown: GameState): void {
    state = shown;
    ended = false;
    stage.show(state);
    take(null);
    measures.clear();
    tools.showMeasures(measures);
    alert.clear();
    threats.shut();
    season.hidden = true;
  }
  function showMain(): void {
    const showcase = createGame(SHOWCASE.seed);
    while (showcase.tick < SHOWCASE.tick) advance(showcase);
    playing = false;
    show(showcase);
    for (const each of inGame) each.hidden = true;
    pacer.speed = 'normal';
    stage.camera.setIdle(true);
    menu.openMain();
  }
  function enter(game: GameState): void {
    playing = true;
    show(game);
    storeGame(state);
    for (const each of inGame) each.hidden = false;
    menu.close();
    stage.camera.setIdle(false);
    setSpeed('normal');
  }
  function take(tool: Tool | null): void {
    brush.take(tool);
    tools.showTool(tool, brush.size);
  }
  function resize(size: BrushSize): void {
    brush.resize(size);
    tools.showTool(brush.tool, size);
  }
  function toggle(measure: Measure): void {
    if (!measures.delete(measure)) measures.add(measure);
    stage.showMeasures(measures);
    tools.showMeasures(measures);
  }
  function pause(): void {
    take(null);
    stillBeforeMenu = pacer.speed === 'paused';
    setSpeed('paused');
    storeGame(state);
    stage.camera.setIdle(true);
    menu.openPause();
  }
  function resume(): void {
    menu.close();
    stage.camera.setIdle(false);
    if (!stillBeforeMenu) setSpeed(speedBeforePause);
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
  function checkEnding(seconds: number): void {
    if (!state.outcome) return;
    if (!playing) {
      showMain();
      return;
    }
    if (!ended) {
      ended = true;
      // A finished game is no longer the one to continue.
      storeGame(state);
      take(null);
      setSpeed('paused');
      stage.camera.setIdle(true);
      for (const each of inGame) each.hidden = true;
      // The snow falls for a while before the reckoning.
      const winter = state.outcome.kind !== 'extinct';
      season.hidden = !winter;
      snowing = winter ? SNOWFALL : 0;
    }
    if (menu.isOpen) return;
    snowing -= seconds;
    if (snowing > 0) return;
    season.hidden = true;
    menu.openEnding(state);
  }

  addEventListener('keydown', (event) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.code === 'Escape') {
      // The first press puts the brush down.
      if (!menu.isOpen && brush.tool) take(null);
      else if (!menu.isOpen && threats.shut()) return;
      else if (!menu.isOpen && ended) snowing = 0;
      else if (!menu.isOpen) pause();
      else if (!menu.back() && playing && !ended) resume();
    } else if (menu.isOpen || ended) {
      return;
    } else if (event.code === 'Space') {
      event.preventDefault();
      setSpeed(pacer.speed === 'paused' ? speedBeforePause : 'paused');
    } else if (event.code in SPEED_KEYS) {
      setSpeed(SPEED_KEYS[event.code]);
    } else if (event.code in TOOL_BY_KEY) {
      const tool = TOOL_BY_KEY[event.code];
      take(brush.tool === tool ? null : tool);
    } else if (event.code in MEASURE_BY_KEY) {
      toggle(MEASURE_BY_KEY[event.code]);
    } else if (event.code === 'KeyT') {
      alert.show();
    } else if (event.code === 'KeyZ') {
      const sizes = Object.keys(BRUSH_SIZES) as BrushSize[];
      resize(sizes[(sizes.indexOf(brush.size) + 1) % sizes.length]);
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
      if (!playing) continue;
      // A signal is only worth giving if there is time to answer it: no more ticks in this picture.
      const hurried = pacer.speed === 'fast' || pacer.speed === 'fastest';
      if (!alert.notice(state, hurried)) continue;
      if (hurried) {
        setSpeed('normal');
        break;
      }
    }
    checkEnding(elapsed / 1000);
    brush.update();
    hud.update(state);
    tools.update(stage.peaks);
    if (playing) {
      threats.update(state);
      chronicle.update(state);
      forecast.update(state);
      alert.update(elapsed / 1000, pacer.speed === 'paused');
    }
    stage.draw(state, pacer.fraction, elapsed / 1000);
    // After the picture, which is when the views have read the world.
    label.update(state, measures, brush.tool !== null);
    canvas.classList.remove('waiting');
    requestAnimationFrame(frame);
  });

  // For trying things out from the browser console, never in the built game.
  if (import.meta.env.DEV) Object.assign(window, { antychrist: { pacer, stage, advance, menu, act, get state() { return state; } } });
}

/** `?seed=7` in the address goes straight to that map. */
function chosenSeed(): number | null {
  const text = new URLSearchParams(location.search).get('seed');
  return text !== null && /^\d+$/.test(text) && Number(text) <= 0xffffffff ? Number(text) : null;
}
