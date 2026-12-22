import * as THREE from 'three';
import { cellAt, Terrain, xOf, yOf } from '../sim/map.ts';
import type { GameMap } from '../sim/map.ts';

/** Height of one step of elevation, in cells. */
const STEP_HEIGHT = 1.1;
const BASE_DEPTH = 4;
const COLOURS: Record<Terrain, [number, number, number]> = {
  [Terrain.earth]: [206, 176, 132],
  [Terrain.litter]: [176, 134, 90],
  [Terrain.grass]: [142, 170, 92],
  [Terrain.stone]: [150, 146, 140],
  [Terrain.root]: [128, 88, 60],
  [Terrain.water]: [86, 142, 178],
};

/** The shape of the land, shared by everything that stands on it. One cell is one unit; the map is centred on 0. */
export interface Ground {
  geometry: THREE.BufferGeometry;
  /** Middle of a cell, on the surface. */
  place(cell: number): THREE.Vector3;
  heightAt(x: number, z: number): number;
}

export function createGround(map: GameMap): Ground {
  const { size } = map;
  const corners = smoothCorners(map);
  const row = size + 1;
  const geometry = new THREE.PlaneGeometry(size, size, size, size).rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setY(i, corners[i]);
  geometry.computeVertexNormals();

  const heightAt = (x: number, z: number) => {
    const gx = THREE.MathUtils.clamp(x + size / 2, 0, size - 0.001);
    const gz = THREE.MathUtils.clamp(z + size / 2, 0, size - 0.001);
    const column = Math.floor(gx);
    const line = Math.floor(gz);
    const { lerp } = THREE.MathUtils;
    const corner = line * row + column;
    return lerp(
      lerp(corners[corner], corners[corner + 1], gx - column),
      lerp(corners[corner + row], corners[corner + row + 1], gx - column),
      gz - line,
    );
  };
  const place = (cell: number) => {
    const x = xOf(map, cell) + 0.5 - size / 2;
    const z = yOf(map, cell) + 0.5 - size / 2;
    return new THREE.Vector3(x, heightAt(x, z), z);
  };
  return { geometry, place, heightAt };
}

/** Heights at the corners of the cells, blurred so that steps become slopes. */
function smoothCorners(map: GameMap): Float32Array {
  const { size } = map;
  const corners = new Float32Array((size + 1) * (size + 1));
  const reach = 3;
  for (let y = 0; y <= size; y++) {
    for (let x = 0; x <= size; x++) {
      let sum = 0;
      let count = 0;
      for (let cy = Math.max(0, y - reach); cy < Math.min(size, y + reach); cy++) {
        for (let cx = Math.max(0, x - reach); cx < Math.min(size, x + reach); cx++) {
          sum += map.elevation[cellAt(map, cx, cy)];
          count++;
        }
      }
      corners[y * (size + 1) + x] = (sum / count) * STEP_HEIGHT;
    }
  }
  return corners;
}

/** Terrain, stones and the block of earth they rest on. */
export function buildLand(map: GameMap, ground: Ground): THREE.Group {
  const land = new THREE.Group();
  const surface = new THREE.Mesh(
    ground.geometry,
    new THREE.MeshStandardMaterial({ map: groundTexture(map), roughness: 1 }),
  );
  surface.receiveShadow = true;
  const block = new THREE.Mesh(
    new THREE.BoxGeometry(map.size, BASE_DEPTH, map.size),
    new THREE.MeshStandardMaterial({ color: 0x6b4c35, roughness: 1 }),
  );
  block.position.y = -BASE_DEPTH / 2 - 0.02;
  land.add(surface, block, buildStones(map, ground), buildNest(map, ground));
  return land;
}

/** One pixel per cell, darker where the canopy hides it. */
function groundTexture(map: GameMap): THREE.DataTexture {
  const pixels = new Uint8Array(map.terrain.length * 4);
  map.terrain.forEach((terrain, cell) => {
    const light = 1.08 - map.cover[cell] * 0.38;
    COLOURS[terrain as Terrain].forEach((channel, i) => {
      pixels[cell * 4 + i] = Math.min(255, channel * light);
    });
    pixels[cell * 4 + 3] = 255;
  });
  const texture = cellTexture(pixels, map.size);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A texture with one pixel per cell that lies on the ground the right way round. */
export function cellTexture(pixels: Uint8Array, size: number): THREE.DataTexture {
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = THREE.LinearFilter;
  // Cells are stored from the top row down, the plane counts from the bottom up.
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.y = -1;
  texture.needsUpdate = true;
  return texture;
}

function buildStones(map: GameMap, ground: Ground): THREE.InstancedMesh {
  const cells = [...map.terrain.keys()].filter((cell) => map.terrain[cell] === Terrain.stone);
  const stones = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.78, 1),
    new THREE.MeshStandardMaterial({ color: 0xa39d94, roughness: 0.95, flatShading: true }),
    cells.length,
  );
  const pose = new THREE.Object3D();
  cells.forEach((cell, i) => {
    pose.position.copy(ground.place(cell));
    pose.rotation.set(scatter(cell, 1) * 6, scatter(cell, 2) * 6, 0);
    pose.scale.setScalar(0.85 + scatter(cell, 3) * 0.45);
    pose.updateMatrix();
    stones.setMatrixAt(i, pose.matrix);
  });
  stones.castShadow = true;
  stones.receiveShadow = true;
  return stones;
}

function buildNest(map: GameMap, ground: Ground): THREE.Group {
  const nest = new THREE.Group();
  const mound = new THREE.Mesh(
    new THREE.TorusGeometry(1.15, 0.5, 10, 28).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xe4c795, roughness: 1 }),
  );
  mound.scale.y = 0.75;
  mound.castShadow = true;
  mound.receiveShadow = true;
  const hole = new THREE.Mesh(
    new THREE.CircleGeometry(0.85, 28).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x1c110b }),
  );
  hole.position.y = 0.12;
  nest.add(mound, hole);
  nest.position.copy(ground.place(map.nest));
  return nest;
}

/** A fixed number in [0, 1) for a thing and a purpose: variety in the looks that never touches the simulation. */
export function scatter(id: number, purpose: number): number {
  const mixed = Math.imul(id ^ (purpose * 0x9e3779b1), 0x85ebca6b);
  return ((mixed ^ (mixed >>> 13)) >>> 0) / 0x100000000;
}
