import { useEffect, useRef, useState } from 'react';
import { currentLang, langPrefix, t } from '../i18n';

export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

export const generatorHref = (id: string): string => `${BASE}${langPrefix(currentLang())}/g/${id}/`;

/** Copies text; resolves false if the browser refuses. Never logs the text. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export type CopyStatus = 'idle' | 'copied' | 'failed';

/** Copy helper with a short-lived status for a live region. */
export function useCopy(): { status: CopyStatus; copy(text: string): Promise<void>; message: string } {
  const [status, setStatus] = useState<CopyStatus>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async (text: string): Promise<void> => {
    setStatus((await copyText(text)) ? 'copied' : 'failed');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStatus('idle'), 2500);
  };
  const message = status === 'copied' ? t('status.copied') : status === 'failed' ? t('status.copyFailed') : '';
  return { status, copy, message };
}

/** True for elements where typing letters must not trigger single-key shortcuts. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Single-key shortcuts (no Ctrl/⌘/Alt), ignored while typing in a field. */
export function useKey(key: string, handler: () => void): void {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      if (e.key.toLowerCase() === key) {
        e.preventDefault();
        latest.current();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [key]);
}
