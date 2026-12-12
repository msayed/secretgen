import { describe, expect, it } from 'vitest';
import { DIGITS, LOWER, SYMBOLS, UPPER, union } from '../../../src/core/charsets';
import { CONTEXT_IDS, allowed, restrict } from '../../../src/core/contexts';
import type { ContextId } from '../../../src/core/contexts';
import { compliantCount, compliantEntropyBits, leadingEntropyBits } from '../../../src/core/entropy';
import { parseParams, serializeParams } from '../../../src/core/params';
import { generatePassword, passwordEntropyBits } from '../../../src/core/generators/passwords';
import { getGenerator } from '../../../src/registry';
import { ARG1, bash, hasBash, hasPwsh, pwsh } from '../helpers/shells';

/** docs/PLAN.md §5 table. `url` is the complement of the RFC 3986 unreserved set, checked separately. */
const FORBIDDEN: Record<Exclude<ContextId, 'none' | 'url' | 'csv'>, string> = {
  'connection-string': ';=\'"{}',
  xml: '&<>"\'',
  json: '"\\',
  shell: '$`"\'\\! ;&|*?<>()#~{}[]@,',
  env: '#"\'$ \\',
};
const UNRESERVED = /^[A-Za-z0-9\-._~]*$/;
const CSV_LEADING = '=+-@';
const SAMPLES = 10_000;

/** Runs `body` SAMPLES times. Fails if the count is not a positive integer or the loop ran short, so a property test can never pass vacuously. */
function forEachSample(body: () => void): void {
  expect(Number.isSafeInteger(SAMPLES) && SAMPLES > 0, `SAMPLES is ${SAMPLES}`).toBe(true);
  let ran = 0;
  for (let i = 0; i < SAMPLES; i++) {
    body();
    ran++;
  }
  expect(ran).toBe(SAMPLES);
}

/** Whether `value` obeys `context`, by an independent statement of the PLAN table. */
function obeys(context: ContextId, value: string): boolean {
  if (context === 'none') return true;
  if (context === 'url') return UNRESERVED.test(value);
  if (context === 'csv') return !CSV_LEADING.includes(value.charAt(0));
  if (context === 'shell' && value.startsWith('-')) return false;
  return ![...FORBIDDEN[context]].some((c) => value.includes(c));
}

const ALL_CLASSES = { lower: true, upper: true, digits: true, symbols: true, excludeAmbiguous: false };

/** Every generator with a Destination parameter, with params that exercise the widest alphabet. */
const GENERATORS = [
  ['strong', {}],
  ['fort-knox', {}],
  ['custom-password', { symbols: true, length: 24 }],
  ['no-ambiguous', {}],
  ['wifi-password', { charset: 'printable' }],
  ['nanoid', { size: 40 }],
  ['passphrase', { words: 4 }],
] as const;

describe.each(CONTEXT_IDS)('context %s', (context) => {
  // The count goes in the title directly: printf-style %i would format the params object and print NaN.
  it.each(GENERATORS)(`%s: ${SAMPLES} samples never break the rule`, (id, extra) => {
    const gen = getGenerator(id);
    const params = { ...gen.defaults, ...extra, destination: context };
    forEachSample(() => {
      const v = gen.generate(params);
      if (!obeys(context, v)) throw new Error(`${id} in ${context} produced ${JSON.stringify(v)}`);
    });
  });
});

describe('contexts leave out exactly what the PLAN table lists', () => {
  const printable = union(UPPER, LOWER, DIGITS, SYMBOLS, ' ');
  it.each(Object.entries(FORBIDDEN))('%s', (context, forbidden) => {
    const { alphabet } = restrict(printable, context as ContextId);
    expect([...printable].filter((c) => !alphabet.includes(c)).sort()).toEqual([...forbidden].sort());
  });

  it('url keeps only the RFC 3986 unreserved characters', () => {
    expect(restrict(printable, 'url').alphabet).toBe(union(UPPER, LOWER, DIGITS) + '-._~'.split('').filter((c) => printable.includes(c)).join(''));
  });

  it('csv keeps every character but forbids = + - @ in first position only', () => {
    const r = restrict(printable, 'csv');
    expect(r.alphabet).toBe(printable);
    expect([...printable].filter((c) => !r.first.includes(c)).sort()).toEqual([...CSV_LEADING].sort());
  });

  it('shell also forbids a leading - (an option to most programs), but allows it elsewhere', () => {
    const r = restrict(printable, 'shell');
    expect(r.alphabet).toContain('-');
    expect(r.first).not.toContain('-');
    expect(r.first).toBe(r.alphabet.replace('-', ''));
  });

  it('none changes nothing', () => expect(restrict(printable, 'none')).toEqual({ alphabet: printable, first: printable }));

  it('refuses to restrict a set to nothing', () => {
    expect(() => restrict('"\\', 'json')).toThrow(RangeError);
    expect(() => restrict('=+-@', 'csv')).toThrow(RangeError);
    expect(allowed('"\\', 'json')).toBe('');
  });
});

describe('entropy is recalculated on the reduced alphabet', () => {
  it.each(CONTEXT_IDS)('strong in %s equals the compliant-string count over the restricted classes', (context) => {
    const classes = [LOWER, UPPER, DIGITS, SYMBOLS].map((s) => restrict(s, context).alphabet);
    const { alphabet, first } = restrict(union(...classes), context);
    const expected = compliantEntropyBits(16, alphabet, classes, first);
    expect(passwordEntropyBits(16, ALL_CLASSES, context)).toBeCloseTo(expected, 9);
    expect(getGenerator('strong').entropyBits({ length: 16, destination: context })).toBeCloseTo(expected, 9);
  });

  it('is lower in every restricting context than with no restriction, and the same for none', () => {
    const base = passwordEntropyBits(16, ALL_CLASSES, 'none');
    for (const context of CONTEXT_IDS) {
      const bits = passwordEntropyBits(16, ALL_CLASSES, context);
      if (context === 'none') expect(bits).toBe(base);
      else expect(bits, context).toBeLessThan(base);
    }
  });

  it('shell and url shrink the symbol class to what is left of it', () => {
    expect(restrict(SYMBOLS, 'shell').alphabet).toBe('%+-./:=^_');
    expect(restrict(SYMBOLS, 'url').alphabet).toBe('-._~');
  });
});

describe('CSV entropy is exact when the first character is restricted', () => {
  /** Counts by enumeration: first character not in `leading`, every required set present. */
  function brute(length: number, alphabet: string, required: readonly string[], leading: string): bigint {
    let n = 0n;
    const total = alphabet.length ** length;
    for (let x = 0; x < total; x++) {
      let rest = x;
      let s = '';
      for (let i = 0; i < length; i++) {
        s += alphabet[rest % alphabet.length];
        rest = Math.floor(rest / alphabet.length);
      }
      if (leading.includes(s.charAt(0))) continue;
      if (required.every((r) => [...r].some((c) => s.includes(c)))) n++;
    }
    return n;
  }

  it.each([
    [3, 'ab=+', ['ab', '=+'], '=+'],
    [4, 'abc1=-', ['abc', '1', '=-'], '=-'],
    [3, 'a1+@', ['a', '1', '+@'], '+@'],
    [2, 'ab', [], 'a'],
  ] as const)('compliantCount matches enumeration: L=%i alphabet=%s required=%j', (length, alphabet, required, leading) => {
    const first = [...alphabet].filter((c) => !leading.includes(c)).join('');
    expect(compliantCount(length, alphabet, required, first)).toBe(brute(length, alphabet, required, leading));
  });

  it('custom-password with csv: 2^bits is the exact count of compliant strings', () => {
    // 26 lowercase + 32 symbols, length 3, both classes required: 58^3 strings, small enough to enumerate.
    const alphabet = union(LOWER, SYMBOLS);
    const exact = brute(3, alphabet, [LOWER, SYMBOLS], CSV_LEADING);
    const bits = getGenerator('custom-password').entropyBits({
      length: 3, lower: true, upper: false, digits: false, symbols: true, excludeAmbiguous: false, destination: 'csv',
    });
    expect(bits).toBeCloseTo(Math.log2(Number(exact)), 9);
    // The restriction costs something: more than log2 of the unrestricted count, and less than the full one.
    expect(exact).toBeLessThan(brute(3, alphabet, [LOWER, SYMBOLS], ''));
  });

  it('leadingEntropyBits is log2(first) + (L-1)·log2(alphabet)', () => {
    expect(leadingEntropyBits(10, union(LOWER, DIGITS, '+'), union(LOWER, DIGITS))).toBeCloseTo(Math.log2(36) + 9 * Math.log2(37), 12);
  });

  it('generated values that start with = + - @ are never produced, even though the symbols class includes them', () => {
    let sawInside = false;
    forEachSample(() => {
      const v = generatePassword(12, { ...ALL_CLASSES, lower: false, upper: false, digits: false }, 'csv');
      expect(CSV_LEADING.includes(v.charAt(0))).toBe(false);
      if ([...v.slice(1)].some((c) => CSV_LEADING.includes(c))) sawInside = true;
    });
    expect(sawInside).toBe(true);
  });
});

// Not listed: encodings of random bytes (Base64, Base64url, JWT secrets). Their alphabet is the format, so a
// destination cannot narrow it, and Base64url can start with '-'. CSV protection for those belongs to the export.
describe('generators that take no Destination are safe in every context', () => {
  it.each([
    ['pin', {}],
    ['memorable', {}],
    ['api-key', {}],
    ['hex', {}],
    ['uuid-v4', {}],
  ] as const)('%s', (id, extra) => {
    const gen = getGenerator(id);
    expect(Object.keys(gen.params)).not.toContain('destination');
    for (let i = 0; i < 2_000; i++) {
      const v = gen.generate({ ...gen.defaults, ...extra });
      for (const context of CONTEXT_IDS) expect(obeys(context, v), `${id} ${v} in ${context}`).toBe(true);
    }
  });
});

describe('destination in the URL hash', () => {
  const gen = getGenerator('strong');
  it('is written only when it differs from the default, and parsed back', () => {
    expect(serializeParams(gen.params, gen.defaults, gen.defaults)).toBe('');
    const p = { ...gen.defaults, destination: 'shell' };
    expect(serializeParams(gen.params, p, gen.defaults)).toBe('destination=shell');
    expect(parseParams(gen.params, gen.defaults, '#destination=shell')).toEqual(p);
  });

  it('ignores an unknown destination', () => {
    expect(parseParams(gen.params, gen.defaults, '#destination=nope')).toEqual(gen.defaults);
  });
});

describe('a separator the destination forbids is rejected, not rewritten', () => {
  it.each(['shell', 'env'] as const)('passphrase with a space separator in %s', (destination) => {
    const gen = getGenerator('passphrase');
    const p = { ...gen.defaults, separator: 'space', destination };
    expect(() => gen.generate(p)).toThrow(RangeError);
    expect(() => gen.entropyBits(p)).toThrow(RangeError);
  });
  it('passphrase keeps its entropy in a destination that allows the separator', () => {
    const gen = getGenerator('passphrase');
    expect(gen.entropyBits({ ...gen.defaults, destination: 'shell' })).toBe(gen.entropyBits(gen.defaults));
  });
});

// "Safe even unquoted" is a claim about real shells, so it is checked against them.
describe('shell destination: values pass through an unquoted command line unchanged', () => {
  const gens = [
    ['strong', {}],
    ['custom-password', { symbols: true, length: 40 }],
    ['wifi-password', { charset: 'printable', length: 30 }],
    ['nanoid', { size: 30 }],
  ] as const;
  // Every remaining symbol at the start, middle and end of a word, so the check does not depend on luck.
  const edges = [...'%+-./:=^_'].flatMap((c) => [`a${c}b`, `${c}ab`, `ab${c}`, `a-b:c${c}`]).filter((v) => obeys('shell', v));
  const values = [
    ...edges,
    ...gens.flatMap(([id, extra]) => {
      const gen = getGenerator(id);
      return Array.from({ length: 20 }, () => gen.generate({ ...gen.defaults, ...extra, destination: 'shell' }));
    }),
  ];

  it('are produced by the generators (sanity)', () => expect(values.some((v) => /[%+^=]/.test(v))).toBe(true));

  it.skipIf(!hasBash)('bash', { timeout: 120_000 }, () => {
    expect(bash(values.map((v) => `${ARG1} ${v}`).join('\n')).split('\n').slice(0, -1)).toEqual(values);
  });

  it.skipIf(!hasPwsh)('PowerShell', { timeout: 120_000 }, () => {
    // '--' ends node's own options; PowerShell passes the unquoted word to the program as one argument.
    expect(pwsh(values.map((v) => `${ARG1} ${v}`).join('\n')).split(/\r?\n/).slice(0, -1)).toEqual(values);
  });
});
