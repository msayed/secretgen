# Contributing to secretgen

Thanks for helping. secretgen is a small project with one maintainer, so clear reports and focused pull requests
help most.

## Reporting a bug

Open an issue: <https://github.com/msayed/secretgen/issues/new>. Search
[existing issues](https://github.com/msayed/secretgen/issues?q=is%3Aissue) first.

Include:

- the page (for example `https://secretgen.dev/g/passphrase/`) and the settings you used (the part of the address
  after `#`);
- what you expected and what happened;
- your browser, its version and your operating system;
- for a layout or right-to-left problem, a screenshot and the language (English or Arabic).

**Never paste a generated value you intend to use.** Generate a throwaway one if the value matters to the report.

**Security problems are not bugs to file in public.** Report them privately as described in
[SECURITY.md](SECURITY.md).

Issues and pull requests are welcome in English or Arabic. The maintainer aims to acknowledge new issues within
14 days.

## Suggesting a feature

Open an issue that describes the problem first and the solution second: which system or format the value is for,
and a link to its official documentation (password policy, key format, RFC). New generators follow published specs,
not guesses.

## Contributing code

1. Fork the repository and create a branch from `main`.
2. Make a focused change: one fix or feature per pull request.
3. Run the checks below until they all pass.
4. Open a pull request against `main` describing what changed and why. Link the issue it fixes.

CI runs the same checks on every push and pull request, and nothing deploys unless they pass. The maintainer
reviews every pull request before it is merged.

### Requirements for an acceptable contribution

These are the project's hard rules. A pull request that breaks one will not be merged.

- **Randomness** comes only from `crypto.getRandomValues()` through `src/core/random.ts` (`randomInt`,
  `randomBytes`, `pick`, `shuffle`). `Math.random` is banned by lint, and so is `byte % n`.
- **Required character classes:** regenerate the whole value until it complies; never inject characters.
- **No requests to other origins:** no analytics, CDNs, remote fonts or images.
- **Content Security Policy:** no unhashed inline `<script>` or `<style>`, no `unsafe-inline` or `unsafe-eval`, and no
  `style=` attributes.
- **Generated values are never stored, logged or put in the URL.**
- **Specs:** when a rule or format is unclear, link the official document in the generator's `docsUrl`.
- **TypeScript** in `strict` mode with no `any`. Pure logic lives in `src/core/` with no DOM access.
- **Generators** are registered in `src/registry.ts`; the UI, pages and search derive from it.
- **Text** goes in `src/i18n/en.json` and `src/i18n/ar.json`, both in the same change. No hardcoded UI strings.
- **Right-to-left:** CSS logical properties only (`ms-*`, `me-*`, `ps-*`, `start`, `end`), never `left`/`right`.
- **Motion** respects `prefers-reduced-motion`.
- **Dependencies:** keep them minimal. Justify any new runtime dependency in the pull request and commit the
  lockfile.
- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `test:`,
  `chore:`, `docs:`).
- **Original work only:** do not copy code, text or design from other generator sites.

The full conventions are in [CLAUDE.md](CLAUDE.md) and the architecture in [docs/PLAN.md](docs/PLAN.md).

## Tests

### Test policy

Every change that adds or changes behaviour adds or updates automated tests in the same pull request:

- **New generator:** unit tests for length, alphabet, required character classes, entropy and its format specifics.
- **Changes to `src/core/random.ts`:** the chi-square uniformity tests must pass.
- **Changes to pages, layout or build config:** end-to-end tests, which also assert zero requests to other origins
  and zero CSP violations.
- **Bug fix:** a test that fails without the fix.

### Running the tests

Requires Node 24 or newer.

```bash
npm ci
npm run lint
npm run typecheck
npm test                          # unit tests (Vitest)
npx playwright install chromium   # once
npm run test:e2e                  # end-to-end (Playwright) against a production build
npm run budget                    # JavaScript size budget; run after npm run build
```

Unit tests live in `tests/unit/`, end-to-end tests in `tests/e2e/`. Work is done when `lint`, `typecheck`, `test`
and `test:e2e` all pass.

## License

By contributing you agree that your contribution is licensed under the project's [MIT License](LICENSE).
