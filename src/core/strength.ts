// Plain-language strength for an entropy value. The thresholds are this project's own
// heuristic for randomly generated secrets; they are not taken from a standard.

export type StrengthLevel = 'veryWeak' | 'weak' | 'fair' | 'strong' | 'veryStrong';

/** Entropy at which the meter is full. */
export const METER_MAX_BITS = 128;

export const STRENGTH_LEVELS: readonly StrengthLevel[] = ['veryWeak', 'weak', 'fair', 'strong', 'veryStrong'];

export function strengthLevel(bits: number): StrengthLevel {
  if (!Number.isFinite(bits) || bits < 0) throw new RangeError('bits must be a non-negative number');
  if (bits < 28) return 'veryWeak';
  if (bits < 40) return 'weak';
  if (bits < 64) return 'fair';
  if (bits < 100) return 'strong';
  return 'veryStrong';
}

/** Meter fill in whole percent, 0 to 100. */
export function meterPercent(bits: number): number {
  if (!Number.isFinite(bits) || bits < 0) throw new RangeError('bits must be a non-negative number');
  return Math.round(Math.min(bits / METER_MAX_BITS, 1) * 100);
}
