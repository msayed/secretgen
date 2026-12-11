// Preferences and board layout, stored in localStorage. Generated values are never stored here.

import { useCallback, useSyncExternalStore } from 'react';
import { defaultBoard, sanitizeBoard } from './board';
import type { BoardEntry } from './board';

const KEY = 'secretgen:prefs:v1';
const EVENT = 'secretgen:prefs';

export type Theme = 'system' | 'light' | 'dark';
export type Accent = 'yellow' | 'blue';
export const THEMES: readonly Theme[] = ['system', 'light', 'dark'];
export const ACCENTS: readonly Accent[] = ['yellow', 'blue'];

export interface Prefs {
  /** Screen-share mode: values are drawn as bullets. */
  masked: boolean;
  theme: Theme;
  accent: Accent;
  board: BoardEntry[];
}

let memoryRaw: string | null = null; // fallback when storage is unavailable

function readRaw(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return memoryRaw;
  }
}

function writeRaw(raw: string): void {
  memoryRaw = raw;
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    // storage blocked: keep the in-memory copy
  }
  window.dispatchEvent(new Event(EVENT));
}

function parseJson(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function parsePrefs(raw: string | null): Prefs {
  const data = parseJson(raw);
  const obj = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  return {
    masked: obj['masked'] === true,
    theme: THEMES.find((x) => x === obj['theme']) ?? 'system',
    accent: ACCENTS.find((x) => x === obj['accent']) ?? 'yellow',
    board: 'board' in obj ? sanitizeBoard(obj['board']) : defaultBoard(),
  };
}

let lastRaw: string | null | undefined;
let lastPrefs: Prefs = { masked: false, theme: 'system', accent: 'yellow', board: [] };

function snapshot(): Prefs {
  const raw = readRaw();
  if (raw !== lastRaw) {
    lastRaw = raw;
    lastPrefs = parsePrefs(raw);
  }
  return lastPrefs;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

const SERVER: Prefs = { masked: false, theme: 'system', accent: 'yellow', board: [] };

export function usePrefs(): {
  prefs: Prefs;
  setMasked(masked: boolean): void;
  setBoard(board: BoardEntry[]): void;
  setTheme(theme: Theme): void;
  setAccent(accent: Accent): void;
} {
  const prefs = useSyncExternalStore(subscribe, snapshot, () => SERVER);
  const save = useCallback((next: Prefs) => writeRaw(JSON.stringify(next)), []);
  return {
    prefs,
    setMasked: (masked) => save({ ...snapshot(), masked }),
    setBoard: (board) => save({ ...snapshot(), board }),
    setTheme: (theme) => save({ ...snapshot(), theme }),
    setAccent: (accent) => save({ ...snapshot(), accent }),
  };
}
