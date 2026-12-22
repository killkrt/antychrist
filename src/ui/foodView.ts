import * as THREE from 'three';
import { TICKS_PER_DAY } from '../sim/clock.ts';
import type { FoodKind, FoodSource } from '../sim/food.ts';
import type { GameState } from '../sim/game.ts';
import { FOOD } from '../sim/tuning.ts';
import { scatter } from './ground.ts';
import type { Ground } from './ground.ts';

export const FOOD_COLOURS: Record<FoodKind, number> = {
  seeds: 0xf6dc7a,
  fruit: 0xe0402f,
  carcass: 0x4f6fd0,
  honeydew: 0xff9d1e,
};
const ROTTEN = new THREE.Color(0x5a3a22);

interface Model {
  group: THREE.Group;
  /** Shows how much is left and how old it is. */
  update(source: FoodSource, tick: number): void;
}

export function createFoodView(ground: Ground) {
  const group = new THREE.Group();
  const models = new Map<number, Model>();
  return {
    group,
    update(state: GameState): void {
      for (const source of state.food) {
        let model = models.get(source.id);
        if (!model) {
          model = buildModel(source);
          model.group.position.copy(ground.place(source.cell));
          models.set(source.id, model);
          group.add(model.group);
        }
        model.update(source, state.tick);
      }
      for (const [id, model] of models) {
        if (state.food.some((source) => source.id === id)) continue;
        group.remove(model.group);
        model.group.traverse((part) => {
          if (!(part instanceof THREE.Mesh)) return;
          part.geometry.dispose();
          part.material.dispose();
        });
        models.delete(id);
      }
    },
  };
}

function buildModel({ id, kind }: FoodSource): Model {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: FOOD_COLOURS[kind], roughness: 0.6 });
  const add = (geometry: THREE.BufferGeometry, paint: THREE.Material = material) => {
    const mesh = new THREE.Mesh(geometry, paint);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };

  switch (kind) {
    case 'seeds': {
      const seeds = Array.from({ length: FOOD.loads.seeds }, (_, i) => {
        const seed = add(new THREE.SphereGeometry(0.3, 10, 8).scale(1.5, 0.8, 0.9));
        const angle = i * 2.4;
        const radius = 0.36 * Math.sqrt(i);
        seed.position.set(Math.cos(angle) * radius, 0.24, Math.sin(angle) * radius);
        seed.rotation.y = scatter(id * 100 + i, 5) * Math.PI;
        return seed;
      });
      return { group, update: (source) => seeds.forEach((seed, i) => (seed.visible = i < source.loads)) };
    }
    case 'fruit': {
      const berry = add(new THREE.SphereGeometry(1.7, 28, 20));
      const fresh = material.color.clone();
      return {
        group,
        update(source, tick) {
          const scale = leftScale(source);
          berry.scale.setScalar(scale);
          berry.position.y = 1.35 * scale;
          const age = (tick - source.bornTick) / (FOOD.fruitDays * TICKS_PER_DAY);
          material.color.lerpColors(fresh, ROTTEN, age * age);
        },
      };
    }
    case 'carcass': {
      const body = new THREE.Group();
      const belly = add(new THREE.SphereGeometry(1, 20, 14).scale(1.7, 0.75, 1));
      const head = add(new THREE.SphereGeometry(0.55, 14, 10));
      belly.position.y = 0.6;
      head.position.set(1.95, 0.5, 0);
      body.add(belly, head);
      for (let i = 0; i < 6; i++) {
        const leg = add(new THREE.CylinderGeometry(0.07, 0.05, 1.3, 6));
        const side = i % 2 ? 1 : -1;
        leg.position.set((Math.floor(i / 2) - 1) * 0.85, 0.9, side * 1.05);
        leg.rotation.x = side * 0.8;
        body.add(leg);
      }
      body.rotation.y = scatter(id, 6) * Math.PI * 2;
      group.add(body);
      return { group, update: (source) => body.scale.setScalar(leftScale(source)) };
    }
    case 'honeydew': {
      const stem = add(
        new THREE.CylinderGeometry(0.16, 0.24, 2.6, 8),
        new THREE.MeshStandardMaterial({ color: 0x5f8f3e, roughness: 0.9 }),
      );
      stem.position.y = 1.3;
      const drops = Array.from({ length: FOOD.loads.honeydew }, (_, i) => {
        const drop = add(new THREE.SphereGeometry(0.34, 12, 10));
        const angle = i * 2.4;
        drop.position.set(Math.cos(angle) * 0.42, 0.45 + i * 0.18, Math.sin(angle) * 0.42);
        return drop;
      });
      return { group, update: (source) => drops.forEach((drop, i) => (drop.visible = i < source.loads)) };
    }
  }
}

/** Volume follows the loads left, but even the last one can be seen. */
function leftScale(source: FoodSource): number {
  return 0.4 + 0.6 * Math.cbrt(source.loads / FOOD.loads[source.kind]);
}
