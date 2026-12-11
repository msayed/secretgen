import { meterPercent, strengthLevel } from '../core/strength';
import type { StrengthLevel } from '../core/strength';
import { formatBits, t } from '../i18n';

const FILL: Record<StrengthLevel, string> = {
  veryWeak: 'text-strength-1',
  weak: 'text-strength-2',
  fair: 'text-strength-3',
  strong: 'text-strength-4',
  veryStrong: 'text-strength-5',
};

/** Entropy bar with a text label, so strength never depends on color alone. */
export default function StrengthMeter({ bits }: { bits: number }) {
  const level = strengthLevel(bits);
  const pct = meterPercent(bits);
  const label = t(`strength.${level}`);
  const bitsText = t('card.entropy', { bits: formatBits(bits) });
  return (
    <div className="flex items-center gap-3 text-sm">
      <div
        role="meter"
        aria-label={t('card.strength')}
        aria-valuemin={0}
        aria-valuemax={128}
        aria-valuenow={Math.min(128, Math.round(bits))}
        aria-valuetext={`${label}, ${bitsText}`}
        className="h-2 flex-1 overflow-hidden rounded-sm bg-surface-raised"
      >
        {/* SVG attributes, not a style attribute: the CSP forbids inline styles. */}
        <svg viewBox="0 0 100 1" preserveAspectRatio="none" className={`block h-full w-full rtl:-scale-x-100 ${FILL[level]}`} aria-hidden="true">
          <rect width={pct} height="1" fill="currentColor" />
        </svg>
      </div>
      <span className="whitespace-nowrap text-muted">
        <span className="text-fg">{label}</span> · {bitsText}
      </span>
    </div>
  );
}
