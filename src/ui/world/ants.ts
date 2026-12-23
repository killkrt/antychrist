import * as THREE from 'three';
import type { Ant } from '../../sim/ants.ts';
import type { FoodKind } from '../../sim/food.ts';
import type { GameState } from '../../sim/game.ts';
import { COLONY } from '../../sim/tuning.ts';
import { antShape, STRIDE, WALK } from './antModel.ts';
import type { Daylight } from './daylight.ts';
import { biteShapes } from './foodModels.ts';
import type { Ground } from './ground.ts';
import { scatter } from './scatter.ts';
import { onWeb } from './web.ts';

const SIZE = 1.18;
/** How far from the middle of the path an ant can walk, so that a column is not a single file of clones. */
const LANE = 0.42;
/** Share of a turn made in one second: high enough to look alert, low enough not to snap. */
const TURN_RATE = 14;
/** Legs never move faster than this many strides per picture: any faster and they would seem to stand still. */
const MAX_STRIDES = 0.28;

/** On the back of the ant, in its own measures. */
const EGG_AT = new THREE.Vector3(-0.42, 0.55, 0);
const UPRIGHT = new THREE.Quaternion();
const ONE = new THREE.Vector3(1, 1, 1);

interface Spot {
  x: number;
  z: number;
}

/** What the view remembers about an ant from one picture to the next. */
interface Look {
  x: number;
  z: number;
  facing: number;
  gait: number;
  /** How high a web has lifted it off the ground. */
  lift: number;
}

/** An ant that is only tangled is lifted this much of the way: it stays among its companions. */
const TANGLED = 0.35;

/** All the ants outside, gliding between the steps of the simulation. */
export function createAntsView(ground: Ground, footing: (x: number, z: number) => number, light: Daylight) {
  const shape = antShape();
  const gait = new THREE.InstancedBufferAttribute(new Float32Array(COLONY.maxWorkers), 1).setUsage(THREE.DynamicDrawUsage);
  const outline = antShape(true);
  shape.setAttribute('gait', gait);
  outline.setAttribute('gait', gait);
  const bodies = new THREE.InstancedMesh(shape, antMaterial(light.antEdge), COLONY.maxWorkers);
  const hidden = new THREE.InstancedMesh(outline, hiddenMaterial(light), COLONY.maxWorkers);
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMaterial(light), COLONY.maxWorkers);
  hidden.instanceMatrix = shadows.instanceMatrix = bodies.instanceMatrix;
  bodies.receiveShadow = true;
  bodies.renderOrder = 3;
  hidden.renderOrder = 4;
  shadows.renderOrder = 2;
  const loads = Object.entries(biteShapes()).map(([kind, { geometry, material }]) => {
    const mesh = new THREE.InstancedMesh(geometry, material, COLONY.maxWorkers);
    mesh.renderOrder = 3;
    return { kind: kind as FoodKind, mesh };
  });
  // What a fly has left on an ant that is going to die of it.
  const eggs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.15, 10, 8).scale(1.5, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0x8a8068, roughness: 0.35 }),
    COLONY.maxWorkers,
  );
  eggs.renderOrder = 3;
  const meshes = [shadows, bodies, hidden, eggs, ...loads.map((load) => load.mesh)];
  for (const mesh of meshes) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // They cover the whole map, and their bounds would go stale at every step.
    mesh.frustumCulled = false;
  }

  const before = new Map<number, Spot>();
  const looks = new Map<number, Look>();
  const pose = new THREE.Object3D();
  const egg = new THREE.Matrix4();
  pose.rotation.order = 'YZX';

  function spotOf(ant: Ant): Spot {
    const done = ant.cost === 0 ? 1 : THREE.MathUtils.clamp(1 - ant.left / ant.cost, 0, 1);
    const from = ground.place(ant.from);
    const to = ground.place(ant.cell);
    const x = from.x + (to.x - from.x) * done;
    const z = from.z + (to.z - from.z) * done;
    // Near the entrance the lanes close up, so that everyone goes through the hole.
    const lane = LANE * 2 * THREE.MathUtils.smoothstep(Math.hypot(x - ground.nest.x, z - ground.nest.z), 0.3, 2.5);
    return { x: x + (scatter(ant.id, 7) - 0.5) * lane, z: z + (scatter(ant.id, 8) - 0.5) * lane };
  }

  return {
    meshes,
    /** Where an ant was last drawn; undefined when it is not outside. */
    placeOf: (id: number): Spot | undefined => looks.get(id),
    /** Call it before the last tick of a frame: ants are drawn on their way from here. */
    remember(state: GameState): void {
      before.clear();
      for (const ant of state.ants) before.set(ant.id, spotOf(ant));
    },
    /** `fraction` is how much of the next tick has gone by. */
    update(state: GameState, fraction: number, seconds: number): void {
      for (const { mesh } of loads) mesh.count = 0;
      eggs.count = 0;
      const infected = new Set(state.colony.infected.map((each) => each.ant));
      const alive = new Set<number>();
      const time = state.tick + fraction;
      const stuck = new Map(state.predators.spider.visits.flatMap((web) => web.held.map((hold) => [hold.ant, { web, hold }] as const)));
      state.ants.forEach((ant, i) => {
        alive.add(ant.id);
        const now = spotOf(ant);
        const start = before.get(ant.id) ?? now;
        const x = THREE.MathUtils.lerp(start.x, now.x, fraction);
        const z = THREE.MathUtils.lerp(start.z, now.z, fraction);
        const wanted = (-ant.heading * Math.PI) / 4;
        let look = looks.get(ant.id);
        if (!look) looks.set(ant.id, (look = { x, z, facing: wanted, gait: scatter(ant.id, 9), lift: 0 }));
        const turn = Math.atan2(Math.sin(wanted - look.facing), Math.cos(wanted - look.facing));
        look.facing += turn * Math.min(1, seconds * TURN_RATE);
        look.gait = (look.gait + Math.min(MAX_STRIDES, Math.hypot(x - look.x, z - look.z) / (STRIDE * SIZE))) % 1;
        look.x = x;
        look.z = z;
        // An ant in a web kicks and twists without getting anywhere.
        const trap = stuck.get(ant.id);
        const floor = ground.heightAt(x, z) + footing(x, z);
        let wantedLift = 0;
        if (trap) {
          const middle = ground.place(trap.web.cell);
          const thread = middle.y + onWeb(trap.web.id, x - middle.x, z - middle.z).y;
          wantedLift = Math.max(0, thread - floor) * (trap.hold.caught ? 1 : TANGLED);
          look.gait = (look.gait + seconds * 3.5) % 1;
        }
        look.lift += (wantedLift - look.lift) * Math.min(1, seconds * 7);
        gait.setX(i, look.gait);

        const ahead = { x: Math.cos(look.facing) * 0.45, z: -Math.sin(look.facing) * 0.45 };
        const rise = ground.heightAt(x + ahead.x, z + ahead.z) - ground.heightAt(x - ahead.x, z - ahead.z);
        const twist = trap ? Math.sin(time * 2.6 + ant.id) : 0;
        pose.position.set(x, floor + look.lift, z);
        pose.rotation.set(trap ? Math.sin(time * 3.7 + ant.id) * 0.35 : 0, look.facing + twist * 0.45, Math.atan2(rise, 0.9));
        pose.scale.setScalar(SIZE);
        pose.updateMatrix();
        bodies.setMatrixAt(i, pose.matrix);
        if (infected.has(ant.id)) {
          egg.compose(EGG_AT, UPRIGHT, ONE).premultiply(pose.matrix);
          eggs.setMatrixAt(eggs.count++, egg);
        }
        const load = ant.load && loads.find(({ kind }) => kind === ant.load)?.mesh;
        if (load) {
          pose.translateX(0.78 * SIZE);
          pose.translateY(0.42 * SIZE);
          pose.updateMatrix();
          load.setMatrixAt(load.count++, pose.matrix);
        }
      });
      bodies.count = hidden.count = shadows.count = state.ants.length;
      gait.needsUpdate = true;
      for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
      for (const id of looks.keys()) if (!alive.has(id)) looks.delete(id);
    },
  };
}

function walking(material: THREE.Material, extra: (shader: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }) => void): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec2 limb;\nattribute float gait;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n${WALK}`,
    );
    extra(shader);
  };
}

/** Dark, polished shell with a lit edge: the edge is what keeps ants readable on dark ground. */
export function antMaterial(edge: THREE.IUniform<THREE.Color>, colour = 0x2a0f08): THREE.Material {
  const material = new THREE.MeshStandardMaterial({
    color: colour,
    roughness: 0.34,
    envMapIntensity: 1.3,
    // Marks where ants are, so that their hidden outline is drawn only where something covers them.
    stencilWrite: true,
    stencilRef: 1,
    stencilZPass: THREE.ReplaceStencilOp,
  });
  walking(material, (shader) => {
    shader.uniforms.edge = edge;
    shader.fragmentShader = `uniform vec3 edge;\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      `outgoingLight += edge * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 2.);\n#include <opaque_fragment>`,
    );
  });
  return material;
}

/** Ants behind a leaf or a stone show through as a faint shape. */
function hiddenMaterial(light: Daylight): THREE.Material {
  const material = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    depthFunc: THREE.GreaterDepth,
    stencilWrite: true,
    stencilRef: 1,
    stencilFunc: THREE.NotEqualStencilFunc,
    // Once per pixel, or overlapping legs would add up.
    stencilZPass: THREE.ReplaceStencilOp,
  });
  walking(material, (shader) => {
    shader.uniforms.silhouette = light.antSilhouette;
    shader.fragmentShader = `uniform vec3 silhouette;\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      'outgoingLight = silhouette;\n#include <opaque_fragment>',
    );
  });
  return material;
}

/** A soft patch under each ant, drawn out away from the sun: far cheaper than true shadows for moving things. */
export function shadowMaterial(light: Daylight): THREE.Material {
  return new THREE.ShaderMaterial({
    uniforms: { away: light.shadowAway, strength: light.shadowStrength },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    vertexShader: /* glsl */ `
      uniform vec2 away; varying vec2 vUv;
      void main() {
        vUv = uv - .5;
        float reach = length(away);
        vec2 along = away / max(reach, .001), across = vec2(-along.y, along.x);
        vec4 at = modelMatrix * instanceMatrix * vec4(0., .05, 0., 1.);
        at.xz += along * (position.x * (1.35 + reach) + reach * .45) + across * position.z * 1.15;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader:
      'uniform float strength; varying vec2 vUv; void main() { gl_FragColor = vec4(.04, .02, .03, strength * smoothstep(.5, .1, length(vUv))); }',
  });
}
