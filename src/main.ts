import { isYearOver, momentAt } from './sim/clock.ts';
import { advance, createGame } from './sim/game.ts';
import { SPEEDS } from './sim/tuning.ts';
import { createFlatMap } from './ui/flatMap.ts';
import { Pacer } from './ui/pacer.ts';
import type { Speed } from './ui/pacer.ts';
import { STRINGS } from './ui/strings.ts';
import './ui/page.css';

const state = createGame(chosenSeed());
const pacer = new Pacer();

document.title = STRINGS.title;
const canvas = document.createElement('canvas');
const draw = createFlatMap(canvas, state.map);
const clock = document.createElement('p');
const bar = document.createElement('nav');

const speedButtons = (Object.keys(SPEEDS) as Speed[]).map((speed) => {
  const button = addButton(STRINGS.speeds[speed], () => {
    pacer.speed = speed;
    markSpeed();
  });
  return { speed, button };
});
addButton(STRINGS.newMap, () => {
  location.search = `?seed=${randomSeed()}`;
});
const seedLabel = document.createElement('span');
seedLabel.textContent = STRINGS.seed(state.seed);
bar.append(seedLabel);
document.body.append(clock, bar, canvas);
markSpeed();

let last = performance.now();
requestAnimationFrame(function frame(now) {
  for (let ticks = pacer.ticksFor(now - last); ticks > 0; ticks--) advance(state);
  last = now;
  const { day, phase, season } = momentAt(state.tick);
  clock.textContent = isYearOver(state.tick)
    ? STRINGS.yearOver
    : STRINGS.moment(day, STRINGS.phases[phase], STRINGS.seasons[season]);
  draw(state);
  requestAnimationFrame(frame);
});

function addButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.textContent = label;
  button.addEventListener('click', onClick);
  bar.append(button);
  return button;
}

function markSpeed(): void {
  for (const { speed, button } of speedButtons) button.setAttribute('aria-pressed', String(speed === pacer.speed));
}

/** `?seed=7` in the address opens that map; without it the map is a new one. */
function chosenSeed(): number {
  const text = new URLSearchParams(location.search).get('seed');
  return text !== null && /^\d+$/.test(text) && Number(text) <= 0xffffffff ? Number(text) : randomSeed();
}

function randomSeed(): number {
  return Math.floor(Math.random() * 1_000_000);
}
