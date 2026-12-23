import * as THREE from 'three';
import { Terrain, xOf, yOf } from '../../sim/map.ts';
import type { GameMap } from '../../sim/map.ts';
import { blurred, readField } from './fields.ts';

/** Height of one step of elevation, in cells. */
const STEP_HEIGHT = 1.5;
/** Corners of the surface per cell, on each side. */
const DETAIL = 3;
/** No ground is higher or lower than this. */
const HIGHEST = 6;
const LOWEST = -4;
const NEST = { rimRadius: 1.9, rimHeight: 0.9, pitRadius: 1.1, pitSlope: 1.7 };
/** Heights of the pond banks and bottom, over the water and under the banks. The ground painting follows the same shape. */
export const POND = { shore: 0.32, below: 0.3, depth: 1.5 };

export interface Pond {
  x: number;
  z: number;
  radius: number;
  /** Height of the water. */
  level: number;
}

/** The shape of the land, shared by everything that stands on it. One cell is one unit; the map is centred on 0. */
export interface Ground {
  map: GameMap;
  geometry: THREE.BufferGeometry;
  ponds: Pond[];
  nest: THREE.Vector3;
  /** Middle of a cell, on the surface. */
  place(cell: number): THREE.Vector3;
  heightAt(x: number, z: number): number;
  /** The cell under a point. */
  cellUnder(x: number, z: number): number;
  /** The cell a ray from the camera falls on; null when it misses the map. */
  cellAlong(ray: THREE.Ray): number | null;
  /** Share of a terrain around each cell, 0–1. */
  share(terrain: Terrain): Float32Array;
}

export function createGround(map: GameMap): Ground {
  const { size } = map;
  const half = size / 2;
  const row = size * DETAIL + 1;
  const mask = (terrain: Terrain) => Float32Array.from(map.terrain, (kind) => (kind === terrain ? 1 : 0));
  const elevation = blurred(map.elevation, size, 3, 2);
  const water = blurred(mask(Terrain.water), size, 1);
  const shore = blurred(mask(Terrain.water), size, 2, 2);
  const nestX = xOf(map, map.nest) + 0.5 - half;
  const nestZ = yOf(map, map.nest) + 0.5 - half;
  const ponds = patches(map, Terrain.water).map((cells) => pondOver(map, cells, elevation));

  const shapeAt = (x: number, z: number): number => {
    const read = (field: Float32Array) => readField(field, size, x + half, z + half);
    let height = read(elevation) * STEP_HEIGHT + 0.18 * Math.sin(x * 0.7 + Math.sin(z * 0.5)) * Math.sin(z * 0.6);
    const wet = read(shore);
    if (wet > 0.01 && ponds.length > 0) {
      const away = (pond: Pond) => Math.hypot(pond.x - x, pond.z - z);
      const pond = ponds.reduce((best, other) => (away(other) < away(best) ? other : best));
      // The shore is level, so the water never spills over it.
      height = THREE.MathUtils.lerp(height, pond.level + POND.shore, THREE.MathUtils.smoothstep(wet, 0.02, 0.35));
      height -= THREE.MathUtils.smoothstep(read(water), 0.3, 0.85) * POND.depth;
    }
    const away = Math.hypot(x - nestX, z - nestZ);
    height += NEST.rimHeight * Math.exp(-((away - NEST.rimRadius) ** 2) / 1.1);
    return height - Math.max(0, NEST.pitRadius - away) * NEST.pitSlope;
  };

  const heights = new Float32Array(row * row);
  for (let i = 0; i < heights.length; i++) {
    heights[i] = shapeAt((i % row) / DETAIL - half, Math.floor(i / row) / DETAIL - half);
  }
  const heightAt = (x: number, z: number): number => {
    const column = THREE.MathUtils.clamp((x + half) * DETAIL, 0, row - 1.001);
    const line = THREE.MathUtils.clamp((z + half) * DETAIL, 0, row - 1.001);
    const left = Math.floor(column);
    const top = Math.floor(line);
    const corner = top * row + left;
    const { lerp } = THREE.MathUtils;
    return lerp(
      lerp(heights[corner], heights[corner + 1], column - left),
      lerp(heights[corner + row], heights[corner + row + 1], column - left),
      line - top,
    );
  };
  return {
    map,
    geometry: surface(heights, row, size),
    ponds,
    nest: new THREE.Vector3(nestX, heightAt(nestX, nestZ), nestZ),
    heightAt,
    place(cell) {
      const x = xOf(map, cell) + 0.5 - half;
      const z = yOf(map, cell) + 0.5 - half;
      return new THREE.Vector3(x, heightAt(x, z), z);
    },
    cellUnder(x, z) {
      const column = THREE.MathUtils.clamp(Math.floor(x + half), 0, size - 1);
      const line = THREE.MathUtils.clamp(Math.floor(z + half), 0, size - 1);
      return line * size + column;
    },
    cellAlong({ origin, direction }) {
      if (direction.y >= 0) return null;
      const above = (far: number) => origin.y + direction.y * far - heightAt(origin.x + direction.x * far, origin.z + direction.z * far);
      let near = Math.max(0, (HIGHEST - origin.y) / direction.y);
      let far = near;
      const end = (LOWEST - origin.y) / direction.y;
      while (far < end && above(far) > 0) {
        near = far;
        far += 0.5;
      }
      for (let i = 0; i < 8; i++) {
        const middle = (near + far) / 2;
        if (above(middle) > 0) near = middle;
        else far = middle;
      }
      const x = origin.x + direction.x * far;
      const z = origin.z + direction.z * far;
      return Math.abs(x) < half && Math.abs(z) < half ? this.cellUnder(x, z) : null;
    },
    share: (terrain) => blurred(mask(terrain), size, 1),
  };
}

/** Texture coordinates run from 0 to 1 over the map, in the order of the cells. */
function surface(heights: Float32Array, row: number, size: number): THREE.BufferGeometry {
  const position = new Float32Array(row * row * 3);
  const uv = new Float32Array(row * row * 2);
  const index = new Uint32Array((row - 1) * (row - 1) * 6);
  let next = 0;
  for (let line = 0; line < row; line++) {
    for (let column = 0; column < row; column++) {
      const i = line * row + column;
      const u = column / (row - 1);
      const v = line / (row - 1);
      position.set([(u - 0.5) * size, heights[i], (v - 0.5) * size], i * 3);
      uv.set([u, v], i * 2);
      if (column === row - 1 || line === row - 1) continue;
      index.set([i, i + row, i + 1, i + 1, i + row, i + row + 1], next);
      next += 6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  return geometry;
}

function pondOver(map: GameMap, cells: number[], elevation: Float32Array): Pond {
  const mean = (valueOf: (cell: number) => number) => cells.reduce((sum, cell) => sum + valueOf(cell), 0) / cells.length;
  const half = map.size / 2;
  const x = mean((cell) => xOf(map, cell)) + 0.5 - half;
  const z = mean((cell) => yOf(map, cell)) + 0.5 - half;
  const reach = Math.max(...cells.map((cell) => Math.hypot(xOf(map, cell) + 0.5 - half - x, yOf(map, cell) + 0.5 - half - z)));
  return { x, z, radius: reach + 3, level: mean((cell) => elevation[cell]) * STEP_HEIGHT - POND.below };
}

/** Groups of touching cells of one terrain. */
export function patches(map: GameMap, terrain: Terrain): number[][] {
  const seen = new Set<number>();
  const found: number[][] = [];
  map.terrain.forEach((kind, start) => {
    if (kind !== terrain || seen.has(start)) return;
    const patch = [start];
    seen.add(start);
    for (const cell of patch) {
      for (const next of around(map, cell)) {
        if (seen.has(next) || map.terrain[next] !== terrain) continue;
        seen.add(next);
        patch.push(next);
      }
    }
    found.push(patch);
  });
  return found;
}

export function around(map: GameMap, cell: number): number[] {
  const cells: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = xOf(map, cell) + dx;
      const y = yOf(map, cell) + dy;
      if ((dx !== 0 || dy !== 0) && x >= 0 && y >= 0 && x < map.size && y < map.size) cells.push(y * map.size + x);
    }
  }
  return cells;
}
