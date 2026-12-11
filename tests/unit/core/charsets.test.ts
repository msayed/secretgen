import { expect, test } from 'vitest';
import { AMBIGUOUS, DIGITS, exclude, LOWER, SYMBOLS, UPPER, union } from '../../../src/core/charsets';

test.each([
  ['LOWER', LOWER, 26],
  ['UPPER', UPPER, 26],
  ['DIGITS', DIGITS, 10],
  ['SYMBOLS', SYMBOLS, 32],
  ['AMBIGUOUS', AMBIGUOUS, 7],
])('%s has %i unique characters', (_name, set, size) => {
  expect(new Set(set).size).toBe(size);
  expect([...set]).toHaveLength(size);
});

test('character classes are disjoint, and all ASCII', () => {
  expect(union(LOWER, UPPER, DIGITS, SYMBOLS)).toHaveLength(26 + 26 + 10 + 32);
  expect(/^[\x21-\x7e]+$/.test(union(LOWER, UPPER, DIGITS, SYMBOLS))).toBe(true);
});

test('union de-duplicates and exclude removes', () => {
  expect(union('abc', 'bcd')).toBe('abcd');
  expect(exclude(union(LOWER, UPPER, DIGITS), AMBIGUOUS)).toHaveLength(62 - 6); // '|' is not in the base set
  expect(exclude('abc', 'b')).toBe('ac');
});
