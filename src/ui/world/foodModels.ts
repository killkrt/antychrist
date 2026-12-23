import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { TICKS_PER_DAY } from '../../sim/clock.ts';
import type { FoodKind, FoodSource } from '../../sim/food.ts';
import { fullLoads } from '../../sim/food.ts';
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
  switch (source.tree) {
    case 'pine':
      return buildPineSeeds(source);
    case 'cherry':
      return buildFruit(source, CHERRY);
    case 'oak':
      return buildFruit(source, ACORN);
  }
  switch (source.kind) {
    case 'seeds':
      return buildSeeds(source);
    case 'fruit':
      return buildFruit(source, STRAWBERRY);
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

/** One pine seed for each load left, each with the papery wing that carried it down. */
function buildPineSeeds(source: FoodSource): FoodModel {
  const { id } = source;
  const group = new THREE.Group();
  const kernel = new THREE.SphereGeometry(0.42, 12, 9).scale(1.25, 0.6, 0.75);
  const wing = leafShape((along) => 0.34 * Math.sin(Math.PI * along ** 0.6) ** 0.8, { fold: 0.1, arch: 0.12, steps: 7 }).scale(1.7, 1, 1).translate(0.25, 0.05, 0);
  const shell = new THREE.MeshStandardMaterial({ ...SEED, color: 0xf0dcae, emissive: 0x2a200c });
  const paper = new THREE.MeshStandardMaterial({ color: 0xc98d4a, emissive: 0x2c1806, roughness: 0.55, side: THREE.DoubleSide });
  const seeds = Array.from({ length: fullLoads(source) }, (_, i) => {
    const seed = new THREE.Group();
    add(seed, kernel, shell);
    add(seed, wing, paper);
    const away = 0.62 * Math.sqrt(i);
    seed.position.set(Math.cos(i * GOLDEN) * away, 0.22 + scatter(id * 100 + i, 7) * 0.16, Math.sin(i * GOLDEN) * away);
    seed.rotation.set(0, scatter(id * 100 + i, 5) * Math.PI * 2, (scatter(id * 100 + i, 6) - 0.5) * 0.5, 'YXZ');
    group.add(seed);
    return seed;
  });
  return { group, update: (now) => showFirst(seeds, now.loads) };
}

/** A big fruit that is eaten bite after bite. Lengths are shares of the radius; it stands upright, then is laid down. */
interface FruitLook {
  radius: number;
  /** Half width at a height from -1 to 1, compared with that of a ball. */
  width(y: number): number;
  stretch: number;
  skin: THREE.Color;
  flesh: THREE.Color;
  coat: THREE.MeshPhysicalMaterialParameters;
  /** Turn around the vertical is drawn by lot; these are the other two. */
  lean: [number, number];
  /** Height of the middle when it lies on the ground. */
  lies: number;
  /** Small things on the skin, gone where it has been bitten. */
  pips: number;
  /** Whatever is not eaten. */
  dress(fruit: THREE.Group): void;
}

const STRAWBERRY: FruitLook = {
  radius: 1.75,
  width: (y) => 1 - 0.28 * Math.max(0, -y) ** 1.5,
  stretch: 1.12,
  skin: SKIN,
  flesh: FLESH,
  coat: { roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.2, emissive: 0x2a0202 },
  // Lying on its side, with the tip towards the viewer of the default camera.
  lean: [0.5, 1.75],
  lies: 1.45,
  pips: 130,
  dress(berry) {
    const green = new THREE.MeshStandardMaterial({ color: 0x4b6b2a, roughness: 0.75, side: THREE.DoubleSide });
    const sepal = leafShape((along) => 0.2 * Math.sin(Math.PI * along ** 0.7), { droop: 0.35 });
    for (let i = 0; i < 9; i++) {
      const leaf = add(berry, sepal, green);
      leaf.scale.setScalar(1.35);
      leaf.position.y = this.radius * 1.09;
      leaf.rotation.y = (i / 9) * Math.PI * 2;
    }
    const stalk = add(berry, new THREE.CylinderGeometry(0.09, 0.12, 1, 8).translate(0, 0.5, 0), green);
    stalk.position.y = this.radius * 1.05;
  },
};

/** Round and dark, with a dimple where a long stalk begins. */
const CHERRY: FruitLook = {
  radius: 1.8,
  width: (y) => 1 + 0.06 * (1 - y * y),
  stretch: 0.92,
  skin: new THREE.Color(0xa3071c),
  flesh: new THREE.Color(0xf0644e),
  coat: { roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.08, emissive: 0x2c0106 },
  lean: [0.25, 0.75],
  lies: 1.5,
  pips: 0,
  dress(cherry) {
    const green = new THREE.MeshStandardMaterial({ color: 0x7c8a3a, roughness: 0.6 });
    const bend = new THREE.CatmullRomCurve3([[0, 0.78, 0], [0.12, 1.5, 0.05], [0.5, 2.4, 0.1], [1.15, 3.1, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z).multiplyScalar(this.radius)));
    add(cherry, new THREE.TubeGeometry(bend, 24, 0.085, 7), green);
    const knob = add(cherry, new THREE.SphereGeometry(0.17, 10, 8), green);
    knob.position.copy(bend.getPointAt(1));
  },
};

/** Long and smooth, still sitting in its cup. */
const ACORN: FruitLook = {
  radius: 1.3,
  width: (y) => (y < 0 ? 1 - 0.12 * y * y : 1),
  stretch: 1.55,
  skin: new THREE.Color(0xc98a34),
  flesh: new THREE.Color(0xffe9b8),
  coat: { roughness: 0.24, clearcoat: 0.7, clearcoatRoughness: 0.2, emissive: 0x2a1604 },
  lean: [0.1, 1.45],
  lies: 1.12,
  pips: 0,
  dress(acorn) {
    const { radius, stretch } = this;
    const bark = new THREE.MeshStandardMaterial({ color: 0x8b7350, roughness: 0.9 });
    const bowl = add(acorn, new THREE.SphereGeometry(radius * 1.13, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), bark);
    bowl.scale.y = 1.05;
    bowl.position.y = radius * (stretch - 1.08);
    const scale = new THREE.SphereGeometry(0.17, 7, 5).scale(1, 0.5, 1);
    const scales = new THREE.InstancedMesh(scale, bark, 90);
    const pose = new THREE.Object3D();
    for (let i = 0; i < scales.count; i++) {
      const down = Math.acos(1 - ((i + 0.5) / scales.count) * (1 - Math.cos(Math.PI * 0.42)));
      const out = new THREE.Vector3(Math.sin(down) * Math.cos(i * GOLDEN), Math.cos(down) * 1.05, Math.sin(down) * Math.sin(i * GOLDEN));
      pose.position.copy(out).multiplyScalar(radius * 1.14).setY(out.y * radius * 1.14 + bowl.position.y);
      pose.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out.normalize());
      pose.updateMatrix();
      scales.setMatrixAt(i, pose.matrix);
    }
    scales.castShadow = true;
    acorn.add(scales);
    const stalk = add(acorn, new THREE.CylinderGeometry(0.1, 0.13, 0.7, 7), bark);
    stalk.position.y = bowl.position.y + radius * 1.4;
  },
};

/** Eaten from the ground up. What rots, browns and wrinkles; an acorn keeps. */
function buildFruit(source: FoodSource, look: FruitLook): FoodModel {
  const { id } = source;
  const { radius: RADIUS, width, stretch, lies } = look;
  const full = fullLoads(source);
  const rots = source.kind === 'fruit';
  const BITES = 26;
  const group = new THREE.Group();
  const fruit = new THREE.Group();
  const whole = new THREE.SphereGeometry(RADIUS, 56, 40);
  const position = whole.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i) / RADIUS;
    position.setXYZ(i, position.getX(i) * width(y), position.getY(i) * stretch, position.getZ(i) * width(y));
  }
  const shape = whole.clone();
  shape.setAttribute('color', new THREE.BufferAttribute(new Float32Array(position.count * 3), 3));
  const skin = new THREE.MeshPhysicalMaterial({ vertexColors: true, ...look.coat });
  const { roughness, clearcoat } = skin;
  add(fruit, shape, skin);

  const pips = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshStandardMaterial({ color: 0xf0c860, roughness: 0.5 }), Math.max(1, look.pips));
  const pipSpots = Array.from({ length: look.pips }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / look.pips;
    const around = Math.sqrt(1 - y * y) * RADIUS * width(y);
    return new THREE.Vector3(Math.cos(i * GOLDEN) * around, y * RADIUS * stretch, Math.sin(i * GOLDEN) * around);
  });
  pips.visible = look.pips > 0;
  fruit.add(pips);
  look.dress(fruit);
  const lean = new THREE.Euler(look.lean[0], scatter(id, 6) * 1.2 - 0.6, look.lean[1]);
  fruit.rotation.copy(lean);
  fruit.position.y = lies;
  group.add(fruit);

  // Bites start where ants can reach, all around the foot of the fruit, and climb.
  const upright = new THREE.Quaternion().setFromEuler(lean).invert();
  const bites = Array.from({ length: BITES }, (_, i) => {
    const y = -0.72 + (i / BITES) * 1.6;
    const around = Math.sqrt(Math.max(0.05, 1 - y * y));
    const angle = i * GOLDEN + scatter(id, 11) * 6;
    const at = new THREE.Vector3(Math.cos(angle) * around, y, Math.sin(angle) * around).applyQuaternion(upright);
    at.set(at.x * width(at.y), at.y * stretch, at.z * width(at.y));
    return { at: at.multiplyScalar(RADIUS * 1.02), radius: (0.62 + scatter(id + i, 12) * 0.28) * (RADIUS / 1.75) };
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
    fresh.lerpColors(look.skin, ROTTEN, age * age);
    const flesh = look.flesh.clone().lerp(ROTTEN, age * age * 0.8);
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
    skin.roughness = roughness + age * 0.5;
    skin.clearcoat = clearcoat * (1 - age);
  }

  return {
    group,
    update(now, tick) {
      const left = now.loads / full;
      const eaten = Math.round((1 - left) * BITES);
      const age = rots ? Math.round(((tick - now.bornTick) / (FOOD.fruitDays * TICKS_PER_DAY)) * 24) / 24 : 0;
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
