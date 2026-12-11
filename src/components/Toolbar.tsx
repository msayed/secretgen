import { useEffect, useId, useRef, useState } from 'react';
import { t } from '../i18n';
import { searchGenerators } from '../lib/search';
import { generatorHref } from '../lib/ui';
import { isTypingTarget } from '../lib/ui';
import { usePrefs } from '../lib/prefs';
import { generators } from '../registry';

/** Header controls: generator search and screen-share mode. */
export default function Toolbar() {
  return (
    <div className="flex basis-full flex-wrap items-center justify-end gap-3 sm:basis-0 sm:flex-1 sm:flex-nowrap">
      <Search />
      <MaskToggle />
    </div>
  );
}

function MaskToggle() {
  const { prefs, setMasked } = usePrefs();
  return (
    <button
      type="button"
      aria-pressed={prefs.masked}
      title={t('mask.hint')}
      onClick={() => setMasked(!prefs.masked)}
      className="inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-md border border-border px-3 text-sm hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent"
    >
      {t('mask.toggle')}
    </button>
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
