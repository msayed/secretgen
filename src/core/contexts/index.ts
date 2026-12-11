// Context-safe mode: the characters a destination cannot take (docs/PLAN.md §5, Phase 2, item 1).
// A context removes characters from the alphabet before anything is drawn, so entropy is computed
// on the reduced alphabet and no value is ever edited after the fact.

import { DIGITS, LOWER, UPPER, union } from '../charsets';
import type { ParamDef } from '../generator';
import { pick } from '../random';

export const CONTEXT_IDS = ['none', 'connection-string', 'xml', 'json', 'shell', 'url', 'env', 'csv'] as const;
export type ContextId = (typeof CONTEXT_IDS)[number];

interface Context {
  /** Never allowed anywhere in the value. */
  excluded?: string;
  /** If set, only these characters are allowed (URL: the RFC 3986 unreserved set). */
  only?: string;
  /** Not allowed as the first character (CSV/Excel formula injection). */
  leading?: string;
}

const CONTEXTS: Record<ContextId, Context> = {
  none: {},
  // ADO.NET connection strings: delimiters and quotes.
  'connection-string': { excluded: ';=\'"{}' },
  // XML text and attribute values (web.config, app.config).
  xml: { excluded: '&<>"\'' },
  // JSON string syntax, RFC 8259 §7.
  json: { excluded: '"\\' },
  // bash and PowerShell, safe even unquoted: expansion, quoting, history, separators, globs, redirects,
  // grouping, comments, tilde and brace expansion. '@' and ',' are PowerShell splatting and array syntax
  // (`@abc` and `a,` break an unquoted argument), and a leading '-' is an option to most programs and, with a
  // ':' later in the word, is split in two by PowerShell (`-k:4x` reaches a program as `-k:` and `4x`).
  // All found by running unquoted values through a real pwsh in the tests.
  shell: { excluded: '$`"\'\\! ;&|*?<>()#~{}[]@,', leading: '-' },
  // RFC 3986 §2.3 unreserved characters: nothing needs percent-encoding.
  url: { only: `${union(UPPER, LOWER, DIGITS)}-._~` },
  // dotenv-style files: comment, quotes, expansion, whitespace, escape.
  env: { excluded: '#"\'$ \\' },
  // OWASP CSV injection: a cell starting with one of these is evaluated as a formula.
  csv: { leading: '=+-@' },
};

export interface Restricted {
  /** Characters allowed anywhere. */
  alphabet: string;
  /** Characters allowed in first position (a subset of `alphabet`). */
  first: string;
}

/** The part of `chars` that `context` allows anywhere in a value (leading-position rules aside). */
export function allowed(chars: string, context: ContextId): string {
  const c = CONTEXTS[context];
  return [...chars].filter((ch) => !c.excluded?.includes(ch) && (c.only === undefined || c.only.includes(ch))).join('');
}

/** The allowed part of `chars` in `context`. Throws if nothing is left to draw from. */
export function restrict(chars: string, context: ContextId): Restricted {
  const c = CONTEXTS[context];
  const alphabet = allowed(chars, context);
  const first = [...alphabet].filter((ch) => !c.leading?.includes(ch)).join('');
  if (first.length === 0) throw new RangeError(`no characters of this set are allowed in the ${context} destination`);
  return { alphabet, first };
}

/** The `destination` parameter shared by every generator that draws characters from a set. */
export const destinationParam: ParamDef = {
  kind: 'select',
  labelKey: 'param.destination',
  options: CONTEXT_IDS,
  optionKeyPrefix: 'option.destination',
};

/** `length` characters: the first from `first`, the rest from `alphabet`, each uniformly. */
export function randomString(length: number, { alphabet, first }: Restricted): string {
  let out = length > 0 ? pick(first) : '';
  for (let i = 1; i < length; i++) out += pick(alphabet);
  return out;
}
