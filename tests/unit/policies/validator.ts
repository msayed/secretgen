// Policy checks written straight from the official pages, independently of src/core/policies: no import from
// there, and every character list is typed out again here. A generator bug cannot hide behind a shared helper.

const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';

const has = (pw: string, set: string): boolean => [...pw].some((c) => set.includes(c));
const only = (pw: string, set: string): boolean => [...pw].every((c) => set.includes(c));
const groups = (pw: string, sets: string[]): number => sets.filter((s) => has(pw, s)).length;
const contains = (pw: string, text: string): boolean => pw.toLowerCase().includes(text.toLowerCase());

export type Check = (pw: string, names: Record<string, string>) => string[];

/** learn.microsoft.com … password-must-meet-complexity-requirements */
export const adCheck: Check = (pw, { username = '', displayName = '' }) => {
  const special = '\'-!"#$%&()*,./:;?@[]^_`{|}~+<=>';
  const errors: string[] = [];
  if (pw.length < 8 || pw.length > 128) errors.push('length');
  if (!only(pw, LOWER + UPPER + DIGITS + special)) errors.push('chars');
  if (groups(pw, [UPPER, LOWER, DIGITS, special]) < 3) errors.push('groups');
  if (username.trim().length >= 3 && contains(pw, username.trim())) errors.push('username');
  for (const token of displayName.split(/[,.\-_ #\t]/)) if (token.length >= 3 && contains(pw, token)) errors.push('displayName');
  return errors;
};

/** learn.microsoft.com … concept-sspr-policy and concept-password-ban-bad */
export const entraCheck: Check = (pw, { names = '' }) => {
  const special = '@#$%^&*-_!+=[]{}|\\:\',.?/`~"();<>';
  const normalise = (s: string): string =>
    s
      .toLowerCase()
      .replaceAll('0', 'o')
      .replaceAll('1', 'l')
      .replaceAll('$', 's')
      .replaceAll('@', 'a');
  const errors: string[] = [];
  if (pw.length < 8 || pw.length > 256) errors.push('length');
  if (!only(pw, LOWER + UPPER + DIGITS + special)) errors.push('chars');
  if (groups(pw, [UPPER, LOWER, DIGITS, special]) < 3) errors.push('groups');
  for (const name of names.split(/[^\p{L}\p{N}]/u)) if (name.length >= 4 && normalise(pw).includes(normalise(name))) errors.push('names');
  return errors;
};

/** learn.microsoft.com … password-policy and create-login-transact-sql */
export const sqlCheck: Check = (pw, { login = '' }) => {
  const special = '-!"#$%&()*,./:;?@[]^_`{|}~+<=>';
  const errors: string[] = [];
  if (pw.length < 8 || pw.length > 128) errors.push('length');
  if (pw.includes("'")) errors.push('quote');
  if (!only(pw, LOWER + UPPER + DIGITS + special)) errors.push('chars');
  if (groups(pw, [UPPER, LOWER, DIGITS, special]) < 3) errors.push('groups');
  if (login.trim() && contains(pw, login.trim())) errors.push('login');
  for (const word of ['password', 'admin', 'administrator', 'sa', 'sysadmin']) if (contains(pw, word)) errors.push('word');
  return errors;
};

/** docs.oracle.com … minimum-requirements-passwords.html and CREATE-USER.html */
export const oracleCheck: Check = (pw) => {
  const errors: string[] = [];
  if (pw.length < 8 || new TextEncoder().encode(pw).length > 30) errors.push('length');
  if (!/^[A-Za-z][A-Za-z0-9_$#]*$/.test(pw)) errors.push('unquoted');
  return errors;
};

/** docs.oracle.com … managing-complexity-passwords.html (ora12c_verify_function) */
export const oracle12cCheck: Check = (pw, { username = '', database = '' }) => {
  const special = '\'~!@#$%^&*()_-+={}[]\\/<>,.;?:|';
  const errors: string[] = [];
  if (pw.length < 8 || new TextEncoder().encode(pw).length > 30) errors.push('length');
  if (pw.includes('"')) errors.push('quote');
  if (!only(pw, LOWER + UPPER + DIGITS + special)) errors.push('chars');
  if (!has(pw, LOWER + UPPER) || !has(pw, DIGITS) || !has(pw, special)) errors.push('groups');
  const user = username.trim();
  if (user && (contains(pw, user) || contains(pw, [...user].reverse().join('')))) errors.push('username');
  if (database.trim() && contains(pw, database.trim())) errors.push('database');
  if (contains(pw, 'oracle')) errors.push('oracle');
  return errors;
};

export interface CustomRules {
  minLength: number;
  maxLength: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
  forbidden: string;
  maxRun: number;
  startsWith: string;
}

export function customCheck(pw: string, r: CustomRules): string[] {
  const symbols = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';
  const errors: string[] = [];
  if (pw.length < r.minLength || pw.length > r.maxLength) errors.push('length');
  const sets = [r.lower && LOWER, r.upper && UPPER, r.digits && DIGITS, r.symbols && symbols].filter((s): s is string => !!s);
  if (!only(pw, sets.join(''))) errors.push('chars');
  if (sets.some((s) => !has(pw, s))) errors.push('groups');
  if (has(pw, r.forbidden)) errors.push('forbidden');
  if (r.maxRun > 0 && new RegExp(`(.)\\1{${r.maxRun}}`, 's').test(pw)) errors.push('run');
  const first = { any: LOWER + UPPER + DIGITS + symbols, letter: LOWER + UPPER, lower: LOWER, upper: UPPER, digit: DIGITS, symbol: symbols }[r.startsWith] ?? '';
  if (!first.includes(pw.charAt(0))) errors.push('start');
  return errors;
}
