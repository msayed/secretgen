import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** stdout of `command`, or null if it is missing or exits non-zero. */
export function run(command: string, args: string[], input?: string): string | null {
  // Git for Windows rewrites arguments that look like POSIX paths (`=/…`, `/…`) when starting a native program; that is
  // MSYS, not the shell syntax under test.
  const env = { ...process.env, MSYS_NO_PATHCONV: '1', MSYS2_ARG_CONV_EXCL: '*' };
  const r = spawnSync(command, args, { input, encoding: 'utf8', env });
  return r.error || r.status !== 0 ? null : r.stdout;
}

export const hasBash = run('bash', ['-c', 'printf ok']) === 'ok';
export const hasPwsh = run('pwsh', ['-NoProfile', '-NonInteractive', '-Command', "'ok'"])?.trim() === 'ok';

/** Runs a bash script from stdin. Returns '<failed>' when it exits non-zero. */
export const bash = (script: string): string => run('bash', ['-s'], script) ?? '<failed>';

const dir = hasPwsh ? mkdtempSync(join(tmpdir(), 'sg-ps-')) : '';
let n = 0;

/** Runs a PowerShell script from a UTF-8 file, with UTF-8 output. Returns '<failed>' on a non-zero exit. */
export function pwsh(script: string): string {
  const file = join(dir, `t${n++}.ps1`);
  writeFileSync(file, `\uFEFF[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)\n${script}`, 'utf8');
  return run('pwsh', ['-NoProfile', '-NonInteractive', '-File', file]) ?? '<failed>';
}

/** A native program that prints its first argument: shows exactly what a shell passed to a command. */
export const ARG1 = `node -e "process.stdout.write(process.argv[1] + '\\n')" --`;
