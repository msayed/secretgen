import { DIGITS, LOWER, UPPER, union } from '../charsets';
import { destinationParam, randomString, restrict } from '../contexts';
import type { ContextId } from '../contexts';
import { alphabetEntropyBits, bytesEntropyBits, leadingEntropyBits } from '../entropy';
import { toBase32, toBase64, toBase64Url, toCrockfordInt, toHex } from '../encoding';
import { defineGenerator } from '../generator';
import { pick, randomBytes } from '../random';

const RFC_9562 = 'https://www.rfc-editor.org/rfc/rfc9562.html';
const MAX_UNIX_MS = 2 ** 48 - 1;

type NoParams = Record<string, never>;

// ---------------------------------------------------------------- UUID

function formatUuid(b: Uint8Array): string {
  const h = toHex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** RFC 9562 §5.4: 122 random bits, version 4, variant 10. */
export function uuidV4(): string {
  const b = randomBytes(16);
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  return formatUuid(b);
}

function assertUnixMs(nowMs: number): void {
  if (!Number.isInteger(nowMs) || nowMs < 0 || nowMs > MAX_UNIX_MS) {
    throw new RangeError('timestamp must be an integer in [0, 2^48 - 1] milliseconds');
  }
}

/** Big-endian 48-bit millisecond timestamp as 6 bytes. */
function timestampBytes(nowMs: number): number[] {
  const hi = Math.floor(nowMs / 2 ** 16); // top 32 bits
  const lo = nowMs % 2 ** 16;
  return [(hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff, lo >>> 8, lo & 0xff];
}

/** RFC 9562 §5.7: 48-bit Unix ms timestamp, version 7, variant 10, 74 random bits. */
export function uuidV7(nowMs: number = Date.now()): string {
  assertUnixMs(nowMs);
  const b = randomBytes(16);
  b.set(timestampBytes(nowMs), 0);
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x70;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  return formatUuid(b);
}

const uuidV4Generator = defineGenerator<NoParams>({
  id: 'uuid-v4',
  category: 'developer',
  titleKey: 'generator.uuid-v4.title',
  descriptionKey: 'generator.uuid-v4.description',
  params: {},
  defaults: {},
  defaultOnBoard: true,
  generate: () => uuidV4(),
  entropyBits: () => 122,
  breaksAt: () => '-',
  docsUrl: `${RFC_9562}#name-uuid-version-4`,
});

const uuidV7Generator = defineGenerator<NoParams>({
  id: 'uuid-v7',
  category: 'developer',
  titleKey: 'generator.uuid-v7.title',
  descriptionKey: 'generator.uuid-v7.description',
  params: {},
  defaults: {},
  generate: () => uuidV7(),
  // The 48-bit timestamp is public; 74 bits are random.
  entropyBits: () => 74,
  breaksAt: () => '-',
  docsUrl: `${RFC_9562}#name-uuid-version-7`,
});

// ---------------------------------------------------------------- ULID

/**
 * 26 Crockford Base32 characters: 48-bit ms timestamp (10 chars) then 80 random bits (16 chars).
 * Values from different milliseconds sort in time order; ordering inside one millisecond is not guaranteed.
 */
export function ulid(nowMs: number = Date.now()): string {
  assertUnixMs(nowMs);
  let random = 0n;
  for (const byte of randomBytes(10)) random = (random << 8n) | BigInt(byte);
  return toCrockfordInt(BigInt(nowMs), 10) + toCrockfordInt(random, 16);
}

const ulidGenerator = defineGenerator<NoParams>({
  id: 'ulid',
  category: 'developer',
  titleKey: 'generator.ulid.title',
  descriptionKey: 'generator.ulid.description',
  params: {},
  defaults: {},
  generate: () => ulid(),
  entropyBits: () => 80,
  docsUrl: 'https://github.com/ulid/spec',
});

// ---------------------------------------------------------------- NanoID

const NANOID_ALPHABET = `${UPPER}${LOWER}${DIGITS}_-`;

const nanoid = defineGenerator<{ size: number; destination: ContextId }>({
  id: 'nanoid',
  category: 'developer',
  titleKey: 'generator.nanoid.title',
  descriptionKey: 'generator.nanoid.description',
  params: { size: { kind: 'number', labelKey: 'param.size', min: 1, max: 128 }, destination: destinationParam },
  defaults: { size: 21, destination: 'none' },
  generate: ({ size, destination }) => randomString(size, restrict(NANOID_ALPHABET, destination)),
  entropyBits: ({ size, destination }) => {
    const { alphabet, first } = restrict(NANOID_ALPHABET, destination);
    return leadingEntropyBits(size, alphabet, first);
  },
  docsUrl: 'https://github.com/ai/nanoid#readme',
});

// ---------------------------------------------------------------- API key

const BASE62 = union(UPPER, LOWER, DIGITS);

const apiKey = defineGenerator<{ prefix: string; length: number }>({
  id: 'api-key',
  category: 'developer',
  titleKey: 'generator.api-key.title',
  descriptionKey: 'generator.api-key.description',
  params: {
    prefix: { kind: 'text', labelKey: 'param.prefix', maxLength: 16, pattern: /^(?!-)[A-Za-z0-9_-]*$/ },
    length: { kind: 'number', labelKey: 'param.length', min: 16, max: 128 },
  },
  defaults: { prefix: 'sk_', length: 32 },
  generate: ({ prefix, length }) => {
    let out = prefix;
    for (let i = 0; i < length; i++) out += pick(BASE62);
    return out;
  },
  // The prefix is public and adds nothing.
  entropyBits: ({ length }) => alphabetEntropyBits(BASE62.length, length),
});

// ---------------------------------------------------------------- JWT secret

const JWT_BYTES = { HS256: 32, HS512: 64 } as const;

const jwtSecret = defineGenerator<{ algorithm: keyof typeof JWT_BYTES }>({
  id: 'jwt-secret',
  category: 'developer',
  titleKey: 'generator.jwt-secret.title',
  descriptionKey: 'generator.jwt-secret.description',
  params: {
    algorithm: {
      kind: 'select',
      labelKey: 'param.algorithm',
      options: Object.keys(JWT_BYTES),
      optionKeyPrefix: 'option.algorithm',
    },
  },
  defaults: { algorithm: 'HS256' },
  defaultOnBoard: true,
  // RFC 7518 §3.2: the key must be at least as large as the hash output (256 / 512 bits).
  generate: ({ algorithm }) => toBase64Url(randomBytes(JWT_BYTES[algorithm]), false),
  entropyBits: ({ algorithm }) => bytesEntropyBits(JWT_BYTES[algorithm]),
  terminal: ({ algorithm }) => `openssl rand -base64 ${JWT_BYTES[algorithm]} | tr '+/' '-_' | tr -d '=\\n'`,
  docsUrl: 'https://www.rfc-editor.org/rfc/rfc7518.html#section-3.2',
});

// ---------------------------------------------------------------- hex / base64

const hexKey = defineGenerator<{ bits: 128 | 256 }>({
  id: 'hex',
  category: 'developer',
  titleKey: 'generator.hex.title',
  descriptionKey: 'generator.hex.description',
  params: { bits: { kind: 'select', labelKey: 'param.bits', options: [128, 256], optionKeyPrefix: 'option.bits' } },
  defaults: { bits: 256 },
  generate: ({ bits }) => toHex(randomBytes(bits / 8)),
  entropyBits: ({ bits }) => bits,
  terminal: ({ bits }) => `openssl rand -hex ${bits / 8}`,
});

const base64Key = defineGenerator<NoParams>({
  id: 'base64-32',
  category: 'developer',
  titleKey: 'generator.base64-32.title',
  descriptionKey: 'generator.base64-32.description',
  params: {},
  defaults: {},
  generate: () => toBase64(randomBytes(32)),
  entropyBits: () => bytesEntropyBits(32),
  terminal: () => 'openssl rand -base64 32',
  docsUrl: 'https://www.rfc-editor.org/rfc/rfc4648.html#section-4',
});

// ---------------------------------------------------------------- TOTP secret

const totpSecret = defineGenerator<NoParams>({
  id: 'totp-secret',
  category: 'developer',
  titleKey: 'generator.totp-secret.title',
  descriptionKey: 'generator.totp-secret.description',
  params: {},
  defaults: {},
  // RFC 4226 §4 recommends a 160-bit shared secret; 20 bytes give 32 Base32 characters without padding.
  generate: () => toBase32(randomBytes(20), false),
  entropyBits: () => bytesEntropyBits(20),
  docsUrl: 'https://www.rfc-editor.org/rfc/rfc4226.html#section-4',
});

export const developerGenerators = [
  uuidV4Generator,
  uuidV7Generator,
  ulidGenerator,
  nanoid,
  apiKey,
  jwtSecret,
  hexKey,
  base64Key,
  totpSecret,
];
