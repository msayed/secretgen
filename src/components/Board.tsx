import { useRef, useState } from 'react';
import { t } from '../i18n';
import { addEntry, defaultBoard, moveEntry, removeEntry, updateEntry } from '../lib/board';
import { usePrefs } from '../lib/prefs';
import { useCopy, useKey } from '../lib/ui';
import { generators, getGenerator } from '../registry';
import CardMenu from './CardMenu';
import GeneratorCard, { COLLECT_EVENT, COPY_EVENT } from './GeneratorCard';
import type { CollectDetail } from './GeneratorCard';
import { GripIcon } from './icons';
import { textButton } from './buttons';

const button = textButton;
const DRAG_TYPE = 'application/x-secretgen-card';

export default function Board() {
  const { prefs, setBoard } = usePrefs();
  const [nonce, setNonce] = useState(0);
  const [adding, setAdding] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const { status, copy, message } = useCopy();
  const root = useRef<HTMLDivElement>(null);
  const board = prefs.board;

  const regenerateAll = (): void => setNonce((n) => n + 1);

  const copyFocusedCard = (): void => {
    const card = document.activeElement instanceof Element ? document.activeElement.closest('[data-card-id]') : null;
    card?.dispatchEvent(new Event(COPY_EVENT));
  };

  const copyAll = (): void => {
    const detail: CollectDetail = { parts: [] };
    root.current?.querySelectorAll('[data-card-id]').forEach((card) => card.dispatchEvent(new CustomEvent(COLLECT_EVENT, { detail })));
    void copy(detail.parts.join('\n'));
  };

  useKey('r', regenerateAll);
  useKey('c', copyFocusedCard);

  const available = generators.filter((g) => !board.some((e) => e.id === g.id));

  return (
    <div ref={root} className="flex flex-col gap-gutter">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button} onClick={regenerateAll}>
          {t('action.regenerateAll')}
        </button>
        <button type="button" className={button} onClick={copyAll} disabled={board.length === 0}>
          {t('action.copyAll')}
        </button>
        <button type="button" className={button} aria-expanded={adding} aria-controls="add-panel" onClick={() => setAdding((v) => !v)}>
          {t('action.addGenerator')}
        </button>
        <button type="button" className={button} onClick={() => setBoard(defaultBoard())}>
          {t('action.resetBoard')}
        </button>
        <span role="status" aria-live="polite" className={`text-sm ${status === 'failed' ? 'text-danger' : 'text-success'}`}>
          {message}
        </span>
      </div>

      {adding && (
        <section id="add-panel" aria-labelledby="add-title" className="rounded-lg border border-border bg-surface p-pad">
          <h2 id="add-title" className="mb-2 text-lg font-semibold">
            {t('board.addTitle')}
          </h2>
          {available.length === 0 ? (
            <p className="text-sm text-muted">{t('board.allPinned')}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {available.map((g) => (
                <li key={g.id}>
                  <button type="button" className={button} onClick={() => setBoard(addEntry(board, g.id))}>
                    {t(g.titleKey)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {board.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-pad text-muted">{t('board.empty')}</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] items-start gap-gutter">
          {board.map((entry, i) => {
            const gen = getGenerator(entry.id);
            const title = t(gen.titleKey);
            return (
              <div
                key={entry.id}
                className={overId === entry.id && dragId !== entry.id ? 'rounded-lg outline-2 outline-dashed outline-accent-fg' : undefined}
                onDragOver={(e) => {
                  if (dragId && e.dataTransfer.types.includes(DRAG_TYPE)) {
                    e.preventDefault();
                    setOverId(entry.id);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = board.findIndex((x) => x.id === dragId);
                  if (from >= 0) setBoard(moveEntry(board, dragId ?? '', i - from));
                  setDragId(null);
                  setOverId(null);
                }}
              >
                <GeneratorCard
                  gen={gen}
                  params={entry.params}
                  count={entry.count}
                  nonce={nonce}
                  masked={prefs.masked}
                  onParams={(params) => setBoard(updateEntry(board, entry.id, { params }))}
                  onCount={(count) => setBoard(updateEntry(board, entry.id, { count }))}
                  handle={
                    // Pointer-only: keyboard and touch users reorder with the menu.
                    <span
                      aria-hidden="true"
                      draggable
                      title={t('action.dragHandle')}
                      data-testid="drag-handle"
                      className="-ms-1 mt-1 inline-flex cursor-grab touch-none text-muted active:cursor-grabbing"
                      onDragStart={(e) => {
                        e.dataTransfer.setData(DRAG_TYPE, entry.id);
                        e.dataTransfer.effectAllowed = 'move';
                        const el = e.currentTarget.closest('[data-card-id]');
                        if (el) e.dataTransfer.setDragImage(el, 16, 16);
                        setDragId(entry.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOverId(null);
                      }}
                    >
                      <GripIcon />
                    </span>
                  }
                  actions={
                    <CardMenu
                      label={t('action.more', { title })}
                      items={[
                        { label: t('action.moveUp'), disabled: i === 0, onSelect: () => setBoard(moveEntry(board, entry.id, -1)) },
                        { label: t('action.moveDown'), disabled: i === board.length - 1, onSelect: () => setBoard(moveEntry(board, entry.id, 1)) },
                        { label: t('action.removeFromBoard'), onSelect: () => setBoard(removeEntry(board, entry.id)) },
                      ]}
                    />
                  }
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
