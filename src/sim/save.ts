import { createColony } from './colony.ts';
import type { GameState } from './game.ts';
import { createMinds } from './predators/index.ts';
import { createColonyScents } from './scents.ts';
import { createWeather } from './weather.ts';

/** Raise it whenever the shape of GameState changes: older files are then brought up to date, or refused, never misread. */
export const SAVE_VERSION = 7;

const TYPED_ARRAYS = { Uint8Array, Uint16Array, Int32Array, Float32Array } as const;
type TypedArrayName = keyof typeof TYPED_ARRAYS;

/** The whole game as text. Two games are the same exactly when their texts are. */
export function serializeGame(state: GameState): string {
  return JSON.stringify({ version: SAVE_VERSION, state }, (key, value: unknown) => {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`Cannot save ${key} = ${value}`);
    if (ArrayBuffer.isView(value)) {
      const name = value.constructor.name;
      if (!(name in TYPED_ARRAYS)) throw new Error(`Cannot save a ${name} (${key})`);
      if (value instanceof Float32Array && !value.every(Number.isFinite)) throw new Error(`Cannot save ${key}: not all numbers`);
      return { typed: name, packed: toText(pack(new Uint8Array(value.buffer, value.byteOffset, value.byteLength), TYPED_ARRAYS[name as TypedArrayName].BYTES_PER_ELEMENT)) };
    }
    return value;
  });
}

export function deserializeGame(text: string): GameState {
  const file = JSON.parse(text, (_key, value) => {
    if (value && typeof value === 'object' && typeof value.typed === 'string') {
      const TypedArray = TYPED_ARRAYS[value.typed as TypedArrayName];
      if (!TypedArray) throw new Error(`Unknown data in the save: ${value.typed}`);
      // Up to version 5 the numbers were written one by one, in version 6 whole.
      if (Array.isArray(value.values)) return TypedArray.from(value.values);
      const bytes = value.packed === undefined ? toBytes(value.bytes) : unpack(toBytes(value.packed), TypedArray.BYTES_PER_ELEMENT);
      return new TypedArray(bytes.buffer);
    }
    return value;
  }) as { version?: unknown; state?: GameState } | null;
  if (file?.version === 5 && file.state) {
    addYear(file.state);
    file.version = 6;
  }
  if (file?.version === 6 && file.state) {
    addTrees(file.state);
    file.version = SAVE_VERSION;
  }
  if (file?.version !== SAVE_VERSION || !file.state) {
    throw new Error(`Not a save of version ${SAVE_VERSION} (found ${String(file?.version)})`);
  }
  return file.state;
}

/** Version 6 brought weather, heat, rivals and the end of the year. */
function addYear(state: GameState): void {
  state.weather = createWeather(state.seed);
  state.outcome = null;
  state.scents.roads = createColonyScents(state.map).roads;
  state.predators.rival = createMinds(state.map).rival;
  Object.assign(state.colony, { raids: 0, stolen: 0, losses: { ...createColony().losses, ...state.colony.losses } });
  for (const ant of state.ants) ant.sun = 0;
  for (const entry of state.chronicle) entry.stolen = 0;
  for (const { visits } of Object.values(state.predators)) for (const visit of visits) visit.raid = null;
}

/** Version 7 brought trees and a wider map: a game begun before goes on in its own wood, which has none. */
function addTrees(state: GameState): void {
  state.map.trees = [];
  for (const source of state.food) source.tree = null;
}

/**
 * Most layers are the same value over and over, so runs are written once: a count, then the byte. All the first bytes
 * of the numbers come first, then all the second ones, and so on, because the high bytes hardly ever change.
 * A count up to 127 announces that many bytes, plus one, to be taken as they are; from 128 on, a run of count - 125.
 */
function pack(bytes: Uint8Array, width: number): Uint8Array {
  const count = bytes.length / width;
  const planes = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) planes[(i % width) * count + Math.floor(i / width)] = bytes[i];
  // At worst one more byte every 128.
  const packed = new Uint8Array(bytes.length + Math.ceil(bytes.length / 128));
  let length = 0;
  let plain = 0;
  const flush = (end: number) => {
    while (plain < end) {
      const taken = Math.min(128, end - plain);
      packed[length++] = taken - 1;
      packed.set(planes.subarray(plain, plain + taken), length);
      length += taken;
      plain += taken;
    }
  };
  for (let i = 0; i < planes.length; ) {
    let end = i + 1;
    while (end < planes.length && end - i < LONGEST_RUN && planes[end] === planes[i]) end++;
    if (end - i >= SHORTEST_RUN) {
      flush(i);
      packed[length++] = end - i + 125;
      packed[length++] = planes[i];
      plain = end;
    }
    i = end;
  }
  flush(planes.length);
  return packed.subarray(0, length);
}

const SHORTEST_RUN = 3;
const LONGEST_RUN = 130;

function unpack(packed: Uint8Array, width: number): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (let i = 0; i < packed.length; i += packed[i] < 128 ? packed[i] + 2 : 2) total += packed[i] < 128 ? packed[i] + 1 : packed[i] - 125;
  const planes = new Uint8Array(total);
  for (let i = 0, at = 0; i < packed.length; ) {
    const count = packed[i++];
    if (count < 128) {
      planes.set(packed.subarray(i, i + count + 1), at);
      i += count + 1;
      at += count + 1;
    } else {
      planes.fill(packed[i++], at, at + count - 125);
      at += count - 125;
    }
  }
  const each = total / width;
  const bytes = new Uint8Array(total);
  for (let i = 0; i < total; i++) bytes[i] = planes[(i % width) * each + Math.floor(i / width)];
  return bytes;
}

/** Bytes as letters (base64), a third of the length of the numbers written out: several games have to fit in the browser. */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function toText(bytes: Uint8Array): string {
  const parts: string[] = [];
  let part = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const three = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    part += LETTERS[three >> 18] + LETTERS[(three >> 12) & 63];
    part += (i + 1 < bytes.length ? LETTERS[(three >> 6) & 63] : '=') + (i + 2 < bytes.length ? LETTERS[three & 63] : '=');
    if (part.length > 4000) {
      parts.push(part);
      part = '';
    }
  }
  return parts.join('') + part;
}

const VALUES = new Uint8Array(128);
for (let i = 0; i < LETTERS.length; i++) VALUES[LETTERS.charCodeAt(i)] = i;

function toBytes(text: string): Uint8Array<ArrayBuffer> {
  const padding = text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0;
  const bytes = new Uint8Array((text.length / 4) * 3 - padding);
  for (let i = 0, at = 0; i < text.length; i += 4) {
    const four = (VALUES[text.charCodeAt(i)] << 18) | (VALUES[text.charCodeAt(i + 1)] << 12) | (VALUES[text.charCodeAt(i + 2)] << 6) | VALUES[text.charCodeAt(i + 3)];
    bytes[at++] = four >> 16;
    if (at < bytes.length) bytes[at++] = four >> 8;
    if (at < bytes.length) bytes[at++] = four;
  }
  return bytes;
}

/** Short code that identifies a game state, for comparing games by eye (FNV-1a). */
export function fingerprint(state: GameState): string {
  const text = serializeGame(state);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}
