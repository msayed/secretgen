import { AMBIGUOUS, DIGITS, LOWER, SYMBOLS, UPPER, exclude, union } from '../charsets';
import { allowed, destinationParam, randomString, restrict } from '../contexts';
import type { ContextId } from '../contexts';
import { alphabetEntropyBits, compliantEntropyBits, wordsEntropyBits } from '../entropy';
import { defineGenerator } from '../generator';
import type { NumberParam, ParamDef } from '../generator';
import { pick, randomInt } from '../random';
import { EFF_LARGE_WORDLIST } from '../wordlists/eff-large';

const OWASP_SPECIAL_CHARACTERS = 'https://owasp.org/www-community/password-special-characters';

const lengthParam = (min: number, max: number): NumberParam => ({ kind: 'number', labelKey: 'param.length', min, max });
const toggle = (name: string): ParamDef => ({ kind: 'boolean', labelKey: `param.${name}` });

// ---------------------------------------------------------------- character passwords

type Classes = {
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
};

/** Where the value will be used; 'none' keeps the full alphabet. */
type Destination = { destination: ContextId };

/** The pool, the characters allowed first, and the classes that must each appear at least once. */
function charset(c: Classes, destination: ContextId): { alphabet: string; first: string; required: string[] } {
  const bad = c.excludeAmbiguous ? AMBIGUOUS : '';
  const required = [
    c.lower ? exclude(LOWER, bad) : '',
    c.upper ? exclude(UPPER, bad) : '',
    c.digits ? exclude(DIGITS, bad) : '',
    c.symbols ? exclude(SYMBOLS, bad) : '',
  ]
    .filter((s) => s.length > 0)
    // A class the destination empties entirely would silently disappear; restrict() throws instead.
    .map((s) => restrict(s, destination).alphabet);
  if (required.length === 0) throw new RangeError('select at least one character class');
  const { alphabet, first } = restrict(union(...required), destination);
  return { alphabet, first, required };
}

function assertFits(length: number, requiredClasses: number): void {
  if (length < requiredClasses) {
    throw new RangeError(`length ${length} is too short for ${requiredClasses} required character classes`);
  }
}

/** Regenerates the whole value until every required class is present; never injects characters. */
export function generatePassword(length: number, classes: Classes, destination: ContextId = 'none'): string {
  const { alphabet, first, required } = charset(classes, destination);
  assertFits(length, required.length);
  for (;;) {
    const out = randomString(length, { alphabet, first });
    if (required.every((set) => [...set].some((ch) => out.includes(ch)))) return out;
  }
}

export function passwordEntropyBits(length: number, classes: Classes, destination: ContextId = 'none'): number {
  const { alphabet, first, required } = charset(classes, destination);
  assertFits(length, required.length);
  return compliantEntropyBits(length, alphabet, required, first);
}

const ALL: Classes = { lower: true, upper: true, digits: true, symbols: true, excludeAmbiguous: false };

type LengthOnly = { length: number };
type LengthAndDestination = LengthOnly & Destination;

const lengthPreset = (
  id: string,
  min: number,
  def: number,
  classes: Classes,
  docsUrl: string | undefined,
  defaultOnBoard = false,
) =>
  defineGenerator<LengthAndDestination>({
    id,
    category: 'password',
    titleKey: `generator.${id}.title`,
    descriptionKey: `generator.${id}.description`,
    params: { length: lengthParam(min, 128), destination: destinationParam },
    defaults: { length: def, destination: 'none' },
    generate: (p) => generatePassword(p.length, classes, p.destination),
    entropyBits: (p) => passwordEntropyBits(p.length, classes, p.destination),
    ...(docsUrl ? { docsUrl } : {}),
    ...(defaultOnBoard ? { defaultOnBoard } : {}),
  });

const strong = lengthPreset('strong', 8, 16, ALL, OWASP_SPECIAL_CHARACTERS, true);
const fortKnox = lengthPreset('fort-knox', 16, 32, ALL, OWASP_SPECIAL_CHARACTERS);
const noAmbiguous = lengthPreset('no-ambiguous', 8, 20, { ...ALL, excludeAmbiguous: true }, undefined);

type CustomParams = Classes & Destination & { length: number };

const customPassword = defineGenerator<CustomParams>({
  id: 'custom-password',
  category: 'password',
  titleKey: 'generator.custom-password.title',
  descriptionKey: 'generator.custom-password.description',
  params: {
    length: lengthParam(1, 256),
    lower: toggle('lower'),
    upper: toggle('upper'),
    digits: toggle('digits'),
    symbols: toggle('symbols'),
    excludeAmbiguous: toggle('excludeAmbiguous'),
    destination: destinationParam,
  },
  defaults: { length: 20, lower: true, upper: true, digits: true, symbols: false, excludeAmbiguous: false, destination: 'none' },
  generate: ({ length, destination, ...classes }) => generatePassword(length, classes, destination),
  entropyBits: ({ length, destination, ...classes }) => passwordEntropyBits(length, classes, destination),
});

// ---------------------------------------------------------------- PIN

const pin = defineGenerator<LengthOnly>({
  id: 'pin',
  category: 'password',
  titleKey: 'generator.pin.title',
  descriptionKey: 'generator.pin.description',
  params: { length: lengthParam(4, 12) },
  defaults: { length: 6 },
  defaultOnBoard: true,
  noteKey: 'note.pin',
  generate: ({ length }) => {
    let out = '';
    for (let i = 0; i < length; i++) out += DIGITS[randomInt(DIGITS.length)];
    return out;
  },
  entropyBits: ({ length }) => alphabetEntropyBits(DIGITS.length, length),
});

// ---------------------------------------------------------------- passphrase

const SEPARATORS = { hyphen: '-', space: ' ', dot: '.', underscore: '_', none: '' } as const;
type Separator = keyof typeof SEPARATORS;
const CASES = ['lower', 'capitalize', 'upper'] as const;
type WordCase = (typeof CASES)[number];

function applyCase(word: string, wordCase: WordCase): string {
  if (wordCase === 'upper') return word.toUpperCase();
  if (wordCase === 'capitalize') return word.charAt(0).toUpperCase() + word.slice(1);
  return word;
}

type PassphraseParams = { words: number; separator: Separator; wordCase: WordCase } & Destination;

/** Words are a–z and '-', allowed in every destination; only the separator can conflict (e.g. a space in a shell). */
function assertSeparatorAllowed(separator: Separator, destination: ContextId): void {
  const sep = SEPARATORS[separator];
  if (allowed(sep, destination) !== sep) throw new RangeError(`the ${separator} separator is not allowed in the ${destination} destination`);
}

/**
 * Words usable with a separator. A word that contains the separator (EFF has `drop-down`, `felt-tip`,
 * `t-shirt`, `yo-yo`) would make word boundaries ambiguous, so it is left out and entropy uses the smaller pool.
 */
const POOLS: Record<Separator, readonly string[]> = Object.fromEntries(
  (Object.entries(SEPARATORS) as [Separator, string][]).map(([name, sep]) => [
    name,
    sep === '' ? EFF_LARGE_WORDLIST : EFF_LARGE_WORDLIST.filter((w) => !w.includes(sep)),
  ]),
) as Record<Separator, readonly string[]>;

const passphrase = defineGenerator<PassphraseParams>({
  id: 'passphrase',
  category: 'password',
  titleKey: 'generator.passphrase.title',
  descriptionKey: 'generator.passphrase.description',
  params: {
    words: { kind: 'number', labelKey: 'param.words', min: 4, max: 8 },
    separator: {
      kind: 'select',
      labelKey: 'param.separator',
      options: Object.keys(SEPARATORS),
      optionKeyPrefix: 'option.separator',
    },
    wordCase: { kind: 'select', labelKey: 'param.wordCase', options: CASES, optionKeyPrefix: 'option.wordCase' },
    destination: destinationParam,
  },
  defaults: { words: 6, separator: 'hyphen', wordCase: 'lower', destination: 'none' },
  defaultOnBoard: true,
  generate: ({ words, separator, wordCase, destination }) => {
    assertSeparatorAllowed(separator, destination);
    const chosen: string[] = [];
    const pool = POOLS[separator];
    for (let i = 0; i < words; i++) chosen.push(applyCase(pick(pool), wordCase));
    return chosen.join(SEPARATORS[separator]);
  },
  // Case is fixed by the params and adds no entropy; the pool depends on the separator.
  entropyBits: ({ words, separator, destination }) => {
    assertSeparatorAllowed(separator, destination);
    return wordsEntropyBits(POOLS[separator].length, words);
  },
  breaksAt: ({ separator }) => SEPARATORS[separator],
  docsUrl: 'https://www.eff.org/deeplinks/2016/07/new-wordlists-random-passphrases',
});

// ---------------------------------------------------------------- memorable

const CONSONANTS = 'bdfghjklmnprstvz';
const VOWELS = 'aeiou';
const SYLLABLES = CONSONANTS.length * VOWELS.length;

type MemorableParams = { syllables: number; digits: number };

/** Pronounceable consonant–vowel syllables in pairs, then optional trailing digits. */
const memorable = defineGenerator<MemorableParams>({
  id: 'memorable',
  category: 'password',
  titleKey: 'generator.memorable.title',
  descriptionKey: 'generator.memorable.description',
  params: {
    syllables: { kind: 'number', labelKey: 'param.syllables', min: 4, max: 20 },
    digits: { kind: 'number', labelKey: 'param.digitCount', min: 0, max: 6 },
  },
  defaults: { syllables: 10, digits: 2 },
  generate: ({ syllables, digits }) => {
    const groups: string[] = [];
    for (let i = 0; i < syllables; i++) {
      const syllable = pick(CONSONANTS) + pick(VOWELS);
      if (i % 2 === 0) groups.push(syllable);
      else groups[groups.length - 1] += syllable;
    }
    let number = '';
    for (let i = 0; i < digits; i++) number += DIGITS[randomInt(DIGITS.length)];
    if (number) groups.push(number);
    return groups.join('-');
  },
  entropyBits: ({ syllables, digits }) =>
    alphabetEntropyBits(SYLLABLES, syllables) + (digits > 0 ? alphabetEntropyBits(DIGITS.length, digits) : 0),
  breaksAt: () => '-',
});

export const passwordGenerators = [strong, fortKnox, customPassword, noAmbiguous, pin, passphrase, memorable];
