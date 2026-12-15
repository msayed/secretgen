import { useRef, useState } from 'react';
import { t } from '../i18n';
import { moveEntry, removeEntry, updateEntry } from '../lib/board';
import { initialBoard, presetNames, usePrefs } from '../lib/prefs';
import { useCopy, useKey } from '../lib/ui';
import Library from './Library';
import Tools from './Tools';
import { getGenerator } from '../registry';
import CardMenu from './CardMenu';
import GeneratorCard, { COLLECT_EVENT, COPY_EVENT } from './GeneratorCard';
import type { CollectDetail } from './GeneratorCard';
import { GripIcon } from './icons';
import { boardGrid, primaryButton, textButton } from './buttons';

const button = textButton;
const DRAG_TYPE = 'application/x-secretgen-card';

export default function Board() {
  const { prefs, setBoard, switchPreset } = usePrefs();
  const [nonce, setNonce] = useState(0);
  const [panel, setPanel] = useState<'library' | 'tools' | null>(null);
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

  return (
    <div ref={root} className="flex flex-col gap-gutter">
      <div className="flex flex-wrap items-center gap-2 max-sm:[&>button]:flex-1 max-sm:[&>button]:basis-2/5">
        <button type="button" className={primaryButton} aria-expanded={panel === 'library'} aria-controls={panel === 'library' ? 'add-panel' : undefined}
          onClick={() => setPanel(panel === 'library' ? null : 'library')}>
          <span aria-hidden="true">+</span>{t('action.addGenerator')}
        </button>
        <button type="button" className={button} onClick={regenerateAll}>
          {t('action.regenerateAll')}
        </button>
        <button type="button" className={button} onClick={copyAll} disabled={board.length === 0}>
          {t('action.copyAll')}
        </button>
        <button type="button" className={button} aria-expanded={panel === 'tools'} onClick={() => setPanel(panel === 'tools' ? null : 'tools')}>
          {t('tools.title')}
        </button>
        <div className="ms-auto flex flex-wrap items-center justify-between gap-2 max-sm:basis-full">
          <label className="flex items-center gap-2 text-sm text-muted">
            {t('preset.title')}
            <select className={button + ' text-fg'} value={prefs.preset} onChange={(e) => {
              const name = presetNames.find((item) => item === e.target.value);
              if (name) switchPreset(name);
            }}>
              {presetNames.map((name) => <option key={name} value={name}>{t('preset.' + name)}</option>)}
            </select>
          </label>
          <button type="button" className="min-h-9 px-1 text-sm text-muted hover:text-danger" onClick={() => {
            if (window.confirm(t('preset.reset'))) setBoard(initialBoard(prefs.preset));
          }}>{t('action.resetBoard')}</button>
        </div>
        <span role="status" aria-live="polite" className={`empty:hidden text-sm ${status === 'failed' ? 'text-danger' : 'text-success'}`}>
          {message}
        </span>
      </div>

      {panel === 'library' && <Library />}
      {panel === 'tools' && <Tools masked={prefs.masked} />}

      {board.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-pad text-muted">{t('board.empty')}</p>
      ) : (
        <div key={prefs.preset} className={boardGrid}>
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
