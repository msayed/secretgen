// A password policy as data, plus exact counting of the strings that satisfy it.
//
// Generation is "draw from the allowed alphabet, regenerate the whole value until it complies" (never inject
// characters), so the value is uniform over the compliant strings and its entropy is log2 of their number.
// `count` computes that number exactly with a dynamic program; the tests check it against enumeration.

import { log2BigInt } from '../entropy';
import { pick } from '../random';

export interface Token {
  /** Forbidden substring, already folded with `Spec.fold`. */
  text: string;
  /** Rule it belongs to, reported by `violations`. */
  rule: string;
}

export interface Spec {
  /** Characters allowed anywhere. */
  alphabet: string;
  /** Characters allowed in first position (a subset of `alphabet`). */
  first: string;
  /** Disjoint character classes (subsets of `alphabet`). */
  classes: readonly string[];
  /** How many of `classes` must each appear at least once. */
  minClasses: number;
  /** Substrings the value must not contain, compared after folding every character. */
  tokens: readonly Token[];
  /** Case folding (and any normalisation) applied to value characters before token matching. */
  fold: (c: string) => string;
  /** Longest allowed run of one identical character; Infinity for no limit. */
  maxRun: number;
}

export const lowerFold = (c: string): string => c.toLowerCase();

/**
 * Rules a value breaks: 'alphabet', 'first', 'classes' (fewer than minClasses present), 'run', the `rule` of each
 * token it contains, and 'class:<i>' for each absent class (informational: it is a failure only through 'classes').
 */
export function violations(value: string, spec: Spec): Set<string> {
  const out = new Set<string>();
  if ([...value].some((c) => !spec.alphabet.includes(c))) out.add('alphabet');
  if (value.length > 0 && !spec.first.includes(value.charAt(0))) out.add('first');
  let present = 0;
  spec.classes.forEach((cls, i) => {
    if ([...value].some((c) => cls.includes(c))) present++;
    else out.add(`class:${i}`);
  });
  if (present < spec.minClasses) out.add('classes');
  const folded = [...value].map(spec.fold).join('');
  for (const t of spec.tokens) if (folded.includes(t.text)) out.add(t.rule);
  let run = 0;
  let prev = '';
  for (const c of value) {
    run = c === prev ? run + 1 : 1;
    prev = c;
    if (run > spec.maxRun) {
      out.add('run');
      break;
    }
  }
  return out;
}

export const satisfies = (value: string, spec: Spec): boolean => [...violations(value, spec)].every((v) => v.startsWith('class:'));

/**
 * A draw complies with probability count / (|first| · |alphabet|^(length−1)). Below 1 in this many, the expected
 * number of redraws is too high (a 256-digit value with no repeated digit complies about once in 10¹¹ draws), so
 * the policy is refused rather than looping.
 */
export const MAX_EXPECTED_DRAWS = 1000n;

/** Regenerates the whole value until it satisfies the spec. Throws if no string, or too few strings, comply. */
export function generate(length: number, spec: Spec): string {
  const n = count(length, spec);
  if (n === 0n) throw new RangeError('no string of this length satisfies the policy');
  const draws = BigInt(spec.first.length) * BigInt(spec.alphabet.length) ** BigInt(length - 1);
  if (n * MAX_EXPECTED_DRAWS < draws) throw new RangeError('the policy rejects too many random values at this length');
  for (;;) {
    let out = length > 0 ? pick(spec.first) : '';
    for (let i = 1; i < length; i++) out += pick(spec.alphabet);
    if (satisfies(out, spec)) return out;
  }
}

/** Exact entropy in bits of `generate(length, spec)`. */
export function entropyBits(length: number, spec: Spec): number {
  const n = count(length, spec);
  if (n === 0n) throw new RangeError('no string of this length satisfies the policy');
  return log2BigInt(n);
}

const popcount = (m: number): number => {
  let n = 0;
  for (let x = m; x > 0; x >>= 1) n += x & 1;
  return n;
};

/** Index of the class holding `c`, or `classes.length` for a character in none. */
function classOf(c: string, classes: readonly string[]): number {
  const i = classes.findIndex((cls) => cls.includes(c));
  return i < 0 ? classes.length : i;
}

// Recent counts, per fold function: a card draws up to 20 values from the same spec, and one count can take a
// few hundred milliseconds (256 characters, long names).
const memo = new WeakMap<Spec['fold'], Map<string, bigint>>();
const MEMO_SIZE = 32;

/** Number of strings of `length` characters that satisfy `spec`. */
export function count(length: number, spec: Spec): bigint {
  if (length < 1) return 0n;
  const key = JSON.stringify([length, spec.alphabet, spec.first, spec.classes, spec.minClasses, spec.tokens.map((t) => t.text), spec.maxRun]);
  let table = memo.get(spec.fold);
  if (!table) memo.set(spec.fold, (table = new Map()));
  const hit = table.get(key);
  if (hit !== undefined) return hit;
  const n = spec.tokens.length > 0 ? countWithTokens(length, spec) : countWithRuns(length, spec);
  if (table.size >= MEMO_SIZE) table.delete(table.keys().next().value as string);
  table.set(key, n);
  return n;
}

/** Aho–Corasick over the folded alphabet; state is (automaton node, classes seen so far). */
function countWithTokens(length: number, spec: Spec): bigint {
  if (spec.maxRun < length) throw new RangeError('a run limit cannot be combined with forbidden substrings');
  const k = spec.classes.length;
  const alphabet = [...spec.alphabet];
  const folded = new Set(alphabet.map(spec.fold));
  // A token holding a character no value can contain never matches; leaving it out keeps the automaton small.
  const tokens = [...new Set(spec.tokens.map((t) => t.text))].filter((t) => t.length > 0 && [...t].every((c) => folded.has(c)));

  const next: Map<string, number>[] = [new Map()];
  const bad: boolean[] = [false];
  for (const t of tokens) {
    let node = 0;
    for (const c of t) {
      let to = next[node]?.get(c);
      if (to === undefined) {
        to = next.length;
        next.push(new Map());
        bad.push(false);
        next[node]?.set(c, to);
      }
      node = to;
    }
    bad[node] = true;
  }
  const fail: number[] = new Array<number>(next.length).fill(0);
  const go: Map<string, number>[] = next.map(() => new Map());
  const queue: number[] = [];
  for (const c of folded) {
    const to = next[0]?.get(c);
    go[0]?.set(c, to ?? 0);
    if (to !== undefined) queue.push(to);
  }
  for (let head = 0; head < queue.length; head++) {
    const node = queue[head] as number;
    bad[node] = bad[node] || (bad[fail[node] as number] ?? false);
    for (const c of folded) {
      const to = next[node]?.get(c);
      const viaFail = go[fail[node] as number]?.get(c) ?? 0;
      if (to === undefined) go[node]?.set(c, viaFail);
      else {
        fail[to] = viaFail;
        go[node]?.set(c, to);
        queue.push(to);
      }
    }
  }

  // Per node: how many characters of each class lead to each node.
  const moves = go.map((table) => {
    const m = new Map<string, bigint>();
    for (const ch of alphabet) {
      const key = `${table.get(spec.fold(ch)) ?? 0}|${classOf(ch, spec.classes)}`;
      m.set(key, (m.get(key) ?? 0n) + 1n);
    }
    return [...m].map(([key, n]) => ({ to: Number(key.split('|')[0]), cls: Number(key.split('|')[1]), n }));
  });
  const rootFirst = new Map<string, bigint>();
  for (const ch of spec.first) {
    const key = `${go[0]?.get(spec.fold(ch)) ?? 0}|${classOf(ch, spec.classes)}`;
    rootFirst.set(key, (rootFirst.get(key) ?? 0n) + 1n);
  }

  const masks = 1 << k;
  let state = new Map<number, bigint>(); // node * masks + mask
  const add = (m: Map<number, bigint>, key: number, n: bigint): void => void m.set(key, (m.get(key) ?? 0n) + n);
  for (const [key, n] of rootFirst) {
    const [to, cls] = key.split('|').map(Number) as [number, number];
    if (!bad[to]) add(state, to * masks + (cls < k ? 1 << cls : 0), n);
  }
  for (let i = 1; i < length; i++) {
    const nextState = new Map<number, bigint>();
    for (const [key, n] of state) {
      const node = Math.floor(key / masks);
      const mask = key % masks;
      for (const mv of moves[node] ?? []) if (!bad[mv.to]) add(nextState, mv.to * masks + (mv.cls < k ? mask | (1 << mv.cls) : mask), n * mv.n);
    }
    state = nextState;
  }
  let total = 0n;
  for (const [key, n] of state) if (popcount(key % masks) >= spec.minClasses) total += n;
  return total;
}

/** No forbidden substrings: state is (classes seen, class of the last character, length of the current run). */
function countWithRuns(length: number, spec: Spec): bigint {
  const k = spec.classes.length;
  const classes = [...spec.alphabet].map((c) => classOf(c, spec.classes));
  const rest = new Array<bigint>(k + 1).fill(0n);
  for (const c of classes) rest[c] = (rest[c] ?? 0n) + 1n;
  const lead = new Array<bigint>(k + 1).fill(0n);
  for (const ch of spec.first) lead[classOf(ch, spec.classes)] = (lead[classOf(ch, spec.classes)] ?? 0n) + 1n;
  const masks = 1 << k;
  const bit = (c: number): number => (c < k ? 1 << c : 0);

  if (spec.maxRun >= length) {
    // The limit cannot be reached, so only the classes seen matter.
    let state = new Array<bigint>(masks).fill(0n);
    for (let c = 0; c <= k; c++) state[bit(c)] = (state[bit(c)] ?? 0n) + (lead[c] ?? 0n);
    for (let i = 1; i < length; i++) {
      const nextState = new Array<bigint>(masks).fill(0n);
      state.forEach((n, mask) => {
        if (n === 0n) return;
        for (let c = 0; c <= k; c++) nextState[mask | bit(c)] = (nextState[mask | bit(c)] ?? 0n) + n * (rest[c] ?? 0n);
      });
      state = nextState;
    }
    return state.reduce((sum, n, mask) => (popcount(mask) >= spec.minClasses ? sum + n : sum), 0n);
  }

  const cap = spec.maxRun;
  const key = (mask: number, last: number, run: number): number => (mask * (k + 1) + last) * cap + (run - 1);
  let state = new Map<number, bigint>();
  const add = (m: Map<number, bigint>, id: number, n: bigint): void => void m.set(id, (m.get(id) ?? 0n) + n);
  for (let c = 0; c <= k; c++) if ((lead[c] ?? 0n) > 0n) add(state, key(bit(c), c, 1), lead[c] ?? 0n);
  for (let i = 1; i < length; i++) {
    const nextState = new Map<number, bigint>();
    for (const [id, n] of state) {
      const run = (id % cap) + 1;
      const last = Math.floor(id / cap) % (k + 1);
      const mask = Math.floor(id / cap / (k + 1));
      if (run < cap) add(nextState, key(mask, last, run + 1), n); // the same character again
      for (let c = 0; c <= k; c++) {
        const ways = (rest[c] ?? 0n) - (c === last ? 1n : 0n); // any other character of class c
        if (ways > 0n) add(nextState, key(mask | bit(c), c, 1), n * ways);
      }
    }
    state = nextState;
  }
  let total = 0n;
  for (const [id, n] of state) if (popcount(Math.floor(id / cap / (k + 1))) >= spec.minClasses) total += n;
  return total;
}
