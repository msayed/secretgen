import { describe, expect, it } from 'vitest';
import { AMBIGUOUS, DIGITS, LOWER, SYMBOLS, UPPER, union } from '../../../src/core/charsets';
import { compliantEntropyBits } from '../../../src/core/entropy';
import { generatePassword } from '../../../src/core/generators/passwords';
import { EFF_LARGE_WORDLIST } from '../../../src/core/wordlists/eff-large';
import { getGenerator } from '../../../src/registry';
import { chiSquarePValue, uniformChiSquare } from '../helpers/chisq';
import { expectAllUnique, expectRejected, samples } from '../helpers/generator-contract';

const ALL = union(LOWER, UPPER, DIGITS, SYMBOLS);
const hasAny = (value: string, set: string): boolean => [...set].some((c) => value.includes(c));
const onlyFrom = (value: string, set: string): boolean => [...value].every((c) => set.includes(c));

describe.each([
  ['strong', 16],
  ['fort-knox', 32],
] as const)('%s', (id, length) => {
  const gen = getGenerator(id);

  it('has the expected default length, alphabet and all four classes', () => {
    for (const v of samples(gen)) {
      expect(v).toHaveLength(length);
      expect(onlyFrom(v, ALL)).toBe(true);
      for (const set of [LOWER, UPPER, DIGITS, SYMBOLS]) expect(hasAny(v, set)).toBe(true);
    }
  });

  it('reports exact entropy of the compliant strings', () => {
    const bits = gen.entropyBits(gen.defaults);
    expect(bits).toBeCloseTo(compliantEntropyBits(length, ALL, [LOWER, UPPER, DIGITS, SYMBOLS]), 6);
    expect(bits).toBeLessThan(length * Math.log2(ALL.length));
    expect(bits).toBeGreaterThan(length * Math.log2(ALL.length) - 1);
  });

  it('does not repeat values', () => expectAllUnique(samples(gen)));

  it('honours length bounds', () => {
    expect(gen.generate({ length: 128, destination: 'none' })).toHaveLength(128);
    expectRejected(gen, { length: 129 }, { length: 3 }, { length: 12.5 });
  });
});

describe('custom-password', () => {
  const gen = getGenerator('custom-password');
  const only = { lower: false, upper: false, digits: false, symbols: false, excludeAmbiguous: false, destination: 'none' };

  it('uses only the selected classes and requires each', () => {
    for (const v of samples(gen, { ...only, length: 6, lower: true, digits: true }, 500)) {
      expect(onlyFrom(v, union(LOWER, DIGITS))).toBe(true);
      expect(hasAny(v, LOWER) && hasAny(v, DIGITS)).toBe(true);
    }
  });

  it('allows length equal to the number of required classes, and rejects shorter', () => {
    const all = { length: 4, lower: true, upper: true, digits: true, symbols: true, excludeAmbiguous: false, destination: 'none' };
    for (const v of samples(gen, all, 200)) {
      expect(v).toHaveLength(4);
      for (const set of [LOWER, UPPER, DIGITS, SYMBOLS]) expect(hasAny(v, set)).toBe(true);
    }
    expectRejected(gen, { ...all, length: 3 }, { ...only, length: 8 });
  });

  it('computes entropy from the selected classes', () => {
    expect(gen.entropyBits({ ...only, length: 10, digits: true })).toBeCloseTo(10 * Math.log2(10), 6);
    expect(gen.entropyBits(gen.defaults)).toBeCloseTo(
      compliantEntropyBits(20, union(LOWER, UPPER, DIGITS), [LOWER, UPPER, DIGITS]),
      6,
    );
  });

  it('excludes look-alikes from the pool and from the required classes', () => {
    const p = { length: 12, lower: true, upper: true, digits: true, symbols: true, excludeAmbiguous: true, destination: 'none' };
    for (const v of samples(gen, p, 500)) expect(hasAny(v, AMBIGUOUS)).toBe(false);
    const pool = union(LOWER, UPPER, DIGITS, SYMBOLS).replace(new RegExp(`[${'Il1\\|O0o'}]`, 'g'), '');
    expect(gen.entropyBits(p)).toBeLessThan(12 * Math.log2(pool.length));
  });

  it('is uniform per position (chi-square, p > 0.0001)', () => {
    const p = { ...only, length: 12, lower: true, digits: true };
    const alphabet = union(LOWER, DIGITS);
    const positions = [0, 5, 11];
    const counts = positions.map(() => new Array<number>(alphabet.length).fill(0));
    for (let i = 0; i < 60_000; i++) {
      const v = gen.generate(p);
      positions.forEach((pos, k) => {
        const row = counts[k];
        const idx = alphabet.indexOf(v.charAt(pos));
        if (row) row[idx] = (row[idx] ?? 0) + 1;
      });
    }
    for (const row of counts) {
      expect(chiSquarePValue(uniformChiSquare(row), alphabet.length - 1)).toBeGreaterThan(0.0001);
    }
  });

  it('rejects out-of-range length', () => expectRejected(gen, { length: 0 }, { length: 257 }));
});

describe('generatePassword', () => {
  it('rejects an empty class selection', () => {
    const none = { lower: false, upper: false, digits: false, symbols: false, excludeAmbiguous: false };
    expect(() => generatePassword(8, none)).toThrow(RangeError);
  });
});

describe('no-ambiguous', () => {
  const gen = getGenerator('no-ambiguous');

  it('has no look-alike characters and keeps every class', () => {
    for (const v of samples(gen)) {
      expect(v).toHaveLength(20);
      expect(hasAny(v, AMBIGUOUS)).toBe(false);
      for (const set of [LOWER, UPPER, DIGITS, SYMBOLS]) expect(hasAny(v, set.replace(/[Il1|O0o]/g, ''))).toBe(true);
    }
  });

  it('has lower entropy than the same-length strong password', () => {
    expect(gen.entropyBits({ length: 16, destination: 'none' })).toBeLessThan(getGenerator('strong').entropyBits({ length: 16, destination: 'none' }));
  });

  it('does not repeat values and rejects bad length', () => {
    expectAllUnique(samples(gen));
    expectRejected(gen, { length: 7 }, { length: 129 });
  });
});

describe('pin', () => {
  const gen = getGenerator('pin');

  it('is digits only at every length from 4 to 12', () => {
    for (let length = 4; length <= 12; length++) {
      for (const v of samples(gen, { length }, 200)) expect(v).toMatch(new RegExp(`^[0-9]{${length}}$`));
    }
  });

  it('reports length * log2(10) bits', () => {
    expect(gen.entropyBits(gen.defaults)).toBeCloseTo(6 * Math.log2(10), 6);
    expect(gen.entropyBits({ length: 12 })).toBeCloseTo(12 * Math.log2(10), 6);
  });

  it('can start with zero and covers every digit in the first position', () => {
    const first = new Set(samples(gen, { length: 4 }, 500).map((v) => v.charAt(0)));
    expect(first.size).toBe(10);
  });

  it('rejects out-of-range length', () => expectRejected(gen, { length: 3 }, { length: 13 }));
});

describe('passphrase', () => {
  const gen = getGenerator('passphrase');

  it('bundles the full EFF large wordlist', () => {
    expect(EFF_LARGE_WORDLIST).toHaveLength(7776);
    expect(new Set(EFF_LARGE_WORDLIST).size).toBe(7776);
    for (const w of EFF_LARGE_WORDLIST) expect(w).toMatch(/^[a-z]+(-[a-z]+)?$/);
  });

  it('joins the requested number of list words with the separator', () => {
    for (const v of samples(gen, { words: 4, separator: 'space', wordCase: 'lower', destination: 'none' }, 500)) {
      const words = v.split(' ');
      expect(words).toHaveLength(4);
      for (const w of words) expect(EFF_LARGE_WORDLIST).toContain(w);
    }
  });

  it('applies separator and case options', () => {
    expect(gen.generate({ words: 5, separator: 'none', wordCase: 'upper', destination: 'none' })).toMatch(/^[A-Z-]+$/);
    expect(gen.generate({ words: 5, separator: 'dot', wordCase: 'lower', destination: 'none' }).split('.')).toHaveLength(5);
    expect(gen.generate({ words: 5, separator: 'underscore', wordCase: 'capitalize', destination: 'none' })).toMatch(/^[A-Z]/);
    for (const v of samples(gen, { words: 4, separator: 'space', wordCase: 'capitalize', destination: 'none' }, 100)) {
      for (const w of v.split(' ')) expect(w).toMatch(/^[A-Z]/);
    }
  });

  it('reports words * log2(pool size) bits; case never matters', () => {
    expect(gen.entropyBits(gen.defaults)).toBeCloseTo(6 * Math.log2(7772), 6); // hyphen drops 4 words
    expect(gen.entropyBits({ words: 6, separator: 'hyphen', wordCase: 'upper', destination: 'none' })).toBeCloseTo(6 * Math.log2(7772), 6);
    expect(gen.entropyBits({ words: 4, separator: 'none', wordCase: 'upper', destination: 'none' })).toBeCloseTo(4 * Math.log2(7776), 6);
    expect(gen.entropyBits({ words: 8, separator: 'dot', wordCase: 'lower', destination: 'none' })).toBeCloseTo(8 * Math.log2(7776), 6);
  });

  it('never picks a word containing the hyphen separator, so splitting is unambiguous', () => {
    const hyphenated = EFF_LARGE_WORDLIST.filter((w) => w.includes('-'));
    expect(hyphenated).toEqual(['drop-down', 'felt-tip', 't-shirt', 'yo-yo']);
    for (const v of samples(gen, { words: 8, separator: 'hyphen', wordCase: 'lower', destination: 'none' }, 3_000)) {
      expect(v).toMatch(/^[a-z]+(-[a-z]+){7}$/);
    }
    // Other separators keep the full list.
    const joined = samples(gen, { words: 8, separator: 'space', wordCase: 'lower', destination: 'none' }, 3_000).join(' ');
    expect(joined).toMatch(/drop-down|felt-tip|t-shirt|yo-yo/);
  });

  it('does not repeat values', () => expectAllUnique(samples(gen)));

  it('picks every word uniformly (first position, chi-square, p > 0.0001)', () => {
    const counts = new Array<number>(EFF_LARGE_WORDLIST.length).fill(0);
    const index = new Map(EFF_LARGE_WORDLIST.map((w, i) => [w, i] as const));
    for (let i = 0; i < 200_000; i++) {
      const first = gen.generate({ words: 4, separator: 'space', wordCase: 'lower', destination: 'none' }).split(' ')[0] ?? '';
      const at = index.get(first);
      if (at === undefined) throw new Error('word not in list');
      counts[at] = (counts[at] ?? 0) + 1;
    }
    expect(chiSquarePValue(uniformChiSquare(counts), counts.length - 1)).toBeGreaterThan(0.0001);
  });

  it('rejects bad params', () =>
    expectRejected(gen, { words: 3 }, { words: 9 }, { separator: 'comma' }, { wordCase: 'title' }));
});

describe('memorable', () => {
  const gen = getGenerator('memorable');

  it('matches the pronounceable pattern', () => {
    for (const v of samples(gen)) {
      expect(v).toMatch(/^([bdfghjklmnprstvz][aeiou]){2}(-([bdfghjklmnprstvz][aeiou]){2}){4}-[0-9]{2}$/);
    }
  });

  it('handles odd syllable counts and no digits', () => {
    for (const v of samples(gen, { syllables: 5, digits: 0 }, 200)) {
      expect(v).toMatch(/^([bdfghjklmnprstvz][aeiou]){2}-([bdfghjklmnprstvz][aeiou]){2}-[bdfghjklmnprstvz][aeiou]$/);
    }
  });

  it('reports syllables * log2(80) + digits * log2(10) bits', () => {
    expect(gen.entropyBits(gen.defaults)).toBeCloseTo(10 * Math.log2(80) + 2 * Math.log2(10), 6);
    expect(gen.entropyBits({ syllables: 4, digits: 0 })).toBeCloseTo(4 * Math.log2(80), 6);
  });

  it('does not repeat values and rejects bad params', () => {
    expectAllUnique(samples(gen));
    expectRejected(gen, { syllables: 3 }, { syllables: 21 }, { digits: -1 }, { digits: 7 });
  });
});
