// Cumulative Layout Shift while a page loads and its islands render. Lighthouse's limit for "good" is 0.1.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const PAGES = ['', 'ar/', 'g/passphrase/', 'ar/g/policy-ad/'];
const VIEWPORTS = [
  { name: 'desktop', width: 1350, height: 940 },
  { name: '360px', width: 360, height: 780 },
];
const LIMIT = 0.1;

interface Shift {
  value: number;
  sources: string[];
}

/** Records every layout shift not caused by recent input, from the first paint on. */
async function observe(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __shifts: Shift[] };
    w.__shifts = [];
    const describe = (n: Node | null): string => {
      if (!(n instanceof Element)) return String(n?.nodeName);
      return `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}${n.getAttribute('data-testid') ? `[${n.getAttribute('data-testid')}]` : ''}.${[...n.classList].slice(0, 3).join('.')}`;
    };
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources: { node: Node | null }[] }[]) {
        if (!e.hadRecentInput) w.__shifts.push({ value: e.value, sources: e.sources.map((s) => describe(s.node)) });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
}

for (const vp of VIEWPORTS) {
  test.describe(`CLS at ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    for (const path of PAGES) {
      test(`/${path} stays below ${LIMIT}`, async ({ page }) => {
        await observe(page);
        await page.goto(path);
        // Islands rendered, fonts in, and a moment for any late shift to be reported.
        await expect(page.locator('[data-card-id]').first()).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 500))));

        const shifts = await page.evaluate(() => (window as unknown as { __shifts: Shift[] }).__shifts);
        const cls = shifts.reduce((s, e) => s + e.value, 0);
        test.info().annotations.push({ type: 'CLS', description: cls.toFixed(4) });
        expect(cls, `layout shifts: ${JSON.stringify(shifts)}`).toBeLessThan(LIMIT);
      });
    }
  });
}

test('the skeletons in the server HTML hold blank tiles, never a value', async ({ request }) => {
  for (const path of PAGES) {
    const html = await (await request.get(path)).text();
    const cells = [...html.matchAll(/<span class="flap-cell">([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(cells.length, path).toBeGreaterThan(0);
    // Blank (no-break space), or a line-break separator such as the passphrase's "-".
    for (const c of cells) expect(c, path).toMatch(/^(\u00a0|&nbsp;|&#160;|[-. _])$/);
  }
});
