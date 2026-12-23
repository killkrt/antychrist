import { PREDATORS } from '../../sim/tuning.ts';
import { scatter } from './scatter.ts';

/** How a web hangs: as wide as the place where it catches, lifted, and leaning towards the usual view. */
export const WEB = { radius: PREDATORS.spider.radius, height: 1.15, lean: 0.5 };

/** How far each web is turned, so that no two look alike. */
export const webTurn = (id: number): number => scatter(id, 31) * 0.8 - 0.4;

/**
 * The point of a web right above a point of the ground, both measured from the middle of the web:
 * `x` and `z` on the sheet itself, `y` its height from the ground.
 */
export function onWeb(id: number, dx: number, dz: number): { x: number; z: number; y: number } {
  const turn = webTurn(id);
  const x = dx * Math.cos(turn) - dz * Math.sin(turn);
  const down = dx * Math.sin(turn) + dz * Math.cos(turn);
  return { x, z: down / Math.cos(WEB.lean), y: WEB.height - down * Math.tan(WEB.lean) };
}
