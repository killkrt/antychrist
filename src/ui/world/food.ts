import * as THREE from 'three';
import type { GameState } from '../../sim/game.ts';
import { buildFood } from './foodModels.ts';
import type { FoodModel } from './foodModels.ts';
import type { Ground } from './ground.ts';
import { release } from './release.ts';

/** What comes down from a tree, if one is there to see it: from how high, in cells, and how fast. */
const FALL = { height: 22, pull: 46, bounce: 0.28 };

export function createFoodView(ground: Ground) {
  const group = new THREE.Group();
  const models = new Map<number, FoodModel>();
  const falling = new Map<FoodModel, { lands: number; speed: number }>();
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
          if (source.tree && state.tick - source.bornTick < 3) {
            falling.set(model, { lands: model.group.position.y, speed: 0 });
            model.group.position.y += FALL.height;
          }
          changed = true;
        }
        if (model.update(source, state.tick)) changed = true;
      }
      for (const [id, model] of models) {
        if (present.has(id)) continue;
        group.remove(model.group);
        falling.delete(model);
        release(model.group);
        models.delete(id);
        changed = true;
      }
      return changed;
    },
    /** Lets what is falling fall, in real time. Returns true while something does. */
    fall(seconds: number): boolean {
      if (falling.size === 0) return false;
      for (const [model, drop] of falling) {
        const { position } = model.group;
        drop.speed += FALL.pull * seconds;
        position.y -= drop.speed * seconds;
        if (position.y > drop.lands) continue;
        position.y = drop.lands;
        // It hops once or twice, then lies still.
        drop.speed *= -FALL.bounce;
        if (drop.speed > -2.5) falling.delete(model);
      }
      return true;
    },
  };
}
