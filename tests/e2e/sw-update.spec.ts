// A deployed update reaches a page the old service worker controls, with one reload and no refresh loop.
// Two builds that differ only in the commit (the /verify version line) are served in turn from one origin.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const PORT = 4329;
const ORIGIN = `http://localhost:${PORT}`;
const SHA_A = 'a'.repeat(40);
const SHA_B = 'b'.repeat(40);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
};

let work: string;
let root: string; // the build being served; switching it is the "deploy"
let server: Server;

function build(sha: string): string {
  const out = join(work, sha.slice(0, 1));
  execFileSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'build', '--outDir', out], {
    env: { ...process.env, GITHUB_SHA: sha },
    stdio: 'ignore',
  });
  return out;
}

/** Static hosting like GitHub Pages: directory URLs serve index.html, unknown paths the 404 page. */
function serve(): Server {
  return createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url ?? '/', ORIGIN).pathname)).replace(/^([/\\])+/, '');
    let file = join(root, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    const found = file.startsWith(root) && existsSync(file) && statSync(file).isFile();
    const body = readFileSync(found ? file : join(root, '404.html'));
    res.writeHead(found ? 200 : 404, { 'content-type': TYPES[extname(found ? file : '.html')] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  }).listen(PORT);
}

const shownCommit = (page: Page) => page.getByTestId('build-commit');

test.describe('service worker update', () => {
  test.describe.configure({ timeout: 300_000 });

  test.beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), 'secretgen-sw-'));
    const a = build(SHA_A);
    build(SHA_B);
    root = a;
    server = serve();
  });

  test.afterAll(() => {
    server?.close();
    if (work) rmSync(work, { recursive: true, force: true });
  });

  test('a new build takes over after one reload and still works offline', async ({ page, context }) => {
    await page.goto(`${ORIGIN}/verify/`);
    await expect(shownCommit(page)).toHaveText(SHA_A.slice(0, 7));
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

    // Deploy B. One reload by the test; the page then moves to B by itself.
    root = join(work, 'b');
    let navigations = 0;
    page.on('framenavigated', (f) => {
      if (f === page.mainFrame()) navigations++;
    });
    await page.reload();
    await expect(shownCommit(page)).toHaveText(SHA_B.slice(0, 7), { timeout: 30_000 });
    // Our reload, plus at most the one the register script makes when B takes control: no loop.
    expect(navigations).toBeLessThanOrEqual(2);
    expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(`${ORIGIN}/sw.js`);

    // B is what is stored for offline use now.
    await context.setOffline(true);
    await page.goto(`${ORIGIN}/verify/`);
    await expect(shownCommit(page)).toHaveText(SHA_B.slice(0, 7));
    await page.goto(`${ORIGIN}/`);
    await expect(page.locator('[data-card-id]').first()).toBeVisible();
    expect(navigations).toBeLessThanOrEqual(4);
  });
});
