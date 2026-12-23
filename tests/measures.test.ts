import { expect, test } from 'vitest';
import { levelOf } from '../src/ui/levels.ts';
import { STRINGS } from '../src/ui/strings.ts';

const { density, age, intensity } = STRINGS.measures;

test.each([[0, 'calm'], [0.69, 'calm'], [0.7, 'near'], [0.99, 'near'], [1, 'over'], [4, 'over']])('%d of the threshold is %s', (share, level) => {
  expect(levelOf(share)).toBe(level);
});

test('values are written as an Italian reads them', () => {
  expect(density.value(1, 10)).toBe('1 formica su 10');
  expect(density.value(4, 10)).toBe('4 formiche su 10');
  expect(age.value(2.14, 3)).toBe('2,1 giorni su 3');
  expect(intensity.value(7.4, 10)).toBe('odore 7 su 10');
  expect(intensity.value(0.3, 10)).toBe('odore meno di 1 su 10');
  expect(intensity.value(0, 10)).toBe('odore 0 su 10');
});

test('a value just below the threshold is never written as the threshold', () => {
  expect(age.value(2.99, 3)).toBe('2,9 giorni su 3');
  expect(intensity.value(9.9, 10)).toBe('odore 9 su 10');
});
