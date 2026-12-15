import { useEffect, useId, useRef, useState } from 'react';
import { currentLang, langPrefix, t } from '../i18n';
import type { Lang } from '../i18n';
import { searchGenerators } from '../lib/search';
import { ACCENTS, THEMES, usePrefs } from '../lib/prefs';
import { useTheme } from '../lib/theme';
import { BASE, generatorHref, isTypingTarget } from '../lib/ui';
import { generators } from '../registry';
import { toolbarControl, toolbarLinks, toolbarRow, toolbarSearch } from './buttons';
import { CloseIcon, GitHubIcon } from './icons';

/** Header controls: search, screen-share mode, appearance and language. */
export default function Toolbar() {
  const { prefs } = usePrefs();
  useTheme(prefs.theme, prefs.accent);
  return (
    <div className={toolbarRow}>
      <Search />
      <MaskToggle />
      <AppearanceMenu />
      <div className={toolbarLinks}>
        <a
          href="https://github.com/msayed/secretgen"
          target="_blank"
          rel="noopener noreferrer"
          className={toolbarControl}
          aria-label={t('nav.github')}
          title={t('nav.github')}
        >
          <GitHubIcon />
        </a>
        <LanguageLink />
      </div>
    </div>
  );
}

const control = toolbarControl;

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
  const { prefs, setTheme, setAccent, resetAppearance } = usePrefs();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const close = () => {
    setOpen(false);
    root.current?.querySelector<HTMLButtonElement>('button[aria-expanded]')?.focus();
  };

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
          close();
        }
      }}
    >
      <button type="button" className={control} aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen((v) => !v)}>
        {t('appearance.title')}
      </button>
      {open && (
        <div id={panelId} className="fixed inset-x-0 bottom-0 z-40 flex max-h-[90dvh] flex-col gap-4 overflow-y-auto rounded-t-2xl border border-border bg-surface p-pad shadow-2xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-full sm:bottom-auto sm:mt-2 sm:max-h-[calc(100dvh-9rem)] sm:w-96 sm:rounded-xl">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">{t('appearance.title')}</h2>
            <button type="button" className="grid size-9 place-items-center rounded-md hover:bg-surface-raised" aria-label={t('ui.close')} onClick={close}><CloseIcon /></button>
          </div>
          <Choice legend={t('appearance.theme')} name="theme" value={prefs.theme} options={THEMES} prefix="theme" onPick={setTheme} />
          <Choice legend={t('appearance.accent')} name="accent" value={prefs.accent} options={ACCENTS} prefix="accent" onPick={setAccent} />
          <button type="button" onClick={resetAppearance} className="min-h-10 border-t border-border pt-2 text-start text-sm hover:text-accent-fg">
            <span aria-hidden="true">↺</span> {t('appearance.restore')}
          </button>
        </div>
      )}
    </div>
  );
}

function Choice<T extends string>({ legend, name, value, options, prefix, onPick }: { legend: string; name: string; value: T; options: readonly T[]; prefix: string; onPick(v: T): void }) {
  return (
    <fieldset>
      <legend className={name === 'theme' ? 'sr-only' : 'mb-2 font-semibold'}>{legend}</legend>
      {name === 'accent' && <p className="mb-3 text-sm text-muted">{t('appearance.saved')}</p>}
      <div className={name === 'theme' ? 'grid grid-cols-3 gap-1' : 'grid grid-cols-2 gap-2'}>
        {options.map((o) => (
          <label key={o} className={name === 'theme' ? 'relative mode-option' : 'relative palette-option'}>
            <input type="radio" name={name} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" checked={value === o} onChange={() => onPick(o)} />
            {name === 'accent' && <span aria-hidden="true" className="palette-strip" data-swatch={o} />}
            <span className="flex items-center justify-between gap-1">
              {t(`${prefix}.${o}`)}
              {name === 'accent' && value === o && <span aria-hidden="true" className="text-accent-fg">✓</span>}
            </span>
          </label>
        ))}
      </div>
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
    <div className={toolbarSearch}>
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
      <div id={listId} role="listbox" aria-label={t('search.label')} hidden={!showList} className="absolute inset-x-0 top-full z-10 mt-1 max-h-80 overflow-auto rounded-md border border-border bg-surface-raised">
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
