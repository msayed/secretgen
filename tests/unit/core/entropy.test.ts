import { describe, expect, test } from 'vitest';
import { DIGITS, LOWER, SYMBOLS, UPPER, union } from '../../../src/core/charsets';
import {
  alphabetEntropyBits,
  bytesEntropyBits,
  compliantCount,
  compliantEntropyBits,
  log2BigInt,
  wordsEntropyBits,
} from '../../../src/core/entropy';

describe('basic entropy', () => {
  test('alphabet, words, bytes', () => {
    expect(alphabetEntropyBits(2, 10)).toBe(10);
    expect(alphabetEntropyBits(94, 16)).toBeCloseTo(104.87, 2);
    expect(wordsEntropyBits(7776, 6)).toBeCloseTo(77.55, 2);
    expect(bytesEntropyBits(32)).toBe(256);
  });
});

describe('log2BigInt', () => {
  test('exact on powers of two, small and huge', () => {
    expect(log2BigInt(1n)).toBe(0);
    expect(log2BigInt(1024n)).toBe(10);
    expect(log2BigInt(1n << 4000n)).toBe(4000);
    expect(log2BigInt(3n << 4000n)).toBeCloseTo(4000 + Math.log2(3), 10);
  });
  test('rejects non-positive', () => {
    expect(() => log2BigInt(0n)).toThrow(RangeError);
  });
});

/** Brute force: enumerate every string and count the compliant ones. */
function brute(length: number, alphabet: string, required: readonly string[]): bigint {
  const chars = [...alphabet];
  let n = 0n;
  const total = chars.length ** length;
  for (let k = 0; k < total; k++) {
    let x = k;
    let s = '';
    for (let i = 0; i < length; i++) {
      s += chars[x % chars.length];
      x = Math.floor(x / chars.length);
    }
    if (required.every((r) => [...r].some((c) => s.includes(c)))) n++;
  }
  return n;
}

describe('compliantCount (inclusion–exclusion)', () => {
  test('no required classes = |A|^L', () => {
    expect(compliantCount(5, 'abc', [])).toBe(243n);
  });

  test('hand-computed: 36^2 - 26^2 - 10^2 = 520', () => {
    expect(compliantCount(2, union(LOWER, DIGITS), [LOWER, DIGITS])).toBe(520n);
  });

  test.each([
    [3, 'abcd01', ['abcd', '01']],
    [4, 'abAB01', ['ab', 'AB', '01']],
    [4, 'abc!', ['ab', 'c', '!']],
    [3, 'abcde', ['abc', 'cde']], // overlapping classes
    [4, 'ab12', ['a', 'b', '1', '2']],
    [3, 'ab', ['a', 'b', 'z']], // class with no alphabet members: zero compliant
  ])('matches brute force: L=%i alphabet=%s required=%j', (length, alphabet, required) => {
    expect(compliantCount(length, alphabet, required)).toBe(brute(length, alphabet, required));
  });

  test('length shorter than number of classes has no compliant strings', () => {
    expect(compliantCount(2, 'abc123!!', ['abc', '123', '!!'])).toBe(0n);
    expect(() => compliantEntropyBits(2, 'abc123!', ['abc', '123', '!'])).toThrow(RangeError);
  });
});

describe('compliantEntropyBits', () => {
  test('requiring classes only slightly lowers entropy at realistic lengths', () => {
    const alphabet = union(LOWER, UPPER, DIGITS, SYMBOLS);
    const plain = alphabetEntropyBits(alphabet.length, 16);
    const required = compliantEntropyBits(16, alphabet, [LOWER, UPPER, DIGITS, SYMBOLS]);
    expect(required).toBeLessThan(plain);
    expect(plain - required).toBeLessThan(0.5);
  });

  test('short values lose noticeably more', () => {
    const alphabet = union(LOWER, UPPER, DIGITS, SYMBOLS);
    const plain = alphabetEntropyBits(alphabet.length, 4);
    const required = compliantEntropyBits(4, alphabet, [LOWER, UPPER, DIGITS, SYMBOLS]);
    expect(plain - required).toBeGreaterThan(1);
    expect(required).toBeCloseTo(Math.log2(24 * 26 * 26 * 10 * 32), 6); // 4! arrangements of one-per-class
  });
});
