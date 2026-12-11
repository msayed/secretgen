// Board layout: which generators are pinned, in what order, with which params and count.
// Pure and serialisable. Generated values are never part of it.

import type { Params } from '../core/generator';
import { assertParams } from '../core/generator';
import { findGenerator, generators, getGenerator } from '../registry';

export interface BoardEntry {
  id: string;
  /** How many values the card shows. */
  count: number;
  params: Params;
}

export const MIN_COUNT = 1;
export const MAX_COUNT = 20;

export function newEntry(id: string): BoardEntry {
  return { id, count: 1, params: { ...getGenerator(id).defaults } };
}

export function defaultBoard(): BoardEntry[] {
  return generators.filter((g) => g.defaultOnBoard).map((g) => newEntry(g.id));
}

/** Accepts anything (e.g. parsed localStorage); drops unknown ids and duplicates, repairs invalid params and counts. */
export function sanitizeBoard(raw: unknown): BoardEntry[] {
  if (!Array.isArray(raw)) return defaultBoard();
  const seen = new Set<string>();
  const out: BoardEntry[] = [];
  for (const item of raw as unknown[]) {
    if (typeof item !== 'object' || item === null) continue;
    const { id, count, params } = item as Record<string, unknown>;
    if (typeof id !== 'string' || seen.has(id)) continue;
    const gen = findGenerator(id);
    if (!gen) continue;
    seen.add(id);
    let valid: Params = { ...gen.defaults };
    if (typeof params === 'object' && params !== null) {
      const candidate = { ...gen.defaults, ...(params as Params) };
      try {
        assertParams(gen.params, candidate);
        valid = candidate;
      } catch {
        // keep defaults
      }
    }
    const n = typeof count === 'number' && Number.isInteger(count) ? count : 1;
    out.push({ id, count: Math.min(MAX_COUNT, Math.max(MIN_COUNT, n)), params: valid });
  }
  return out;
}

export function addEntry(board: readonly BoardEntry[], id: string): BoardEntry[] {
  return board.some((e) => e.id === id) ? [...board] : [...board, newEntry(id)];
}

export function removeEntry(board: readonly BoardEntry[], id: string): BoardEntry[] {
  return board.filter((e) => e.id !== id);
}

export function updateEntry(board: readonly BoardEntry[], id: string, patch: Partial<Omit<BoardEntry, 'id'>>): BoardEntry[] {
  return board.map((e) => (e.id === id ? { ...e, ...patch } : e));
}

/** Moves one entry by `delta` places, clamped to the ends. */
export function moveEntry(board: readonly BoardEntry[], id: string, delta: number): BoardEntry[] {
  const from = board.findIndex((e) => e.id === id);
  if (from < 0) return [...board];
  const to = Math.min(board.length - 1, Math.max(0, from + delta));
  const out = [...board];
  const [entry] = out.splice(from, 1);
  if (entry) out.splice(to, 0, entry);
  return out;
}
