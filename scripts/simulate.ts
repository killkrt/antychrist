/**
 * Plays games without a screen and prints statistics.
 *
 *   npm run simulate -- --games 100 --seed 1 --days 36 --player none
 *   npm run simulate -- --seed 7 --days 10 --save saves/a.json
 *   npm run simulate -- --load saves/a.json
 *
 * --seed is the first seed; the others follow. --days is the day at whose end to stop.
 * Games are shared out among --jobs threads; the results do not depend on how many. --brief leaves out the table.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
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
    // A few cores are left free, so that the Mac stays usable meanwhile.
    jobs: { type: 'string', default: String(Math.max(1, Math.floor(availableParallelism() / 2))) },
    brief: { type: 'boolean', default: false },
  },
});

const games = wholeNumber('games', 1, 1_000_000);
const firstSeed = wholeNumber('seed', 0, 0xffffffff);
const days = wholeNumber('days', 0, DAYS_PER_YEAR);
const jobs = Math.min(games, wholeNumber('jobs', 1, 64));
if (!(options.player in PLAYERS)) fail(`--player must be one of: ${Object.keys(PLAYERS).join(', ')}`);
const player = PLAYERS[options.player as PlayerName];
if ((options.save || options.load) && games !== 1) fail('--save and --load work on one game');

interface Row {
  seed: number;
  days: number;
  outcome: string;
  'peak workers': number;
  'before winter': number;
  'stores then': number;
  'at the thaw': number;
  'loads collected': number;
  'lost to bird': number;
  'lost to spider': number;
  'lost to fly': number;
  'lost to rivals': number;
  'lost to heat': number;
  'lost to hunger': number;
  raids: number;
  'stores stolen': number;
  'food appeared': number;
  actions: number;
  fingerprint: string;
  seconds: number;
}

interface Played {
  row: Row;
  problems: string[];
}

function playGame(seed: number): Played {
  const started = performance.now();
  const state = options.load ? deserializeGame(readFileSync(options.load, 'utf8')) : createGame(seed);
  const impossible = play(state);
  const seconds = (performance.now() - started) / 1000;
  const problems = [...inspectMap(state.map).problems, ...impossible];
  const { extinctTick, peakWorkers, loadsCollected, losses } = state.colony;
  const row: Row = {
    seed: state.seed,
    days: state.tick / TICKS_PER_DAY,
    outcome: extinctTick !== null ? `extinct on day ${momentAt(extinctTick).day}` : state.outcome ? state.outcome.kind : 'alive',
    'before winter': state.outcome?.workers ?? workersOf(state),
    'stores then': Math.floor(state.outcome?.stores ?? state.colony.stores),
    'at the thaw': state.outcome?.survivors ?? 0,
    'peak workers': peakWorkers,
    'loads collected': loadsCollected,
    'lost to bird': losses.bird,
    'lost to spider': losses.spider,
    'lost to fly': losses.fly,
    'lost to rivals': losses.rival,
    'lost to heat': losses.heat,
    'lost to hunger': losses.hunger,
    raids: state.colony.raids,
    'stores stolen': state.colony.stolen,
    'food appeared': state.nextFoodId - 1,
    actions: state.actions.length,
    fingerprint: fingerprint(state),
    seconds: Number(seconds.toFixed(2)),
  };
  if (options.save) {
    mkdirSync(dirname(options.save), { recursive: true });
    writeFileSync(options.save, serializeGame(state));
  }
  return { row, problems };
}

if (!isMainThread) {
  // One of the threads: it plays the seeds it is given, one at a time.
  parentPort!.on('message', (seed: number) => parentPort!.postMessage(playGame(seed)));
} else {
  report(await playAll());
}

async function playAll(): Promise<Played[]> {
  const seeds = Array.from({ length: games }, (_, i) => firstSeed + i);
  if (jobs === 1) return seeds.map(playGame);
  const played: Played[] = [];
  const waiting = seeds.slice();
  await Promise.all(
    Array.from({ length: jobs }, () =>
      new Promise<void>((done, failed) => {
        const worker = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2) });
        const next = () => {
          const seed = waiting.shift();
          if (seed !== undefined) return worker.postMessage(seed);
          void worker.terminate();
          done();
        };
        worker.on('message', (result: Played) => {
          played.push(result);
          next();
        });
        worker.on('error', failed);
        next();
      }),
    ),
  );
  return played.sort((a, b) => a.row.seed - b.row.seed);
}

function report(played: Played[]): void {
  const rows = played.map(({ row }) => row);
  const broken = played.filter(({ problems }) => problems.length > 0);
  for (const { row, problems } of broken) console.error(`Seed ${row.seed}: ${problems.join('; ')}`);
  if (!options.brief) console.table(rows);
  type Counted = { [Key in keyof Row]: Row[Key] extends number ? Key : never }[keyof Row];
  const average = (key: Counted) =>
    (rows.reduce((sum, row) => sum + row[key], 0) / rows.length).toFixed(2);
  console.log(`Player "${options.player}", ${games} game(s), ${broken.length} with problems.`);
  const ended = (outcome: string) => rows.filter((row) => row.outcome.startsWith(outcome)).length;
  console.log(
    `Survived the winter ${ended('survived')}, frozen ${ended('frozen')}, extinct before ${ended('extinct')}, still going ${ended('alive')}.\n` +
      `Averages: peak ${average('peak workers')} workers; before winter ${average('before winter')} with ${average('stores then')} stores; ` +
      `${average('at the thaw')} at the thaw; ${average('loads collected')} loads; food appeared ${average('food appeared')} times; ` +
      `${average('raids')} raids took ${average('stores stolen')} stores; ${average('seconds')} s per game.\n` +
      `Lost on average: bird ${average('lost to bird')}, spider ${average('lost to spider')}, fly ${average('lost to fly')}, ` +
      `rivals ${average('lost to rivals')}, heat ${average('lost to heat')}, hunger ${average('lost to hunger')}.`,
  );
  if (broken.length > 0) process.exitCode = 1;
}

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

function wholeNumber(name: 'games' | 'seed' | 'days' | 'jobs', min: number, max: number): number {
  const value = Number(options[name]);
  if (!Number.isInteger(value) || value < min || value > max) fail(`--${name} must be a whole number from ${min} to ${max}`);
  return value;
}

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}
