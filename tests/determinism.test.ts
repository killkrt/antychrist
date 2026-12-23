import { describe, expect, it } from 'vitest';
import { TICKS_PER_YEAR } from '../src/sim/clock.ts';
import { createGame, replay } from '../src/sim/game.ts';
import { serializeGame } from '../src/sim/save.ts';
import { PLAYERS } from '../src/players/index.ts';
import { busyPlayer, playUntil } from './helpers.ts';

describe('same seed and same actions', () => {
  it.each([
    ['busy', busyPlayer(9)],
    ['random', PLAYERS.random],
  ])('give the same year when replayed from the recorded actions (%s player)', (_name, player) => {
    const played = playUntil(createGame(9), TICKS_PER_YEAR, player);
    expect(played.actions.length).toBeGreaterThan(100);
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
