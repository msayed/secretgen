import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { AstroPWAIntegration } from '@vite-pwa/astro';
import sitemap from '@astrojs/sitemap';
import { buildInfo } from './build-info.ts';

const meta = buildInfo();

export default defineConfig({
  // Custom domain at the root: no `base`. public/CNAME keeps GitHub Pages serving it.
  site: 'https://secretgen.dev',
  trailingSlash: 'always',
  build: { inlineStylesheets: 'never' },
  integrations: [
    react(),
    sitemap({
      // English lives at the root and Arabic under /ar/; every page has both, so each entry lists both alternates.
      i18n: { defaultLocale: 'en', locales: { en: 'en', ar: 'ar' } },
      // The integration does not emit x-default; point it at the English page, as the <head> links do.
      serialize(item) {
        const en = item.links?.find((l) => l.lang === 'en');
        if (en && !item.links?.some((l) => l.lang === 'x-default')) item.links?.push({ url: en.url, lang: 'x-default' });
        return item;
      },
    }),
    AstroPWAIntegration({
      // A security tool must never run a stale build: the new worker takes over and the page reloads.
      registerType: 'autoUpdate',
      // Registration lives in the external same-origin public/sw-register.js, so the CSP needs no extra hash.
      injectRegister: false,
      experimental: { directoryAndTrailingSlashHandler: true },
      manifest: {
        name: 'secretgen',
        short_name: 'secretgen',
        description: 'Passwords and secrets, generated in your browser.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#141310',
        theme_color: '#141310',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      generateSW: {
        // The whole build: pages in both languages, scripts, styles, fonts and the favicon.
        // The manifest and its icons are added by the plugin.
        globPatterns: ['**/*.{html,js,css,woff2,svg}'],
        // Pages not in the precache (unknown URLs) go to the network, so the host's real 404 answers online;
        // offline, the precached 404 page does. Precached pages are still served from the cache first.
        // Without this the plugin answers every unknown URL with the board page, online and offline.
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkOnly',
            options: { precacheFallback: { fallbackURL: '/404.html' } },
          },
        ],
        // The trailing-slash handler stores 404.html as "404/", a URL nobody requests; keep it as the file it is.
        manifestTransforms: [
          async (entries) => ({ manifest: entries.map((e) => (e.url === '404/' ? { ...e, url: '404.html' } : e)), warnings: [] }),
        ],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  security: {
    // Hash-based CSP emitted as a <meta> per page (PLAN.md §7, M3 notes). `script-src` and
    // `style-src` come from Astro with hashes; the rest mirrors PLAN.md §2.6.
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
      ],
    },
  },
  // Never inline assets as data: URIs; the CSP has no data: in font-src.
  vite: {
    plugins: [tailwindcss()],
    build: { assetsInlineLimit: 0 },
    define: { __APP_VERSION__: JSON.stringify(meta.version), __APP_COMMIT__: JSON.stringify(meta.commit) },
  },
});
