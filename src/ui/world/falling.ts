import * as THREE from 'three';
import type { Climate } from './climate.ts';
import type { Ground } from './ground.ts';
import { Chance } from './scatter.ts';

/** How many there are for each cell of the map. */
const THICK = { drops: 0.56, flakes: 0.39 };
/** Everything falls from this high, in cells. */
const SKY = 34;

/** Rain as short bright strokes, snow as soft specks: both over the whole map, and hidden when there is none. */
export function createFalling(ground: Ground, climate: Climate, night: THREE.IUniform<number>) {
  const half = ground.map.size / 2;
  const chance = new Chance(7);
  const cells = ground.map.size ** 2;
  const DROPS = Math.round(cells * THICK.drops);
  const FLAKES = Math.round(cells * THICK.flakes);
  const drop = new Float32Array(DROPS * 2 * 4);
  for (let i = 0; i < DROPS; i++) {
    const [x, z, start, pace] = [chance.between(-half, half), chance.between(-half, half), chance.between(0, 1), chance.between(0.85, 1.2)];
    drop.set([x, start, z, pace, x, start, z, -pace], i * 8);
  }
  const rainShape = new THREE.BufferGeometry();
  rainShape.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 2 * 3), 3));
  rainShape.setAttribute('drop', new THREE.BufferAttribute(drop, 4));
  const rain = new THREE.LineSegments(
    rainShape,
    new THREE.ShaderMaterial({
      uniforms: { time: climate.time, strength: climate.rain, night },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 drop; uniform float time; varying float tail;
        void main() {
          float pace = abs(drop.w), y = fract(drop.y - time * pace * 1.15) * ${SKY.toFixed(1)};
          tail = step(drop.w, 0.);
          // A little wind: all the drops lean the same way.
          vec3 at = vec3(drop.x + y * .1, y + tail * 1.5, drop.z) + vec3(tail * .15, 0., 0.);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.);
        }`,
      fragmentShader:
        'uniform float strength, night; varying float tail; void main() { gl_FragColor = vec4(mix(vec3(.85, .95, 1.1), vec3(.5, .65, 1.), night), strength * mix(.42, .04, tail)); }',
    }),
  );
  const flake = new Float32Array(FLAKES * 4);
  for (let i = 0; i < FLAKES; i++) flake.set([chance.between(-half, half), chance.between(0, 1), chance.between(-half, half), chance.between(0.6, 1.4)], i * 4);
  const snowShape = new THREE.BufferGeometry();
  snowShape.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FLAKES * 3), 3));
  snowShape.setAttribute('flake', new THREE.BufferAttribute(flake, 4));
  const snow = new THREE.Points(
    snowShape,
    new THREE.ShaderMaterial({
      uniforms: { time: climate.time, strength: climate.snow },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 flake; uniform float time;
        void main() {
          float y = fract(flake.y - time * .075 * flake.w) * ${SKY.toFixed(1)};
          vec3 at = vec3(flake.x + sin(time * .8 * flake.w + flake.y * 40.) * 1.1, y, flake.z + cos(time * .6 + flake.y * 70.) * .8);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.);
          gl_PointSize = clamp(260. * flake.w / gl_Position.w, 1.5, 14.);
        }`,
      fragmentShader: 'uniform float strength; void main() { gl_FragColor = vec4(vec3(1.25), strength * .85 * smoothstep(.5, .15, length(gl_PointCoord - .5))); }',
    }),
  );
  const group = new THREE.Group();
  for (const each of [rain, snow]) {
    each.frustumCulled = false;
    each.renderOrder = 6;
    group.add(each);
  }
  return {
    group,
    update(): void {
      rain.visible = climate.rain.value > 0.01;
      snow.visible = climate.snow.value > 0.01;
    },
  };
}
