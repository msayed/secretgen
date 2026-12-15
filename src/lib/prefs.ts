// Preferences and board layout, stored in localStorage. Generated values are never stored here.

import { useCallback, useSyncExternalStore } from 'react';
import { findGenerator } from '../registry';
import { defaultBoard, newEntry, sanitizeBoard } from './board';
import type { BoardEntry } from './board';

const KEY = 'secretgen:prefs:v1';
const EVENT = 'secretgen:prefs';

export type Theme = 'system' | 'light' | 'dark';
export const ACCENTS = ['yellow', 'blue', 'sea', 'orchid', 'ember', 'rose'] as const;
export type Accent = (typeof ACCENTS)[number];
export const THEMES: readonly Theme[] = ['system', 'light', 'dark'];

export const PRESETS = {
  personal: [],
  everyday: ['strong', 'pin', 'passphrase', 'wifi-password'],
  developer: ['uuid-v4', 'jwt-secret', 'api-key', 'nanoid'],
  devops: ['aes-256-key', 'hmac-sha256-key', 'base64-32', 'hex'],
  database: ['policy-sqlserver', 'sql-login', 'sql-master-key', 'policy-oracle', 'oracle-alter-user'],
  enterprise: ['policy-ad', 'policy-entra', 'policy-custom'],
} as const;
export type Preset = keyof typeof PRESETS;
export const presetNames = Object.keys(PRESETS) as Preset[];

export function initialBoard(name: Preset): BoardEntry[] {
  return name === 'personal' ? defaultBoard() : PRESETS[name].map(newEntry);
}

export interface Prefs {
  /** Screen-share mode: values are drawn as bullets. */
  masked: boolean;
  theme: Theme;
  accent: Accent;
  board: BoardEntry[];
  favorites: string[];
  preset: Preset;
  layouts: Partial<Record<Preset, BoardEntry[]>>;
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
  const favorites = obj['favorites'];
  const preset = presetNames.find((name) => name === obj['preset']) ?? 'personal';
  const layouts: Prefs['layouts'] = {};
  const saved = obj['layouts'];
  if (saved && typeof saved === 'object') {
    for (const name of presetNames) {
      const entries = (saved as Record<string, unknown>)[name];
      if (name !== preset && Array.isArray(entries)) layouts[name] = sanitizeBoard(entries);
    }
  }
  return {
    preset,
    layouts,
    favorites: Array.isArray(favorites)
      ? [...new Set(favorites.filter((id): id is string => typeof id === 'string' && !!findGenerator(id)))]
      : [],
    masked: obj['masked'] === true,
    theme: THEMES.find((x) => x === obj['theme']) ?? 'system',
    accent: ACCENTS.find((x) => x === obj['accent']) ?? 'yellow',
    board: 'board' in obj ? sanitizeBoard(obj['board']) : initialBoard(preset),
  };
}

let lastRaw: string | null | undefined;
let lastPrefs: Prefs = { masked: false, theme: 'system', accent: 'yellow', board: [], favorites: [], preset: 'personal', layouts: {} };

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

const SERVER: Prefs = { masked: false, theme: 'system', accent: 'yellow', board: [], favorites: [], preset: 'personal', layouts: {} };

export function usePrefs(): {
  prefs: Prefs;
  setMasked(masked: boolean): void;
  setBoard(board: BoardEntry[]): void;
  switchPreset(name: Preset): void;
  toggleFavorite(id: string): void;
  resetAppearance(): void;
  setTheme(theme: Theme): void;
  setAccent(accent: Accent): void;
} {
  const prefs = useSyncExternalStore(subscribe, snapshot, () => SERVER);
  const save = useCallback((next: Prefs) => writeRaw(JSON.stringify(next)), []);
  return {
    prefs,
    setMasked: (masked) => save({ ...snapshot(), masked }),
    setBoard: (board) => save({ ...snapshot(), board }),
    switchPreset: (name) => {
      const current = snapshot();
      if (name === current.preset) return;
      const { [name]: saved, ...layouts } = current.layouts;
      const board = saved ?? initialBoard(name);
      save({ ...current, preset: name, layouts: { ...layouts, [current.preset]: current.board }, board });
    },
    toggleFavorite: (id) => {
      const current = snapshot();
      const ids = current.favorites;
      save({ ...current, favorites: ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id] });
    },
    resetAppearance: () => save({ ...snapshot(), theme: 'system', accent: 'yellow' }),
    setTheme: (theme) => save({ ...snapshot(), theme }),
    setAccent: (accent) => save({ ...snapshot(), accent }),
  };
}
