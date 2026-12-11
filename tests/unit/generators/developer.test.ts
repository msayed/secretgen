import { describe, expect, it } from 'vitest';
import { fromBase32, fromBase64, fromBase64Url } from '../../../src/core/encoding';
import { ulid, uuidV4, uuidV7 } from '../../../src/core/generators/developer';
import { getGenerator } from '../../../src/registry';
import { chiSquarePValue, uniformChiSquare } from '../helpers/chisq';
import { expectAllUnique, expectRejected, samples } from '../helpers/generator-contract';

const P_MIN = 0.0001;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const MAX_MS = 2 ** 48 - 1;

/** Chi-square p-value that `values` are uniform over `alphabet`. */
function uniformityP(values: Iterable<string>, alphabet: string): number {
  const counts = new Array<number>(alphabet.length).fill(0);
  for (const ch of values) {
    const i = alphabet.indexOf(ch);
    if (i < 0) throw new Error(`unexpected character ${ch}`);
    counts[i] = (counts[i] ?? 0) + 1;
  }
  return chiSquarePValue(uniformChiSquare(counts), alphabet.length - 1);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-([0-9a-f])[0-9a-f]{3}-([0-9a-f])[0-9a-f]{3}-[0-9a-f]{12}$/;

describe('uuid-v4', () => {
  const gen = getGenerator('uuid-v4');

  it('has version 4 and variant 10xx', () => {
    for (const v of samples(gen)) {
      const m = UUID.exec(v);
      expect(m, v).not.toBeNull();
      expect(m?.[1]).toBe('4');
      expect(m?.[2]).toMatch(/[89ab]/);
    }
  });

  it('reports 122 bits, does not repeat, and is uniform in the random nibbles', () => {
    expect(gen.entropyBits(gen.defaults)).toBe(122);
    const values = samples(gen, gen.defaults, 20_000);
    expectAllUnique(values);
    expect(uniformityP(values.map((v) => v.charAt(0)), '0123456789abcdef')).toBeGreaterThan(P_MIN);
    expect(uniformityP(values.map((v) => v.charAt(19)), '89ab')).toBeGreaterThan(P_MIN);
    expect(uniformityP(values.map((v) => v.charAt(35)), '0123456789abcdef')).toBeGreaterThan(P_MIN);
  });

  it('uuidV4() matches the generator format', () => expect(uuidV4()).toMatch(UUID));
});

describe('uuid-v7', () => {
  const gen = getGenerator('uuid-v7');

  it('has version 7, variant 10xx and a current timestamp', () => {
    const before = Date.now();
    const values = samples(gen);
    const after = Date.now();
    for (const v of values) {
      const m = UUID.exec(v);
      expect(m, v).not.toBeNull();
      expect(m?.[1]).toBe('7');
      expect(m?.[2]).toMatch(/[89ab]/);
      const ms = parseInt(v.replace(/-/g, '').slice(0, 12), 16);
      expect(ms).toBeGreaterThanOrEqual(before);
      expect(ms).toBeLessThanOrEqual(after);
    }
  });

  it('puts the 48-bit big-endian millisecond timestamp first', () => {
    const ms = 1_700_000_000_000;
    const hex = ms.toString(16).padStart(12, '0');
    const v = uuidV7(ms);
    expect(v.slice(0, 8) + v.slice(9, 13)).toBe(hex);
    expect(uuidV7(0).slice(0, 13)).toBe('00000000-0000');
    expect(uuidV7(MAX_MS).slice(0, 13)).toBe('ffffffff-ffff');
  });

  it('sorts by time across milliseconds', () => {
    const times = [0, 1, 255, 256, 65_535, 65_536, 2 ** 32 - 1, 2 ** 32, 1_700_000_000_000, MAX_MS];
    const ids = times.map((t) => uuidV7(t));
    expect([...ids].sort()).toEqual(ids);
  });

  it('rejects timestamps outside 48 bits', () => {
    for (const bad of [-1, MAX_MS + 1, 1.5, Number.NaN]) expect(() => uuidV7(bad)).toThrow(RangeError);
  });

  it('reports 74 random bits, does not repeat, and the random nibbles are uniform', () => {
    expect(gen.entropyBits(gen.defaults)).toBe(74);
    const values = Array.from({ length: 20_000 }, () => uuidV7(1_700_000_000_000));
    expectAllUnique(values);
    expect(uniformityP(values.map((v) => v.charAt(19)), '89ab')).toBeGreaterThan(P_MIN);
    expect(uniformityP(values.map((v) => v.charAt(35)), '0123456789abcdef')).toBeGreaterThan(P_MIN);
    expect(uniformityP(values.map((v) => v.charAt(15)), '0123456789abcdef')).toBeGreaterThan(P_MIN);
  });
});

describe('ulid', () => {
  const gen = getGenerator('ulid');
  const decodeTime = (id: string): number => [...id.slice(0, 10)].reduce((n, c) => n * 32 + CROCKFORD.indexOf(c), 0);

  it('is 26 Crockford characters whose first character is at most 7', () => {
    for (const v of samples(gen)) expect(v).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
  });

  it('encodes the timestamp in the first 10 characters', () => {
    const now = 1_700_000_000_000;
    expect(decodeTime(ulid(now))).toBe(now);
    expect(ulid(0).slice(0, 10)).toBe('0000000000');
    expect(ulid(MAX_MS).slice(0, 10)).toBe('7ZZZZZZZZZ');
  });

  it('sorts by time across milliseconds', () => {
    const times = [0, 1, 31, 32, 1_000, 1_700_000_000_000, 1_700_000_000_001, MAX_MS];
    const ids = times.map((t) => ulid(t));
    expect([...ids].sort()).toEqual(ids);
  });

  it('rejects timestamps outside 48 bits', () => {
    for (const bad of [-1, MAX_MS + 1, 0.5]) expect(() => ulid(bad)).toThrow(RangeError);
  });

  it('reports 80 bits, does not repeat, and the random part is uniform', () => {
    expect(gen.entropyBits(gen.defaults)).toBe(80);
    const values = samples(gen, gen.defaults, 20_000);
    expectAllUnique(values);
    expect(uniformityP(values.map((v) => v.charAt(10)), CROCKFORD)).toBeGreaterThan(P_MIN);
    expect(uniformityP(values.map((v) => v.charAt(25)), CROCKFORD)).toBeGreaterThan(P_MIN);
  });
});

describe('nanoid', () => {
  const gen = getGenerator('nanoid');
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';

  it('defaults to 21 URL-safe characters', () => {
    for (const v of samples(gen)) expect(v).toMatch(/^[A-Za-z0-9_-]{21}$/);
  });

  it('reports size * 6 bits and does not repeat', () => {
    expect(gen.entropyBits(gen.defaults)).toBe(126);
    expect(gen.entropyBits({ size: 1, destination: 'none' })).toBe(6);
    expectAllUnique(samples(gen));
  });

  it('uses all 64 symbols uniformly', () => {
    const chars = samples(gen, { size: 100, destination: 'none' }, 1_000).join('');
    expect(uniformityP(chars, ALPHABET)).toBeGreaterThan(P_MIN);
  });

  it('honours size bounds', () => {
    expect(gen.generate({ size: 1, destination: 'none' })).toHaveLength(1);
    expect(gen.generate({ size: 128, destination: 'none' })).toHaveLength(128);
    expectRejected(gen, { size: 0 }, { size: 129 }, { size: 2.5 });
  });
});

describe('api-key', () => {
  const gen = getGenerator('api-key');
  const BASE62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

  it('is the prefix plus base62 characters', () => {
    for (const v of samples(gen)) expect(v).toMatch(/^sk_[A-Za-z0-9]{32}$/);
    for (const v of samples(gen, { prefix: '', length: 16 }, 200)) expect(v).toMatch(/^[A-Za-z0-9]{16}$/);
    expect(gen.generate({ prefix: 'live-key_', length: 20 })).toMatch(/^live-key_[A-Za-z0-9]{20}$/);
  });

  it('counts only the random part toward entropy', () => {
    expect(gen.entropyBits(gen.defaults)).toBeCloseTo(32 * Math.log2(62), 6);
    expect(gen.entropyBits({ prefix: 'x', length: 32 })).toBeCloseTo(32 * Math.log2(62), 6);
  });

  it('does not repeat and uses all 62 symbols uniformly', () => {
    expectAllUnique(samples(gen));
    const chars = samples(gen, { prefix: '', length: 128 }, 1_000).join('');
    expect(uniformityP(chars, BASE62)).toBeGreaterThan(P_MIN);
  });

  it('rejects bad prefix and length', () =>
    expectRejected(gen, { prefix: 'sk key' }, { prefix: 'é' }, { prefix: '-' }, { prefix: '-sk_' }, { prefix: 'a'.repeat(17) }, { length: 15 }, { length: 129 }));
});

describe('jwt-secret', () => {
  const gen = getGenerator('jwt-secret');

  it.each([
    ['HS256', 32, 43, 256],
    ['HS512', 64, 86, 512],
  ] as const)('%s is %i random bytes in unpadded Base64url', (algorithm, bytes, chars, bits) => {
    for (const v of samples(gen, { algorithm }, 500)) {
      expect(v).toMatch(new RegExp(`^[A-Za-z0-9_-]{${chars}}$`));
      expect(fromBase64Url(v)).toHaveLength(bytes);
    }
    expect(gen.entropyBits({ algorithm })).toBe(bits);
  });

  it('defaults to HS256, does not repeat', () => {
    expect(gen.defaults).toEqual({ algorithm: 'HS256' });
    expectAllUnique(samples(gen));
  });

  it('gives an openssl command that produces the same shape', () => {
    expect(gen.terminal?.({ algorithm: 'HS256' })).toBe("openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\\n'");
    expect(gen.terminal?.({ algorithm: 'HS512' })).toBe("openssl rand -base64 64 | tr '+/' '-_' | tr -d '=\\n'");
  });

  it('rejects unknown algorithms', () => expectRejected(gen, { algorithm: 'HS384' }, { algorithm: 'none' }));
});

describe('hex', () => {
  const gen = getGenerator('hex');

  it.each([
    [128, 32],
    [256, 64],
  ] as const)('%i bits is %i lowercase hex characters', (bits, chars) => {
    for (const v of samples(gen, { bits }, 500)) expect(v).toMatch(new RegExp(`^[0-9a-f]{${chars}}$`));
    expect(gen.entropyBits({ bits })).toBe(bits);
    expect(gen.terminal?.({ bits })).toBe(`openssl rand -hex ${bits / 8}`);
  });

  it('defaults to 256 bits, does not repeat, is uniform', () => {
    expect(gen.defaults).toEqual({ bits: 256 });
    expectAllUnique(samples(gen));
    expect(uniformityP(samples(gen, { bits: 256 }, 1_000).join(''), '0123456789abcdef')).toBeGreaterThan(P_MIN);
  });

  it('rejects other sizes', () => expectRejected(gen, { bits: 192 }, { bits: '256' }));
});

describe('base64-32', () => {
  const gen = getGenerator('base64-32');

  it('is 44 padded Base64 characters decoding to 32 bytes', () => {
    for (const v of samples(gen)) {
      expect(v).toMatch(/^[A-Za-z0-9+/]{43}=$/);
      expect(fromBase64(v)).toHaveLength(32);
    }
  });

  it('reports 256 bits, has an exact openssl equivalent, does not repeat', () => {
    expect(gen.entropyBits(gen.defaults)).toBe(256);
    expect(gen.terminal?.(gen.defaults)).toBe('openssl rand -base64 32');
    expectAllUnique(samples(gen));
  });
});

describe('totp-secret', () => {
  const gen = getGenerator('totp-secret');

  it('is 32 Base32 characters (160 bits) with no padding', () => {
    for (const v of samples(gen)) {
      expect(v).toMatch(/^[A-Z2-7]{32}$/);
      expect(fromBase32(v)).toHaveLength(20);
    }
  });

  it('reports 160 bits and does not repeat', () => {
    expect(gen.entropyBits(gen.defaults)).toBe(160);
    expectAllUnique(samples(gen));
  });
});
