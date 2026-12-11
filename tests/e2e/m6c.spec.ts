import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import jsQR from 'jsqr';
import { t } from '../../src/i18n';
import { expectAccessible, expectClean, watch } from './helpers';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const clipboard = async (page: Page): Promise<string> => (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
const firstValue = async (page: Page): Promise<string> => (await page.getByTestId('value').first().textContent()) ?? '';

/** Rebuilds the QR modules from the card's SVG path ("M<x> <y>h1v1h-1z" per dark module) and decodes them. */
async function decodeCardQr(page: Page): Promise<string> {
  const svg = page.getByTestId('wifi-card').locator('svg');
  const [viewBox, d] = await Promise.all([svg.getAttribute('viewBox'), svg.locator('path').getAttribute('d')]);
  const size = Number((viewBox ?? '').split(' ')[2]);
  const scale = 4;
  const px = size * scale;
  const pixels = new Uint8ClampedArray(px * px * 4).fill(255);
  for (const m of (d ?? '').matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    const [x, y] = [Number(m[1]), Number(m[2])];
    for (let dy = 0; dy < scale; dy++) {
      for (let dx = 0; dx < scale; dx++) {
        const at = ((y * scale + dy) * px + x * scale + dx) * 4;
        pixels.fill(0, at, at + 3);
      }
    }
  }
  const result = jsQR(pixels, px, px);
  if (!result) throw new Error('QR code not found');
  return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(result.binaryData));
}

for (const lang of ['en', 'ar'] as const) {
  const root = lang === 'ar' ? 'ar/' : '';
  const tr = (key: string, vars: Record<string, string | number> = {}): string => t(key, vars, lang);

  test.describe(`[${lang}] enterprise pack`, () => {
    test('machineKey is one web.config element and has no Copy as… menu', async ({ page }) => {
      const w = await watch(page);
      await page.goto(`${root}g/machine-key/`);
      expect(await firstValue(page)).toMatch(/^<machineKey validationKey="[0-9A-F]{64}" decryptionKey="[0-9A-F]{64}" validation="HMACSHA256" decryption="AES" \/>$/);
      await expect(page.getByRole('button', { name: tr('format.menuLabel', { n: 1 }) })).toHaveCount(0);
      await expectClean(page, w);
    });

    test('CREATE LOGIN puts the typed login in brackets, escaped, and keeps it out of the password', async ({ page }) => {
      await page.goto(`${root}g/sql-login/#length=8`);
      expect(await firstValue(page)).toMatch(/^CREATE LOGIN \[login_name\] WITH PASSWORD = '[^']{8}', CHECK_POLICY = ON;$/);
      await page.getByLabel(tr('input.login')).fill('app]x');
      await expect(page.getByTestId('value').first()).toContainText('[app]]x]');
      const v = await firstValue(page);
      const password = /PASSWORD = '([^']*)'/.exec(v)?.[1] ?? '';
      expect(password).toHaveLength(8);
      expect(password.toLowerCase()).not.toContain('app]x');
      expect(page.url()).not.toContain('app');
      await expectAccessible(page);
    });

    test('ALTER USER quotes the user and the password', async ({ page }) => {
      await page.goto(`${root}g/oracle-alter-user/`);
      await page.getByLabel(tr('input.oracleUser')).fill('scott');
      await expect(page.getByTestId('value').first()).toContainText('ALTER USER "SCOTT" IDENTIFIED BY "');
      expect(await firstValue(page)).toMatch(/^ALTER USER "SCOTT" IDENTIFIED BY "[^"]{20}";$/);
    });

    test('the ASP.NET Core key copies as a SymmetricSecurityKey line', async ({ page }) => {
      await page.goto(`${root}g/aspnet-signing-key/`);
      const key = await firstValue(page);
      expect(key).toMatch(/^[A-Za-z0-9+/]{86}==$/);
      await page.getByRole('button', { name: tr('format.menuLabel', { n: 1 }) }).click();
      await page.getByRole('menuitem').first().click();
      expect(await clipboard(page)).toBe(`var signingKey = new SymmetricSecurityKey(Convert.FromBase64String(@"${key}"));`);
    });

    test('the Azure Storage-style key says it is for test fixtures', async ({ page }) => {
      await page.goto(`${root}g/azure-storage-test-key/`);
      expect(await firstValue(page)).toMatch(/^[A-Za-z0-9+/]{86}==$/);
      await expect(page.getByText(tr('note.azure-storage-test-key'))).toBeVisible();
    });
  });

  test.describe(`[${lang}] Wi-Fi guest card`, () => {
    test('the QR code decodes to exactly the escaped WIFI payload', async ({ page }) => {
      const w = await watch(page);
      await page.goto(`${root}g/wifi-password/#charset=symbols&length=24`);
      const ssid = 'Café; "Lobby" \\ 2,3:4';
      await page.getByLabel(tr('wifi.ssid')).fill(ssid);
      const card = page.getByTestId('wifi-card');
      await expect(card).toBeVisible();
      const password = await firstValue(page);
      const escape = (s: string): string => s.replace(/[\\;,:"]/g, (c) => `\\${c}`);
      const field = (s: string): string => (/^[0-9A-Fa-f]+$/.test(s) ? `"${escape(s)}"` : escape(s));
      expect(await decodeCardQr(page)).toBe(`WIFI:T:WPA;S:${field(ssid)};P:${field(password)};;`);
      await expect(card).toContainText(ssid);
      await expect(card).toContainText(password);
      await expect(card.getByRole('img', { name: tr('wifi.qrLabel', { ssid }) })).toBeVisible();

      await page.getByLabel(tr('wifi.hidden')).check();
      expect(await decodeCardQr(page)).toBe(`WIFI:T:WPA;S:${field(ssid)};P:${field(password)};H:true;;`);

      // The network name stays in the tab.
      expect(page.url()).not.toContain('Lobby');
      expect(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).not.toContain('Lobby');
      await expectClean(page, w);
      await expectAccessible(page);
    });

    test('printing shows only the card', async ({ page }) => {
      await page.goto(`${root}g/wifi-password/`);
      await page.getByLabel(tr('wifi.ssid')).fill('Guest');
      await expect(page.getByTestId('wifi-card')).toBeVisible();
      await page.emulateMedia({ media: 'print' });
      const visibility = (selector: string): Promise<string> => page.locator(selector).first().evaluate((el) => getComputedStyle(el).visibility);
      expect(await visibility('header')).toBe('hidden');
      expect(await visibility('footer')).toBe('hidden');
      expect(await visibility('[data-testid="tiles"]')).toBe('hidden');
      expect(await visibility('[data-testid="wifi-card"]')).toBe('visible');
      expect(await visibility('[data-testid="wifi-card"] svg')).toBe('visible');
    });

    test('screen-share mode hides the card', async ({ page }) => {
      await page.goto(`${root}g/wifi-password/`);
      await page.getByRole('button', { name: tr('mask.toggle') }).click();
      await page.getByLabel(tr('wifi.ssid')).fill('Guest');
      await expect(page.getByTestId('wifi-card')).toHaveCount(0);
      await expect(page.getByText(tr('wifi.masked'))).toBeVisible();
    });
  });

  test.describe(`[${lang}] bulk export`, () => {
    test('downloads N values as RFC 4180 CSV with formula cells protected', async ({ page }) => {
      await page.goto(`${root}g/base64-32/`);
      await page.getByText(tr('bulk.title')).click();
      await page.getByLabel(tr('bulk.count', { max: 1000 })).fill('300');
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: tr('bulk.download') }).click()]);
      expect(download.suggestedFilename()).toBe('base64-32-values.csv');
      const text = readFileSync((await download.path()) ?? '', 'utf8');
      const lines = text.split('\r\n');
      expect(lines.shift()).toBe('value');
      expect(lines.pop()).toBe('');
      expect(lines).toHaveLength(300);
      for (const line of lines) {
        expect(line).toMatch(/^'?[A-Za-z0-9+/]{43}=$/);
        expect(line.startsWith("'")).toBe(line.startsWith("'+"));
      }
    });

    test('downloads username + password pairs as JSON, each password avoiding its username', async ({ page }) => {
      await page.goto(`${root}g/policy-sqlserver/#length=8`);
      await page.getByText(tr('bulk.title')).click();
      await page.getByLabel(tr('bulk.mode.pairs')).check();
      const users = ['ab', '=cmd', 'o"brien, jr', 'zz'];
      await page.getByLabel(tr('bulk.usernames', { max: 1000 })).fill(users.join('\n'));
      await page.getByLabel(tr('bulk.format.json')).check();
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: tr('bulk.download') }).click()]);
      const pairs = JSON.parse(readFileSync((await download.path()) ?? '', 'utf8')) as { username: string; password: string }[];
      expect(pairs.map((p) => p.username)).toEqual(users);
      for (const { username, password } of pairs) expect(password.toLowerCase()).not.toContain(username.toLowerCase());
      expect(page.url()).not.toContain('brien');
    });

    test('the downloaded CSV starts with EF BB BF only when Excel-compatible is on', async ({ page }) => {
      await page.goto(`${root}g/hex/`);
      await page.getByText(tr('bulk.title')).click();
      await page.getByLabel(tr('bulk.count', { max: 1000 })).fill('3');
      const save = async (): Promise<Buffer> => {
        const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: tr('bulk.download') }).click()]);
        return readFileSync((await download.path()) ?? '');
      };
      const bom = page.getByLabel(tr('bulk.bom'));
      await expect(bom).not.toBeChecked();
      expect([...(await save()).subarray(0, 3)]).toEqual([...Buffer.from('val')]);
      await bom.check();
      const marked = await save();
      expect([...marked.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      expect(marked.subarray(3, 8).toString('utf8')).toBe('value');
      // JSON has no such option.
      await page.getByLabel(tr('bulk.format.json')).check();
      await expect(bom).toHaveCount(0);
      expect((await save())[0]).toBe('['.charCodeAt(0));
    });

    test('refuses a count out of range with an in-page alert', async ({ page }) => {
      await page.goto(`${root}g/hex/`);
      await page.getByText(tr('bulk.title')).click();
      await page.getByLabel(tr('bulk.count', { max: 1000 })).fill('1001');
      await page.getByRole('button', { name: tr('bulk.download') }).click();
      await expect(page.getByRole('alert')).toHaveText(tr('bulk.invalidCount', { max: 1000 }));
    });
  });
}

test.describe('404 and small fixes', () => {
  test('an unknown URL gets the bilingual 404 page, which is not indexed', async ({ page }) => {
    const w = await watch(page);
    const res = await page.goto('no-such-page/');
    expect(res?.status()).toBe(404);
    // The browser logs the document's own 404 status; that one message is the point of this page, not a fault.
    const expected = 'Failed to load resource: the server responded with a status of 404 (Not Found)';
    expect(w.errors).toEqual([expected]);
    w.errors.length = 0;
    await expect(page.getByTestId('not-found-en')).toHaveText(t('notFound.title', {}, 'en'));
    await expect(page.getByTestId('not-found-ar')).toHaveText(t('notFound.title', {}, 'ar'));
    await expect(page.locator('[data-card-id]')).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    await expectClean(page, w);
    await expectAccessible(page);
  });

  test('with the service worker in control, an unknown URL never gets the board, online or offline', async ({ page, context }) => {
    await page.goto('./');
    await expect(page.locator('[data-card-id]').first()).toBeVisible();
    // Ready means: this page is controlled, and the precache holds the 404 page. Workbox keys revisioned entries
    // as "/404.html?__WB_REVISION__=…", hence ignoreSearch.
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    await expect.poll(() => page.evaluate(async () => (await caches.match('/404.html', { ignoreSearch: true })) !== undefined)).toBe(true);

    const notFound = async (path: string): Promise<void> => {
      await page.goto(path);
      await expect(page.getByTestId('not-found-en')).toHaveText(t('notFound.title', {}, 'en'));
      await expect(page.getByTestId('not-found-ar')).toHaveText(t('notFound.title', {}, 'ar'));
      await expect(page.locator('[data-card-id]')).toHaveCount(0);
    };

    // Online: the worker passes unknown pages to the network, which answers 404.
    const res = await page.goto('g/online-missing/');
    expect(res?.status()).toBe(404);
    await notFound('g/online-missing/');

    await context.setOffline(true);
    await notFound('ar/g/missing/');
    await notFound('nothing-here');
    // Real pages still come from the precache.
    await page.goto('g/hex/');
    await expect(page.getByTestId('value').first()).toBeVisible();
  });

  test('/verify states the CSP precisely', async ({ page }) => {
    for (const lang of ['en', 'ar'] as const) {
      await page.goto(lang === 'ar' ? 'ar/verify/' : 'verify/');
      await expect(page.getByText(t('verify.csp.clean', {}, lang))).toBeVisible();
    }
    expect(t('verify.csp.clean', {}, 'en')).toContain('no unhashed inline scripts and no eval');
  });

  test('an api-key prefix starting with - is ignored from the URL', async ({ page }) => {
    await page.goto('g/api-key/#prefix=-x_');
    expect(await firstValue(page)).toMatch(/^sk_[A-Za-z0-9]{32}$/);
  });
});
