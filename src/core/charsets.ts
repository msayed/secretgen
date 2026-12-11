export const LOWER = 'abcdefghijklmnopqrstuvwxyz';
export const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const DIGITS = '0123456789';
/** OWASP "special characters" list, without space. */
export const SYMBOLS = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';
/** Characters easily confused when read or typed. */
export const AMBIGUOUS = 'Il1|O0o';

/** Union of the given sets, de-duplicated, order preserved. */
export function union(...sets: readonly string[]): string {
  return [...new Set(sets.flatMap((s) => [...s]))].join('');
}

/** `set` without any character that appears in `excluded`. */
export function exclude(set: string, excluded: string): string {
  const bad = new Set(excluded);
  return [...set].filter((c) => !bad.has(c)).join('');
}
