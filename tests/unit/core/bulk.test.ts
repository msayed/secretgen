import { describe, expect, it } from 'vitest';
import { BULK_MAX, bulkPairs, bulkValues, csvCell, parseUsernames, toCsv } from '../../../src/core/bulk';
import { getGenerator } from '../../../src/registry';
import { sqlCheck } from '../policies/validator';

/** RFC 4180 reader, written from the grammar: quoted fields may hold , " (doubled) CR and LF; records end in CRLF. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let i = 0;
  while (i < text.length) {
    let cell = '';
    if (text[i] === '"') {
      i++;
      for (;;) {
        if (text[i] === '"' && text[i + 1] === '"') {
          cell += '"';
          i += 2;
        } else if (text[i] === '"') {
          i++;
          break;
        } else if (i >= text.length) throw new Error('unterminated quoted field');
        else cell += text[i++];
      }
    } else {
      while (i < text.length && text[i] !== ',' && text[i] !== '\r') {
        if (text[i] === '"' || text[i] === '\n') throw new Error(`bare ${JSON.stringify(text[i])} in an unquoted field`);
        cell += text[i++];
      }
    }
    row.push(cell);
    if (text[i] === ',') i++;
    else if (text.startsWith('\r\n', i)) {
      rows.push(row);
      row = [];
      i += 2;
    } else throw new Error(`unexpected ${JSON.stringify(text[i])} after a field`);
  }
  expect(row).toEqual([]); // the last record ends in CRLF
  return rows;
}

/** What a careful importer does with a cell this module protected: drop the ' it added. */
const unprotect = (cell: string): string => (/^'[=+\-@\t\r]/.test(cell) ? cell.slice(1) : cell);

const HOSTILE = ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\tx', '\rx', '=HYPERLINK("http://x","a,b")', 'a,b', 'say "hi"', 'line\nbreak', 'cr\r\nlf', "'already", ' =not-first', 'plain', '', 'é 中'];

describe('csvCell', () => {
  it('prefixes cells that start like a formula, and only those', () => {
    for (const v of ['=1', '+1', '-1', '@1', '\t1', '\r1']) expect(csvCell(v).replace(/^"/, '').startsWith("'"), JSON.stringify(v)).toBe(true);
    for (const v of ['a=1', ' =1', "'x", '1-', 'x@y']) expect(csvCell(v).replace(/^"/, '').startsWith("'"), JSON.stringify(v)).toBe(v.startsWith("'"));
  });

  it('quotes per RFC 4180 only when needed', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('a\nb')).toBe('"a\nb"');
    expect(csvCell('=a,"b"')).toBe(`"'=a,""b"""`);
  });

  it('protects Base64 keys that start with +', () => expect(csvCell('+abc/def==')).toBe("'+abc/def=="));
});

describe('toCsv', () => {
  it('round-trips hostile cells through an RFC 4180 reader', () => {
    const rows = HOSTILE.map((v, i) => [String(i), v]);
    const parsed = parseCsv(toCsv(['n', 'value'], rows));
    expect(parsed[0]).toEqual(['n', 'value']);
    expect(parsed.slice(1).map(([n, v]) => [n, unprotect(v ?? '')])).toEqual(rows);
    // No cell, once read back, starts with a formula character.
    for (const [, v] of parsed.slice(1)) expect(v ?? '').not.toMatch(/^[=+\-@\t\r]/);
  });
});

describe('bulkValues', () => {
  it('writes N generated values as CSV and as JSON', () => {
    const gen = getGenerator('base64-32');
    const csv = parseCsv(bulkValues(gen, gen.defaults, {}, 200, 'csv'));
    expect(csv[0]).toEqual(['value']);
    expect(csv).toHaveLength(201);
    const values = csv.slice(1).map(([v]) => unprotect(v ?? ''));
    for (const v of values) expect(v).toMatch(/^[A-Za-z0-9+/]{43}=$/);
    expect(new Set(values).size).toBe(200);
    const json = JSON.parse(bulkValues(gen, gen.defaults, {}, 5, 'json')) as unknown;
    expect(Array.isArray(json) && json.length === 5 && json.every((v) => typeof v === 'string')).toBe(true);
  });

  it('enforces 1 to BULK_MAX', () => {
    const gen = getGenerator('hex');
    expect(() => bulkValues(gen, gen.defaults, {}, 0, 'csv')).toThrow(RangeError);
    expect(() => bulkValues(gen, gen.defaults, {}, BULK_MAX + 1, 'csv')).toThrow(RangeError);
    expect(parseCsv(bulkValues(gen, gen.defaults, {}, BULK_MAX, 'csv'))).toHaveLength(BULK_MAX + 1);
  });
});

describe('Excel-compatible CSV', () => {
  const bytes = (text: string): number[] => [...new TextEncoder().encode(text).slice(0, 3)];
  const gen = getGenerator('hex');

  it('starts with EF BB BF only when the option is on', () => {
    expect(bytes(bulkValues(gen, gen.defaults, {}, 3, 'csv', true))).toEqual([0xef, 0xbb, 0xbf]);
    expect(bytes(bulkPairs(gen, gen.defaults, {}, ['ab'], 'csv', true))).toEqual([0xef, 0xbb, 0xbf]);
    for (const text of [bulkValues(gen, gen.defaults, {}, 3, 'csv'), bulkValues(gen, gen.defaults, {}, 3, 'csv', false), bulkPairs(gen, gen.defaults, {}, ['ab'], 'csv')]) {
      // Off: the file starts with the header's own bytes ("val" or "use").
      expect([[0x76, 0x61, 0x6c], [0x75, 0x73, 0x65]]).toContainEqual(bytes(text));
    }
  });

  it('never adds a BOM to JSON', () => {
    const text = bulkValues(gen, gen.defaults, {}, 3, 'json', true);
    expect(text.startsWith('[')).toBe(true);
  });

  it('leaves the CSV after the mark unchanged', () => {
    const plain = bulkPairs(getGenerator('strong'), getGenerator('strong').defaults, {}, ['=x'], 'csv');
    const header = plain.split('\r\n')[0];
    const withBom = bulkPairs(getGenerator('strong'), getGenerator('strong').defaults, {}, ['=x'], 'csv', true);
    expect(withBom.slice(1).split('\r\n')[0]).toBe(header);
    expect(parseCsv(withBom.slice(1))[1]?.[0]).toBe("'=x");
  });
});

describe('bulkPairs', () => {
  it('parses one username per line, trimmed, without blanks', () => {
    expect(parseUsernames(' alice \r\n\nbob\r  \n=carol')).toEqual(['alice', 'bob', '=carol']);
    expect(() => parseUsernames('x\n'.repeat(BULK_MAX + 1))).toThrow(RangeError);
    expect(() => parseUsernames('a'.repeat(257))).toThrow(RangeError);
  });

  it('pairs each username with a password, escaping hostile usernames', () => {
    const gen = getGenerator('strong');
    const users = ['alice', '=cmd|calc', 'o"brien, jr', '@admin', '-1+1'];
    const parsed = parseCsv(bulkPairs(gen, gen.defaults, {}, users, 'csv'));
    expect(parsed[0]).toEqual(['username', 'password']);
    expect(parsed.slice(1).map(([u]) => unprotect(u ?? ''))).toEqual(users);
    const json = JSON.parse(bulkPairs(gen, gen.defaults, {}, users, 'json')) as { username: string; password: string }[];
    expect(json.map((p) => p.username)).toEqual(users);
    expect(new Set(json.map((p) => p.password)).size).toBe(users.length);
  });

  it('keeps each username out of its own password under a policy', () => {
    const gen = getGenerator('policy-sqlserver');
    const users = Array.from({ length: 200 }, (_, i) => `u${i % 10}`); // two characters: often in a random draw
    const pairs = JSON.parse(bulkPairs(gen, { ...gen.defaults, length: 8 }, {}, users, 'json')) as { username: string; password: string }[];
    for (const { username, password } of pairs) expect(sqlCheck(password, { login: username })).toEqual([]);
  });

  it('needs at least one username', () => {
    const gen = getGenerator('strong');
    expect(() => bulkPairs(gen, gen.defaults, {}, [], 'csv')).toThrow(RangeError);
  });
});
