import { expect, test } from 'vitest';
import { chiSquarePValue } from '../helpers/chisq';

// Reference critical values from standard chi-square tables.
test.each([
  [3.841, 1, 0.05],
  [18.307, 10, 0.05],
  [20.515, 5, 0.001],
  [233.994, 200, 0.05],
  [29.588, 10, 0.001],
])('chiSquarePValue(%f, df=%i) ≈ %f', (x, df, p) => {
  expect(chiSquarePValue(x, df)).toBeCloseTo(p, 3);
});
