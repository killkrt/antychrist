import { describe, expect, it } from 'vitest';
import { explain, lasting, tell } from '../src/narrative/index.ts';
import type { ChronicleEntry, EventKind } from '../src/sim/chronicle.ts';
import { TICKS_PER_YEAR } from '../src/sim/clock.ts';
import { createGame } from '../src/sim/game.ts';
import { predatorOf } from '../src/ui/chronicle.ts';
import { PLAYERS } from '../src/players/index.ts';
import { playUntil } from './helpers.ts';

const lost = (entries: readonly ChronicleEntry[], kind: EventKind) =>
  entries.reduce((sum, entry) => sum + (entry.kind === kind ? entry.count : 0), 0);

const KILLERS = ['bird', 'spider', 'fly', 'rival', 'heat', 'winter'] as const;

describe('every loss is explained (CONCEPT pillar 4)', () => {
  const met = { bird: 0, spider: 0, fly: 0, rival: 0, heat: 0, winter: 0 };
  it.each([[5, 'none'], [14, 'none'], [23, 'random'], [42, 'prudent']] as const)('a whole year, seed %i, player %s', (seed, player) => {
    const { colony, chronicle } = playUntil(createGame(seed), TICKS_PER_YEAR, PLAYERS[player]);
    expect(lost(chronicle, 'birdStruck')).toBe(colony.losses.bird);
    expect(lost(chronicle, 'webCaught')).toBe(colony.losses.spider);
    expect(lost(chronicle, 'infectedDied')).toBe(colony.losses.fly);
    expect(lost(chronicle, 'raid') + lost(chronicle, 'raidComing')).toBe(colony.losses.rival);
    expect(lost(chronicle, 'sunstroke')).toBe(colony.losses.heat);
    expect(lost(chronicle, 'hunger')).toBe(colony.losses.hunger);
    expect(lost(chronicle, 'thaw') + lost(chronicle, 'frozen')).toBe(colony.losses.winter);
    expect(chronicle.reduce((sum, entry) => sum + entry.stolen, 0)).toBe(colony.stolen);
    for (const killer of KILLERS) met[killer] += colony.losses[killer];

    for (const entry of chronicle) {
      expect(tell(entry)).toMatch(/^[A-ZÈ\d].*\.$/);
      expect(tell(entry)).not.toMatch(/undefined|null|NaN/);
      const kind = predatorOf(entry);
      if (!kind || entry.kind === 'fliesArrived' || entry.kind === 'webLeft') continue;
      const { cause } = entry;
      expect(cause, entry.kind).not.toBeNull();
      expect(cause!.value).toBeGreaterThanOrEqual(cause!.threshold);
      const { reason, value, since, advice } = explain(kind, cause!, chronicle[entry.origin ?? entry.id].tick);
      for (const text of [reason, value, since, advice]) expect(text).not.toMatch(/undefined|null|NaN|-\d/);
    }
  });

  it('and between them those years had every kind of loss', () => {
    for (const killer of KILLERS) expect(met[killer], killer).toBeGreaterThan(0);
  });
});

describe('the words', () => {
  const entry = (facts: Partial<ChronicleEntry>): ChronicleEntry => ({
    id: 0, tick: 0, kind: 'birdStruck', cell: 0, cause: null, food: null, count: 0, stolen: 0, origin: null, ...facts,
  });
  const cause = { measure: 'age', cell: 0, value: 3.4, threshold: 3, since: 0, food: 'honeydew', remembered: true, fromPlayer: 0 } as const;

  it('tell of the spider as the concept does (§8)', () => {
    expect(tell(entry({ kind: 'webReady', food: 'honeydew', cause }))).toBe('Un ragno ha tessuto sulla pista degli afidi: la percorrevate da 3 giorni.');
  });
  it('know one from many', () => {
    expect(tell(entry({ kind: 'webCaught', count: 1 }))).toBe('Una formica è finita nella tela sulla pista.');
    expect(tell(entry({ kind: 'flyLanded', count: 1, food: 'fruit' }))).toBe('Una mosca ha deposto un uovo in una formica sulla pista del frutto: morirà il giorno dopo.');
    expect(tell(entry({ kind: 'infectedDied', count: 3 }))).toMatch(/^Sono morte 3 formiche/);
  });
  it('measure time as a person would', () => {
    expect([10, 30, 100, 1300].map(lasting)).toEqual(['meno di un’ora', 'un’ora', '4 ore', '2 giorni']);
  });
  it('say what made it worse', () => {
    expect(explain('spider', cause, 100).worse).toHaveLength(1);
    const scent = { ...cause, measure: 'intensity', value: 10, threshold: 7, remembered: false, fromPlayer: 4 } as const;
    expect(explain('fly', scent, 100).worse).toEqual(['40% di quell’odore viene dai tuoi feromoni.']);
  });
});
