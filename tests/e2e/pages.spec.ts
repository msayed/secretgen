import { expect, test } from '@playwright/test';
import { t } from '../../src/i18n';
import { generators } from '../../src/registry';
import { expectAccessible, expectClean, watch } from './helpers';

test('board renders its default cards, is clean and accessible', async ({ page }) => {
  const w = await watch(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1, name: t('board.title') })).toBeVisible();
  await expect(page.locator('[data-card-id]').first()).toBeVisible();
  expect(await page.getByTestId('value').count()).toBeGreaterThan(3);
  await expectClean(page, w);
  await expectAccessible(page);
});

test('board stays accessible at a phone width and without horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  await expect(page.locator('[data-card-id]').first()).toBeVisible();
  await expectAccessible(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

for (const g of generators) {
  test(`generator page /g/${g.id} renders, is clean and accessible`, async ({ page }) => {
    const w = await watch(page);
    await page.goto(`g/${g.id}/`);
    await expect(page).toHaveTitle(new RegExp(t(g.titleKey).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    await expect(page.getByRole('heading', { level: 1, name: t(g.titleKey) })).toBeVisible();
    const value = page.getByTestId('value').first();
    await expect(value).toBeVisible();
    expect((await value.textContent())?.length).toBeGreaterThan(0);
    await expect(page.getByRole('meter')).toBeVisible();
    await expectClean(page, w);
    await expectAccessible(page);
  });
}

test('the build contains no generated values', async ({ request }) => {
  const html = await (await request.get('g/uuid-v4/')).text();
  expect(html).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/);
  expect(html).not.toMatch(/sk_[A-Za-z0-9]{32}/);
});
