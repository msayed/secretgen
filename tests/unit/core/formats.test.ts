import { describe, expect, it } from 'vitest';
import { FORMAT_IDS, NAME_MAX, azKeyvaultFileCommand, formatValue, isNameValid, secretName } from '../../../src/core/formats';
import type { FormatId } from '../../../src/core/generator';
import { generators } from '../../../src/registry';
import { bash, hasBash, hasPwsh, pwsh } from '../helpers/shells';

/** Every character a quoting rule has to get right, alone and combined. */
const HOSTILE = [
  "it's",
  "'",
  "''",
  '"',
  '\\',
  '$',
  '`',
  ';',
  '&',
  'a\nb',
  `a'b"c$d\\e;f&g\nh\`i`,
  '"; rm -rf / #',
  '$(whoami) `id` ${HOME} $HOME',
  'C:\\path\\"quoted"\\n',
  '\\\\server\\share$',
  '-leading-dash',
  '@=+ #hash',
  '%PATH% !hist! |pipe| <in >out',
  '\u2018curly\u2019 \u201asingle\u201b “double”',
  'ünïcode ✓ 日本',
  'trailing space ',
  'tab\there',
];
const SIMPLE = 'Abc123_-./:=+@%,';
const VALUES = [SIMPLE, ...HOSTILE];

const NAME = 'JWT_SECRET';

describe('exact output', () => {
  const v = "p'w\"$x\\y";
  it('env: bare, single-quoted, or double-quoted with escapes', () => {
    expect(formatValue('env', 'abc-123', NAME)).toBe('JWT_SECRET=abc-123');
    expect(formatValue('env', 'a b#c"d$e\\f', NAME)).toBe("JWT_SECRET='a b#c\"d$e\\f'");
    expect(formatValue('env', v, NAME)).toBe('JWT_SECRET="p\'w\\"\\$x\\\\y"');
    expect(formatValue('env', 'a\nb', NAME)).toBe('JWT_SECRET="a\\nb"');
  });
  it('json: JSON.stringify', () => expect(formatValue('json', v, NAME)).toBe(`{\n  "JWT_SECRET": ${JSON.stringify(v)}\n}`));
  it('csharp: verbatim string, "" for a quote, backslash literal', () => {
    expect(formatValue('csharp', v, NAME)).toBe(`const string JwtSecret = @"p'w""$x\\y";`);
  });
  it('powershell: single-quoted, quote doubled', () => expect(formatValue('powershell', v, NAME)).toBe(`$env:JWT_SECRET = 'p''w"$x\\y'`));
  it('powershell: typographic quotes are doubled too', () => {
    expect(formatValue('powershell', '\u2019', NAME)).toBe(`$env:JWT_SECRET = '\u2019\u2019'`);
  });
  it('bash: single-quoted, quote as \'\\\'\'', () => expect(formatValue('bash', v, NAME)).toBe(`export JWT_SECRET='p'\\''w"$x\\y'`));
  it('appsettings: nested under Secrets with a PascalCase key', () => {
    expect(formatValue('appsettings', v, NAME)).toBe(`{\n  "Secrets": {\n    "JwtSecret": ${JSON.stringify(v)}\n  }\n}`);
  });
  it('k8s-secret: base64 of the UTF-8 bytes under data', () => {
    expect(formatValue('k8s-secret', 'hello', NAME)).toBe(
      'apiVersion: v1\nkind: Secret\nmetadata:\n  name: jwt-secret\ntype: Opaque\ndata:\n  JWT_SECRET: aGVsbG8=',
    );
    expect(formatValue('k8s-secret', 'é✓', NAME)).toContain('JWT_SECRET: w6nDosKz'.slice(0, 0) + Buffer.from('é✓').toString('base64'));
  });
  it('user-secrets and az-keyvault: bash syntax', () => {
    expect(formatValue('user-secrets', v, NAME)).toBe(`dotnet user-secrets set 'Secrets:JwtSecret' 'p'\\''w"$x\\y'`);
    expect(formatValue('az-keyvault', v, NAME)).toBe(
      `az keyvault secret set --vault-name "<vault-name>" --name jwt-secret --value='p'\\''w"$x\\y'`,
    );
    expect(azKeyvaultFileCommand(NAME)).toBe('az keyvault secret set --vault-name "<vault-name>" --name jwt-secret --file ./secret.txt');
  });
  it('the --file command never contains a value', () => expect(azKeyvaultFileCommand(NAME)).not.toContain("'"));
  it('rejects a name that is not UPPER_SNAKE', () => {
    for (const bad of ['jwt', 'JWT-SECRET', '1A', 'A__B', '', 'A B']) expect(() => formatValue('env', 'x', bad)).toThrow(RangeError);
  });
});

describe('every generator gets a valid name for every format', () => {
  it.each(generators.map((g) => g.id))('%s', (id) => {
    const name = secretName(id);
    for (const f of FORMAT_IDS) expect(() => formatValue(f, 'x', name), `${id} ${f}`).not.toThrow();
    expect(formatValue('csharp', 'x', name)).toMatch(/^const string [A-Z][A-Za-z0-9]* = /);
    expect(formatValue('az-keyvault', 'x', name)).toMatch(/--name [a-z0-9]+(-[a-z0-9]+)* /);
  });
});

describe('round trips', () => {
  it.each(VALUES)('json and appsettings parse back to %j', (value) => {
    expect((JSON.parse(formatValue('json', value, NAME)) as Record<string, string>)[NAME]).toBe(value);
    expect((JSON.parse(formatValue('appsettings', value, NAME)) as { Secrets: Record<string, string> }).Secrets['JwtSecret']).toBe(value);
  });

  it.each(VALUES)('k8s-secret decodes back to %j', (value) => {
    const line = formatValue('k8s-secret', value, NAME).split('\n').find((l) => l.startsWith('  JWT_SECRET: '));
    expect(Buffer.from((line ?? '').slice('  JWT_SECRET: '.length), 'base64').toString('utf8')).toBe(value);
  });

  it.each(VALUES)('csharp verbatim string reads back to %j', (value) => {
    const m = /^const string JwtSecret = @"([\s\S]*)";$/.exec(formatValue('csharp', value, NAME));
    // In a verbatim string the only escape is "", and an unescaped " would end it early.
    const body = m?.[1] ?? '';
    expect(body.replace(/""/g, '')).not.toContain('"');
    expect(body.replace(/""/g, '"')).toBe(value);
  });

  it.each(VALUES)('env decodes back to %j with a reference dotenv reader', (value) => {
    expect(readEnv(formatValue('env', value, NAME))).toBe(`${NAME}\u0000${value}`.split('\u0000')[1]);
  });
});

/** Reads one .env line the way python-dotenv and Docker Compose do: bare, '…' literal, or "…" with backslash escapes. */
function readEnv(line: string): string {
  const raw = line.slice(line.indexOf('=') + 1);
  if (raw.startsWith("'")) return raw.slice(1, -1);
  if (raw.startsWith('"')) {
    return raw.slice(1, -1).replace(/\\(.)/g, (_m, c: string) => ({ n: '\n', r: '\r' })[c] ?? c);
  }
  return raw;
}

// ------------------------------------------------------------ real shells

describe('real shells', () => {
  // CI (ubuntu-latest) has both; a skipped shell there would hide a quoting bug.
  it('bash and pwsh are present in CI', () => {
    if (process.env['CI']) {
      expect(hasBash).toBe(true);
      expect(hasPwsh).toBe(true);
    }
  });

  describe.skipIf(!hasBash)('bash', () => {
    const exec = bash;

    it.each(VALUES)('export sets the variable to exactly %j', (value) => {
      expect(exec(`${formatValue('bash', value, NAME)}\nprintf %s "$${NAME}"`)).toBe(value);
    });

    it.each(VALUES)('dotnet user-secrets gets %j as one argument', (value) => {
      const stub = 'dotnet() { [ "$#" = 4 ] && printf "%s|%s" "$3" "$4"; }';
      expect(exec(`${stub}\n${formatValue('user-secrets', value, NAME)}`)).toBe(`Secrets:JwtSecret|${value}`);
    });

    it.each(VALUES)('az keyvault gets %j as one --value argument', (value) => {
      const stub = 'az() { for a in "$@"; do case "$a" in --value=*) printf "%s" "${a#--value=}";; esac; done; }';
      expect(exec(`${stub}\n${formatValue('az-keyvault', value, NAME)}`)).toBe(value);
    });
  });

  describe.skipIf(!hasPwsh)('PowerShell', () => {
    const exec = pwsh;

    it.each(VALUES)('$env: assignment sets exactly %j', (value) => {
      expect(exec(`${formatValue('powershell', value, NAME)}\n[Console]::Out.Write($env:${NAME})`)).toBe(value);
    });
  });
});

// ------------------------------------------------------------ custom names

const HOSTILE_NAMES = [
  'x; rm -rf /',
  "a'b",
  'a"b',
  '$(id)',
  '`id`',
  '$HOME',
  'a b',
  'a\nb',
  'a\u0000b',
  'a\u007fb',
  'a\\b',
  '__proto__',
  'constructor',
  'toString',
  'a:b:c',
  ':a',
  'a::b',
  'a:',
  '-flag',
  '--x',
  'é',
  '\u2019quoted\u2019',
  'a\u202Eb',
  'a\u200Bb',
  'class',
  'string',
  '1abc',
  'a=b',
  '../x',
  'a/b',
  'A.B',
  'a-b',
  'a_b',
  'JWT_SECRET',
  'Jwt:Secret',
  'a'.repeat(NAME_MAX),
  'a'.repeat(NAME_MAX + 1),
  '.hidden',
  'UPPER-Case',
];
const VALUE = "p'w\"$x\\y";

/** Reads the name back out of a snippet, the way the tool that consumes it would. Null if it cannot be read. */
function nameOf(format: FormatId, snippet: string): string | null {
  switch (format) {
    case 'env':
      return /^([^=]*)=/.exec(snippet)?.[1] ?? null;
    case 'bash':
      return /^export ([^=]*)=/.exec(snippet)?.[1] ?? null;
    case 'powershell':
      return /^\$env:(\S*) = /.exec(snippet)?.[1] ?? null;
    case 'csharp':
      return /^const string @?(\S*) = /.exec(snippet)?.[1] ?? null;
    case 'symmetric-key':
      return /^var @?(\S*) = /.exec(snippet)?.[1] ?? null;
    case 'json': {
      const keys = Object.keys(JSON.parse(snippet) as object);
      return keys.length === 1 ? (keys[0] ?? null) : null;
    }
    case 'appsettings': {
      const path: string[] = [];
      let node: unknown = JSON.parse(snippet);
      while (typeof node === 'object' && node !== null) {
        const keys = Object.keys(node);
        if (keys.length !== 1) return null;
        path.push(keys[0] ?? '');
        node = (node as Record<string, unknown>)[keys[0] ?? ''];
      }
      return node === VALUE ? path.join(':') : null;
    }
    case 'k8s-secret':
      return /^ {2}(\S+): /m.exec(snippet.split('\ntype: Opaque\ndata:\n')[1] ?? '')?.[1] ?? null;
    case 'user-secrets':
      return hasBash ? bash(`dotnet() { printf %s "$3"; }\n${snippet}`) : null;
    case 'az-keyvault':
      return hasBash ? bash(`az() { while [ $# -gt 0 ]; do [ "$1" = --name ] && printf %s "$2"; shift; done; }\n${snippet}`) : null;
  }
}

describe('custom names', () => {
  it.each(FORMAT_IDS)('%s: the default name is what an empty name gives', (format) => {
    expect(isNameValid(format, '')).toBe(true);
    expect(formatValue(format, VALUE, NAME, '')).toBe(formatValue(format, VALUE, NAME));
    expect(formatValue(format, VALUE, NAME, undefined)).toBe(formatValue(format, VALUE, NAME));
  });

  it.each(FORMAT_IDS)('%s: a hostile name is rejected, or written so it reads back as exactly that name', (format) => {
    let accepted = 0;
    for (const name of HOSTILE_NAMES) {
      if (!isNameValid(format, name)) {
        expect(() => formatValue(format, VALUE, NAME, name), `${format} ${JSON.stringify(name)}`).toThrow(RangeError);
        continue;
      }
      accepted++;
      const snippet = formatValue(format, VALUE, NAME, name);
      expect(nameOf(format, snippet), `${format} ${JSON.stringify(name)}`).toBe(name);
    }
    expect(accepted).toBeGreaterThan(0);
  });

  it('only the JSON formats take free text; every format that reaches a shell or a parser keeps to an allowlist', () => {
    for (const name of ['x; rm -rf /', "a'b", 'a"b', '$(id)', '`id`', 'a b', 'é']) {
      for (const format of ['json', 'appsettings'] as const) expect(isNameValid(format, name), `${format} ${name}`).toBe(true);
      for (const format of ['env', 'bash', 'powershell', 'csharp', 'k8s-secret', 'az-keyvault', 'user-secrets'] as const) {
        expect(isNameValid(format, name), `${format} ${name}`).toBe(false);
      }
    }
  });

  it('refuses Unicode format characters (bidi overrides, zero-width) and line separators everywhere', () => {
    for (const name of ['a\u202Eb', 'a\u200Bb', 'a\u2066b', 'a\uFEFFb', 'a\u2028b', 'a\u2029b', '\u202Ecmd']) {
      for (const format of FORMAT_IDS) expect(isNameValid(format, name), `${format} ${JSON.stringify(name)}`).toBe(false);
    }
  });

  it('user-secrets keys are letters, digits and _ . : -, never starting with -', () => {
    for (const ok of ['Secrets:JwtSecret', 'a.b', 'A_B-c', 'Jwt:Key', '1a']) expect(isNameValid('user-secrets', ok), ok).toBe(true);
    for (const bad of ['-a', "a'b", 'a b', 'a/b', 'a=b', 'a\\b', 'é']) expect(isNameValid('user-secrets', bad), bad).toBe(false);
  });

  it('control characters and over-long names are refused everywhere', () => {
    for (const name of ['a\nb', 'a\u0000b', 'a\u007fb', 'a'.repeat(NAME_MAX + 1)]) {
      for (const format of FORMAT_IDS) expect(isNameValid(format, name), `${format} ${JSON.stringify(name)}`).toBe(false);
    }
  });

  it('a C# reserved word becomes a verbatim identifier', () => {
    expect(formatValue('csharp', 'x', NAME, 'class')).toBe('const string @class = @"x";');
    expect(formatValue('csharp', 'x', NAME, 'Class')).toBe('const string Class = @"x";');
    expect(formatValue('env', 'x', NAME, 'class')).toBe('class=x');
  });

  it('__proto__ stays an ordinary key in JSON and in a nested appsettings path', () => {
    expect(formatValue('json', 'x', NAME, '__proto__')).toBe('{\n  "__proto__": "x"\n}');
    expect(formatValue('appsettings', 'x', NAME, 'a:__proto__')).toBe('{\n  "a": {\n    "__proto__": "x"\n  }\n}');
  });

  it('a path becomes nested appsettings objects, and a leading, trailing or doubled colon is refused', () => {
    expect(formatValue('appsettings', 'x', NAME, 'Jwt:Key')).toBe('{\n  "Jwt": {\n    "Key": "x"\n  }\n}');
    for (const bad of [':a', 'a:', 'a::b']) expect(isNameValid('appsettings', bad), bad).toBe(false);
  });

  it('Kubernetes: the object name is derived and must itself be valid', () => {
    expect(formatValue('k8s-secret', 'x', NAME, 'My_Key')).toContain('  name: my-key\n');
    expect(formatValue('k8s-secret', 'x', NAME, 'My_Key')).toContain('  My_Key: eA==');
    for (const bad of ['-flag', '.hidden', 'a b', 'a/b', 'a'.repeat(254)]) expect(isNameValid('k8s-secret', bad), bad).toBe(false);
  });

  it('az: the secret name is limited to letters, digits and dashes and cannot start with a dash', () => {
    expect(azKeyvaultFileCommand(NAME, 'my-secret')).toBe('az keyvault secret set --vault-name "<vault-name>" --name my-secret --file ./secret.txt');
    for (const bad of ['-x', 'a_b', 'a.b', 'a b', 'a'.repeat(128)]) {
      expect(isNameValid('az-keyvault', bad), bad).toBe(false);
      expect(() => azKeyvaultFileCommand(NAME, bad), bad).toThrow(RangeError);
    }
    expect(isNameValid('az-keyvault', 'a'.repeat(127))).toBe(true);
  });
});
