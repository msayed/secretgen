import { Suspense, lazy, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { FORMAT_IDS, NAME_MAX, azKeyvaultFileCommand, formatValue, isNameValid, secretName } from '../core/formats';
import type { LocalInputDef, LocalInputs, Params, RuleResult } from '../core/generator';
import { t } from '../i18n';
import { MAX_COUNT, MIN_COUNT } from '../lib/board';
import { generatorHref, useCopy } from '../lib/ui';
import type { AnyGenerator } from '../registry';
import CardMenu from './CardMenu';
import DocsLinks from './DocsLinks';
import BulkExport from './BulkExport';
import type { MenuItem } from './CardMenu';
import { cardFrame, iconButton, primaryButton, textButton } from './buttons';
import { CopyIcon, RefreshIcon } from './icons';
import FlapText, { changedCells } from './FlapText';
import ParamControls from './ParamControls';
import StrengthMeter from './StrengthMeter';

// Only the Wi-Fi page needs the QR encoder: loaded on demand so other pages hydrate without it.
const WifiCard = lazy(() => import('./WifiCard'));

/** Dispatched on a card element to copy its values. */
export const COPY_EVENT = 'sg:copy';
/** Dispatched on every card in DOM order; each pushes its text onto `detail.parts`. */
export const COLLECT_EVENT = 'sg:collect';
export interface CollectDetail {
  parts: string[];
}

const MASK = '••••';
/** Tiles that may flip per card in one regenerate; beyond this, values simply appear (no jank on 20 × 128 chars). */
const MAX_FLIPS_PER_CARD = 96;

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
  /** Custom name for Copy as…; the empty string means each format's default. Held by the card unless the parent owns it. */
  name?: string;
  onName?(next: string): void;
}

export default function GeneratorCard({ gen, params, count, nonce, masked, onParams, onCount, heading = 'link', actions, handle, expanded = false, reference = true, name: nameProp, onName }: Props) {
  const [guide, setGuide] = useState(false);
  const [local, setLocal] = useState(0);
  // The command shown with the shell-history warning, fixed when it was copied (the name may change afterwards).
  const [azFile, setAzFile] = useState<string | null>(null);
  const [localName, setLocalName] = useState('');
  // Names a policy must avoid. Component state only: never in the URL hash, the board or any storage.
  const [inputs, setInputs] = useState<LocalInputs>({});
  const inputsKey = JSON.stringify(inputs);
  const customName = nameProp ?? localName;
  const setCustomName = onName ?? setLocalName;
  const { copy, message } = useCopy();
  const ref = useRef<HTMLElement>(null);
  const title = t(gen.titleKey);
  // Identity of `params` changes whenever any stored preference changes; the content is what matters.
  const paramsKey = JSON.stringify(params);

  const result = useMemo(() => {
    try {
      return {
        ok: true as const,
        values: Array.from({ length: count }, () => gen.generate(params, inputs)),
        bits: gen.entropyBits(params, inputs),
        terminal: gen.terminal?.(params) ?? null,
      };
    } catch (e) {
      if (e instanceof RangeError) return { ok: false as const };
      throw e;
    }
    // `nonce` and `local` are deliberate triggers: a new draw for the same inputs.
  }, [gen, paramsKey, inputsKey, count, nonce, local]);

  // Flip only after an explicit regenerate (this card's button or the board-wide nonce), and never for reduced motion.
  const flipKey = `${nonce}-${local}`;
  const seen = useRef<{ flipKey: string; values: string[] }>({ flipKey, values: [] });
  const regenerated = flipKey !== seen.current.flipKey && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const previous = regenerated ? seen.current.values : undefined;
  const [, settle] = useState(0);
  useEffect(() => {
    seen.current = { flipKey, values: result.ok ? result.values : [] };
    if (!regenerated) return;
    // Once the wave has finished, render again without the flip classes (cells go back to plain inline text).
    const timer = window.setTimeout(() => settle((n) => n + 1), 700);
    return () => window.clearTimeout(timer);
  });

  const breakChars = result.ok ? gen.breaksAt?.(params) || undefined : undefined;
  let flipBudget = MAX_FLIPS_PER_CARD;
  const budgets = (result.ok ? result.values : []).map((v, i) => {
    const used = Math.min(flipBudget, changedCells(previous?.[i], v));
    flipBudget -= used;
    return used;
  });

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

  const name = secretName(gen.id);
  const formats = gen.formats ?? FORMAT_IDS;
  const formatItems = (value: string): MenuItem[] =>
    formats.map((format) => {
      const fits = isNameValid(format, customName);
      return {
        label: t(`format.${format}`),
        disabled: !fits,
        ...(!fits ? { hint: t('format.nameInvalid') } : format === 'az-keyvault' ? { hint: t('format.az-keyvault.hint') } : {}),
        onSelect: () => {
          void copy(formatValue(format, value, name, customName));
          setAzFile(format === 'az-keyvault' ? azKeyvaultFileCommand(name, customName) : null);
        },
      };
    });
  const unsupported = formats.filter((f) => !isNameValid(f, customName)).map((f) => t(`format.${f}`));

  const settings = (
    <div className="flex flex-col gap-3 pt-3">
      <ParamControls gen={gen} params={params} onChange={onParams} />
      {gen.localInputs && <LocalFields defs={gen.localInputs} values={inputs} onChange={setInputs} />}
      <CountField count={count} onCount={onCount} />
      {expanded && <BulkExport gen={gen} params={params} inputs={inputs} />}
      {formats.length > 0 && <NameField value={customName} placeholder={name} unsupported={unsupported} allInvalid={unsupported.length === formats.length} onChange={setCustomName} />}
      {reference && result.ok && result.terminal && (
        <div className="text-sm">
          <div className="text-muted">{t('card.terminal')}</div>
          <code dir="ltr" className="mt-1 block break-all rounded-md bg-surface-raised p-2 font-mono text-xs">
            {result.terminal}
          </code>
        </div>
      )}
      {reference && <DocsLinks docs={gen.docsUrl} className="text-sm text-accent-fg underline" />}
    </div>
  );

  return (
    <article
      ref={ref}
      tabIndex={-1}
      data-card-id={gen.id}
      className={cardFrame}
    >
      <header className="flex items-start justify-between gap-2">
        {handle}
        {heading === 'link' ? (
          <h2 className="min-w-0 flex-1 text-lg font-semibold">
            <a href={generatorHref(gen.id)} className="hover:text-accent-fg hover:underline" aria-label={t('action.openPage', { title })}>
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
          <button type="button" className={primaryButton} aria-label={t('action.copyCard', { title })} disabled={!result.ok} onClick={() => void copy(text)}>
            <CopyIcon /><span className="hidden sm:inline">{t('ui.copy')}</span>
          </button>
          {actions}
        </div>
      </header>

      {result.ok ? (
        <>
          <ul
            className="flex flex-col gap-2"
            // Browsers add a line break when a triple-click selects a whole block; a copied value must be exact.
            onCopy={(e) => {
              const raw = window.getSelection()?.toString() ?? '';
              const clean = raw.replace(/\r?\n$/, '');
              if (clean !== raw) {
                e.clipboardData.setData('text/plain', clean);
                e.preventDefault();
              }
            }}
          >
            {result.values.map((v, i) => (
              <li key={i} className="flex flex-col gap-1">
                {/* The format menu sits under the value, not beside it, so it never narrows the tiles. */}
                <div className="flex items-start gap-2">
                  <code dir="ltr" className={`flap-board min-w-0 flex-1 font-mono text-sm sm:text-base ${breakChars ? '' : 'break-all'}`}>
                    {/* The value once, as text, for screen readers and tests; hidden values never reach the DOM. */}
                    <span data-testid="value" className="sr-only select-none">
                      {masked ? t('card.valueHidden', { n: i + 1 }) : v}
                    </span>
                    <span data-testid="tiles" aria-hidden="true">
                      {masked ? <FlapText value={MASK} flipKey="mask" /> : <FlapText value={v} from={previous?.[i]} maxFlips={budgets[i] ?? 0} breaksAt={breakChars} flipKey={flipKey} />}
                    </span>
                  </code>
                  {count > 1 && (
                    <button type="button" className={iconButton} aria-label={t('action.copyValue', { n: i + 1 })} onClick={() => void copy(v)}>
                      <CopyIcon />
                    </button>
                  )}
                </div>
                {formats.length > 0 && (
                  <div className="self-end">
                    <CardMenu label={t('format.menuLabel', { n: i + 1 })} trigger={t('format.menu')} items={formatItems(v)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {azFile !== null && (
            <div role="alert" className="flex flex-col gap-2 rounded-md border border-warning p-3 text-sm">
              <p className="font-semibold text-warning">{t('format.az.title')}</p>
              <p>{t('format.az.warning')}</p>
              <p>{t('format.az.fileSteps')}</p>
              <code dir="ltr" className="block break-all rounded-md bg-surface-raised p-2 font-mono text-xs">
                {azFile}
              </code>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={textButton} onClick={() => void copy(azFile)}>
                  {t('format.az.copyFile')}
                </button>
                <button type="button" className={textButton} onClick={() => setAzFile(null)}>
                  {t('format.az.dismiss')}
                </button>
              </div>
            </div>
          )}
          <StrengthMeter bits={result.bits} />
          {gen.rules && <RuleChecklist rules={gen.rules(result.values, params, inputs)} />}
          {expanded && gen.wifiCard && result.values[0] !== undefined && (
            <Suspense fallback={null}>
              <WifiCard password={result.values[0]} masked={masked} />
            </Suspense>
          )}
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
        <div className="relative mt-auto border-t border-border pt-2">
          <details>
            <summary className="min-h-9 w-fit cursor-pointer py-1 text-sm text-muted hover:text-accent-fg">{t('card.settings')}</summary>
            {settings}
          </details>
          <button type="button" aria-expanded={guide} onClick={() => setGuide(!guide)}
            className="absolute end-0 top-2 min-h-9 text-sm font-semibold text-accent-fg hover:underline">
            {t('card.guide')} <span aria-hidden="true">{guide ? '−' : '+'}</span>
          </button>
          {guide && (
            <div className="mt-2 flex flex-col gap-2 rounded-md bg-surface-raised p-3 text-sm">
              <h3 className="font-semibold">{t('page.whenTitle')}</h3>
              <p>{t(`generator.${gen.id}.when`)}</p>
              {result.ok && result.terminal && (
                <>
                  <h3 className="font-semibold">{t('card.terminal')}</h3>
                  <code dir="ltr" className="break-all font-mono text-xs">{result.terminal}</code>
                </>
              )}
              <a href={generatorHref(gen.id)} className="text-accent-fg underline">{t('action.openPage', { title })}</a>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

/** Text a policy must keep out of the value. Deliberately not a form field the browser remembers. */
function LocalFields({ defs, values, onChange }: { defs: readonly LocalInputDef[]; values: LocalInputs; onChange(next: LocalInputs): void }) {
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-2 text-sm" aria-describedby={`${id}-hint`}>
      <legend className="mb-1 font-semibold">{t('input.title')}</legend>
      {defs.map((d) => (
        <div key={d.id} className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={`${id}-${d.id}`} className="text-muted">
            {t(d.labelKey)}
          </label>
          <input
            id={`${id}-${d.id}`}
            type="text"
            dir="auto"
            value={values[d.id] ?? ''}
            maxLength={64}
            autoComplete="off"
            spellCheck={false}
            data-local-input={d.id}
            className="min-h-9 w-48 rounded-md border border-border bg-surface-raised px-2 py-1 text-base"
            onChange={(e) => onChange({ ...values, [d.id]: e.target.value })}
          />
        </div>
      ))}
      <p id={`${id}-hint`} className="text-muted">
        {t('input.localHint')}
      </p>
    </fieldset>
  );
}

const RULE_MARK = { pass: '✓', fail: '✗', unchecked: '–' } as const;
const RULE_CLASS = { pass: 'text-success', fail: 'text-danger', unchecked: 'text-muted' } as const;

/** One row per policy rule, for every value shown. */
function RuleChecklist({ rules }: { rules: readonly RuleResult[] }) {
  const id = useId();
  return (
    <div className="text-sm">
      <p id={id} className="mb-1 font-semibold">
        {t('rule.title')}
      </p>
      <ul aria-labelledby={id} data-testid="rules" className="flex flex-col gap-1">
        {rules.map((r) => (
          <li key={r.key} data-rule={r.key} data-state={r.state} className="flex items-start gap-2">
            <span aria-hidden="true" className={`w-4 shrink-0 text-center font-mono ${RULE_CLASS[r.state]}`}>
              {RULE_MARK[r.state]}
            </span>
            <span className="min-w-0">
              {t(r.key, r.vars)}
              <span className={r.state === 'pass' ? 'sr-only' : `ms-1 ${RULE_CLASS[r.state]}`}>({t(`rule.state.${r.state}`)})</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NameField({ value, placeholder, unsupported, allInvalid, onChange }: { value: string; placeholder: string; unsupported: string[]; allInvalid: boolean; onChange(next: string): void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-muted">
          {t('format.name')}
        </label>
        <input
          id={id}
          type="text"
          dir="ltr"
          value={value}
          placeholder={placeholder}
          maxLength={NAME_MAX}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={allInvalid}
          aria-describedby={`${id}-hint`}
          className="min-h-9 w-48 rounded-md border border-border bg-surface-raised px-2 py-1 font-mono text-base aria-invalid:border-danger"
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
      <p id={`${id}-hint`} className="text-muted">
        {t('format.nameHint')}
        {unsupported.length > 0 && ` ${t('format.nameUnsupported', { formats: unsupported.join(', ') })}`}
      </p>
    </div>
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
