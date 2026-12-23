import { expect, test } from 'vitest';
import { readSettings } from '../src/ui/settings.ts';

const STOPS = { stopPredator: 'on', stopRival: 'on', stopRain: 'on', stopHunger: 'on' };
const SOUNDS = { soundAmbience: 'medium', soundDangers: 'medium', soundTouches: 'medium' };
const DEFAULTS = { picture: 'high', softEdges: 'on', textSize: 'normal', hints: 'on', ...SOUNDS, ...STOPS };

test('settings that were stored come back', () => {
  const chosen = { picture: 'light', softEdges: 'off', textSize: 'large', hints: 'off', soundAmbience: 'off', soundDangers: 'high', soundTouches: 'low', stopPredator: 'off', stopRival: 'off', stopRain: 'off', stopHunger: 'off' };
  expect(readSettings(JSON.stringify(chosen))).toEqual(chosen);
});

test('settings stored before the automatic pauses and the sounds existed keep their choices', () => {
  expect(readSettings('{"picture":"light","softEdges":"off","textSize":"large"}')).toEqual({ picture: 'light', softEdges: 'off', textSize: 'large', hints: 'on', ...SOUNDS, ...STOPS });
});

test.each([null, '', 'broken {', 'null', '7', '{"picture":"huge","softEdges":1}'])('%j falls back to the defaults', (text) => {
  expect(readSettings(text)).toEqual(DEFAULTS);
});
