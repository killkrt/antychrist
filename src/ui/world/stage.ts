import * as THREE from 'three';
import type { GameState } from '../../sim/game.ts';
import { workersOf } from '../../sim/colony.ts';
import { MAP } from '../../sim/tuning.ts';
import { createAntsView } from './ants.ts';
import { loadAssets } from './assets.ts';
import type { Assets } from './assets.ts';
import { createCamera } from './camera.ts';
import { createDaylight } from './daylight.ts';
import type { Daylight } from './daylight.ts';
import { createFoodView } from './food.ts';
import { createGround } from './ground.ts';
import { paintGround } from './groundPaint.ts';
import { createLens } from './lens.ts';
import { release } from './release.ts';
import { buildScenery } from './scenery.ts';
import { createTrailView } from './trail.ts';

export interface PictureQuality {
  /** Most pixels drawn per point of the screen. */
  sharpness: number;
  softEdges: boolean;
}

/** When pictures take longer than `slow` milliseconds to appear, over `sample` of them, they lose a `step` of sharpness. */
const PACE = { slow: 19.5, sample: 45, floor: 1, step: 0.2 };

export type Stage = Awaited<ReturnType<typeof createStage>>;

/** The 3D view. It outlives the single game: `show` puts another world on it. */
export async function createStage(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const assets = await loadAssets();
  const scene = new THREE.Scene();
  const light = createDaylight(renderer, scene, MAP.size);
  scene.background = light.backdrop;
  const lens = createLens(renderer, light);
  const view = createCamera(canvas, MAP.size);
  let world: World | null = null;
  let sharpness = 1;
  let sampled = 0;
  let samples = 0;

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (width === 0 || height === 0) return;
    renderer.setPixelRatio(sharpness);
    renderer.setSize(width, height, false);
    lens.resize(Math.floor(width * sharpness), Math.floor(height * sharpness));
    view.camera.aspect = width / height;
    view.camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(canvas);

  /** Smooth movement matters more than fine detail, so sharpness gives way first. */
  function keepPace(milliseconds: number): void {
    if (milliseconds > 100) return;
    sampled += milliseconds;
    if (++samples < PACE.sample) return;
    const mean = sampled / samples;
    sampled = samples = 0;
    const wanted = mean > PACE.slow ? Math.max(PACE.floor, sharpness - PACE.step) : sharpness;
    if (wanted === sharpness) return;
    sharpness = wanted;
    resize();
  }

  return {
    camera: view,
    get sharpness(): number {
      return sharpness;
    },
    /** What the graphics card holds, to check that finished games leave nothing behind. */
    memory: () => ({ ...renderer.info.memory }),
    setQuality(quality: PictureQuality): void {
      sharpness = Math.min(devicePixelRatio, quality.sharpness);
      lens.setSoftness(quality.softEdges);
      resize();
    },
    show(state: GameState): void {
      if (world) world.leave(scene);
      world = createWorld(renderer, scene, state, assets, light);
      view.goHome(world.home);
      light.refreshShadows();
    },
    beforeLastTick(state: GameState): void {
      world?.remember(state);
    },
    draw(state: GameState, fraction: number, seconds: number): void {
      if (!world) return;
      keepPace(seconds * 1000);
      light.update(state.tick + fraction);
      if (world.update(state, fraction, seconds)) light.refreshShadows();
      view.update(seconds);
      lens.take(scene, view.camera);
    },
  };
}

interface World {
  home: THREE.Vector3;
  remember(state: GameState): void;
  update(state: GameState, fraction: number, seconds: number): boolean;
  leave(scene: THREE.Scene): void;
}

function createWorld(renderer: THREE.WebGLRenderer, scene: THREE.Scene, state: GameState, assets: Assets, light: Daylight): World {
  const ground = createGround(state.map);
  const paint = paintGround(renderer, ground, assets);
  const earth = new THREE.MeshStandardMaterial({ map: paint.colour, normalMap: paint.relief, roughness: 0.93, envMapIntensity: 0.6 });
  earth.onBeforeCompile = (shader) => {
    // Wet banks shine a little.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor *= mix(.45, 1., texture2D(map, vMapUv).a);',
    );
  };
  const surface = new THREE.Mesh(ground.geometry, earth);
  surface.receiveShadow = true;
  const trail = createTrailView(state, ground, light.night);
  const scenery = buildScenery(ground, assets, state.seed, trail.texture);
  const food = createFoodView(ground);
  const ants = createAntsView(ground, scenery.footing, light);
  const group = new THREE.Group();
  group.add(surface, trail.mesh, scenery.group, food.group, ...ants.meshes);
  scene.add(group);
  let shownTick = -1;
  let shadowTick = -1;
  return {
    home: ground.nest,
    remember: ants.remember,
    update(now, fraction, seconds) {
      let shadowsChanged = false;
      if (shownTick !== now.tick) {
        shownTick = now.tick;
        trail.update(now);
        scenery.growNest(workersOf(now));
        shadowsChanged = food.update(now);
        // Plants draw back slowly: their shadows can follow at leisure.
        if (now.tick - shadowTick >= 10) {
          shadowTick = now.tick;
          shadowsChanged = true;
        }
      }
      const drift = seconds * 0.012;
      scenery.water.normalMap!.offset.x += drift;
      scenery.water.normalMap!.offset.y += drift * 0.6;
      ants.update(now, fraction, seconds);
      return shadowsChanged;
    },
    leave(from) {
      from.remove(group);
      release(group);
      paint.dispose();
      trail.dispose();
    },
  };
}
