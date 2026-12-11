import { expect, test } from '@playwright/test';

test('empty page: zero external requests, zero CSP violations, no inline code', async ({ page }) => {
  const origins = new Set<string>();
  const problems: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol === 'http:' || u.protocol === 'https:') origins.add(u.origin);
  });
  page.on('console', (m) => {
    if (/content security policy|refused to/i.test(m.text())) problems.push(m.text());
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'secretgen' })).toBeVisible();
  expect([...origins]).toEqual(['http://localhost:4321']);
  expect(problems).toEqual([]);
  expect(await page.locator('script:not([src])').count()).toBe(0);
  expect(await page.locator('style').count()).toBe(0);
  expect(await page.locator('[style]').count()).toBe(0);
});
