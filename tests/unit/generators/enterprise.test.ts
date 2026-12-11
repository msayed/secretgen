import { describe, expect, it } from 'vitest';
import { fromBase64 } from '../../../src/core/encoding';
import { formatValue, isNameValid } from '../../../src/core/formats';
import { LOGIN_PLACEHOLDER, ORACLE_USER_PLACEHOLDER, alterUserStatement, createLoginStatement, machineKeyElement } from '../../../src/core/generators/enterprise';
import { oracle12cSpec, sqlServerSpec } from '../../../src/core/policies';
import { entropyBits } from '../../../src/core/policies/engine';
import { oracleIdentifier, oraclePassword, tsqlBracket, tsqlString, xmlAttribute } from '../../../src/core/snippets';
import { getGenerator } from '../../../src/registry';
import { hasPwsh, pwsh } from '../helpers/shells';
import { oracle12cCheck, sqlCheck } from '../policies/validator';

const SAMPLES = 2_000;
const HOSTILE = ["'", "''", "x'; DROP LOGIN sa; --", ']', ']]', 'a]b[c', '"', '\\', '$(x)', '&lt;', '<a b="c">', 'é ü 中', 'line\nbreak', 'tab\there'];

// ------------------------------------------------------------------ independent readers, from the quoted docs

/** Reads a T-SQL '…' literal at `at`: a quote ends it unless doubled. Returns [text, index after it]. */
function readTsqlString(s: string, at: number): [string, number] {
  expect(s[at]).toBe("'");
  let out = '';
  for (let i = at + 1; i < s.length; i++) {
    if (s[i] !== "'") out += s[i];
    else if (s[i + 1] === "'") out += s[i++];
    else return [out, i + 1];
  }
  throw new Error('unterminated string');
}

/** Reads a T-SQL [identifier] at `at`: ] ends it unless doubled. */
function readTsqlBracket(s: string, at: number): [string, number] {
  expect(s[at]).toBe('[');
  let out = '';
  for (let i = at + 1; i < s.length; i++) {
    if (s[i] !== ']') out += s[i];
    else if (s[i + 1] === ']') out += s[i++];
    else return [out, i + 1];
  }
  throw new Error('unterminated identifier');
}

function parseCreateLogin(sql: string): { login: string; password: string } {
  expect(sql.startsWith('CREATE LOGIN [')).toBe(true);
  const [login, a] = readTsqlBracket(sql, 'CREATE LOGIN '.length);
  expect(sql.slice(a, a + ' WITH PASSWORD = '.length)).toBe(' WITH PASSWORD = ');
  const [password, b] = readTsqlString(sql, a + ' WITH PASSWORD = '.length);
  expect(sql.slice(b)).toBe(', CHECK_POLICY = ON;');
  return { login, password };
}

/** Oracle: "neither quoted nor nonquoted identifiers can contain double quotation marks", so the first " ends it. */
function parseAlterUser(sql: string): { user: string; password: string } {
  const m = /^ALTER USER "([^"]*)" IDENTIFIED BY "([^"]*)";$/.exec(sql);
  if (!m) throw new Error(`not an ALTER USER statement: ${sql}`);
  return { user: m[1] ?? '', password: m[2] ?? '' };
}

/** Parses XML with .NET's XmlDocument and returns each attribute of the root, as UTF-8 Base64 to survive the pipe. */
function dotnetAttributes(xml: string, names: string[]): string[] {
  const b64 = Buffer.from(xml, 'utf8').toString('base64');
  const out = pwsh(
    `$x = [xml][Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))\n` +
      names.map((n) => `[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($x.DocumentElement.GetAttribute('${n}')))`).join('\n'),
  );
  return out
    .trim()
    .split(/\r?\n/)
    .map((l) => Buffer.from(l, 'base64').toString('utf8'));
}

// ------------------------------------------------------------------ escapers

describe('T-SQL escaping', () => {
  it.each(HOSTILE)('string literal round-trips %j', (v) => expect(readTsqlString(tsqlString(v), 0)).toEqual([v, tsqlString(v).length]));
  it('doubles quotes exactly as the docs show', () => expect(tsqlString("O'Brien")).toBe("'O''Brien'"));

  it.each(HOSTILE.filter((h) => !/[\n\t]/.test(h)))('bracket identifier round-trips %j', (v) => {
    expect(readTsqlBracket(tsqlBracket(v), 0)).toEqual([v, tsqlBracket(v).length]);
  });
  it('matches QUOTENAME', () => expect(tsqlBracket('abc[]def')).toBe('[abc[]]def]'));
  it('refuses empty, over-long and control or format characters', () => {
    expect(tsqlBracket('a'.repeat(128))).toHaveLength(130);
    for (const bad of ['', 'a'.repeat(129), 'a\nb', 'a\u0000', 'adm‮in', 'a​b']) expect(() => tsqlBracket(bad), JSON.stringify(bad)).toThrow(RangeError);
  });
  it('CREATE LOGIN parses back to the exact login and password for hostile input', () => {
    for (const login of HOSTILE.filter((h) => !/[\n\t]/.test(h))) {
      for (const password of HOSTILE) expect(parseCreateLogin(createLoginStatement(login, password))).toEqual({ login, password });
    }
  });
});

describe('Oracle escaping', () => {
  it('upper-cases names that are valid unquoted, so the quoted form means the same user', () => {
    expect(oracleIdentifier('scott')).toBe('"SCOTT"');
    expect(oracleIdentifier('app_user$1#')).toBe('"APP_USER$1#"');
    expect(oracleIdentifier('select')).toBe('"SELECT"'); // a reserved word works quoted
  });
  it('keeps other names exactly, quoted', () => {
    for (const n of ['my user', '1abc', 'ab-c', "o'brien", 'é', 'a;b--c']) expect(oracleIdentifier(n)).toBe(`"${n}"`);
  });
  it('refuses double quotes, null, controls, format characters and more than 128 bytes', () => {
    expect(oracleIdentifier('a'.repeat(128))).toHaveLength(130);
    for (const bad of ['', 'a"b', 'a\u0000', 'a\nb', 'x‮', 'a'.repeat(129), 'é'.repeat(65)]) expect(() => oracleIdentifier(bad), JSON.stringify(bad)).toThrow(RangeError);
  });
  it('quotes passwords and refuses the two characters Oracle excludes', () => {
    for (const p of ["'", "x'; --", '\\', '$(x)', ';', 'é']) expect(oraclePassword(p)).toBe(`"${p}"`);
    for (const bad of ['a"b', 'a\rb', 'a\nb', '', 'a'.repeat(31)]) expect(() => oraclePassword(bad), JSON.stringify(bad)).toThrow(RangeError);
  });
  it('ALTER USER parses back to the exact user and password', () => {
    for (const user of ['my user', "o'brien", 'a;b--c']) {
      for (const password of ["x'; DROP USER sys; --", '\\$&|', 'é']) {
        expect(parseAlterUser(alterUserStatement(user, password))).toEqual({ user, password });
      }
    }
  });
});

describe('XML attribute escaping', () => {
  const values = ['&', '<', '>', '"', "'", '&amp;', '"/><evil x="', 'a\tb\nc\rd', 'é 中', ']]>'];
  it('escapes markup characters', () => expect(xmlAttribute('<a href="x">&\'')).toBe('"&lt;a href=&quot;x&quot;&gt;&amp;&apos;"'));
  it('refuses characters XML 1.0 cannot hold', () => expect(() => xmlAttribute('a\u0001')).toThrow(RangeError));
  it.skipIf(!hasPwsh)('.NET XmlDocument reads every hostile value back exactly', () => {
    const xml = `<r ${values.map((v, i) => `a${i}=${xmlAttribute(v)}`).join(' ')} />`;
    expect(dotnetAttributes(xml, values.map((_, i) => `a${i}`))).toEqual(values);
  });
});

// ------------------------------------------------------------------ generators

describe('machine-key', () => {
  const gen = getGenerator('machine-key');
  const SHAPE = /^<machineKey validationKey="([0-9A-F]{64})" decryptionKey="([0-9A-F]{64})" validation="HMACSHA256" decryption="AES" \/>$/;

  it('is one element with two 256-bit hex keys', () => {
    for (let i = 0; i < SAMPLES; i++) expect(gen.generate({})).toMatch(SHAPE);
  });
  it('reports 512 bits and never repeats a key', () => {
    expect(gen.entropyBits({})).toBe(512);
    const keys = new Set(Array.from({ length: SAMPLES }, () => gen.generate({})).flatMap((v) => (SHAPE.exec(v) ?? []).slice(1)));
    expect(keys.size).toBe(2 * SAMPLES);
  });
  it.skipIf(!hasPwsh)('parses in .NET to the same keys', () => {
    const v = gen.generate({});
    const [, validation, decryption] = SHAPE.exec(v) ?? [];
    expect(dotnetAttributes(v, ['validationKey', 'decryptionKey', 'validation', 'decryption'])).toEqual([validation, decryption, 'HMACSHA256', 'AES']);
  });
  it('escapes whatever keys it is given', () => expect(machineKeyElement('"/>', '&')).toContain('validationKey="&quot;/&gt;" decryptionKey="&amp;"'));
});

describe('aspnet-signing-key', () => {
  const gen = getGenerator('aspnet-signing-key');
  it.each([32, 64])('%i bytes: standard Base64 of that many random bytes', (bytes) => {
    const seen = new Set<string>();
    for (let i = 0; i < SAMPLES; i++) {
      const v = gen.generate({ bytes });
      expect(v).toMatch(/^[A-Za-z0-9+/]+=*$/);
      expect(fromBase64(v)).toHaveLength(bytes);
      seen.add(v);
    }
    expect(seen.size).toBe(SAMPLES);
    expect(gen.entropyBits({ bytes })).toBe(bytes * 8);
  });
  it('rejects other sizes', () => expect(() => gen.generate({ bytes: 16 })).toThrow(RangeError));
  it('terminal matches the shape only for 32 bytes', () => {
    expect(gen.terminal?.({ bytes: 32 })).toBe('openssl rand -base64 32');
    expect(gen.terminal?.({ bytes: 64 })).toBeNull();
  });
  it('offers the C# SymmetricSecurityKey snippet first', () => expect(gen.formats?.[0]).toBe('symmetric-key'));
  it('builds the snippet with a verbatim string and a safe variable name', () => {
    const name = 'ASPNET_SIGNING_KEY';
    expect(formatValue('symmetric-key', 'q+/=', name)).toBe('var signingKey = new SymmetricSecurityKey(Convert.FromBase64String(@"q+/="));');
    expect(formatValue('symmetric-key', 'a"b', name, 'jwtKey')).toBe('var jwtKey = new SymmetricSecurityKey(Convert.FromBase64String(@"a""b"));');
    expect(formatValue('symmetric-key', 'x', name, 'class')).toBe('var @class = new SymmetricSecurityKey(Convert.FromBase64String(@"x"));');
    for (const bad of ['a b', '1x', 'x;y', 'a‮b', '"', 'x)']) expect(isNameValid('symmetric-key', bad), bad).toBe(false);
  });
});

describe('sql-master-key', () => {
  const gen = getGenerator('sql-master-key');
  it('is a CREATE MASTER KEY statement whose password passes the SQL Server policy', () => {
    for (let i = 0; i < SAMPLES; i++) {
      const v = gen.generate(gen.defaults);
      const prefix = 'CREATE MASTER KEY ENCRYPTION BY PASSWORD = ';
      expect(v.startsWith(prefix)).toBe(true);
      const [password, end] = readTsqlString(v, prefix.length);
      expect(v.slice(end)).toBe(';');
      expect(password).toHaveLength(24);
      expect(sqlCheck(password, {})).toEqual([]);
    }
  });
  it('reports the exact policy entropy of the password', () => {
    for (const length of [8, 24, 128]) expect(gen.entropyBits({ length })).toBe(entropyBits(length, sqlServerSpec('none', '')));
  });
  it('rejects lengths outside 8–128', () => {
    expect(() => gen.generate({ length: 7 })).toThrow(RangeError);
    expect(() => gen.generate({ length: 129 })).toThrow(RangeError);
  });
});

describe('sql-login', () => {
  const gen = getGenerator('sql-login');
  it('uses the placeholder until a login is typed', () => expect(parseCreateLogin(gen.generate(gen.defaults)).login).toBe(LOGIN_PLACEHOLDER));
  it('puts the typed login in brackets and keeps it out of the password', () => {
    const login = 'Ab'; // short, so a random password would often contain it
    for (let i = 0; i < SAMPLES; i++) {
      const parsed = parseCreateLogin(gen.generate({ length: 8 }, { login }));
      expect(parsed.login).toBe(login);
      expect(sqlCheck(parsed.password, { login })).toEqual([]);
    }
    expect(gen.entropyBits({ length: 8 }, { login })).toBe(entropyBits(8, sqlServerSpec('none', login)));
  });
  it('escapes a hostile login and refuses one it cannot write', () => {
    expect(parseCreateLogin(gen.generate(gen.defaults, { login: "x]; DROP LOGIN sa; --'" })).login).toBe("x]; DROP LOGIN sa; --'");
    expect(() => gen.generate(gen.defaults, { login: 'adm‮in' })).toThrow(RangeError);
  });
});

describe('oracle-alter-user', () => {
  const gen = getGenerator('oracle-alter-user');
  it('uses the placeholder until a user is typed', () => expect(parseAlterUser(gen.generate(gen.defaults)).user).toBe(ORACLE_USER_PLACEHOLDER));
  it('quotes the password and passes ora12c_verify_function with the user and database avoided', () => {
    const names = { username: 'Ab1', database: 'x9' };
    for (let i = 0; i < SAMPLES; i++) {
      const { user, password } = parseAlterUser(gen.generate(gen.defaults, names));
      expect(user).toBe('AB1');
      expect(oracle12cCheck(password, names)).toEqual([]);
    }
    expect(gen.entropyBits(gen.defaults, names)).toBe(entropyBits(20, oracle12cSpec('none', 'Ab1', 'x9')));
  });
  it('keeps a hostile user name inside its quotes and refuses one with a double quote', () => {
    expect(parseAlterUser(gen.generate(gen.defaults, { username: "x; DROP USER sys --'" })).user).toBe("x; DROP USER sys --'");
    expect(() => gen.generate(gen.defaults, { username: 'a" IDENTIFIED BY x; --' })).toThrow(RangeError);
  });
  it('rejects lengths above 30 bytes', () => expect(() => gen.generate({ length: 31 })).toThrow(RangeError));
});

describe('azure-storage-test-key', () => {
  const gen = getGenerator('azure-storage-test-key');
  it('is 88 Base64 characters holding 64 random bytes', () => {
    const seen = new Set<string>();
    for (let i = 0; i < SAMPLES; i++) {
      const v = gen.generate({});
      expect(v).toMatch(/^[A-Za-z0-9+/]{86}==$/);
      expect(fromBase64(v)).toHaveLength(64);
      seen.add(v);
    }
    expect(seen.size).toBe(SAMPLES);
    expect(gen.entropyBits({})).toBe(512);
  });
});
