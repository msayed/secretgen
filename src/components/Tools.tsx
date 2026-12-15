import { useState } from 'react';
import { t } from '../i18n';
import { useCopy } from '../lib/ui';
import { primaryButton, textButton } from './buttons';

const operations = ['encode', 'decode', 'uuid'] as const;
type Operation = (typeof operations)[number];

function transform(mode: Operation, input: string): string {
  if (!input) return '';
  if (mode === 'uuid') {
    const match = /^[\da-f]{8}-[\da-f]{4}-([1-8])[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.exec(input.trim());
    return match ? 'UUID v' + match[1] : '';
  }
  if (mode === 'encode') {
    const bytes = new TextEncoder().encode(input);
    return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
  }
  try {
    const bytes = Uint8Array.from(atob(input), (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return '';
  }
}

export default function Tools({ masked }: { masked: boolean }) {
  const [mode, setMode] = useState<Operation>('encode');
  const [input, setInput] = useState('');
  const { copy, message } = useCopy();
  if (masked) return <p className="text-muted">{t('tools.masked')}</p>;
  const output = transform(mode, input);

  return (
    <section aria-label={t('tools.title')} className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-pad">
      <div className="flex flex-wrap gap-2">
        {operations.map((op) => (
          <button key={op} type="button" aria-pressed={mode === op} className={mode === op ? primaryButton : textButton}
            onClick={() => setMode(op)}>{t('tools.' + op)}</button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          {t('tools.input')}
          <textarea value={input} onChange={(e) => setInput(e.target.value)} autoComplete="off" spellCheck={false}
            maxLength={32768} dir="auto" className="min-h-28 rounded-md border border-border bg-bg p-3 font-mono text-base" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t('tools.output')}
          <textarea readOnly value={output} dir="auto" spellCheck={false} className="min-h-28 rounded-md border border-border bg-bg p-3 font-mono text-base" />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={primaryButton} disabled={!output} onClick={() => void copy(output)}>{t('ui.copy')}</button>
        <button type="button" className={textButton} onClick={() => setInput('')}>{t('tools.clear')}</button>
        <span role="status" className="text-sm text-muted">
          {input && !output ? t(mode === 'uuid' ? 'tools.badUuid' : 'tools.badBase64') : message || t('tools.local')}
        </span>
      </div>
    </section>
  );
}
