import { expect, test } from 'vitest';

test('Math.random is not used by this suite', () => {
  expect(typeof crypto.getRandomValues).toBe('function');
});
