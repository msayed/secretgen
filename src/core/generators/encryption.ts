import { AMBIGUOUS, DIGITS, LOWER, SYMBOLS, UPPER, exclude, union } from '../charsets';
import { destinationParam, randomString, restrict } from '../contexts';
import type { ContextId } from '../contexts';
import { bytesEntropyBits, leadingEntropyBits } from '../entropy';
import { toBase64, toHex } from '../encoding';
import { defineGenerator } from '../generator';
import type { ParamDef } from '../generator';
import { randomBytes } from '../random';

type KeyEncoding = 'base64' | 'hex';

const ENCODINGS = ['base64', 'hex'] as const;

const encodingParam: ParamDef = {
  kind: 'select',
  labelKey: 'param.encoding',
  options: ENCODINGS,
  optionKeyPrefix: 'option.encoding',
};

function encodeBytes(bytes: Uint8Array, encoding: KeyEncoding): string {
  return encoding === 'hex' ? toHex(bytes) : toBase64(bytes);
}

/** `openssl rand` command producing the same bytes in the same encoding. */
function opensslRand(byteCount: number, encoding: KeyEncoding): string {
  return `openssl rand -${encoding} ${byteCount}`;
}

type EncodingParams = { encoding: KeyEncoding };

/** A fixed-size random key in hex or Base64. */
const fixedKey = (id: string, byteCount: number, docsUrl: string, defaultOnBoard = false) =>
  defineGenerator<EncodingParams>({
    id,
    category: 'encryption',
    titleKey: `generator.${id}.title`,
    descriptionKey: `generator.${id}.description`,
    params: { encoding: encodingParam },
    defaults: { encoding: 'base64' },
    generate: ({ encoding }) => encodeBytes(randomBytes(byteCount), encoding),
    entropyBits: () => bytesEntropyBits(byteCount),
    terminal: ({ encoding }) => opensslRand(byteCount, encoding),
    docsUrl,
    ...(defaultOnBoard ? { defaultOnBoard } : {}),
  });

/** FIPS 197: AES-256 uses a 256-bit key. */
const aes256Key = fixedKey('aes-256-key', 32, 'https://csrc.nist.gov/pubs/fips/197/final', true);

/** RFC 2104 §3: keys shorter than L bytes (L = 32 for SHA-256) are strongly discouraged. */
const hmacSha256Key = fixedKey('hmac-sha256-key', 32, 'https://www.rfc-editor.org/rfc/rfc2104.html#section-3');

type SaltParams = { bytes: number; encoding: KeyEncoding };

/** NIST SP 800-132 §5.1: the random portion of a salt shall be at least 128 bits. */
const salt = defineGenerator<SaltParams>({
  id: 'salt',
  category: 'encryption',
  titleKey: 'generator.salt.title',
  descriptionKey: 'generator.salt.description',
  params: { bytes: { kind: 'number', labelKey: 'param.bytes', min: 16, max: 64 }, encoding: encodingParam },
  defaults: { bytes: 16, encoding: 'base64' },
  generate: ({ bytes, encoding }) => encodeBytes(randomBytes(bytes), encoding),
  entropyBits: ({ bytes }) => bytesEntropyBits(bytes),
  terminal: ({ bytes, encoding }) => opensslRand(bytes, encoding),
  docsUrl: 'https://csrc.nist.gov/pubs/sp/800/132/final',
});

const ALNUM = union(UPPER, LOWER, DIGITS);

/** Printable ASCII, 0x20 to 0x7e. */
const PRINTABLE = ` ${union(UPPER, LOWER, DIGITS, SYMBOLS)}`;

const WIFI_CHARSETS = {
  // Letters and digits without look-alikes: easy to read out and type on a TV remote.
  safe: exclude(ALNUM, AMBIGUOUS),
  symbols: exclude(union(ALNUM, SYMBOLS), AMBIGUOUS),
  // The full range the passphrase allows, including space and look-alikes.
  printable: PRINTABLE,
} as const;

type WifiParams = { length: number; charset: keyof typeof WIFI_CHARSETS; destination: ContextId };

/** WPA2-Personal / WPA3-Personal ASCII passphrase, 8 to 63 characters. */
const wifiPassword = defineGenerator<WifiParams>({
  id: 'wifi-password',
  category: 'encryption',
  titleKey: 'generator.wifi-password.title',
  descriptionKey: 'generator.wifi-password.description',
  params: {
    length: { kind: 'number', labelKey: 'param.length', min: 8, max: 63 },
    charset: {
      kind: 'select',
      labelKey: 'param.charset',
      options: Object.keys(WIFI_CHARSETS),
      optionKeyPrefix: 'option.charset',
    },
    destination: destinationParam,
  },
  defaults: { length: 20, charset: 'safe', destination: 'none' },
  generate: ({ length, charset, destination }) => randomString(length, restrict(WIFI_CHARSETS[charset], destination)),
  entropyBits: ({ length, charset, destination }) => {
    const { alphabet, first } = restrict(WIFI_CHARSETS[charset], destination);
    return leadingEntropyBits(length, alphabet, first);
  },
  docsUrl: 'https://man.netbsd.org/hostapd.conf.5',
  wifiCard: true,
});

export const encryptionGenerators = [aes256Key, hmacSha256Key, salt, wifiPassword];
