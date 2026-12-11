import ar from './ar.json' with { type: 'json' };
import en from './en.json' with { type: 'json' };

export type Lang = 'en' | 'ar';

const catalogs: Record<Lang, Record<string, string>> = { en, ar };

/** Looks up `key`, replacing `{name}` placeholders. A missing key returns the key itself so gaps are visible. */
export function t(key: string, vars: Record<string, string | number> = {}, lang: Lang = 'en'): string {
  const text = catalogs[lang][key] ?? catalogs.en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}
