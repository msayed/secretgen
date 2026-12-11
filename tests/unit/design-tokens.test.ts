import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (f: string): string => readFileSync(new URL(`../../src/styles/${f}`, import.meta.url), 'utf8');
const tokens = read('tokens.css');
const themes = read('themes.css');

/** Value of `--name` inside the first block of `css` that starts with `selector` (or the whole file). */
function token(css: string, name: string, selector?: string): string {
  const start = selector ? css.indexOf(selector) : 0;
  expect(start).toBeGreaterThanOrEqual(0);
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css.slice(start));
  if (!m?.[1]) throw new Error(`token --${name} not found`);
  return m[1];
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};

describe('flap tile contrast', () => {
  it('dark theme: tile is at least 3:1 against the card and the board, text 4.5:1, seam visible', () => {
    const tile = token(tokens, 'color-tile');
    expect(contrast(tile, token(tokens, 'color-surface'))).toBeGreaterThanOrEqual(3);
    expect(contrast(tile, token(tokens, 'color-bg'))).toBeGreaterThanOrEqual(3);
    expect(contrast(token(tokens, 'color-tile-text'), tile)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(token(tokens, 'color-seam'), tile)).toBeGreaterThanOrEqual(3);
  });

  it('light theme: tile is at least 3:1 against the card, text 4.5:1', () => {
    const tile = token(themes, 'color-tile', "[data-theme='light']");
    expect(contrast(tile, token(themes, 'color-surface', "[data-theme='light']"))).toBeGreaterThanOrEqual(3);
    expect(contrast(token(themes, 'color-tile-text', "[data-theme='light']"), tile)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('strength scale tokens', () => {
  it('defines five steps in both themes, and the meter reads only those (no hardcoded colors)', () => {
    for (let i = 1; i <= 5; i++) {
      expect(tokens).toMatch(new RegExp(`--color-strength-${i}:\\s*#`));
      expect(themes).toMatch(new RegExp(`--color-strength-${i}:\\s*#`));
    }
    const meter = readFileSync(new URL('../../src/components/StrengthMeter.tsx', import.meta.url), 'utf8');
    expect(meter).not.toMatch(/#[0-9a-fA-F]{3,6}\b|rgb\(|hsl\(/);
    for (const i of [1, 2, 3, 4, 5]) expect(meter).toContain(`text-strength-${i}`);
  });

  it('strength steps keep 3:1 against their card in each theme', () => {
    for (let i = 1; i <= 5; i++) {
      expect(contrast(token(tokens, `color-strength-${i}`), token(tokens, 'color-surface'))).toBeGreaterThanOrEqual(3);
      expect(contrast(token(themes, `color-strength-${i}`, "[data-theme='light']"), token(themes, 'color-surface', "[data-theme='light']"))).toBeGreaterThanOrEqual(3);
    }
  });
});
