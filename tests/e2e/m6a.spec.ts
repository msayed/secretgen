import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { azKeyvaultFileCommand, FORMAT_IDS, formatValue, secretName } from '../../src/core/formats';
import { t } from '../../src/i18n';
import { expectAccessible, expectClean, watch } from './helpers';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

// Windows clipboards store line breaks as CRLF.
const clipboard = async (page: Page): Promise<string> =>
  (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');

for (const lang of ['en', 'ar'] as const) {
  const root = lang === 'ar' ? 'ar/' : '';
  const tr = (key: string, vars: Record<string, string | number> = {}): string => t(key, vars, lang);

  test.describe(`[${lang}] Copy as…`, () => {
    // 64 symbols-included characters, so quotes, backslashes and dollar signs are in the value.
    const url = `${root}g/custom-password/#symbols=1&length=64`;

    test('each format copies exactly the formatted text of the visible value', async ({ page }) => {
      const w = await watch(page);
      await page.goto(url);
      const value = (await page.getByTestId('value').first().textContent()) ?? '';
      expect(value).toHaveLength(64);
      const trigger = page.getByRole('button', { name: tr('format.menuLabel', { n: 1 }) });
      await expect(trigger).toHaveText(tr('format.menu'));

      for (const [i, format] of FORMAT_IDS.entries()) {
        await trigger.click();
        const items = page.getByRole('menuitem');
        await expect(items).toHaveCount(FORMAT_IDS.length);
        await expect(items.nth(i)).toContainText(tr(`format.${format}`));
        await items.nth(i).click();
        await expect(page.locator('main').getByRole('status')).toHaveText(tr('status.copied'));
        expect(await clipboard(page), format).toBe(formatValue(format, value, secretName('custom-password')));
      }
      await expectClean(page, w);
    });

    test('the menu is keyboard operable and returns focus to its button', async ({ page }) => {
      await page.goto(url);
      const value = (await page.getByTestId('value').first().textContent()) ?? '';
      const trigger = page.getByRole('button', { name: tr('format.menuLabel', { n: 1 }) });
      await trigger.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('menuitem').first()).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await expect(trigger).toBeFocused();
      expect(await clipboard(page)).toBe(formatValue(FORMAT_IDS[1] ?? 'json', value, secretName('custom-password')));
      await expectAccessible(page);
    });

    test('az keyvault shows a shell-history warning and a --file alternative that holds no value', async ({ page }) => {
      // The warning is an element in the page, never a browser dialog (window.alert).
      const dialogs: string[] = [];
      page.on('dialog', (d) => {
        dialogs.push(d.message());
        void d.dismiss();
      });
      await page.goto(url);
      const value = (await page.getByTestId('value').first().textContent()) ?? '';
      const trigger = page.getByRole('button', { name: tr('format.menuLabel', { n: 1 }) });
      await expect(page.getByRole('alert')).toHaveCount(0);

      // The warning is on the menu item itself, before anything is copied.
      await trigger.click();
      await expect(page.getByRole('menuitem', { name: new RegExp(tr('format.az-keyvault.hint')) })).toBeVisible();
      await page.getByRole('menuitem', { name: new RegExp(tr('format.az-keyvault.hint')) }).click();

      const alert = page.getByRole('alert');
      await expect(alert).toContainText(tr('format.az.warning'));
      await expect(alert).toContainText(tr('format.az.fileSteps'));
      const fileCommand = azKeyvaultFileCommand(secretName('custom-password'));
      await expect(alert.locator('code')).toHaveText(fileCommand);
      expect(await alert.textContent()).not.toContain(value);
      expect(await clipboard(page)).toBe(formatValue('az-keyvault', value, secretName('custom-password')));

      await alert.getByRole('button', { name: tr('format.az.copyFile') }).click();
      expect(await clipboard(page)).toBe(fileCommand);
      await expectAccessible(page);

      await alert.getByRole('button', { name: tr('format.az.dismiss') }).click();
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect(dialogs).toEqual([]);
    });

    test('other formats clear the warning', async ({ page }) => {
      await page.goto(url);
      const trigger = page.getByRole('button', { name: tr('format.menuLabel', { n: 1 }) });
      await trigger.click();
      await page.getByRole('menuitem', { name: new RegExp(tr('format.az-keyvault.hint')) }).click();
      await expect(page.getByRole('alert')).toHaveCount(1);
      await trigger.click();
      await page.getByRole('menuitem').first().click();
      await expect(page.getByRole('alert')).toHaveCount(0);
    });

    test('with several values, every value has its own menu that formats that value', async ({ page }) => {
      await page.goto(url);
      await page.getByLabel(tr('card.count')).fill('3');
      const values = await page.getByTestId('value').allTextContents();
      expect(values).toHaveLength(3);
      await page.getByRole('button', { name: tr('format.menuLabel', { n: 3 }) }).click();
      await page.getByRole('menuitem').nth(4).click(); // bash
      expect(await clipboard(page)).toBe(formatValue('bash', values[2] ?? '', secretName('custom-password')));
    });

    test('Destination is a setting kept in the URL hash, and it restricts the values', async ({ page }) => {
      await page.goto(`${root}g/strong/`);
      const meter = page.getByRole('meter');
      const before = await meter.getAttribute('aria-valuetext');
      await page.getByLabel(tr('param.destination')).selectOption('shell');
      await expect(page).toHaveURL(/#destination=shell$/);
      await expect(meter).not.toHaveAttribute('aria-valuetext', before ?? '');
      for (let i = 0; i < 30; i++) {
        await page.keyboard.press('r');
        expect((await page.getByTestId('value').first().textContent()) ?? '').not.toMatch(/[$`"'\\! ;&|]/);
      }
      await page.reload();
      await expect(page.getByLabel(tr('param.destination'))).toHaveValue('shell');
      // The hash holds settings only, never a value.
      expect(page.url()).not.toContain((await page.getByTestId('value').first().textContent()) ?? 'x');
    });

    test('csv destination: no value starts with = + - @', async ({ page }) => {
      await page.goto(`${root}g/custom-password/#symbols=1&length=4&lower=0&upper=0&digits=0&destination=csv`);
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press('r');
        expect((await page.getByTestId('value').first().textContent()) ?? '').not.toMatch(/^[=+\-@]/);
      }
    });

    test.describe('Name', () => {
      const nameField = (page: Page) => page.getByLabel(tr('format.name'));
      const copyAs = async (page: Page, i: number): Promise<void> => {
        await page.getByRole('button', { name: tr('format.menuLabel', { n: 1 }) }).click();
        await page.getByRole('menuitem').nth(i).click();
      };

      test('a valid name is used by every format, persisted in the hash, and restored on reload', async ({ page }) => {
        await page.goto(url);
        const value = (await page.getByTestId('value').first().textContent()) ?? '';
        await expect(nameField(page)).toHaveAttribute('placeholder', secretName('custom-password'));
        await nameField(page).fill('MY_TOKEN');
        await expect(page).toHaveURL(/[#&]name=MY_TOKEN(&|$)/);
        for (const [i, format] of FORMAT_IDS.entries()) {
          if (format === 'az-keyvault' || format === 'k8s-secret') continue; // MY_TOKEN has an underscore; covered below
          await copyAs(page, i);
          expect(await clipboard(page), format).toBe(formatValue(format, value, secretName('custom-password'), 'MY_TOKEN'));
        }
        await page.reload();
        await expect(nameField(page)).toHaveValue('MY_TOKEN');
        // Settings only: the value is not in the URL.
        expect(decodeURIComponent(page.url())).not.toContain(value);
      });

      test('formats that cannot hold the name are disabled, with the reason, and the rest still copy exactly', async ({ page }) => {
        await page.goto(url);
        const value = (await page.getByTestId('value').first().textContent()) ?? '';
        await nameField(page).fill('Jwt:Secret');
        await expect(page.locator('main')).toContainText(tr('format.nameUnsupported', { formats: '' }).split(':')[0] ?? '');
        await page.getByRole('button', { name: tr('format.menuLabel', { n: 1 }) }).click();
        const items = page.getByRole('menuitem');
        for (const [i, format] of FORMAT_IDS.entries()) {
          const ok = ['json', 'appsettings', 'user-secrets'].includes(format);
          if (ok) await expect(items.nth(i)).toBeEnabled();
          else {
            await expect(items.nth(i)).toBeDisabled();
            await expect(items.nth(i)).toContainText(tr('format.nameInvalid'));
          }
        }
        await items.nth(FORMAT_IDS.indexOf('appsettings')).click();
        expect(await clipboard(page)).toBe(formatValue('appsettings', value, secretName('custom-password'), 'Jwt:Secret'));
      });

      test('a hostile name is quoted where it is allowed and refused where it is not', async ({ page }) => {
        await page.goto(url);
        const value = (await page.getByTestId('value').first().textContent()) ?? '';
        const hostile = `x'; rm -rf / #"$(id)`;
        await nameField(page).fill(hostile);
        await expect(nameField(page)).toHaveAttribute('aria-invalid', 'false');
        await copyAs(page, FORMAT_IDS.indexOf('json'));
        const copied = await clipboard(page);
        expect(copied).toBe(formatValue('json', value, secretName('custom-password'), hostile));
        expect(JSON.parse(copied)).toHaveProperty([hostile], value);
        // Nothing that reaches a shell accepts it.
        await page.getByRole('button', { name: tr('format.menuLabel', { n: 1 }) }).click();
        for (const f of ['bash', 'powershell', 'env', 'user-secrets', 'az-keyvault'] as const) {
          await expect(page.getByRole('menuitem').nth(FORMAT_IDS.indexOf(f))).toBeDisabled();
        }
        await page.keyboard.press('Escape');
        await expect(page).toHaveURL(/name=/);
      });

      test('az uses the custom name in the --file command, fixed when it was copied', async ({ page }) => {
        await page.goto(url);
        await nameField(page).fill('prod-signing');
        await copyAs(page, FORMAT_IDS.indexOf('az-keyvault'));
        const alert = page.getByRole('alert');
        await expect(alert.locator('code')).toHaveText(azKeyvaultFileCommand(secretName('custom-password'), 'prod-signing'));
        await nameField(page).fill('other');
        await expect(alert.locator('code')).toHaveText(azKeyvaultFileCommand(secretName('custom-password'), 'prod-signing'));
      });

      test('a name with a control character in the URL is ignored', async ({ page }) => {
        for (const bad of ['a%0Ab', 'a%E2%80%AEb']) {
          await page.goto(`${url}&name=${bad}`);
          await expect(nameField(page)).toHaveValue('');
        }
      });

      test('the name field is accessible', async ({ page }) => {
        await page.goto(url);
        await nameField(page).fill('Jwt:Secret');
        await expectAccessible(page);
      });
    });
  });
}
