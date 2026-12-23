import * as THREE from 'three';

/** A knotty tube along some points, half sunk in the ground. `thickness` goes along its length; `length` is in cells. */
export function tube(points: THREE.Vector3[], length: number, thickness: (along: number) => number, sides = 12): THREE.BufferGeometry {
  const middle = new THREE.CatmullRomCurve3(points);
  const steps = length * 3;
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const along = i / steps;
    const centre = middle.getPointAt(along);
    const ahead = middle.getTangentAt(along);
    const side = new THREE.Vector3(-ahead.z, 0, ahead.x).normalize();
    const thick = thickness(along);
    for (let k = 0; k <= sides; k++) {
      const angle = (k / sides) * Math.PI * 2;
      const knots = 1 + 0.1 * Math.sin(i * 0.8 + k * 2.1) + 0.06 * Math.sin(k * 5 + i * 0.2);
      const reach = thick * knots;
      const point = centre.clone().addScaledVector(side, Math.cos(angle) * reach * 1.15);
      position.push(point.x, point.y + Math.sin(angle) * reach + 0.16 * thick, point.z);
      uv.push((k / sides) * 0.7, along * length * 0.12);
      if (i === steps || k === sides) continue;
      const a = i * (sides + 1) + k;
      index.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
