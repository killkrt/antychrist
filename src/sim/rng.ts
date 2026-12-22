/**
 * Seeded random numbers (sfc32). The generator is plain data, so it is saved and
 * restored with the rest of the game. All randomness in the simulation comes from here.
 */
export interface Rng {
  a: number;
  b: number;
  c: number;
  d: number;
}

/** `stream` gives independent sequences for the same seed (e.g. map and events). */
export function createRng(seed: number, stream = 0): Rng {
  const rng: Rng = { a: seed >>> 0, b: stream >>> 0, c: 0x9e3779b9, d: 1 };
  for (let i = 0; i < 16; i++) nextUint32(rng);
  return rng;
}

export function nextUint32(rng: Rng): number {
  const result = (((rng.a + rng.b) >>> 0) + rng.d) >>> 0;
  rng.d = (rng.d + 1) >>> 0;
  rng.a = (rng.b ^ (rng.b >>> 9)) >>> 0;
  rng.b = (rng.c + (rng.c << 3)) >>> 0;
  rng.c = ((rng.c << 21) | (rng.c >>> 11)) >>> 0;
  rng.c = (rng.c + result) >>> 0;
  return result;
}

/** In [0, 1). */
export function nextFloat(rng: Rng): number {
  return nextUint32(rng) / 0x100000000;
}

/** In [min, max). */
export function between(rng: Rng, [min, max]: readonly [number, number]): number {
  return min + nextFloat(rng) * (max - min);
}

/** Integer in [min, max], both included. */
export function intBetween(rng: Rng, [min, max]: readonly [number, number]): number {
  return min + Math.floor(nextFloat(rng) * (max - min + 1));
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  if (items.length === 0) throw new Error('Cannot pick from an empty list');
  return items[Math.floor(nextFloat(rng) * items.length)];
}

export function pickWeighted<K extends string>(rng: Rng, weights: Readonly<Record<K, number>>): K {
  const entries = Object.entries(weights) as [K, number][];
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = nextFloat(rng) * total;
  for (const [key, weight] of entries) {
    roll -= weight;
    if (roll < 0) return key;
  }
  // Rounding can leave roll at exactly 0: fall back to the last option that can happen.
  return entries.filter(([, weight]) => weight > 0).at(-1)![0];
}
