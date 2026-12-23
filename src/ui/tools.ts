import { MEASURES } from '../sim/trace.ts';
import type { Measure } from '../sim/trace.ts';
import { BRUSH_SIZES, TOOLS } from './brush.ts';
import type { BrushSize, Tool } from './brush.ts';
import { button, element, picture, setText } from './dom.ts';
import type { IconName } from './icons.ts';
import { levelOf } from './levels.ts';
import { STRINGS } from './strings.ts';
import { SCALE } from './world/views.ts';
import type { Peaks } from './world/views.ts';

/** Keys by place on the keyboard; the letters shown are the same on Italian keyboards. */
export const TOOL_KEYS: Record<Tool, string> = { recall: 'R', repulsion: 'F', alarm: 'G', eraser: 'X' };
export const MEASURE_KEYS: Record<Measure, string> = { density: 'V', age: 'B', intensity: 'N' };
const SIZE_ICONS: Record<BrushSize, IconName> = { thin: 'thinBrush', medium: 'mediumBrush', wide: 'wideBrush' };
/** Where the threshold stands on the gauges of the legend. */
const MARK = 2 / 3;
/** Place on a gauge of a share of the threshold. */
const at = (share: number) => `${share * MARK * 100}%`;
const { far, near, past } = SCALE;
/** The colours seen on the ground, laid out so that the turn to red falls on that mark. */
const STRIP = `linear-gradient(90deg, ${far.seen} ${at(near.from)}, ${near.seen} ${at(near.to)}, ${near.seen} ${at(past.from)}, ${past.seen} ${at(past.to)})`;

export interface ToolActions {
  take(tool: Tool | null): void;
  resize(size: BrushSize): void;
  toggle(measure: Measure): void;
}

/** The panels at the bottom: scents to lay on the left, ways to look at the trail on the right (CONCEPT §9); `middle` goes between them. */
export function createTools(actions: ToolActions, middle: HTMLElement) {
  let held: Tool | null = null;
  const big = (name: IconName, label: string, key: string, onClick: () => void) => {
    const made = button(`tool ${name}`, () => {
      onClick();
      // Otherwise the space bar would press it again instead of pausing.
      made.blur();
    }, picture(name, 30), element('span', '', label));
    made.title = STRINGS.toolKey(label, key);
    made.setAttribute('aria-pressed', 'false');
    return made;
  };
  const tools = TOOLS.map((tool) => ({
    tool,
    made: big(tool, STRINGS.tools[tool].name, TOOL_KEYS[tool], () => actions.take(held === tool ? null : tool)),
  }));
  const sizes = (Object.keys(BRUSH_SIZES) as BrushSize[]).map((size) => {
    const made = button('key', () => {
      actions.resize(size);
      made.blur();
    }, picture(SIZE_ICONS[size]));
    made.title = STRINGS.brushSizes[size];
    made.setAttribute('aria-label', STRINGS.brushSizes[size]);
    return { size, made };
  });
  const sizeGroup = element('div', 'sizes', ...sizes.map(({ made }) => made));
  const measures = MEASURES.map((measure) => ({
    measure,
    made: big(measure, STRINGS.measures[measure].name, MEASURE_KEYS[measure], () => actions.toggle(measure)),
  }));

  const name = element('strong');
  const effect = element('span');
  const cost = element('span', 'note');
  const caption = element('section', 'panel caption', element('div', '', element('p', '', name, effect), cost), sizeGroup);
  caption.hidden = true;
  const rows = MEASURES.map((measure) => {
    const filled = element('i');
    const level = element('span', 'note level');
    const { name, reads, low, high } = STRINGS.measures[measure];
    const reading = element(
      'div',
      'reading',
      element('div', 'gauge marked', filled),
      element('div', 'strip'),
      element('div', 'note ends', element('span', '', low), element('span', '', high)),
    );
    reading.title = STRINGS.measures.peakHint;
    const root = element('div', 'row', picture(measure, 24), element('div', '', element('strong', '', name), level, element('span', 'note reads', reads)), reading);
    root.hidden = true;
    return { measure, root, filled, level };
  });
  const legend = element('section', 'panel legend', element('span', 'note peak', STRINGS.measures.peak), ...rows.map(({ root }) => root));
  legend.hidden = true;
  legend.style.setProperty('--mark', at(1));
  legend.style.setProperty('--strip', STRIP);

  const group = (label: string, ...inside: HTMLElement[]) => {
    const made = element('section', 'panel tools', ...inside);
    made.setAttribute('role', 'group');
    made.setAttribute('aria-label', label);
    return made;
  };
  const root = element(
    'footer',
    'dock',
    element('div', 'side', caption, group(STRINGS.tools.title, ...tools.map(({ made }) => made))),
    middle,
    element('div', 'side', legend, group(STRINGS.measures.title, ...measures.map(({ made }) => made))),
  );

  return {
    root,
    showTool(tool: Tool | null, size: BrushSize): void {
      held = tool;
      for (const each of tools) each.made.setAttribute('aria-pressed', String(each.tool === tool));
      for (const each of sizes) each.made.setAttribute('aria-pressed', String(each.size === size));
      sizeGroup.hidden = tool === 'alarm';
      caption.hidden = tool === null;
      if (tool === null) return;
      setText(name, STRINGS.tools[tool].name);
      setText(effect, STRINGS.tools[tool].effect);
      setText(cost, STRINGS.tools[tool].cost);
    },
    showMeasures(on: ReadonlySet<Measure>): void {
      for (const { measure, made } of measures) made.setAttribute('aria-pressed', String(on.has(measure)));
      for (const { measure, root: row } of rows) row.hidden = !on.has(measure);
      legend.hidden = on.size === 0;
    },
    /** Marks the buttons a hint talks about. */
    point(at: readonly (Tool | Measure)[]): void {
      for (const { tool, made } of tools) made.classList.toggle('pointed', at.includes(tool));
      for (const { measure, made } of measures) made.classList.toggle('pointed', at.includes(measure));
    },
    update(peaks: Peaks | null): void {
      if (legend.hidden || !peaks) return;
      for (const { measure, root: row, filled, level } of rows) {
        if (row.hidden) continue;
        const state = levelOf(peaks[measure]);
        row.dataset.level = state;
        filled.style.width = `${Math.min(1, peaks[measure] * MARK) * 100}%`;
        setText(level, STRINGS.measures.levels[state]);
      }
    },
  };
}
