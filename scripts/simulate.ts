/**
 * Plays games without a screen and prints statistics.
 *
 *   npm run simulate -- --games 100 --seed 1 --days 36 --player none
 *   npm run simulate -- --seed 7 --days 10 --save saves/a.json
 *   npm run simulate -- --load saves/a.json
 *
 * --seed is the first seed; the others follow. --days is the day at whose end to stop.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { PLAYERS } from '../src/players/index.ts';
import type { PlayerName } from '../src/players/index.ts';
import { DAYS_PER_YEAR, momentAt, TICKS_PER_DAY } from '../src/sim/clock.ts';
import { workersOf } from '../src/sim/colony.ts';
import { advance, createGame } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { findImpossible } from '../src/sim/invariants.ts';
import { inspectMap } from '../src/sim/mapcheck.ts';
import { act } from '../src/sim/player.ts';
import { deserializeGame, fingerprint, serializeGame } from '../src/sim/save.ts';

const { values: options } = parseArgs({
  options: {
    games: { type: 'string', default: '1' },
    seed: { type: 'string', default: '1' },
    days: { type: 'string', default: String(DAYS_PER_YEAR) },
    player: { type: 'string', default: 'none' },
    save: { type: 'string' },
    load: { type: 'string' },
  },
});

const games = wholeNumber('games', 1, 1_000_000);
const firstSeed = wholeNumber('seed', 0, 0xffffffff);
const days = wholeNumber('days', 0, DAYS_PER_YEAR);
if (!(options.player in PLAYERS)) fail(`--player must be one of: ${Object.keys(PLAYERS).join(', ')}`);
const player = PLAYERS[options.player as PlayerName];
if ((options.save || options.load) && games !== 1) fail('--save and --load work on one game');

interface Row {
  seed: number;
  days: number;
  outcome: string;
  'peak workers': number;
  'workers at end': number;
  'loads collected': number;
  'lost to bird': number;
  'lost to spider': number;
  'lost to fly': number;
  'lost to hunger': number;
  'food appeared': number;
  actions: number;
  fingerprint: string;
  seconds: number;
}

const rows: Row[] = [];
let broken = 0;
for (let i = 0; i < games; i++) {
  const started = performance.now();
  const state = options.load ? deserializeGame(readFileSync(options.load, 'utf8')) : createGame(firstSeed + i);
  const impossible = play(state);
  const seconds = (performance.now() - started) / 1000;
  const problems = [...inspectMap(state.map).problems, ...impossible];
  if (problems.length > 0) {
    broken++;
    console.error(`Seed ${state.seed}: ${problems.join('; ')}`);
  }
  const { extinctTick, peakWorkers, loadsCollected, losses } = state.colony;
  rows.push({
    seed: state.seed,
    days: state.tick / TICKS_PER_DAY,
    outcome: extinctTick === null ? 'alive' : `extinct on day ${momentAt(extinctTick).day}`,
    'peak workers': peakWorkers,
    'workers at end': workersOf(state),
    'loads collected': loadsCollected,
    'lost to bird': losses.bird,
    'lost to spider': losses.spider,
    'lost to fly': losses.fly,
    'lost to hunger': losses.hunger,
    'food appeared': state.nextFoodId - 1,
    actions: state.actions.length,
    fingerprint: fingerprint(state),
    seconds: Number(seconds.toFixed(2)),
  });
  if (options.save) {
    mkdirSync(dirname(options.save), { recursive: true });
    writeFileSync(options.save, serializeGame(state));
  }
}

console.table(rows);
type Counted = { [Key in keyof Row]: Row[Key] extends number ? Key : never }[keyof Row];
const average = (key: Counted) =>
  (rows.reduce((sum, row) => sum + row[key], 0) / rows.length).toFixed(2);
console.log(`Player "${options.player}", ${games} game(s), ${broken} with problems.`);
console.log(
  `Alive ${rows.filter((row) => row.outcome === 'alive').length}/${games}. ` +
    `Averages: peak ${average('peak workers')} workers, ${average('workers at end')} at the end, ` +
    `${average('loads collected')} loads collected, food appeared ${average('food appeared')} times, ` +
    `${average('seconds')} s per game.\n` +
    `Lost on average: ${average('lost to bird')} to the bird, ${average('lost to spider')} to the spider, ` +
    `${average('lost to fly')} to the fly, ${average('lost to hunger')} to hunger.`,
);
if (broken > 0) process.exitCode = 1;

/** Plays to the wanted day, looking for impossible states at the end of each day. */
function play(state: GameState): string[] {
  const lastTick = days * TICKS_PER_DAY;
  while (state.tick < lastTick) {
    for (const order of player(state)) act(state, order);
    advance(state);
    if (state.tick % TICKS_PER_DAY === 0) {
      const impossible = findImpossible(state);
      if (impossible.length > 0) return impossible.map((problem) => `day ${state.tick / TICKS_PER_DAY}: ${problem}`);
    }
  }
  return [];
}

function wholeNumber(name: 'games' | 'seed' | 'days', min: number, max: number): number {
  const value = Number(options[name]);
  if (!Number.isInteger(value) || value < min || value > max) fail(`--${name} must be a whole number from ${min} to ${max}`);
  return value;
}

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}
