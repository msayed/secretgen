# CLAUDE.md — secretgen

Client-only password & secret generator. Full plan: `docs/PLAN.md`. Read it before starting any milestone.

## Commands

```bash
npm install
npm run dev          # astro dev
npm run build        # astro build → dist/
npm run preview
npm run lint         # eslint
npm run typecheck    # astro check && tsc --noEmit
npm test             # vitest run
npm run test:e2e     # playwright test (against preview build)
```

Keep these script names; CI calls them.

## Security rules (never break these)

- Randomness: only `crypto.getRandomValues()` / Web Crypto. `Math.random` is forbidden; ESLint enforces it with `no-restricted-properties`.
- Use `core/random.ts` (`randomInt`, `randomBytes`, `pick`, `shuffle`) everywhere. Never `byte % n` directly.
- Required character classes: regenerate the whole value until compliant. Never inject chars.
- No runtime requests to any origin other than our own. No analytics, CDNs, remote fonts, or remote images.
- No inline `<script>`/`<style>` in the build output; the CSP meta tag must stay strict.
- Never store, log, or put generated values in the URL. `console.log` of a value is a bug.
- If a rule or format spec (password policy, UUID v7, machineKey, etc.) is unclear, look up the official doc and put its URL in `docsUrl`. Don't guess.

## Code conventions

- TypeScript `strict`, no `any`. Pure logic lives in `src/core/` with no DOM access.
- Every generator is a `GeneratorDef` registered in `src/registry.ts`. UI, pages, and search derive from the registry; no hardcoded generator lists elsewhere.
- No hardcoded UI strings: use `src/i18n/{en,ar}.json`. Add both languages in the same change.
- RTL: CSS logical properties only (`ms-*`, `me-*`, `ps-*`, `start`, `end`), never `left/right`.
- Animations must respect `prefers-reduced-motion`.
- Keep dependencies minimal; justify each new runtime dependency in the PR description. Pin versions via lockfile.

## Testing

- New generator ⇒ unit tests for length, alphabet, required classes, entropy, and format specifics.
- Touching `core/random.ts` ⇒ run the chi-square tests.
- Touching pages/build config ⇒ run e2e (zero external requests, zero CSP violations).
- Work is not done until `lint`, `typecheck`, `test`, and `test:e2e` pass.

## Workflow

- Work one milestone at a time (see `docs/PLAN.md` §7). Stop at the end of a milestone and summarize what changed and what's next.
- Small commits, Conventional Commits (`feat:`, `fix:`, `test:`, `chore:`, `docs:`).
- Do not copy code, text, guides, or design from randomkeygen.com or any other generator site.
