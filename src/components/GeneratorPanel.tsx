import { useEffect, useRef, useState } from 'react';
import { sanitizeName } from '../core/formats';
import { parseParams, serializeParams } from '../core/params';
import { t } from '../i18n';
import { addEntry } from '../lib/board';
import { usePrefs } from '../lib/prefs';
import { useKey } from '../lib/ui';
import { textButton } from './buttons';
import { getGenerator } from '../registry';
import GeneratorCard, { COPY_EVENT } from './GeneratorCard';

/** The interactive part of /g/[id]. Settings live in the URL hash; generated values never do. */
export default function GeneratorPanel({ id }: { id: string }) {
  const gen = getGenerator(id);
  const { prefs, setBoard } = usePrefs();
  const [params, setParams] = useState(() => parseParams(gen.params, gen.defaults, window.location.hash));
  const [name, setName] = useState(() => sanitizeName(new URLSearchParams(window.location.hash.replace(/^#/, '')).get('name')));
  const [count, setCount] = useState(1);
  const [nonce, setNonce] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Settings only, never a value: the generator's parameters and the name used by Copy as….
    const search = new URLSearchParams(serializeParams(gen.params, params, gen.defaults));
    if (name) search.set('name', name);
    const qs = search.toString();
    const url = `${window.location.pathname}${window.location.search}${qs ? `#${qs}` : ''}`;
    window.history.replaceState(null, '', url);
  }, [gen, params, name]);

  useKey('r', () => setNonce((n) => n + 1));
  useKey('c', () => root.current?.querySelector('[data-card-id]')?.dispatchEvent(new Event(COPY_EVENT)));

  const pinned = prefs.board.some((e) => e.id === id);
  const terminal = (() => {
    try {
      return gen.terminal?.(params) ?? null;
    } catch {
      return null;
    }
  })();

  return (
    <div ref={root} className="grid gap-gutter lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="flex flex-col gap-gutter">
        <GeneratorCard gen={gen} params={params} count={count} nonce={nonce} masked={prefs.masked} onParams={setParams} onCount={setCount} name={name} onName={setName} heading="none" expanded reference={false} />
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {pinned ? (
            <span className="inline-flex min-h-9 items-center text-success">{t('status.onBoard')}</span>
          ) : (
            <button type="button" className={textButton} onClick={() => setBoard(addEntry(prefs.board, id))}>
              {t('action.addToBoard')}
            </button>
          )}
          <p className="text-muted">{t('page.shareHint')}</p>
        </div>
      </div>

      <aside className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-pad">
        <section aria-labelledby="when-title">
          <h2 id="when-title" className="mb-1 text-lg font-semibold">
            {t('page.whenTitle')}
          </h2>
          <p className="text-muted">{t(`generator.${id}.when`)}</p>
        </section>
        {terminal && (
          <section aria-labelledby="terminal-title">
            <h2 id="terminal-title" className="mb-1 text-base font-semibold">
              {t('card.terminal')}
            </h2>
            <code dir="ltr" className="block break-all rounded-md bg-surface-raised p-2 font-mono text-xs">
              {terminal}
            </code>
          </section>
        )}
        {gen.docsUrl && (
          <a href={gen.docsUrl} target="_blank" rel="noopener noreferrer" className="text-accent-fg underline">
            {t('card.docs')}
          </a>
        )}
      </aside>
    </div>
  );
}
