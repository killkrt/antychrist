import * as THREE from 'three';
import type { GameState } from '../sim/game.ts';
import { createAntsView } from './antsView.ts';
import { createCamera } from './camera.ts';
import { createFoodView } from './foodView.ts';
import { buildLand, createGround } from './ground.ts';
import { createTrailView } from './trailView.ts';

/** Plain 3D view of the world (T1.5); M2 gives it its real look. */
export function createWorldView(canvas: HTMLCanvasElement, state: GameState) {
  const { map } = state;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2b2622);

  const ground = createGround(map);
  const trail = createTrailView(state, ground);
  const food = createFoodView(ground);
  const ants = createAntsView(ground);
  const view = createCamera(canvas, ground.place(map.nest), map.size);
  scene.add(buildLand(map, ground), trail.mesh, food.group, ...ants.meshes, ...buildLights(map.size));

  let trailTick = -1;
  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    view.camera.aspect = width / height;
    view.camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas);

  return {
    beforeLastTick: ants.remember,
    draw(fraction: number, seconds: number): void {
      if (trailTick !== state.tick) {
        trail.update(state);
        food.update(state);
        trailTick = state.tick;
      }
      ants.update(state, fraction, seconds);
      view.update(seconds);
      renderer.render(scene, view.camera);
    },
  };
}

function buildLights(size: number): THREE.Object3D[] {
  const sky = new THREE.HemisphereLight(0xfff6e6, 0x8a7560, 1.7);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(-size * 0.5, size * 0.8, size * 0.25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.05;
  const reach = size * 0.75;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: size * 2 });
  return [sky, sun];
}
