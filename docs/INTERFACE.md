# secretgen external interface

secretgen is a static web app. It has no server API, accounts or uploads. Its external interface is the set of pages
and the settings carried in their addresses; its output is the generated values shown on screen, copied to the
clipboard or exported in bulk. This page is the reference for both.

## Pages

| Address | What it is |
| --- | --- |
| `/` | The board: the generators you have pinned, each as a card. |
| `/g/<id>/` | One generator, with all its settings. `<id>` is the generator's id from [`src/registry.ts`](../src/registry.ts) (for example `passphrase`, `aes-256-key`, `policy-ad`). |
| `/verify/` | What the page loaded, grouped by origin, the active Content Security Policy, service-worker status, and the build version and commit. |
| `/ar/…` | The same pages in Arabic, right-to-left. |
| `/.well-known/security.txt` | Where to report vulnerabilities ([RFC 9116](https://www.rfc-editor.org/rfc/rfc9116)). |

Every page works offline after the first visit.

## Input: settings in the address

A generator page reads its settings from the URL fragment (the part after `#`), for example:

```
https://secretgen.dev/g/passphrase/#words=6&separator=dot
```

- Keys are the generator's parameter names; each page shows them as form fields. They are defined with
  `defineGenerator` in [`src/core/generators/`](../src/core/generators/).
- Values by parameter kind:
  - **number:** a decimal integer within the parameter's inclusive `min`–`max`;
  - **boolean:** `1` or `true`, `0` or `false`;
  - **select:** one of the listed options, exactly;
  - **text:** at most `maxLength` characters, matching the parameter's pattern.
- `name=` sets the variable name used by **Copy as…**, if it is valid for at least one format.
- Unknown keys, malformed values and out-of-range values are ignored, and the default is used instead. Parsing never
  fails (see `parseParams` in [`src/core/params.ts`](../src/core/params.ts)).
- When you change a setting, the page rewrites the fragment with only the values that differ from the defaults.

The address carries settings only, never a generated value. Because it is a fragment, it is not sent to the server
when the page loads.

## Output

- **Values** are shown on each card with their entropy in bits and a strength label. They are generated with
  `crypto.getRandomValues()` and exist only in the page's memory.
- **Copy** puts the value on the clipboard. **Copy as…** wraps it for a destination (for example `.env`, JSON, shell,
  connection string) and escapes it for that syntax.
- **Output context** restricts the alphabet so a value is safe to paste somewhere without escaping: `none`,
  `connection-string`, `xml`, `json`, `shell`, `url`, `env`, `csv` (see
  [`src/core/contexts/index.ts`](../src/core/contexts/index.ts)).
- **Bulk export** downloads many values as a file generated in the browser.

## Keyboard

| Key | Action |
| --- | --- |
| `/` | Focus search. |
| `R` | Regenerate (every card on the board, or the current generator). |
| `C` | Copy the focused card's value. |

## Storage

`localStorage` holds one key, `secretgen:prefs:v1`, with preferences (theme, accent colour, screen-share mode) and the board
layout. No generated value is ever stored.
