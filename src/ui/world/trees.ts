import * as THREE from 'three';
import { xOf, yOf } from '../../sim/map.ts';
import type { GameMap, Tree, TreeKind } from '../../sim/map.ts';
import type { Assets } from './assets.ts';
import type { Ground } from './ground.ts';
import { NOISE } from './groundPaint.ts';
import { tube } from './roots.ts';
import { Chance } from './scatter.ts';

/** Cells of trunk that are drawn: above, the picture lets go of it, as a photograph would. */
const HEIGHT = 25;
const RINGS = 48;
const SIDES = 96;
/** Only the foot casts a shadow: a whole trunk would lay one across the map at dawn, and it would look like shelter. */
const SHADOW_HEIGHT = 5.5;
/** How each bark is laid: turns of the picture around the trunk, cells it covers upwards, its colour and how deep its cracks are. */
const BARKS: Record<TreeKind, { around: number; upwards: number; colour: THREE.Color; depth: number; furrows: number; moss: number }> = {
  pine: { around: 2, upwards: 15, colour: new THREE.Color(2.05, 1.8, 1.62), depth: 9, furrows: 0.05, moss: 0.35 },
  cherry: { around: 2, upwards: 14, colour: new THREE.Color(1.75, 1.42, 1.3), depth: 6, furrows: 0.015, moss: 0.3 },
  oak: { around: 3, upwards: 21, colour: new THREE.Color(2.5, 2.35, 2.1), depth: 9, furrows: 0.045, moss: 0.75 },
};
/** What is left of a trunk that stands in front of something worth seeing; its foot stays whole up to `FOOT`. */
const THIN = 0.3;
const FOOT = 2.6;
/** Something of this weight has to be behind a trunk to thin it: see `Sight`. */
const WORTH = 1;
/** Share of the way to thin made in a second, back to solid, and seconds it waits before going back. */
const PACE = { thin: 6, solid: 1.6, wait: 1.2 };

/** A cell that should not be hidden, and how much it matters: from 1 on, one is enough. */
export interface Sight {
  cell: number;
  weight: number;
}

interface Trunk {
  tree: Tree;
  x: number;
  z: number;
  foot: number;
  /** 0 solid, 1 thin. */
  thin: THREE.IUniform<number>;
  /** Weight of what it hides right now. */
  hiding: number;
  clearSince: number;
}

/** The great trees: trunks that turn thin when they stand in the way, with roots that never do. */
export function buildTrees(ground: Ground, assets: Assets, seed: number) {
  const { map } = ground;
  const chance = new Chance(seed ^ 0x7ee5);
  const group = new THREE.Group();
  const trunks = map.trees.map((tree): Trunk => {
    const x = tree.x - map.size / 2;
    const z = tree.y - map.size / 2;
    const trunk: Trunk = { tree, x, z, foot: ground.heightAt(x, z), thin: { value: 0 }, hiding: 0, clearSince: Infinity };
    group.add(...trunkMeshes(ground, assets, trunk, chance), rootsMesh(ground, assets, trunk));
    return trunk;
  });

  return {
    group,
    /** A trunk between the camera and what the player must be able to see turns thin. */
    update(camera: THREE.Vector3, sights: Iterable<Sight>, seconds: number): void {
      if (trunks.length === 0) return;
      for (const trunk of trunks) trunk.hiding = 0;
      for (const { cell, weight } of sights) {
        for (const trunk of trunks) if (trunk.hiding < WORTH && hides(map, trunk, camera, cell)) trunk.hiding += weight;
      }
      for (const trunk of trunks) {
        const inside = Math.hypot(camera.x - trunk.x, camera.z - trunk.z) < trunk.tree.radius + 4 && camera.y < trunk.foot + HEIGHT + 4;
        trunk.clearSince = trunk.hiding >= WORTH || inside ? 0 : trunk.clearSince + seconds;
        const wanted = trunk.clearSince < PACE.wait ? 1 : 0;
        trunk.thin.value += (wanted - trunk.thin.value) * (1 - Math.exp(-seconds * (wanted ? PACE.thin : PACE.solid)));
      }
    },
  };
}

/** Whether the line from a cell to the camera goes through the trunk, below its top. */
function hides(map: GameMap, { tree, x, z, foot }: Trunk, camera: THREE.Vector3, cell: number): boolean {
  const fromX = xOf(map, cell) + 0.5 - map.size / 2;
  const fromZ = yOf(map, cell) + 0.5 - map.size / 2;
  const [wayX, wayZ] = [camera.x - fromX, camera.z - fromZ];
  // The share of the line that is lower than the top of the trunk.
  const low = Math.min(1, (HEIGHT * 0.8) / Math.max(1, camera.y - foot));
  const length = wayX * wayX + wayZ * wayZ;
  const nearest = THREE.MathUtils.clamp(((x - fromX) * wayX + (z - fromZ) * wayZ) / Math.max(length, 1e-6), 0, low);
  return Math.hypot(fromX + wayX * nearest - x, fromZ + wayZ * nearest - z) < tree.radius + 0.4;
}

/** Wide at the foot, where each root lifts the bark into a buttress, then nearly straight. */
function trunkMeshes(ground: Ground, assets: Assets, trunk: Trunk, chance: Chance): THREE.Mesh[] {
  const { tree, x, z, foot, thin } = trunk;
  const { map } = ground;
  const { around, upwards, furrows } = BARKS[tree.kind];
  const buttresses = tree.roots.map(([first]) => Math.atan2(yOf(map, first) + 0.5 - tree.y, xOf(map, first) + 0.5 - tree.x));
  const phase = chance.turn();
  const lean = { x: chance.between(-0.05, 0.05), z: chance.between(-0.05, 0.05) };
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const radiusAt = (angle: number, up: number): number => {
    let lift = 0;
    for (const buttress of buttresses) {
      const off = Math.atan2(Math.sin(angle - buttress), Math.cos(angle - buttress));
      lift = Math.max(lift, Math.exp(-((off / 0.24) ** 2)));
    }
    const swell = 1 + 0.035 * Math.sin(angle * 3 + phase) + 0.025 * Math.sin(angle * 5 - phase * 2 + up * 0.12);
    const ribs = furrows * Math.sin(angle * 23 + Math.sin(up * 0.5 + phase) * 1.4) * Math.sin(angle * 9 + up * 0.35);
    return tree.radius * (0.8 + 0.15 * Math.exp(-up / 2.6)) * (swell + ribs) + lift * 1.25 * Math.exp(-up / 1.5);
  };
  for (let ring = 0; ring <= RINGS; ring++) {
    // Rings are closer together near the ground, where the shape changes most.
    const up = (ring / RINGS) ** 1.7 * HEIGHT;
    for (let side = 0; side <= SIDES; side++) {
      const angle = ((side % SIDES) / SIDES) * Math.PI * 2;
      const radius = radiusAt(angle, up);
      const px = x + Math.cos(angle) * radius + lean.x * up;
      const pz = z + Math.sin(angle) * radius + lean.z * up;
      // The lowest ring is under the ground, whatever its slope.
      position.push(px, ring === 0 ? ground.heightAt(px, pz) - 0.6 : foot + up, pz);
      uv.push((side / SIDES) * around, up / upwards);
      if (ring === RINGS || side === SIDES) continue;
      const a = ring * (SIDES + 1) + side;
      index.push(a, a + SIDES + 1, a + 1, a + 1, a + SIDES + 1, a + SIDES + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  closeSeam(geometry.getAttribute('normal'));

  const mesh = new THREE.Mesh(geometry, barkMaterial(assets, tree.kind, foot, thin));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.customDepthMaterial = shortShadow(foot);
  // After the ground, the scents and the ants, so that all of them show through; before the faint shapes of the ants
  // it hides, and before the signals, which nothing hides.
  mesh.renderOrder = 3.9;

  // The heart of the trunk, at the height where it turns thin: without it one would look down into a hole.
  const heart = new THREE.CircleGeometry(1, SIDES).rotateX(-Math.PI / 2);
  const rim = heart.getAttribute('position');
  for (let i = 0; i < rim.count; i++) {
    const angle = Math.atan2(rim.getZ(i), rim.getX(i));
    const radius = i === 0 ? 0 : radiusAt(angle, FOOT) - 0.06;
    rim.setXYZ(i, x + Math.cos(angle) * radius + lean.x * FOOT, foot + FOOT, z + Math.sin(angle) * radius + lean.z * FOOT);
  }
  heart.computeBoundingSphere();
  const wood = new THREE.Mesh(heart, heartMaterial());
  wood.receiveShadow = true;
  return [mesh, wood];
}

/** Rings of wood, dark: it is a cut that only the eye makes. */
function heartMaterial(): THREE.Material {
  const material = new THREE.MeshStandardMaterial({ color: 0x4f3826, roughness: 1, envMapIntensity: 0.4 });
  material.userData.takesSnow = true;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `varying vec2 onWood;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nonWood = uv - .5;');
    shader.fragmentShader = `varying vec2 onWood;\n${NOISE}\n${shader.fragmentShader}`.replace(
      '#include <map_fragment>',
      `float ring = length(onWood) * 2.;
      diffuseColor.rgb *= (.86 + .1 * sin(ring * 44. + 6. * noise(onWood * 6.))) * mix(1., .45, smoothstep(.82, 1., ring));`,
    );
  };
  material.customProgramCacheKey = () => 'heart of a tree';
  return material;
}

/** The first and last column of the trunk are the same line: they must catch the light alike. */
function closeSeam(normal: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): void {
  const [one, other] = [new THREE.Vector3(), new THREE.Vector3()];
  for (let ring = 0; ring <= RINGS; ring++) {
    const first = ring * (SIDES + 1);
    one.fromBufferAttribute(normal, first).add(other.fromBufferAttribute(normal, first + SIDES)).normalize();
    for (const i of [first, first + SIDES]) normal.setXYZ(i, one.x, one.y, one.z);
  }
}

function rootsMesh(ground: Ground, assets: Assets, { tree, x, z, foot }: Trunk): THREE.Group {
  const group = new THREE.Group();
  const material = barkMaterial(assets, tree.kind, foot, null);
  for (const root of tree.roots) {
    const way = root.filter((_, i) => i % 2 === 0 || i === root.length - 1).map(ground.place);
    // It starts inside the trunk, so that the two grow out of each other.
    const inside = new THREE.Vector3(x, 0, z).lerp(way[0], 0.72);
    inside.y = ground.heightAt(inside.x, inside.z) + 0.5;
    const shape = tube([inside, ...way], root.length + 2, (along) => 1.02 * (1 - along) ** 0.7 + 0.14, 10);
    const mesh = new THREE.Mesh(shape, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Bark with moss low down and on the side away from the sun. `thin` is null for what never turns thin. */
function barkMaterial(assets: Assets, kind: TreeKind, foot: number, thin: THREE.IUniform<number> | null): THREE.MeshStandardMaterial {
  const { bark, relief } = assets.trees[kind];
  const { colour, depth, moss } = BARKS[kind];
  const material = new THREE.MeshStandardMaterial({ map: bark, bumpMap: relief, bumpScale: depth, roughness: 0.92, envMapIntensity: 0.55, transparent: thin !== null });
  material.color = colour;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { foot: { value: foot }, moss: { value: moss }, mossy: { value: assets.ground.moss } });
    if (thin) shader.uniforms.thin = thin;
    shader.vertexShader = `varying vec3 onTree;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nonTree = position;');
    shader.fragmentShader = `varying vec3 onTree; uniform float foot, moss; uniform sampler2D mossy;${thin ? ' uniform float thin;' : ''}\n${NOISE}\n${shader.fragmentShader}`.replace(
      '#include <map_fragment>',
      /* glsl */ `#include <map_fragment>
      float up = onTree.y - foot;
      vec3 facing = inverseTransformDirection(normalize(vNormal), viewMatrix);
      vec2 patchy = vec2(onTree.x + onTree.z, onTree.y * .8);
      float grown = fbm(patchy * .55 + 3.) - .16 * facing.z + .12 * max(facing.y, 0.) + .2 * exp(-max(up, 0.) / 2.5);
      grown = smoothstep(.86 - .26 * moss, 1.08 - .26 * moss, grown);
      diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(mossy, patchy / 11.).rgb * vec3(1.05, 1.2, .6), grown * .85);
      // Cracks and corners near the ground get less of the sky.
      diffuseColor.rgb *= mix(.62, 1., smoothstep(-.2, 2.6, up));
      ${thin ? `diffuseColor.a = 1. - smoothstep(${(HEIGHT * 0.46).toFixed(1)}, ${(HEIGHT * 0.96).toFixed(1)}, up + 2.2 * (noise(patchy * .9) - .5));
      diffuseColor.a *= mix(1., ${THIN.toFixed(2)}, thin * smoothstep(${(FOOT - 0.5).toFixed(1)}, ${(FOOT + 1.6).toFixed(1)}, up));
      if (diffuseColor.a < .02) discard;` : ''}`,
    );
  };
  material.customProgramCacheKey = () => `bark ${thin !== null}`;
  return material;
}

function shortShadow(foot: number): THREE.MeshDepthMaterial {
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.highest = { value: foot + SHADOW_HEIGHT };
    shader.vertexShader = `uniform float highest;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y = min(transformed.y, highest);');
  };
  depth.customProgramCacheKey = () => 'short shadow';
  return depth;
}
