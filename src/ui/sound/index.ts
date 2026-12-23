import type { GameState } from '../../sim/game.ts';
import { ALL_FILES, LAYERS, urlOf, VOICES } from './files.ts';
import type { Layer, Touch, Voice, Warning } from './files.ts';
import { soundscapeOf } from './soundscape.ts';

export const VOLUMES = ['off', 'low', 'medium', 'high'] as const;
export type Volume = (typeof VOLUMES)[number];
const LOUDNESS: Record<Volume, number> = { off: 0, low: 0.35, medium: 0.7, high: 1.2 };

/** The three things the player can turn up and down on their own. */
export interface Volumes {
  ambience: Volume;
  dangers: Volume;
  touches: Volume;
}

/** Loudness of the recordings against each other. Warnings always stand above the wood. */
const LAYER_GAIN: Record<Layer, number> = { wind: 0.8, rain: 0.9, cicada: 0.5, treeCricket: 0.36, fieldCricket: 0.28 };
const VOICE_GAIN: Record<Voice, number> = {
  blackbird: 0.8, robin: 0.55, blackcap: 0.55, chaffinch: 0.5, coaltit: 0.36, wren: 0.45, nightingale: 0.7, tawnyOwl: 0.5, scopsOwl: 0.45,
};
const WARNING_GAIN: Record<Warning, number> = { bird: 1, spider: 1.6, fly: 0.75, scout: 1, raid: 1.6, thunder: 0.9, hunger: 1.2 };
/** Seconds in which a layer comes and goes. */
const EASE = 0.9;
/** The wood while a danger is told, and while the game is still. */
const HUSHED = 0.3;
const STILL = 0.55;
/** Voices at the same time, at most. */
const CHORUS = 2;
/** Seconds between two of the same touch, so that a long stroke rustles instead of roaring. */
const APART: Record<Touch, number> = { press: 0.03, paint: 0.13, alarm: 0.2, lack: 0.45, hint: 0.5 };
/** Seconds between two warnings that begin together. */
const QUEUE = 1.6;
/** Each loop has a little of itself before and after, and this much of it is skipped: encoders blur the ends. */
const SEAM = 0.1;

export type Sound = ReturnType<typeof createSound>;

/**
 * Everything that is heard. Browsers keep a page silent until it is first touched: until then,
 * and wherever sound is missing, every call does nothing.
 */
export function createSound() {
  const buffers = new Map<string, AudioBuffer>();
  let desk: ReturnType<typeof createDesk> | null = null;
  let volumes: Volumes = { ambience: 'medium', dangers: 'medium', touches: 'medium' };
  let hushedUntil = 0;
  let nextWarning = 0;
  let singing = 0;
  const lastTouch: Partial<Record<Touch, number>> = {};

  // Decoding needs no permission to play, so everything is ready by the first touch.
  const decoder = new OfflineAudioContext(1, 1, 44100);
  for (const file of ALL_FILES) {
    fetch(urlOf(file))
      .then((answer) => (answer.ok ? answer.arrayBuffer() : Promise.reject(new Error(`${answer.status}`))))
      .then((data) => decoder.decodeAudioData(data))
      .then((buffer) => buffers.set(file, buffer))
      .catch((problem: unknown) => console.error(`Sound ${file} is missing`, problem));
  }

  function wake(): void {
    desk ??= createDesk();
    if (desk.context.state === 'suspended' && !document.hidden) void desk.context.resume();
  }
  addEventListener('pointerdown', wake, { capture: true });
  addEventListener('keydown', wake, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (!desk) return;
    if (document.hidden) void desk.context.suspend();
    else void desk.context.resume();
  });

  function play(file: string, into: GainNode, { gain = 1, side = 0, rate = 1, at = 0 } = {}): AudioBufferSourceNode | null {
    const buffer = buffers.get(file);
    if (!desk || !buffer) return null;
    const { context } = desk;
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate: rate });
    source.connect(new GainNode(context, { gain })).connect(new StereoPannerNode(context, { pan: side })).connect(into);
    source.start(at);
    return source;
  }

  return {
    setVolumes(wanted: Volumes): void {
      volumes = wanted;
    },
    /** `side` is where it happens on the screen, from -1 to 1. */
    warn(warning: Warning, side = 0): void {
      if (!desk) return;
      const now = desk.context.currentTime;
      const at = Math.max(now, nextWarning);
      const source = play(warning, desk.dangers, { gain: WARNING_GAIN[warning], side, at });
      if (!source) return;
      nextWarning = at + QUEUE;
      // The wood falls silent when something is coming, as it does in nature.
      if (volumes.dangers !== 'off') hushedUntil = at + source.buffer!.duration;
    },
    touch(touch: Touch): void {
      if (!desk) return;
      const now = desk.context.currentTime;
      if (now - (lastTouch[touch] ?? -Infinity) < APART[touch]) return;
      // A hint often comes with the danger it explains, which matters more.
      if (touch === 'hint' && now < hushedUntil) return;
      lastTouch[touch] = now;
      play(touch, desk.touches, { rate: 0.92 + Math.random() * 0.16 });
    },
    update(state: GameState, seconds: number, still: boolean): void {
      if (!desk || desk.context.state !== 'running') return;
      const { context, ambience, dangers, touches, layers } = desk;
      const now = context.currentTime;
      const hushed = now < hushedUntil;
      const slide = (gain: GainNode, to: number, pace: number) => gain.gain.setTargetAtTime(to, now, pace / 3);
      slide(ambience, LOUDNESS[volumes.ambience] * (hushed ? HUSHED : still ? STILL : 1), hushed ? 0.25 : EASE);
      slide(dangers, LOUDNESS[volumes.dangers], 0.05);
      slide(touches, LOUDNESS[volumes.touches], 0.05);

      const scene = soundscapeOf(state);
      for (const layer of Object.keys(LAYERS) as Layer[]) {
        let gain = layers.get(layer);
        if (!gain) {
          const buffer = buffers.get(layer);
          if (!buffer || scene.layers[layer] === 0) continue;
          gain = new GainNode(context, { gain: 0 });
          const source = new AudioBufferSourceNode(context, { buffer, loop: true, loopStart: SEAM, loopEnd: SEAM + LAYERS[layer] });
          source.connect(gain).connect(ambience);
          source.start(0, SEAM + Math.random() * LAYERS[layer]);
          layers.set(layer, gain);
        }
        slide(gain, scene.layers[layer] * LAYER_GAIN[layer], EASE);
      }

      if (hushed || volumes.ambience === 'off') return;
      for (const [voice, calls] of Object.entries(scene.voices) as [Voice, number][]) {
        if (singing >= CHORUS || Math.random() >= (calls / 60) * Math.min(seconds, 0.25)) continue;
        const phrases = VOICES[voice];
        const source = play(phrases[Math.floor(Math.random() * phrases.length)], ambience, {
          // Now near, now far, and never twice the same.
          gain: VOICE_GAIN[voice] * (0.35 + Math.random() * 0.65),
          side: Math.random() * 1.6 - 0.8,
          rate: 0.97 + Math.random() * 0.06,
        });
        if (!source) continue;
        singing++;
        source.addEventListener('ended', () => singing--);
      }
    },
    /** For trying things out: what is being heard. */
    get desk() {
      return desk;
    },
  };
}

/** The three groups, and a limiter that keeps their sum from crackling. */
function createDesk() {
  const context = new AudioContext();
  const limiter = new DynamicsCompressorNode(context, { threshold: -8, knee: 6, ratio: 12, attack: 0.003, release: 0.2 });
  limiter.connect(context.destination);
  const group = () => {
    const gain = new GainNode(context, { gain: 0 });
    gain.connect(limiter);
    return gain;
  };
  return { context, limiter, ambience: group(), dangers: group(), touches: group(), layers: new Map<Layer, GainNode>() };
}
