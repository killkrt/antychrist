import * as THREE from 'three';
import type { GameState } from '../../sim/game.ts';
import { buildFood } from './foodModels.ts';
import type { FoodModel } from './foodModels.ts';
import type { Ground } from './ground.ts';
import { release } from './release.ts';

export function createFoodView(ground: Ground) {
  const group = new THREE.Group();
  const models = new Map<number, FoodModel>();
  return {
    group,
    /** Returns true when something changed shape, so that shadows are drawn again. */
    update(state: GameState): boolean {
      let changed = false;
      const present = new Set<number>();
      for (const source of state.food) {
        present.add(source.id);
        let model = models.get(source.id);
        if (!model) {
          model = buildFood(source);
          model.group.position.copy(ground.place(source.cell));
          models.set(source.id, model);
          group.add(model.group);
          changed = true;
        }
        if (model.update(source, state.tick)) changed = true;
      }
      for (const [id, model] of models) {
        if (present.has(id)) continue;
        group.remove(model.group);
        release(model.group);
        models.delete(id);
        changed = true;
      }
      return changed;
    },
  };
}
