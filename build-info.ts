// Version and commit baked into the build (shown on /verify/). No timestamp, so the same commit builds the same output.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const SHA = /^[0-9a-f]{40}$|^[0-9a-f]{64}$/;

const gitHead = (): string => execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** Full commit SHA: GITHUB_SHA in Actions, else `git rev-parse HEAD`, else "dev". */
export function resolveCommit(env: Record<string, string | undefined> = process.env, git: () => string = gitHead): string {
  const fromEnv = env['GITHUB_SHA']?.trim().toLowerCase();
  if (fromEnv && SHA.test(fromEnv)) return fromEnv;
  try {
    const head = git().trim().toLowerCase();
    if (SHA.test(head)) return head;
  } catch {
    // No git, or not a repository: fall through.
  }
  return 'dev';
}

export function buildInfo(): { version: string; commit: string } {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
  return { version: pkg.version, commit: resolveCommit() };
}
