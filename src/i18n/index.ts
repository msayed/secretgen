import ar from './ar.json' with { type: 'json' };
import en from './en.json' with { type: 'json' };

export type Lang = 'en' | 'ar';

const catalogs: Record<Lang, Record<string, string>> = { en, ar };

/** Language of the page being shown: <html lang>, or English outside a browser (build, unit tests). */
export function currentLang(): Lang {
  return typeof document !== 'undefined' && document.documentElement.lang === 'ar' ? 'ar' : 'en';
}

/**
 * Looks up `key`, replacing `{name}` placeholders. A missing key returns the key itself so gaps are visible.
 * Without `lang`, uses the language of the page (so client islands follow the page they sit on).
 */
export function t(key: string, vars: Record<string, string | number> = {}, lang: Lang = currentLang()): string {
  const text = catalogs[lang][key] ?? catalogs.en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

// Explicit numbering systems, so every entropy value looks the same whatever the browser's regional defaults.
const NUMBER_LOCALES: Record<Lang, string> = { en: 'en-US-u-nu-latn', ar: 'ar-EG-u-nu-arab' };

/** The one place numbers are formatted: entropy values everywhere (board, generator page, meter text) go through here. */
export function formatBits(bits: number, lang: Lang = currentLang()): string {
  return new Intl.NumberFormat(NUMBER_LOCALES[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(bits);
}

/** Whole numbers (counts) in the digits of the page language. */
export function formatInt(n: number, lang: Lang = currentLang()): string {
  return new Intl.NumberFormat(NUMBER_LOCALES[lang], { maximumFractionDigits: 0 }).format(n);
}

/** Path prefix of a language: '' for English (the default), '/ar' for Arabic. */
export const langPrefix = (lang: Lang): string => (lang === 'ar' ? '/ar' : '');
