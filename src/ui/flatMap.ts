/** Plain top-down drawing of the map. The 3D view of M1 replaces it. */
import type { GameState } from '../sim/game.ts';
import { Terrain, xOf, yOf } from '../sim/map.ts';
import type { GameMap } from '../sim/map.ts';

const CELL = 8;
const COLOURS: Record<Terrain, [number, number, number]> = {
  [Terrain.earth]: [196, 164, 120],
  [Terrain.litter]: [150, 108, 66],
  [Terrain.grass]: [128, 160, 78],
  [Terrain.stone]: [140, 140, 146],
  [Terrain.root]: [92, 62, 42],
  [Terrain.water]: [78, 130, 170],
};
const FOOD_COLOURS = { seeds: '#f4e3a1', fruit: '#e2504a', carcass: '#2d2a3a', honeydew: '#ffb62e' } as const;

export function createFlatMap(canvas: HTMLCanvasElement, map: GameMap): (state: GameState) => void {
  canvas.width = canvas.height = map.size * CELL;
  const context = canvas.getContext('2d')!;
  const ground = drawGround(map);
  return (state) => {
    context.imageSmoothingEnabled = false;
    context.drawImage(ground, 0, 0, canvas.width, canvas.height);
    for (const source of state.food) dot(source.cell, 7, FOOD_COLOURS[source.kind]);
    dot(map.nest, 10, '#fff');
    dot(map.nest, 6, '#201510');
  };

  function dot(cell: number, radius: number, colour: string): void {
    context.beginPath();
    context.arc((xOf(map, cell) + 0.5) * CELL, (yOf(map, cell) + 0.5) * CELL, radius, 0, Math.PI * 2);
    context.fillStyle = colour;
    context.fill();
    context.strokeStyle = '#fff';
    context.lineWidth = 1.5;
    context.stroke();
  }
}

/** One pixel per cell, darker where the canopy hides it. */
function drawGround(map: GameMap): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = map.size;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(map.size, map.size);
  map.terrain.forEach((terrain, cell) => {
    const light = (1.1 - map.cover[cell] * 0.6) * (0.92 + map.elevation[cell] * 0.08);
    const colour = COLOURS[terrain as Terrain];
    for (let channel = 0; channel < 3; channel++) image.data[cell * 4 + channel] = colour[channel] * light;
    image.data[cell * 4 + 3] = 255;
  });
  context.putImageData(image, 0, 0);
  return canvas;
}
