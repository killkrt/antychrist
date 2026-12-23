import * as THREE from 'three';
import { createRng, nextFloat } from '../../sim/rng.ts';

/** Kept apart from the sequences of the simulation: looks never change what happens. */
const LOOKS_STREAM = 99;
/** Things are grouped in squares of this many cells, so that those out of sight are not drawn. */
const TILE = 24;

export interface Spot {
  at: THREE.Vector3;
  /** Turn around the vertical, then tilt. */
  turn: number;
  tilt?: number;
  scale: number | THREE.Vector3;
  colour?: number;
}

export class Chance {
  private readonly rng;
  constructor(seed: number) {
    this.rng = createRng(seed, LOOKS_STREAM);
  }
  between(min: number, max: number): number {
    return min + nextFloat(this.rng) * (max - min);
  }
  happens(probability: number): boolean {
    return nextFloat(this.rng) < probability;
  }
  turn(): number {
    return this.between(0, Math.PI * 2);
  }
  oneOf<T>(list: readonly T[]): T {
    return list[Math.floor(nextFloat(this.rng) * list.length)];
  }
}

/** The same shape many times over, split by area. */
export function repeat(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  spots: readonly Spot[],
  options: { casts?: boolean; depth?: THREE.Material } = {},
): THREE.Group {
  const tiles = new Map<string, Spot[]>();
  for (const spot of spots) {
    const key = `${Math.floor(spot.at.x / TILE)} ${Math.floor(spot.at.z / TILE)}`;
    const tile = tiles.get(key);
    if (tile) tile.push(spot);
    else tiles.set(key, [spot]);
  }
  const group = new THREE.Group();
  const pose = new THREE.Object3D();
  pose.rotation.order = 'YXZ';
  const colour = new THREE.Color();
  for (const tile of tiles.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, tile.length);
    tile.forEach((spot, i) => {
      pose.position.copy(spot.at);
      pose.rotation.set(0, spot.turn, spot.tilt ?? 0);
      if (typeof spot.scale === 'number') pose.scale.setScalar(spot.scale);
      else pose.scale.copy(spot.scale);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
      if (spot.colour !== undefined) mesh.setColorAt(i, colour.set(spot.colour));
    });
    mesh.castShadow = options.casts ?? true;
    mesh.receiveShadow = true;
    if (options.depth) mesh.customDepthMaterial = options.depth;
    group.add(mesh);
  }
  return group;
}

/** A fixed number in [0, 1) for a thing and a purpose: variety in the looks that never touches the simulation. */
export function scatter(id: number, purpose: number): number {
  const mixed = Math.imul(id ^ (purpose * 0x9e3779b1), 0x85ebca6b);
  return ((mixed ^ (mixed >>> 13)) >>> 0) / 0x100000000;
}

/**
 * A leaf as a bent sheet, stem at the origin and tip at x = 1. `halfWidth` goes along its
 * length; `fold` lifts the sides, `arch` lifts the middle, `droop` lowers the tip.
 */
export function leafShape(
  halfWidth: (along: number) => number,
  { fold = 0.2, arch = 0.1, droop = 0, steps = 6, sides = 1 } = {},
): THREE.BufferGeometry {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const row = sides * 2 + 1;
  for (let i = 0; i <= steps; i++) {
    const along = i / steps;
    for (let k = -sides; k <= sides; k++) {
      const z = (halfWidth(along) * k) / sides;
      position.push(along, Math.abs(z) * fold + arch * Math.sin(along * Math.PI) - droop * along * along, z);
      uv.push(along, k / sides / 2 + 0.5);
      if (i === steps || k === sides) continue;
      const a = i * row + k + sides;
      index.push(a, a + 1, a + row, a + row, a + 1, a + row + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
