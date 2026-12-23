import { expect, test } from 'vitest';
import { readSettings } from '../src/ui/settings.ts';

const STOPS = { stopPredator: 'on', stopRival: 'on', stopRain: 'on', stopHunger: 'on' };
const DEFAULTS = { picture: 'high', softEdges: 'on', textSize: 'normal', ...STOPS };

test('settings that were stored come back', () => {
  const chosen = { picture: 'light', softEdges: 'off', textSize: 'large', stopPredator: 'off', stopRival: 'off', stopRain: 'off', stopHunger: 'off' };
  expect(readSettings(JSON.stringify(chosen))).toEqual(chosen);
});

test('settings stored before the automatic pauses existed keep their choices', () => {
  expect(readSettings('{"picture":"light","softEdges":"off","textSize":"large"}')).toEqual({ picture: 'light', softEdges: 'off', textSize: 'large', ...STOPS });
});

test.each([null, '', 'broken {', 'null', '7', '{"picture":"huge","softEdges":1}'])('%j falls back to the defaults', (text) => {
  expect(readSettings(text)).toEqual(DEFAULTS);
});
