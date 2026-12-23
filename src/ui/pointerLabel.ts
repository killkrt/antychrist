import type { GameState } from '../sim/game.ts';
import { MEASURES } from '../sim/trace.ts';
import type { Measure } from '../sim/trace.ts';
import { TRACE } from '../sim/tuning.ts';
import { element, picture, setText } from './dom.ts';
import { levelOf } from './levels.ts';
import { STRINGS } from './strings.ts';
import type { Stage } from './world/stage.ts';

/** Distance in pixels from the pointer, and from the edges of the window. */
const GAP = { pointer: 16, edge: 8 };

/** The values of the spot under the pointer, one line for each view that is on. */
export function createPointerLabel(canvas: HTMLCanvasElement, stage: Stage) {
  let pointer: { x: number; y: number } | null = null;
  const lines = MEASURES.map((measure) => {
    const text = element('span');
    return { measure, text, root: element('div', '', picture(measure, 20), text) };
  });
  const root = element('div', 'panel pointer-label', ...lines.map((line) => line.root));
  root.hidden = true;

  // Followed over the whole page: a menu or a panel can open and close under a still hand.
  addEventListener('pointermove', (event) => {
    pointer = event.pointerType === 'touch' ? null : { x: event.clientX, y: event.clientY };
  });
  document.documentElement.addEventListener('pointerleave', () => (pointer = null));

  /** What can be read under the pointer; null when it is not on ground in plain sight. */
  function valuesUnder(state: GameState, { x, y }: { x: number; y: number }) {
    // Panels and menus lie over the canvas.
    if (document.elementFromPoint(x, y) !== canvas) return null;
    const cell = stage.cellAt(x, y);
    return cell === null ? null : stage.valuesAt(state, cell);
  }

  return {
    root,
    /** The world changes under a still hand, so the label is written again at every picture. */
    update(state: GameState, on: ReadonlySet<Measure>, painting: boolean): void {
      const values = on.size > 0 && pointer && !stage.camera.dragging ? valuesUnder(state, pointer) : null;
      root.hidden = values === null;
      if (!values || !pointer) return;
      for (const { measure, text, root: line } of lines) {
        line.hidden = !on.has(measure);
        if (line.hidden) continue;
        const value = values[measure];
        const threshold = TRACE.thresholds[measure];
        line.dataset.level = levelOf((value ?? 0) / threshold);
        setText(text, value === null && measure !== 'intensity' ? STRINGS.measures.elsewhere[measure] : STRINGS.measures[measure].value(value ?? 0, threshold));
      }
      // With a brush in hand the cell being painted stays in sight, however close the view is.
      const away = GAP.pointer + (painting ? stage.camera.pixelsPerCell() : 0);
      const within = (from: number, side: string) => `min(${Math.round(from + away)}px, ${side} - 100% - ${GAP.edge}px)`;
      root.style.transform = `translate(${within(pointer.x, '100vw')}, ${within(pointer.y, '100vh')})`;
    },
  };
}
