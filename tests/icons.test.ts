import { expect, test } from 'vitest';
import { icon, ICON_NAMES } from '../src/ui/icons.ts';

/** Everything CONCEPT §9 needs. */
const NEEDED = [
  'recall', 'repulsion', 'alarm', 'eraser', 'brushSize', 'density', 'age', 'intensity', 'bird', 'spider', 'fly', 'rival',
  'seeds', 'fruit', 'carcass', 'honeydew', 'clear', 'rain', 'heat', 'essence', 'workers', 'brood', 'stores',
  'pause', 'normal', 'fast', 'fastest', 'dawn', 'day', 'dusk', 'night', 'spring', 'summer', 'autumn', 'winter',
  'threats', 'forecast', 'chronicle', 'why',
];

test('the set covers the whole interface', () => {
  expect(ICON_NAMES).toEqual(expect.arrayContaining(NEEDED));
});

test.each(ICON_NAMES)('%s is drawn inside its square', (name) => {
  const markup = icon(name);
  expect(markup).not.toMatch(/NaN|undefined/);
  // Absolute points only: relative ones cannot be judged without following the path.
  for (const [, x, y] of markup.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) {
    expect(Number(x)).toBeGreaterThanOrEqual(1);
    expect(Number(x)).toBeLessThanOrEqual(31);
    expect(Number(y)).toBeGreaterThanOrEqual(1);
    expect(Number(y)).toBeLessThanOrEqual(31);
  }
});
