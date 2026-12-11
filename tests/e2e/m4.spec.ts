import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { t } from '../../src/i18n';
import { expectAccessible, expectClean, watch } from './helpers';

const attr = (page: Page, name: 'theme' | 'accent'): Promise<string | undefined> =>
  page.evaluate((n) => document.documentElement.dataset[n], name);
const card = (page: Page, id: string) => page.locator(`[data-card-id="${id}"]`);
const must = <T,>(v: T | null | undefined): T => {
  if (v === null || v === undefined) throw new Error('expected a value');
  return v;
};

async function choose(page: Page, theme: string, accent: string): Promise<void> {
  await page.getByRole('button', { name: t('appearance.title') }).click();
  await page.getByRole('radio', { name: t(`theme.${theme}`) }).check();
  await page.getByRole('radio', { name: t(`accent.${accent}`) }).check();
  await page.keyboard.press('Escape');
}

test.describe('themes and accents', () => {
  for (const theme of ['dark', 'light']) {
    for (const accent of ['yellow', 'blue']) {
      test(`${theme} + ${accent}: applied, persisted, accessible on board and generator page`, async ({ page }) => {
        const w = await watch(page);
        await page.goto('./');
        await expect(page.locator('[data-card-id]').first()).toBeVisible();
        await choose(page, theme, accent);
        expect(await attr(page, 'theme')).toBe(theme);
        expect(await attr(page, 'accent')).toBe(accent);
        await expectAccessible(page);

        await page.goto('g/hex/');
        await expect(page.getByTestId('value').first()).toBeVisible();
        expect(await attr(page, 'theme')).toBe(theme);
        expect(await attr(page, 'accent')).toBe(accent);
        await expectAccessible(page);
        await expectClean(page, w);
      });
    }
  }

  test('the flap tiles stay dark in the light theme', async ({ page }) => {
    await page.goto('./');
    await choose(page, 'light', 'yellow');
    const tile = card(page, 'strong').locator('.flap-cell').first();
    const bg = await tile.evaluate((el) => getComputedStyle(el).backgroundColor);
    const page_ = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const lum = (rgb: string): number => must(rgb.match(/\d+/g)).slice(0, 3).map(Number).reduce((a, b) => a + b, 0);
    expect(lum(bg)).toBeLessThan(200);
    expect(lum(page_)).toBeGreaterThan(600);
  });

  test('the saved theme is applied before the app script runs (no flash)', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('secretgen:prefs:v1', JSON.stringify({ theme: 'light', accent: 'blue', board: [] })));
    await page.route('**/_astro/*.js', (route) => route.abort());
    await page.goto('./');
    expect(await attr(page, 'theme')).toBe('light');
    expect(await attr(page, 'accent')).toBe('blue');
  });

  test('"Match system" follows prefers-color-scheme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('./');
    await expect(page.locator('[data-card-id]').first()).toBeVisible();
    expect(await attr(page, 'theme')).toBe('light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => attr(page, 'theme')).toBe('dark');
  });

  test('corrupt stored preferences fall back to the defaults', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('secretgen:prefs:v1', '{"theme":"neon","accent":"pink"'));
    await page.goto('./');
    await expect(page.locator('[data-card-id]').first()).toBeVisible();
    expect(await attr(page, 'accent')).toBe('yellow');
  });
});

test.describe('language', () => {
  test('toggle keeps the page and its settings, flips direction, and works back', async ({ page }) => {
    await page.goto('g/wifi-password/#length=30&charset=symbols');
    await expect(page.getByTestId('value').first()).toBeVisible();
    await page.getByRole('link', { name: t('lang.switchTo', {}, 'en') }).click();
    await expect(page).toHaveURL(/\/ar\/g\/wifi-password\/#length=30&charset=symbols$/);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { level: 1, name: t('generator.wifi-password.title', {}, 'ar') })).toBeVisible();
    expect((await page.getByTestId('value').first().textContent())?.length).toBe(30);
    // Controls and aria names are Arabic.
    await expect(page.getByRole('button', { name: t('action.copyCard', { title: t('generator.wifi-password.title', {}, 'ar') }, 'ar') })).toBeVisible();

    await page.getByRole('link', { name: t('lang.switchTo', {}, 'ar') }).click();
    await expect(page).toHaveURL(/\/secretgen\/g\/wifi-password\/#length=30&charset=symbols$/);
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  });

  test('every page declares both language alternates', async ({ page }) => {
    await page.goto('ar/g/uuid-v7/');
    const alts = await page.locator('link[rel="alternate"]').evaluateAll((els) => els.map((e) => `${e.getAttribute('hreflang')} ${e.getAttribute('href')}`));
    expect(alts).toContain('en https://msayed.github.io/secretgen/g/uuid-v7/');
    expect(alts).toContain('ar https://msayed.github.io/secretgen/ar/g/uuid-v7/');
  });

  test('Arabic search finds generators, with spelling variants', async ({ page }) => {
    await page.goto('ar/');
    const search = page.getByRole('combobox', { name: t('search.label', {}, 'ar') });
    await search.fill('كلمه مرور قويه');
    const options = page.getByRole('listbox', { name: t('search.label', {}, 'ar') }).getByRole('option');
    await expect(options.first()).toHaveText(t('generator.strong.title', {}, 'ar'));
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/ar\/g\/strong\/$/);
  });

  test('RTL layout: handle at the right edge, menu opens toward the start, no horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('ar/');
    const first = card(page, 'strong');
    await expect(first).toBeVisible();
    const box = must(await first.boundingBox());
    const handle = must(await first.getByTestId('drag-handle').boundingBox());
    const more = must(await first.getByRole('button', { name: t('action.more', { title: t('generator.strong.title', {}, 'ar') }, 'ar') }).boundingBox());
    expect(handle.x - box.x).toBeGreaterThan(box.x + box.width - (handle.x + handle.width) - 1 + 100); // handle sits at the right
    expect(more.x).toBeLessThan(handle.x); // actions run toward the left
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await expectAccessible(page);
  });

  test('values stay left-to-right inside the Arabic page', async ({ page }) => {
    await page.goto('ar/g/uuid-v4/');
    const value = page.getByTestId('value').first();
    await expect(value).toBeVisible();
    expect(await value.evaluate((el) => getComputedStyle(el).direction)).toBe('ltr');
  });

  test('Arabic board keeps the keyboard shortcuts and copy working', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('ar/');
    const strong = card(page, 'strong');
    const before = (await strong.getByTestId('value').first().textContent()) ?? '';
    await page.keyboard.press('r');
    await expect.poll(async () => (await strong.getByTestId('value').first().textContent()) ?? '').not.toBe(before);
    await strong.getByRole('button', { name: t('action.copyCard', { title: t('generator.strong.title', {}, 'ar') }, 'ar') }).click();
    await expect(strong.getByRole('status')).toHaveText(t('status.copied', {}, 'ar'));
  });
});

test.describe('fonts and favicon', () => {
  test('Cairo (Latin and Arabic) and JetBrains Mono load from our own origin', async ({ page }) => {
    const fonts: string[] = [];
    page.on('response', (r) => {
      if (/\.woff2?$/.test(new URL(r.url()).pathname)) fonts.push(new URL(r.url()).pathname);
    });
    await page.goto('ar/');
    await expect(page.locator('[data-card-id]').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(fonts.some((f) => /cairo-arabic/.test(f))).toBe(true);
    expect(fonts.some((f) => /jetbrains-mono-latin/.test(f))).toBe(true);
    expect(await page.evaluate(() => document.fonts.check('16px "JetBrains Mono Variable"'))).toBe(true);
    expect(await page.evaluate(() => document.fonts.check('16px Cairo'))).toBe(true);
  });

  test('a real SVG favicon is linked, served from our origin, and /favicon.ico is never requested', async ({ page }) => {
    const urls: string[] = [];
    page.on('request', (r) => urls.push(new URL(r.url()).pathname));
    await page.goto('./');
    const href = await page.locator('link[rel="icon"]').getAttribute('href');
    expect(href).toBe('/secretgen/favicon.svg');
    const res = await page.request.get(href ?? '');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('svg');
    expect(await res.text()).toContain('<svg');
    expect(urls).not.toContain('/favicon.ico');
  });
});

test.describe('split-flap animation', () => {
  test('regenerating flips the tiles using classes only, then settles; the DOM text is always the value', async ({ page }) => {
    const w = await watch(page);
    await page.goto('./');
    const strong = card(page, 'strong');
    await expect(strong.getByTestId('value').first()).toBeVisible();
    expect(await strong.locator('.is-flipping').count()).toBe(0);
    const before = (await strong.getByTestId('value').first().textContent()) ?? '';

    await page.keyboard.press('r');
    await expect(strong.locator('.is-flipping').first()).toBeVisible();
    expect(await page.locator('[style]').count()).toBe(0);
    expect(await strong.locator('.is-flipping[data-from]').count()).toBeGreaterThan(0);
    const after = (await strong.getByTestId('value').first().textContent()) ?? '';
    expect(after).not.toBe(before);
    expect(after).toHaveLength(16);
    expect(await strong.locator('.is-flipping').first().evaluate((el) => getComputedStyle(el).animationName)).toContain('flap-in');

    await expect(strong.locator('.is-flipping')).toHaveCount(0, { timeout: 3000 });
    expect((await strong.getByTestId('value').first().textContent()) ?? '').toBe(after);
    await expectClean(page, w);
  });

  test('the card regenerate button flips only that card', async ({ page }) => {
    await page.goto('./');
    await expect(card(page, 'strong').getByTestId('value').first()).toBeVisible();
    await card(page, 'strong').getByRole('button', { name: t('action.regenerate', { title: t('generator.strong.title') }) }).click();
    await expect(card(page, 'strong').locator('.is-flipping').first()).toBeVisible();
    expect(await card(page, 'uuid-v4').locator('.is-flipping').count()).toBe(0);
  });

  test('reduced motion: values still change, but nothing animates', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('./');
    const strong = card(page, 'strong');
    const before = (await strong.getByTestId('value').first().textContent()) ?? '';
    await page.keyboard.press('r');
    await expect.poll(async () => (await strong.getByTestId('value').first().textContent()) ?? '').not.toBe(before);
    expect(await page.locator('.is-flipping').count()).toBe(0);
    const anim = await strong.locator('.flap-cell').first().evaluate((el) => getComputedStyle(el).animationName);
    expect(anim).toBe('none');
  });

  test('screen-share mode shows bullets as tiles without animating', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: t('mask.toggle') }).click();
    await page.keyboard.press('r');
    await expect(card(page, 'strong').locator('.flap-cell')).toHaveCount(4);
    expect(await page.locator('.is-flipping').count()).toBe(0);
  });
});

test.describe('flap tiles: bidi, accessibility, copy, long values', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });
  const clipboard = async (page: Page): Promise<string> => (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');

  test('Arabic page: symbols such as - ( . render in generated order, left to right', async ({ page }) => {
    await page.goto('ar/g/wifi-password/#length=63&charset=symbols');
    const countField = page.getByLabel(t('card.count', {}, 'ar'));
    await countField.fill('20');
    await expect(page.getByTestId('value')).toHaveCount(20);
    const values = await page.getByTestId('value').allTextContents();
    const joined = values.join('\n');
    expect(joined).toContain('-');
    expect(joined).toContain('(');
    expect(joined).toContain('.');

    const box = page.getByTestId('tiles').first().locator('xpath=..');
    expect(await box.evaluate((el) => [el.getAttribute('dir'), getComputedStyle(el).direction, getComputedStyle(el).unicodeBidi])).toEqual(['ltr', 'ltr', 'isolate']);

    // Rendered tiles are exactly the generated strings (what the copy button copies).
    expect(await page.getByTestId('tiles').allTextContents()).toEqual(values);
    await page.getByRole('button', { name: t('action.copyCard', { title: t('generator.wifi-password.title', {}, 'ar') }, 'ar') }).click();
    expect(await clipboard(page)).toBe(joined);

    // Visual order: on each line the tiles run left to right, in DOM order.
    const rects = await page.getByTestId('tiles').first().locator('.flap-cell').evaluateAll((cells) =>
      cells.map((c) => {
        const r = c.getBoundingClientRect();
        return { x: r.left, y: Math.round(r.top) };
      }),
    );
    for (let i = 1; i < rects.length; i++) {
      const prev = must(rects[i - 1]);
      const cur = must(rects[i]);
      if (cur.y === prev.y) expect(cur.x).toBeGreaterThan(prev.x);
      else expect(cur.y).toBeGreaterThan(prev.y);
    }
  });

  for (const [id, title] of [['hex', 'generator.hex.title'], ['passphrase', 'generator.passphrase.title']] as const) {
    test(`${id}: tiles are hidden from assistive tech, the value is exposed once, and select-and-copy is exact`, async ({ page }) => {
      await page.goto(`g/${id}/`);
      const value = page.getByTestId('value').first();
      await expect(value).toBeVisible();
      const text = (await value.textContent()) ?? '';
      expect(text.length).toBeGreaterThan(30);

      await expect(page.getByTestId('tiles').first()).toHaveAttribute('aria-hidden', 'true');
      await expect(value).not.toHaveAttribute('aria-hidden', 'true');
      expect(await page.getByTestId('tiles').first().textContent()).toBe(text);
      const tree = await page.locator('[data-card-id]').ariaSnapshot();
      expect(tree.split(text).length - 1).toBe(1); // exactly once in the accessibility tree
      expect(await value.evaluate((el) => getComputedStyle(el).userSelect)).toBe('none');
      await expectAccessible(page);

      // Triple click selects the line of tiles.
      await page.getByTestId('tiles').first().locator('.flap-cell').nth(3).click({ clickCount: 3 });
      await page.keyboard.press('Control+c');
      expect(await clipboard(page)).toBe(text);

      // Dragging across the tiles.
      await page.evaluate(() => window.getSelection()?.removeAllRanges());
      const cells = page.getByTestId('tiles').first().locator('.flap-cell');
      const first = must(await cells.first().boundingBox());
      const last = must(await cells.last().boundingBox());
      await page.mouse.move(first.x - 2, first.y + first.height / 2);
      await page.mouse.down();
      await page.mouse.move(last.x + last.width + 4, last.y + last.height / 2, { steps: 8 });
      await page.mouse.up();
      await page.keyboard.press('Control+c');
      expect(await clipboard(page)).toBe(text);
      expect(title).toBeTruthy();
    });
  }

  test('long values at 360px: 64-char hex and 6-word passphrase, ten each, wrap cleanly and cap the animation', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    for (const [id, expectedLen] of [['hex', 64], ['passphrase', null]] as const) {
      await page.goto(`g/${id}/`);
      await page.getByLabel(t('card.count')).fill('10');
      await expect(page.getByTestId('value')).toHaveCount(10);
      const lens = (await page.getByTestId('value').allTextContents()).map((v) => v.length);
      if (expectedLen) expect(lens.every((n) => n === expectedLen)).toBe(true);

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const cardBox = must(await page.locator('[data-card-id]').boundingBox());
      const tiles = page.getByTestId('tiles');
      for (let i = 0; i < 10; i++) {
        const b = must(await tiles.nth(i).boundingBox());
        expect(b.x).toBeGreaterThanOrEqual(cardBox.x);
        expect(b.x + b.width).toBeLessThanOrEqual(cardBox.x + cardBox.width + 0.5);
      }
      const first = tiles.first().locator('.flap-cell');
      const rows = await first.evaluateAll((cells) => new Set(cells.map((c) => Math.round(c.getBoundingClientRect().top))).size);
      expect(rows).toBeLessThanOrEqual(id === 'hex' ? 5 : 6);
      const cell = must(await first.first().boundingBox());
      expect(cell.height).toBeGreaterThanOrEqual(20);
      expect(await first.first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);

      // Animation is capped: 10 values x up to 64+ cells never flip more than 96 tiles.
      const before = await page.getByTestId('value').allTextContents();
      await page.locator('h1').click(); // leave the count field: shortcuts ignore typing targets
      await page.keyboard.press('r');
      await expect.poll(async () => page.locator('.is-flipping').count()).toBeGreaterThan(0);
      expect(await page.locator('.is-flipping').count()).toBeLessThanOrEqual(96);
      await expect(page.locator('.is-flipping')).toHaveCount(0, { timeout: 3000 });
      const after = await page.getByTestId('value').allTextContents();
      expect(after).not.toEqual(before);
      expect(await page.getByTestId('tiles').allTextContents()).toEqual(after);
      expect(await page.locator('[style]').count()).toBe(0);
    }
  });
});
