import { tell } from '../narrative/index.ts';
import type { ChronicleEntry, EventKind } from '../sim/chronicle.ts';
import { momentAt, SEASONS } from '../sim/clock.ts';
import type { Season } from '../sim/clock.ts';
import type { Killer } from '../sim/colony.ts';
import type { GameState } from '../sim/game.ts';
import { Terrain, xOf, yOf } from '../sim/map.ts';
import { WINTER } from '../sim/tuning.ts';
import { iconOf, predatorOf, whenOf } from './chronicle.ts';
import { element, picture } from './dom.ts';
import type { IconName } from './icons.ts';
import { STRINGS } from './strings.ts';

const TEXTS = STRINGS.ending;
const KILLER_ICONS: Record<Killer, IconName> = { bird: 'bird', spider: 'spider', fly: 'fly', rival: 'rival', heat: 'heat', hunger: 'stores', winter: 'winter' };
/** The roads of each season, in the order they are drawn. The same colours are in page.css. */
const ROAD_COLOURS: Record<Season, readonly [number, number, number]> = { spring: [158, 212, 106], summer: [255, 204, 92], autumn: [240, 116, 74] };
const PIXELS_PER_CELL = 6;
const MOST_MOMENTS = 6;
const MOST_MARKS = 12;

/** The end screen (CONCEPT §7): how it went, all the roads of the year, who ate whom, and the moments to remember. */
export function endingSheet(state: GameState, choices: HTMLElement): HTMLElement {
  const { outcome, colony, seed } = state;
  const { kind, workers, stores, survivors } = outcome!;
  const text = {
    survived: () => TEXTS.survivedText(survivors, workers),
    frozen: () => TEXTS.frozenText(Math.floor(stores), workers, WINTER.minWorkers),
    extinct: () => TEXTS.extinctText(momentAt(colony.extinctTick!).day),
  }[kind]();
  const head = element('header', 'result', element('div', '', element('h2', '', TEXTS[kind]), element('p', '', text)));
  if (kind === 'survived') head.append(element('div', 'score', element('strong', '', String(survivors)), element('span', 'note', TEXTS.score)));

  const losses = (Object.entries(colony.losses) as [Killer, number][]).filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1]);
  const most = losses[0]?.[1] ?? 1;
  const bars = losses.map(([killer, count]) => {
    const bar = element('i');
    bar.style.width = `${(count / most) * 100}%`;
    return element('li', '', picture(KILLER_ICONS[killer], 24), element('span', '', TEXTS.killers[killer]), element('div', 'gauge', bar), element('strong', '', String(count)));
  });
  const moments = keyMoments(state).map((entry) => element('li', '', picture(iconOf(entry), 22), element('span', '', element('small', '', whenOf(entry)), tell(entry))));

  return element(
    'div',
    `panel sheet ending ${kind}`,
    head,
    element('section', 'year-map', element('h3', '', TEXTS.roads), roadMap(state), roadLegend(), element('p', 'note', `${TEXTS.seed(seed)} · ${TEXTS.collected(colony.loadsCollected, colony.peakWorkers)}`)),
    element(
      'div',
      'year',
      element('section', '', element('h3', '', TEXTS.losses), element('ul', 'losses', ...bars), ...(colony.raids > 0 ? [element('p', 'note', TEXTS.raids(colony.raids, colony.stolen))] : [])),
      element('section', '', element('h3', '', TEXTS.moments), element('ol', 'moments', ...moments)),
    ),
    choices,
  );
}

/** How much each kind of event weighs beyond the ants it cost, the first time it happens. */
const FIRSTS: Partial<Record<EventKind, number>> = { foodFound: 1000, birdStruck: 9, webCaught: 9, flyLanded: 7, raid: 14, sunstroke: 5, hunger: 12, rainStarted: 3 };

/** Their counts sum up catches that have entries of their own. */
const SUMS: ReadonlySet<EventKind> = new Set(['webReady', 'webLeft']);

/** The entries that tell the year best, in order: the first of each kind, the heaviest losses, and the end. */
export function keyMoments({ chronicle }: Pick<GameState, 'chronicle'>): ChronicleEntry[] {
  const last = chronicle.findLast(({ kind }) => kind === 'thaw' || kind === 'frozen' || kind === 'extinct');
  const seen = new Set<EventKind>();
  const weighed = chronicle
    .filter((entry) => entry !== last)
    .map((entry) => {
      const first = !seen.has(entry.kind);
      seen.add(entry.kind);
      return { entry, weight: (first ? (FIRSTS[entry.kind] ?? 0) : 0) + (SUMS.has(entry.kind) ? 0 : entry.count) + entry.stolen / 5 };
    })
    .filter(({ weight }) => weight > 0)
    .sort((a, b) => b.weight - a.weight || a.entry.id - b.entry.id)
    .slice(0, MOST_MOMENTS - (last ? 1 : 0))
    .map(({ entry }) => entry)
    .sort((a, b) => a.id - b.id);
  return last ? [...weighed, last] : weighed;
}

/** The wood from above, with the roads of the three seasons laid over each other and the places of the heaviest losses. */
function roadMap(state: GameState): HTMLElement {
  const { map, chronicle, scents } = state;
  const { size } = map;
  const canvas = element('canvas');
  canvas.width = canvas.height = size * PIXELS_PER_CELL;
  const draw = canvas.getContext('2d')!;
  // Drawn cell by cell, small, then enlarged: the browser smooths what lies between.
  const layer = (colourOf: (cell: number) => readonly [number, number, number, number]) => {
    const small = element('canvas');
    small.width = small.height = size;
    const pixels = small.getContext('2d')!.createImageData(size, size);
    for (let cell = 0; cell < size * size; cell++) pixels.data.set(colourOf(cell), cell * 4);
    small.getContext('2d')!.putImageData(pixels, 0, 0);
    return small;
  };
  draw.imageSmoothingQuality = 'high';
  const lay = (small: HTMLCanvasElement) => draw.drawImage(small, 0, 0, canvas.width, canvas.height);
  const grounds: Record<Terrain, readonly [number, number, number]> = {
    [Terrain.earth]: [84, 72, 52],
    [Terrain.litter]: [66, 54, 38],
    [Terrain.grass]: [58, 70, 38],
    [Terrain.stone]: [104, 100, 90],
    [Terrain.root]: [74, 52, 34],
    [Terrain.water]: [38, 58, 60],
    [Terrain.tree]: [118, 88, 60],
  };
  lay(
    layer((cell) => {
      const shade = 1.05 - 0.45 * map.cover[cell];
      const [r, g, b] = grounds[map.terrain[cell] as Terrain];
      return [r * shade, g * shade, b * shade, 255];
    }),
  );
  for (const season of SEASONS) {
    const roads = scents.roads[season];
    const busiest = roads.reduce((most, count) => Math.max(most, count), 1);
    // The fourth root keeps the byways visible beside the highways.
    lay(layer((cell) => [...ROAD_COLOURS[season], roads[cell] < 2 ? 0 : 235 * Math.sqrt(Math.sqrt(roads[cell] / busiest))]));
  }

  const holder = element('div', 'road-map', canvas);
  const mark = (cell: number, icon: IconName, title: string, className = '') => {
    const made = element('span', `mark ${className}`, picture(icon, 18));
    made.style.left = `${((xOf(map, cell) + 0.5) / size) * 100}%`;
    made.style.top = `${((yOf(map, cell) + 0.5) / size) * 100}%`;
    made.title = title;
    holder.append(made);
  };
  const deadly = chronicle
    .filter((entry) => entry.count > 0 && !SUMS.has(entry.kind) && entry.kind !== 'flyLanded' && predatorOf(entry) !== null && entry.cell !== map.nest)
    .sort((a, b) => b.count - a.count);
  const marked: number[] = [];
  for (const entry of deadly) {
    if (marked.length === MOST_MARKS) break;
    const near = (cell: number) => Math.abs(xOf(map, cell) - xOf(map, entry.cell)) < 5 && Math.abs(yOf(map, cell) - yOf(map, entry.cell)) < 5;
    if (marked.some(near)) continue;
    marked.push(entry.cell);
    mark(entry.cell, predatorOf(entry)!, `${whenOf(entry)}. ${tell(entry)}`);
  }
  mark(map.nest, 'home', STRINGS.nest, 'nest');
  return holder;
}

function roadLegend(): HTMLElement {
  return element('ul', 'road-legend', ...SEASONS.map((season) => element('li', season, STRINGS.seasons[season])));
}
