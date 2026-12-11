import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { t } from '../../src/i18n';
import { expectAccessible, expectClean, watch } from './helpers';

/** Waits until the service worker is active and has taken control of the page (the precache is complete by then). */
async function controlled(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
}

async function precacheCount(page: Page): Promise<number> {
  return page.evaluate(async () => {
    let n = 0;
    for (const name of await caches.keys()) if (name.includes('precache')) n += (await (await caches.open(name)).keys()).length;
    return n;
  });
}

const values = (page: Page): Promise<string[]> => page.getByTestId('value').allTextContents();

test.describe('offline', () => {
  test('after one visit the whole site works offline, in both languages, and still generates', async ({ page, context }) => {
    await page.goto('./');
    await expect(page.locator('[data-card-id]').first()).toBeVisible();
    await controlled(page);
    // Every page, script, style and font of the build is stored: more than a handful of entries.
    expect(await precacheCount(page)).toBeGreaterThan(80);

    await context.setOffline(true);
    const failed: string[] = [];
    page.on('requestfailed', (r) => failed.push(r.url()));

    for (const [path, ready] of [
      ['./', page.locator('[data-card-id]').first()],
      ['ar/', page.locator('[data-card-id]').first()],
      ['g/hex/', page.getByTestId('value').first()],
      ['ar/g/uuid-v7/', page.getByTestId('value').first()],
      ['g/passphrase/', page.getByTestId('value').first()],
    ] as const) {
      await page.goto(path);
      await expect(ready).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.fonts.check('16px "JetBrains Mono Variable"'))).toBe(true);

      // Generating works with no network.
      const before = await values(page);
      await page.getByRole('button', { name: /Regenerate|إعادة توليد/ }).first().click();
      await expect.poll(() => values(page)).not.toEqual(before);
      expect((await values(page)).every((v) => v.length > 0)).toBe(true);
    }
    expect(failed).toEqual([]);
  });

  test('the Arabic board works offline with its fonts and RTL layout', async ({ page, context }) => {
    await page.goto('ar/');
    await controlled(page);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('[data-card-id]').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.fonts.check('16px Cairo'))).toBe(true);
  });

  test('offline status is reported on /verify', async ({ page, context }) => {
    await page.goto('verify/');
    await controlled(page);
    await expect(page.getByTestId('sw-state')).toHaveText(t('verify.sw.controlling'));
    await context.setOffline(true);
    await expect(page.getByTestId('net-state')).toHaveText(t('verify.net.offline'));
    await page.reload();
    await expect(page.getByTestId('net-state')).toHaveText(t('verify.net.offline'));
    await expect(page.getByTestId('origin')).toHaveCount(1);
  });

  test('the worker auto-updates: new worker takes over at once (skipWaiting + claim), page reloads, registration is external', async ({ page }) => {
    const sw = await (await page.request.get('/sw.js')).text();
    expect(sw).toContain('self.skipWaiting');
    const runtime = /importScripts\("\.\/(workbox-[^"]+\.js)"\)/.exec(sw)?.[1];
    expect(runtime, 'workbox runtime import').toBeTruthy();
    expect(await (await page.request.get(`/${runtime ?? ''}`)).text()).toContain('clients.claim()');
    // The worker file itself is never served from a stale HTTP cache by the registration.
    const register = await (await page.request.get('/sw-register.js')).text();
    expect(register).toContain("updateViaCache: 'none'");
    expect(register).toContain('location.reload()');
    await page.goto('./');
    const scripts = await page.locator('script').evaluateAll((els) => els.map((e) => ({ src: e.getAttribute('src'), inline: !e.getAttribute('src') })));
    expect(scripts.map((s) => s.src).filter(Boolean)).toContain('/sw-register.js');
  });

  test('the manifest is valid and its icons exist', async ({ page }) => {
    await page.goto('./');
    expect(await page.locator('link[rel="manifest"]').getAttribute('href')).toBe('/manifest.webmanifest');
    const manifest = (await (await page.request.get('/manifest.webmanifest')).json()) as { name: string; start_url: string; scope: string; display: string; icons: { src: string; sizes: string }[] };
    expect(manifest).toMatchObject({ name: 'secretgen', start_url: '/', scope: '/', display: 'standalone' });
    for (const icon of manifest.icons) {
      const res = await page.request.get(icon.src);
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type']).toContain('image/png');
    }
    expect(manifest.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  });

  test('registering the worker adds no CSP violation and no unhashed inline script', async ({ page, context }) => {
    const w = await watch(page);
    await page.goto('./');
    await controlled(page);
    await page.reload();
    await expect(page.locator('[data-card-id]').first()).toBeVisible();
    await expectClean(page, w);
    void (context as BrowserContext);
  });
});

test.describe('/verify', () => {
  for (const lang of ['en', 'ar'] as const) {
    const root = lang === 'ar' ? 'ar/' : '';
    const tr = (key: string, vars: Record<string, string | number> = {}): string => t(key, vars, lang);

    test(`[${lang}] reports exactly one origin, the active CSP, and the worker status`, async ({ page }) => {
      const w = await watch(page);
      await page.goto(`${root}verify/`);
      await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
      await expect(page.getByRole('heading', { level: 1, name: tr('verify.title') })).toBeVisible();

      const origins = page.getByTestId('origin');
      await expect(origins).toHaveCount(1);
      await expect(origins.first().locator('bdi')).toHaveText('http://localhost:4321');
      await expect(page.getByTestId('origin-summary')).toContainText('http://localhost:4321');

      // Every resource the page loaded is listed under that one origin.
      await origins.first().locator('summary').click();
      const listed = await origins.first().locator('details li').allTextContents();
      expect(listed.length).toBeGreaterThan(3);
      expect(listed.some((u) => u.includes('/_astro/'))).toBe(true);
      expect(listed.some((u) => u.includes('.woff2'))).toBe(true);

      // The CSP shown is the one on the page.
      const meta = await page.locator('meta[http-equiv="content-security-policy"]').getAttribute('content');
      expect(meta).toContain("default-src 'self'");
      const shown = await page.getByTestId('csp').innerText();
      for (const d of ['default-src', 'script-src', 'style-src', 'connect-src', 'object-src']) expect(shown).toContain(d);
      expect(shown).toContain("'self'");
      expect(shown).not.toMatch(/unsafe-(inline|eval)/);
      await expect(page.getByTestId('csp-status')).toHaveText(tr('verify.csp.clean'));

      // Steps are present.
      for (let n = 1; n <= 5; n++) await expect(page.getByText(tr(`verify.steps.${n}`))).toBeVisible();
      await expectClean(page, w);
      await expectAccessible(page);
    });
  }

  test('Arabic counts use Arabic digits', async ({ page }) => {
    await page.goto('ar/verify/');
    await expect(page.getByTestId('origin').first()).toBeVisible();
    await expect(page.getByTestId('origin-summary')).toContainText(/[٠-٩]+/);
    await expect(page.getByTestId('sw-precache')).toContainText(/[٠-٩]+/);
  });

  test('every page links to /verify in the footer, in its own language', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('link', { name: t('nav.verify', {}, 'en') }).click();
    await expect(page).toHaveURL(/\/verify\/$/);
    await page.goto('ar/g/hex/');
    await page.getByRole('link', { name: t('nav.verify', {}, 'ar') }).click();
    await expect(page).toHaveURL(/\/ar\/verify\/$/);
  });

  test('the language toggle works on /verify', async ({ page }) => {
    await page.goto('verify/');
    await page.getByRole('link', { name: t('lang.switchTo', {}, 'en') }).click();
    await expect(page).toHaveURL(/\/ar\/verify\/$/);
  });
});

test.describe('release files', () => {
  test('security.txt is served with the required RFC 9116 fields and is not expired', async ({ page }) => {
    const res = await page.request.get('/.well-known/security.txt');
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toMatch(/^Contact: https:\/\/github\.com\/msayed\/secretgen\/security\/advisories\/new$/m);
    expect(body).toMatch(/^Canonical: https:\/\/secretgen\.dev\/\.well-known\/security\.txt$/m);
    const expires = /^Expires: (.+)$/m.exec(body)?.[1];
    expect(expires, 'Expires field').toBeTruthy();
    const when = new Date(expires ?? '').getTime();
    expect(when, 'security.txt Expires must be in the future: renew it').toBeGreaterThan(Date.now());
    expect(when).toBeLessThan(Date.now() + 366 * 24 * 3600 * 1000);
  });
});
