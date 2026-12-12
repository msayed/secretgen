import { expect } from 'vitest';
import type { Params } from '../../../src/core/generator';
import type { AnyGenerator } from '../../../src/registry';

export const SAMPLES = 2_000;

/** `n` values of `gen`. A count that is not a positive integer fails: Array.from({ length: NaN }) is [], and every loop over it would pass. */
export function samples(gen: AnyGenerator, p: Params = gen.defaults, n = SAMPLES): string[] {
  expect(Number.isSafeInteger(n) && n > 0, `sample count is ${n}`).toBe(true);
  const values = Array.from({ length: n }, () => gen.generate(p));
  expect(values).toHaveLength(n);
  return values;
}

export function expectAllUnique(values: readonly string[]): void {
  expect(new Set(values).size).toBe(values.length);
}

/** Every patched param set must be rejected with a RangeError by generate and entropyBits. */
export function expectRejected(gen: AnyGenerator, ...patches: Params[]): void {
  for (const patch of patches) {
    const p = { ...gen.defaults, ...patch };
    expect(() => gen.generate(p), JSON.stringify(patch)).toThrow(RangeError);
    expect(() => gen.entropyBits(p), JSON.stringify(patch)).toThrow(RangeError);
  }
}
