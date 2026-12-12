import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildInfo, resolveCommit } from '../../build-info';

const SHA = 'de43f63' + 'a'.repeat(33);
const noGit = (): string => {
  throw new Error('git not found');
};

describe('buildInfo', () => {
  it('uses the version from package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
    expect(buildInfo().version).toBe(pkg.version);
  });

  it('gives a full SHA or "dev"', () => {
    expect(buildInfo().commit).toMatch(/^([0-9a-f]{40}|[0-9a-f]{64}|dev)$/);
  });
});

describe('resolveCommit', () => {
  it('prefers GITHUB_SHA', () => {
    expect(resolveCommit({ GITHUB_SHA: SHA }, () => 'b'.repeat(40))).toBe(SHA);
  });

  it('falls back to git rev-parse HEAD', () => {
    expect(resolveCommit({}, () => `${SHA}\n`)).toBe(SHA);
    expect(resolveCommit({ GITHUB_SHA: 'not-a-sha' }, () => SHA)).toBe(SHA);
  });

  it('falls back to "dev" without either', () => {
    expect(resolveCommit({}, noGit)).toBe('dev');
    expect(resolveCommit({}, () => 'fatal: not a git repository')).toBe('dev');
  });
});
