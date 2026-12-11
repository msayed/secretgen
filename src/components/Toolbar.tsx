import { useEffect, useId, useRef, useState } from 'react';
import { currentLang, langPrefix, t } from '../i18n';
import type { Lang } from '../i18n';
import { searchGenerators } from '../lib/search';
import { ACCENTS, THEMES, usePrefs } from '../lib/prefs';
import { useTheme } from '../lib/theme';
import { BASE, generatorHref, isTypingTarget } from '../lib/ui';
import { generators } from '../registry';

/** Header controls: search, screen-share mode, appearance and language. */
export default function Toolbar() {
  const { prefs } = usePrefs();
  useTheme(prefs.theme, prefs.accent);
  return (
    <div className="flex basis-full flex-wrap items-center justify-end gap-3 sm:basis-0 sm:flex-1 sm:flex-nowrap">
      <Search />
      <MaskToggle />
      <AppearanceMenu />
      <LanguageLink />
    </div>
  );
}

const control =
  'inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-md border border-border px-3 text-sm hover:border-accent-fg';

function MaskToggle() {
  const { prefs, setMasked } = usePrefs();
  return (
    <button
      type="button"
      aria-pressed={prefs.masked}
      title={t('mask.hint')}
      onClick={() => setMasked(!prefs.masked)}
      className={`${control} aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent`}
    >
      {t('mask.toggle')}
    </button>
  );
}

/** Links to the same page in the other language, keeping the settings in the hash. */
function LanguageLink() {
  const lang = currentLang();
  const other: Lang = lang === 'ar' ? 'en' : 'ar';
  const target = (): string => {
    const path = window.location.pathname;
    const arRoot = `${BASE}/ar`;
    const inAr = path === arRoot || path.startsWith(`${arRoot}/`);
    const rest = inAr ? path.slice(arRoot.length) : path.slice(BASE.length);
    return `${BASE}${langPrefix(other)}${rest.startsWith('/') ? rest : `/${rest}`}${window.location.search}${window.location.hash}`;
  };
  return (
    <a
      href={`${BASE}${langPrefix(other)}/`}
      lang={other}
      hrefLang={other}
      className={control}
      onClick={(e) => {
        e.preventDefault();
        window.location.assign(target());
      }}
    >
      {t('lang.switchTo')}
    </a>
  );
}

function AppearanceMenu() {
  const { prefs, setTheme, setAccent } = usePrefs();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent): void => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
          root.current?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.focus();
        }
      }}
    >
      <button type="button" className={control} aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen((v) => !v)}>
        {t('appearance.title')}
      </button>
      {open && (
        <div id={panelId} className="absolute end-0 top-full z-20 mt-1 flex w-64 flex-col gap-4 rounded-lg border border-border bg-surface-raised p-pad shadow-lg">
          <Choice legend={t('appearance.theme')} name="theme" value={prefs.theme} options={THEMES} prefix="theme" onPick={setTheme} />
          <Choice legend={t('appearance.accent')} name="accent" value={prefs.accent} options={ACCENTS} prefix="accent" onPick={setAccent} />
        </div>
      )}
    </div>
  );
}

function Choice<T extends string>({ legend, name, value, options, prefix, onPick }: { legend: string; name: string; value: T; options: readonly T[]; prefix: string; onPick(v: T): void }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-sm text-muted">{legend}</legend>
      {options.map((o) => (
        <label key={o} className="flex min-h-9 items-center gap-2 text-sm">
          <input type="radio" name={name} className="size-4 accent-accent-fg" checked={value === o} onChange={() => onPick(o)} />
          {t(`${prefix}.${o}`)}
        </label>
      ))}
    </fieldset>
  );
}

function Search() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const results = searchGenerators(query, generators, (k) => t(k));
  const showList = open && query.trim() !== '';

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const mod = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k';
      const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isTypingTarget(e.target);
      if (mod || slash) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const go = (id: string | undefined): void => {
    if (id) window.location.assign(generatorHref(id));
  };

  return (
    <div className="relative min-w-40 flex-1 sm:max-w-xs">
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label={t('search.label')}
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${listId}-${results[active].id}` : undefined}
        placeholder={`${t('search.placeholder')}  /`}
        autoComplete="off"
        spellCheck={false}
        value={query}
        className="min-h-9 w-full rounded-md border border-border bg-surface px-3 text-base placeholder:text-muted"
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((i) => Math.min(results.length - 1, i + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(0, i - 1));
          } else if (e.key === 'Enter') {
            go(results[active]?.id);
          } else if (e.key === 'Escape') {
            setQuery('');
            setOpen(false);
            e.currentTarget.blur();
          }
        }}
      />
      <div id={listId} role="listbox" aria-label={t('search.label')} hidden={!showList} className="absolute inset-x-0 top-full z-10 mt-1 max-h-80 overflow-auto rounded-md border border-border bg-surface-raised shadow-lg">
        {showList &&
          results.map((g, i) => (
            <a
              key={g.id}
              id={`${listId}-${g.id}`}
              role="option"
              aria-selected={i === active}
              href={generatorHref(g.id)}
              className={`block px-3 py-2 text-sm ${i === active ? 'bg-accent text-on-accent' : 'hover:bg-surface'}`}
              onMouseDown={(e) => e.preventDefault()}
            >
              {t(g.titleKey)}
            </a>
          ))}
      </div>
      <div role="status" aria-live="polite" className="sr-only">
        {showList ? (results.length > 0 ? t('search.count', { count: results.length }) : t('search.noResults', { query })) : ''}
      </div>
      {showList && results.length === 0 && (
        <p className="absolute inset-x-0 top-full z-10 mt-1 rounded-md border border-border bg-surface-raised px-3 py-2 text-sm text-muted">{t('search.noResults', { query })}</p>
      )}
    </div>
  );
}
