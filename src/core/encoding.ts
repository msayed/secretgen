// Encodings over raw bytes. Specs:
//   RFC 4648 (base16/32/64, base64url): https://www.rfc-editor.org/rfc/rfc4648
//   Crockford Base32: https://www.crockford.com/base32.html

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function toHex(bytes: Uint8Array, upper = false): string {
  const s = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return upper ? s.toUpperCase() : s;
}

export function fromHex(text: string): Uint8Array {
  if (text.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(text)) throw new SyntaxError('invalid hex');
  const out = new Uint8Array(text.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Pack bytes into `bitsPerChar`-bit groups (5 for base32, 6 for base64). */
function encodeBits(bytes: Uint8Array, alphabet: string, bitsPerChar: number): string {
  let out = '';
  let acc = 0;
  let nbits = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b;
    nbits += 8;
    while (nbits >= bitsPerChar) {
      nbits -= bitsPerChar;
      out += alphabet[(acc >> nbits) & ((1 << bitsPerChar) - 1)];
    }
    acc &= (1 << nbits) - 1;
  }
  if (nbits > 0) out += alphabet[(acc << (bitsPerChar - nbits)) & ((1 << bitsPerChar) - 1)];
  return out;
}

function decodeBits(text: string, alphabet: string, bitsPerChar: number): Uint8Array {
  const out: number[] = [];
  let acc = 0;
  let nbits = 0;
  for (const ch of text) {
    const v = alphabet.indexOf(ch);
    if (v < 0) throw new SyntaxError(`invalid character: ${ch}`);
    acc = (acc << bitsPerChar) | v;
    nbits += bitsPerChar;
    if (nbits >= 8) {
      nbits -= 8;
      out.push((acc >> nbits) & 0xff);
    }
    acc &= (1 << nbits) - 1;
  }
  if (acc !== 0) throw new SyntaxError('non-zero trailing bits');
  return Uint8Array.from(out);
}

function pad(s: string, group: number): string {
  return s + '='.repeat((group - (s.length % group)) % group);
}

function stripPadding(text: string, group: number): string {
  const m = /^([^=]*)(=*)$/.exec(text);
  if (!m) throw new SyntaxError('invalid padding');
  const body = m[1] ?? '';
  const eq = m[2] ?? '';
  if (eq.length > 0 && (body.length + eq.length) % group !== 0) throw new SyntaxError('invalid padding');
  return body;
}

export function toBase64(bytes: Uint8Array, padding = true): string {
  const s = encodeBits(bytes, B64, 6);
  return padding ? pad(s, 4) : s;
}

export function fromBase64(text: string): Uint8Array {
  return decodeBits(stripPadding(text, 4), B64, 6);
}

export function toBase64Url(bytes: Uint8Array, padding = false): string {
  const s = encodeBits(bytes, B64URL, 6);
  return padding ? pad(s, 4) : s;
}

export function fromBase64Url(text: string): Uint8Array {
  return decodeBits(stripPadding(text, 4), B64URL, 6);
}

export function toBase32(bytes: Uint8Array, padding = true): string {
  const s = encodeBits(bytes, B32, 5);
  return padding ? pad(s, 8) : s;
}

export function fromBase32(text: string): Uint8Array {
  return decodeBits(stripPadding(text.toUpperCase(), 8), B32, 5);
}

export function toCrockford(bytes: Uint8Array): string {
  return encodeBits(bytes, CROCKFORD, 5);
}

/** Case-insensitive; I/L decode as 1 and O as 0, per the Crockford spec. */
export function fromCrockford(text: string): Uint8Array {
  const norm = text.toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0');
  return decodeBits(norm, CROCKFORD, 5);
}

/**
 * Crockford Base32 of a non-negative integer as exactly `length` characters,
 * most significant first, left-padded with `0` (the layout ULID uses).
 */
export function toCrockfordInt(value: bigint, length: number): string {
  if (value < 0n || !Number.isInteger(length) || length < 1 || value >= 1n << BigInt(5 * length)) {
    throw new RangeError('value does not fit in the requested number of characters');
  }
  let out = '';
  for (let i = 0, v = value; i < length; i++, v >>= 5n) out = CROCKFORD.charAt(Number(v & 31n)) + out;
  return out;
}
