import { describe, expect, it } from 'vitest';
import { fromBase64, fromHex } from '../../../src/core/encoding';
import { t } from '../../../src/i18n';
import { getGenerator } from '../../../src/registry';
import { chiSquarePValue, uniformChiSquare } from '../helpers/chisq';
import { expectAllUnique, expectRejected, samples } from '../helpers/generator-contract';

function uniformityP(values: string, alphabet: string): number {
  const counts = new Array<number>(alphabet.length).fill(0);
  for (const ch of values) counts[alphabet.indexOf(ch)] = (counts[alphabet.indexOf(ch)] ?? 0) + 1;
  return chiSquarePValue(uniformChiSquare(counts), alphabet.length - 1);
}

describe.each([
  ['aes-256-key', 'https://csrc.nist.gov/pubs/fips/197/final'],
  ['hmac-sha256-key', 'https://www.rfc-editor.org/rfc/rfc2104.html#section-3'],
] as const)('%s', (id, docsUrl) => {
  const gen = getGenerator(id);

  it('is 32 random bytes in Base64 by default', () => {
    for (const v of samples(gen)) {
      expect(v).toMatch(/^[A-Za-z0-9+/]{43}=$/);
      expect(fromBase64(v)).toHaveLength(32);
    }
    expect(gen.defaults).toEqual({ encoding: 'base64' });
  });

  it('can output 64 lowercase hex characters', () => {
    for (const v of samples(gen, { encoding: 'hex' }, 500)) {
      expect(v).toMatch(/^[0-9a-f]{64}$/);
      expect(fromHex(v)).toHaveLength(32);
    }
  });

  it('reports 256 bits, has exact openssl equivalents, links its spec', () => {
    expect(gen.entropyBits(gen.defaults)).toBe(256);
    expect(gen.terminal?.({ encoding: 'base64' })).toBe('openssl rand -base64 32');
    expect(gen.terminal?.({ encoding: 'hex' })).toBe('openssl rand -hex 32');
    expect(gen.docsUrl).toBe(docsUrl);
  });

  it('does not repeat, is uniform, and rejects unknown encodings', () => {
    expectAllUnique(samples(gen));
    expect(uniformityP(samples(gen, { encoding: 'hex' }, 1_000).join(''), '0123456789abcdef')).toBeGreaterThan(0.0001);
    expectRejected(gen, { encoding: 'base32' });
  });
});

describe('salt', () => {
  const gen = getGenerator('salt');

  it('defaults to 16 bytes (128 bits) in Base64', () => {
    for (const v of samples(gen)) {
      expect(v).toMatch(/^[A-Za-z0-9+/]{22}==$/);
      expect(fromBase64(v)).toHaveLength(16);
    }
    expect(gen.entropyBits(gen.defaults)).toBe(128);
  });

  it.each([16, 32, 64])('%i bytes in hex has 2n characters and 8n bits', (bytes) => {
    for (const v of samples(gen, { bytes, encoding: 'hex' }, 200)) expect(v).toMatch(new RegExp(`^[0-9a-f]{${bytes * 2}}$`));
    expect(gen.entropyBits({ bytes, encoding: 'hex' })).toBe(bytes * 8);
    expect(gen.terminal?.({ bytes, encoding: 'hex' })).toBe(`openssl rand -hex ${bytes}`);
  });

  it('does not repeat and enforces the 128-bit minimum', () => {
    expectAllUnique(samples(gen));
    expectRejected(gen, { bytes: 15 }, { bytes: 65 }, { bytes: 16.5 }, { encoding: 'base32' });
  });
});

describe('wifi-password', () => {
  const gen = getGenerator('wifi-password');
  const SAFE = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

  it('defaults to 20 characters with no spaces or look-alikes', () => {
    for (const v of samples(gen)) expect(v).toMatch(/^[A-HJ-NP-Za-km-z2-9]{20}$/);
    expect(gen.entropyBits(gen.defaults)).toBeCloseTo(20 * Math.log2(SAFE.length), 6);
    expect(SAFE).toHaveLength(56);
  });

  it('defaults match the description: letters and digits only, no spaces, no look-alikes, no symbols', () => {
    expect(gen.defaults).toMatchObject({ charset: 'safe' });
    const description = t(gen.descriptionKey, {}, 'en');
    expect(description).toContain('letters and digits only');
    expect(description).toContain('no spaces or look-alike characters');
    expect(t('option.charset.safe', {}, 'en')).toBe('Letters and digits, no look-alikes');
    for (const v of samples(gen, gen.defaults, 400)) {
      expect(v).toMatch(/^[A-Za-z0-9]+$/);
      expect(v).not.toMatch(/[Il1|O0o ]/);
    }
  });

  it('adds symbols (still without look-alikes) on request', () => {
    const p = { length: 63, charset: 'symbols', destination: 'none' };
    for (const v of samples(gen, p, 300)) {
      expect(v).toMatch(/^[\x21-\x7e]{63}$/);
      expect(v).not.toMatch(/[Il1|O0o]/);
    }
    expect(gen.entropyBits(p)).toBeCloseTo(63 * Math.log2(56 + 31), 6);
  });

  it('allows the full printable range, including space, as an option', () => {
    const p = { length: 63, charset: 'printable', destination: 'none' };
    const joined = samples(gen, p, 500).join('');
    expect(joined).toMatch(/^[\x20-\x7e]+$/);
    expect(joined).toContain(' ');
    expect(joined).toMatch(/[Il1|O0o]/);
    expect(gen.entropyBits(p)).toBeCloseTo(63 * Math.log2(95), 6);
  });

  it('honours the 8 to 63 length range, does not repeat, is uniform', () => {
    expect(gen.generate({ length: 8, charset: 'safe', destination: 'none' })).toHaveLength(8);
    expectRejected(gen, { length: 7 }, { length: 64 }, { charset: 'emoji' });
    expectAllUnique(samples(gen));
    expect(uniformityP(samples(gen, { length: 63, charset: 'safe', destination: 'none' }, 1_000).join(''), SAFE)).toBeGreaterThan(0.0001);
  });
});
