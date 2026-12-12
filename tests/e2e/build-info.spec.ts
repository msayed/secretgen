import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { t } from '../../src/i18n';
import { expectAccessible, expectClean, watch } from './helpers';

const { version } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };

test.describe('/verify build version', () => {
  for (const lang of ['en', 'ar'] as const) {
    const root = lang === 'ar' ? 'ar/' : '';

    test(`[${lang}] shows the version and links the commit`, async ({ page }) => {
      const w = await watch(page);
      await page.goto(`${root}verify/`);

      const link = page.getByTestId('build-commit');
      await expect(link).toHaveText(/^[0-9a-f]{7}$/);
      const short = (await link.innerText()).trim();
      const href = await link.getAttribute('href');
      expect(href).toMatch(/^https:\/\/github\.com\/msayed\/secretgen\/commit\/([0-9a-f]{40}|[0-9a-f]{64})$/);
      expect(href?.split('/').pop()?.startsWith(short)).toBe(true);

      await expect(page.getByTestId('build-info')).toHaveText(t('verify.build.line', { version, commit: short }, lang));
      await expect(page.getByText(t('verify.build.compare', {}, lang))).toBeVisible();
      await expectClean(page, w);
      await expectAccessible(page);
    });
  }
});
