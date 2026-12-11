// Escaping for the languages the enterprise snippets are written in. Each function either returns text that
// the target parser reads back as exactly its input, or throws RangeError when the language cannot hold it.

/** C0 controls, DEL, line/paragraph separators and Unicode format characters (bidi overrides and the like). */
// eslint-disable-next-line no-control-regex -- the point is to refuse control characters
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029\p{Cf}]/u;

/**
 * T-SQL string literal. "represent the embedded single quotation mark with two single quotation marks."
 * https://learn.microsoft.com/en-us/sql/t-sql/data-types/constants-transact-sql
 */
export function tsqlString(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/**
 * T-SQL bracket-delimited identifier: 1 to 128 characters, "]" doubled. Control and format characters are refused
 * so a name cannot hide anything from the reader.
 * https://learn.microsoft.com/en-us/sql/relational-databases/databases/database-identifiers
 */
export function tsqlBracket(name: string): string {
  if (name.length < 1 || name.length > 128 || CONTROL.test(name)) throw new RangeError('not a valid SQL Server identifier');
  return `[${name.replaceAll(']', ']]')}]`;
}

const ORACLE_NONQUOTED = /^[A-Za-z][A-Za-z0-9_$#]*$/;
const bytes = (s: string): number => new TextEncoder().encode(s).length;

/**
 * Oracle identifier, always double-quoted so a reserved word still works. "Nonquoted identifiers are not case
 * sensitive. Oracle interprets them as uppercase", so a name that would be valid unquoted is upper-cased first and
 * means the same user as when typed bare. 1 to 128 bytes; no double quote or null character in any identifier.
 * https://docs.oracle.com/en/database/oracle/oracle-database/19/sqlrf/Database-Object-Names-and-Qualifiers.html
 */
export function oracleIdentifier(name: string): string {
  if (bytes(name) < 1 || bytes(name) > 128 || name.includes('"') || CONTROL.test(name)) throw new RangeError('not a valid Oracle identifier');
  return `"${ORACLE_NONQUOTED.test(name) ? name.toUpperCase() : name}"`;
}

/**
 * Oracle password in double quotes. It may hold any character "with the exception of the double quotation mark
 * and the return character", so those cannot be escaped and are refused. At most 30 bytes.
 * https://docs.oracle.com/en/database/oracle/oracle-database/19/dbseg/minimum-requirements-passwords.html
 */
export function oraclePassword(value: string): string {
  // eslint-disable-next-line no-control-regex -- the null character is one Oracle refuses
  if (value.length === 0 || bytes(value) > 30 || /["\r\n\u0000]/.test(value)) throw new RangeError('not a valid Oracle password');
  return `"${value}"`;
}

/** XML attribute value in double quotes. https://www.w3.org/TR/xml/#NT-AttValue */
export function xmlAttribute(value: string): string {
  // eslint-disable-next-line no-control-regex -- the characters XML 1.0 cannot hold
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) throw new RangeError('not representable in XML 1.0');
  const escaped = value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    // Literal tab, LF and CR in an attribute are normalised to spaces by parsers; references survive.
    .replaceAll('\t', '&#9;')
    .replaceAll('\n', '&#10;')
    .replaceAll('\r', '&#13;');
  return `"${escaped}"`;
}
