# secretgen.dev — Project Plan

> Domain: **secretgen.dev** (registered). Hosting: GitHub Pages with custom domain.

## 1. Positioning

A **client-only** password and secret generator, like randomkeygen.com, but positioned differently:

| randomkeygen.com | secretgen |
|---|---|
| Generic "every key type" directory (~79 generators) | Fewer generators, **deeper**: every value is ready to paste into a real config |
| Generic charsets | **Policy-aware** (AD, Entra ID, SQL Server, Oracle, custom) and **context-safe** (connection strings, XML, shell, CSV…) |
| JS/web-dev ecosystem focus | **Enterprise stack pack**: .NET / ASP.NET / Azure / SQL Server / Oracle |
| English only | **Arabic + English**, full RTL |
| Web only | Web + **`dotnet` global tool** using the same generator spec (Phase 3) |

Hard rule: we build from our own spec. **No copying** of randomkeygen's code, text, guides, or visual design.

## 2. Non-negotiables (security)

1. All randomness comes from `crypto.getRandomValues()` (or Web Crypto `generateKey`). `Math.random` is banned by lint.
2. **No modulo bias**: every index pick uses rejection sampling (`core/random.ts`).
3. Required character classes are enforced by **rejecting and regenerating** the whole value, never by inserting chars at fixed or random positions.
4. Entropy shown in the UI is computed from generator parameters, not estimated. When classes are required, compute `log2(count of compliant strings)` using inclusion–exclusion.
5. **Zero third-party network**: no analytics, no CDNs, no web fonts from Google, no external images. Fonts are self-hosted.
6. Strict CSP via `<meta http-equiv="Content-Security-Policy">` (GitHub Pages can't set headers):
   `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`
   The build must produce no inline scripts/styles (or use hashes). An e2e test fails on any CSP violation.
7. Generated values are **never persisted** (no localStorage, no URL). Only preferences and board layout are stored.
8. URL hash may carry **parameters only** (e.g. `#len=24&sym=1`), never values, so presets are shareable.

## 3. Stack

| Concern | Choice | Why |
|---|---|---|
| Site | **Astro** (static output) + **TypeScript strict** | One static page per generator (good SEO), zero JS where not needed |
| Interactive parts | **React** islands | Familiar; only the board/generator widgets hydrate |
| Styling | Tailwind CSS + CSS custom properties for themes | Fast iteration; themes via tokens |
| Unit tests | Vitest | Includes statistical tests on the RNG/generators |
| E2E | Playwright | Asserts zero external requests and zero CSP violations |
| PWA/offline | `@vite-pwa/astro` | Precache build output; works in airplane mode |
| CI/CD | GitHub Actions → GitHub Pages (`withastro/action`) | Free, public, simple |
| Phase 3 CLI | .NET 8 global tool (`dotnet tool install -g secretgen`) | Same generator spec + shared test vectors |

Not Blazor WASM: multi-MB first load for a tool that should open instantly, and crypto goes through JS interop anyway.

## 4. Architecture

```
/
├─ CLAUDE.md
├─ docs/PLAN.md
├─ src/
│  ├─ core/                    # pure TS, no DOM, 100% unit-tested
│  │  ├─ random.ts             # randomInt (rejection sampling), randomBytes, pick, shuffle
│  │  ├─ charsets.ts           # lower/upper/digits/symbols/ambiguous sets
│  │  ├─ entropy.ts            # exact entropy incl. required-class inclusion–exclusion
│  │  ├─ encoding.ts           # hex, base64, base64url, base32 (RFC 4648), Crockford
│  │  ├─ generators/           # one file per generator family
│  │  ├─ policies/             # AD, Entra ID, SQL Server, Oracle, custom
│  │  ├─ contexts/             # context-safe exclusion sets
│  │  └─ formats/              # output formatters (env, json, C#, PowerShell, YAML…)
│  ├─ registry.ts              # single list of GeneratorDef — drives UI, pages, search
│  ├─ i18n/{en,ar}.json
│  ├─ components/              # React islands: Board, GeneratorCard, ParamControls…
│  ├─ layouts/
│  └─ pages/
│     ├─ index.astro           # board
│     ├─ g/[id].astro          # getStaticPaths() from registry
│     ├─ verify.astro          # live network/CSP audit
│     └─ about.astro
├─ spec/generators.json        # Phase 3: language-neutral spec + test vectors for the CLI
├─ tests/{unit,e2e}/
└─ .github/workflows/ci.yml
```

### Generator contract

```ts
export type Category = 'password' | 'developer' | 'encryption' | 'enterprise';

export interface GeneratorDef<P extends Record<string, unknown>> {
  id: string;                         // 'jwt-secret' — also the URL slug
  category: Category;
  titleKey: string;                   // i18n key
  descriptionKey: string;
  params: ParamSpec<P>;               // drives UI controls and #hash parsing
  defaults: P;
  generate(p: P): string;
  entropyBits(p: P): number;
  terminal?(p: P): string | null;     // e.g. 'openssl rand -hex 32'
  formats?: FormatId[];               // which output formatters apply
  docsUrl?: string;                   // authoritative source for the format/rule
}
```

### Unbiased integer

```ts
// Uniform integer in [0, maxExclusive) using rejection sampling.
export function randomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > 2 ** 32) {
    throw new RangeError(`maxExclusive out of range: ${maxExclusive}`);
  }
  const limit = Math.floor(2 ** 32 / maxExclusive) * maxExclusive; // reject values >= limit
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % maxExclusive;
  }
}
```

## 5. Features

### Phase 1 — MVP

**Generators (~20)**
- Passwords: Strong (16), Fort Knox (32), Custom (length + classes), No-ambiguous, PIN (4–12), Passphrase (EFF large wordlist, 4–8 words, separator/case options), Memorable
- Developer: UUID v4, UUID v7 (RFC 9562), ULID, NanoID, API key (custom prefix + length), JWT HS256/HS512 secret (base64url), Hex 128/256, Base64 32 bytes, TOTP secret (Base32, 160-bit)
- Encryption: AES-256 key (Base64/hex), HMAC-SHA256 key, Salt, WPA2/WPA3 password

**UX**
- Pinned board: add/remove/reorder cards, per-card count, Regenerate all, Copy all
- Keyboard: `R` regenerate all, `/` or `Ctrl/⌘K` search, `C` copy focused card
- **Screen-share mode**: values masked as `••••`, copy still works
- Entropy bar per value with plain-language label
- Arabic/English toggle, RTL using CSS logical properties only
- Themes (light/dark + 2 accents), `prefers-color-scheme` and `prefers-reduced-motion` respected
- Offline PWA
- `/verify` page: lists every resource loaded (PerformanceObserver), groups by origin, shows the active CSP, explains how to confirm in DevTools

**Design direction (different from randomkeygen)**
- Departure-board aesthetic: monospace values that "flip" character-by-character (split-flap animation) on regenerate. Disabled under reduced motion.
- Dense, keyboard-first, dark by default.

### Phase 2 — Differentiators

1. **Context-safe mode** — exclude characters that break the destination:
   | Context | Excluded / handling |
   |---|---|
   | SQL/ADO.NET connection string | `; = ' " { }` |
   | XML / web.config / app.config | `& < > " '` |
   | JSON | `" \` |
   | Shell (bash/PowerShell), safe even unquoted | `$ \` " ' \ ! space ; & \| * ? < > ( ) # ~ { } [ ] @ ,`, and no leading `-` (`@` and `,` are PowerShell splatting/array syntax; a leading `-` is read as an option, and PowerShell splits `-k:x` at the colon. Found by running unquoted values through a real `pwsh`) |
   | URL / query string | non-unreserved chars (or percent-encode output) |
   | `.env` files | `# " ' $ space \` |
   | CSV/Excel export | no leading `= + - @` (formula injection) |
   Entropy recalculates with the reduced charset.

2. **Policy profiles** — guarantee compliance, show which rule each char class satisfies:
   - Windows AD default complexity (3 of 4 classes, min length, optional "must not contain username" input)
   - Microsoft Entra ID password rules
   - SQL Server `CHECK_POLICY = ON` login
   - Oracle: length limit, must start with a letter when unquoted, no `"`
   - Custom builder: min/max length, required classes, forbidden chars, max repeated run, must-start-with
   Every preset links to its official doc (`docsUrl`) and has tests. **Verify each rule against current official docs before coding it; don't rely on memory.**

   As built (M6b, `src/core/policies/`), stricter reading wherever a page is ambiguous:
   | Preset | Rules enforced | Source |
   |---|---|---|
   | AD | 3 of 4 groups (the page's own symbol list, no `\`); no sAMAccountName (≥ 3 chars) and no display-name token (≥ 3 chars, split on `, . - _ space # tab`), case-insensitive; length 8–128 (the page names no length: 8 is the minimum it pairs with) | password-must-meet-complexity-requirements |
   | Entra ID | 8–256; 3 of 4 groups; only the listed characters (space not generated); names/tenant (≥ 4 chars) refused as substrings after `0→o 1→l $→s @→a` (Entra only scores them) | concept-sspr-policy, concept-password-ban-bad |
   | SQL Server | 8–128; 3 of 4 groups; no `'`; no login name; none of `password admin administrator sa sysadmin` anywhere, any case | password-policy, create-login-transact-sql |
   | Oracle (no verify function) | ≤ 30 bytes; starts with a letter; only letters, digits, `_ $ #`, so no quoting needed | minimum-requirements-passwords |
   | Oracle 12c | 8–30; a letter, a digit and a special (ora12c_strong's list, no space); no `"`; no user name or its reverse, no database name, no `oracle`, all as substrings | managing-complexity-passwords |
   | Custom | min/max length, every chosen group required, forbidden chars, max identical run, first-character class | — |
   Names typed for these rules are component state only (never hash, board or storage). Values are redrawn whole until
   compliant; entropy is log₂ of the exact compliant count (automaton/run DP, cross-checked by enumeration and
   inclusion–exclusion). A policy that would need > 1000 expected draws is refused. Destination intersects each group.

3. **Output formats** (per value, one click):
   `.env` line · JSON · C# `const` · PowerShell `$env:` · bash `export` · `appsettings.json` snippet · Kubernetes Secret YAML (base64) · `dotnet user-secrets set` · `az keyvault secret set` (with a shell-history warning)

4. **Enterprise pack**
   - ASP.NET `<machineKey>` (HMACSHA256 validation + AES decryption) — for Web Forms / Framework apps and web farms
   - ASP.NET Core JWT signing key + `SymmetricSecurityKey` C# snippet
   - SQL Server: `CREATE MASTER KEY ENCRYPTION BY PASSWORD`, `CREATE LOGIN … CHECK_POLICY = ON` with a compliant password
   - Oracle: `ALTER USER … IDENTIFIED BY "…"` with a compliant password
   - Azure Storage-style account key shape (Base64, 64 bytes) for local test fixtures

   As built (M6c, `src/core/generators/enterprise.ts`, escaping in `src/core/snippets.ts`): `machine-key` (two 64-hex
   keys, 512 bits), `aspnet-signing-key` (32/64 bytes Base64 + opt-in "C# SymmetricSecurityKey" format),
   `sql-master-key` and `sql-login` (SQL Server policy password; `'` doubled, login in `[…]` with `]` doubled),
   `oracle-alter-user` (ora12c policy; user quoted, upper-cased when valid unquoted; `"`/CR/LF refused),
   `azure-storage-test-key`. Login and user names are local inputs only. Statement generators have no Copy as… menu.
   No official minimum HS256 key size was found in the Microsoft docs; RFC 7518 §3.2 is cited instead.

5. **WiFi guest card**: WPA password + SSID → printable card with QR (`WIFI:T:WPA;S:…;P:…;;`), generated locally.
   As built: ZXing escaping (`\ ; , " :`), hex-looking values quoted, UTF-8 byte mode, EC level M. QR via
   `qrcode-generator` 2.0.4 (MIT, zero deps, no DOM/eval; exposes the module matrix so the SVG is one `<path>`,
   no `style=`), lazy-loaded on the Wi-Fi page only. Print stylesheet shows only the card. Tests decode the QR with
   `jsqr` (dev only).

6. **Bulk export**: N values (or username + temp-password pairs) → CSV/JSON download, with CSV formula-injection protection.
   As built: up to 1000 rows; Blob download; cells starting `= + - @` tab CR get a `'` prefix, then RFC 4180
   quoting and CRLF; a pair's username fills the policy's account input, so each password avoids its own username.

7. **Password strength tester** (zxcvbn-ts, runs locally) for user-typed passwords.

### Phase 3 — Reach

- `.NET` global tool: `secretgen password --len 24 --policy ad --context connstr --format env`, sharing `spec/generators.json` and test vectors with the web app; publish to NuGet
- Key pairs: Ed25519 / RSA via Web Crypto `generateKey` → PEM and OpenSSH formats (fallback to `@noble/curves` where unsupported)
- Post-quantum keys (ML-KEM, ML-DSA) via `@noble/post-quantum`
- Browser extension (same core)

## 6. Testing requirements

- **Every generator**: length, alphabet membership, required classes present, entropy value, determinism of params parsing.
- **Statistical**: chi-square test on `randomInt` and on per-position char distribution (e.g. 200k samples, p > 0.001) — catches modulo bias regressions.
- **Format tests**: UUID v4/v7 version + variant bits, ULID time ordering, Base32/Base64url round-trip, machineKey hex lengths.
- **E2E**: load every page, record all requests → assert every origin equals the site origin; assert zero CSP violation console messages; copy-to-clipboard works; RTL renders.
- CI blocks merge on lint, typecheck, unit, e2e.

## 7. Milestones

| # | Milestone | Done when | Status |
|---|---|---|---|
| M0 | Repo + tooling | Astro/TS/Tailwind/Vitest/Playwright/ESLint configured, CI green, deploys an empty page to Pages |  |
| M1 | Core | `core/` complete with tests (random, charsets, entropy, encoding) | ✅ 2026-12-11 |
| M2 | Generators | Phase 1 generators in registry, all tested || ✅ 2026-12-11 |
| M3 | UI | Board, generator pages, search, keyboard, screen-share mode || ✅ 2026-12-11 |
| M4 | i18n + themes + design | AR/EN, RTL, split-flap, themes | ✅ 2026-12-11 |
| M5 | Offline + verify | PWA, `/verify`, CSP e2e green → **v0.1 public** | ✅ 2026-12-11 |
| M5.5 | SEO | Unique titles/descriptions (EN, AR), OG/Twitter cards + `og.png`, sitemap with hreflang, robots.txt, JSON-LD, generator explainers | ✅ 2026-12-11 |
| M6a | Context-safe + formats | `Destination` param (7 contexts, exact entropy, CSV leading rule), per-value "Copy as…" (9 formats, validated custom name), az Key Vault history warning | ✅ 2026-12-11 |
| M6b | Policy profiles | AD, Entra ID, SQL Server CHECK_POLICY, Oracle (unquoted + 12c verify function), Custom builder; local-only name inputs; per-rule checklist (EN/AR); exact entropy; 10k-sample validator tests | ✅ 2026-12-11 |
| M6c | Enterprise pack, WiFi card, bulk | machineKey, ASP.NET Core signing key, SQL master key / CREATE LOGIN, Oracle ALTER USER, Azure test key; WiFi QR card + print; CSV/JSON bulk export; bilingual offline 404; AD min-length doc; api-key prefix check | ✅ 2026-12-11 |
| M6 | Phase 2 | Context-safe, policies, formats, enterprise pack, WiFi card, bulk |  |
| M7 | Phase 3 | CLI, key pairs, PQ |  |

### M3 notes

- **Island hydration vs. CSP.** Astro islands (`client:*`) may emit inline `<script>` bootstraps and `<astro-island>` props, which our strict `script-src 'self'` would block. Verify against the e2e CSP test as soon as the first island lands; the build must still contain no unhashed inline script.
- **Decision: adopt Astro's built-in CSP** (`security.csp`, Astro 7.5, hash-based). It emits a `<meta http-equiv="content-security-policy">` per page with `script-src`/`style-src` hashes for the inline scripts/styles Astro and its islands emit, and supports `directives`, `scriptDirective` and `styleDirective`. It does not run in `astro dev`; test with build + preview. Mirror our remaining directives (`default-src`, `img-src`, `connect-src`, `object-src`, `base-uri`, `form-action`), keep `script-src 'self'` free of `unsafe-inline` (hashes are acceptable per §2.6), and remove the hand-written meta tag once the generated one passes the e2e CSP test. Option (a), a hand-written tag with everything forced external, is rejected. **Spike result (M3):** with `client:load` and `client:only` React islands the build emits two hashed inline scripts and one hashed inline style per page; e2e shows zero CSP violations and every inline script/style covered by a hash. Inline `style=` attributes are not hashable, so components use classes and SVG attributes only. Generator islands use `client:only` so no generated value is ever rendered at build time.

## 8. Open decisions

- ~~Final name + domain~~ → secretgen.dev on GitHub Pages (apex A/AAAA records + `www` CNAME, verified domain, Enforce HTTPS)
- License (default: MIT for code; EFF wordlist keeps its own license + attribution)
- Arabic passphrases: skip, or curate a transliterated wordlist later
