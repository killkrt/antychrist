import { expect, test } from 'vitest';
import { readSettings } from '../src/ui/settings.ts';

const DEFAULTS = { picture: 'high', softEdges: 'on', textSize: 'normal' };

test('settings that were stored come back', () => {
  const chosen = { picture: 'light', softEdges: 'off', textSize: 'large' };
  expect(readSettings(JSON.stringify(chosen))).toEqual(chosen);
});

test.each([null, '', 'broken {', 'null', '7', '{"picture":"huge","softEdges":1}'])('%j falls back to the defaults', (text) => {
  expect(readSettings(text)).toEqual(DEFAULTS);
});
