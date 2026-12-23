import type { Stage } from './world/stage.ts';

/** The hand may shake this many pixels between press and release. */
const STILL = 5;

/** Tells a click on the ground from the drag that moves the view. */
export function onClickCell(canvas: HTMLCanvasElement, stage: Stage, active: () => boolean, clicked: (cell: number) => void): void {
  let pressed: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (event) => {
    pressed = event.button === 0 && active() ? { x: event.clientX, y: event.clientY } : null;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (!pressed || Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > STILL) return;
    pressed = null;
    const cell = stage.cellAt(event.clientX, event.clientY);
    if (cell !== null) clicked(cell);
  });
}
