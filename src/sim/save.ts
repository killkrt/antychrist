import type { GameState } from './game.ts';

/** Raise it whenever the shape of GameState changes: older files are then brought up to date, or refused, never misread. */
export const SAVE_VERSION = 5;

const TYPED_ARRAYS = { Uint8Array, Uint16Array, Int32Array, Float32Array } as const;
type TypedArrayName = keyof typeof TYPED_ARRAYS;

/** The whole game as text. Two games are the same exactly when their texts are. */
export function serializeGame(state: GameState): string {
  return JSON.stringify({ version: SAVE_VERSION, state }, (key, value: unknown) => {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error(`Cannot save ${key} = ${value}`);
    if (ArrayBuffer.isView(value)) {
      const name = value.constructor.name;
      if (!(name in TYPED_ARRAYS)) throw new Error(`Cannot save a ${name} (${key})`);
      return { typed: name, values: Array.from(value as Uint8Array) };
    }
    return value;
  });
}

export function deserializeGame(text: string): GameState {
  const file = JSON.parse(text, (_key, value) => {
    if (value && typeof value === 'object' && typeof value.typed === 'string' && Array.isArray(value.values)) {
      const TypedArray = TYPED_ARRAYS[value.typed as TypedArrayName];
      if (!TypedArray) throw new Error(`Unknown data in the save: ${value.typed}`);
      return TypedArray.from(value.values);
    }
    return value;
  }) as { version?: unknown; state?: GameState } | null;
  if (file?.version === 4 && file.state) {
    // Webs held nobody before version 5.
    for (const { visits } of Object.values(file.state.predators)) for (const visit of visits) visit.held = [];
    file.version = SAVE_VERSION;
  }
  if (file?.version !== SAVE_VERSION || !file.state) {
    throw new Error(`Not a save of version ${SAVE_VERSION} (found ${String(file?.version)})`);
  }
  return file.state;
}

/** Short code that identifies a game state, for comparing games by eye (FNV-1a). */
export function fingerprint(state: GameState): string {
  const text = serializeGame(state);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}
