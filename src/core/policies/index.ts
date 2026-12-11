// Password policy profiles (docs/PLAN.md §5, Phase 2, item 2). Each rule below quotes or follows the official
// page in its generator's `docsUrl`; where a page is ambiguous the stricter reading is used and noted.

import { DIGITS, LOWER, SYMBOLS, UPPER, exclude, union } from '../charsets';
import { allowed, destinationParam, restrict } from '../contexts';
import type { ContextId } from '../contexts';
import { defineGenerator } from '../generator';
import type { GeneratorDef, LocalInputs, NumberParam, ParamDef, Params, RuleResult } from '../generator';
import { entropyBits, generate, lowerFold, violations } from './engine';
import type { Spec, Token } from './engine';

// ---------------------------------------------------------------- character sets, as the pages list them

/**
 * Windows "Password must meet complexity requirements", special characters, as listed on the page. It shows no
 * backslash, so none is generated: every generated symbol is one the page names.
 */
export const AD_SPECIAL = '\'-!"#$%&()*,./:;?@[]^_`{|}~+<=>';
/** Microsoft Entra ID "Characters allowed", symbols only. The blank space is allowed but its class is not stated, so it is not generated. */
export const ENTRA_SPECIAL = '@#$%^&*-_!+=[]{}|\\:\',.?/`~"();<>';
/** SQL Server: CHECK_POLICY uses the Windows policy, and CREATE LOGIN says passwords "can't contain single quotes". */
export const SQL_SPECIAL = exclude(AD_SPECIAL, "'");
/**
 * Oracle: the page for ora12c_verify_function only says "special character"; the one list Oracle documents is
 * ora12c_strong_verify_function's, used here without the space. The double quote is never allowed.
 */
export const ORACLE_SPECIAL = '\'~!@#$%^&*()_-+={}[]\\/<>,.;?:|';
/** Oracle: an unquoted password holds only letters, digits, _ $ and #, and starts with a letter. */
export const ORACLE_UNQUOTED_EXTRA = '_$#';

/** Entra normalises before matching: lower case, then 0→o, 1→l, $→s, @→a. */
const LEET: Record<string, string> = { '0': 'o', '1': 'l', $: 's', '@': 'a' };
export const entraFold = (c: string): string => LEET[c] ?? c.toLowerCase();

/** AD display-name delimiters: "commas, periods, dashes or hyphens, underscores, spaces, pound signs, and tabs". */
const AD_DELIMITERS = /[,.\-_ #\t]+/;
/** Entra does not list delimiters; any run of non-letters and non-digits splits a name (stricter: more tokens). */
const ANY_DELIMITER = /[^\p{L}\p{N}]+/u;

/** SQL Server CHECK_POLICY: "password, admin, administrator, sa, sysadmin". Matched as substrings, any case (stricter). */
const SQL_WORDS = ['password', 'admin', 'administrator', 'sa', 'sysadmin'];

const MAX_INPUT = 64;
export const input = (local: LocalInputs, id: string): string => (local[id] ?? '').slice(0, MAX_INPUT).trim();
const tokens = (texts: readonly string[], rule: string, fold: (c: string) => string, minLength: number): Token[] =>
  texts.filter((t) => t.length >= minLength).map((t) => ({ text: [...t].map(fold).join(''), rule }));

// ---------------------------------------------------------------- building a spec

interface Row {
  key: string;
  vars?: Record<string, string | number>;
  /** Violation name from engine.violations, or 'length'. */
  rule: string;
  /** False when the rule needs a local input that is empty. */
  active?: boolean;
}

interface Built {
  spec: Spec;
  length: number;
  minLength: number;
  maxLength: number;
  rows: Row[];
}

/**
 * Applies the Destination to the policy's classes: each class keeps what the destination allows; a class left
 * empty is dropped, and the policy fails if too few classes remain. The first character must satisfy both.
 */
function compose(
  classes: readonly string[],
  minClasses: number,
  destination: ContextId,
  policyFirst?: string,
): Pick<Spec, 'alphabet' | 'first' | 'classes' | 'minClasses'> {
  const kept = classes.map((c) => allowed(c, destination)).filter((c) => c.length > 0);
  if (kept.length < minClasses) throw new RangeError(`the ${destination} destination leaves too few character classes`);
  const alphabet = union(...kept);
  const destFirst = restrict(alphabet, destination).first;
  const first = policyFirst === undefined ? destFirst : [...destFirst].filter((c) => policyFirst.includes(c)).join('');
  if (first.length === 0) throw new RangeError('no character is allowed in first position');
  return { alphabet, first, classes: kept, minClasses };
}

const noTokens = { tokens: [] as Token[], fold: lowerFold, maxRun: Infinity };

// ---------------------------------------------------------------- generator factory

type WithDestination = { length: number; destination: ContextId };
/** The spec behind a policy generator, for tests that count against it independently. */
export const policySpecs: Record<string, (p: Params, local?: LocalInputs) => Spec> = {};


function policyGenerator<P extends Params & WithDestination>(def: {
  id: string;
  params: GeneratorDef<P>['params'];
  defaults: P;
  build(p: P, local: LocalInputs): Built;
  localInputs?: GeneratorDef<P>['localInputs'];
  docsUrl?: GeneratorDef<P>['docsUrl'];
  /** Whether `note.<id>` exists. */
  note?: boolean;
}): GeneratorDef<P> {
  const built = (p: P, local: LocalInputs = {}): Built => {
    const b = def.build(p, local);
    if (b.length < b.minLength || b.length > b.maxLength) {
      throw new RangeError(`length must be between ${b.minLength} and ${b.maxLength}`);
    }
    return b;
  };
  policySpecs[def.id] = (p, local = {}) => def.build(p as P, local).spec;
  return defineGenerator<P>({
    id: def.id,
    category: 'enterprise',
    titleKey: `generator.${def.id}.title`,
    descriptionKey: `generator.${def.id}.description`,
    params: def.params,
    defaults: def.defaults,
    generate: (p, local) => {
      const b = built(p, local);
      return generate(b.length, b.spec);
    },
    entropyBits: (p, local) => {
      const b = built(p, local);
      return entropyBits(b.length, b.spec);
    },
    rules: (values, p, local) => {
      const b = def.build(p, local ?? {});
      const broken = new Set<string>();
      for (const v of values) {
        violations(v, b.spec).forEach((r) => broken.add(r));
        if (v.length < b.minLength || v.length > b.maxLength) broken.add('length');
      }
      return b.rows.map(
        (r): RuleResult => ({
          key: r.key,
          ...(r.vars ? { vars: r.vars } : {}),
          state: r.active === false ? 'unchecked' : broken.has(r.rule) ? 'fail' : 'pass',
        }),
      );
    },
    ...(def.localInputs ? { localInputs: def.localInputs } : {}),
    ...(def.docsUrl ? { docsUrl: def.docsUrl } : {}),
    ...(def.note ? { noteKey: `note.${def.id}` } : {}),
  });
}

const lengthParam = (min: number, max: number): NumberParam => ({ kind: 'number', labelKey: 'param.length', min, max });
const toggle = (name: string): ParamDef => ({ kind: 'boolean', labelKey: `param.${name}` });

// ---------------------------------------------------------------- Windows / Active Directory

const AD_DOCS = [
  {
    url: 'https://learn.microsoft.com/en-us/windows/security/threat-protection/security-policy-settings/password-must-meet-complexity-requirements',
    labelKey: 'docs.adComplexity',
  },
  {
    url: 'https://learn.microsoft.com/en-us/previous-versions/windows/it-pro/windows-10/security/threat-protection/security-policy-settings/minimum-password-length',
    labelKey: 'docs.adMinLength',
  },
];

const ad = policyGenerator<WithDestination>({
  id: 'policy-ad',
  // "Minimum password length": a domain may require 0 to 14 characters ("greater than 14 isn't supported"),
  // and Microsoft recommends at least 8. The default of 16 meets any minimum a domain can set. 128 is this app's cap.
  params: { length: lengthParam(8, 128), destination: destinationParam },
  defaults: { length: 16, destination: 'none' },
  localInputs: [
    { id: 'username', labelKey: 'input.username' },
    { id: 'displayName', labelKey: 'input.displayName' },
  ],
  build: ({ length, destination }, local) => {
    const user = input(local, 'username');
    const display = input(local, 'displayName');
    return {
      spec: {
        ...compose([LOWER, UPPER, DIGITS, AD_SPECIAL], 3, destination),
        ...noTokens,
        // "If the samAccountName is fewer than three characters long, this check is skipped."
        // "Tokens that are shorter than three characters are ignored." Neither check is case-sensitive.
        tokens: [...tokens([user], 'username', lowerFold, 3), ...tokens(display.split(AD_DELIMITERS), 'displayName', lowerFold, 3)],
      },
      length,
      minLength: 8,
      maxLength: 128,
      rows: [
        { key: 'rule.classes', vars: { n: 3, of: 4 }, rule: 'classes' },
        { key: 'rule.noUsername', rule: 'username', active: user !== '' },
        { key: 'rule.noDisplayName', rule: 'displayName', active: display !== '' },
      ],
    };
  },
  docsUrl: AD_DOCS,
  note: true,
});

// ---------------------------------------------------------------- Microsoft Entra ID

const entra = policyGenerator<WithDestination>({
  id: 'policy-entra',
  // "A minimum of 8 characters and a maximum of 256 characters."
  params: { length: lengthParam(8, 256), destination: destinationParam },
  defaults: { length: 16, destination: 'none' },
  localInputs: [{ id: 'names', labelKey: 'input.names' }],
  build: ({ length, destination }, local) => {
    const names = input(local, 'names');
    return {
      spec: {
        ...compose([LOWER, UPPER, DIGITS, ENTRA_SPECIAL], 3, destination),
        ...noTokens,
        // Banned-password check: names and tenant name of at least four characters, matched as substrings of the
        // normalised password. A match only costs points there; here it is refused outright (stricter).
        fold: entraFold,
        tokens: tokens(names.split(ANY_DELIMITER), 'names', entraFold, 4),
      },
      length,
      minLength: 8,
      maxLength: 256,
      rows: [
        { key: 'rule.lengthRange', vars: { min: 8, max: 256 }, rule: 'length' },
        { key: 'rule.classes', vars: { n: 3, of: 4 }, rule: 'classes' },
        { key: 'rule.entraChars', rule: 'alphabet' },
        { key: 'rule.noNames', rule: 'names', active: names !== '' },
      ],
    };
  },
  docsUrl: 'https://learn.microsoft.com/en-us/entra/identity/authentication/concept-sspr-policy',
  note: true,
});

// ---------------------------------------------------------------- SQL Server CHECK_POLICY = ON

/** SQL Server CHECK_POLICY = ON, for a password that must not contain `login`. */
export function sqlServerSpec(destination: ContextId, login: string): Spec {
  return {
    ...compose([LOWER, UPPER, DIGITS, SQL_SPECIAL], 3, destination),
    ...noTokens,
    // "doesn't contain the account name" (any length, any case: stricter), and none of the listed words
    // anywhere in it (the page says "any of the following"; containing them is the stricter reading).
    tokens: [...tokens([login], 'login', lowerFold, 1), ...tokens(SQL_WORDS, 'words', lowerFold, 1)],
  };
}

const sqlServer = policyGenerator<WithDestination>({
  id: 'policy-sqlserver',
  // "at least eight characters long" and "can be up to 128 characters long".
  params: { length: lengthParam(8, 128), destination: destinationParam },
  defaults: { length: 16, destination: 'none' },
  localInputs: [{ id: 'login', labelKey: 'input.login' }],
  build: ({ length, destination }, local) => {
    const login = input(local, 'login');
    return {
      spec: sqlServerSpec(destination, login),
      length,
      minLength: 8,
      maxLength: 128,
      rows: [
        { key: 'rule.lengthRange', vars: { min: 8, max: 128 }, rule: 'length' },
        { key: 'rule.classes', vars: { n: 3, of: 4 }, rule: 'classes' },
        { key: 'rule.noSingleQuote', rule: 'alphabet' },
        { key: 'rule.noLogin', rule: 'login', active: login !== '' },
        { key: 'rule.noSqlWords', rule: 'words' },
      ],
    };
  },
  docsUrl: 'https://learn.microsoft.com/en-us/sql/relational-databases/security/password-policy',
  note: true,
});

// ---------------------------------------------------------------- Oracle, no verify function

const LETTERS = union(LOWER, UPPER);

const oracle = policyGenerator<WithDestination>({
  id: 'policy-oracle',
  // "Passwords can be at most 30 bytes long." These are ASCII, one byte each. The 8 minimum is this app's floor.
  params: { length: lengthParam(8, 30), destination: destinationParam },
  defaults: { length: 20, destination: 'none' },
  build: ({ length, destination }) => ({
    // Usable without double quotes: a non-alphabetic start, or any character other than letters, digits,
    // _ $ and #, requires them.
    spec: { ...compose([LETTERS, DIGITS, ORACLE_UNQUOTED_EXTRA], 0, destination, LETTERS), ...noTokens },
    length,
    minLength: 8,
    maxLength: 30,
    rows: [
      { key: 'rule.maxLength', vars: { n: 30 }, rule: 'length' },
      { key: 'rule.startsWithLetter', rule: 'first' },
      { key: 'rule.oracleUnquoted', rule: 'alphabet' },
    ],
  }),
  docsUrl: [{ url: 'https://docs.oracle.com/en/database/oracle/oracle-database/19/dbseg/minimum-requirements-passwords.html', labelKey: 'docs.oracle19c' }],
  note: true,
});

// ---------------------------------------------------------------- Oracle ora12c_verify_function

/** ora12c_verify_function, for user `user` of database `db`. */
export function oracle12cSpec(destination: ContextId, user: string, db: string): Spec {
  return {
    // "at least one numeric and one alphabetic character" and "at least 1 special character".
    ...compose([LETTERS, DIGITS, ORACLE_SPECIAL], 3, destination),
    ...noTokens,
    // "not the same as the user name or the user name reversed", "not the same as the database name":
    // refused as substrings in any case (stricter). "does not contain the word oracle".
    tokens: [
      ...tokens([user, [...user].reverse().join('')], 'username', lowerFold, 1),
      ...tokens([db], 'database', lowerFold, 1),
      ...tokens(['oracle'], 'oracle', lowerFold, 1),
    ],
  };
}

const oracle12c = policyGenerator<WithDestination>({
  id: 'policy-oracle-12c',
  // "no fewer than 8 characters", and still at most 30 bytes.
  params: { length: lengthParam(8, 30), destination: destinationParam },
  defaults: { length: 20, destination: 'none' },
  localInputs: [
    { id: 'username', labelKey: 'input.oracleUser' },
    { id: 'database', labelKey: 'input.database' },
  ],
  build: ({ length, destination }, local) => {
    const user = input(local, 'username');
    const db = input(local, 'database');
    return {
      spec: oracle12cSpec(destination, user, db),
      length,
      minLength: 8,
      maxLength: 30,
      rows: [
        { key: 'rule.lengthRange', vars: { min: 8, max: 30 }, rule: 'length' },
        { key: 'rule.oracleClasses', rule: 'classes' },
        { key: 'rule.noDoubleQuote', rule: 'alphabet' },
        { key: 'rule.noOracleUser', rule: 'username', active: user !== '' },
        { key: 'rule.noDatabase', rule: 'database', active: db !== '' },
        { key: 'rule.noOracleWord', rule: 'oracle' },
      ],
    };
  },
  docsUrl: [{ url: 'https://docs.oracle.com/en/database/oracle/oracle-database/19/dbseg/managing-complexity-passwords.html', labelKey: 'docs.oracle19c' }],
  note: true,
});

// ---------------------------------------------------------------- custom builder

const START = ['any', 'letter', 'lower', 'upper', 'digit', 'symbol'] as const;
type Start = (typeof START)[number];
const START_SETS: Record<Start, string | undefined> = {
  any: undefined,
  letter: LETTERS,
  lower: LOWER,
  upper: UPPER,
  digit: DIGITS,
  symbol: SYMBOLS,
};

type CustomParams = WithDestination & {
  minLength: number;
  maxLength: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
  forbidden: string;
  maxRun: number;
  startsWith: Start;
};

const CLASS_KEYS = ['lower', 'upper', 'digits', 'symbols'] as const;
const CLASS_SETS = { lower: LOWER, upper: UPPER, digits: DIGITS, symbols: SYMBOLS };

const custom = policyGenerator<CustomParams>({
  id: 'policy-custom',
  params: {
    length: lengthParam(1, 256),
    minLength: { kind: 'number', labelKey: 'param.minLength', min: 1, max: 256 },
    maxLength: { kind: 'number', labelKey: 'param.maxLength', min: 1, max: 256 },
    lower: toggle('lower'),
    upper: toggle('upper'),
    digits: toggle('digits'),
    symbols: toggle('symbols'),
    forbidden: { kind: 'text', labelKey: 'param.forbidden', maxLength: 94, pattern: /^[\x21-\x7e]*$/ },
    maxRun: { kind: 'number', labelKey: 'param.maxRun', min: 0, max: 16 },
    startsWith: { kind: 'select', labelKey: 'param.startsWith', options: START, optionKeyPrefix: 'option.startsWith' },
    destination: destinationParam,
  },
  defaults: {
    length: 16,
    minLength: 12,
    maxLength: 64,
    lower: true,
    upper: true,
    digits: true,
    symbols: true,
    forbidden: '',
    maxRun: 0,
    startsWith: 'any',
    destination: 'none',
  },
  build: (p) => {
    const chosen = CLASS_KEYS.filter((k) => p[k]);
    if (chosen.length === 0) throw new RangeError('select at least one character class');
    // Every chosen class is required; a class the forbidden characters empty cannot be satisfied.
    const classes = chosen.map((k) => exclude(CLASS_SETS[k], p.forbidden));
    if (classes.some((c) => c.length === 0)) throw new RangeError('a required class has no characters left');
    const composed = compose(classes, classes.length, p.destination, START_SETS[p.startsWith]);
    return {
      spec: { ...composed, tokens: [], fold: lowerFold, maxRun: p.maxRun === 0 ? Infinity : p.maxRun },
      length: p.length,
      minLength: p.minLength,
      maxLength: p.maxLength,
      rows: [
        { key: 'rule.lengthRange', vars: { min: p.minLength, max: p.maxLength }, rule: 'length' },
        ...chosen.map((k, i) => ({ key: `rule.has.${k}`, rule: `class:${i}` })),
        ...(p.forbidden ? [{ key: 'rule.noForbidden', vars: { chars: p.forbidden }, rule: 'alphabet' }] : []),
        ...(p.maxRun > 0 ? [{ key: 'rule.maxRun', vars: { n: p.maxRun }, rule: 'run' }] : []),
        ...(p.startsWith !== 'any' ? [{ key: `rule.startsWith.${p.startsWith}`, rule: 'first' }] : []),
      ],
    };
  },
});

export const policyGenerators = [ad, entra, sqlServer, oracle, oracle12c, custom];
