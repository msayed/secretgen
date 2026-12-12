// Fails if any built page loads more JavaScript (gzip) than the budget. Run after `npm run build`.
// Counted per page: inline scripts, <script src>, island component and renderer modules, and every module
// they import statically. Lazy `import()` chunks are not counted: they load only when a feature asks for them.
import { readFileSync, readdirSync } from 'node:fs';
import { join, posix, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

// About 15% above the largest page when it was set (145.7 KiB on / and /ar/, December 2026).
const BUDGET_BYTES = 168 * 1024;
const DIST = 'dist';

const gz = (text) => gzipSync(text).length;
const htmlFiles = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? htmlFiles(join(dir, e.name)) : e.name.endsWith('.html') ? [join(dir, e.name)] : [],
  );

const STATIC_IMPORT = /(?:\bfrom\s*|\bimport\s*)["']([^"']+\.js)["']/g;
function addModule(url, seen) {
  if (seen.has(url)) return;
  seen.add(url);
  const code = readFileSync(join(DIST, url), 'utf8');
  for (const [, spec] of code.matchAll(STATIC_IMPORT)) {
    if (spec.startsWith('.')) addModule(posix.join(posix.dirname(url), spec), seen);
    else if (spec.startsWith('/')) addModule(spec, seen);
  }
}

const pages = htmlFiles(DIST).map((file) => {
  const html = readFileSync(file, 'utf8');
  const modules = new Set();
  let inline = 0;
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const src = /\bsrc="([^"]+)"/.exec(attrs)?.[1];
    if (src) addModule(src, modules);
    else if (!/type="application\/(ld\+)?json"/.test(attrs) && body.trim()) inline += gz(body);
  }
  for (const [, url] of html.matchAll(/\b(?:component-url|renderer-url|before-hydration-url)="([^"]+)"/g)) addModule(url, modules);
  const external = [...modules].reduce((n, url) => n + gz(readFileSync(join(DIST, url))), 0);
  return { page: `/${relative(DIST, file).replaceAll('\\', '/')}`, bytes: inline + external };
});

pages.sort((a, b) => b.bytes - a.bytes);
const kb = (n) => `${(n / 1024).toFixed(1)} KiB`;
const top = pages[0];
console.log(`JS (gzip) per page, ${pages.length} pages. Largest: ${top.page} ${kb(top.bytes)}; budget ${kb(BUDGET_BYTES)}.`);
for (const p of pages.slice(0, 5)) console.log(`  ${kb(p.bytes).padStart(10)}  ${p.page}`);
const over = pages.filter((p) => p.bytes > BUDGET_BYTES);
if (over.length) {
  console.error(`Over budget: ${over.map((p) => `${p.page} (${kb(p.bytes)})`).join(', ')}`);
  process.exit(1);
}
