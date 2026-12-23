import * as THREE from 'three';
import type { GameState } from '../../sim/game.ts';
import { raidersAlong, whereabouts } from '../../sim/predators/rival.ts';
import { PREDATORS } from '../../sim/tuning.ts';
import { antShape, STRIDE } from './antModel.ts';
import { antMaterial, shadowMaterial } from './ants.ts';
import type { Daylight } from './daylight.ts';
import type { Ground } from './ground.ts';
import { scatter } from './scatter.ts';

const MOST = PREDATORS.rival.raiders;
/** Larger than the ants of the colony, and red: nobody should take one for the other. */
const SIZE = 1.5;
const LANE = 0.9;

/** The ants of the other colony: a scout alone, or a file of raiders. */
export function createRivalsView(ground: Ground, footing: (x: number, z: number) => number, light: Daylight) {
  const shape = antShape();
  const gait = new THREE.InstancedBufferAttribute(new Float32Array(MOST), 1).setUsage(THREE.DynamicDrawUsage);
  shape.setAttribute('gait', gait);
  const bodies = new THREE.InstancedMesh(shape, antMaterial({ value: new THREE.Color(1.5, 0.34, 0.12) }, 0x8c1a08), MOST);
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shadowMaterial(light), MOST);
  shadows.instanceMatrix = bodies.instanceMatrix;
  bodies.receiveShadow = true;
  bodies.renderOrder = 3;
  shadows.renderOrder = 2;
  const group = new THREE.Group();
  for (const mesh of [shadows, bodies]) {
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    group.add(mesh);
  }
  const pose = new THREE.Object3D();
  pose.rotation.order = 'YZX';
  const facings: number[] = Array(MOST).fill(0);

  /** A place along a road, between one cell and the next. */
  function placeOn(road: readonly number[], along: number, lane: number): THREE.Vector3 {
    const i = Math.min(road.length - 1, Math.floor(along));
    const at = ground.place(road[i]);
    if (i < road.length - 1) at.lerp(ground.place(road[i + 1]), along - i);
    at.x += lane;
    at.z -= lane * 0.6;
    at.y = ground.heightAt(at.x, at.z) + footing(at.x, at.z);
    return at;
  }

  return {
    group,
    update(state: GameState, now: number, seconds: number): void {
      const raid = state.predators.rival.visits[0]?.raid;
      let shown = 0;
      if (raid && raid.leg !== 'rest') {
        const alone = raid.leg === 'coming' || raid.leg === 'home' || raid.leg === 'lost';
        const inwards = raid.leg === 'coming' || raid.leg === 'marching';
        (alone ? [whereabouts(raid, now)] : raidersAlong(raid, now)).forEach((along, i) => {
          if (along === null) return;
          const lane = alone ? 0 : (scatter(i, 51) - 0.5) * LANE;
          const at = placeOn(raid.road, along, lane);
          const ahead = placeOn(raid.road, THREE.MathUtils.clamp(along + (inwards ? 0.8 : -0.8), 0, raid.road.length - 1), lane);
          const wanted = Math.atan2(-(ahead.z - at.z), ahead.x - at.x);
          if (ahead.distanceTo(at) > 0.05) facings[i] += Math.atan2(Math.sin(wanted - facings[i]), Math.cos(wanted - facings[i])) * Math.min(1, seconds * 9);
          // The scout stops and feels the air from side to side.
          const sniffing = alone && raid.leg !== 'lost' ? Math.sin(now * 0.55) * 0.3 : 0;
          pose.position.copy(at);
          pose.rotation.set(0, facings[i] + sniffing, 0);
          pose.scale.setScalar(SIZE);
          pose.updateMatrix();
          bodies.setMatrixAt(shown, pose.matrix);
          gait.setX(shown, (along / (STRIDE * SIZE) + i * 0.37) % 1);
          shown++;
        });
      }
      bodies.count = shadows.count = shown;
      bodies.instanceMatrix.needsUpdate = gait.needsUpdate = true;
    },
  };
}
