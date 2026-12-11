// Bulk export: many values, or username + password pairs, as CSV or JSON text. Pure: the page turns the text into
// a Blob and a download; nothing leaves the browser.

import type { GeneratorDef, LocalInputs, Params } from './generator';

type AnyGenerator = GeneratorDef<Params>;

export const BULK_MAX = 1000;
export const USERNAME_MAX = 256;

/** Cells a spreadsheet would read as a formula (or as a DDE trick, for tab and CR) when they start with these. */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * One CSV cell. A leading = + - @, tab or CR gets a ' prefix (OWASP "CSV Injection"), then the cell is quoted when
 * RFC 4180 requires it: "Fields containing line breaks (CRLF), double quotes, and commas should be enclosed in
 * double-quotes", with each embedded double quote doubled.
 */
export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** RFC 4180: CRLF between records and after the last one; the first record is the header. */
export function toCsv(header: readonly string[], rows: readonly (readonly string[])[]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** One name per line, trimmed; blank lines skipped. Throws RangeError past the limits. */
export function parseUsernames(text: string): string[] {
  const names = text
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '');
  if (names.length > BULK_MAX) throw new RangeError(`at most ${BULK_MAX} usernames`);
  if (names.some((n) => n.length > USERNAME_MAX)) throw new RangeError(`a username is longer than ${USERNAME_MAX} characters`);
  return names;
}

/** Local inputs that name the account a password is for; each pair's username goes into them. */
const ACCOUNT_INPUTS = ['username', 'login'];

export type BulkFormat = 'csv' | 'json';

/**
 * CSV for Excel: a UTF-8 byte order mark (EF BB BF) first, which Excel needs to read the file as UTF-8 rather than
 * the local code page. Off by default: RFC 4180 readers and most scripts take the mark as part of the first cell.
 */
const BOM = '\uFEFF';
const csv = (text: string, bom: boolean): string => (bom ? BOM + text : text);

export function bulkValues(gen: AnyGenerator, params: Params, local: LocalInputs, count: number, format: BulkFormat, bom = false): string {
  if (!Number.isInteger(count) || count < 1 || count > BULK_MAX) throw new RangeError(`count must be 1 to ${BULK_MAX}`);
  const values = Array.from({ length: count }, () => gen.generate(params, local));
  return format === 'csv' ? csv(toCsv(['value'], values.map((v) => [v])), bom) : `${JSON.stringify(values, null, 2)}\n`;
}

export function bulkPairs(gen: AnyGenerator, params: Params, local: LocalInputs, usernames: readonly string[], format: BulkFormat, bom = false): string {
  if (usernames.length < 1) throw new RangeError('enter at least one username');
  const accountInputs = (gen.localInputs ?? []).map((i) => i.id).filter((id) => ACCOUNT_INPUTS.includes(id));
  const pairs = usernames.map((username) => {
    // A policy that avoids the account name avoids this one.
    const forUser = { ...local, ...Object.fromEntries(accountInputs.map((id) => [id, username])) };
    return { username, password: gen.generate(params, forUser) };
  });
  return format === 'csv'
    ? csv(toCsv(['username', 'password'], pairs.map((p) => [p.username, p.password])), bom)
    : `${JSON.stringify(pairs, null, 2)}\n`;
}
