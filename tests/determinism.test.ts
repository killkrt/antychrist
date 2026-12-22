import { describe, expect, it } from 'vitest';
import { TICKS_PER_YEAR } from '../src/sim/clock.ts';
import { createGame, replay } from '../src/sim/game.ts';
import { serializeGame } from '../src/sim/save.ts';
import { busyPlayer, playUntil } from './helpers.ts';

describe('same seed and same actions', () => {
  it.each([1, 2, 3, 4, 5])('give the same year (seed %i)', (seed) => {
    const first = playUntil(createGame(seed), TICKS_PER_YEAR, busyPlayer(seed));
    const second = playUntil(createGame(seed), TICKS_PER_YEAR, busyPlayer(seed));
    expect(first.actions.length).toBeGreaterThan(500);
    expect(serializeGame(second) === serializeGame(first)).toBe(true);
  });

  it('give the same year when replayed from the recorded actions', () => {
    const played = playUntil(createGame(9), TICKS_PER_YEAR, busyPlayer(9));
    expect(serializeGame(replay(9, played.actions, TICKS_PER_YEAR)) === serializeGame(played)).toBe(true);
  });
});

describe('the check itself', () => {
  it('sees a different seed, a different player and a single different action', () => {
    const base = serializeGame(playUntil(createGame(1), 3000, busyPlayer(1)));
    expect(serializeGame(playUntil(createGame(2), 3000, busyPlayer(1))) === base).toBe(false);
    expect(serializeGame(playUntil(createGame(1), 3000, busyPlayer(2))) === base).toBe(false);

    const actions = playUntil(createGame(1), 3000, busyPlayer(1)).actions;
    expect(serializeGame(replay(1, actions, 3000)) === base).toBe(true);
    expect(serializeGame(replay(1, actions.slice(0, -1), 3000)) === base).toBe(false);
  });

  it('keeps unseeded chance, clocks and machine-dependent maths out of the simulation', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    for (const file of readdirSync('src/sim', { recursive: true, encoding: 'utf8' })) {
      if (!file.endsWith('.ts')) continue;
      const code = readFileSync(`src/sim/${file}`, 'utf8');
      expect(code, file).not.toMatch(/Math\.(random|sin|cos|tan|atan2?|exp|pow|log\w*|hypot)\b|\w\s*\*\*\s*\w|Date\b|performance\b/);
    }
  });
});
