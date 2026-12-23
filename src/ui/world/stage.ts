import * as THREE from 'three';
import { workersOf } from '../../sim/colony.ts';
import type { GameState } from '../../sim/game.ts';
import type { Measure } from '../../sim/trace.ts';
import { isOpen } from '../../sim/map.ts';
import { createAntsView } from './ants.ts';
import { loadAssets } from './assets.ts';
import type { Assets } from './assets.ts';
import { createCamera } from './camera.ts';
import { createClimate, snowOn } from './climate.ts';
import type { Climate } from './climate.ts';
import { createCursor } from './cursor.ts';
import type { BrushMark } from './cursor.ts';
import { createDaylight } from './daylight.ts';
import type { Daylight } from './daylight.ts';
import { createFalling } from './falling.ts';
import { createFoodView } from './food.ts';
import { blurred, fieldTexture } from './fields.ts';
import { createGround } from './ground.ts';
import { NOISE, paintGround } from './groundPaint.ts';
import { createLens } from './lens.ts';
import { createPredatorsView } from './predators.ts';
import { release } from './release.ts';
import { buildScenery } from './scenery.ts';
import { createScentsView } from './scents.ts';
import { createTrailView } from './trail.ts';
import type { Sight } from './trees.ts';
import { createMeasuresView } from './views.ts';
import type { Peaks, Values } from './views.ts';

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
  const climate = createClimate();
  const light = createDaylight(renderer, scene, climate);
  scene.background = light.backdrop;
  const lens = createLens(renderer, light);
  const view = createCamera(canvas);
  let world: World | null = null;
  let sharpness = 1;
  const pointer = new THREE.Raycaster();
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
      climate.update(state, 0, true);
      light.fit(state.map.size);
      world = createWorld(renderer, scene, state, assets, light, climate);
      view.goHome(world.home, state.map.size);
      light.refreshShadows();
    },
    /** The cell under a point of the page; null outside the map. */
    cellAt(clientX: number, clientY: number): number | null {
      const { left, top, width, height } = canvas.getBoundingClientRect();
      pointer.setFromCamera(new THREE.Vector2(((clientX - left) / width) * 2 - 1, 1 - ((clientY - top) / height) * 2), view.camera);
      return world?.cellAlong(pointer.ray) ?? null;
    },
    /** Where a cell lies for whoever looks: -1 far to the left, 1 far to the right. */
    sideOf(cell: number): number {
      if (!world) return 0;
      const seen = world.placeOf(cell).clone().applyMatrix4(view.camera.matrixWorldInverse);
      return THREE.MathUtils.clamp((seen.x / seen.length()) * 2, -0.85, 0.85);
    },
    /** Takes the view to a cell and marks it for a moment. */
    goTo(cell: number): void {
      if (!world) return;
      view.goTo(world.placeOf(cell));
      world.ping(cell);
    },
    showBrush(mark: BrushMark | null): void {
      world?.showBrush(mark);
    },
    showMeasures(measures: ReadonlySet<Measure>): void {
      world?.showMeasures(measures);
    },
    /** Highest values on the map; kept up to date only for the measures on show. */
    get peaks(): Peaks | null {
      return world?.peaks ?? null;
    },
    /** What the predators read in a cell right now; null where nothing can walk. Only for the measures on show. */
    valuesAt(state: GameState, cell: number): Values | null {
      return world?.valuesAt(state, cell) ?? null;
    },
    beforeLastTick(state: GameState): void {
      world?.remember(state);
    },
    draw(state: GameState, fraction: number, seconds: number): void {
      if (!world) return;
      keepPace(seconds * 1000);
      climate.update(state, seconds);
      light.update(state.tick + fraction);
      if (world.update(state, fraction, seconds)) light.refreshShadows();
      world.clearView(view.camera.position, state, seconds);
      view.update(seconds);
      lens.take(scene, view.camera);
    },
  };
}

interface World {
  home: THREE.Vector3;
  peaks: Peaks;
  placeOf(cell: number): THREE.Vector3;
  ping(cell: number): void;
  cellAlong(ray: THREE.Ray): number | null;
  showBrush(mark: BrushMark | null): void;
  showMeasures(measures: ReadonlySet<Measure>): void;
  valuesAt(state: GameState, cell: number): Values | null;
  remember(state: GameState): void;
  update(state: GameState, fraction: number, seconds: number): boolean;
  clearView(camera: THREE.Vector3, state: GameState, seconds: number): void;
  leave(scene: THREE.Scene): void;
}

function createWorld(renderer: THREE.WebGLRenderer, scene: THREE.Scene, state: GameState, assets: Assets, light: Daylight, climate: Climate): World {
  const ground = createGround(state.map);
  const paint = paintGround(renderer, ground, assets);
  const openness = fieldTexture([blurred(Float32Array.from(state.map.cover, (_, cell) => Number(isOpen(state.map, cell))), state.map.size, 1)], state.map.size);
  const earth = new THREE.MeshStandardMaterial({ map: paint.colour, normalMap: paint.relief, roughness: 0.93, envMapIntensity: 0.6 });
  earth.onBeforeCompile = (shader) => {
    // Wet banks shine a little.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor *= mix(.45, 1., texture2D(map, vMapUv).a) * mix(1., .5, wet);',
    );
    weatherGround(shader, climate, state.map.size, openness);
  };
  earth.customProgramCacheKey = () => `earth ${state.map.size}`;
  const surface = new THREE.Mesh(ground.geometry, earth);
  surface.receiveShadow = true;
  const trail = createTrailView(state, ground, light.night, climate.snow);
  const scenery = buildScenery(ground, assets, state.seed, trail.texture, climate);
  snowOn(scenery.group, climate);
  const food = createFoodView(ground);
  const ants = createAntsView(ground, scenery.footing, light);
  const scents = createScentsView(state, ground, light.night, climate.snow);
  const measures = createMeasuresView(state, ground);
  const cursor = createCursor(ground);
  const predators = createPredatorsView(ground, light, ants.placeOf, scenery.footing);
  const falling = createFalling(ground, climate, light.night);
  const group = new THREE.Group();
  group.add(surface, trail.mesh, measures.mesh, scents.mesh, cursor.mesh, scenery.group, predators.group, falling.group, food.group, ...ants.meshes);
  scene.add(group);
  let shownTick = -1;
  let shownActions = -1;
  let measuresChanged = false;
  /** Drawn once while still empty: otherwise the first stroke would wait for the graphics card to get ready. */
  let warming = true;
  let shadowTick = -1;
  /** Where the player is about to paint. */
  let pointed: number | null = null;
  return {
    home: ground.nest,
    peaks: measures.peaks,
    placeOf: ground.place,
    ping: predators.ping,
    cellAlong: (ray) => ground.cellAlong(ray),
    showBrush(mark) {
      pointed = mark?.cell ?? null;
      cursor.show(mark);
    },
    clearView: (camera, now, seconds) => scenery.clearView(camera, worthSeeing(now, pointed), seconds),
    showMeasures(shown) {
      measures.show(shown);
      measuresChanged = true;
    },
    valuesAt: measures.valuesAt,
    remember: ants.remember,
    update(now, fraction, seconds) {
      let shadowsChanged = false;
      const moved = shownTick !== now.tick;
      // The player also paints while the world is still.
      const painted = shownActions !== now.actions.length;
      if (moved || painted) scents.update(now);
      if (moved || painted || measuresChanged) measures.read(now);
      if (moved || painted || trail.settling) {
        trail.update(now, seconds);
        if (!moved && !trail.settling) shadowsChanged = true;
      }
      shownActions = now.actions.length;
      measuresChanged = false;
      scents.move(seconds);
      measures.move(seconds);
      if (moved) {
        shownTick = now.tick;
        scenery.growNest(workersOf(now));
        shadowsChanged = food.update(now);
        // Plants draw back slowly: their shadows can follow at leisure.
        if (now.tick - shadowTick >= 10) {
          shadowTick = now.tick;
          shadowsChanged = true;
        }
      }
      if (food.fall(seconds)) shadowsChanged = true;
      falling.update();
      scenery.flood.visible = climate.flood.value > 0.02;
      const drift = seconds * 0.012;
      scenery.water.normalMap!.offset.x += drift;
      scenery.water.normalMap!.offset.y += drift * 0.6;
      ants.update(now, fraction, seconds);
      predators.update(now, fraction, seconds);
      if (warming) {
        warming = false;
        shownActions = -1;
        scents.mesh.visible = measures.mesh.visible = cursor.mesh.visible = true;
      }
      return shadowsChanged;
    },
    leave(from) {
      from.remove(group);
      release(group);
      paint.dispose();
      openness.dispose();
      trail.dispose();
      scents.dispose();
      measures.dispose();
      predators.dispose();
    },
  };
}

/** What no trunk may hide: ants, food, dangers, and the place the brush is over. */
function* worthSeeing(state: GameState, pointed: number | null): Generator<Sight> {
  if (pointed !== null) yield { cell: pointed, weight: 1 };
  yield { cell: state.map.nest, weight: 1 };
  for (const { cell } of state.food) yield { cell, weight: 1 };
  for (const { visits } of Object.values(state.predators)) for (const { cell } of visits) yield { cell, weight: 1 };
  // One ant that wanders by shows through as a faint shape; a trail deserves more.
  for (const { cell, load } of state.ants) yield { cell, weight: load ? 0.5 : 0.25 };
}

/** Season and weather on the ground: wet and dotted with drops, bleached where the sun burns, faded, or under snow. */
function weatherGround(shader: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }, climate: Climate, size: number, openness: THREE.Texture): void {
  const { wet, rain, heat, snow, dryness, autumn, time } = climate;
  Object.assign(shader.uniforms, { wet, rain, heat, snow, dryness, autumn, time, openness: { value: openness } });
  shader.fragmentShader = `uniform float wet, rain, heat, snow, dryness, autumn, time; uniform sampler2D openness;\n${NOISE}\n${shader.fragmentShader}`
    .replace(
      '#include <map_fragment>',
      /* glsl */ `#include <map_fragment>
      vec2 onGround = vMapUv * ${size.toFixed(1)};
      vec3 lit = diffuseColor.rgb;
      // Moss and grass yellow in summer and turn brown in autumn.
      float green = smoothstep(.0, .06, lit.g - max(lit.r, lit.b) * .96);
      float grey = dot(lit, vec3(.3, .6, .1));
      lit = mix(lit, grey * vec3(1.5, 1.12, .55), green * dryness * .5);
      lit = mix(lit, grey * vec3(1.55, .92, .5), green * autumn * .45);
      lit *= mix(1., .58, wet);
      float open = texture2D(openness, vMapUv).r;
      lit = mix(lit, grey * vec3(1.75, 1.5, 1.08) + .035, heat * open * .62);
      float cover = smoothstep(.0, .22, snow * 1.25 - fbm(onGround * .8) * .62 - .1 * noise(onGround * 5.));
      lit = mix(lit, vec3(.82, .88, .97), cover);
      diffuseColor.rgb = lit;`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `#include <emissivemap_fragment>
      if (rain > .01) {
        // Each square of ground gets a drop now and then: a ring that opens and is gone.
        vec2 square = floor(onGround * .9);
        float beat = time * 1.7 + hash(square) * 7.;
        vec2 middle = vec2(hash(square + floor(beat) * 3.1), hash(square + 9. + floor(beat) * 5.3)) * .5 + .25;
        float away = distance(fract(onGround * .9), middle), open = fract(beat) * .26;
        totalEmissiveRadiance += vec3(.32, .38, .44) * rain * smoothstep(.035, .0, abs(away - open)) * (1. - fract(beat)) * step(.45, hash(square + floor(beat)));
      }`,
    );
}
