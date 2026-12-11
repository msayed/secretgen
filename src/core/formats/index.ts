// Output formatters (docs/PLAN.md §5, Phase 2, item 3). Pure text: a value in, a snippet out.
// Each one escapes for its own syntax whatever the value holds, so they are safe with context-safe mode off.

import { toBase64 } from '../encoding';
import type { FormatId } from '../generator';

export const FORMAT_IDS: readonly FormatId[] = [
  'env',
  'json',
  'csharp',
  'powershell',
  'bash',
  'appsettings',
  'k8s-secret',
  'user-secrets',
  'az-keyvault',
];

/** Upper-snake names that read better than the generator id. */
const NAME_OVERRIDES: Record<string, string> = {
  strong: 'PASSWORD',
  'fort-knox': 'PASSWORD',
  'custom-password': 'PASSWORD',
  'no-ambiguous': 'PASSWORD',
  memorable: 'PASSWORD',
  'base64-32': 'BASE64_KEY',
};

/** The variable name used in snippets for a generator: `JWT_SECRET`, `API_KEY`, `PASSWORD`. */
export function secretName(generatorId: string): string {
  return NAME_OVERRIDES[generatorId] ?? generatorId.toUpperCase().replace(/-/g, '_');
}

const NAME = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;

const pascal = (name: string): string =>
  name
    .split('_')
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join('');
const kebab = (name: string): string => name.toLowerCase().replace(/_/g, '-');

// ---------------------------------------------------------------- names
//
// A snippet needs a name for the value. By default it is derived from the generator (`JWT_SECRET`, `JwtSecret`,
// `Secrets:JwtSecret`, `jwt-secret`, whatever the format wants). A custom name replaces it as typed, and is checked
// against what each format can hold: it is either rejected or written in a form that reads back as exactly that name.

/** Longest custom name accepted. */
export const NAME_MAX = 128;

/** POSIX portable variable name; also a C# identifier. */
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** Kubernetes Secret data key (kubernetes.io/docs/concepts/configuration/secret). */
const K8S_KEY = /^[-._a-zA-Z0-9]{1,253}$/;
/** Kubernetes object name: a DNS subdomain (RFC 1123). */
const DNS_SUBDOMAIN = /^[a-z0-9]([-a-z0-9.]{0,251}[a-z0-9])?$/;
/** Azure Key Vault secret name: letters, digits and dashes, 1 to 127. Starting with a letter or digit keeps it from reading as an option. */
const AZ_SECRET_NAME = /^[0-9a-zA-Z][0-9a-zA-Z-]{0,126}$/;
/** Shell-command keys (user-secrets): what a configuration key really holds; nothing a shell or a reader could misread. */
const SHELL_KEY = /^[A-Za-z0-9_.:][A-Za-z0-9_.:-]*$/;
/**
 * Refused in every name: C0 controls, DEL, line and paragraph separators, and Unicode format characters (category Cf,
 * which includes the bidirectional overrides that can make a pasted command read differently from what it does).
 */
// eslint-disable-next-line no-control-regex -- the point is to refuse control characters
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029\p{Cf}]/u;

/** C# reserved words: usable as an identifier only with a leading @. */
const CSHARP_KEYWORDS = new Set(
  (
    'abstract as base bool break byte case catch char checked class const continue decimal default delegate do double ' +
    'else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal ' +
    'is lock long namespace new null object operator out override params private protected public readonly ref ' +
    'return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong ' +
    'unchecked unsafe ushort using virtual void volatile while'
  ).split(' '),
);

/** Free text key (JSON, appsettings): any text without control or format characters, bounded. Never put in a shell command. */
function isFreeKey(name: string): boolean {
  return name.length >= 1 && name.length <= NAME_MAX && !CONTROL.test(name);
}

function invalid(format: FormatId): never {
  throw new RangeError(`this name cannot be used in the ${format} format`);
}

/** The Kubernetes object name derived from a data key, or null if it cannot be one. */
function k8sObjectName(key: string): string | null {
  const name = kebab(key);
  return name.length <= 253 && DNS_SUBDOMAIN.test(name) ? name : null;
}

interface Names {
  /** Variable, key, identifier or secret name as the format writes it. */
  key: string;
  /** Kubernetes metadata.name. */
  object?: string;
}

/** The name `format` writes for default name `name` (UPPER_SNAKE) or the user's `custom` one. Throws RangeError. */
function resolveName(format: FormatId, name: string, custom: string | undefined): Names {
  if (!NAME.test(name)) throw new RangeError(`invalid name: ${name}`);
  const c = custom === undefined || custom === '' ? undefined : custom;
  if (c !== undefined && c.length > NAME_MAX) invalid(format);
  switch (format) {
    case 'env':
    case 'powershell':
    case 'bash':
      if (c !== undefined && !IDENTIFIER.test(c)) invalid(format);
      return { key: c ?? name };
    case 'json':
      if (c !== undefined && !isFreeKey(c)) invalid(format);
      return { key: c ?? name };
    case 'csharp':
    case 'symmetric-key': {
      if (c !== undefined && !IDENTIFIER.test(c)) invalid(format);
      const id = c ?? (format === 'csharp' ? pascal(name) : 'signingKey');
      return { key: CSHARP_KEYWORDS.has(id) ? `@${id}` : id };
    }
    case 'appsettings':
    case 'user-secrets': {
      const key = c ?? `Secrets:${pascal(name)}`;
      // appsettings.json holds the key as JSON text; user-secrets puts it on a command line, so it is held to an allowlist.
      if (format === 'appsettings' ? !isFreeKey(key) || key.split(':').some((seg) => seg === '') : !SHELL_KEY.test(key) || key.length > NAME_MAX) {
        invalid(format);
      }
      return { key };
    }
    case 'k8s-secret': {
      const key = c ?? name;
      const object = K8S_KEY.test(key) ? k8sObjectName(key) : null;
      if (object === null) invalid(format);
      return { key, object };
    }
    case 'az-keyvault': {
      const key = c ?? kebab(name);
      if (!AZ_SECRET_NAME.test(key)) invalid(format);
      return { key };
    }
  }
}

/** A name read from outside (the URL hash): kept if at least one format can use it, else the empty default. */
export function sanitizeName(raw: string | null): string {
  return raw !== null && FORMAT_IDS.some((f) => isNameValid(f, raw)) ? raw : '';
}

/** Whether `custom` can be used as the name in `format`. The empty string (the default name) always can. */
export function isNameValid(format: FormatId, custom: string): boolean {
  try {
    resolveName(format, 'X', custom);
    return true;
  } catch {
    return false;
  }
}

/**
 * `a:b:c` as `{ a: { b: { c: value } } }`, the shape appsettings.json gives a configuration key. Computed keys make
 * a segment such as `__proto__` an ordinary property rather than a prototype assignment.
 */
function nested(path: readonly string[], value: string): object {
  const [head = '', ...rest] = path;
  return { [head]: rest.length === 0 ? value : nested(rest, value) };
}

// ---------------------------------------------------------------- quoting, one function per syntax

/** POSIX shells: everything is literal inside '…'; a quote ends the string, is escaped, and reopens it. */
export function bashQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * PowerShell single-quoted string: literal except for quotes, which are doubled. PowerShell also treats the
 * typographic quotes U+2018 to U+201B as quotes, so those are doubled too.
 */
export function powershellQuote(value: string): string {
  return `'${value.replace(/['\u2018\u2019\u201a\u201b]/g, (q) => q + q)}'`;
}

/** C# verbatim string: no escapes except "" for a double quote; backslashes and newlines are literal. */
export function csharpVerbatim(value: string): string {
  return `@"${value.replace(/"/g, '""')}"`;
}

const SAFE_ENV = /^[A-Za-z0-9_@%+=:,./-]*$/;

/**
 * One .env value. There is no single .env standard, so this stays inside what dotenv, python-dotenv and
 * Docker Compose agree on: bare when plain, else single-quoted (literal), else double-quoted with
 * backslash escapes (the only form that can carry a single quote or a newline).
 */
export function envValue(value: string): string {
  if (SAFE_ENV.test(value)) return value;
  if (!/['\r\n]/.test(value)) return `'${value}'`;
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\$/g, '\\$')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
  return `"${escaped}"`;
}

const utf8Base64 = (value: string): string => toBase64(new TextEncoder().encode(value));

// ---------------------------------------------------------------- formatters

/**
 * `name` is the default upper-snake name such as JWT_SECRET (see secretName); `custom` replaces it when non-empty.
 * Throws RangeError if `custom` cannot be used in `format` (see isNameValid).
 */
export function formatValue(format: FormatId, value: string, name: string, custom?: string): string {
  const { key, object } = resolveName(format, name, custom);
  switch (format) {
    case 'env':
      return `${key}=${envValue(value)}`;
    case 'json':
      return JSON.stringify({ [key]: value }, null, 2);
    case 'csharp':
      return `const string ${key} = ${csharpVerbatim(value)};`;
    case 'symmetric-key':
      // Microsoft.IdentityModel.Tokens.SymmetricSecurityKey(byte[]); the value is Base64.
      return `var ${key} = new SymmetricSecurityKey(Convert.FromBase64String(${csharpVerbatim(value)}));`;
    case 'powershell':
      return `$env:${key} = ${powershellQuote(value)}`;
    case 'bash':
      return `export ${key}=${bashQuote(value)}`;
    case 'appsettings':
      return JSON.stringify(nested(key.split(':'), value), null, 2);
    case 'k8s-secret':
      return [
        'apiVersion: v1',
        'kind: Secret',
        'metadata:',
        `  name: ${object}`,
        'type: Opaque',
        'data:',
        `  ${key}: ${utf8Base64(value)}`,
      ].join('\n');
    case 'user-secrets':
      // bash syntax. A leading '-' in the value is accepted by dotnet user-secrets as a plain argument.
      return `dotnet user-secrets set ${bashQuote(key)} ${bashQuote(value)}`;
    case 'az-keyvault':
      // bash syntax. `--value=…` as one token keeps a leading '-' from being read as an option.
      return `az keyvault secret set --vault-name "<vault-name>" --name ${key} --value=${bashQuote(value)}`;
  }
}

/**
 * The safer Key Vault command: the value is read from a file, so it never appears on a command line or in
 * shell history. The user puts the value in the file with an editor (no trailing newline) and deletes it after.
 */
export function azKeyvaultFileCommand(name: string, custom?: string): string {
  const { key } = resolveName('az-keyvault', name, custom);
  return `az keyvault secret set --vault-name "<vault-name>" --name ${key} --file ./secret.txt`;
}
