import { createColony } from './colony.ts';
import type { GameState } from './game.ts';
import { createMinds } from './predators/index.ts';
import { createColonyScents } from './scents.ts';
import { createWeather } from './weather.ts';

/** Raise it whenever the shape of GameState changes: older files are then brought up to date, or refused, never misread. */
export const SAVE_VERSION = 6;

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
      return { typed: name, bytes: toText(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)) };
    }
    return value;
  });
}

export function deserializeGame(text: string): GameState {
  const file = JSON.parse(text, (_key, value) => {
    if (value && typeof value === 'object' && typeof value.typed === 'string') {
      const TypedArray = TYPED_ARRAYS[value.typed as TypedArrayName];
      if (!TypedArray) throw new Error(`Unknown data in the save: ${value.typed}`);
      // Up to version 5 the numbers were written one by one.
      return Array.isArray(value.values) ? TypedArray.from(value.values) : new TypedArray(toBytes(value.bytes).buffer);
    }
    return value;
  }) as { version?: unknown; state?: GameState } | null;
  if (file?.version === 5 && file.state) {
    addYear(file.state);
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
