// Applies theme and accent to <html>. public/init.js does the same before first paint.

import { useEffect } from 'react';
import type { Accent, Theme } from './prefs';

export function applyTheme(theme: Theme, accent: Accent): void {
  const light = theme === 'light' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset['theme'] = light ? 'light' : 'dark';
  document.documentElement.dataset['accent'] = accent;
}

/** Keeps <html> in step with the preference, including OS changes while the theme is "system". */
export function useTheme(theme: Theme, accent: Accent): void {
  useEffect(() => {
    applyTheme(theme, accent);
    if (theme !== 'system') return;
    const query = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (): void => applyTheme(theme, accent);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [theme, accent]);
}
