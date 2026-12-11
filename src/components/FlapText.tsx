interface Props {
  value: string;
  /** The previous value; cells whose character changed flip (animation is CSS, see flap.css). */
  from?: string | undefined;
  /** At most this many changed cells flip; the rest just appear. Keeps long values smooth. */
  maxFlips?: number;
  /** Characters a line may break after. Text between them stays together; omit to wrap anywhere. */
  breaksAt?: string | undefined;
  /** Changes on every regenerate so the animation restarts. */
  flipKey: string;
}

/** How many cells of `next` differ from `prev` (all of them when there is no previous value). */
export function changedCells(prev: string | undefined, next: string): number {
  if (prev === undefined) return 0;
  const a = [...prev];
  return [...next].filter((ch, i) => (a[i] ?? '') !== ch).length;
}

/** Splits into segments that each end with a break character: 'ab-cd-e' with '-' gives ['ab-', 'cd-', 'e']. */
export function segments(chars: readonly string[], breaksAt: string): string[][] {
  const out: string[][] = [];
  let current: string[] = [];
  for (const ch of chars) {
    current.push(ch);
    if (breaksAt.includes(ch)) {
      out.push(current);
      current = [];
    }
  }
  if (current.length > 0) out.push(current);
  return out;
}

/** A value as split-flap tiles. Decorative: the parent exposes the value once as text and marks these aria-hidden. */
export default function FlapText({ value, from, maxFlips = Infinity, breaksAt, flipKey }: Props) {
  const next = [...value];
  const prev = from === undefined ? undefined : [...from];
  let flips = 0;
  let index = 0;
  const cell = (ch: string) => {
    const i = index++;
    const before = prev?.[i] ?? '';
    const flipping = prev !== undefined && before !== ch && flips < maxFlips;
    if (flipping) flips++;
    return (
      <span key={`${flipKey}-${i}`} className={flipping ? 'flap-cell is-flipping' : 'flap-cell'} {...(flipping ? { 'data-from': before } : {})}>
        {ch}
      </span>
    );
  };
  if (!breaksAt) return <>{next.map(cell)}</>;
  // One unbreakable group per segment; <wbr> (no text) marks where a line may end.
  return (
    <>
      {segments(next, breaksAt).map((seg, s) => (
        <span key={`${flipKey}-w${s}`} className="flap-word">
          {seg.map(cell)}
          <wbr />
        </span>
      ))}
    </>
  );
}
