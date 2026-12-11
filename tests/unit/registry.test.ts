import { describe, expect, it } from 'vitest';
import { assertParams } from '../../src/core/generator';
import type { ParamDef } from '../../src/core/generator';
import en from '../../src/i18n/en.json';
import ar from '../../src/i18n/ar.json';
import { generators, getGenerator } from '../../src/registry';

const catalogs = { en, ar } as Record<string, Record<string, string>>;

function keysOf(def: ParamDef): string[] {
  const keys = [def.labelKey];
  if (def.kind === 'select') for (const o of def.options) keys.push(`${def.optionKeyPrefix}.${o}`);
  return keys;
}

describe('registry', () => {
  it('has unique kebab-case ids and resolves them with getGenerator', () => {
    const ids = generators.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const g of generators) {
      expect(g.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(getGenerator(g.id)).toBe(g);
    }
  });

  it('throws on an unknown id', () => expect(() => getGenerator('nope')).toThrow(RangeError));

  it.each(generators.map((g) => [g.id, g] as const))('%s: defaults are valid and entropy is finite', (_id, g) => {
    expect(() => assertParams(g.params, g.defaults)).not.toThrow();
    expect(Number.isFinite(g.entropyBits(g.defaults))).toBe(true);
    expect(g.entropyBits(g.defaults)).toBeGreaterThan(0);
    expect(Object.keys(g.defaults).sort()).toEqual(Object.keys(g.params).sort());
    const links = typeof g.docsUrl === 'string' ? [{ url: g.docsUrl }] : (g.docsUrl ?? []);
    for (const l of links) expect(l.url).toMatch(/^https:\/\//);
  });

  it.each(['en', 'ar'])('%s catalog has every key the registry uses and no empty strings', (lang) => {
    const catalog = catalogs[lang] ?? {};
    const needed = new Set<string>(['category.password', 'category.developer', 'category.encryption', 'category.enterprise']);
    for (const g of generators) {
      needed.add(g.titleKey);
      needed.add(g.descriptionKey);
      needed.add(`generator.${g.id}.when`);
      if (g.noteKey) needed.add(g.noteKey);
      if (typeof g.docsUrl === 'object') g.docsUrl.forEach((l) => needed.add(l.labelKey));
      g.localInputs?.forEach((i) => needed.add(i.labelKey));
      for (const def of Object.values(g.params)) keysOf(def).forEach((k) => needed.add(k));
    }
    for (const key of needed) expect(catalog[key], key).toBeTruthy();
  });

  it('keeps en and ar key sets identical', () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  });
});
