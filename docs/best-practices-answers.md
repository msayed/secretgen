# OpenSSF Best Practices: passing-level answers

Answers for the secretgen entry on <https://www.bestpractices.dev/> (passing level, 67 criteria from
<https://www.bestpractices.dev/en/criteria/0>). Checked on 2026-12-12 against `main` at
[`9f4de21`](https://github.com/msayed/secretgen/commit/9f4de21e9e48509775aa131390ada9d7426d0581).

- **Level** is the criterion's own: MUST, SHOULD or SUGGESTED.
- **†** marks an answer that relies on a file added with this document (`CONTRIBUTING.md`, `docs/INTERFACE.md`, the
  README "Feedback and contributing" section). Those links work once the change is pushed to `main`.
- **(owner)** marks a statement about the maintainer's knowledge or practice that only the owner can make.

Abbreviations in links: `R` = `https://github.com/msayed/secretgen`, `S` = `https://secretgen.dev`. Paste the full
URLs into the form.

## Summary

| | MUST | SHOULD | SUGGESTED |
| --- | --- | --- | --- |
| Met | 39 | 9 | 11 |
| Unmet | 0 | 0 | 3 |
| N/A | 4 | 1 | 0 |

All MUST and SHOULD criteria are Met or N/A, so the project qualifies for the passing badge. The three Unmet are
SUGGESTED: `test_most`, `warnings_strict`, `dynamic_analysis`. Open items to watch are listed at the end.

## Basics

| Criterion | Level | Answer | Justification and evidence |
| --- | --- | --- | --- |
| description_good | MUST | Met | The README and the site say what it does (generates passwords, keys and tokens in the browser) and why (nothing leaves the device). https://github.com/msayed/secretgen#readme, https://secretgen.dev/ |
| interact | MUST | Met † | README covers how to get it (live site, build from source), how to give feedback (issues) and how to contribute. https://github.com/msayed/secretgen#feedback-and-contributing |
| contribution | MUST | Met † | CONTRIBUTING.md describes the process: fork, branch from `main`, pull request, CI must pass, maintainer review. https://github.com/msayed/secretgen/blob/main/CONTRIBUTING.md#contributing-code |
| contribution_requirements | SHOULD | Met † | CONTRIBUTING.md lists the hard rules (randomness, CSP, no third-party requests, TypeScript strict, i18n, RTL, Conventional Commits). https://github.com/msayed/secretgen/blob/main/CONTRIBUTING.md#requirements-for-an-acceptable-contribution |
| floss_license | MUST | Met | MIT. https://github.com/msayed/secretgen/blob/main/LICENSE |
| floss_license_osi | SUGGESTED | Met | MIT is OSI-approved; bundled assets are CC BY 4.0 (EFF wordlist) and SIL OFL 1.1 (fonts). https://github.com/msayed/secretgen/blob/main/THIRD_PARTY_NOTICES.md |
| license_location | MUST | Met | `LICENSE` at the repository root. https://github.com/msayed/secretgen/blob/main/LICENSE |
| documentation_basics | MUST | Met | README covers what it is, the privacy model, how to verify it and how to build it. https://github.com/msayed/secretgen#readme |
| documentation_interface | MUST | Met † | docs/INTERFACE.md documents the pages, the address parameters (input) and the output, copy formats and storage. https://github.com/msayed/secretgen/blob/main/docs/INTERFACE.md |
| sites_https | MUST | Met | The site is HTTPS-only (GitHub Pages with HTTPS enforced; `http://` redirects with 301; `.dev` is on the HSTS preload list). The repository and downloads are on github.com over HTTPS. https://secretgen.dev/ |
| discussion | MUST | Met | GitHub issues: searchable, each with its own URL, open to anyone with a free account, no client install. https://github.com/msayed/secretgen/issues |
| english | SHOULD | Met | All docs are in English; issues are accepted in English or Arabic. https://github.com/msayed/secretgen/blob/main/CONTRIBUTING.md#reporting-a-bug |
| maintained | MUST | Met | Active development: three releases and 50 commits in December 2026. https://github.com/msayed/secretgen/commits/main |

## Change control

| Criterion | Level | Answer | Justification and evidence |
| --- | --- | --- | --- |
| repo_public | MUST | Met | Public Git repository. https://github.com/msayed/secretgen |
| repo_track | MUST | Met | Git records each change, author and date. https://github.com/msayed/secretgen/commits/main |
| repo_interim | MUST | Met | Every commit between releases is public, not only releases. https://github.com/msayed/secretgen/compare/v0.2.0...v0.3.0 |
| repo_distributed | SUGGESTED | Met | Git. https://github.com/msayed/secretgen |
| version_unique | MUST | Met | Each release has a unique version (v0.1.0, v0.2.0, v0.3.0), shown on /verify with its commit. https://github.com/msayed/secretgen/releases, https://secretgen.dev/verify/ |
| version_semver | SUGGESTED | Met | Semantic Versioning (`MAJOR.MINOR.PATCH`) in `package.json`. https://github.com/msayed/secretgen/blob/main/package.json |
| version_tags | SUGGESTED | Met | Each release has a Git tag. https://github.com/msayed/secretgen/tags |
| release_notes | MUST | Met | Each GitHub release has written notes summarising the changes, not a commit log. https://github.com/msayed/secretgen/releases |
| release_notes_vulns | MUST | N/A | No publicly known vulnerability (CVE or similar) has been fixed in any release; the project has never had one. https://github.com/msayed/secretgen/security/advisories |

## Reporting

| Criterion | Level | Answer | Justification and evidence |
| --- | --- | --- | --- |
| report_process | MUST | Met † | Bugs go to GitHub issues; CONTRIBUTING.md says how and what to include. https://github.com/msayed/secretgen/blob/main/CONTRIBUTING.md#reporting-a-bug |
| report_tracker | SHOULD | Met | GitHub issues. https://github.com/msayed/secretgen/issues |
| report_responses | MUST | Met | Vacuously: no bug reports have been filed (the only issue or pull request from others is a Dependabot update). The first release was on 2026-12-11; CONTRIBUTING.md commits to acknowledging issues within 14 days. https://github.com/msayed/secretgen/issues?q=is%3Aissue |
| enhancement_responses | SHOULD | Met | Vacuously: no enhancement requests yet; same commitment as above. https://github.com/msayed/secretgen/issues?q=is%3Aissue |
| report_archive | MUST | Met | GitHub issues are public and searchable, open and closed. https://github.com/msayed/secretgen/issues?q=is%3Aissue |
| vulnerability_report_process | MUST | Met | SECURITY.md, linked from the README and from `security.txt` on the site. https://github.com/msayed/secretgen/blob/main/SECURITY.md, https://secretgen.dev/.well-known/security.txt |
| vulnerability_report_private | MUST | Met | Private vulnerability reporting is enabled; SECURITY.md gives the private advisory link. https://github.com/msayed/secretgen/security/advisories/new |
| vulnerability_report_response | MUST | N/A | No vulnerability reports have been received in the last 6 months. (owner: confirm none arrived by email or other channels) |

## Quality

| Criterion | Level | Answer | Justification and evidence |
| --- | --- | --- | --- |
| build | MUST | Met | `npm run build` rebuilds the static site from source; CI runs it on every push. https://github.com/msayed/secretgen/blob/main/.github/workflows/ci.yml |
| build_common_tools | SUGGESTED | Met | npm, Astro and Vite. https://github.com/msayed/secretgen/blob/main/package.json |
| build_floss_tools | SHOULD | Met | Node.js, npm, Astro, Vite, TypeScript, Tailwind: all FLOSS. https://github.com/msayed/secretgen/blob/main/package.json |
| test | MUST | Met | Vitest unit tests and Playwright end-to-end tests are in the repo under MIT; how to run them is in the README and CONTRIBUTING.md and shown in CI. https://github.com/msayed/secretgen/tree/main/tests, https://github.com/msayed/secretgen#local-development |
| test_invocation | SHOULD | Met | `npm test` (the standard npm entry point) and `npm run test:e2e`. https://github.com/msayed/secretgen/blob/main/package.json |
| test_most | SUGGESTED | **Unmet** | 835 unit and 219 end-to-end tests cover every generator, but coverage is not measured, so we cannot show that most branches are covered. Adding `vitest --coverage` with a report would settle it. https://github.com/msayed/secretgen/tree/main/tests |
| test_continuous_integration | SUGGESTED | Met | GitHub Actions runs lint, typecheck, unit, end-to-end and budget checks on every push and pull request; deploy waits for them. https://github.com/msayed/secretgen/blob/main/.github/workflows/ci.yml |
| test_policy | MUST | Met | Tests are required for new behaviour: new generators, changes to randomness, pages and bug fixes. https://github.com/msayed/secretgen/blob/main/CONTRIBUTING.md#test-policy, https://github.com/msayed/secretgen/blob/main/CLAUDE.md#testing |
| tests_are_added | MUST | Met | Recent major changes added tests in the same commit: layout shift ([222ff34](https://github.com/msayed/secretgen/commit/222ff34), `tests/e2e/cls.spec.ts`), build version ([e307bfe](https://github.com/msayed/secretgen/commit/e307bfe)), enterprise generators ([a1aaa83](https://github.com/msayed/secretgen/commit/a1aaa83), 10 test files), policy engine ([2200cb6](https://github.com/msayed/secretgen/commit/2200cb6)). |
| tests_documented_added | SUGGESTED | Met † | The test policy is in the contribution instructions. https://github.com/msayed/secretgen/blob/main/CONTRIBUTING.md#test-policy |
| warnings | MUST | Met | TypeScript `astro/tsconfigs/strictest`, ESLint with `typescript-eslint` strict and a rule banning `Math.random`. https://github.com/msayed/secretgen/blob/main/tsconfig.json, https://github.com/msayed/secretgen/blob/main/eslint.config.js |
| warnings_fixed | MUST | Met | `npm run lint` and `npm run typecheck` report zero problems and CI fails on any error. https://github.com/msayed/secretgen/actions/workflows/ci.yml |
| warnings_strict | SUGGESTED | **Unmet** | TypeScript is at its strictest preset, but ESLint uses `tseslint.configs.strict`, not the type-aware `strictTypeChecked`, and warnings do not fail CI (`--max-warnings 0` is not set). https://github.com/msayed/secretgen/blob/main/eslint.config.js |

## Security

| Criterion | Level | Answer | Justification and evidence |
| --- | --- | --- | --- |
| know_secure_design | MUST | Met (owner) | The maintainer applies secure design: no server and no data collection (economy of mechanism, least privilege), hash-based CSP with no `unsafe-*`, same-origin only, values never stored or logged, documented threat model. **The owner must confirm this personally.** https://github.com/msayed/secretgen/blob/main/SECURITY.md, https://github.com/msayed/secretgen#privacy-model |
| know_common_errors | MUST | Met (owner) | The errors that matter for this software are known and mitigated: biased randomness (rejection sampling, chi-square tests), XSS (CSP, no `style=`), exfiltration (same-origin check in every e2e test), injection when pasting (output contexts, CSV formula guard). **The owner must confirm this personally.** https://github.com/msayed/secretgen/blob/main/src/core/random.ts, https://github.com/msayed/secretgen/blob/main/tests/e2e/helpers.ts |
| crypto_published | MUST | Met | The only cryptographic primitive used is the browser's CSPRNG (Web Crypto `getRandomValues`, W3C spec). Generated keys target published algorithms (AES, HMAC-SHA-256, JWT HS256/HS512). https://github.com/msayed/secretgen/blob/main/src/core/random.ts |
| crypto_call | SHOULD | Met | Randomness comes from Web Crypto; no cryptography is re-implemented. https://github.com/msayed/secretgen/blob/main/src/core/random.ts |
| crypto_floss | MUST | Met | Web Crypto is implemented in FLOSS browsers (Chromium, Firefox); the project itself is MIT. https://github.com/msayed/secretgen/blob/main/LICENSE |
| crypto_keylength | MUST | Met | Cryptographic keys are fixed at or above NIST's 2030 minimum (112 bits symmetric): AES-256 and HMAC-SHA-256 keys 256 bits, JWT 256/512 bits, hex keys 128/256 bits, salts at least 128 bits. (Passwords, PINs and API tokens are user-sized secrets, not cryptographic keys; their entropy is shown.) https://github.com/msayed/secretgen/blob/main/src/core/generators/encryption.ts, https://github.com/msayed/secretgen/blob/main/src/core/generators/developer.ts |
| crypto_working | MUST | Met | No broken algorithm (MD4, MD5, DES, RC4, Dual_EC_DRBG) is used anywhere. https://github.com/msayed/secretgen/tree/main/src/core |
| crypto_weaknesses | SHOULD | Met | No SHA-1 or weak mode is used by the software. (The TOTP secret generator only produces a random secret; the authenticator app picks the HMAC.) https://github.com/msayed/secretgen/tree/main/src/core/generators |
| crypto_pfs | SHOULD | N/A | The software performs no key agreement; HTTPS is provided by GitHub Pages. |
| crypto_password_storage | MUST | N/A | The software stores no passwords: no accounts, no server, and generated values are never stored. https://github.com/msayed/secretgen#privacy-model |
| crypto_random | MUST | Met | Every value comes from `crypto.getRandomValues()` with rejection sampling; `Math.random` is a lint error; chi-square tests check uniformity. https://github.com/msayed/secretgen/blob/main/src/core/random.ts, https://github.com/msayed/secretgen/blob/main/tests/unit/core/chisq.test.ts |
| delivery_mitm | MUST | Met | The site is served only over HTTPS (HTTPS enforced, `.dev` HSTS-preloaded); source and releases come from GitHub over HTTPS. https://secretgen.dev/ |
| delivery_unsigned | MUST | Met | No hash is fetched over HTTP; dependencies install from the npm registry over HTTPS with lockfile integrity hashes. https://github.com/msayed/secretgen/blob/main/package-lock.json |
| vulnerabilities_fixed_60_days | MUST | Met | No vulnerability in the project's own code is publicly known. Dependabot reports three medium alerts in `css-what` 7.0.0 (a build-time dependency of `svgo` under Astro, not shipped to browsers), published 2026-12-10, so within the 60 days. **Must be fixed by 2027-02-08.** https://github.com/msayed/secretgen/security/dependabot |
| vulnerabilities_critical_fixed | SHOULD | Met | No critical vulnerability has been reported; Dependabot security updates are enabled. https://github.com/msayed/secretgen/blob/main/.github/dependabot.yml |
| no_leaked_credentials | MUST | Met | No credentials in the repo; GitHub secret scanning and push protection are on with zero alerts. Deploys use GitHub's OIDC token, not stored secrets. https://github.com/msayed/secretgen/blob/main/.github/workflows/ci.yml |

## Analysis

| Criterion | Level | Answer | Justification and evidence |
| --- | --- | --- | --- |
| static_analysis | MUST | Met | CodeQL (GitHub default setup: JavaScript/TypeScript and Actions) plus ESLint run before every release. https://github.com/msayed/secretgen/security/code-scanning |
| static_analysis_common_vulnerabilities | SUGGESTED | Met | CodeQL's default suite covers common JavaScript vulnerabilities (XSS, injection, bad HTML filtering). https://github.com/msayed/secretgen/security/code-scanning |
| static_analysis_fixed | MUST | Met | The only CodeQL finding (`js/bad-tag-filter`, alert 8, in the build-time budget script) was fixed the day it was found. https://github.com/msayed/secretgen/commit/9f4de21e9e48509775aa131390ada9d7426d0581 |
| static_analysis_often | SUGGESTED | Met | CodeQL runs on every push to `main`, on pull requests and weekly; ESLint runs on every push in CI. https://github.com/msayed/secretgen/blob/main/.github/workflows/ci.yml |
| dynamic_analysis | SUGGESTED | **Unmet** | No fuzzer or web application scanner is used. The Playwright suite checks security properties at run time (no foreign requests, no CSP violations), but it is a test suite, not a dynamic analysis tool. A property-based fuzz of `parseParams` or a ZAP baseline scan would meet it. https://github.com/msayed/secretgen/tree/main/tests/e2e |
| dynamic_analysis_unsafe | SUGGESTED | Met | TypeScript is memory-safe, so no memory-unsafe code is shipped. (The form allows N/A; either answer fits.) |
| dynamic_analysis_enable_assertions | SUGGESTED | Met | Unit and end-to-end tests run with assertions on: parameter validation (`assertParams`), plus per-page checks for CSP violations and requests to other origins. https://github.com/msayed/secretgen/blob/main/tests/e2e/helpers.ts |
| dynamic_analysis_fixed | MUST | N/A | No dynamic analysis tool is in use (see `dynamic_analysis`), so it has found no vulnerabilities to fix. |

## Open items

1. **Push the new docs** (`CONTRIBUTING.md`, `docs/INTERFACE.md`, README section) before submitting: six answers marked † link to them.
2. **`css-what` Dependabot alerts** (3, medium, published 2026-12-10): fix by 2027-02-08 to keep
   `vulnerabilities_fixed_60_days`. It comes through `astro → svgo → css-what`; an `overrides` entry for
   `css-what@^8.1.0` or an Astro/svgo update would close them.
3. **Owner attestations:** `know_secure_design` and `know_common_errors` are statements about you; answer them only
   if they are true. `vulnerability_report_response` assumes no reports reached you outside GitHub.
4. **Cheap SUGGESTED wins:** coverage reporting (`test_most`), `strictTypeChecked` plus `--max-warnings 0`
   (`warnings_strict`), a small fuzz test (`dynamic_analysis`).
5. Not part of this badge, but visible in Scorecard: the `main-safety` ruleset blocks only deletion and force-push
   (no required reviews or status checks), which is why Scorecard's Branch-Protection check is low.
