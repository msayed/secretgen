import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ACCENTS } from '../../src/lib/prefs';
import { t } from '../../src/i18n';
import { expectAccessible, expectClean, shortcutsReady, watch } from './helpers';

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

for (const lang of ['en', 'ar'] as const) {
  test(`GitHub header link is localized and fits the toolbar (${lang})`, async ({ page }) => {
    await page.goto(lang === 'ar' ? './ar/' : './');
    const label = t('nav.github', {}, lang);
    const link = page.getByRole('banner').getByRole('link', { name: label });
    await expect(link).toHaveAttribute('href', 'https://github.com/msayed/secretgen');
    await expect(link).toHaveAttribute('title', label);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 390, 640, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(link.locator('svg')).toBeInViewport({ ratio: 1 });
      expect(await page.getByRole('banner').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    }
  });
}

test.describe('themes and accents', () => {
  for (const theme of ['dark', 'light']) {
    for (const accent of ACCENTS) {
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
    await expect(page).toHaveURL(/^http:\/\/localhost:4321\/g\/wifi-password\/#length=30&charset=symbols$/);
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  });

  test('every page declares both language alternates', async ({ page }) => {
    await page.goto('ar/g/uuid-v7/');
    const alts = await page.locator('link[rel="alternate"]').evaluateAll((els) => els.map((e) => `${e.getAttribute('hreflang')} ${e.getAttribute('href')}`));
    expect(alts).toContain('en https://secretgen.dev/g/uuid-v7/');
    expect(alts).toContain('ar https://secretgen.dev/ar/g/uuid-v7/');
    expect(alts).toContain('x-default https://secretgen.dev/g/uuid-v7/');
  });

  test('every page has a self-referencing canonical on the custom domain', async ({ page }) => {
    for (const [path, canonical] of [['', 'https://secretgen.dev/'], ['ar/', 'https://secretgen.dev/ar/'], ['g/hex/', 'https://secretgen.dev/g/hex/'], ['ar/g/hex/', 'https://secretgen.dev/ar/g/hex/']] as const) {
      await page.goto(path || './');
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
      expect(await page.locator('link[rel="canonical"]').count()).toBe(1);
    }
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
    await shortcutsReady(page, 'r');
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
    expect(href).toBe('/favicon.svg');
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

    await shortcutsReady(page, 'r');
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
    await shortcutsReady(page, 'r');
    await page.keyboard.press('r');
    await expect.poll(async () => (await strong.getByTestId('value').first().textContent()) ?? '').not.toBe(before);
    expect(await page.locator('.is-flipping').count()).toBe(0);
    const anim = await strong.locator('.flap-cell').first().evaluate((el) => getComputedStyle(el).animationName);
    expect(anim).toBe('none');
  });

  test('screen-share mode shows bullets as tiles without animating', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: t('mask.toggle') }).click();
    await shortcutsReady(page, 'r');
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
      await shortcutsReady(page, 'r');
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

test.describe('tile visibility, word wrapping, numbers', () => {
  const ratio = (a: string, b: string): number => {
    const lum = (rgb: string): number => {
      const [r, g, bl] = must(rgb.match(/[\d.]+/g)).slice(0, 3).map((n) => {
        const c = Number(n) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * must(r) + 0.7152 * must(g) + 0.0722 * must(bl);
    };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (must(hi) + 0.05) / (must(lo) + 0.05);
  };

  for (const theme of ['dark', 'light']) {
    for (const accent of ACCENTS) {
      test(`${theme} + ${accent}: tiles are at least 3:1 against the card, text 4.5:1`, async ({ page }) => {
        await page.goto('./');
        await expect(page.locator('[data-card-id]').first()).toBeVisible();
        await choose(page, theme, accent);
        const colors = await card(page, 'strong').evaluate((el) => {
          const tile = getComputedStyle(el.querySelector('.flap-cell') as Element);
          return { tile: tile.backgroundColor, text: tile.color, card: getComputedStyle(el).backgroundColor };
        });
        expect(ratio(colors.tile, colors.card)).toBeGreaterThanOrEqual(3);
        expect(ratio(colors.text, colors.tile)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  test('tiles have a visible seam and a gap, so values never read as spaced text', async ({ page }) => {
    await page.goto('./');
    const cell = card(page, 'strong').locator('.flap-cell').first();
    await expect(cell).toBeVisible();
    const style = await cell.evaluate((el) => {
      const s = getComputedStyle(el);
      return { image: s.backgroundImage, gap: s.marginInlineEnd };
    });
    expect(style.image).toContain('linear-gradient');
    expect(parseFloat(style.gap)).toBeGreaterThan(0);
  });

  for (const lang of ['en', 'ar'] as const) {
    const root = lang === 'ar' ? 'ar/' : '';
    test(`[${lang}] passphrase and UUID wrap only at separators; no word or group is split`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      for (const [id, minRows] of [['passphrase', 2], ['uuid-v4', 1]] as const) {
        await page.goto(`${root}g/${id}/`);
        if (id === 'passphrase') await page.getByLabel(t('card.count', {}, lang)).fill('5');
        await expect(page.getByTestId('tiles').first()).toBeVisible();
        const n = await page.getByTestId('tiles').count();
        for (let v = 0; v < n; v++) {
          const words = await page.getByTestId('tiles').nth(v).locator('.flap-word').evaluateAll((els) =>
            els.map((w) => {
              const tops = new Set([...w.querySelectorAll('.flap-cell')].map((c) => Math.round(c.getBoundingClientRect().top)));
              return { oneRow: tops.size === 1, text: w.textContent ?? '', top: Math.round(w.getBoundingClientRect().top) };
            }),
          );
          expect(words.length).toBeGreaterThan(1);
          expect(words.every((w) => w.oneRow)).toBe(true);
          // Every word except the last ends with the separator, so a break can only follow a separator.
          for (const w of words.slice(0, -1)) expect(w.text).toMatch(/-$/);
          if (id === 'passphrase') expect(new Set(words.map((w) => w.top)).size).toBeGreaterThanOrEqual(minRows);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      }
    });
  }

  test('hex still wraps anywhere, and a segment longer than a line wraps inside itself', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('g/hex/');
    expect(await page.getByTestId('tiles').first().locator('.flap-word').count()).toBe(0);
    await page.goto('g/ulid/');
    await expect(page.getByTestId('tiles').first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const rows = await page.getByTestId('tiles').first().locator('.flap-cell').evaluateAll((cs) => new Set(cs.map((c) => Math.round(c.getBoundingClientRect().top))).size);
    expect(rows).toBeLessThanOrEqual(3);
  });

  test('the separator choice drives the break characters (dot and none)', async ({ page }) => {
    await page.goto('g/passphrase/#words=4&separator=dot&wordCase=lower');
    await expect(page.getByTestId('tiles').first()).toBeVisible();
    const words = await page.getByTestId('tiles').first().locator('.flap-word').allTextContents();
    expect(words.length).toBe(4);
    for (const w of words.slice(0, -1)) expect(w).toMatch(/\.$/);
    await page.goto('about:blank'); // a hash-only goto would not reload the page
    await page.goto('g/passphrase/#words=4&separator=none&wordCase=lower');
    await expect(page.getByTestId('tiles').first()).toBeVisible();
    expect(await page.getByTestId('tiles').first().locator('.flap-word').count()).toBe(0);
  });

  test('Arabic entropy numbers use the same digits and decimal mark on the board and the generator page', async ({ page }) => {
    const readMeters = async (): Promise<string[]> => page.getByRole('meter').evaluateAll((els) => els.map((e) => e.getAttribute('aria-valuetext') ?? ''));
    await page.goto('ar/');
    await expect(page.getByRole('meter').first()).toBeVisible();
    const board = await readMeters();
    await page.goto('ar/g/wifi-password/#length=24&charset=symbols');
    await expect(page.getByRole('meter')).toBeVisible();
    const single = await readMeters();
    for (const text of [...board, ...single]) expect(text).toMatch(/[٠-٩]+٫[٠-٩] بت$/);
    const visible = await page.locator('main').innerText();
    expect(visible).toMatch(/[٠-٩]+٫[٠-٩]/);
    expect(visible).not.toMatch(/[٠-٩],[٠-٩]|\d\.\d/);
  });
});
