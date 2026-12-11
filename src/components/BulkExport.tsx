import { useId, useState } from 'react';
import { BULK_MAX, bulkPairs, bulkValues, parseUsernames } from '../core/bulk';
import type { BulkFormat } from '../core/bulk';
import type { LocalInputs, Params } from '../core/generator';
import { t } from '../i18n';
import type { AnyGenerator } from '../registry';
import { textButton } from './buttons';

type Mode = 'values' | 'pairs';

/** Saves `text` through a Blob URL: made in this tab, handed to the browser's download, never sent anywhere. */
function download(text: string, filename: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  // The download has started from the click; the URL is not needed after it.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Many values, or username + password pairs, as a CSV or JSON file. Usernames are held in this component only. */
export default function BulkExport({ gen, params, inputs }: { gen: AnyGenerator; params: Params; inputs: LocalInputs }) {
  const id = useId();
  const [mode, setMode] = useState<Mode>('values');
  const [format, setFormat] = useState<BulkFormat>('csv');
  const [count, setCount] = useState('100');
  const [usernames, setUsernames] = useState('');
  const [error, setError] = useState(false);
  const [bom, setBom] = useState(false);

  const onDownload = (): void => {
    try {
      const text =
        mode === 'values'
          ? bulkValues(gen, params, inputs, Number(count), format, bom)
          : bulkPairs(gen, params, inputs, parseUsernames(usernames), format, bom);
      download(text, `${gen.id}-${mode}.${format}`, format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json');
      setError(false);
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      setError(true);
    }
  };

  return (
    <details className="border-t border-border pt-2 text-sm">
      <summary className="min-h-9 cursor-pointer py-1 text-muted">{t('bulk.title')}</summary>
      <div className="flex flex-col gap-3 pt-2">
        <fieldset className="flex flex-wrap gap-4">
          <legend className="mb-1 text-muted">{t('bulk.mode')}</legend>
          {(['values', 'pairs'] as const).map((m) => (
            <label key={m} className="flex min-h-9 items-center gap-2">
              <input type="radio" name={`${id}-mode`} className="size-4 accent-accent-fg" checked={mode === m} onChange={() => setMode(m)} />
              {t(`bulk.mode.${m}`)}
            </label>
          ))}
        </fieldset>

        {mode === 'values' ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor={`${id}-count`} className="text-muted">
              {t('bulk.count', { max: BULK_MAX })}
            </label>
            <input
              id={`${id}-count`}
              type="number"
              inputMode="numeric"
              min={1}
              max={BULK_MAX}
              value={count}
              className="min-h-9 w-24 rounded-md border border-border bg-surface-raised px-2 py-1 text-base"
              onChange={(e) => setCount(e.target.value)}
            />
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-users`} className="text-muted">
              {t('bulk.usernames', { max: BULK_MAX })}
            </label>
            <textarea
              id={`${id}-users`}
              dir="auto"
              rows={5}
              value={usernames}
              autoComplete="off"
              spellCheck={false}
              className="rounded-md border border-border bg-surface-raised px-2 py-1 font-mono text-base"
              onChange={(e) => setUsernames(e.target.value)}
            />
          </div>
        )}

        <fieldset className="flex flex-wrap gap-4">
          <legend className="mb-1 text-muted">{t('bulk.format')}</legend>
          {(['csv', 'json'] as const).map((f) => (
            <label key={f} className="flex min-h-9 items-center gap-2">
              <input type="radio" name={`${id}-format`} className="size-4 accent-accent-fg" checked={format === f} onChange={() => setFormat(f)} />
              {t(`bulk.format.${f}`)}
            </label>
          ))}
        </fieldset>

        {format === 'csv' && (
          <label className="flex min-h-9 items-center gap-2">
            <input type="checkbox" className="size-5 accent-accent-fg" checked={bom} onChange={(e) => setBom(e.target.checked)} />
            {t('bulk.bom')}
          </label>
        )}
        <p className="text-muted">{t(format === 'csv' ? 'bulk.csvHint' : 'bulk.jsonHint')}</p>
        <p className="text-muted">{t('bulk.local')}</p>
        {error && (
          <p role="alert" className="rounded-md border border-danger p-3 text-danger">
            {t(mode === 'values' ? 'bulk.invalidCount' : 'bulk.invalidUsers', { max: BULK_MAX })}
          </p>
        )}
        <button type="button" className={`${textButton} self-start`} onClick={onDownload}>
          {t('bulk.download')}
        </button>
      </div>
    </details>
  );
}
