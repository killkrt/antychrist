import * as THREE from 'three';
import type { Pheromone } from '../../sim/player.ts';
import type { Ground } from './ground.ts';
import { SCENT_COLOURS } from './scents.ts';

export interface BrushMark {
  cell: number;
  /** In cells, from the middle of the cell under the pointer. */
  reach: number;
  tool: Pheromone | 'eraser';
  /** False when there is not enough Essence to paint here. */
  ready: boolean;
}

const POINTS = 72;
const WIDTH = 0.13;
const ERASER = new THREE.Color(0xf1ead9);
const LACKING = new THREE.Color(0xf0b45a).multiplyScalar(1.8);

/** The ring that shows where the brush will touch. It lies on the ground and is never hidden by plants. */
export function createCursor(ground: Ground) {
  const position = new THREE.BufferAttribute(new Float32Array((POINTS + 1) * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const along = new Float32Array((POINTS + 1) * 2);
  const index: number[] = [];
  for (let i = 0; i <= POINTS; i++) {
    along[i * 2] = along[i * 2 + 1] = i;
    if (i < POINTS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('along', new THREE.BufferAttribute(along, 1));
  geometry.setIndex(index);
  const colour = { value: new THREE.Color() };
  const dashed = { value: 0 };
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { colour, dashed },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: 'attribute float along; varying float vAlong; void main() { vAlong = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader:
        'uniform vec3 colour; uniform float dashed; varying float vAlong; void main() { gl_FragColor = vec4(colour, mix(1., step(.45, fract(vAlong / 6.)), dashed) * mix(.95, .9, dashed)); }',
    }),
  );
  mesh.renderOrder = 6;
  mesh.frustumCulled = false;
  mesh.visible = false;

  return {
    mesh,
    show(mark: BrushMark | null): void {
      mesh.visible = mark !== null;
      if (!mark) return;
      const { x, z } = ground.place(mark.cell);
      for (let i = 0; i <= POINTS; i++) {
        const angle = (i / POINTS) * Math.PI * 2;
        for (const side of [0, 1]) {
          const radius = mark.reach + 0.5 + side * WIDTH;
          const px = x + Math.cos(angle) * radius;
          const pz = z + Math.sin(angle) * radius;
          position.setXYZ(i * 2 + side, px, ground.heightAt(px, pz) + 0.08, pz);
        }
      }
      position.needsUpdate = true;
      const plain = mark.tool === 'eraser' || !mark.ready;
      dashed.value = Number(plain);
      if (plain) colour.value.copy(mark.ready ? ERASER : LACKING);
      else colour.value.set(SCENT_COLOURS[mark.tool as Pheromone]).multiplyScalar(2.4);
    },
  };
}
