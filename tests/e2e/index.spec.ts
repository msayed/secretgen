import { expect, test } from '@playwright/test';
import { expectClean, watch } from './helpers';

test('React island hydrates under the hash-based CSP', async ({ page }) => {
  const w = await watch(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'secretgen' })).toBeVisible();
  const button = page.getByRole('button', { name: /clicks/ });
  await button.click();
  await expect(button).toHaveText('clicks: 1');
  await expectClean(page, w);
});
