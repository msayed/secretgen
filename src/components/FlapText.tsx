interface Props {
  value: string;
  /** The previous value; cells whose character changed flip (animation is CSS, see flap.css). */
  from?: string | undefined;
  /** At most this many changed cells flip; the rest just appear. Keeps long values smooth. */
  maxFlips?: number;
  /** Changes on every regenerate so the animation restarts. */
  flipKey: string;
}

/** How many cells of `next` differ from `prev` (all of them when there is no previous value). */
export function changedCells(prev: string | undefined, next: string): number {
  if (prev === undefined) return 0;
  const a = [...prev];
  return [...next].filter((ch, i) => (a[i] ?? '') !== ch).length;
}

/** A value as split-flap tiles. Decorative: the parent exposes the value once as text and marks these aria-hidden. */
export default function FlapText({ value, from, maxFlips = Infinity, flipKey }: Props) {
  const next = [...value];
  const prev = from === undefined ? undefined : [...from];
  let flips = 0;
  return (
    <>
      {next.map((ch, i) => {
        const before = prev?.[i] ?? '';
        const flipping = prev !== undefined && before !== ch && flips < maxFlips;
        if (flipping) flips++;
        return (
          <span
            key={`${flipKey}-${i}`}
            className={flipping ? 'flap-cell is-flipping' : 'flap-cell'}
            {...(flipping ? { 'data-from': before } : {})}
          >
            {ch}
          </span>
        );
      })}
    </>
  );
}
