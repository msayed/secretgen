import { useEffect, useRef, useState } from 'react';
import { parseParams, serializeParams } from '../core/params';
import { t } from '../i18n';
import { addEntry } from '../lib/board';
import { usePrefs } from '../lib/prefs';
import { useKey } from '../lib/ui';
import { getGenerator } from '../registry';
import GeneratorCard, { COPY_EVENT } from './GeneratorCard';

/** The interactive part of /g/[id]. Settings live in the URL hash; generated values never do. */
export default function GeneratorPanel({ id }: { id: string }) {
  const gen = getGenerator(id);
  const { prefs, setBoard } = usePrefs();
  const [params, setParams] = useState(() => parseParams(gen.params, gen.defaults, window.location.hash));
  const [count, setCount] = useState(1);
  const [nonce, setNonce] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const qs = serializeParams(gen.params, params, gen.defaults);
    const url = `${window.location.pathname}${window.location.search}${qs ? `#${qs}` : ''}`;
    window.history.replaceState(null, '', url);
  }, [gen, params]);

  useKey('r', () => setNonce((n) => n + 1));
  useKey('c', () => root.current?.querySelector('[data-card-id]')?.dispatchEvent(new Event(COPY_EVENT)));

  const pinned = prefs.board.some((e) => e.id === id);

  return (
    <div ref={root} className="flex max-w-2xl flex-col gap-gutter">
      <GeneratorCard gen={gen} params={params} count={count} nonce={nonce} masked={prefs.masked} onParams={setParams} onCount={setCount} heading="none" expanded />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button
          type="button"
          disabled={pinned}
          className="inline-flex min-h-9 items-center rounded-md border border-border bg-surface-raised px-3 hover:border-accent disabled:opacity-60"
          onClick={() => setBoard(addEntry(prefs.board, id))}
        >
          {t('action.addToBoard')}
        </button>
        <p className="text-muted">{t('page.shareHint')}</p>
      </div>
    </div>
  );
}
