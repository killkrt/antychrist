import * as THREE from 'three';
import type { GameState } from '../../sim/game.ts';
import { isOpen, isPassable, zoneOf } from '../../sim/map.ts';
import { weavableCells } from '../../sim/predators/spider.ts';
import { ageAt, densityByZone, intensityAt, MEASURES } from '../../sim/trace.ts';
import type { Measure } from '../../sim/trace.ts';
import { TRACE } from '../../sim/tuning.ts';
import type { Ground } from './ground.ts';
import { NOISE } from './groundPaint.ts';

/** The colour scale stops at this many times the threshold. */
const TOP = 2;
/** Share of the way to a new value made in a second: ants come and go faster than an eye can follow. */
const EASE = 3;

/** The highest value on the map, as a share of the threshold. */
export type Peaks = Record<Measure, number>;
/** The values of one cell, in their own units; null where a measure does not count. */
export type Values = Record<Measure, number | null>;

/**
 * The colours of all three views, from far below the threshold to past it. Each turns into the next between two
 * shares of the threshold. `light` is what the shader draws, `seen` how it looks on the page by day: for the legend.
 */
export const SCALE = {
  far: { light: [0.56, 0.54, 0.4], seen: '#c8c8b4' },
  near: { light: [1.35, 0.7, 0.08], seen: '#f0d278', from: 0.4, to: 0.9 },
  past: { light: [1.9, 0.24, 0.08], seen: '#ffaa6e', from: 0.97, to: 1.05 },
} as const;
const vec3 = (light: readonly number[]) => `vec3(${light.join(', ')})`;

/**
 * The three ways to look at the trail (CONCEPT §5.3). All share one colour scale, set against the threshold of
 * the predator that reads each, and differ in shape: density is dots, age is hatching, intensity a plain wash.
 */
export function createMeasuresView(state: GameState, ground: Ground) {
  const { map } = state;
  const { size } = map;
  const cells = size * size;
  const wanted = Object.fromEntries(MEASURES.map((measure) => [measure, new Float32Array(cells)])) as Record<Measure, Float32Array>;
  const shown = Object.fromEntries(MEASURES.map((measure) => [measure, new Float32Array(cells)])) as Record<Measure, Float32Array>;
  const peaks: Peaks = { density: 0, age: 0, intensity: 0 };
  const weavable = weavableCells(map);
  /** Ants in the open for each zone, as last read. */
  let zones = densityByZone(state);
  const pixels = new Uint8Array(cells * 4);
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  const on = { value: new THREE.Vector3() };
  const target = new THREE.Vector3();
  const mesh = new THREE.Mesh(
    ground.geometry,
    new THREE.ShaderMaterial({
      uniforms: { values: { value: texture }, on, size: { value: size } },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2.5,
      polygonOffsetUnits: -2.5,
      vertexShader:
        'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0., .045, 0.), 1.); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D values; uniform vec3 on; uniform float size;
        ${NOISE}
        vec4 over(vec4 below, vec3 c, float a) { return vec4(mix(below.rgb, c, a / max(a + below.a * (1. - a), 1e-3)), a + below.a * (1. - a)); }
        /** Pale while far from the threshold, amber close to it, burning past it. */
        vec3 scale(float share) {
          vec3 c = mix(${vec3(SCALE.far.light)}, ${vec3(SCALE.near.light)}, smoothstep(${SCALE.near.from}, ${SCALE.near.to}, share));
          return mix(c, ${vec3(SCALE.past.light)}, smoothstep(${SCALE.past.from}, ${SCALE.past.to}, share));
        }
        void main() {
          vec2 p = vUv * size;
          vec3 share = texture2D(values, vUv).rgb * ${TOP.toFixed(1)};
          // The ground steps back, so that the colours are the only thing to read.
          vec4 o = vec4(.015, .02, .018, .56 * max(on.x, max(on.y, on.z)));
          float wash = smoothstep(.015, .12, share.z) * on.z;
          o = over(o, scale(share.z), wash * mix(.62, .85, smoothstep(.2, 1., share.z)));
          // One line exactly where the threshold is.
          float line = smoothstep(1.6, .4, abs(share.z - 1.) / max(fwidth(share.z), 1e-4));
          o = over(o, vec3(2.4, 1.7, 1.2), line * on.z * .8);
          float hatch = smoothstep(.3, .5, abs(fract((p.x - p.y) * .9) * 2. - 1.));
          o = over(o, scale(share.y), smoothstep(.04, .2, share.y) * on.y * hatch * .88);
          float dot = distance(fract(p * 1.25), vec2(.5));
          float reach = .16 + .24 * smoothstep(0., 1.1, share.x);
          o = over(o, scale(share.x), smoothstep(reach, reach - .09, dot) * smoothstep(.04, .16, share.x) * on.x * .95);
          gl_FragColor = o;
        }`,
    }),
  );
  mesh.renderOrder = 1.3;
  mesh.visible = false;

  return {
    mesh,
    peaks,
    show(measures: ReadonlySet<Measure>): void {
      target.fromArray(MEASURES.map((measure) => Number(measures.has(measure))));
    },
    /** Reads the world again: only what is on show. */
    read(now: GameState): void {
      if (target.lengthSq() === 0) return;
      const { thresholds } = TRACE;
      zones = densityByZone(now);
      peaks.density = Math.max(...zones) / thresholds.density;
      peaks.age = peaks.intensity = 0;
      for (let cell = 0; cell < cells; cell++) {
        if (!isPassable(map, cell)) continue;
        // Only open ground counts: under cover ants can be as many as they like.
        wanted.density[cell] = isOpen(map, cell) ? zones[zoneOf(map, cell)] / thresholds.density : 0;
        // And only the places where a spider can weave.
        wanted.age[cell] = weavable[cell] ? ageAt(now, cell) / thresholds.age : 0;
        wanted.intensity[cell] = intensityAt(now, cell) / thresholds.intensity;
        peaks.age = Math.max(peaks.age, wanted.age[cell]);
        peaks.intensity = Math.max(peaks.intensity, wanted.intensity[cell]);
      }
    },
    /** The true values, not the ones that ease in on the ground. The zones are those of the last `read`. */
    valuesAt(now: GameState, cell: number): Values | null {
      if (!isPassable(map, cell)) return null;
      return {
        density: isOpen(map, cell) ? zones[zoneOf(map, cell)] : null,
        age: weavable[cell] ? ageAt(now, cell) : null,
        intensity: intensityAt(now, cell),
      };
    },
    move(seconds: number): void {
      on.value.lerp(target, Math.min(1, seconds * 9));
      mesh.visible = on.value.length() > 0.02;
      if (!mesh.visible) return;
      const share = Math.min(1, seconds * EASE);
      MEASURES.forEach((measure, channel) => {
        const from = shown[measure];
        const to = wanted[measure];
        for (let cell = 0; cell < cells; cell++) {
          from[cell] += (to[cell] - from[cell]) * share;
          pixels[cell * 4 + channel] = 255 * Math.min(1, from[cell] / TOP);
        }
      });
      texture.needsUpdate = true;
    },
    dispose: () => texture.dispose(),
  };
}
