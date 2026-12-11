---
name: add-generator
description: Add a new password/key/secret generator to secretgen end to end (core logic, registry entry, i18n in EN and AR, tests). Use whenever a new generator type is requested or a PLAN.md milestone lists generators to build.
argument-hint: "<generator-id> [short description]"
---

# Add a generator

Target: `$ARGUMENTS`

A generator is done only when every step below is complete and all checks pass. If file paths in this skill no longer match the codebase, follow the existing code patterns and update this skill in the same change.

## 0. Before writing code

1. Read `CLAUDE.md` security rules and the generator contract in `docs/PLAN.md` §4.
2. Confirm the id is not already in `src/registry.ts`.
3. Find the **authoritative spec** for the format (RFC, vendor docs, official policy page). Fetch it; don't rely on memory. Note the URL for `docsUrl`.
4. Find the closest existing generator and mirror its structure.
5. Write down, before coding: output alphabet, length (fixed or param range), byte count, encoding, any fixed bits (version/variant), and the exact entropy formula.

## 1. Core logic — `src/core/generators/<family>.ts`

One file per family (`passwords`, `developer`, `encryption`). Each exports its `GeneratorDef`s built with `defineGenerator` (which validates params against the `ParamSpec` before `generate`/`entropyBits`/`terminal` run), and `src/registry.ts` concatenates the families. A new family file must be added to the registry list.

- Pure function, no DOM, no side effects.
- Randomness **only** through `src/core/random.ts` helpers (`randomInt`, `randomBytes`, `pick`, `shuffle`). Never `Math.random`, never `byte % n`.
- Encoding **only** through `src/core/encoding.ts` (hex, base64, base64url, base32, Crockford). Add a helper there, with tests, if missing.
- Required character classes: regenerate the whole value until compliant. Never inject characters.
- Validate params at the boundary; throw `RangeError` with a clear message for invalid input.
- Never log or persist generated values.

## 2. Entropy

- `entropyBits(p)` returns the exact value from the parameters:
  - Uniform string: `length * log2(alphabetSize)`
  - Random bytes: `bytes * 8`, minus any fixed bits (e.g. UUID v4 = 122 bits)
  - Words: `count * log2(wordlistSize)`
  - Required classes: `log2(compliant count)` via inclusion–exclusion (use the shared helper in `src/core/entropy.ts`).

## 3. Registry — `src/registry.ts`

Fill every field of `GeneratorDef`: `id` (kebab-case, also the URL slug), `category`, `titleKey`, `descriptionKey`, `params`, `defaults`, `generate`, `entropyBits`, `docsUrl`, and `formats` where relevant.

`terminal(p)`: add it only when the command produces the **same shape** of output (e.g. `openssl rand -hex 32` for 256-bit hex). Return `null` otherwise. Don't invent near-equivalents.

## 4. i18n — `src/i18n/en.json` and `src/i18n/ar.json`

- Add title + description keys to **both** files in the same change.
- Arabic: natural Modern Standard Arabic; keep technical terms in Latin script (UUID, JWT, Base64, HMAC, WPA).
- No hardcoded UI strings anywhere else.

## 5. Tests — `tests/unit/generators/<family>.test.ts`

One test file per family, one `describe` per generator. Use `samples`, `expectAllUnique` and `expectRejected` from `tests/unit/helpers/generator-contract.ts`. `tests/unit/registry.test.ts` already checks ids, defaults, finite entropy, and EN/AR keys for every registered generator.

Minimum coverage (adapt imports to the real paths):

```ts
import { describe, expect, it } from 'vitest';
import { getGenerator } from '../../../src/registry';

const gen = getGenerator('<id>');
const SAMPLES = 2_000;

describe('<id>', () => {
  it('produces the expected length and alphabet', () => {
    for (let i = 0; i < SAMPLES; i++) {
      const v = gen.generate(gen.defaults);
      expect(v).toHaveLength(/* expected length */);
      expect(v).toMatch(/* ^[alphabet]+$ regex */);
    }
  });

  it('reports exact entropy', () => {
    expect(gen.entropyBits(gen.defaults)).toBeCloseTo(/* expected bits */, 6);
  });

  it('does not repeat values', () => {
    const seen = new Set(Array.from({ length: SAMPLES }, () => gen.generate(gen.defaults)));
    expect(seen.size).toBe(SAMPLES);
  });

  it('rejects invalid params', () => {
    expect(() => gen.generate({ ...gen.defaults /* , out-of-range param */ })).toThrow(RangeError);
  });

  // Format-specific: version/variant bits, round-trip decode, time ordering,
  // required classes present, param min/max boundaries, etc.
});
```

Skip the uniqueness test for tiny output spaces (e.g. 4-digit PIN). In that case, assert range and length instead.

## 6. Verify

```bash
npm run lint && npm run typecheck && npm test
```

Also run `npm run test:e2e` if the change touches pages, components, or build config (e.g. a new `/g/<id>` page).

## 7. Report

End with this checklist, every box ticked or explained:

- [ ] Spec source: `<docsUrl>`
- [ ] Core logic uses only `random.ts` / `encoding.ts`
- [ ] Exact entropy: `<n>` bits at defaults
- [ ] Registered with all fields; `terminal` is exact or `null`
- [ ] EN + AR strings added
- [ ] Tests added: length, alphabet, entropy, uniqueness, invalid params, format-specific
- [ ] lint / typecheck / test (and e2e if applicable) pass
- [ ] No new runtime dependency (or justified below)
