import type { GameState } from '../sim/game.ts';
import { cellsWithin, xOf, yOf } from '../sim/map.ts';
import { act, costOf } from '../sim/player.ts';
import type { Pheromone } from '../sim/player.ts';
import { PHEROMONE } from '../sim/tuning.ts';
import type { Stage } from './world/stage.ts';

export type Tool = Pheromone | 'eraser';
export const TOOLS: readonly Tool[] = ['recall', 'repulsion', 'alarm', 'eraser'];

/** Reach of each brush in cells: 1, 5 and 13 cells at a touch. */
export const BRUSH_SIZES = { thin: 0, medium: 1, wide: 2 } as const;
export type BrushSize = keyof typeof BRUSH_SIZES;

/** What the player holds, and what it does to the ground under the pointer. */
export function createBrush(canvas: HTMLCanvasElement, stage: Stage, game: () => GameState, lackEssence: () => void, heard: (what: 'paint' | 'alarm') => void) {
  let tool: Tool | null = null;
  let size: BrushSize = 'thin';
  let pointer: { x: number; y: number } | null = null;
  /** Cells this stroke has already gone over, so that crossing it again costs nothing. */
  let stroke: Set<number> | null = null;
  let lastCell: number | null = null;

  canvas.addEventListener('pointerdown', (event) => {
    if (tool === null || event.button !== 0) return;
    pointer = { x: event.clientX, y: event.clientY };
    const cell = stage.cellAt(event.clientX, event.clientY);
    if (cell === null) return;
    canvas.setPointerCapture(event.pointerId);
    if (tool === 'alarm') {
      if (act(game(), { type: 'alarm', cell })) heard('alarm');
      else lackEssence();
      return;
    }
    stroke = new Set();
    lastCell = null;
    paintTo(cell);
  });
  canvas.addEventListener('pointermove', (event) => {
    pointer = { x: event.clientX, y: event.clientY };
    if (stroke) paintUnder(pointer);
  });
  const lift = () => {
    stroke = null;
    lastCell = null;
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('pointerleave', () => (pointer = null));

  function paintUnder({ x, y }: { x: number; y: number }): void {
    const cell = stage.cellAt(x, y);
    // Off the map the stroke breaks, and starts again where it comes back.
    if (cell === null) lastCell = null;
    else paintTo(cell);
  }

  /** Goes over every cell from the last one to this, however fast the hand moves. */
  function paintTo(cell: number): void {
    if (cell === lastCell || tool === null || tool === 'alarm' || !stroke) return;
    const state = game();
    const fresh: number[] = [];
    for (const step of lineBetween(state, lastCell ?? cell, cell)) {
      for (const near of cellsWithin(state.map, step, BRUSH_SIZES[size])) {
        if (stroke.has(near)) continue;
        stroke.add(near);
        fresh.push(near);
      }
    }
    lastCell = cell;
    if (fresh.length === 0) return;
    if (tool === 'eraser') {
      if (act(state, { type: 'erase', cells: fresh })) heard('paint');
      return;
    }
    const pheromone = tool;
    const wanted = fresh.filter((each) => costOf(state, pheromone, each) > 0);
    if (act(state, { type: 'paint', pheromone, cells: wanted })) heard('paint');
    if (wanted.some((each) => costOf(state, pheromone, each) > 0)) lackEssence();
  }

  return {
    get tool(): Tool | null {
      return tool;
    },
    get size(): BrushSize {
      return size;
    },
    take(chosen: Tool | null): void {
      tool = chosen;
      lift();
      stage.camera.setPainting(tool !== null);
      canvas.classList.toggle('painting', tool !== null);
    },
    resize(chosen: BrushSize): void {
      size = chosen;
    },
    /** The view can move under a still hand, so the mark is placed again at every picture. */
    update(): void {
      if (stroke && pointer) paintUnder(pointer);
      const cell = tool && pointer && stage.cellAt(pointer.x, pointer.y);
      if (tool === null || cell === null) {
        stage.showBrush(null);
        return;
      }
      const cost = tool === 'alarm' ? PHEROMONE.alarmCost : tool === 'eraser' ? 0 : PHEROMONE.costPerCell;
      const reach = tool === 'alarm' ? PHEROMONE.alarmRadius : BRUSH_SIZES[size];
      stage.showBrush({ cell, reach, tool, ready: game().essence >= cost });
    },
  };
}

/** Cells in a straight line, both ends included. */
export function lineBetween({ map }: GameState, from: number, to: number): number[] {
  const x = xOf(map, from);
  const y = yOf(map, from);
  const dx = xOf(map, to) - x;
  const dy = yOf(map, to) - y;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (steps === 0) return [to];
  return Array.from({ length: steps + 1 }, (_, i) => Math.round(y + (dy * i) / steps) * map.size + Math.round(x + (dx * i) / steps));
}
