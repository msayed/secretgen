import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { segments } from '../../src/components/FlapText';
import { parseParams, serializeParams } from '../../src/core/params';
import { METER_MAX_BITS, STRENGTH_LEVELS, meterPercent, strengthLevel } from '../../src/core/strength';
import { formatBits, langPrefix, t } from '../../src/i18n';
import {
  MAX_COUNT,
  addEntry,
  defaultBoard,
  moveEntry,
  newEntry,
  removeEntry,
  sanitizeBoard,
  updateEntry,
} from '../../src/lib/board';
import { parsePrefs } from '../../src/lib/prefs';
import { normalize, searchGenerators } from '../../src/lib/search';
import { generators, getGenerator } from '../../src/registry';

describe('strength', () => {
  it.each([
    [0, 'veryWeak'],
    [27.9, 'veryWeak'],
    [28, 'weak'],
    [39.9, 'weak'],
    [40, 'fair'],
    [63.9, 'fair'],
    [64, 'strong'],
    [99.9, 'strong'],
    [100, 'veryStrong'],
    [256, 'veryStrong'],
  ] as const)('%f bits is %s', (bits, level) => expect(strengthLevel(bits)).toBe(level));

  it('rejects invalid input and caps the meter', () => {
    for (const bad of [-1, Number.NaN, Infinity]) {
      expect(() => strengthLevel(bad)).toThrow(RangeError);
      expect(() => meterPercent(bad)).toThrow(RangeError);
    }
    expect(meterPercent(0)).toBe(0);
    expect(meterPercent(METER_MAX_BITS / 2)).toBe(50);
    expect(meterPercent(1_000)).toBe(100);
  });

  it('has an i18n label for every level in both languages', () => {
    for (const lang of ['en', 'ar'] as const) {
      for (const l of STRENGTH_LEVELS) expect(t(`strength.${l}`, {}, lang)).not.toBe(`strength.${l}`);
    }
  });
});

describe('hash params', () => {
  const gen = getGenerator('wifi-password');

  it('round-trips and only writes values that differ from defaults', () => {
    const p = { length: 30, charset: 'symbols', destination: 'none' };
    const s = serializeParams(gen.params, p, gen.defaults);
    expect(s).toBe('length=30&charset=symbols');
    expect(parseParams(gen.params, gen.defaults, `#${s}`)).toEqual(p);
    expect(serializeParams(gen.params, gen.defaults, gen.defaults)).toBe('');
  });

  it('is deterministic and falls back to defaults on bad input', () => {
    const bad = '#length=7&charset=emoji&unknown=1&length=abc';
    expect(parseParams(gen.params, gen.defaults, bad)).toEqual(gen.defaults);
    expect(parseParams(gen.params, gen.defaults, '#length=99')).toEqual(gen.defaults);
    expect(parseParams(gen.params, gen.defaults, '')).toEqual(gen.defaults);
    expect(parseParams(gen.params, gen.defaults, '#length=40')).toEqual(parseParams(gen.params, gen.defaults, '?length=40'));
  });

  it('handles booleans, numeric selects and text', () => {
    const custom = getGenerator('custom-password');
    expect(parseParams(custom.params, custom.defaults, '#symbols=1&upper=0&length=12')).toEqual({
      ...custom.defaults,
      symbols: true,
      upper: false,
      length: 12,
    });
    const hex = getGenerator('hex');
    expect(parseParams(hex.params, hex.defaults, '#bits=128')).toEqual({ bits: 128 });
    expect(parseParams(hex.params, hex.defaults, '#bits=192')).toEqual({ bits: 256 });
    const api = getGenerator('api-key');
    expect(parseParams(api.params, api.defaults, '#prefix=live_')).toEqual({ ...api.defaults, prefix: 'live_' });
    expect(parseParams(api.params, api.defaults, '#prefix=<script>')).toEqual(api.defaults);
  });
});

describe('board', () => {
  it('default board is valid and sanitizes to itself', () => {
    const board = defaultBoard();
    expect(board.map((e) => e.id)).toEqual(generators.filter((g) => g.defaultOnBoard).map((g) => g.id));
    expect(board.length).toBeGreaterThan(0);
    expect(sanitizeBoard(JSON.parse(JSON.stringify(board)))).toEqual(board);
  });

  it('repairs bad stored data', () => {
    expect(sanitizeBoard('nope')).toEqual(defaultBoard());
    expect(sanitizeBoard([])).toEqual([]);
    const out = sanitizeBoard([
      { id: 'pin', count: 999, params: { length: 8 } },
      { id: 'pin', count: 2, params: {} },
      { id: 'nope', count: 1, params: {} },
      { id: 'strong', count: 1.5, params: { length: 3 } },
      null,
      42,
    ]);
    expect(out.map((e) => e.id)).toEqual(['pin', 'strong']);
    expect(out[0]).toEqual({ id: 'pin', count: MAX_COUNT, params: { length: 8 } });
    expect(out[1]).toEqual(newEntry('strong'));
  });

  it('adds, removes, updates and moves entries without mutating the input', () => {
    const base = [newEntry('pin'), newEntry('strong'), newEntry('hex')];
    const frozen = JSON.stringify(base);
    expect(addEntry(base, 'pin')).toEqual(base);
    expect(addEntry(base, 'ulid').map((e) => e.id)).toEqual(['pin', 'strong', 'hex', 'ulid']);
    expect(removeEntry(base, 'strong').map((e) => e.id)).toEqual(['pin', 'hex']);
    expect(updateEntry(base, 'hex', { count: 5 })[2]?.count).toBe(5);
    expect(moveEntry(base, 'hex', -1).map((e) => e.id)).toEqual(['pin', 'hex', 'strong']);
    expect(moveEntry(base, 'pin', 5).map((e) => e.id)).toEqual(['strong', 'hex', 'pin']);
    expect(moveEntry(base, 'pin', -1).map((e) => e.id)).toEqual(['pin', 'strong', 'hex']);
    expect(moveEntry(base, 'missing', 1)).toEqual(base);
    expect(JSON.stringify(base)).toBe(frozen);
  });
});

describe('search', () => {
  const tr = (k: string): string => t(k);

  it('returns everything for an empty query', () => expect(searchGenerators('  ', generators, tr)).toEqual(generators));

  it('finds by title, id and description, best first', () => {
    expect(searchGenerators('uuid', generators, tr).map((g) => g.id)).toEqual(['uuid-v4', 'uuid-v7']);
    expect(searchGenerators('jwt', generators, tr)[0]?.id).toBe('jwt-secret');
    expect(searchGenerators('wpa', generators, tr).map((g) => g.id)).toContain('wifi-password');
    expect(searchGenerators('PASSPHRASE', generators, tr)[0]?.id).toBe('passphrase');
  });

  it('requires every word to match and returns nothing otherwise', () => {
    expect(searchGenerators('uuid v7', generators, tr).map((g) => g.id)).toEqual(['uuid-v7']);
    expect(searchGenerators('zzzz', generators, tr)).toEqual([]);
  });
});

describe('Arabic-aware search', () => {
  const ar = (k: string): string => t(k, {}, 'ar');

  it('normalizes hamza, teh marbuta, alef maqsura and diacritics', () => {
    expect(normalize('أَلْمُفْتَاح')).toBe(normalize('المفتاح'));
    expect(normalize('كلمة')).toBe(normalize('كلمه'));
    expect(normalize('إدارة')).toBe(normalize('ادارة'));
    expect(normalize('على')).toBe(normalize('علي'));
    expect(normalize('مـفـتـاح')).toBe('مفتاح');
    expect(normalize('UUID')).toBe('uuid');
  });

  it('finds Arabic titles with or without the variants', () => {
    expect(searchGenerators('كلمة مرور', generators, ar).length).toBeGreaterThan(3);
    expect(searchGenerators('كلمه مرور قويه', generators, ar)[0]?.id).toBe('strong');
    expect(searchGenerators('مفتاح', generators, ar).map((g) => g.id)).toEqual(expect.arrayContaining(['aes-256-key', 'api-key']));
    expect(searchGenerators('uuid', generators, ar).map((g) => g.id)).toEqual(['uuid-v4', 'uuid-v7']);
  });
});

describe('language helpers', () => {
  it('translates per language and falls back to the key', () => {
    expect(t('board.title', {}, 'en')).toBe('Your board');
    expect(t('board.title', {}, 'ar')).toBe('لوحتك');
    expect(t('no.such.key', {}, 'ar')).toBe('no.such.key');
    expect(t('search.noResults', { query: 'x' }, 'ar')).toContain('«x»');
  });

  it('formats bits in the digits of the language and builds language prefixes', () => {
    expect(formatBits(104.55, 'en')).toBe('104.6');
    expect(formatBits(19.93, 'ar')).toMatch(/^[\u0660-\u0669]+\u066B[\u0660-\u0669]$/);
    expect(langPrefix('en')).toBe('');
    expect(langPrefix('ar')).toBe('/ar');
  });
});

describe('stored preferences', () => {
  it('defaults theme to system and accent to yellow, and rejects unknown values', () => {
    expect(parsePrefs(null)).toMatchObject({ masked: false, theme: 'system', accent: 'yellow' });
    expect(parsePrefs('{"theme":"light","accent":"blue","masked":true}')).toMatchObject({ masked: true, theme: 'light', accent: 'blue' });
    expect(parsePrefs('{"theme":"neon","accent":"pink"}')).toMatchObject({ theme: 'system', accent: 'yellow' });
    expect(parsePrefs('not json').board).toEqual(defaultBoard());
    expect(parsePrefs('{"board":[]}').board).toEqual([]);
  });
});

describe('entropy number format (single helper)', () => {
  it('uses one decimal separator and one digit set per language, whatever the value', () => {
    for (const bits of [19.93, 77.5, 104.55, 122, 154.6, 256]) {
      expect(formatBits(bits, 'ar')).toMatch(/^[\u0660-\u0669]+\u066B[\u0660-\u0669]$/);
      expect(formatBits(bits, 'en')).toMatch(/^\d+\.\d$/);
    }
    expect(formatBits(104.55, 'ar')).toBe('١٠٤٫٦');
    expect(formatBits(154.6, 'ar')).toBe('١٥٤٫٦');
  });

  it('is the only place that formats numbers in the UI', () => {
    const src = readdirSync(new URL('../../src', import.meta.url), { recursive: true, encoding: 'utf8' }).filter((f) => /\.(tsx?|astro)$/.test(f));
    for (const f of src) {
      const text = readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
      if (f.replace(/\\/g, '/') === 'i18n/index.ts') continue;
      expect(text, f).not.toMatch(/toFixed|toLocaleString|Intl\.NumberFormat/);
    }
  });
});

describe('separator-aware wrapping', () => {
  const cells = (s: string): string[] => [...s];

  it('splits after each break character and keeps the text between them together', () => {
    expect(segments(cells('ab-cd-e'), '-').map((s) => s.join(''))).toEqual(['ab-', 'cd-', 'e']);
    expect(segments(cells('ab--c'), '-').map((s) => s.join(''))).toEqual(['ab-', '-', 'c']);
    expect(segments(cells('nobreaks'), '-').map((s) => s.join(''))).toEqual(['nobreaks']);
    expect(segments(cells('a b'), ' ').map((s) => s.join(''))).toEqual(['a ', 'b']);
    expect(segments([], '-')).toEqual([]);
  });

  it('segments always rejoin to the exact value', () => {
    for (const g of generators.filter((x) => x.breaksAt)) {
      const v = g.generate(g.defaults);
      expect(segments(cells(v), g.breaksAt?.(g.defaults) ?? '').flat().join('')).toBe(v);
    }
  });

  it('only separator-based generators declare breaks; the rest wrap anywhere', () => {
    const declared = generators.filter((g) => g.breaksAt && g.breaksAt(g.defaults)).map((g) => g.id);
    expect(declared.sort()).toEqual(['memorable', 'passphrase', 'uuid-v4', 'uuid-v7']);
    const passphrase = getGenerator('passphrase');
    expect(passphrase.breaksAt?.({ ...passphrase.defaults, separator: 'none' })).toBe('');
    expect(passphrase.breaksAt?.({ ...passphrase.defaults, separator: 'dot' })).toBe('.');
  });
});
