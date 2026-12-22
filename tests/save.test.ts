import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TICKS_PER_YEAR } from '../src/sim/clock.ts';
import { createGame } from '../src/sim/game.ts';
import type { GameState } from '../src/sim/game.ts';
import { deserializeGame, serializeGame } from '../src/sim/save.ts';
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
  it.each([0, 1, 599, 600, 7321, TICKS_PER_YEAR - 1])('saved at tick %i ends like the uninterrupted one', (tick) => {
    const player = busyPlayer(4);
    const whole = playUntil(createGame(4), TICKS_PER_YEAR, player);
    const restored = throughFile(playUntil(createGame(4), tick, player));
    expect(serializeGame(playUntil(restored, TICKS_PER_YEAR, player)) === serializeGame(whole)).toBe(true);
  });

  it('comes back with the same kinds of data', () => {
    const state = createGame(5);
    expect(throughFile(state)).toEqual(state);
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
