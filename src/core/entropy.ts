// Exact entropy of generators that draw uniformly from a finite set of strings.

export function alphabetEntropyBits(alphabetSize: number, length: number): number {
  if (alphabetSize < 1 || length < 0) throw new RangeError('invalid alphabet size or length');
  return length * Math.log2(alphabetSize);
}

/**
 * Entropy of `length` characters drawn uniformly from `alphabet`, except that the first comes from `first`
 * (a subset of `alphabet`: the characters allowed in leading position).
 */
export function leadingEntropyBits(length: number, alphabet: string, first: string): number {
  if (alphabet.length < 1 || first.length < 1 || length < 1) throw new RangeError('invalid alphabet size or length');
  return Math.log2(first.length) + alphabetEntropyBits(alphabet.length, length - 1);
}

export function wordsEntropyBits(listSize: number, words: number): number {
  return alphabetEntropyBits(listSize, words);
}

export function bytesEntropyBits(bytes: number): number {
  return bytes * 8;
}

/** log2 of a positive BigInt, accurate far beyond Number range. */
export function log2BigInt(n: bigint): number {
  if (n <= 0n) throw new RangeError('log2 of non-positive value');
  const bits = n.toString(2).length;
  if (bits <= 53) return Math.log2(Number(n));
  const shift = bits - 53;
  return Math.log2(Number(n >> BigInt(shift))) + shift;
}

/**
 * Number of strings of `length` over `alphabet` that contain at least one
 * character from each set in `required`, by inclusion–exclusion:
 *   sum over subsets S of required: (-1)^|S| * |alphabet \ union(S)|^length
 * Classes may overlap; they are intersected with the alphabet.
 * With `first` (a subset of `alphabet`), the first character must come from it and the rest from `alphabet`;
 * the same formula holds with both pools reduced by each subset's characters.
 */
export function compliantCount(length: number, alphabet: string, required: readonly string[], first: string = alphabet): bigint {
  const all = new Set(alphabet);
  const lead = new Set([...first].filter((c) => all.has(c)));
  const classes = required.map((r) => new Set([...r].filter((c) => all.has(c))));
  let total = 0n;
  for (let mask = 0; mask < 1 << classes.length; mask++) {
    const removed = new Set<string>();
    let bits = 0;
    classes.forEach((cls, i) => {
      if (mask & (1 << i)) {
        bits++;
        cls.forEach((c) => removed.add(c));
      }
    });
    const leadLeft = [...lead].filter((c) => !removed.has(c)).length;
    const term = length < 1 ? 1n : BigInt(leadLeft) * BigInt(all.size - removed.size) ** BigInt(length - 1);
    total += bits % 2 === 0 ? term : -term;
  }
  return total;
}

/**
 * Entropy in bits of a value drawn uniformly from the compliant strings,
 * which is what "regenerate until compliant" produces.
 */
export function compliantEntropyBits(length: number, alphabet: string, required: readonly string[], first: string = alphabet): number {
  const count = compliantCount(length, alphabet, required, first);
  if (count <= 0n) throw new RangeError('no compliant strings exist for these parameters');
  return log2BigInt(count);
}
