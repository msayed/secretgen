---
name: milestone-check
description: Close out a secretgen milestone — run every check, do a security sweep of src/ and the build output, verify the deployed site, mark the milestone in docs/PLAN.md, and write a summary. Run manually at the end of each milestone.
argument-hint: "<milestone, e.g. M2>"
disable-model-invocation: true
---

# Milestone check

Milestone: `$ARGUMENTS`

Don't start new feature work here. Fix only what a check reveals inside this milestone's scope. Report anything else as a follow-up.

## 1. Scope

Read the `$ARGUMENTS` row in `docs/PLAN.md` §7 and the matching feature list. Turn every "Done when" item into a checklist. Each item ends as ✅ verified, or ❌ with the reason.

## 2. Quality gates

Run each command and record pass/fail:

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

If one fails, fix the cause and rerun all of them. Never skip, disable, or loosen a test to make it pass.

## 3. Security sweep

Source (each search must return nothing, or every hit must be justified in the report):

```bash
grep -rn "Math.random" src/
grep -rnE "console\.(log|debug|info|trace)" src/
grep -rnE "innerHTML|outerHTML|dangerouslySetInnerHTML|insertAdjacentHTML|document\.write|eval\(|new Function" src/
grep -rnE "localStorage|sessionStorage|indexedDB" src/   # only preferences/board layout allowed, never values
```

Build output (`dist/`):

```bash
# Inline scripts (scripts without src=). Astro's hash-based CSP emits a few for islands: every hit must be
# covered by a sha256 in the page's CSP meta (the e2e `expectClean` helper checks this); unhashed ones are failures.
LC_ALL=C.UTF-8 grep -rPl '<script(?![^>]*\bsrc=)[^>]*>' dist --include='*.html'
# Inline styles
LC_ALL=C.UTF-8 grep -rPl '<style[\s>]|\sstyle="' dist --include='*.html'
# Resources loaded from another origin (plain <a href> doc links are fine)
LC_ALL=C.UTF-8 grep -rPo '(src|srcset)="https?://[^"]+"|<link[^>]+href="https?://[^"]+"' dist --include='*.html'
# CSP meta present on every page
for f in $(find dist -name '*.html'); do grep -qi 'http-equiv="Content-Security-Policy"' "$f" || echo "missing CSP: $f"; done
```

Dependencies:

```bash
npm audit --omit=dev
git diff "$(git describe --tags --abbrev=0 2>/dev/null || git rev-list --max-parents=0 HEAD)" -- package.json
```

List every new runtime dependency with a one-line justification.

## 4. Deployed site

If the milestone changed anything deployed, wait for the Pages deploy to finish (`gh run list --workflow deploy.yml --limit 1`). Then check the live URL, built from `site` + `base` in `astro.config.*`:

```bash
curl -s <live-url> | grep -i 'content-security-policy'
curl -sI <live-url> | head -n 1
```

## 5. Record

- Mark the milestone in `docs/PLAN.md` §7 as ✅ with today's date. Add a Status column if none exists.
- Commit: `chore: close $ARGUMENTS`
- Create an annotated tag locally: `git tag -a <lowercase milestone, e.g. m2> -m "Milestone $ARGUMENTS"`. Don't push the tag unless asked.

## 6. Summary (final message)

```
## $ARGUMENTS — summary

### Delivered
- ...

### Checks
| Check | Result |
|---|---|
| lint / typecheck / test / build / e2e | ✅/❌ |
| Security sweep (src) | ✅/❌ + notes |
| Security sweep (dist) | ✅/❌ + notes |
| New runtime deps | none / list + reason |
| Deployed CSP present | ✅/❌/n/a |

### Done-when criteria
- ✅/❌ each item from PLAN.md

### Follow-ups / risks
- ...

### Next
<next milestone> — one-line scope
```

Then stop and wait.
