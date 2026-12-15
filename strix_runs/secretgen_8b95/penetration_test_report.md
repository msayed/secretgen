# Security Penetration Test Report

**Generated:** 2026-12-12 18:55:39 UTC

# Executive Summary

An authorized white-box security assessment of **secretgen** (`https://secretgen.dev`), a fully static, client-only password/secret generator built with Astro + React and deployed on GitHub Pages, found **no exploitable vulnerabilities in the application itself**. The assessment targeted the project's own stated security contract — generated values must never leave the browser, every untrusted input must be safely handled, and the served build must never silently go stale — and verified each property against the actual source and the shipped `dist/` build output.

**Overall risk posture:** Strong. Every attack-surface candidate was either ruled out by a named, location-specific control or closed as a non-issue with concrete evidence; no dynamic-proof gap remains open.

**Key findings**
- The only filed findings are three **informational, build-time-only dependency advisories** in `css-what` 7.0.0 (CVE-2026-141399/141400/141401, fixed in 8.1.0), reached solely through `astro > svgo > css-select` during build; the vulnerable code never ships or executes in the browser. Remediation rides a normal Dependabot cycle.
- DOM-XSS, snippet command injection (bash/PowerShell/env/k8s/Azure/SQL/XML via the `#name=` hash parameter), prototype pollution from localStorage, CSV formula injection, and Wi-Fi QR payload injection were all traced to their exact controls and disproved, with negative-control tests executing the site's own escape/allowlist logic against adversarial payloads.
- CSP was audited across all 69 built pages: every inline script and style is hash-covered, no `unsafe-inline`/`unsafe-eval`, correct directive set, meta tag ordered before the first script.
- The service worker update flow (autoUpdate, `skipWaiting`/`clientsClaim`, guarded controllerchange reload, `updateViaCache: 'none'`, NetworkOnly navigation route, complete precache) was verified against stale-build and cache-poisoning scenarios.
- The egress sweep confirms the core privacy promise: **no fetch/XHR/sendBeacon/WebSocket/EventSource/image-beacon exists in any runtime path or shipped bundle** — a generated secret cannot leave the browser except through an explicit user action (clipboard copy or Blob download).

**Business impact** of the one filed item is minimal today (build-host, developer-machine exposure only), but the three advisories should be closed by updating the dependency chain.

# Methodology

Conducted per **OWASP WSTG** (client-side and input-validation chapters) with a source-aware white-box methodology.

**Engagement type:** White-box static review with dynamic negative-control tests of the site's own validation logic in isolation.

**Scope:** `/workspace/secretgen` — full source tree (`src/`, `public/`, `scripts/`, `.github/`, `astro.config.mjs`, `package.json`/`package-lock.json`) plus the prebuilt `dist/` output that actually ships. No backend exists; there was no server to test.

**Activities performed**
- Full repository mapping and threat-model derivation (trust boundaries, attacker stories, severity calibration), shared across all agents and corrected as evidence accumulated.
- Source-aware static triage: `opengrep` bundled ruleset (461 rules × 72 files), AST structural pass (`ast-grep`/`sg`), `trivy fs` (vuln + misconfig), `gitleaks` + `trufflehog` secret detection.
- DOM-XSS sink tracing from every untrusted entry point (URL hash, localStorage, clipboard) through React render paths to clipboard/file outputs, including per-format snippet-injection analysis.
- CSP verification: programmatic audit of the emitted `<meta http-equiv="content-security-policy">` on all 69 built pages against their inline scripts/styles and resource loads.
- Service-worker review: precache-manifest completeness against every asset referenced by built HTML/CSS/JS, route configuration, and the auto-update lifecycle in `public/sw-register.js` and `dist/sw.js`.
- Network-egress sweep of every runtime code path and shipped bundle for any API capable of transmitting a generated value.
- Dependency/SCA triage of the 537-package lockfile with per-CVE reachability analysis against the actual call graph.
- Supply-chain review of CI workflows (action pinning, permissions, PR triggers).

**Constraints:** GitHub Pages' fixed response-header set was assessed as a platform constraint rather than a code defect; no runtime browser session against the production site was required because every candidate was closed with a concrete source-level control plus executed negative tests.

# Technical Analysis

**Severity model** — reflects exploitability × impact for this target.

1. **CVE-2026-141400 / CVE-2026-141399 / CVE-2026-141401 in `css-what` 7.0.0** (Informational, CVSS 0.0 contextual) — three advisories (uncontrolled recursion in parse/stringify, CWE-674; scope-escape on emit, CWE-116), fixed in 8.1.0. The only dependency chain is `astro > svgo > css-select > css-what`, invoked at build time over the repository's own static `favicon.svg`; no shipped code imports any of it and no `dist/` bundle contains it. Filed as three dependency reports with `not_reachable` verdicts and hop-by-hop reasoning.

2. **No exploitable application findings.** Every candidate across 22 assessed surfaces closed with a named control at a specific location, including:
   - `#name=` hash parameter → per-format `resolveName` allowlists (identifier/free-key/k8s/azure/shell-key regexes, control + Unicode-Cf bidi rejection) before any snippet formatting; `bashQuote`/`powershellQuote`/`tsqlString`/`xmlAttribute` wrap every value; `az-keyvault` uses `--value=` token form.
   - URL params → `parseParams` spec coercion + `assertParams` range/pattern enforcement before use.
   - localStorage board merge → object-spread semantics make `__proto__` an own property (verified in node), followed by full `assertParams` re-validation.
   - CSV export → `csvCell` formula-prefix guard + RFC 4180 quoting, verified against `=cmd`, `@SUM`, tab, CR payloads.
   - Wi-Fi QR → `wifiField` backslash-escaping of `\ ; , : "` with hex-lookalike quoting and SSID byte-bound enforcement.
   - React rendering → zero `dangerouslySetInnerHTML`/`innerHTML`/`eval` sinks; all values render as escaped text nodes; the one location-derived URL (`LanguageLink`) always starts from a fixed same-origin prefix.
   - CSP → all 69 pages hash-covered, JSON-LD data blocks correctly exempt and `<`-escaped, no inline `style=` attributes, meta precedes first script.
   - Service worker → precache manifest covers 100% of HTML/island/import-referenced assets and woff2 fonts; NetworkOnly navigation route with 404 fallback; no reload loop; no stale-build window.

**Systemic themes:** the codebase enforces security at the type level (a `ParamSpec`-driven parser) and at the format level (one escaping function per target syntax), rather than relying on output encoding at render time. Randomness is centralized in one module with uniform rejection sampling, enforced by an ESLint rule banning `Math.random`. The CI pipeline (`expectClean` e2e helper) re-verifies the CSP/egress properties on every push, which is the regression net for this review's conclusions. No root cause requires remediation; the single dependency chain should be updated opportunistically.

# Recommendations

**Immediate**
1. None required — no exploitable vulnerability was confirmed in the application.

**Short-term**
2. Update the `astro` dependency closure so `css-what` resolves to ≥ 8.1.0 (a normal `npm update`/Dependabot bump suffices; alternatively add an npm `overrides` entry for `css-what ^8.1.0`). This clears CVE-2026-141399/141400/141401; until then the exposure is build-host-only (a malicious SVG processed by `svgo` during a build on a compromised checkout), with no impact on the deployed site.
3. Keep the existing `expectClean` Playwright helper and the zero-external-requests e2e test in CI — they are the executable regression net for the CSP, hash-coverage, and egress properties this assessment verified.

**Medium-term**
4. Optional hardening if hosting ever changes: moving off GitHub Pages (or fronting it with a CDN that allows custom headers) would enable `frame-ancestors 'none'` (or `X-Frame-Options: DENY`), `X-Content-Type-Options: nosniff`, and COOP — headers that a meta-tag CSP structurally cannot express. Not a defect today; the meta CSP already covers everything the platform permits.
5. When adding new generators with text parameters or new "Copy as…" formats, re-extend the per-format allowlists in `resolveName`/`isNameValid` — `sanitizeName`'s safety depends on every format having its own line; a new format without one would fall outside the hash-parameter vetting.

**Retest & validation guidance:** after the dependency bump, re-run `npm ci && npm run build` and diff `dist/sw.js` precache manifest; re-run the e2e suite (`npm run test:e2e`) to confirm the CSP hashes regenerate cleanly. No other retest is needed — the application-level controls were verified at source and build-output level.

