import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Custom domain at the root: no `base`. public/CNAME keeps GitHub Pages serving it.
  site: 'https://secretgen.dev',
  trailingSlash: 'always',
  build: { inlineStylesheets: 'never' },
  integrations: [react()],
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
  vite: { plugins: [tailwindcss()], build: { assetsInlineLimit: 0 } },
});
