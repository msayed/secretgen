import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Params } from '../core/generator';
import { t } from '../i18n';
import { MAX_COUNT, MIN_COUNT } from '../lib/board';
import { generatorHref, useCopy } from '../lib/ui';
import type { AnyGenerator } from '../registry';
import { iconButton } from './buttons';
import { CopyIcon, RefreshIcon } from './icons';
import ParamControls from './ParamControls';
import StrengthMeter from './StrengthMeter';

/** Dispatched on a card element to copy its values. */
export const COPY_EVENT = 'sg:copy';
/** Dispatched on every card in DOM order; each pushes its text onto `detail.parts`. */
export const COLLECT_EVENT = 'sg:collect';
export interface CollectDetail {
  parts: string[];
}

const MASK = '••••';

interface Props {
  gen: AnyGenerator;
  params: Params;
  count: number;
  /** Bumped by the parent to regenerate every card. */
  nonce: number;
  masked: boolean;
  onParams(next: Params): void;
  onCount(next: number): void;
  /** Board cards link their title to the generator page; the page itself has its own h1. */
  heading?: 'link' | 'none';
  /** Extra controls at the end of the card header (the ⋯ menu). */
  actions?: ReactNode;
  /** Drag handle shown at the start of the header. */
  handle?: ReactNode;
  /** Show settings without a disclosure. */
  expanded?: boolean;
  /** Show the terminal equivalent and the specification link inside the card. */
  reference?: boolean;
}

export default function GeneratorCard({ gen, params, count, nonce, masked, onParams, onCount, heading = 'link', actions, handle, expanded = false, reference = true }: Props) {
  const [local, setLocal] = useState(0);
  const { copy, message } = useCopy();
  const ref = useRef<HTMLElement>(null);
  const title = t(gen.titleKey);
  // Identity of `params` changes whenever any stored preference changes; the content is what matters.
  const paramsKey = JSON.stringify(params);

  const result = useMemo(() => {
    try {
      return {
        ok: true as const,
        values: Array.from({ length: count }, () => gen.generate(params)),
        bits: gen.entropyBits(params),
        terminal: gen.terminal?.(params) ?? null,
      };
    } catch (e) {
      if (e instanceof RangeError) return { ok: false as const };
      throw e;
    }
    // `nonce` and `local` are deliberate triggers: a new draw for the same inputs.
  }, [gen, paramsKey, count, nonce, local]);

  const text = result.ok ? result.values.join('\n') : '';
  const latestText = useRef(text);
  latestText.current = text;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onCopy = (): void => void copy(latestText.current);
    const onCollect = (e: Event): void => {
      if (latestText.current) (e as CustomEvent<CollectDetail>).detail.parts.push(latestText.current);
    };
    el.addEventListener(COPY_EVENT, onCopy);
    el.addEventListener(COLLECT_EVENT, onCollect);
    return () => {
      el.removeEventListener(COPY_EVENT, onCopy);
      el.removeEventListener(COLLECT_EVENT, onCollect);
    };
  }, [copy]);

  const settings = (
    <div className="flex flex-col gap-3 pt-3">
      <ParamControls gen={gen} params={params} onChange={onParams} />
      <CountField count={count} onCount={onCount} />
      {reference && result.ok && result.terminal && (
        <div className="text-sm">
          <div className="text-muted">{t('card.terminal')}</div>
          <code dir="ltr" className="mt-1 block break-all rounded-md bg-surface-raised p-2 font-mono text-xs">
            {result.terminal}
          </code>
        </div>
      )}
      {reference && gen.docsUrl && (
        <a href={gen.docsUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-accent underline">
          {t('card.docs')}
        </a>
      )}
    </div>
  );

  return (
    <article
      ref={ref}
      tabIndex={-1}
      data-card-id={gen.id}
      className="relative flex flex-col gap-3 rounded-lg border border-border bg-surface p-pad focus:outline-none focus-within:border-accent"
    >
      <header className="flex items-start justify-between gap-2">
        {handle}
        {heading === 'link' ? (
          <h2 className="min-w-0 flex-1 text-lg font-semibold">
            <a href={generatorHref(gen.id)} className="hover:text-accent hover:underline" aria-label={t('action.openPage', { title })}>
              {title}
            </a>
          </h2>
        ) : (
          <span className="flex-1" />
        )}
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" className={iconButton} aria-label={t('action.regenerate', { title })} onClick={() => setLocal((n) => n + 1)}>
            <RefreshIcon />
          </button>
          <button type="button" className={iconButton} aria-label={t('action.copyCard', { title })} disabled={!result.ok} onClick={() => void copy(text)}>
            <CopyIcon />
          </button>
          {actions}
        </div>
      </header>

      {result.ok ? (
        <>
          <ul className="flex flex-col gap-2">
            {result.values.map((v, i) => (
              <li key={i} className="flex items-start gap-2">
                <code
                  data-testid="value"
                  dir="ltr"
                  aria-label={masked ? t('card.valueHidden', { n: i + 1 }) : undefined}
                  className="min-w-0 flex-1 break-all rounded-md bg-surface-raised px-3 py-2 font-mono text-base"
                >
                  {masked ? MASK : v}
                </code>
                {count > 1 && (
                  <button type="button" className={iconButton} aria-label={t('action.copyValue', { n: i + 1 })} onClick={() => void copy(v)}>
                    <CopyIcon />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <StrengthMeter bits={result.bits} />
          {gen.noteKey && <p className="text-sm text-muted">{t(gen.noteKey)}</p>}
        </>
      ) : (
        <p role="alert" className="rounded-md border border-danger p-3 text-sm text-danger">
          {t('card.error')}
        </p>
      )}

      {/* Out of flow, so an idle status leaves no gap. */}
      <span role="status" aria-live="polite" className="pointer-events-none absolute end-3 bottom-3 rounded-sm bg-surface px-1 text-sm text-success">
        {message}
      </span>

      {expanded ? (
        settings
      ) : (
        <details className="border-t border-border pt-2">
          <summary className="min-h-9 cursor-pointer py-1 text-sm text-muted">{t('card.settings')}</summary>
          {settings}
        </details>
      )}
    </article>
  );
}

function CountField({ count, onCount }: { count: number; onCount(n: number): void }) {
  const [draft, setDraft] = useState(String(count));
  const [shown, setShown] = useState(count);
  if (count !== shown) {
    setShown(count);
    setDraft(String(count));
  }
  const n = Number(draft);
  const valid = draft.trim() !== '' && Number.isInteger(n) && n >= MIN_COUNT && n <= MAX_COUNT;
  const id = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <label htmlFor={id} className="text-muted">
        {t('card.count')}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={MIN_COUNT}
        max={MAX_COUNT}
        value={draft}
        aria-invalid={!valid}
        className="min-h-9 w-24 rounded-md border border-border bg-surface-raised px-2 py-1 text-base aria-invalid:border-danger"
        onChange={(e) => {
          setDraft(e.target.value);
          const next = Number(e.target.value);
          if (e.target.value.trim() !== '' && Number.isInteger(next) && next >= MIN_COUNT && next <= MAX_COUNT) onCount(next);
        }}
      />
    </div>
  );
}
