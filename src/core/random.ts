// All randomness in secretgen comes from here, and only from crypto.getRandomValues().

const MAX_RANGE = 2 ** 32;
const GET_RANDOM_VALUES_LIMIT = 65536; // bytes per call, per Web Crypto spec

type Width = 8 | 16 | 32;

function draw(width: Width): number {
  const buf = width === 8 ? new Uint8Array(1) : width === 16 ? new Uint16Array(1) : new Uint32Array(1);
  crypto.getRandomValues(buf);
  const value = buf[0];
  if (value === undefined) throw new Error('crypto.getRandomValues returned no data');
  return value;
}

/**
 * Uniform integer in [0, maxExclusive) using rejection sampling.
 * Draws the narrowest of 8/16/32 bits that covers maxExclusive, and rejects
 * values >= floor(2^w / m) * m so every residue has the same number of preimages.
 */
export function randomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > MAX_RANGE) {
    throw new RangeError(`maxExclusive out of range: ${maxExclusive}`);
  }
  if (maxExclusive === 1) return 0;
  const width: Width = maxExclusive <= 2 ** 8 ? 8 : maxExclusive <= 2 ** 16 ? 16 : 32;
  const range = 2 ** width;
  const limit = range - (range % maxExclusive);
  for (;;) {
    const v = draw(width);
    if (v < limit) return v % maxExclusive;
  }
}

export function randomBytes(length: number): Uint8Array {
  if (!Number.isInteger(length) || length < 0) {
    throw new RangeError(`length out of range: ${length}`);
  }
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i += GET_RANDOM_VALUES_LIMIT) {
    crypto.getRandomValues(out.subarray(i, Math.min(i + GET_RANDOM_VALUES_LIMIT, length)));
  }
  return out;
}

export function pick<T>(items: ArrayLike<T>): T {
  if (items.length === 0) throw new RangeError('cannot pick from an empty list');
  return items[randomInt(items.length)] as T;
}

/** Fisher–Yates. Returns a new array; the input is not modified. */
export function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}
