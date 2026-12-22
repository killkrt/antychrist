import { isYearOver, momentAt } from './sim/clock.ts';
import { workersOf } from './sim/colony.ts';
import { advance, createGame } from './sim/game.ts';
import { SPEEDS } from './sim/tuning.ts';
import { Pacer } from './ui/pacer.ts';
import type { Speed } from './ui/pacer.ts';
import { STRINGS } from './ui/strings.ts';
import { createWorldView } from './ui/worldView.ts';
import './ui/page.css';

const SPEED_KEYS: Record<string, Speed> = { Digit1: 'normal', Digit2: 'fast', Digit3: 'fastest' };

const state = createGame(chosenSeed());
const pacer = new Pacer();
let speedBeforePause: Speed = 'normal';

document.title = STRINGS.title;
const canvas = document.createElement('canvas');
const header = document.createElement('header');
const clock = addText(header);
const workers = addText(header);
const stores = addText(header);
const bar = document.createElement('nav');
const speedButtons = (Object.keys(SPEEDS) as Speed[]).map((speed) => ({
  speed,
  button: addButton(STRINGS.speeds[speed], () => setSpeed(speed)),
}));
addText(bar).textContent = STRINGS.seed(state.seed);
addButton(STRINGS.newMap, () => {
  location.search = `?seed=${randomSeed()}`;
});
header.append(bar);
const footer = document.createElement('footer');
addText(footer).textContent = STRINGS.help;
document.body.append(canvas, header, footer);

const view = createWorldView(canvas, state);
setSpeed('normal');
addEventListener('keydown', (event) => {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.code === 'Space') {
    event.preventDefault();
    setSpeed(pacer.speed === 'paused' ? speedBeforePause : 'paused');
  } else if (event.code in SPEED_KEYS) {
    setSpeed(SPEED_KEYS[event.code]);
  }
});

let last = performance.now();
requestAnimationFrame(function frame(now) {
  const elapsed = now - last;
  last = now;
  for (let ticks = pacer.ticksFor(elapsed); ticks > 0; ticks--) {
    if (ticks === 1) view.beforeLastTick(state);
    advance(state);
  }
  showReadout();
  view.draw(pacer.fraction, elapsed / 1000);
  requestAnimationFrame(frame);
});

// For trying things out from the browser console, never in the built game.
if (import.meta.env.DEV) Object.assign(window, { antychrist: { state, pacer } });

function showReadout(): void {
  const { day, phase, season } = momentAt(state.tick);
  const { extinctTick } = state.colony;
  if (extinctTick !== null) setText(clock, STRINGS.extinct(momentAt(extinctTick).day));
  else if (isYearOver(state.tick)) setText(clock, STRINGS.yearOver);
  else setText(clock, STRINGS.moment(day, STRINGS.phases[phase], STRINGS.seasons[season]));
  setText(workers, STRINGS.workers(workersOf(state), state.ants.length));
  setText(stores, STRINGS.stores(Math.floor(state.colony.stores)));
}

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function addText(parent: HTMLElement): HTMLElement {
  const text = document.createElement('p');
  parent.append(text);
  return text;
}

function addButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.textContent = label;
  button.addEventListener('click', () => {
    onClick();
    // Otherwise the space bar would press the button again instead of pausing.
    button.blur();
  });
  bar.append(button);
  return button;
}

function setSpeed(speed: Speed): void {
  if (speed === 'paused' && pacer.speed !== 'paused') speedBeforePause = pacer.speed;
  pacer.speed = speed;
  for (const entry of speedButtons) entry.button.setAttribute('aria-pressed', String(entry.speed === speed));
}

/** `?seed=7` in the address opens that map; without it the map is a new one. */
function chosenSeed(): number {
  const text = new URLSearchParams(location.search).get('seed');
  return text !== null && /^\d+$/.test(text) && Number(text) <= 0xffffffff ? Number(text) : randomSeed();
}

function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000);
}
