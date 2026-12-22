import * as THREE from 'three';
import type { GameState } from '../sim/game.ts';
import { TRAIL } from '../sim/tuning.ts';
import { cellTexture } from './ground.ts';
import type { Ground } from './ground.ts';

/** A colour the ground never has. */
const COLOUR = [200, 100, 255];
const STRONGEST = 0.9;

/** The trail scent as a violet glow on the ground, light enough for dark ants to stand out on it. */
export function createTrailView(state: GameState, ground: Ground) {
  const pixels = new Uint8Array(state.scents.trail.length * 4);
  for (let i = 0; i < pixels.length; i++) pixels[i] = i % 4 === 3 ? 0 : COLOUR[i % 4];
  const texture = cellTexture(pixels, state.map.size);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    ground.geometry,
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  mesh.position.y = 0.04;

  return {
    mesh,
    update({ scents }: GameState): void {
      // The square root keeps young, weak trails visible next to busy ones.
      scents.trail.forEach((scent, cell) => {
        pixels[cell * 4 + 3] = 255 * STRONGEST * Math.sqrt(scent / TRAIL.max);
      });
      texture.needsUpdate = true;
    },
  };
}
