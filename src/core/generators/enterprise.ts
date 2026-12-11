// Enterprise pack (docs/PLAN.md §5, Phase 2, item 4): keys and ready-to-run statements for .NET, SQL Server,
// Oracle and Azure. Statement values are built with src/core/snippets.ts, which escapes for each language.

import { toBase64, toHex } from '../encoding';
import { bytesEntropyBits } from '../entropy';
import { FORMAT_IDS } from '../formats';
import { defineGenerator } from '../generator';
import type { LocalInputs } from '../generator';
import { randomBytes } from '../random';
import { entropyBits, generate } from '../policies/engine';
import { input, oracle12cSpec, sqlServerSpec } from '../policies';
import { oracleIdentifier, oraclePassword, tsqlBracket, tsqlString, xmlAttribute } from '../snippets';

// ---------------------------------------------------------------- ASP.NET <machineKey>

// "HMACSHA256 requires a 256-bit key (64 hexadecimal characters)"; for AES "256 bits (64 characters)" is the
// longest decryptionKey, and the page recommends it.
const MACHINE_KEY_BYTES = 32;

export function machineKeyElement(validationKey: string, decryptionKey: string): string {
  return `<machineKey validationKey=${xmlAttribute(validationKey)} decryptionKey=${xmlAttribute(decryptionKey)} validation="HMACSHA256" decryption="AES" />`;
}

const machineKey = defineGenerator<Record<string, never>>({
  id: 'machine-key',
  category: 'enterprise',
  titleKey: 'generator.machine-key.title',
  descriptionKey: 'generator.machine-key.description',
  params: {},
  defaults: {},
  generate: () => machineKeyElement(toHex(randomBytes(MACHINE_KEY_BYTES), true), toHex(randomBytes(MACHINE_KEY_BYTES), true)),
  entropyBits: () => 2 * bytesEntropyBits(MACHINE_KEY_BYTES),
  formats: [],
  noteKey: 'note.machine-key',
  docsUrl: 'https://learn.microsoft.com/en-us/previous-versions/dotnet/netframework-4.0/w8h3skw9(v=vs.100)',
});

// ---------------------------------------------------------------- ASP.NET Core JWT signing key

const SIGNING_BYTES = [32, 64] as const;

const aspnetSigningKey = defineGenerator<{ bytes: (typeof SIGNING_BYTES)[number] }>({
  id: 'aspnet-signing-key',
  category: 'enterprise',
  titleKey: 'generator.aspnet-signing-key.title',
  descriptionKey: 'generator.aspnet-signing-key.description',
  // RFC 7518 §3.2: an HMAC key at least as large as the hash output: 32 bytes for HS256, 64 for HS512.
  params: { bytes: { kind: 'select', labelKey: 'param.keyBytes', options: SIGNING_BYTES, optionKeyPrefix: 'option.keyBytes' } },
  defaults: { bytes: 64 },
  generate: ({ bytes }) => toBase64(randomBytes(bytes)),
  entropyBits: ({ bytes }) => bytesEntropyBits(bytes),
  // openssl wraps Base64 at 64 characters, so only the 32-byte key comes out in the same shape.
  terminal: ({ bytes }) => (bytes === 32 ? 'openssl rand -base64 32' : null),
  formats: ['symmetric-key', ...FORMAT_IDS],
  docsUrl: [
    { url: 'https://learn.microsoft.com/en-us/dotnet/api/microsoft.identitymodel.tokens.symmetricsecuritykey.-ctor', labelKey: 'docs.symmetricKey' },
    { url: 'https://www.rfc-editor.org/rfc/rfc7518.html#section-3.2', labelKey: 'docs.rfc7518' },
  ],
});

// ---------------------------------------------------------------- SQL Server statements

const SQL_DOCS = 'https://learn.microsoft.com/en-us/sql/relational-databases/security/password-policy';
const sqlLength = { kind: 'number', labelKey: 'param.length', min: 8, max: 128 } as const;

const sqlMasterKey = defineGenerator<{ length: number }>({
  id: 'sql-master-key',
  category: 'enterprise',
  titleKey: 'generator.sql-master-key.title',
  descriptionKey: 'generator.sql-master-key.description',
  params: { length: sqlLength },
  defaults: { length: 24 },
  // "password must meet the Windows password policy requirements of the computer that is running the instance".
  generate: ({ length }) => `CREATE MASTER KEY ENCRYPTION BY PASSWORD = ${tsqlString(generate(length, sqlServerSpec('none', '')))};`,
  entropyBits: ({ length }) => entropyBits(length, sqlServerSpec('none', '')),
  formats: [],
  docsUrl: [
    { url: 'https://learn.microsoft.com/en-us/sql/t-sql/statements/create-master-key-transact-sql', labelKey: 'docs.createMasterKey' },
    { url: SQL_DOCS, labelKey: 'docs.sqlPolicy' },
  ],
});

/** Placeholder used in the statement until a login name is typed. */
export const LOGIN_PLACEHOLDER = 'login_name';

export function createLoginStatement(login: string, password: string): string {
  return `CREATE LOGIN ${tsqlBracket(login)} WITH PASSWORD = ${tsqlString(password)}, CHECK_POLICY = ON;`;
}

const sqlLogin = defineGenerator<{ length: number }>({
  id: 'sql-login',
  category: 'enterprise',
  titleKey: 'generator.sql-login.title',
  descriptionKey: 'generator.sql-login.description',
  params: { length: sqlLength },
  defaults: { length: 24 },
  localInputs: [{ id: 'login', labelKey: 'input.login' }],
  generate: ({ length }, local: LocalInputs = {}) => {
    const login = input(local, 'login');
    return createLoginStatement(login || LOGIN_PLACEHOLDER, generate(length, sqlServerSpec('none', login)));
  },
  entropyBits: ({ length }, local: LocalInputs = {}) => entropyBits(length, sqlServerSpec('none', input(local, 'login'))),
  formats: [],
  docsUrl: [
    { url: 'https://learn.microsoft.com/en-us/sql/t-sql/statements/create-login-transact-sql', labelKey: 'docs.createLogin' },
    { url: SQL_DOCS, labelKey: 'docs.sqlPolicy' },
  ],
});

// ---------------------------------------------------------------- Oracle ALTER USER

export const ORACLE_USER_PLACEHOLDER = 'APP_USER';

export function alterUserStatement(user: string, password: string): string {
  return `ALTER USER ${oracleIdentifier(user)} IDENTIFIED BY ${oraclePassword(password)};`;
}

const oracleAlterUser = defineGenerator<{ length: number }>({
  id: 'oracle-alter-user',
  category: 'enterprise',
  titleKey: 'generator.oracle-alter-user.title',
  descriptionKey: 'generator.oracle-alter-user.description',
  params: { length: { kind: 'number', labelKey: 'param.length', min: 8, max: 30 } },
  defaults: { length: 20 },
  localInputs: [
    { id: 'username', labelKey: 'input.oracleUser' },
    { id: 'database', labelKey: 'input.database' },
  ],
  generate: ({ length }, local: LocalInputs = {}) => {
    const user = input(local, 'username');
    return alterUserStatement(user || ORACLE_USER_PLACEHOLDER, generate(length, oracle12cSpec('none', user, input(local, 'database'))));
  },
  entropyBits: ({ length }, local: LocalInputs = {}) => entropyBits(length, oracle12cSpec('none', input(local, 'username'), input(local, 'database'))),
  formats: [],
  noteKey: 'note.oracle-alter-user',
  docsUrl: [
    { url: 'https://docs.oracle.com/en/database/oracle/oracle-database/19/sqlrf/ALTER-USER.html', labelKey: 'docs.oracleAlterUser19c' },
    { url: 'https://docs.oracle.com/en/database/oracle/oracle-database/19/dbseg/managing-complexity-passwords.html', labelKey: 'docs.oracle19c' },
  ],
});

// ---------------------------------------------------------------- Azure Storage-style key

// "Azure generates two 512-bit storage account access keys". Azure makes the real ones; this is for fixtures.
const STORAGE_KEY_BYTES = 64;

const azureStorageKey = defineGenerator<Record<string, never>>({
  id: 'azure-storage-test-key',
  category: 'enterprise',
  titleKey: 'generator.azure-storage-test-key.title',
  descriptionKey: 'generator.azure-storage-test-key.description',
  params: {},
  defaults: {},
  generate: () => toBase64(randomBytes(STORAGE_KEY_BYTES)),
  entropyBits: () => bytesEntropyBits(STORAGE_KEY_BYTES),
  // openssl wraps Base64 at 64 characters; this key is 88.
  terminal: () => null,
  noteKey: 'note.azure-storage-test-key',
  docsUrl: 'https://learn.microsoft.com/en-us/azure/storage/common/storage-account-keys-manage',
});

export const enterpriseGenerators = [machineKey, aspnetSigningKey, sqlMasterKey, sqlLogin, oracleAlterUser, azureStorageKey];
