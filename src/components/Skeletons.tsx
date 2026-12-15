// Server-rendered stand-ins for the client-only islands, so the page does not shift when they render (CLS).
// Same markup and classes as the hydrated UI, inert and hidden from assistive technology, and never a value:
// value tiles are blank. Nothing here has data-card-id or a data-testid, so tests and keyboard shortcuts only
// ever find the real UI.
import type { ReactNode } from 'react';
import { FORMAT_IDS, secretName } from '../core/formats';
import type { ParamDef, Params } from '../core/generator';
import { strengthLevel, meterPercent } from '../core/strength';
import type { StrengthLevel } from '../core/strength';
import { formatBits, t } from '../i18n';
import type { Lang } from '../i18n';
import { defaultBoard } from '../lib/board';
import { getGenerator } from '../registry';
import type { AnyGenerator } from '../registry';
import { boardGrid, cardFrame, iconButton, primaryButton, textButton, toolbarControl, toolbarLinks, toolbarRow, toolbarSearch } from './buttons';
import FlapText from './FlapText';
import { CopyIcon, GitHubIcon, GripIcon, MoreIcon, RefreshIcon } from './icons';

const control = toolbarControl;
const field = 'rounded-md border border-border bg-surface-raised px-2 py-1 min-h-9 text-base text-fg';
const FILL: Record<StrengthLevel, string> = {
  veryWeak: 'text-strength-1',
  weak: 'text-strength-2',
  fair: 'text-strength-3',
  strong: 'text-strength-4',
  veryStrong: 'text-strength-5',
};

/** The wrapper every skeleton sits in: out of the tab order and the accessibility tree until the island replaces it. */
function Inert({ className, children }: { className: string; children: ReactNode }) {
  return (
    <div className={className} aria-hidden="true" inert>
      {children}
    </div>
  );
}

export function ToolbarSkeleton({ lang }: { lang: Lang }) {
  const other: Lang = lang === 'ar' ? 'en' : 'ar';
  return (
    <Inert className={toolbarRow}>
      <div className={toolbarSearch}>
        <input type="search" disabled placeholder={`${t('search.placeholder', {}, lang)}  /`} className="min-h-9 w-full rounded-md border border-border bg-surface px-3 text-base placeholder:text-muted" />
      </div>
      <span className={control}>{t('mask.toggle', {}, lang)}</span>
      <div className="relative">
        <span className={control}>{t('appearance.title', {}, lang)}</span>
      </div>
      <div className={toolbarLinks}>
        <span className={control}><GitHubIcon /></span>
        <span lang={other} className={control}>
          {t('lang.switchTo', {}, lang)}
        </span>
      </div>
    </Inert>
  );
}

/**
 * Blank tiles in the shape of a value. One value is drawn at build time only for its length and line-break
 * positions; its characters are replaced by spaces before anything is rendered.
 */
function blankValue(gen: AnyGenerator, params: Params): { text: string; breaks: string | undefined } {
  const breaks = gen.breaksAt?.(params) || undefined;
  const shape = [...gen.generate(params)].map((c) => (breaks?.includes(c) ? c : ' ')).join('');
  return { text: shape, breaks };
}

function Meter({ bits, lang }: { bits: number; lang: Lang }) {
  const level = strengthLevel(bits);
  return (
    <div className="flex items-center gap-3 text-sm">
      <div className="h-2 flex-1 overflow-hidden rounded-sm bg-surface-raised">
        <svg viewBox="0 0 100 1" preserveAspectRatio="none" className={`block h-full w-full rtl:-scale-x-100 ${FILL[level]}`}>
          <rect width={meterPercent(bits)} height="1" fill="currentColor" />
        </svg>
      </div>
      <span className="whitespace-nowrap text-muted">
        <span className="text-fg">{t(`strength.${level}`, {}, lang)}</span> · {t('card.entropy', { bits: formatBits(bits, lang) }, lang)}
      </span>
    </div>
  );
}

function Checklist({ gen, params, lang }: { gen: AnyGenerator; params: Params; lang: Lang }) {
  // Rule rows depend on the settings, not on the value; the build-time draw only gives the list its rows.
  const rules = gen.rules?.([gen.generate(params)], params) ?? [];
  return (
    <div className="text-sm">
      <p className="mb-1 font-semibold">{t('rule.title', {}, lang)}</p>
      <ul className="flex flex-col gap-1">
        {rules.map((r) => (
          <li key={r.key} className="flex items-start gap-2">
            <span className="w-4 shrink-0 text-center font-mono text-muted">–</span>
            <span className="min-w-0">
              {t(r.key, r.vars, lang)}
              <span className={r.state === 'pass' ? 'sr-only' : 'ms-1 text-muted'}>({t(`rule.state.${r.state}`, {}, lang)})</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ParamRow({ def, value, lang }: { def: ParamDef; value: Params[string]; lang: Lang }) {
  const label = t(def.labelKey, {}, lang);
  if (def.kind === 'boolean') {
    return (
      <label className="flex min-h-9 items-center gap-2 text-sm">
        <input type="checkbox" disabled className="size-5 accent-accent-fg" defaultChecked={value === true} />
        {label}
      </label>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="text-muted">{label}</span>
      {def.kind === 'number' && <input type="number" disabled defaultValue={Number(value)} className={`${field} w-24`} />}
      {def.kind === 'text' && <input type="text" disabled defaultValue={String(value)} className={`${field} w-36 font-mono`} />}
      {def.kind === 'select' && (
        <select disabled className={field} defaultValue={String(value)}>
          {def.options.map((o) => (
            <option key={String(o)} value={String(o)}>
              {t(`${def.optionKeyPrefix}.${o}`, {}, lang)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/** Settings shown open, as on a generator page. */
function Settings({ gen, params, lang }: { gen: AnyGenerator; params: Params; lang: Lang }) {
  const names = Object.keys(gen.params);
  const formats = gen.formats ?? FORMAT_IDS;
  return (
    <div className="flex flex-col gap-3 pt-3">
      {names.length > 0 && (
        <div className="flex flex-col gap-2">
          {names.map((name) => {
            const def = gen.params[name];
            const value = params[name];
            return def === undefined || value === undefined ? null : <ParamRow key={name} def={def} value={value} lang={lang} />;
          })}
        </div>
      )}
      {gen.localInputs && (
        <fieldset className="flex flex-col gap-2 text-sm">
          <legend className="mb-1 font-semibold">{t('input.title', {}, lang)}</legend>
          {gen.localInputs.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-muted">{t(d.labelKey, {}, lang)}</span>
              <input type="text" disabled className="min-h-9 w-48 rounded-md border border-border bg-surface-raised px-2 py-1 text-base" />
            </div>
          ))}
          <p className="text-muted">{t('input.localHint', {}, lang)}</p>
        </fieldset>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-muted">{t('card.count', {}, lang)}</span>
        <input type="number" disabled defaultValue={1} className="min-h-9 w-24 rounded-md border border-border bg-surface-raised px-2 py-1 text-base" />
      </div>
      <details className="border-t border-border pt-2 text-sm">
        <summary className="min-h-9 cursor-pointer py-1 text-muted">{t('bulk.title', {}, lang)}</summary>
      </details>
      {formats.length > 0 && (
        <div className="flex flex-col gap-1 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted">{t('format.name', {}, lang)}</span>
            <input type="text" disabled dir="ltr" placeholder={secretName(gen.id)} className="min-h-9 w-48 rounded-md border border-border bg-surface-raised px-2 py-1 font-mono text-base" />
          </div>
          <p className="text-muted">{t('format.nameHint', {}, lang)}</p>
        </div>
      )}
    </div>
  );
}

/** A generator card: board card (title, handle, menu, settings closed) or the generator page's open card. */
function CardSkeleton({ gen, lang, board }: { gen: AnyGenerator; lang: Lang; board: boolean }) {
  const params = gen.defaults;
  const value = blankValue(gen, params);
  const formats = gen.formats ?? FORMAT_IDS;
  return (
    <article className={cardFrame}>
      <header className="flex items-start justify-between gap-2">
        {board && (
          <span className="-ms-1 mt-1 inline-flex text-muted">
            <GripIcon />
          </span>
        )}
        {board ? <h2 className="min-w-0 flex-1 text-lg font-semibold">{t(gen.titleKey, {}, lang)}</h2> : <span className="flex-1" />}
        <div className="flex shrink-0 items-center gap-1">
          <span className={iconButton}>
            <RefreshIcon />
          </span>
          <span className={primaryButton}>
            <CopyIcon /><span className="hidden sm:inline">{t('ui.copy', {}, lang)}</span>
          </span>
          {board && (
            <div className="relative">
              <span className={iconButton}>
                <MoreIcon />
              </span>
            </div>
          )}
        </div>
      </header>
      <ul className="flex flex-col gap-2">
        <li className="flex flex-col gap-1">
          <div className="flex items-start gap-2">
            <code dir="ltr" className={`flap-board min-w-0 flex-1 font-mono text-sm sm:text-base ${value.breaks ? '' : 'break-all'}`}>
              <span>
                <FlapText value={value.text} breaksAt={value.breaks} flipKey="skeleton" />
              </span>
            </code>
          </div>
          {formats.length > 0 && (
            <div className="self-end">
              <div className="relative">
                <span className={textButton}>{t('format.menu', {}, lang)}</span>
              </div>
            </div>
          )}
        </li>
      </ul>
      <Meter bits={gen.entropyBits(params)} lang={lang} />
      {gen.rules && <Checklist gen={gen} params={params} lang={lang} />}
      {gen.noteKey && <p className="text-sm text-muted">{t(gen.noteKey, {}, lang)}</p>}
      {board ? (
        <details className="mt-auto border-t border-border pt-2">
          <summary className="min-h-9 cursor-pointer py-1 text-sm text-muted">{t('card.settings', {}, lang)}</summary>
        </details>
      ) : (
        <Settings gen={gen} params={params} lang={lang} />
      )}
    </article>
  );
}

/** The default board, as a first visit shows it. */
export function BoardSkeleton({ lang }: { lang: Lang }) {
  return (
    <Inert className="flex flex-col gap-gutter">
      <div className="flex flex-wrap items-center gap-2 max-sm:[&>span]:flex-1 max-sm:[&>span]:basis-2/5">
        <span className={primaryButton}>+ {t('action.addGenerator', {}, lang)}</span>
        {['action.regenerateAll', 'action.copyAll', 'tools.title'].map((key) => (
          <span key={key} className={textButton}>
            {t(key, {}, lang)}
          </span>
        ))}
        <div className="ms-auto flex flex-wrap items-center justify-between gap-2 max-sm:basis-full">
          <span className="flex items-center gap-2 text-sm text-muted">
            {t('preset.title', {}, lang)}<span className={textButton}>{t('preset.personal', {}, lang)}</span>
          </span>
          <span className="px-1 text-sm text-muted">{t('action.resetBoard', {}, lang)}</span>
        </div>
      </div>
      <div className={boardGrid}>
        {defaultBoard().map((entry) => (
          <div key={entry.id}>
            <CardSkeleton gen={getGenerator(entry.id)} lang={lang} board />
          </div>
        ))}
      </div>
    </Inert>
  );
}

/** A generator page with its default settings. */
export function PanelSkeleton({ id, lang }: { id: string; lang: Lang }) {
  const gen = getGenerator(id);
  const terminal = gen.terminal?.(gen.defaults) ?? null;
  const docs = gen.docsUrl === undefined ? [] : typeof gen.docsUrl === 'string' ? [t('card.docs', {}, lang)] : gen.docsUrl.map((l) => t(l.labelKey, {}, lang));
  return (
    <Inert className="grid gap-gutter lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="flex flex-col gap-gutter">
        <CardSkeleton gen={gen} lang={lang} board={false} />
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className={textButton}>{t('action.addToBoard', {}, lang)}</span>
          <p className="text-muted">{t('page.shareHint', {}, lang)}</p>
        </div>
      </div>
      <aside className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-pad">
        <section>
          <h2 className="mb-1 text-lg font-semibold">{t('page.whenTitle', {}, lang)}</h2>
          <p className="text-muted">{t(`generator.${id}.when`, {}, lang)}</p>
        </section>
        {terminal && (
          <section>
            <h2 className="mb-1 text-base font-semibold">{t('card.terminal', {}, lang)}</h2>
            <code dir="ltr" className="block break-all rounded-md bg-surface-raised p-2 font-mono text-xs">
              {terminal}
            </code>
          </section>
        )}
        {docs.map((label) => (
          <span key={label} className="text-accent-fg underline">
            {label}
          </span>
        ))}
      </aside>
    </Inert>
  );
}
