import { expect, test } from '@playwright/test';
import { allowed } from '../../src/core/contexts';
import { t } from '../../src/i18n';
import { getGenerator } from '../../src/registry';
import { expectAccessible, expectClean, watch } from './helpers';

const PRESETS = ['policy-ad', 'policy-entra', 'policy-sqlserver', 'policy-oracle', 'policy-oracle-12c', 'policy-custom'];

for (const lang of ['en', 'ar'] as const) {
  const root = lang === 'ar' ? 'ar/' : '';
  const tr = (key: string, vars: Record<string, string | number> = {}): string => t(key, vars, lang);

  test.describe(`[${lang}] policy profiles`, () => {
    for (const id of PRESETS) {
      test(`${id}: every rule is listed and met, page stays clean`, async ({ page }) => {
        const w = await watch(page);
        await page.goto(`${root}g/${id}/`);
        const rows = page.getByTestId('rules').locator('li');
        const rules = getGenerator(id).rules?.([], getGenerator(id).defaults, {}) ?? [];
        await expect(rows).toHaveCount(rules.length);
        await expect(page.getByText(tr('rule.title'), { exact: true })).toBeVisible();
        for (const [i, r] of rules.entries()) {
          await expect(rows.nth(i)).toContainText(tr(r.key, r.vars));
          // Name rules wait for a name; everything else is met by every value shown.
          await expect(rows.nth(i)).toHaveAttribute('data-state', r.state === 'unchecked' ? 'unchecked' : 'pass');
        }
        await expectClean(page, w);
      });
    }

    test('names to avoid stay local: not in the URL, not in storage, gone after reload', async ({ page }) => {
      await page.goto(`${root}g/policy-ad/#length=8`);
      const user = page.getByLabel(tr('input.username'));
      const display = page.getByLabel(tr('input.displayName'));
      await user.fill('zqx');
      await display.fill('Erin M. Hagens');
      await expect(page.locator('[data-rule="rule.noUsername"]')).toHaveAttribute('data-state', 'pass');
      await expect(page.locator('[data-rule="rule.noDisplayName"]')).toHaveAttribute('data-state', 'pass');
      await expect(page.getByText(tr('input.localHint'))).toBeVisible();

      const url = page.url();
      for (const s of ['zqx', 'Erin', 'Hagens']) expect(url).not.toContain(s);
      const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
      for (const s of ['zqx', 'Erin', 'Hagens']) expect(stored).not.toContain(s);

      await page.reload();
      await expect(page.getByLabel(tr('input.username'))).toHaveValue('');
      await expect(page.locator('[data-rule="rule.noUsername"]')).toHaveAttribute('data-state', 'unchecked');
    });

    test('generated values avoid the names typed', async ({ page }) => {
      // Two-letter login over a short password: many random draws would contain it.
      await page.goto(`${root}g/policy-sqlserver/#length=8`);
      await page.getByLabel(tr('card.count')).fill('20');
      await page.getByLabel(tr('input.login')).fill('Ab');
      await expect(page.locator('[data-rule="rule.noLogin"]')).toHaveAttribute('data-state', 'pass');
      const values = await page.getByTestId('value').allTextContents();
      expect(values).toHaveLength(20);
      for (const v of values) expect(v.toLowerCase()).not.toContain('ab');
      await expectAccessible(page);
    });

    test('policies compose with Destination', async ({ page }) => {
      await page.goto(`${root}g/policy-oracle-12c/#destination=shell&length=30`);
      await page.getByLabel(tr('card.count')).fill('20');
      const values = await page.getByTestId('value').allTextContents();
      expect(values).toHaveLength(20);
      for (const v of values) {
        expect(allowed(v, 'shell')).toBe(v);
        expect(v.startsWith('-')).toBe(false);
      }
      await expect(page.getByTestId('rules').locator('[data-state="fail"]')).toHaveCount(0);
    });

    test('the custom builder lists exactly the rules chosen', async ({ page }) => {
      await page.goto(`${root}g/policy-custom/#symbols=0&maxRun=2&startsWith=upper&forbidden=O0Il1&length=20`);
      await expect(page.getByTestId('rules').locator('li')).toHaveCount(7);
      const keys = await page.getByTestId('rules').locator('li').evaluateAll((els) => els.map((e) => e.getAttribute('data-rule')));
      expect(keys).toEqual(['rule.lengthRange', 'rule.has.lower', 'rule.has.upper', 'rule.has.digits', 'rule.noForbidden', 'rule.maxRun', 'rule.startsWith.upper']);
      await expect(page.locator('[data-rule="rule.noForbidden"]')).toContainText(tr('rule.noForbidden', { chars: 'O0Il1' }));
      const v = (await page.getByTestId('value').first().textContent()) ?? '';
      expect(v).toMatch(/^[A-Z]/);
      expect(v).not.toMatch(/[O0Il1]|(.)\1\1/);
    });
  });
}
