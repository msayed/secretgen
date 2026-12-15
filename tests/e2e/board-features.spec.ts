import { expect, test } from '@playwright/test';
import { t } from '../../src/i18n';
import { expectAccessible } from './helpers';

for (const lang of ['en', 'ar'] as const) {
  const tr = (key: string) => t(key, {}, lang);
  const path = lang === 'ar' ? './ar/' : './';
  test(`${lang}: favorites and custom layouts survive preset changes`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(path);
    const button = (key: string) => page.getByRole('button', { name: tr(key), exact: true });
    await button('action.addGenerator').click();
    const library = page.locator('#add-panel');
    await button('category.developer').click();
    await library.getByRole('searchbox').fill('ulid');
    const star = library.getByRole('button', { name: t('library.favorite', { title: tr('generator.ulid.title') }, lang) });
    await star.click();
    await button('category.favorites').click();
    await button('generator.ulid.title').click();
    await expect(page.locator('[data-card-id="ulid"]')).toBeVisible();
    await library.getByRole('searchbox').clear();
    await expect(library.locator('li')).toHaveCount(1);
    await expectAccessible(page);
    const preset = page.getByRole('combobox', { name: tr('preset.title'), exact: true });
    for (const name of ['everyday', 'devops', 'database', 'enterprise', 'developer']) {
      await preset.selectOption(name);
      await expect(page.locator('[data-card-id="ulid"]')).toHaveCount(0);
      await expect(page.locator('[data-card-id]').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    }
    await page.reload();
    await expect(preset).toHaveValue('developer');
    await preset.selectOption('personal');
    await expect(page.locator('[data-card-id="ulid"]')).toBeVisible();
    await button('action.addGenerator').click();
    await button('category.favorites').click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await star.click();
    await expect(library.getByText(tr('library.empty'))).toBeVisible();
  });

  test(`${lang}: palette, guide and tools on mobile`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto(path);
    const button = (key: string) => page.getByRole('button', { name: tr(key), exact: true });
    await button('appearance.title').click();
    await page.getByRole('radio', { name: tr('accent.orchid') }).check();
    await expectAccessible(page);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-accent', 'orchid');
    await button('appearance.title').click();
    await button('appearance.restore').click();
    await expect(page.locator('html')).toHaveAttribute('data-accent', 'yellow');
    await button('ui.close').click();
    const card = page.locator('[data-card-id="strong"]');
    const value = await card.getByTestId('value').innerText();
    await card.getByRole('button', { name: tr('card.guide') }).click();
    await expect(card.getByText(tr('generator.strong.when'))).toBeVisible();
    await button('tools.title').click();
    const input = page.getByRole('textbox', { name: tr('tools.input'), exact: true });
    const result = page.getByRole('textbox', { name: tr('tools.output'), exact: true });
    const sample = 'مرحبا ✨';
    await input.fill(sample);
    const encoded = Buffer.from(sample).toString('base64');
    await expect(result).toHaveValue(encoded);
    await button('tools.decode').click();
    await input.fill(encoded);
    await expect(result).toHaveValue(sample);
    await input.fill('!');
    await expect(page.getByText(tr('tools.badBase64'))).toBeVisible();
    await button('tools.uuid').click();
    await input.fill('12345678-1234-4abc-8abc-123456789abc');
    await expect(result).toHaveValue('UUID v4');
    await expect(card.getByTestId('value')).toHaveText(value);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('12345678-1234');
    await button('mask.toggle').click();
    await expect(input).toHaveCount(0);
    await expect(result).toHaveCount(0);
  });
}
