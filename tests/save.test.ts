import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TICKS_PER_YEAR } from '../src/sim/clock.ts';
import { createGame } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { deserializeGame, serializeGame } from '../src/sim/save.ts';
import { createWeather } from '../src/sim/weather.ts';
import { busyPlayer, playUntil } from './helpers.ts';

function throughFile(state: GameState): GameState {
  const folder = mkdtempSync(join(tmpdir(), 'antychrist-'));
  try {
    writeFileSync(join(folder, 'game.json'), serializeGame(state));
    return deserializeGame(readFileSync(join(folder, 'game.json'), 'utf8'));
  } finally {
    rmSync(folder, { recursive: true });
  }
}

describe('a saved game', () => {
  const player = busyPlayer(4);
  const whole = playUntil(createGame(4), TICKS_PER_YEAR, player);

  it.each([0, 1, 599, 600, 7321, TICKS_PER_YEAR - 1])('saved at tick %i ends like the uninterrupted one', (tick) => {
    const restored = throughFile(playUntil(createGame(4), tick, player));
    expect(serializeGame(playUntil(restored, TICKS_PER_YEAR, player)) === serializeGame(whole)).toBe(true);
  });

  it('comes back with the same kinds of data', () => {
    const state = createGame(5);
    expect(throughFile(state)).toEqual(state);
  });

  it('of version 6 goes on in its own wood, without trees', () => {
    const state = playUntil(createGame(4), 6 * 600, player);
    state.map.trees = [];
    for (const source of state.food) source.tree = null;
    const old = JSON.parse(serializeGame(state));
    const now = deserializeGame(serializeGame(state));
    const kinds = { Uint8Array, Uint16Array, Int32Array, Float32Array };
    const whole = JSON.parse(JSON.stringify(now, (_key, value) => {
      if (!ArrayBuffer.isView(value)) return value;
      const name = value.constructor.name as keyof typeof kinds;
      return { typed: name, bytes: Buffer.from(value.buffer).toString('base64') };
    }));
    old.version = 6;
    old.state = whole;
    delete old.state.map.trees;
    for (const source of old.state.food) delete source.tree;
    const upgraded = deserializeGame(JSON.stringify(old));
    expect(upgraded).toEqual(state);
    playUntil(upgraded, TICKS_PER_YEAR, player);
    expect(upgraded.outcome).not.toBeNull();
  });

  it('is small enough for the browser to keep five of them', () => {
    // A browser gives about five million letters; the rest is for settings and labels.
    expect(serializeGame(whole).length).toBeLessThan(700_000);
  });

  it('keeps any number exactly, repeated or not', () => {
    const state = createGame(5);
    const { trail, usedSince } = state.scents;
    for (let i = 0; i < trail.length; i++) {
      trail[i] = i % 700 < 300 ? 0.1 : Math.fround(Math.sqrt(i));
      usedSince[i] = i % 131 === 0 ? -1 : i * 7919;
    }
    expect(throughFile(state)).toEqual(state);
  });

  it('of version 5 gets its weather, its rivals and its roads', () => {
    const state = playUntil(createGame(4), 6 * 600, player);
    state.map.trees = [];
    for (const source of state.food) source.tree = null;
    const old = JSON.parse(serializeGame(state));
    const plain = (value: unknown): unknown => {
      if (ArrayBuffer.isView(value)) return { typed: value.constructor.name, values: [...(value as Uint8Array)] };
      if (Array.isArray(value)) return value.map(plain);
      if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, plain(each)]));
      return value;
    };
    old.state = plain(state);
    delete old.state.map.trees;
    for (const source of old.state.food) delete source.tree;
    old.version = 5;
    delete old.state.weather;
    delete old.state.outcome;
    delete old.state.scents.roads;
    delete old.state.predators.rival;
    for (const name of ['raids', 'stolen']) delete old.state.colony[name];
    for (const name of ['rival', 'heat', 'winter']) delete old.state.colony.losses[name];
    for (const ant of old.state.ants) delete ant.sun;
    for (const entry of old.state.chronicle) delete entry.stolen;
    for (const { visits } of Object.values<{ visits: { raid?: null }[] }>(old.state.predators)) for (const visit of visits) delete visit.raid;

    state.weather = createWeather(4);
    for (const roads of Object.values(state.scents.roads)) roads.fill(0);
    const upgraded = deserializeGame(JSON.stringify(old));
    expect(upgraded).toEqual(state);
    playUntil(upgraded, TICKS_PER_YEAR, player);
    expect(upgraded.outcome).not.toBeNull();
  });

  it('is refused when it is not a save of this version', () => {
    expect(() => deserializeGame('{"version":0,"state":{}}')).toThrow(/version/);
    expect(() => deserializeGame('null')).toThrow(/version/);
  });

  it('cannot hide an impossible number', () => {
    const state = createGame(1);
    state.map.cover[0] = NaN;
    expect(() => serializeGame(state)).toThrow(/Cannot save/);
  });
});
