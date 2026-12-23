import * as THREE from 'three';
import type { GameState } from '../../sim/game.ts';
import { TRAIL } from '../../sim/tuning.ts';
import { blurred } from './fields.ts';
import type { Ground } from './ground.ts';
import { NOISE } from './groundPaint.ts';

/** Ticks in which the passage of the ants clears the ground, or the ground closes again, by about two thirds. */
const CLEARING_TICKS = 40;
/** Full traffic, as far as clearing the ground is concerned. */
const BUSY = 2.5;

/** Share of the clearing done in a second where the player has just painted: at once, but without a jump. */
const PAINT_PACE = 5;

/** The trail scent, and the way it clears: litter and plants draw back where many ants pass. */
export function createTrailView(state: GameState, ground: Ground, night: THREE.IUniform<number>, snow: THREE.IUniform<number>) {
  const { size } = state.map;
  const pixels = new Uint8Array(size * size * 4);
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  const cleared = Float32Array.from(state.scents.trail, (scent) => Math.min(1, scent / BUSY));
  /** The same for the player's scents, in real time: one paints while the world is still. */
  const painted = new Float32Array(size * size);
  let settling = false;
  let lastTick = state.tick;
  // Around the nest and the food the view is always free.
  const kept = new Float32Array(size * size);
  const mesh = new THREE.Mesh(
    ground.geometry,
    new THREE.ShaderMaterial({
      uniforms: { trail: { value: texture }, size: { value: size }, night, snow },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexShader:
        'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0., .04, 0.), 1.); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D trail; uniform float size, night, snow;
        ${NOISE}
        void main() {
          vec2 p = vUv * size;
          float scent = texture2D(trail, vUv).r;
          float grain = noise(p * 9.);
          float strength = smoothstep(.08, .55, scent * (.8 + .4 * fbm(p * 2.5)));
          vec3 violet = mix(vec3(.36, .1, .86), vec3(.8, .46, 1.), smoothstep(.4, .95, scent) * (.5 + .5 * grain));
          gl_FragColor = vec4(violet * mix(1.15, .8, night), strength * (.6 + .2 * grain) * (1. - snow));
        }`,
    }),
  );
  mesh.renderOrder = 1;

  const view = {
    mesh,
    /** Red: scent. Green: how clear the ground is. Blue: the same with a wide margin, for tall plants. */
    texture,
    /** True while the ground is still making room for fresh paint. */
    get settling(): boolean {
      return settling;
    },
    update({ scents, playerScents, food, tick, map }: GameState, seconds: number): void {
      const share = 1 - Math.exp(-(tick - lastTick) / CLEARING_TICKS);
      lastTick = tick;
      kept.fill(0);
      for (const cell of [map.nest, ...food.map((source) => source.cell)]) kept[cell] = 1;
      for (let i = 0; i < cleared.length; i++) cleared[i] += (Math.min(1, scents.trail[i] / BUSY) - cleared[i]) * share;
      const { recall, repulsion, alarm } = playerScents;
      const pace = Math.min(1, seconds * PAINT_PACE);
      settling = false;
      for (let i = 0; i < painted.length; i++) {
        const wanted = Number(recall[i] > tick || repulsion[i] > tick || alarm[i] > tick);
        if (painted[i] === wanted) continue;
        painted[i] = Math.abs(wanted - painted[i]) < 0.02 ? wanted : painted[i] + (wanted - painted[i]) * pace;
        settling = true;
      }
      const near = blurred(cleared.map((share, i) => Math.max(share, painted[i])), size, 1);
      const wide = blurred(near, size, 2);
      const free = blurred(kept, size, 2, 2);
      // Repulsion covers the trail for everyone, the player included.
      const smooth = blurred(scents.trail.map((scent, i) => (repulsion[i] > tick ? 0 : scent)), size, 1);
      for (let i = 0; i < cleared.length; i++) {
        // The square root keeps young, weak trails visible next to busy ones.
        pixels[i * 4] = 255 * Math.sqrt(Math.min(1, smooth[i] / (TRAIL.max * 0.75)));
        pixels[i * 4 + 1] = 255 * Math.min(1, near[i] * 1.6 + free[i] * 25);
        pixels[i * 4 + 2] = 255 * Math.min(1, wide[i] * 2.6 + free[i] * 40);
      }
      texture.needsUpdate = true;
    },
    dispose: () => texture.dispose(),
  };
  view.update(state, 1);
  return view;
}

const WHOLE = { value: 1 };

/**
 * Makes instances shrink away where ants pass, and gives the matching material for their shadow.
 * `tall` plants keep a wider distance, because they also hide what is behind them.
 * `grown` goes from 0, when none is there, to 1, when all are.
 */
export function yieldToAnts(material: THREE.MeshStandardMaterial, trail: THREE.Texture, size: number, tall: boolean, grown: THREE.IUniform<number> = WHOLE) {
  const patch = (shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }) => {
    shader.uniforms.cleared = { value: trail };
    shader.uniforms.grown = grown;
    shader.vertexShader = `uniform sampler2D cleared; uniform float grown;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      // Each one comes and goes at a moment of its own.
      transformed *= smoothstep(0., .15, grown - .85 * fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 43758.5));
      transformed *= 1. - smoothstep(.22, .6, texture2D(cleared, instanceMatrix[3].xz / ${size.toFixed(1)} + .5).${tall ? 'b' : 'g'});`,
    );
  };
  const depth = new THREE.MeshDepthMaterial({ map: material.map, alphaTest: material.alphaTest, side: material.side });
  for (const each of [material, depth]) {
    each.onBeforeCompile = patch;
    each.customProgramCacheKey = () => `yield-${tall}-${size}`;
  }
  return { material, depth };
}
