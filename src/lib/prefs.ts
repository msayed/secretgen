// Preferences and board layout, stored in localStorage. Generated values are never stored here.

import { useCallback, useSyncExternalStore } from 'react';
import { defaultBoard, sanitizeBoard } from './board';
import type { BoardEntry } from './board';

const KEY = 'secretgen:prefs:v1';
const EVENT = 'secretgen:prefs';

export interface Prefs {
  /** Screen-share mode: values are drawn as bullets. */
  masked: boolean;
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
    board: 'board' in obj ? sanitizeBoard(obj['board']) : defaultBoard(),
  };
}

let lastRaw: string | null | undefined;
let lastPrefs: Prefs = { masked: false, board: [] };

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

const SERVER: Prefs = { masked: false, board: [] };

export function usePrefs(): { prefs: Prefs; setMasked(masked: boolean): void; setBoard(board: BoardEntry[]): void } {
  const prefs = useSyncExternalStore(subscribe, snapshot, () => SERVER);
  const save = useCallback((next: Prefs) => writeRaw(JSON.stringify(next)), []);
  return {
    prefs,
    setMasked: (masked) => save({ ...snapshot(), masked }),
    setBoard: (board) => save({ ...snapshot(), board }),
  };
}
