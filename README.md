# secretgen

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/msayed/secretgen/badge)](https://scorecard.dev/viewer/?uri=github.com/msayed/secretgen)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/18055/badge)](https://www.bestpractices.dev/projects/18055)

Passwords, passphrases, keys and tokens, generated entirely in your browser. English and Arabic (right-to-left),
light and dark, works offline.

**Live:** <https://secretgen.dev>

![The secretgen board in dark theme](docs/screenshots/m4-board-en.png)

## What it is

A board of generators you pin and regenerate: strong passwords, passphrases, PINs, UUIDs, ULIDs, API keys, JWT
secrets, AES and HMAC keys, Wi-Fi passwords and more. Each one shows an exact entropy figure and a plain-language
strength label. Settings live in the page address, never the values. Search with `/`, regenerate everything with
`R`, copy the focused card with `C`. Screen-share mode hides values on screen.

## Privacy model

- **Everything runs in your browser.** There is no server component and no account.
- **Randomness** comes only from `crypto.getRandomValues()` (Web Crypto). `Math.random` is banned by lint.
  Selection uses rejection sampling, never `byte % n`, so results are uniform.
- **Nothing is sent anywhere.** The page makes requests to its own origin only: no analytics, no CDN, no remote
  fonts or images. A strict Content Security Policy enforces this, with hashed inline code only and no
  `unsafe-inline` or `unsafe-eval`.
- **Generated values are never stored, logged or put in the URL.** The only thing kept in `localStorage` is your
  preferences and board layout (`secretgen:prefs:v1`).
- **Offline.** A service worker stores the whole site after the first visit and updates itself, so you never keep
  running a stale build.

What this does not protect against: a compromised device or browser, or a malicious extension. You trust the code
you load each time you visit, which is why the source is public and you can build and host it yourself.

## Verify it yourself

Open [`/verify`](https://secretgen.dev/verify/) (or `/ar/verify/`). It lists every resource your browser loaded,
grouped by origin (there should be exactly one), shows the active Content Security Policy read from the page, and
reports the service-worker and offline status. To check independently in DevTools:

1. **Network**: reload and confirm the Domain column shows only `secretgen.dev`.
2. **Console**: no "Content Security Policy" errors.
3. **Elements**: search for `http-equiv="content-security-policy"` and read the policy.
4. **Application > Service Workers**: tick Offline and reload. The app still works and still generates values.
5. **Application > Local Storage**: only `secretgen:prefs:v1`, never a generated value.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Feedback and contributing

- **Bugs and feature requests:** [GitHub issues](https://github.com/msayed/secretgen/issues). See
  [CONTRIBUTING.md](CONTRIBUTING.md) for what to include.
- **Vulnerabilities:** report privately, as described in [SECURITY.md](SECURITY.md).
- **Code:** pull requests against `main`. The requirements and test policy are in [CONTRIBUTING.md](CONTRIBUTING.md).
- **Release notes:** [GitHub releases](https://github.com/msayed/secretgen/releases).
- **Reference:** pages, address parameters and output are described in [docs/INTERFACE.md](docs/INTERFACE.md).

## Local development

Requires Node 24 or newer.

```bash
npm install
npm run dev          # astro dev (no CSP and no service worker in dev)
npm run build        # static site in dist/
npm run preview      # serve dist/ on http://localhost:4321
npm run lint
npm run typecheck
npm test             # unit tests (Vitest)
npm run test:e2e     # Playwright against the preview build
```

Run `npm run build` before `npm run preview`; the CSP and the service worker only exist in the built site. The
project plan and milestones are in [docs/PLAN.md](docs/PLAN.md); conventions are in [CLAUDE.md](CLAUDE.md).

## License

[MIT](LICENSE). The EFF large wordlist (CC BY 4.0) and the Cairo and JetBrains Mono fonts (SIL OFL 1.1) keep their
own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
