import { afterEach, describe, expect, test, vi } from 'vitest';
import { pick, randomBytes, randomInt, shuffle } from '../../../src/core/random';
import { bump, chiSquarePValue, uniformChiSquare } from '../helpers/chisq';

class Exhausted extends Error {}

/** Replace crypto.getRandomValues with a scripted source of unsigned values. */
function mockSource(values: readonly number[]): { consumed: () => number } {
  let i = 0;
  vi.spyOn(crypto, 'getRandomValues').mockImplementation(((arr: Uint8Array | Uint16Array | Uint32Array) => {
    const v = values[i++];
    if (v === undefined) throw new Exhausted();
    arr[0] = v;
    return arr;
  }) as typeof crypto.getRandomValues);
  return { consumed: () => i };
}

const seq = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/** Feed randomInt(m) every value of the w-bit domain exactly once; return counts of outputs. */
function exhaust(m: number, domain: number, order: 'asc' | 'desc'): { counts: number[]; consumed: number } {
  const values = order === 'asc' ? seq(domain) : seq(domain).reverse();
  const src = mockSource(values);
  const counts = new Array<number>(m).fill(0);
  try {
    for (;;) bump(counts, randomInt(m));
  } catch (e) {
    if (!(e instanceof Exhausted)) throw e;
  }
  return { counts, consumed: src.consumed() - 1 }; // last call hit exhaustion
}

afterEach(() => vi.restoreAllMocks());

describe('randomInt: exact uniformity (deterministic, exhaustive source)', () => {
  // 8-bit tier: every m in 2..256 against all 256 byte values.
  test('8-bit tier: every output equally likely, for every m in 2..256', () => {
    for (let m = 2; m <= 256; m++) {
      for (const order of ['asc', 'desc'] as const) {
        const { counts, consumed } = exhaust(m, 256, order);
        const perValue = Math.floor(256 / m);
        expect(new Set(counts), `m=${m} ${order}`).toEqual(new Set([perValue]));
        expect(consumed).toBe(256); // rejected values were drawn and discarded, none reused
        vi.restoreAllMocks();
      }
    }
  });

  // 16-bit tier: all 65536 values for representative m, including worst-case bias (m just above 2^15).
  test.each([257, 1000, 3000, 32769, 40000, 65535, 65536])('16-bit tier: m=%i', (m) => {
    for (const order of ['asc', 'desc'] as const) {
      const { counts, consumed } = exhaust(m, 65536, order);
      expect(new Set(counts), `${order}`).toEqual(new Set([Math.floor(65536 / m)]));
      expect(consumed).toBe(65536);
      vi.restoreAllMocks();
    }
  });

  // 32-bit tier cannot be enumerated; check the accept/reject boundary exactly.
  test('32-bit tier: rejects exactly values >= floor(2^32/m)*m', () => {
    const m = 3_000_000_000; // limit = 3_000_000_000, 1_294_967_296 values rejected
    const limit = m;
    const src = mockSource([limit, 2 ** 32 - 1, limit - 1]);
    expect(randomInt(m)).toBe(limit - 1);
    expect(src.consumed()).toBe(3);
  });

  test('32-bit tier: m = 2^32 accepts everything', () => {
    mockSource([0, 2 ** 32 - 1]);
    expect(randomInt(2 ** 32)).toBe(0);
    expect(randomInt(2 ** 32)).toBe(2 ** 32 - 1);
  });

  test('m = 1 returns 0 without consuming randomness', () => {
    const src = mockSource([]);
    expect(randomInt(1)).toBe(0);
    expect(src.consumed()).toBe(0);
  });

  test.each([0, -1, 1.5, NaN, Infinity, 2 ** 32 + 1])('rejects invalid max %s', (m) => {
    expect(() => randomInt(m)).toThrow(RangeError);
  });
});

describe('randomInt: real RNG chi-square', () => {
  // m = 200 over a byte is the classic modulo-bias case (naive `% 200` doubles residues 0..55).
  // alpha = 1e-6 keeps the false-failure rate of a correct implementation negligible in CI.
  const ALPHA = 1e-6;
  const M = 200;
  const N = 400_000;

  test('uniform over [0, 200) at alpha = 1e-6', () => {
    const counts = new Array<number>(M).fill(0);
    for (let i = 0; i < N; i++) bump(counts, randomInt(M));
    const p = chiSquarePValue(uniformChiSquare(counts), M - 1);
    expect(p).toBeGreaterThan(ALPHA);
  });

  test('the test has power: a naive byte % 200 fails at the same alpha', () => {
    const counts = new Array<number>(M).fill(0);
    const buf = new Uint8Array(1);
    for (let i = 0; i < N; i++) {
      crypto.getRandomValues(buf);
      bump(counts, (buf[0] ?? 0) % M);
    }
    const p = chiSquarePValue(uniformChiSquare(counts), M - 1);
    expect(p).toBeLessThan(ALPHA);
  });
});

describe('randomBytes', () => {
  test('returns requested length, including > 65536 bytes', () => {
    expect(randomBytes(0)).toHaveLength(0);
    expect(randomBytes(32)).toHaveLength(32);
    const big = randomBytes(70_000);
    expect(big).toHaveLength(70_000);
    // the tail past the 64 KiB call boundary must be filled too
    expect(big.subarray(65536).some((b) => b !== 0)).toBe(true);
  });

  test.each([-1, 1.5, NaN])('rejects invalid length %s', (n) => {
    expect(() => randomBytes(n)).toThrow(RangeError);
  });
});

describe('pick / shuffle', () => {
  test('pick returns a member and throws on empty', () => {
    const items = ['a', 'b', 'c'];
    for (let i = 0; i < 50; i++) expect(items).toContain(pick(items));
    expect(() => pick([])).toThrow(RangeError);
  });

  test('shuffle returns a permutation and does not mutate input', () => {
    const input = seq(50);
    const copy = [...input];
    const out = shuffle(input);
    expect(input).toEqual(copy);
    expect([...out].sort((a, b) => a - b)).toEqual(copy);
  });

  test('shuffle is Fisher–Yates over randomInt: scripted source gives expected permutation', () => {
    // randomInt(4)->idx, (3), (2): values below 256 - 256%m are accepted directly.
    // m=4: v%4; m=3: v%3; m=2: v%2. Source 3,1,1 => j=3,1,1.
    mockSource([3, 1, 1]);
    // i=3: swap(3,3) ; i=2: j=1 swap(2,1) => [a,c,b,d]; i=1: j=1 no-op
    expect(shuffle(['a', 'b', 'c', 'd'])).toEqual(['a', 'c', 'b', 'd']);
  });
});
