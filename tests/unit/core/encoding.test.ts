import { describe, expect, test } from 'vitest';
import {
  fromBase32,
  fromBase64,
  fromBase64Url,
  fromCrockford,
  fromHex,
  toBase32,
  toBase64,
  toBase64Url,
  toCrockford,
  toCrockfordInt,
  toHex,
} from '../../../src/core/encoding';
import { randomBytes } from '../../../src/core/random';

const ascii = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));

// RFC 4648 §10 test vectors.
const VECTORS: [string, string, string][] = [
  ['', '', ''],
  ['f', 'Zg==', 'MY======'],
  ['fo', 'Zm8=', 'MZXQ===='],
  ['foo', 'Zm9v', 'MZXW6==='],
  ['foob', 'Zm9vYg==', 'MZXW6YQ='],
  ['fooba', 'Zm9vYmE=', 'MZXW6YTB'],
  ['foobar', 'Zm9vYmFy', 'MZXW6YTBOI======'],
];

describe('RFC 4648 vectors', () => {
  test.each(VECTORS)('%j', (plain, b64, b32) => {
    const bytes = ascii(plain);
    expect(toBase64(bytes)).toBe(b64);
    expect(toBase32(bytes)).toBe(b32);
    expect(fromBase64(b64)).toEqual(bytes);
    expect(fromBase32(b32)).toEqual(bytes);
  });

  test('base16', () => {
    expect(toHex(ascii('foobar'), true)).toBe('666F6F626172');
    expect(fromHex('666F6F626172')).toEqual(ascii('foobar'));
  });

  test('unpadded forms and base64url alphabet', () => {
    expect(toBase64(ascii('f'), false)).toBe('Zg');
    expect(toBase32(ascii('f'), false)).toBe('MY');
    expect(fromBase64('Zg')).toEqual(ascii('f'));
    const bytes = Uint8Array.from([0xfb, 0xff, 0xfe]);
    expect(toBase64(bytes)).toBe('+//+');
    expect(toBase64Url(bytes)).toBe('-__-');
    expect(toBase64Url(ascii('f'))).toBe('Zg');
    expect(toBase64Url(ascii('f'), true)).toBe('Zg==');
    expect(fromBase64Url('-__-')).toEqual(bytes);
  });
});

describe('Crockford base32', () => {
  // Same bit grouping as RFC 4648 base32, different alphabet: derive expected output by transliteration.
  const RFC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const CF = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  test.each(VECTORS)('%j matches transliterated RFC output', (plain, _b64, b32) => {
    const expected = [...b32.replace(/=+$/, '')].map((c) => CF[RFC.indexOf(c)]).join('');
    expect(toCrockford(ascii(plain))).toBe(expected);
    expect(fromCrockford(expected)).toEqual(ascii(plain));
  });

  test('decoding is case-insensitive and maps I/L to 1, O to 0', () => {
    expect(fromCrockford('oIl0oIl0')).toEqual(fromCrockford('01100110'));
    expect(fromCrockford('abcdefgh')).toEqual(fromCrockford('ABCDEFGH'));
  });
});

describe('round trips on random data', () => {
  test.each([0, 1, 2, 3, 4, 5, 6, 7, 8, 16, 20, 32, 33, 64, 257])('length %i', (n) => {
    const bytes = randomBytes(n);
    expect(fromHex(toHex(bytes))).toEqual(bytes);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
    expect(fromBase64(toBase64(bytes, false))).toEqual(bytes);
    expect(fromBase64Url(toBase64Url(bytes))).toEqual(bytes);
    expect(fromBase32(toBase32(bytes))).toEqual(bytes);
    expect(fromBase32(toBase32(bytes, false))).toEqual(bytes);
    expect(fromCrockford(toCrockford(bytes))).toEqual(bytes);
  });
});

describe('strict decoding', () => {
  test.each([
    ['hex odd length', () => fromHex('abc')],
    ['hex bad char', () => fromHex('zz')],
    ['base64 bad char', () => fromBase64('Zm9v!')],
    ['base64 wrong padding', () => fromBase64('Zg=')],
    ['base64 excess padding', () => fromBase64('Zg===')],
    ['base64 non-zero trailing bits', () => fromBase64('Zh==')],
    ['base64url rejects +', () => fromBase64Url('+//+')],
    ['base32 bad char', () => fromBase32('MZXW1===')],
    ['base32 wrong padding', () => fromBase32('MY=====')],
    ['crockford bad char', () => fromCrockford('U')],
  ])('%s', (_name, fn) => {
    expect(fn).toThrow(SyntaxError);
  });
});

describe('toCrockfordInt', () => {
  test('pads on the left to a fixed width', () => {
    expect(toCrockfordInt(0n, 4)).toBe('0000');
    expect(toCrockfordInt(31n, 2)).toBe('0Z');
    expect(toCrockfordInt(32n, 2)).toBe('10');
    expect(toCrockfordInt(1n << 47n, 10)).toBe('4000000000');
  });

  test('the largest 48-bit value is 7ZZZZZZZZZ', () => {
    expect(toCrockfordInt((1n << 48n) - 1n, 10)).toBe('7ZZZZZZZZZ');
  });

  test.each([[-1n, 2], [1024n, 2], [1n, 0], [1n, 1.5]])('rejects %s in %s chars', (value, length) => {
    expect(() => toCrockfordInt(value, length)).toThrow(RangeError);
  });
});
