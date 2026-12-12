import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import astro from 'eslint-plugin-astro';

export default tseslint.config(
  { ignores: ['public/', 'dist/', '.astro/', 'node_modules/', 'test-results/', 'playwright-report/', '.claude/', '.agents/', '.claude-flow/'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...astro.configs.recommended,
  {
    // Build-time constants from `vite.define` in astro.config.mjs (declared in src/env.d.ts).
    languageOptions: { globals: { __APP_VERSION__: 'readonly', __APP_COMMIT__: 'readonly' } },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use core/random.ts (crypto.getRandomValues).' },
      ],
    },
  },
  // Node scripts run at build or CI time.
  { files: ['scripts/**/*.mjs'], languageOptions: { globals: { console: 'readonly', process: 'readonly' } } },
);
