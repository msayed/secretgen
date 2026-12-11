import { createHash } from 'node:crypto';
import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export const ORIGIN = 'http://localhost:4321';

export interface Watch {
  origins: Set<string>;
  violations: string[];
  errors: string[];
}

/** Record every request origin, CSP violation and console/page error on `page`. */
export async function watch(page: Page): Promise<Watch> {
  const w: Watch = { origins: new Set(), violations: [], errors: [] };
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol === 'http:' || u.protocol === 'https:') w.origins.add(u.origin);
  });
  page.on('console', (m) => {
    if (m.type() === 'error' || /content security policy|refused to/i.test(m.text())) w.errors.push(m.text());
  });
  page.on('pageerror', (e) => w.errors.push(String(e)));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      const w = window as unknown as { __cspViolations?: string[] };
      (w.__cspViolations ??= []).push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`);
    });
  });
  return w;
}

const sha256 = (text: string): string => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

/** Zero external origins, zero CSP violations, and every inline script/style is covered by a CSP hash. */
export async function expectClean(page: Page, w: Watch): Promise<void> {
  expect([...w.origins]).toEqual([ORIGIN]);
  const violations = await page.evaluate(() => (window as unknown as { __cspViolations?: string[] }).__cspViolations ?? []);
  expect([...violations, ...w.violations]).toEqual([]);
  expect(w.errors).toEqual([]);

  const csp = (await page.locator('meta[http-equiv="content-security-policy"]').getAttribute('content')) ?? '';
  expect(csp).toContain("default-src 'self'");
  expect(csp).not.toContain('unsafe-inline');
  expect(csp).not.toContain('unsafe-eval');
  const directive = (name: string): string => new RegExp(`${name}[^;]*`).exec(csp)?.[0] ?? '';
  const scriptSrc = directive('script-src');
  const styleSrc = directive('style-src');

  // Executable inline scripts must be hashed. `application/ld+json` blocks are data, not code: the browser never
  // runs them, so CSP script-src does not govern them and they are exempt, but only if they are valid JSON.
  for (const text of await page.locator('script:not([src]):not([type="application/ld+json"])').allTextContents()) {
    expect(scriptSrc, `unhashed inline script: ${text.slice(0, 60)}`).toContain(sha256(text));
  }
  for (const text of await page.locator('script[type="application/ld+json"]').allTextContents()) {
    expect(() => JSON.parse(text), `invalid JSON-LD: ${text.slice(0, 60)}`).not.toThrow();
  }
  for (const text of await page.locator('style').allTextContents()) {
    expect(styleSrc, `unhashed inline style: ${text.slice(0, 60)}`).toContain(sha256(text));
  }
  // Inline style attributes cannot be hashed under this CSP; none may exist.
  expect(await page.locator('[style]').count()).toBe(0);
}

/** Waits until the page's keyboard shortcuts are attached: useKey lists each key on <html data-shortcuts>. */
export async function shortcutsReady(page: Page, ...keys: string[]): Promise<void> {
  for (const key of keys) await expect(page.locator(`html[data-shortcuts~="${key}"]`)).toHaveCount(1);
}

/** Fails on serious or critical axe violations. */
export async function expectAccessible(page: Page): Promise<void> {
  const { default: AxeBuilder } = await import('@axe-core/playwright');
  const { violations } = await new AxeBuilder({ page }).analyze();
  const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(
    bad.map((v) => `${v.impact} ${v.id}: ${v.help} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`),
  ).toEqual([]);
}
