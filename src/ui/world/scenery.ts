import * as THREE from 'three';
import { gap, Terrain, xOf, yOf } from '../../sim/map.ts';
import type { GameMap } from '../../sim/map.ts';
import type { Assets, Model } from './assets.ts';
import type { Climate } from './climate.ts';
import { blurred, readField } from './fields.ts';
import { around, patches } from './ground.ts';
import type { Ground, Pond } from './ground.ts';
import { NOISE } from './groundPaint.ts';
import { Chance, leafShape, repeat } from './scatter.ts';
import type { Spot } from './scatter.ts';
import { yieldToAnts } from './trail.ts';

const LEAF_COLOURS = [0xb08a5c, 0x9a7148, 0xbf9a66, 0x8b6748, 0xa98f63, 0xc7a877, 0x7d5a40];
/** Fallen in autumn: warm, but never as bright as food. */
const AUTUMN_COLOURS = [0xa8783f, 0x8d5a34, 0xb08c4a, 0x7f4e34, 0x9a7440];
const GRASS_COLOURS = [0x6f8f35, 0x86a344, 0x5a7a2b, 0x9bb055, 0x7b9a3a];
const CRUMB_COLOURS = [0xb98d5f, 0xa3784c, 0xcaa273, 0x8f6640];
/** How deep the block of earth is under the lowest ground. */
const BLOCK_DEPTH = 7;
const MOST_CRUMBS = 1300;
/** No root is drawn closer than this to the nest, or it could lie across the entrance. */
const ROOT_FREE = 3.5;
/** Cells of water covered by one print of the ripples. */
const RIPPLE_SPREAD = 7;

/** Drawn once and shared by every game. */
let ripples: THREE.DataTexture | undefined;
let veins: THREE.CanvasTexture | undefined;

/** Everything that stands still: stones, roots, water, plants, litter, the nest and the block they rest on. */
export function buildScenery(ground: Ground, assets: Assets, seed: number, trail: THREE.Texture, climate: Climate) {
  const { map } = ground;
  const chance = new Chance(seed);
  const water = buildWater(ground, climate);
  const nest = buildNest(ground, chance);
  const group = new THREE.Group();
  group.add(
    buildStones(ground, assets, chance),
    buildRoots(ground, assets),
    buildLitter(ground, chance, trail),
    buildGrass(ground, chance, trail, climate),
    buildPlants(ground, assets, chance, trail, climate),
    buildShade(ground, chance),
    buildBlock(ground, assets),
    water.group,
    nest.group,
    // Last, so that the wood of a map stays where it has always been.
    buildAutumnLeaves(ground, chance, trail, climate),
  );
  return {
    group,
    water: water.material,
    /** The water that covers the low ground, there only while it does. */
    flood: water.flood,
    /** The mound grows with the colony. */
    growNest: (workers: number) => nest.grow(workers),
    /** How far above the bare ground an ant walks: over litter and roots. */
    footing: createFooting(withoutRootsAtNest(map)),
  };
}

/** The map as it is drawn: roots stop short of the nest. */
function withoutRootsAtNest(map: GameMap): GameMap {
  const terrain = map.terrain.map((kind, cell) => (kind === Terrain.root && gap(map, cell, map.nest) < ROOT_FREE ? Terrain.litter : kind));
  return { ...map, terrain };
}

function createFooting(map: GameMap): (x: number, z: number) => number {
  const lift = blurred(
    Array.from(map.terrain, (kind) => (kind === Terrain.root ? 0.95 : kind === Terrain.litter ? 0.1 : 0.03)),
    map.size,
    1,
  );
  return (x, z) => readField(lift, map.size, x + map.size / 2, z + map.size / 2);
}

/** Random points of the map that pass a test. */
function pointsWhere(ground: Ground, chance: Chance, tries: number, passes: (cell: number, x: number, z: number) => boolean) {
  const half = ground.map.size / 2 - 0.3;
  const points: THREE.Vector3[] = [];
  for (let i = 0; i < tries; i++) {
    const x = chance.between(-half, half);
    const z = chance.between(-half, half);
    if (passes(ground.cellUnder(x, z), x, z)) points.push(new THREE.Vector3(x, ground.heightAt(x, z), z));
  }
  return points;
}

/** Each patch of stone cells is covered with as few rocks as possible, the widest first. */
function buildStones(ground: Ground, assets: Assets, chance: Chance): THREE.Group {
  const { map } = ground;
  const spots: Spot[][] = assets.rocks.map(() => []);
  for (const patch of patches(map, Terrain.stone)) {
    const all = new Set(patch);
    const uncovered = new Set(patch);
    const roomAround = (cell: number) => {
      let room = 6;
      for (let dy = -5; dy <= 5; dy++) {
        for (let dx = -5; dx <= 5; dx++) {
          const x = xOf(map, cell) + dx;
          const y = yOf(map, cell) + dy;
          const outside = x < 0 || y < 0 || x >= map.size || y >= map.size;
          if (!outside && !all.has(y * map.size + x)) room = Math.min(room, Math.hypot(dx, dy));
        }
      }
      return room;
    };
    while (uncovered.size > 0) {
      const middle = [...uncovered].reduce((best, cell) => (roomAround(cell) > roomAround(best) ? cell : best));
      const radius = roomAround(middle);
      const at = ground.place(middle);
      at.y -= 0.1;
      const scale = new THREE.Vector3(radius * 1.22, radius * chance.between(1, 1.35), radius * 1.22);
      chance.oneOf(spots).push({ at, turn: chance.turn(), scale });
      for (const cell of uncovered) {
        const place = ground.place(cell);
        if (Math.hypot(place.x - at.x, place.z - at.z) <= radius) uncovered.delete(cell);
      }
    }
  }
  const pebbles = pointsWhere(ground, chance, 700, (cell) => map.terrain[cell] === Terrain.earth).map((at) => ({
    at,
    turn: chance.turn(),
    scale: new THREE.Vector3(chance.between(0.08, 0.22), chance.between(0.06, 0.14), chance.between(0.08, 0.22)),
    colour: chance.oneOf([0x9c8f7c, 0xb3a68f, 0x857a6b]),
  }));
  const group = new THREE.Group();
  assets.rocks.forEach(({ geometry, material }, i) => group.add(repeat(geometry, material, spots[i])));
  group.add(repeat(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 0.95 }), pebbles, { casts: false }));
  return group;
}

/** A root is a tube along its cells, thinner towards the ends and half sunk in the ground. */
function buildRoots(ground: Ground, assets: Assets): THREE.Group {
  const group = new THREE.Group();
  const bark = assets.ground.bark;
  const material = new THREE.MeshStandardMaterial({ map: bark, bumpMap: bark, bumpScale: 3, color: 0xd9b48c, roughness: 0.95 });
  const map = withoutRootsAtNest(ground.map);
  for (const patch of patches(map, Terrain.root)) {
    if (patch.length < 3) continue;
    const mesh = new THREE.Mesh(rootShape(ground, longestWay(map, patch)), material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

function longestWay(map: GameMap, patch: number[]): number[] {
  const cells = new Set(patch);
  const wayFrom = (start: number) => {
    const previous = new Map<number, number>([[start, -1]]);
    const queue = [start];
    for (const cell of queue) {
      for (const next of around(map, cell)) {
        if (!cells.has(next) || previous.has(next)) continue;
        previous.set(next, cell);
        queue.push(next);
      }
    }
    const way: number[] = [];
    for (let cell = queue[queue.length - 1]; cell !== -1; cell = previous.get(cell)!) way.push(cell);
    return way;
  };
  return wayFrom(wayFrom(patch[0])[0]);
}

function rootShape(ground: Ground, way: number[]): THREE.BufferGeometry {
  const RADIUS = 0.72;
  const SIDES = 12;
  const middle = new THREE.CatmullRomCurve3(way.filter((_, i) => i % 2 === 0 || i === way.length - 1).map(ground.place));
  const steps = way.length * 3;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const along = i / steps;
    const centre = middle.getPointAt(along);
    const ahead = middle.getTangentAt(along);
    const side = new THREE.Vector3(-ahead.z, 0, ahead.x).normalize();
    const taper = Math.min(1, along * 5 + 0.12, (1 - along) * 5 + 0.12) * (1 - along * 0.3);
    for (let k = 0; k <= SIDES; k++) {
      const angle = (k / SIDES) * Math.PI * 2;
      const knots = 1 + 0.1 * Math.sin(i * 0.8 + k * 2.1) + 0.06 * Math.sin(k * 5 + i * 0.2);
      const reach = RADIUS * taper * knots;
      const point = centre.clone().addScaledVector(side, Math.cos(angle) * reach * 1.15);
      position.push(point.x, point.y + Math.sin(angle) * reach + 0.12 * taper, point.z);
      uv.push((k / SIDES) * 0.7, along * way.length * 0.12);
      if (i === steps || k === SIDES) continue;
      const a = i * (SIDES + 1) + k;
      index.push(a, a + SIDES + 1, a + 1, a + 1, a + SIDES + 1, a + SIDES + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Clear at the edge, dark where it is deep, with the sky between the branches mirrored on top. */
function buildWater(ground: Ground, climate: Climate) {
  const material = waterMaterial(ground, null);
  const group = new THREE.Group();
  for (const pond of ground.ponds) {
    for (const shape of [waterSheet(ground, pond), waterSides(ground, pond)]) group.add(new THREE.Mesh(shape, material));
  }
  const flood = new THREE.Mesh(ground.geometry, waterMaterial(ground, climate));
  flood.visible = false;
  group.add(flood);
  return { group, material, flood };
}

/** Height that the water reaches on low ground after the rain: just short of where the ground starts to rise. */
const FLOOD = { level: 0.8, from: -1.2 };

/** `flooding` makes a sheet as wide as the map, whose height follows the flood; otherwise it is the water of the ponds. */
function waterMaterial(ground: Ground, flooding: Climate | null) {
  const material = new THREE.MeshPhysicalMaterial({
    color: flooding ? 0x3a3420 : 0x1b3022,
    roughness: 0.08,
    ior: 1.33,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    normalMap: (ripples ??= rippleTexture()),
    normalScale: new THREE.Vector2(0.07, 0.07),
  });
  const half = (ground.map.size / 2).toFixed(1);
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `${flooding ? 'uniform float flood;' : 'attribute float depth;'}\nvarying float deep;\nvarying vec3 onMap;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      `#include <project_vertex>\nonMap = (modelMatrix * vec4(transformed, 1.)).xyz;\n${flooding ? '' : 'deep = depth;'}`,
    );
    if (flooding) {
      shader.uniforms.flood = flooding.flood;
      shader.vertexShader = shader.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvNormalMapUv += position.xz / ${RIPPLE_SPREAD.toFixed(1)} - uv;`)
        .replace('#include <begin_vertex>', `vec3 transformed = position;\nfloat level = mix(${FLOOD.from.toFixed(2)}, ${FLOOD.level.toFixed(2)}, flood);\ndeep = level - position.y;\ntransformed.y = level;`);
    }
    shader.fragmentShader = `varying float deep;\nvarying vec3 onMap;\n${NOISE}\n${MIRROR}\n${shader.fragmentShader}`
      // A pond at the edge of the map is cut like the rest of the block.
      .replace('#include <clipping_planes_fragment>', `if (deep < 0. || max(abs(onMap.x), abs(onMap.z)) > ${half}${flooding ? ` || distance(onMap.xz, vec2(${ground.nest.x.toFixed(2)}, ${ground.nest.z.toFixed(2)})) < 3.5` : ''}) discard;`)
      // The sun would burn a white hole in the picture; the sky is reflection enough.
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= .008;')
      // The water hides the bottom by as much of it as one looks through; what it mirrors lies on top, whole.
      .replace(
        '#include <opaque_fragment>',
        `vec3 seen = normalize(vViewPosition);
        float murk = 1. - exp(-.95 * deep / max(.35, dot(normalize(vNormal), seen)));
        vec3 mirrored = mirror(inverseTransformDirection(reflect(-seen, normal), viewMatrix));
        // A paler sky than the real one: at night a bright blue pond would outshine the ants.
        vec3 sky = hemisphereLights[0].skyColor;
        mirrored *= mix(vec3(dot(sky, vec3(.25, .65, .1))), sky, .5);
        float shine = .115 + .885 * pow(1. - saturate(dot(normal, seen)), 5.);
        gl_FragColor = vec4(totalDiffuse * murk + (totalSpecular + mirrored * shine) * smoothstep(0., .08, deep), murk);`,
      )
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  material.customProgramCacheKey = () => (flooding ? `flood ${ground.nest.x} ${ground.nest.z}` : 'pond');
  return material;
}

/** What is above the pond, seen in the water: bright sky through gaps between dark leaves. */
const MIRROR = /* glsl */ `
vec3 mirror(vec3 way) {
  vec2 above = onMap.xz + way.xz / max(way.y, .2) * 9.;
  float gaps = smoothstep(.45, .63, fbm(above * .3) + .12 * (noise(above * 1.9) - .5));
  return mix(vec3(.05, .08, .04), vec3(.95, 1., 1.), gaps) * smoothstep(-.1, .2, way.y);
}`;

/** A round sheet that knows how deep the water is under each of its points. */
function waterSheet(ground: Ground, pond: Pond): THREE.BufferGeometry {
  const sheet = new THREE.RingGeometry(0, pond.radius, 96, Math.ceil(pond.radius * 3)).rotateX(-Math.PI / 2);
  sheet.translate(pond.x, pond.level, pond.z);
  const { position, uv } = sheet.attributes;
  const depth = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    depth[i] = pond.level - ground.heightAt(x, z);
    uv.setXY(i, x / RIPPLE_SPREAD, z / RIPPLE_SPREAD);
  }
  sheet.setAttribute('depth', new THREE.BufferAttribute(depth, 1));
  return sheet;
}

/** Where a pond touches the edge of the map one looks into it from the side, as into a tank. */
function waterSides(ground: Ground, pond: Pond): THREE.BufferGeometry {
  const edge = ground.map.size / 2 - 0.002;
  const step = 0.25;
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  for (const [outX, outZ] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const middle = outX === 0 ? pond.x : pond.z;
    if (edge - (pond.x * outX + pond.z * outZ) > pond.radius) continue;
    const post = (along: number) => {
      const x = outX === 0 ? along : outX * edge;
      const z = outX === 0 ? outZ * edge : along;
      return { x, z, low: Math.min(pond.level, ground.heightAt(x, z)) };
    };
    const end = Math.min(edge, middle + pond.radius);
    for (let along = Math.max(-edge, middle - pond.radius); along < end; along += step) {
      const a = post(along);
      const b = post(Math.min(end, along + step));
      if (a.low === pond.level && b.low === pond.level) continue;
      // The corners go round so that the face looks outwards on every side.
      const [first, last] = outZ - outX > 0 ? [a, b] : [b, a];
      for (const [{ x, z, low }, top] of [[first, 0], [last, 0], [last, 1], [first, 0], [last, 1], [first, 1]] as const) {
        position.push(x, top ? pond.level : low, z);
        normal.push(outX, 0, outZ);
        uv.push((x + z) / RIPPLE_SPREAD, 0);
      }
    }
  }
  const sides = new THREE.BufferGeometry();
  sides.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  sides.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  sides.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  sides.setAttribute('depth', new THREE.Float32BufferAttribute(new Float32Array(position.length / 3).fill(1.2), 1));
  return sides;
}

function rippleTexture(): THREE.DataTexture {
  const SIZE = 128;
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  const turn = (Math.PI * 2) / SIZE;
  // Whole waves only, so that the texture repeats without a seam.
  const waves = [[1, 2, 0.5], [3, -1, 0.35], [-2, 4, 0.25], [5, 3, 0.15], [-4, -5, 0.12]];
  for (let i = 0; i < SIZE * SIZE; i++) {
    let dx = 0;
    let dy = 0;
    for (const [across, down, height] of waves) {
      const slope = height * Math.cos(((i % SIZE) * across + Math.floor(i / SIZE) * down) * turn + across * 3);
      dx += slope * across * 0.25;
      dy += slope * down * 0.25;
    }
    const length = Math.hypot(dx, dy, 1);
    pixels.set([dx / length, dy / length, 1 / length].map((value) => (value * 0.5 + 0.5) * 255), i * 4);
    pixels[i * 4 + 3] = 255;
  }
  const texture = new THREE.DataTexture(pixels, SIZE, SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function buildLitter(ground: Ground, chance: Chance, trail: THREE.Texture): THREE.Group {
  const { map } = ground;
  const spots = pointsWhere(ground, chance, 3000, (cell) => {
    const terrain = map.terrain[cell];
    if (terrain === Terrain.litter) return chance.happens(0.62);
    return terrain <= Terrain.grass && chance.happens(0.06);
  }).map((at): Spot => {
    at.y += chance.between(0.02, 0.12);
    return {
      at,
      turn: chance.turn(),
      tilt: chance.between(-0.12, 0.08),
      scale: chance.between(1, 2.5),
      colour: chance.oneOf(LEAF_COLOURS),
    };
  });
  const { material, depth } = yieldToAnts(deadLeaf(), trail, map.size, false);
  return repeat(deadLeafShape(), material, spots, { depth });
}

const deadLeafShape = () =>
  leafShape((along) => 0.3 * Math.sin(Math.PI * along ** 0.8) * (1 + 0.1 * Math.sin(along * 40)), { fold: 0.28, steps: 7 });
const deadLeaf = () => new THREE.MeshStandardMaterial({ map: (veins ??= leafVeins()), roughness: 0.75, side: THREE.DoubleSide, envMapIntensity: 0.6 });

/** They fall where there are branches above: open ground stays open to the eye. */
function buildAutumnLeaves(ground: Ground, chance: Chance, trail: THREE.Texture, climate: Climate): THREE.Group {
  const { map } = ground;
  const spots = pointsWhere(ground, chance, 4200, (cell) => map.terrain[cell] <= Terrain.grass && chance.happens(map.cover[cell] < 0.35 ? 0.05 : 0.25 + map.cover[cell] * 0.45)).map((at): Spot => {
    at.y += chance.between(0.05, 0.2);
    return { at, turn: chance.turn(), tilt: chance.between(-0.2, 0.15), scale: chance.between(0.9, 2.2), colour: chance.oneOf(AUTUMN_COLOURS) };
  });
  const { material, depth } = yieldToAnts(deadLeaf(), trail, map.size, false, climate.autumn);
  return repeat(deadLeafShape(), material, spots, { depth });
}

/** Pale ribs on a mottled leaf; the colour comes from each leaf. */
function leafVeins(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const draw = canvas.getContext('2d')!;
  const chance = new Chance(1);
  draw.fillStyle = '#e9e2d6';
  draw.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 320; i++) {
    draw.fillStyle = `rgba(90, 50, 20, ${chance.between(0, 0.16)})`;
    draw.beginPath();
    draw.arc(chance.between(0, 256), chance.between(0, 128), chance.between(1, 9), 0, 7);
    draw.fill();
  }
  draw.strokeStyle = 'rgba(255, 240, 205, 0.75)';
  draw.lineWidth = 3;
  draw.beginPath();
  draw.moveTo(0, 64);
  draw.lineTo(256, 64);
  draw.stroke();
  draw.lineWidth = 1.2;
  for (let x = 10; x < 250; x += 20) {
    for (const side of [-60, 60]) {
      draw.beginPath();
      draw.moveTo(x, 64);
      draw.lineTo(x + 34, 64 + side);
      draw.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function buildGrass(ground: Ground, chance: Chance, trail: THREE.Texture, climate: Climate): THREE.Group {
  const { map } = ground;
  const blade = leafShape((along) => 0.055 * (1 - along * along), { fold: 0.3, arch: 0, steps: 4 }).rotateZ(1.25);
  const position = blade.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setX(i, position.getX(i) + 0.35 * position.getY(i) ** 2);
  blade.computeVertexNormals();
  const spots = pointsWhere(ground, chance, 52_000, (cell) => map.terrain[cell] === Terrain.grass).map((at): Spot => ({
    at,
    turn: chance.turn(),
    tilt: chance.between(-0.25, 0.2),
    scale: chance.between(0.4, 0.95),
    colour: chance.oneOf(GRASS_COLOURS),
  }));
  const { material } = yieldToAnts(new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }), trail, map.size, false);
  // The very same colour object: when the season changes it, the grass changes with it.
  material.color = climate.foliage.grass;
  return repeat(blade, material, spots, { casts: false });
}

/** Plants grow where the ground is covered: a thicket seen from afar means shelter. */
function buildPlants(ground: Ground, assets: Assets, chance: Chance, trail: THREE.Texture, climate: Climate): THREE.Group {
  const { map } = ground;
  const group = new THREE.Group();
  const grow = (models: Model[], tries: number, minCover: number, density: number, scale: [number, number], colour: number, season: THREE.Color, grown?: THREE.IUniform<number>) => {
    const points = pointsWhere(
      ground,
      chance,
      tries,
      (cell) => map.terrain[cell] <= Terrain.grass && map.cover[cell] > minCover && chance.happens(density),
    );
    models.forEach((model, i) => {
      const spots = points
        .filter((_, k) => k % models.length === i)
        .map((at): Spot => ({ at, turn: chance.turn(), scale: chance.between(...scale), colour }));
      const { material, depth } = yieldToAnts(model.material.clone(), trail, map.size, true, grown);
      material.color = season;
      group.add(repeat(model.geometry, material, spots, { depth }));
    });
  };
  grow(assets.sorrels, 1000, 0.45, 0.33, [50, 85], 0xffffff, climate.foliage.sorrel);
  grow(assets.ferns, 300, 0.62, 0.32, [8, 13], 0xdfe8d8, climate.foliage.fern);
  grow(assets.celandines, 320, 0.55, 0.26, [18, 30], 0xe6ecdc, climate.foliage.sorrel, climate.bloom);
  return group;
}

/**
 * Leaves that are never seen, only their shadow: they break the light over covered ground, whatever
 * the hour. Seen from the sun they lie exactly on their spot, in front of everything else.
 */
function buildShade(ground: Ground, chance: Chance): THREE.Group {
  const { cover } = ground.map;
  const spots = pointsWhere(ground, chance, 3000, (cell) => chance.happens(Math.max(0, (cover[cell] - 0.33) * 1.5))).map(
    (at): Spot => ({ at, turn: chance.turn(), scale: chance.between(2, 4.2) }),
  );
  const shape = leafShape((along) => 0.34 * Math.sin(Math.PI * along), { fold: 0, arch: 0, steps: 6 }).translate(-0.5, 0, 0);
  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
  unseen.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position = vec4(2., 2., 2., 1.);');
  };
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z = -.98 * gl_Position.w;');
  };
  return repeat(shape, unseen, spots, { depth });
}

/** A mound of carried-out crumbs around a dark hole. */
function buildNest(ground: Ground, chance: Chance) {
  const { nest } = ground;
  const crumbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 1 }), MOST_CRUMBS);
  const pose = new THREE.Object3D();
  const colour = new THREE.Color();
  for (let i = 0; i < MOST_CRUMBS; i++) {
    const angle = chance.turn();
    const spread = 1 + (i / MOST_CRUMBS) * 0.6;
    const away = 1.05 + Math.abs(chance.between(-1, 1) + chance.between(-1, 1)) * 1.4 * spread;
    const x = nest.x + Math.cos(angle) * away;
    const z = nest.z + Math.sin(angle) * away;
    pose.position.set(x, ground.heightAt(x, z) + 0.02, z);
    pose.rotation.set(chance.turn(), chance.turn(), 0);
    pose.scale.setScalar(chance.between(0.05, 0.14));
    pose.updateMatrix();
    crumbs.setMatrixAt(i, pose.matrix);
    crumbs.setColorAt(i, colour.set(chance.oneOf(CRUMB_COLOURS)));
  }
  crumbs.receiveShadow = true;
  crumbs.computeBoundingSphere();
  const hole = new THREE.Mesh(
    new THREE.CircleGeometry(0.98, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0x080403,
      // Marked like an ant, so that those already inside do not show through.
      stencilWrite: true,
      stencilRef: 1,
      stencilZPass: THREE.ReplaceStencilOp,
    }),
  );
  hole.position.set(nest.x, ground.heightAt(nest.x + 0.9, nest.z) - 0.1, nest.z);
  const group = new THREE.Group();
  group.add(crumbs, hole);
  return { group, grow: (workers: number) => (crumbs.count = Math.min(MOST_CRUMBS, 500 + workers * 2)) };
}

/** The cut sides of the diorama, dark humus over paler soil. */
function buildBlock(ground: Ground, assets: Assets): THREE.Group {
  const { size } = ground.map;
  const half = size / 2;
  const STEPS = size * 2;
  const position: number[] = [];
  const colour: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const layers: [number, THREE.Color][] = [[0, new THREE.Color(0x4a3524)], [1, new THREE.Color(0x3a281c)], [2.6, new THREE.Color(0x7d5a3c)], [BLOCK_DEPTH, new THREE.Color(0x4d3726)]];
  const sides: ((t: number) => [number, number])[] = [(t) => [t, half], (t) => [-t, -half], (t) => [-half, t], (t) => [half, -t]];
  for (const side of sides) {
    for (let i = 0; i <= STEPS; i++) {
      const [x, z] = side((i / STEPS) * size - half);
      const top = ground.heightAt(x, z);
      layers.forEach(([depth, shade], k) => {
        const wave = k === 0 || k === layers.length - 1 ? 0 : 0.35 * Math.sin(i * 0.13 + k * 2) + 0.2 * Math.sin(i * 0.41);
        const y = k === layers.length - 1 ? -BLOCK_DEPTH : top - depth + wave;
        position.push(x, y, z);
        colour.push(shade.r, shade.g, shade.b);
        uv.push((i / STEPS) * 6, y / 16);
        if (i === STEPS || k === layers.length - 1) return;
        const a = position.length / 3 - 1;
        index.push(a, a + 1, a + layers.length, a + layers.length, a + 1, a + layers.length + 1);
      });
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const soil = new THREE.MeshStandardMaterial({ map: assets.ground.earth, vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  soil.color.setScalar(4.5);
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geometry, soil));
  return group;
}
