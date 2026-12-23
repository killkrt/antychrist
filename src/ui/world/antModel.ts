import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** How far a foot swings, in cells. One full stride covers four times this. */
const SWING = 0.13;
const LIFT = 0.11;
export const STRIDE = SWING * 4;

type Point = [number, number, number];

/**
 * An ant one cell long, looking towards +x. Every vertex carries `limb`: the moment of the
 * stride at which its leg moves, and how much of the movement it takes (0 body, 1 foot).
 * The `rough` one has a third of the triangles, for outlines seen through leaves.
 */
export function antShape(rough = false): THREE.BufferGeometry {
  const [around, down] = rough ? [6, 4] : [10, 7];
  const parts: THREE.BufferGeometry[] = [];
  const add = (geometry: THREE.BufferGeometry, limbAt: (vertex: THREE.Vector3) => [number, number]) => {
    const position = geometry.getAttribute('position');
    const limb = new Float32Array(position.count * 2);
    const vertex = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) limb.set(limbAt(vertex.fromBufferAttribute(position, i)), i * 2);
    geometry.setAttribute('limb', new THREE.BufferAttribute(limb, 2));
    geometry.deleteAttribute('uv');
    parts.push(geometry);
  };
  const lump = (radii: Point, x: number, y: number, tilt = 0) =>
    add(new THREE.SphereGeometry(1, around, down).scale(...radii).rotateZ(tilt).translate(x, y, 0), () => [0, 0]);
  const limb = (points: Point[], thick: number, thin: number, moves: (vertex: THREE.Vector3) => [number, number]) => {
    for (let i = 0; i < points.length - 1; i++) {
      const from = new THREE.Vector3(...points[i]);
      const to = new THREE.Vector3(...points[i + 1]);
      const share = (k: number) => thick + ((thin - thick) * k) / (points.length - 1);
      const length = from.distanceTo(to);
      const lean = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      const piece = new THREE.CylinderGeometry(share(i + 1), share(i), length, 3, 1, true).translate(0, length / 2, 0);
      add(piece.applyQuaternion(lean).translate(from.x, from.y, from.z), moves);
    }
  };

  lump([0.29, 0.19, 0.2], -0.42, 0.33, 0.12);
  lump([0.06, 0.08, 0.06], -0.12, 0.29);
  lump([0.2, 0.1, 0.1], 0.07, 0.33, 0.1);
  lump([0.17, 0.12, 0.155], 0.4, 0.35, -0.1);
  for (const side of [-1, 1]) {
    // Three feet at a time stay on the ground: front and back of one side with the middle of the other.
    const legs: [Point[], number][] = [
      [[[0.15, 0.3, 0.07], [0.28, 0.47, 0.26], [0.42, 0.2, 0.42], [0.52, 0, 0.5]], 0],
      [[[0.05, 0.3, 0.08], [0.04, 0.49, 0.3], [0, 0.2, 0.5], [-0.02, 0, 0.62]], 1],
      [[[-0.03, 0.3, 0.07], [-0.18, 0.51, 0.28], [-0.38, 0.22, 0.46], [-0.52, 0, 0.56]], 0],
    ];
    for (const [points, group] of legs) {
      const moment = (group + (side > 0 ? 1 : 0)) * Math.PI;
      limb(
        points.map(([x, y, z]) => [x, y, z * side]),
        0.026,
        0.014,
        (vertex) => [moment, THREE.MathUtils.clamp((Math.abs(vertex.z) - 0.08) / 0.42, 0, 1)],
      );
    }
    const still = (): [number, number] => [0, 0];
    limb([[0.5, 0.4, side * 0.06], [0.62, 0.52, side * 0.2], [0.86, 0.42, side * 0.28]], 0.019, 0.014, still);
    limb([[0.54, 0.31, side * 0.07], [0.65, 0.28, side * 0.05]], 0.026, 0.012, still);
  }
  return mergeGeometries(parts)!;
}

/** Vertex code that moves the legs; `gait` counts strides. */
export const WALK = /* glsl */ `
  float stride = gait * 6.2832 + limb.x;
  transformed.x += cos(stride) * ${SWING.toFixed(3)} * limb.y;
  transformed.y += max(0., -sin(stride)) * ${LIFT.toFixed(3)} * limb.y;`;
