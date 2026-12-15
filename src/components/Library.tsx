import { useState } from 'react';
import { t } from '../i18n';
import { addEntry } from '../lib/board';
import { usePrefs } from '../lib/prefs';
import { searchGenerators } from '../lib/search';
import { generators } from '../registry';
import { textButton } from './buttons';

const categories = ['all', 'favorites', ...new Set(generators.map((gen) => gen.category))];

export default function Library() {
  const { prefs, toggleFavorite, setBoard } = usePrefs();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const matches = searchGenerators(query, generators, t).filter((gen) =>
    filter === 'all' || (filter === 'favorites' ? prefs.favorites.includes(gen.id) : gen.category === filter),
  );

  return (
    <section id="add-panel" aria-labelledby="add-title" className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-pad">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="add-title" className="text-lg font-bold">{t('board.addTitle')}</h2>
        <input type="search" className="min-h-10 w-full rounded-md border border-border bg-bg px-3 sm:w-72"
          aria-label={t('library.search')} placeholder={t('library.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        {categories.map((name) => (
          <button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)}
            className={textButton + ' aria-pressed:border-accent-fg aria-pressed:text-accent-fg'}>
            {t('category.' + name)}
          </button>
        ))}
      </div>
      <p role="status" className="text-sm text-muted">
        {filter === 'favorites' && !prefs.favorites.length ? t('library.empty') :
          matches.length ? t('search.count', { count: matches.length }) : t('search.noResults', { query })}
      </p>
      <ul className="grid max-h-[45dvh] grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-2 overflow-y-auto p-1">
        {matches.map((gen) => {
          const title = t(gen.titleKey);
          const pinned = prefs.board.some((entry) => entry.id === gen.id);
          const favorite = prefs.favorites.includes(gen.id);
          return (
            <li key={gen.id} className="flex items-center rounded-lg border border-border bg-surface-raised hover:border-accent-fg">
              <button type="button" className="flex min-h-12 flex-1 items-center gap-2 p-2 text-start text-sm disabled:text-muted"
                disabled={pinned} aria-label={title} aria-description={pinned ? t('status.onBoard') : undefined}
                onClick={() => setBoard(addEntry(prefs.board, gen.id))}>
                <span aria-hidden="true" className="text-lg text-accent-fg">{pinned ? '✓' : '+'}</span>{title}
              </button>
              <button type="button" aria-pressed={favorite} aria-label={t('library.favorite', { title })}
                title={t('library.favorite', { title })} onClick={() => toggleFavorite(gen.id)}
                className="size-11 shrink-0 text-xl text-muted hover:text-accent-fg aria-pressed:text-accent-fg">
                {favorite ? '★' : '☆'}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
