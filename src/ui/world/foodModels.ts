import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TICKS_PER_DAY } from '../../sim/clock.ts';
import type { FoodKind, FoodSource } from '../../sim/food.ts';
import { FOOD } from '../../sim/tuning.ts';
import { leafShape, scatter } from './scatter.ts';

export interface FoodModel {
  group: THREE.Group;
  /** Shows how much is left and how old it is. Returns true when the shape changed. */
  update(source: FoodSource, tick: number): boolean;
}

/** An even turn between one thing and the next around a stem, as plants do it. */
const GOLDEN = 2.39996;
const SKIN = new THREE.Color(0xc4161a);
const FLESH = new THREE.Color(0xffc9b8);
const ROTTEN = new THREE.Color(0x3d2414);
const HONEY = { color: 0xffa51f, emissive: 0x8a4300, roughness: 0.06 };
const SHELL = { color: 0x1f7f86, metalness: 0.65, roughness: 0.24 };
const SEED = { color: 0xecd9a0, roughness: 0.5 };

/** What an ant carries away from each source. */
export function biteShapes(): Record<FoodKind, { geometry: THREE.BufferGeometry; material: THREE.Material }> {
  const glowing = (options: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(options);
  return {
    seeds: { geometry: seedShape().scale(0.62, 0.62, 0.62), material: glowing({ ...SEED, vertexColors: true, emissive: 0x3a2c10 }) },
    fruit: { geometry: new THREE.IcosahedronGeometry(0.26, 1), material: glowing({ color: 0xe0242a, emissive: 0x4a0406, roughness: 0.3 }) },
    carcass: { geometry: new THREE.SphereGeometry(0.27, 10, 7).scale(1.2, 0.6, 0.9), material: glowing({ ...SHELL, emissive: 0x06363a }) },
    honeydew: { geometry: new THREE.SphereGeometry(0.25, 14, 10), material: glowing(HONEY) },
  };
}

export function buildFood(source: FoodSource): FoodModel {
  switch (source.kind) {
    case 'seeds':
      return buildSeeds(source);
    case 'fruit':
      return buildBerry(source);
    case 'carcass':
      return buildBeetle(source);
    case 'honeydew':
      return buildAphidStem(source);
  }
}

function add(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Shows only the first `count` things of a list. Returns true if that changed anything. */
function showFirst(things: THREE.Object3D[], count: number): boolean {
  let changed = false;
  things.forEach((thing, i) => {
    changed ||= thing.visible !== i < count;
    thing.visible = i < count;
  });
  return changed;
}

/** A striped seed with a point, one unit long. */
function seedShape(): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(0.5, 14, 10);
  const position = geometry.getAttribute('position');
  const colour = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const slim = 1 - 0.45 * Math.max(0, x * 2) ** 2;
    position.setXYZ(i, x * 1.15, y * 0.5 * slim, z * 0.68 * slim);
    const stripe = Math.abs(Math.sin(Math.atan2(y, z) * 4)) > 0.45 ? 1 : 0.45;
    colour.fill(stripe, i * 3, i * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** One seed on the ground for each load left. */
function buildSeeds({ id }: FoodSource): FoodModel {
  const group = new THREE.Group();
  const shape = seedShape();
  const material = new THREE.MeshStandardMaterial({ ...SEED, vertexColors: true, emissive: 0x2a200c });
  const seeds = Array.from({ length: FOOD.loads.seeds }, (_, i) => {
    const seed = add(group, shape, material);
    const away = 0.5 * Math.sqrt(i);
    seed.position.set(Math.cos(i * GOLDEN) * away, 0.24 + (i < 4 ? 0.14 : 0), Math.sin(i * GOLDEN) * away);
    seed.rotation.set(0, scatter(id * 100 + i, 5) * Math.PI * 2, (scatter(id * 100 + i, 6) - 0.5) * 0.6, 'YXZ');
    seed.scale.setScalar(0.95);
    return seed;
  });
  return { group, update: (source) => showFirst(seeds, source.loads) };
}

/** A wild strawberry, eaten bite after bite from the ground up. */
function buildBerry({ id }: FoodSource): FoodModel {
  const RADIUS = 1.75;
  const BITES = 26;
  const group = new THREE.Group();
  const berry = new THREE.Group();
  const whole = new THREE.SphereGeometry(RADIUS, 56, 40);
  const shoulders = (y: number) => 1 - 0.28 * Math.max(0, -y) ** 1.5;
  const position = whole.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) / RADIUS;
    position.setXYZ(i, position.getX(i) * shoulders(y), position.getY(i) * 1.12, position.getZ(i) * shoulders(y));
  }
  const shape = whole.clone();
  shape.setAttribute('color', new THREE.BufferAttribute(new Float32Array(position.count * 3), 3));
  const skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2, emissive: 0x2a0202 });
  add(berry, shape, skin);

  const pips = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshStandardMaterial({ color: 0xf0c860, roughness: 0.5 }), 130);
  const pipSpots = Array.from({ length: pips.count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / pips.count;
    const around = Math.sqrt(1 - y * y) * RADIUS * shoulders(y);
    return new THREE.Vector3(Math.cos(i * GOLDEN) * around, y * RADIUS * 1.12, Math.sin(i * GOLDEN) * around);
  });
  berry.add(pips);
  const green = new THREE.MeshStandardMaterial({ color: 0x4b6b2a, roughness: 0.75, side: THREE.DoubleSide });
  const sepal = leafShape((along) => 0.2 * Math.sin(Math.PI * along ** 0.7), { droop: 0.35 });
  for (let i = 0; i < 9; i++) {
    const leaf = add(berry, sepal, green);
    leaf.scale.setScalar(1.35);
    leaf.position.y = RADIUS * 1.09;
    leaf.rotation.y = (i / 9) * Math.PI * 2;
  }
  const stalk = add(berry, new THREE.CylinderGeometry(0.09, 0.12, 1, 8).translate(0, 0.5, 0), green);
  stalk.position.y = RADIUS * 1.05;
  // Lying on its side, with the tip towards the viewer of the default camera.
  const lean = new THREE.Euler(0.5, scatter(id, 6) * 1.2 - 0.6, 1.75);
  berry.rotation.copy(lean);
  berry.position.y = 1.45;
  group.add(berry);

  // Bites start where ants can reach, all around the foot of the berry, and climb.
  const upright = new THREE.Quaternion().setFromEuler(lean).invert();
  const bites = Array.from({ length: BITES }, (_, i) => {
    const y = -0.72 + (i / BITES) * 1.6;
    const around = Math.sqrt(Math.max(0.05, 1 - y * y));
    const angle = i * GOLDEN + scatter(id, 11) * 6;
    const at = new THREE.Vector3(Math.cos(angle) * around, y, Math.sin(angle) * around).applyQuaternion(upright);
    return { at: at.multiplyScalar(RADIUS * 1.02), radius: 0.62 + scatter(id + i, 12) * 0.28 };
  });
  const point = new THREE.Vector3();
  const colour = new THREE.Color();
  const fresh = new THREE.Color();
  const pose = new THREE.Object3D();
  let shown = -1;
  let shownAge = -1;

  function carve(eaten: number, age: number): void {
    const target = shape.getAttribute('position');
    const paint = shape.getAttribute('color');
    const taken = bites.slice(0, eaten);
    fresh.lerpColors(SKIN, ROTTEN, age * age);
    const flesh = FLESH.clone().lerp(ROTTEN, age * age * 0.8);
    for (let i = 0; i < target.count; i++) {
      point.fromBufferAttribute(position, i);
      let depth = 0;
      for (const bite of taken) {
        const inside = 1 - point.distanceTo(bite.at) / bite.radius;
        if (inside > 0) depth = Math.max(depth, Math.sqrt(inside));
      }
      // Old fruit also wrinkles.
      const wrinkle = age * 0.05 * Math.sin(point.x * 7) * Math.sin(point.y * 8 + point.z * 6);
      point.multiplyScalar(1 - depth * 0.42 - wrinkle);
      target.setXYZ(i, point.x, point.y, point.z);
      colour.lerpColors(fresh, flesh, Math.min(1, depth * 2.2));
      paint.setXYZ(i, colour.r, colour.g, colour.b);
    }
    target.needsUpdate = paint.needsUpdate = true;
    shape.computeVertexNormals();
    pipSpots.forEach((spot, i) => {
      const gone = taken.some((bite) => spot.distanceTo(bite.at) < bite.radius);
      pose.position.copy(spot);
      pose.scale.setScalar(gone ? 0 : 0.075);
      pose.updateMatrix();
      pips.setMatrixAt(i, pose.matrix);
    });
    pips.instanceMatrix.needsUpdate = true;
    skin.roughness = 0.28 + age * 0.5;
    skin.clearcoat = 0.8 * (1 - age);
  }

  return {
    group,
    update(source, tick) {
      const left = source.loads / FOOD.loads.fruit;
      const eaten = Math.round((1 - left) * BITES);
      const age = Math.round(((tick - source.bornTick) / (FOOD.fruitDays * TICKS_PER_DAY)) * 24) / 24;
      if (eaten === shown && age === shownAge) return false;
      shown = eaten;
      shownAge = age;
      carve(eaten, age);
      const scale = 0.5 + 0.5 * Math.cbrt(left);
      group.scale.setScalar(scale);
      return true;
    },
  };
}

/** A dead beetle on its feet, taken apart piece by piece: legs, then wing cases, then the body. */
function buildBeetle({ id }: FoodSource): FoodModel {
  const group = new THREE.Group();
  const body = new THREE.Group();
  body.rotation.set(0.12, scatter(id, 6) * Math.PI * 2, 0, 'YXZ');
  body.scale.setScalar(1.15);
  group.add(body);
  const shell = new THREE.MeshPhysicalMaterial({ ...SHELL, clearcoat: 1, clearcoatRoughness: 0.15, emissive: 0x03181a, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c1712, roughness: 0.45 });
  const soft = new THREE.MeshStandardMaterial({ color: 0xc79a62, roughness: 0.6, emissive: 0x2a1a08 });
  const pieces: THREE.Object3D[] = [];

  const belly = add(body, new THREE.SphereGeometry(1, 28, 18).scale(1.45, 0.55, 0.95), soft);
  belly.position.set(-0.45, 0.72, 0);
  const chest = add(body, new THREE.SphereGeometry(1, 24, 16).scale(0.62, 0.52, 0.86), shell);
  chest.position.set(1.05, 0.8, 0);
  const head = add(body, new THREE.SphereGeometry(1, 20, 14).scale(0.42, 0.36, 0.5), dark);
  head.position.set(1.75, 0.68, 0);
  const cases = [-1, 1].map((side) => {
    const half = new THREE.SphereGeometry(1, 26, 18, side > 0 ? Math.PI : 0, Math.PI, 0, Math.PI / 2).scale(1.55, 0.86, 1.04);
    const mesh = add(body, half, shell);
    mesh.position.set(-0.45, 0.7, side * 0.03);
    mesh.rotation.x = side * 0.06;
    return mesh;
  });
  const legs = Array.from({ length: 6 }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    const x = (Math.floor(i / 2) - 1) * 0.72 + 0.35;
    const thigh = new THREE.CylinderGeometry(0.07, 0.1, 0.9, 6).translate(0, 0.45, 0).rotateX(side * 1.05);
    const shin = new THREE.CylinderGeometry(0.03, 0.07, 1, 6).translate(0, 0.5, 0).rotateX(side * 2.5).translate(0, 0.44, side * 0.78);
    const leg = add(body, mergeGeometries([thigh, shin])!, dark);
    leg.position.set(x, 0.55, side * 0.7);
    leg.rotation.y = side * (Math.floor(i / 2) - 1) * -0.5;
    return leg;
  });
  const feelers = [-1, 1].map((side) => {
    const feeler = add(body, new THREE.CylinderGeometry(0.02, 0.035, 1, 5).translate(0, 0.5, 0).rotateZ(-1.1).rotateY(side * -0.6), dark);
    feeler.position.set(2, 0.82, side * 0.2);
    return feeler;
  });
  // In the order in which they stay longest.
  pieces.push(belly, chest, cases[0], cases[1], head, ...legs, ...feelers);

  return {
    group,
    update(source) {
      const left = source.loads / FOOD.loads.carcass;
      const changed = showFirst(pieces, Math.ceil(left * pieces.length));
      belly.scale.setScalar(Math.max(0.45, Math.min(1, 0.35 + left * 2)));
      return changed;
    },
  };
}

/** A shoot with aphids on it; the drops hanging from it are the loads ready to be taken. */
function buildAphidStem({ id }: FoodSource): FoodModel {
  const group = new THREE.Group();
  group.rotation.y = scatter(id, 6) * Math.PI * 2;
  const bend = [0, 1.3, 2.6, 3.7].map((y, i) => new THREE.Vector3(Math.sin(i * 0.8) * 0.4, y, Math.cos(i) * 0.25 - 0.25));
  const stem = new THREE.CatmullRomCurve3(bend);
  const green = new THREE.MeshStandardMaterial({ color: 0x5a7d33, roughness: 0.7, side: THREE.DoubleSide });
  add(group, new THREE.TubeGeometry(stem, 16, 0.13, 7), green);
  const blade = leafShape((along) => 0.25 * Math.sin(Math.PI * along ** 0.75), { arch: 0.15, droop: 0.3 });
  for (let i = 0; i < 6; i++) {
    const leaf = add(group, blade, green);
    leaf.position.copy(stem.getPointAt(0.45 + i * 0.1));
    leaf.rotation.y = i * GOLDEN;
    leaf.scale.setScalar(1.7 - i * 0.14);
  }
  const aphids = new THREE.MeshStandardMaterial({ color: 0xb7d36a, roughness: 0.4 });
  const aphid = new THREE.SphereGeometry(0.16, 9, 7).scale(1, 1.35, 1);
  for (let i = 0; i < 15; i++) {
    const at = stem.getPointAt(0.1 + i * 0.052);
    add(group, aphid, aphids).position.set(at.x + Math.cos(i * GOLDEN) * 0.19, at.y, at.z + Math.sin(i * GOLDEN) * 0.19);
  }
  const honey = new THREE.MeshPhysicalMaterial({ ...HONEY, clearcoat: 1 });
  const drop = new THREE.SphereGeometry(0.3, 18, 14);
  const drops = Array.from({ length: FOOD.loads.honeydew }, (_, i) => {
    const mesh = add(group, drop, honey);
    const at = stem.getPointAt(0.06 + i * 0.05);
    mesh.position.set(at.x + Math.cos(i * GOLDEN + 0.8) * 0.5, Math.max(0.3, at.y), at.z + Math.sin(i * GOLDEN + 0.8) * 0.5);
    return mesh;
  });
  return { group, update: (source) => showFirst(drops, source.loads) };
}
