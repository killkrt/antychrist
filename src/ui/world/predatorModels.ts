import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scatter } from './scatter.ts';

type Point = [number, number, number];

function add(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** A slice across a body: its place along x, the height of its middle, and two radii. */
interface Ring {
  x: number;
  y: number;
  high: number;
  wide: number;
}

/** A skin stretched over rings along x. */
function hull(rings: readonly Ring[], around = 20): THREE.BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  rings.forEach(({ x, y, high, wide }, i) => {
    for (let k = 0; k <= around; k++) {
      const angle = (k / around) * Math.PI * 2;
      position.push(x, y + Math.cos(angle) * high, Math.sin(angle) * wide);
      if (i === rings.length - 1 || k === around) continue;
      const a = i * (around + 1) + k;
      index.push(a, a + 1, a + around + 1, a + around + 1, a + 1, a + around + 2);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** A jointed limb: a tube that gets thinner from joint to joint. */
function limb(points: Point[], thick: number, thin: number, sides = 6): THREE.BufferGeometry {
  const pieces: THREE.BufferGeometry[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const from = new THREE.Vector3(...points[i]);
    const to = new THREE.Vector3(...points[i + 1]);
    const share = (k: number) => thick + ((thin - thick) * k) / (points.length - 1);
    const length = from.distanceTo(to);
    const lean = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    pieces.push(new THREE.CylinderGeometry(share(i + 1), share(i), length, sides, 1).translate(0, length / 2, 0).applyQuaternion(lean).translate(from.x, from.y, from.z));
    pieces.push(new THREE.SphereGeometry(share(i + 1), sides, 4).translate(to.x, to.y, to.z));
  }
  return mergeGeometries(pieces)!;
}

/** One flight feather lying flat, root at the origin, pointing towards -x and slightly cupped. */
function feather(length: number, width: number): THREE.BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  const STEPS = 7;
  for (let i = 0; i <= STEPS; i++) {
    const along = i / STEPS;
    const half = width * 0.5 * Math.min(1, 0.55 + along) * Math.sqrt(Math.max(0, 1 - along ** 5));
    const y = -0.1 * length * along * along * 0.4;
    position.push(-along * length, y, -half, -along * length, y + 0.035, 0, -along * length, y, half);
    if (i === STEPS) continue;
    const a = i * 3;
    index.push(a, a + 1, a + 3, a + 3, a + 1, a + 4, a + 1, a + 2, a + 4, a + 4, a + 2, a + 5);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Small feathers laid over a body like tiles, from the tail forwards, each lifted a little at the tip. */
function coat(rings: readonly Ring[], length: number, width: number, rows: number): THREE.BufferGeometry {
  const tile = feather(length, width);
  const tiles: THREE.BufferGeometry[] = [];
  const pose = new THREE.Object3D();
  pose.rotation.order = 'XYZ';
  const [first, last] = [rings[0].x, rings[rings.length - 1].x];
  for (let row = 1; row <= rows; row++) {
    const x = Math.min(last, first + ((last - first) * row) / rows);
    const next = Math.max(1, rings.findIndex((ring) => ring.x >= x));
    const [a, b] = [rings[next - 1], rings[next]];
    const share = (x - a.x) / (b.x - a.x);
    const mix = (key: keyof Ring) => THREE.MathUtils.lerp(a[key], b[key], share);
    const [high, wide] = [mix('high'), mix('wide')];
    const slope = Math.atan2(b.y + b.high - a.y - a.high, b.x - a.x);
    const count = Math.max(5, Math.round(((high + wide) * Math.PI) / (width * 0.82)));
    for (let i = 0; i < count; i++) {
      const angle = ((i + (row % 2) / 2) / count) * Math.PI * 2;
      pose.position.set(x, mix('y') + Math.cos(angle) * high, Math.sin(angle) * wide);
      pose.rotation.set(angle, 0, slope * Math.cos(angle) - 0.1 - 0.08 * scatter(row * 40 + i, 51));
      pose.updateMatrix();
      tiles.push(tile.clone().applyMatrix4(pose.matrix));
    }
  }
  return mergeGeometries(tiles)!;
}

export interface BirdModel {
  group: THREE.Group;
  /** `spread` 0 folded, 1 open; `beat` moves the wings; `peck` 0–1 lowers the beak to the ground. */
  pose(spread: number, beat: number, peck: number): void;
  /** How far ahead of its feet the beak touches the ground. */
  beakReach: number;
}

/** A blackbird, about nine cells long, looking towards +x with its feet at the origin. */
export function buildBird(): BirdModel {
  const plumage = new THREE.MeshPhysicalMaterial({ color: 0x17130f, roughness: 0.62, sheen: 0.6, sheenColor: new THREE.Color(0x4a4a5c), sheenRoughness: 0.45, side: THREE.DoubleSide });
  const quill = new THREE.MeshStandardMaterial({ color: 0x14100c, roughness: 0.55, envMapIntensity: 0.6, side: THREE.DoubleSide });
  const beakSkin = new THREE.MeshStandardMaterial({ color: 0xf08a1c, roughness: 0.38, emissive: 0x3a1800 });
  const legSkin = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.7 });
  const eye = new THREE.MeshStandardMaterial({ color: 0x050404, roughness: 0.08 });

  const group = new THREE.Group();
  const trunk = new THREE.Group();
  trunk.position.y = 2.1;
  group.add(trunk);
  const body: Ring[] = [
    { x: -2.7, y: 0.35, high: 0.05, wide: 0.1 },
    { x: -2.2, y: 0.3, high: 0.42, wide: 0.55 },
    { x: -1.2, y: 0.12, high: 0.95, wide: 1.05 },
    { x: 0, y: 0, high: 1.25, wide: 1.28 },
    { x: 1, y: 0.18, high: 1.2, wide: 1.15 },
    { x: 1.7, y: 0.55, high: 0.98, wide: 0.9 },
    { x: 2.2, y: 0.9, high: 0.75, wide: 0.7 },
    { x: 2.5, y: 1.05, high: 0.5, wide: 0.5 },
  ];
  add(trunk, hull(body), plumage);
  add(trunk, coat(body, 0.95, 0.46, 15), plumage);

  const neck = new THREE.Group();
  neck.position.set(1.9, 0.95, 0);
  trunk.add(neck);
  const head: Ring[] = [
    { x: -0.75, y: -0.1, high: 0.5, wide: 0.5 },
    { x: -0.35, y: 0.1, high: 0.82, wide: 0.74 },
    { x: 0.2, y: 0.28, high: 0.84, wide: 0.75 },
    { x: 0.75, y: 0.28, high: 0.66, wide: 0.58 },
    { x: 1.1, y: 0.2, high: 0.36, wide: 0.32 },
    { x: 1.25, y: 0.16, high: 0.02, wide: 0.02 },
  ];
  add(neck, hull(head), plumage);
  add(neck, coat(head.slice(0, 5), 0.5, 0.27, 9), plumage);
  const beak = new THREE.Group();
  beak.position.set(1.05, 0.16, 0);
  neck.add(beak);
  add(beak, new THREE.ConeGeometry(0.2, 1.35, 10).scale(1, 1, 0.8).rotateZ(-Math.PI / 2).translate(0.62, 0.05, 0), beakSkin);
  add(beak, new THREE.ConeGeometry(0.16, 1.2, 10).scale(1, 1, 0.8).rotateZ(-Math.PI / 2).translate(0.55, -0.1, 0), beakSkin);
  for (const side of [-1, 1]) {
    add(neck, new THREE.TorusGeometry(0.15, 0.04, 6, 16).translate(0.55, 0.42, side * 0.63), beakSkin);
    add(neck, new THREE.SphereGeometry(0.14, 12, 8).translate(0.55, 0.42, side * 0.58), eye);
  }

  const tail = new THREE.Group();
  tail.position.set(-2.1, 0.35, 0);
  trunk.add(tail);
  const tailFeathers = [-3, -2, -1, 0, 1, 2, 3].map((k) => {
    const vane = add(tail, feather(3.5 - Math.abs(k) * 0.12, 0.62), quill);
    vane.position.y = -0.03 * Math.abs(k);
    return { vane, k };
  });

  // Each wing has an arm and a hand: folded they lie one over the other along the back.
  const wings = [-1, 1].map((side) => {
    const arm = new THREE.Group();
    arm.position.set(1, 0.62, side * 0.82);
    trunk.add(arm);
    add(arm, limb([[0, 0, 0], [-0.15, 0.05, side * 2.6]], 0.36, 0.2, 8), plumage);
    const vanes: { mesh: THREE.Mesh; open: number; shut: number }[] = [];
    for (let i = 0; i < 8; i++) {
      const mesh = add(arm, feather(2.4 + i * 0.08, 0.72), quill);
      mesh.position.set(0, -0.012 * i, side * (0.15 + i * 0.35));
      vanes.push({ mesh, open: side * i * 0.012, shut: side * 1.25 });
      const cover = add(arm, feather(1.25, 0.66), plumage);
      cover.position.set(0.12, 0.09, side * (0.15 + i * 0.35));
      vanes.push({ mesh: cover, open: 0, shut: side * 1.25 });
    }
    const hand = new THREE.Group();
    hand.position.set(-0.15, 0.05, side * 2.6);
    arm.add(hand);
    for (let i = 0; i < 9; i++) {
      const mesh = add(hand, feather(2.7 + Math.sin((i / 8) * Math.PI * 0.75) * 1.3, 0.5), quill);
      mesh.position.set(0, 0.012 * i, side * i * 0.11);
      vanes.push({ mesh, open: -side * (0.08 + i * 0.15), shut: -side * 1.38 });
    }
    return { side, arm, hand, vanes };
  });

  const legs = new THREE.Group();
  group.add(legs);
  for (const side of [-1, 1]) {
    const foot: Point = [0, 0.06, side * 0.55];
    const shapes = [limb([[-0.2, 1.3, side * 0.5], [-0.55, 0.85, side * 0.52], foot], 0.13, 0.08)];
    for (const [x, z] of [[0.75, 0], [0.62, 0.36], [0.62, -0.36], [-0.5, 0]]) shapes.push(limb([foot, [x, 0.05, side * 0.55 + z]], 0.07, 0.035, 5));
    add(legs, mergeGeometries(shapes)!, legSkin);
  }

  return {
    group,
    beakReach: 4.3,
    pose(spread, beat, peck) {
      const { lerp } = THREE.MathUtils;
      for (const { side, arm, hand, vanes } of wings) {
        const lift = Math.sin(beat) * 0.75 * spread;
        arm.rotation.set(side * -(lift + 0.12 * spread), side * lerp(-1.36, 0.06, spread), 0, 'YXZ');
        hand.rotation.set(side * -lift * 0.55 * spread, side * lerp(2.72, -0.14, spread), 0, 'YXZ');
        for (const { mesh, open, shut } of vanes) mesh.rotation.y = lerp(shut, open, spread);
      }
      for (const { vane, k } of tailFeathers) vane.rotation.y = k * lerp(0.035, 0.17, spread);
      tail.rotation.z = lerp(-0.12, 0.05, spread) + peck * -0.25;
      trunk.rotation.z = lerp(0.24, 0.02, spread) - peck * 0.62;
      neck.rotation.z = lerp(-0.12, 0.05, spread) - peck * 0.75;
      legs.scale.y = lerp(1, 0.45, spread);
      legs.position.y = lerp(0, 1, spread);
    },
  };
}

/** The bird seen from below against the sky, as a soft mask: the paler mip levels are the blur of a high bird. */
export function birdShadowTexture(): THREE.CanvasTexture {
  const SIZE = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, SIZE, SIZE);
  pen.translate(SIZE / 2, SIZE / 2);
  pen.scale(SIZE / 20, SIZE / 20);
  pen.fillStyle = '#fff';
  // The head is towards +x. Units are cells, 20 across.
  const shape = (draw: () => void) => {
    pen.beginPath();
    draw();
    pen.fill();
  };
  shape(() => pen.ellipse(0, 0, 2.7, 1.15, 0, 0, Math.PI * 2));
  shape(() => pen.ellipse(2.8, 0, 1, 0.75, 0, 0, Math.PI * 2));
  shape(() => {
    pen.moveTo(3.6, -0.22);
    pen.lineTo(4.9, 0);
    pen.lineTo(3.6, 0.22);
  });
  shape(() => {
    pen.moveTo(-2, -0.5);
    pen.lineTo(-5.6, -1.15);
    pen.quadraticCurveTo(-5.9, 0, -5.6, 1.15);
    pen.lineTo(-2, 0.5);
  });
  for (const side of [-1, 1]) {
    shape(() => {
      pen.moveTo(1.7, side * 0.7);
      pen.quadraticCurveTo(2.3, side * 3.2, 1.3, side * 4.2);
      // Fingers at the tip.
      for (let i = 0; i < 5; i++) {
        const tip = 7.9 - i * 0.5;
        pen.lineTo(0.5 - i * 0.62, side * tip);
        pen.lineTo(0.05 - i * 0.5, side * (tip - 1.15));
      }
      pen.quadraticCurveTo(-1.9, side * 3.2, -1.6, side * 0.7);
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

/** A garden spider with a pale cross on its back, a little under two cells across, looking towards +x. */
export function buildSpider(): { group: THREE.Group; walk(stride: number): void } {
  const group = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0x5a3418, roughness: 0.55 });
  const tan = new THREE.MeshStandardMaterial({ color: 0x8d5a2e, roughness: 0.5, emissive: 0x1c0f05 });
  const pale = new THREE.MeshStandardMaterial({ color: 0xf2e2bd, roughness: 0.6, emissive: 0x3a3222 });
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0x2a1508 });
  const back = new THREE.SphereGeometry(1, 22, 16).scale(0.62, 0.48, 0.55);
  const position = back.getAttribute('position');
  const colour = new Float32Array(position.count * 3);
  const [dark, light] = [new THREE.Color(0x4a2410), new THREE.Color(0xa8713a)];
  const mixed = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    mixed.lerpColors(light, dark, THREE.MathUtils.smoothstep(Math.abs(z) + 0.07 * Math.sin(x * 22), 0.12, 0.36));
    mixed.toArray(colour, i * 3);
  }
  back.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  add(group, back.translate(-0.62, 0.5, 0), skin);
  add(group, new THREE.SphereGeometry(1, 16, 12).scale(0.34, 0.22, 0.27).translate(0.14, 0.42, 0), shell);
  for (let i = 0; i < 5; i++) add(group, new THREE.SphereGeometry(0.055 - i * 0.004, 8, 6).translate(-0.28 - i * 0.16, 0.95 - (i - 1.5) ** 2 * 0.014, 0), pale);
  for (const side of [-1, 1]) add(group, new THREE.SphereGeometry(0.06, 8, 6).scale(1.3, 0.7, 1).translate(-0.45, 0.945, side * 0.14), pale);
  const legs = [0.95, 0.35, -0.35, -1.0].flatMap((turn, i) =>
    [-1, 1].map((side) => {
      const reach = [1.45, 1.2, 1.05, 1.4][i];
      const out = (far: number, y: number): Point => [Math.sin(turn) * far, y, Math.cos(turn) * far * side];
      const leg = add(group, limb([out(0.12, 0.4), out(reach * 0.42, 0.82), out(reach * 0.75, 0.42), out(reach, 0)], 0.062, 0.022, 5), i % 2 ? shell : tan);
      leg.position.x = 0.14;
      return { leg, moment: (i + (side > 0 ? 1 : 0)) * Math.PI };
    }),
  );
  return {
    group,
    walk(stride) {
      for (const { leg, moment } of legs) {
        leg.rotation.y = Math.sin(stride + moment) * 0.16;
        leg.position.y = Math.max(0, Math.cos(stride + moment)) * 0.07;
      }
    },
  };
}

/** A hump-backed fly, looking towards +x: larger than in nature, or nobody would see it. */
export function buildFly(): { group: THREE.Group; beat(time: number): void } {
  const group = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: 0x2b2a1c, roughness: 0.35, emissive: 0x0c0b05 });
  const belly = new THREE.MeshStandardMaterial({ color: 0xb98a2e, roughness: 0.45, emissive: 0x2c1d04 });
  const eyes = new THREE.MeshStandardMaterial({ color: 0x8e1f16, roughness: 0.2, emissive: 0x2c0503 });
  add(group, new THREE.SphereGeometry(1, 16, 12).scale(0.32, 0.32, 0.27).translate(0.12, 0.42, 0), body);
  add(group, hull([
    { x: -1, y: 0.16, high: 0.02, wide: 0.02 },
    { x: -0.75, y: 0.22, high: 0.14, wide: 0.13 },
    { x: -0.4, y: 0.32, high: 0.24, wide: 0.23 },
    { x: -0.05, y: 0.4, high: 0.2, wide: 0.2 },
  ], 14), belly);
  add(group, new THREE.SphereGeometry(0.17, 12, 9).translate(0.45, 0.3, 0), body);
  for (const side of [-1, 1]) add(group, new THREE.SphereGeometry(0.13, 12, 9).translate(0.5, 0.33, side * 0.11), eyes);
  const legs = [0.6, 0, -0.65].flatMap((turn) =>
    [-1, 1].map((side) => {
      const out = (far: number, y: number): Point => [0.1 + Math.sin(turn) * far, y, Math.cos(turn) * far * side];
      return limb([out(0.12, 0.3), out(0.4, 0.38), out(0.62, 0)], 0.032, 0.014, 4);
    }),
  );
  add(group, mergeGeometries(legs)!, body);
  // Wings beat too fast to be seen: what one sees is the fan they draw in the air.
  const glass = new THREE.MeshBasicMaterial({ color: 0xe8f2ff, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false });
  const wings = [-1, 1].flatMap((side) =>
    [0, 1, 2].map((blade) => {
      const shape = new THREE.CircleGeometry(0.5, 18).rotateX(-Math.PI / 2).scale(0.5, 1, 1.15).translate(-0.12, 0, side * 0.58);
      const wing = new THREE.Mesh(shape, glass);
      wing.position.set(0.08, 0.64, side * 0.1);
      wing.renderOrder = 5;
      group.add(wing);
      return { wing, side, blade };
    }),
  );
  return {
    group,
    beat(time) {
      for (const { wing, side, blade } of wings) wing.rotation.x = side * -(0.25 + 0.55 * Math.sin(time * 34 + blade * 2.1));
    },
  };
}

const TURNS = 11;
const SPOKES = 17;

/** Place along the spiral of a web with a radius of 1: `along` 0 is the rim, where the weaving starts, 1 the middle. */
export function webPoint(along: number, seed: number): { x: number; z: number } {
  const turn = along * TURNS * Math.PI * 2;
  const wobble = 1 + 0.05 * Math.sin(turn * 0.37 + seed);
  const away = (1 - along * 0.9) * wobble;
  return { x: Math.cos(turn) * away, z: Math.sin(turn) * away };
}

/** A web lying flat with a radius of 1. `order` says when each thread is laid: first the spokes, then the spiral inwards. */
export function webShape(seed: number): THREE.BufferGeometry {
  const position: number[] = [];
  const order: number[] = [];
  const across: number[] = [];
  const index: number[] = [];
  const thread = (from: Point, to: Point, starts: number, ends: number, width: number) => {
    const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
    const length = Math.hypot(dx, dz) || 1;
    const [nx, nz] = [(-dz / length) * width, (dx / length) * width];
    const first = position.length / 3;
    for (const [point, when] of [[from, starts], [to, ends]] as const) {
      position.push(point[0] - nx, point[1], point[2] - nz, point[0] + nx, point[1], point[2] + nz);
      order.push(when, when);
      across.push(-1, 1);
    }
    index.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
  };
  for (let i = 0; i < SPOKES; i++) {
    const angle = ((i + (scatter(i, seed) - 0.5) * 0.35) / SPOKES) * Math.PI * 2;
    // Every other spoke is an anchor that runs on to the ground or to a blade of grass.
    const far = i % 3 === 0 ? 1.5 : 1.07;
    thread([0, 0, 0], [Math.cos(angle) * far, 0, Math.sin(angle) * far], (i / SPOKES) * 0.22, ((i + 1) / SPOKES) * 0.22, 0.013);
  }
  const STEPS = TURNS * SPOKES;
  for (let i = 0; i < STEPS; i++) {
    const a = webPoint(i / STEPS, seed);
    const b = webPoint((i + 1) / STEPS, seed);
    // Threads hang a little between one spoke and the next.
    thread([a.x, 0, a.z], [b.x, 0, b.z], 0.24 + (i / STEPS) * 0.76, 0.24 + ((i + 1) / STEPS) * 0.76, 0.0095);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('order', new THREE.Float32BufferAttribute(order, 1));
  geometry.setAttribute('across', new THREE.Float32BufferAttribute(across, 1));
  geometry.setIndex(index);
  return geometry;
}
