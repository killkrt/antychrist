import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Ant } from '../sim/ants.ts';
import type { GameState } from '../sim/game.ts';
import { COLONY } from '../sim/tuning.ts';
import { FOOD_COLOURS } from './foodView.ts';
import { scatter } from './ground.ts';
import type { Ground } from './ground.ts';

/** How far from the middle of the path an ant can walk, so that a column is not a single file of clones. */
const LANE = 0.32;
/** Share of a turn made in one second: high enough to look alert, low enough not to snap. */
const TURN_RATE = 14;

interface Spot {
  x: number;
  z: number;
}

/** All the ants outside, gliding between the steps of the simulation. */
export function createAntsView(ground: Ground) {
  const bodies = new THREE.InstancedMesh(
    antGeometry(),
    new THREE.MeshStandardMaterial({ color: 0x24130d, roughness: 0.55 }),
    COLONY.maxWorkers,
  );
  const loads = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.3, 1),
    new THREE.MeshStandardMaterial({ roughness: 0.5 }),
    COLONY.maxWorkers,
  );
  bodies.castShadow = true;
  // They cover the whole map, and their bounds would go stale at every step.
  bodies.frustumCulled = loads.frustumCulled = false;

  const before = new Map<number, Spot>();
  const facing = new Map<number, number>();
  const pose = new THREE.Object3D();
  const colour = new THREE.Color();

  function spotOf(ant: Ant): Spot {
    const done = ant.cost === 0 ? 1 : THREE.MathUtils.clamp(1 - ant.left / ant.cost, 0, 1);
    const from = ground.place(ant.from);
    const to = ground.place(ant.cell);
    return {
      x: from.x + (to.x - from.x) * done + (scatter(ant.id, 7) - 0.5) * 2 * LANE,
      z: from.z + (to.z - from.z) * done + (scatter(ant.id, 8) - 0.5) * 2 * LANE,
    };
  }

  return {
    meshes: [bodies, loads],
    /** Call it before the last tick of a frame: ants are drawn on their way from here. */
    remember(state: GameState): void {
      before.clear();
      for (const ant of state.ants) before.set(ant.id, spotOf(ant));
    },
    /** `fraction` is how much of the next tick has gone by. */
    update(state: GameState, fraction: number, seconds: number): void {
      let carried = 0;
      const alive = new Set<number>();
      state.ants.forEach((ant, i) => {
        alive.add(ant.id);
        const now = spotOf(ant);
        const start = before.get(ant.id) ?? now;
        const x = THREE.MathUtils.lerp(start.x, now.x, fraction);
        const z = THREE.MathUtils.lerp(start.z, now.z, fraction);
        const wanted = (-ant.heading * Math.PI) / 4;
        const angle = facing.get(ant.id) ?? wanted;
        const turn = Math.atan2(Math.sin(wanted - angle), Math.cos(wanted - angle));
        const turned = angle + turn * Math.min(1, seconds * TURN_RATE);
        facing.set(ant.id, turned);

        pose.position.set(x, ground.heightAt(x, z), z);
        pose.rotation.set(0, turned, 0);
        pose.updateMatrix();
        bodies.setMatrixAt(i, pose.matrix);
        if (ant.load) {
          pose.translateX(0.62);
          pose.position.y += 0.42;
          pose.updateMatrix();
          loads.setMatrixAt(carried, pose.matrix);
          loads.setColorAt(carried, colour.set(FOOD_COLOURS[ant.load]));
          carried++;
        }
      });
      bodies.count = state.ants.length;
      loads.count = carried;
      bodies.instanceMatrix.needsUpdate = true;
      loads.instanceMatrix.needsUpdate = true;
      if (loads.instanceColor) loads.instanceColor.needsUpdate = true;
      for (const id of facing.keys()) if (!alive.has(id)) facing.delete(id);
    },
  };
}

/** A plain ant about one cell long, looking towards +x. */
function antGeometry(): THREE.BufferGeometry {
  const ball = (radius: number, x: number, stretch: number) =>
    new THREE.SphereGeometry(radius, 10, 8).scale(stretch, 0.9, 1).translate(x, 0.28, 0);
  const parts: THREE.BufferGeometry[] = [ball(0.24, -0.4, 1.35), ball(0.15, 0.02, 1.4), ball(0.19, 0.38, 1.1)];
  for (const side of [-1, 1]) {
    for (const [x, sweep] of [[-0.12, -0.6], [0.02, 0], [0.16, 0.6]]) {
      parts.push(
        new THREE.BoxGeometry(0.05, 0.05, 0.5)
          .translate(0, 0, side * 0.3)
          .rotateX(side * 0.35)
          .rotateY(side * sweep)
          .translate(x, 0.28, 0),
      );
    }
    parts.push(
      new THREE.BoxGeometry(0.34, 0.035, 0.035).translate(0.17, 0, 0).rotateY(side * -0.5).translate(0.5, 0.34, 0),
    );
  }
  return mergeGeometries(parts);
}
