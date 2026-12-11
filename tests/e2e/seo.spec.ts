import { expect, test } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { generators } from '../../src/registry';
import { expectClean, watch } from './helpers';

const SITE = 'https://secretgen.dev';
const LANGS = ['en', 'ar'] as const;
/** Every page of the build as [lang, path below the language root]. */
const pages = LANGS.flatMap((lang) => ['', 'verify/', ...generators.map((g) => `g/${g.id}/`)].map((path) => [lang, path] as const));
const urlPath = (lang: string, path: string): string => `${lang === 'ar' ? 'ar/' : ''}${path}`;

const decode = (s: string): string =>
  s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

interface Head {
  title: string;
  meta: Map<string, string>;
  jsonLd: unknown[];
}

async function head(request: APIRequestContext, path: string): Promise<Head> {
  const res = await request.get(path);
  expect(res.ok(), path).toBe(true);
  const html = await res.text();
  const meta = new Map<string, string>();
  for (const tag of html.match(/<meta [^>]*>/g) ?? []) {
    const key = /(?:name|property)="([^"]+)"/.exec(tag)?.[1];
    const content = /content="([^"]*)"/.exec(tag)?.[1];
    if (key && content !== undefined && !meta.has(key)) meta.set(key, decode(content));
  }
  const jsonLd = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1] ?? '') as unknown);
  return { title: decode(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? ''), meta, jsonLd };
}

test('every page has its own title and meta description, sized for search results', async ({ request }) => {
  const titles = new Map<string, string>();
  const descriptions = new Map<string, string>();
  for (const [lang, path] of pages) {
    const where = `/${urlPath(lang, path)}`;
    const h = await head(request, where);
    const description = h.meta.get('description') ?? '';
    expect(h.title.length, `${where} title`).toBeGreaterThan(15);
    expect(h.title.length, `${where} title too long: ${h.title}`).toBeLessThanOrEqual(65);
    expect(description.length, `${where} description`).toBeGreaterThan(70);
    expect(description.length, `${where} description too long`).toBeLessThanOrEqual(165);
    expect(titles.get(h.title), `duplicate title on ${where} and ${titles.get(h.title)}`).toBeUndefined();
    expect(descriptions.get(description), `duplicate description on ${where} and ${descriptions.get(description)}`).toBeUndefined();
    titles.set(h.title, where);
    descriptions.set(description, where);
  }
  expect(titles.size).toBe(pages.length);
  expect(pages.length).toBe(2 * (generators.length + 2));
});

test('every page has Open Graph and Twitter tags with absolute URLs', async ({ request }) => {
  for (const [lang, path] of pages) {
    const where = `/${urlPath(lang, path)}`;
    const h = await head(request, where);
    const m = (k: string): string => h.meta.get(k) ?? '';
    expect(m('og:type'), where).toBe('website');
    expect(m('og:title'), where).toBe(h.title);
    expect(m('og:description'), where).toBe(m('description'));
    expect(m('og:url'), where).toBe(`${SITE}/${urlPath(lang, path)}`);
    expect(m('og:image'), where).toBe(`${SITE}/og.png`);
    expect(m('og:image:width'), where).toBe('1200');
    expect(m('og:image:height'), where).toBe('630');
    expect(m('og:image:alt').length, where).toBeGreaterThan(10);
    expect(m('og:locale'), where).toBe(lang === 'ar' ? 'ar_AR' : 'en_US');
    expect(m('og:locale:alternate'), where).toBe(lang === 'ar' ? 'en_US' : 'ar_AR');
    expect(m('twitter:card'), where).toBe('summary_large_image');
    expect(m('twitter:title'), where).toBe(h.title);
    expect(m('twitter:description'), where).toBe(m('description'));
    expect(m('twitter:image'), where).toBe(`${SITE}/og.png`);
  }
});

test('the OG image is a 1200x630 PNG served from our own origin', async ({ request }) => {
  const res = await request.get('/og.png');
  expect(res.ok()).toBe(true);
  expect(res.headers()['content-type']).toContain('image/png');
  const png = await res.body();
  expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test('robots.txt allows crawling and points at the sitemap', async ({ request }) => {
  const res = await request.get('/robots.txt');
  expect(res.ok()).toBe(true);
  const body = await res.text();
  expect(body).toMatch(/^User-agent: \*$/m);
  expect(body).not.toMatch(/^Disallow: ./m);
  expect(body).toContain(`Sitemap: ${SITE}/sitemap-index.xml`);
});

test('the sitemap lists every page with en, ar and x-default alternates', async ({ request }) => {
  const index = await (await request.get('/sitemap-index.xml')).text();
  expect(index).toContain(`${SITE}/sitemap-0.xml`);
  const xml = await (await request.get('/sitemap-0.xml')).text();
  const entries = new Map<string, string[]>();
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const block = m[1] ?? '';
    entries.set(/<loc>([^<]+)<\/loc>/.exec(block)?.[1] ?? '', [...block.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((l) => `${l[1]} ${l[2]}`));
  }
  expect(entries.size).toBe(pages.length);
  for (const [lang, path] of pages) {
    const links = entries.get(`${SITE}/${urlPath(lang, path)}`);
    expect(links, `missing from sitemap: ${urlPath(lang, path)}`).toBeDefined();
    expect([...(links ?? [])].sort()).toEqual(
      [`en ${SITE}/${path}`, `ar ${SITE}/ar/${path}`, `x-default ${SITE}/${path}`].sort(),
    );
  }
});

test('the home page declares a free SecurityApplication; generator pages declare breadcrumbs', async ({ request }) => {
  for (const lang of LANGS) {
    const home = (await head(request, `/${urlPath(lang, '')}`)).jsonLd;
    expect(home).toHaveLength(1);
    expect(home[0]).toMatchObject({
      '@type': 'WebApplication',
      applicationCategory: 'SecurityApplication',
      isAccessibleForFree: true,
      offers: { price: '0' },
      inLanguage: lang,
      url: `${SITE}/${urlPath(lang, '')}`,
    });
  }
  for (const [lang, path] of pages.filter(([, p]) => p.startsWith('g/'))) {
    const [crumbs, ...rest] = (await head(request, `/${urlPath(lang, path)}`)).jsonLd as Record<string, unknown>[];
    expect(rest).toEqual([]);
    expect(crumbs?.['@type']).toBe('BreadcrumbList');
    const items = crumbs?.['itemListElement'] as { position: number; item: string }[];
    expect(items.map((i) => [i.position, i.item])).toEqual([
      [1, `${SITE}/${urlPath(lang, '')}`],
      [2, `${SITE}/${urlPath(lang, path)}`],
    ]);
  }
});

test('JSON-LD never breaks the CSP, and pages still make zero external requests', async ({ context }) => {
  for (const path of ['./', 'ar/', 'g/jwt-secret/', 'ar/g/jwt-secret/', 'verify/']) {
    const page = await context.newPage();
    const w = await watch(page);
    await page.goto(path);
    await expect(page.locator('main h1')).toBeVisible();
    // The JSON-LD block is present, is a data block, and is not treated as an unhashed script.
    const ld = await page.locator('script[type="application/ld+json"]').count();
    expect(ld).toBe(path.includes('verify') ? 0 : 1);
    await expectClean(page, w);
    await page.close();
  }
});
