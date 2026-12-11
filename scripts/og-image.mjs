// Renders public/og.png (1200x630) in the departure-board style of the site.
// Run `node scripts/og-image.mjs` after changing the design; the PNG is committed.
import { chromium } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';

const font = (pkg, file) => pathToFileURL(resolve('node_modules', pkg, 'files', file)).href;
const ROWS = [
  ['PASSWORDS', 'READY'],
  ['KEYS & TOKENS', 'READY'],
  ['NOTHING SENT', 'LOCAL'],
];
const tiles = (text) =>
  [...text].map((c) => `<span class="tile${c === ' ' ? ' gap' : ''}">${c === '&' ? '&amp;' : c === ' ' ? '' : c}</span>`).join('');

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:Mono;src:url(${font('@fontsource-variable/jetbrains-mono', 'jetbrains-mono-latin-wght-normal.woff2')});font-weight:100 800}
@font-face{font-family:Cairo;src:url(${font('@fontsource/cairo', 'cairo-latin-700-normal.woff2')});font-weight:700}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#141310;color:#f4eedd;font-family:Cairo,sans-serif;padding:64px 80px;display:flex;flex-direction:column;justify-content:space-between;border-top:14px solid #ffd23f}
.top{display:flex;align-items:baseline;justify-content:space-between}
.name{font-size:84px;font-weight:700;letter-spacing:-2px;color:#ffd23f;line-height:1}
.url{font:600 28px Mono;color:#b5ad99}
.board{display:flex;flex-direction:column;gap:18px}
.row{display:flex;align-items:center;gap:36px}
.word{display:flex;gap:6px}
.tile{width:64px;height:88px;border-radius:6px;background:linear-gradient(to bottom,transparent 43px,#14130f 43px,#14130f 45px,transparent 45px),#736e5f;color:#fffaf0;font:700 56px/88px Mono;text-align:center}
.tile.gap{background:none;width:30px}
.status{font:700 26px Mono;color:#ffd23f;letter-spacing:3px;border:3px solid #ffd23f;border-radius:6px;padding:8px 16px}
.tag{font-size:34px;font-weight:700;color:#f4eedd}
</style></head><body>
<div class="top"><div class="name">secretgen</div><div class="url">secretgen.dev</div></div>
<div class="board">${ROWS.map(([text, status]) => `<div class="row"><div class="word">${tiles(text)}</div><div class="status">${status}</div></div>`).join('')}</div>
<div class="tag">Passwords and secrets, generated in your browser.</div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
// A file: page (not about:blank) may load the local font files.
const file = join(mkdtempSync(join(tmpdir(), 'og-')), 'og.html');
writeFileSync(file, html);
await page.goto(pathToFileURL(file).href);
await page.evaluate('document.fonts.ready');
await page.screenshot({ path: 'public/og.png' });
await browser.close();
