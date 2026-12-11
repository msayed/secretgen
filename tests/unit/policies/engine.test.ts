import { describe, expect, it } from 'vitest';
import { compliantCount } from '../../../src/core/entropy';
import { count, generate, lowerFold, satisfies } from '../../../src/core/policies/engine';
import type { Spec } from '../../../src/core/policies/engine';

/** Counts by listing every string: written without the engine's dynamic program. */
function brute(length: number, spec: Spec): bigint {
  const a = [...spec.alphabet];
  let n = 0n;
  const total = a.length ** length;
  for (let x = 0; x < total; x++) {
    let rest = x;
    let s = '';
    for (let i = 0; i < length; i++) {
      s += a[rest % a.length];
      rest = Math.floor(rest / a.length);
    }
    if (!spec.first.includes(s.charAt(0))) continue;
    if (spec.classes.filter((cls) => [...s].some((c) => cls.includes(c))).length < spec.minClasses) continue;
    const folded = [...s].map(spec.fold).join('');
    if (spec.tokens.some((t) => folded.includes(t.text))) continue;
    if (new RegExp(`(.)\\1{${spec.maxRun}}`).test(s) && Number.isFinite(spec.maxRun)) continue;
    n++;
  }
  return n;
}

const base = (over: Partial<Spec>): Spec => ({
  alphabet: 'aAb1!',
  first: 'aAb1!',
  classes: ['ab', 'A', '1', '!'],
  minClasses: 0,
  tokens: [],
  fold: lowerFold,
  maxRun: Infinity,
  ...over,
});
const tok = (...texts: string[]) => texts.map((text) => ({ text, rule: 'name' }));

const CASES: [string, number, Spec][] = [
  ['no rules', 4, base({})],
  ['3 of 4 classes', 5, base({ minClasses: 3 })],
  ['all classes', 5, base({ minClasses: 4 })],
  ['first restricted', 5, base({ first: 'aAb', minClasses: 2 })],
  ['one token, case-insensitive', 6, base({ tokens: tok('ab') })],
  ['overlapping tokens + classes', 6, base({ tokens: tok('aa', 'ab', 'ba'), minClasses: 3 })],
  ['token longer than value', 3, base({ tokens: tok('aaaa') })],
  ['token suffix of another', 6, base({ tokens: tok('bab', 'ab1'), minClasses: 2, first: 'ab1' })],
  ['token with an impossible character', 5, base({ tokens: tok('az', 'a') })],
  ['run limit 1', 5, base({ maxRun: 1 })],
  ['run limit 2 + classes', 6, base({ maxRun: 2, minClasses: 3 })],
  ['run limit 2 + first + all classes', 6, base({ maxRun: 2, minClasses: 4, first: 'A1' })],
  ['characters in no class', 5, base({ classes: ['a', '1'], minClasses: 2, maxRun: 2 })],
  ['leet fold', 6, base({ alphabet: 'aA@s$o0', first: 'aA@s$o0', classes: ['as', 'A', '@$', '0'], fold: (c) => ({ '@': 'a', $: 's', '0': 'o' })[c] ?? c.toLowerCase(), tokens: tok('sao'), minClasses: 2 })],
];

describe('count matches enumeration', () => {
  it.each(CASES)('%s (L=%i)', (_name, length, spec) => expect(count(length, spec)).toBe(brute(length, spec)));

  it('equals the inclusion–exclusion count when every class is required and nothing else applies', () => {
    const spec = base({ minClasses: 4 });
    for (let L = 1; L <= 8; L++) expect(count(L, spec)).toBe(compliantCount(L, spec.alphabet, spec.classes));
  });

  it('is zero when no string can comply, and generate then throws', () => {
    expect(count(2, base({ minClasses: 3 }))).toBe(0n);
    expect(() => generate(2, base({ minClasses: 3 }))).toThrow(RangeError);
  });

  it('refuses a policy that rejects almost every draw instead of looping', () => {
    const digits = base({ alphabet: '0123456789', first: '0123456789', classes: ['0123456789'], maxRun: 1 });
    expect(count(256, digits) > 0n).toBe(true);
    expect(() => generate(256, digits)).toThrow(/too many/);
    expect(generate(20, digits)).toMatch(/^\d{20}$/); // (9/10)^19 ≈ 0.14: fine
  });
});

describe('generate', () => {
  it.each(CASES)('%s: every sample satisfies the spec', (_name, length, spec) => {
    if (count(length, spec) === 0n) return;
    for (let i = 0; i < 2_000; i++) expect(satisfies(generate(length, spec), spec)).toBe(true);
  });

  it('is uniform over the compliant strings (chi-square on a small spec)', () => {
    const spec = base({ alphabet: 'aA1', first: 'aA1', classes: ['a', 'A', '1'], minClasses: 2, tokens: tok('a1') });
    const n = Number(count(3, spec));
    const seen = new Map<string, number>();
    const draws = 40_000;
    for (let i = 0; i < draws; i++) {
      const v = generate(3, spec);
      seen.set(v, (seen.get(v) ?? 0) + 1);
    }
    expect(seen.size).toBe(n);
    const expected = draws / n;
    const chi = [...seen.values()].reduce((s, o) => s + (o - expected) ** 2 / expected, 0);
    // Upper 0.1% point of chi-square is well under 3·dof for these sizes.
    expect(chi).toBeLessThan(3 * (n - 1));
  });
});
