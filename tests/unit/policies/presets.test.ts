import { describe, expect, it } from 'vitest';
import { CONTEXT_IDS, allowed, restrict } from '../../../src/core/contexts';
import type { ContextId } from '../../../src/core/contexts';
import { log2BigInt } from '../../../src/core/entropy';
import { count } from '../../../src/core/policies/engine';
import type { Spec } from '../../../src/core/policies/engine';
import { policySpecs } from '../../../src/core/policies';
import { serializeParams } from '../../../src/core/params';
import type { Params } from '../../../src/core/generator';
import { getGenerator } from '../../../src/registry';
import { adCheck, customCheck, entraCheck, oracle12cCheck, oracleCheck, sqlCheck } from './validator';
import type { Check, CustomRules } from './validator';

const SAMPLES = 10_000;

// Names that overlap the generated alphabet heavily, so the "does not contain" rules really bite.
const PRESETS: [string, Check, Record<string, string>][] = [
  ['policy-ad', adCheck, { username: 'ab1', displayName: 'Erin M. Hagens-Ab_xy#Q9z' }],
  ['policy-entra', entraCheck, { names: 'Jo$e Ad@m 0l1v Contoso' }],
  ['policy-sqlserver', sqlCheck, { login: 'ab' }],
  ['policy-oracle', oracleCheck, {}],
  ['policy-oracle-12c', oracle12cCheck, { username: 'Ab1', database: 'x9' }],
];

describe.each(PRESETS)('%s', (id, check, names) => {
  const gen = getGenerator(id);

  it(`${SAMPLES} samples pass the independent validator`, () => {
    const p = { ...gen.defaults };
    for (let i = 0; i < SAMPLES; i++) {
      const v = gen.generate(p, names);
      const errors = check(v, names);
      if (errors.length) throw new Error(`${JSON.stringify(v)} breaks ${errors.join(', ')}`);
    }
  });

  it('every checklist row passes for generated values, and name rules are unchecked without names', () => {
    const p = { ...gen.defaults };
    const values = Array.from({ length: 20 }, () => gen.generate(p, names));
    expect(gen.rules?.(values, p, names).every((r) => r.state === 'pass')).toBe(true);
    const bare = gen.rules?.(values, p, {}) ?? [];
    expect(bare.filter((r) => r.state === 'unchecked').length).toBe(gen.localInputs?.length ?? 0);
  });

  it('flags a value that breaks a rule', () => {
    const p = { ...gen.defaults };
    // Starts with a digit and holds two groups only: breaks every preset.
    const rows = gen.rules?.(['1aaaaaaa'], p, names) ?? [];
    expect(rows.some((r) => r.state === 'fail')).toBe(true);
  });

  it.each(CONTEXT_IDS.map((c) => [c] as [ContextId]))('composes with destination %s', (destination) => {
    const p = { ...gen.defaults, destination };
    let spec: Spec;
    try {
      spec = policySpecs[id]?.(p, names) as Spec;
    } catch (e) {
      // A destination may leave too few classes for the policy; then the generator refuses too.
      expect(e).toBeInstanceOf(RangeError);
      expect(() => gen.generate(p, names)).toThrow(RangeError);
      return;
    }
    const { first } = restrict(spec.alphabet, destination);
    for (let i = 0; i < 1_000; i++) {
      const v = gen.generate(p, names);
      expect(check(v, names)).toEqual([]);
      expect(allowed(v, destination)).toBe(v);
      expect(first.includes(v.charAt(0))).toBe(true);
    }
  });

  it('keeps names out of the URL hash', () => {
    const hash = serializeParams(gen.params, { ...gen.defaults, length: 20 } as Params, gen.defaults);
    for (const n of Object.values(names)) expect(hash).not.toContain(encodeURIComponent(n));
    for (const input of gen.localInputs ?? []) expect(Object.keys(gen.params)).not.toContain(input.id);
  });
});

describe('policy-custom', () => {
  const gen = getGenerator('policy-custom');
  const CASES: [string, Partial<CustomRules> & { length?: number }][] = [
    ['defaults', {}],
    ['no symbols, forbidden look-alikes, run 1, starts upper', { symbols: false, forbidden: '0OIl1', maxRun: 1, startsWith: 'upper', length: 24 }],
    ['digits only, run 2, starts with a digit', { lower: false, upper: false, symbols: false, maxRun: 2, startsWith: 'digit', length: 12, minLength: 8 }],
    ['symbols forbidden in part, starts with a symbol', { forbidden: '"\'`\\', startsWith: 'symbol', length: 40 }],
  ];

  it.each(CASES)(`%s: ${SAMPLES} samples pass the independent validator`, (_name, over) => {
    const p = { ...gen.defaults, ...over };
    const rules = p as unknown as CustomRules;
    for (let i = 0; i < SAMPLES; i++) {
      const v = gen.generate(p);
      const errors = customCheck(v, rules);
      if (errors.length) throw new Error(`${JSON.stringify(v)} breaks ${errors.join(', ')}`);
    }
  });

  it('refuses a length outside its own range and a class emptied by forbidden characters', () => {
    expect(() => gen.generate({ ...gen.defaults, length: 8 })).toThrow(RangeError);
    expect(() => gen.generate({ ...gen.defaults, lower: true, upper: false, digits: false, symbols: false, forbidden: 'abcdefghijklmnopqrstuvwxyz' })).toThrow(RangeError);
  });
});

// ------------------------------------------------------------------------------- exact entropy

/**
 * At least `m` of the classes, first character restricted: inclusion–exclusion over which classes appear,
 * written without the engine. f(T) counts strings using only classes in T; exact(T) = Σ_{U⊆T} (−1)^{|T|−|U|} f(U).
 */
function atLeast(length: number, classes: string[], first: string, m: number): bigint {
  const k = classes.length;
  const f = (mask: number): bigint => {
    const chars = classes.filter((_, i) => mask & (1 << i)).join('');
    const lead = [...first].filter((c) => chars.includes(c)).length;
    return BigInt(lead) * BigInt(chars.length) ** BigInt(length - 1);
  };
  const bits = (x: number): number => x.toString(2).replaceAll('0', '').length;
  let total = 0n;
  for (let t = 0; t < 1 << k; t++) {
    if (bits(t) < m) continue;
    for (let u = t; ; u = (u - 1) & t) {
      total += ((bits(t) - bits(u)) % 2 ? -1n : 1n) * f(u);
      if (u === 0) break;
    }
  }
  return total;
}

/** Brute force walks millions of strings; CI runners are slower than a laptop. Explicit, not the global default. */
const ENUMERATION_TIMEOUT = 30_000;

/** Every string of `length` over the spec's alphabet, checked one by one. */
function enumerate(length: number, spec: Spec): bigint {
  const a = [...spec.alphabet];
  const idx = new Array<number>(length).fill(0);
  // Compiled once: building it per string made this the slowest test in the suite.
  const run = Number.isFinite(spec.maxRun) ? new RegExp(`(.)\\1{${spec.maxRun}}`, 's') : null;
  let n = 0n;
  for (;;) {
    const chars = idx.map((i) => a[i] ?? '');
    const s = chars.join('');
    const lower = chars.map(spec.fold).join('');
    if (
      spec.first.includes(s.charAt(0)) &&
      spec.classes.filter((cls) => chars.some((c) => cls.includes(c))).length >= spec.minClasses &&
      !spec.tokens.some((t) => lower.includes(t.text)) &&
      !(run && run.test(s))
    ) {
      n++;
    }
    let j = 0;
    while (j < length && (idx[j] = (idx[j] ?? 0) + 1) === a.length) idx[j++] = 0;
    if (j === length) return n;
  }
}

describe('entropy is exact', () => {
  const lengths = [8, 9, 16, 30];
  // SQL Server and 12c always forbid some words (sa, oracle…): inclusion–exclusion counts the spec without them,
  // and the words can only lower the count. Their exact count with words is checked by enumeration below.
  it.each(['policy-ad', 'policy-entra', 'policy-sqlserver', 'policy-oracle-12c'])('%s without names matches inclusion–exclusion', (id) => {
    const gen = getGenerator(id);
    for (const destination of ['none', 'shell', 'csv', 'url'] as ContextId[]) {
      const spec = (() => {
        try {
          return policySpecs[id]?.({ ...gen.defaults, destination }) as Spec;
        } catch {
          return null;
        }
      })();
      if (!spec) continue;
      for (const L of lengths) {
        const expected = atLeast(L, [...spec.classes], spec.first, spec.minClasses);
        expect(count(L, { ...spec, tokens: [] })).toBe(expected);
        const bits = gen.entropyBits({ ...gen.defaults, destination, length: L });
        if (spec.tokens.length === 0) expect(bits).toBeCloseTo(log2BigInt(expected), 9);
        else expect(count(L, spec) < expected).toBe(true);
      }
    }
  });

  it('policy-oracle is |first| · |alphabet|^(L−1)', () => {
    const gen = getGenerator('policy-oracle');
    for (const L of lengths) expect(gen.entropyBits({ ...gen.defaults, length: L })).toBeCloseTo(Math.log2(52) + (L - 1) * Math.log2(65), 9);
  });

  // Brute force over every string at a short length, through the real preset specs and names.
  const SHORT: [string, Record<string, string>, Params][] = [
    ['policy-ad', { username: 'ab1', displayName: 'x-Q9z' }, {}],
    ['policy-sqlserver', { login: 'A1' }, { destination: 'url' }],
    ['policy-sqlserver', {}, {}],
    ['policy-oracle-12c', { username: 'b#2', database: 'x9' }, {}],
    ['policy-custom', {}, { symbols: false, maxRun: 1, startsWith: 'upper' }],
  ];
  it.each(SHORT)('%s at length 3 matches enumeration', (id, names, over) => {
    const gen = getGenerator(id);
    const spec = policySpecs[id]?.({ ...gen.defaults, ...over }, names) as Spec;
    expect(count(3, spec)).toBe(enumerate(3, spec));
  }, ENUMERATION_TIMEOUT);

  it('policy-entra name rules match enumeration at length 4 over a narrow destination', () => {
    const gen = getGenerator('policy-entra');
    // url keeps lower, upper, digits and - . _ ~ : 66 characters, 19 million strings.
    const spec = policySpecs['policy-entra']?.({ ...gen.defaults, destination: 'url' }, { names: 'J0hn s@ra' }) as Spec;
    const reduced = { ...spec, alphabet: 'aAjJohnl01sS-', first: 'aAjJohnl01sS-', classes: spec.classes.map((c) => [...c].filter((x) => 'aAjJohnl01sS-'.includes(x)).join('')) };
    expect(count(4, reduced)).toBe(enumerate(4, reduced));
    expect(count(6, reduced)).toBe(enumerate(6, reduced));
  }, ENUMERATION_TIMEOUT);

  it('policy-oracle-12c word and reversed-name rules match enumeration at length 6', () => {
    const gen = getGenerator('policy-oracle-12c');
    const spec = policySpecs['policy-oracle-12c']?.(gen.defaults, { username: 'Ra1', database: 'eL' }) as Spec;
    const keep = 'oracleOR1a!';
    const reduced = { ...spec, alphabet: keep, first: keep, classes: spec.classes.map((c) => [...c].filter((x) => keep.includes(x)).join('')) };
    expect(count(6, reduced)).toBe(enumerate(6, reduced));
  }, ENUMERATION_TIMEOUT);

  it('names lower the entropy only slightly at real lengths', () => {
    const gen = getGenerator('policy-ad');
    const bare = gen.entropyBits(gen.defaults);
    const named = gen.entropyBits(gen.defaults, { username: 'abc', displayName: 'Erin M. Hagens' });
    expect(named).toBeLessThan(bare);
    expect(bare - named).toBeLessThan(0.01);
  });
});
