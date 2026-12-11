import { useId, useState } from 'react';
import type { GeneratorDef, ParamDef, ParamValue, Params } from '../core/generator';
import { t } from '../i18n';

const field =
  'rounded-md border border-border bg-surface-raised px-2 py-1 min-h-9 text-base text-fg aria-invalid:border-danger';

function NumberField({ def, value, onCommit, id }: { def: Extract<ParamDef, { kind: 'number' }>; value: number; onCommit(v: number): void; id: string }) {
  const [draft, setDraft] = useState(String(value));
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setDraft(String(value));
  }
  const n = Number(draft);
  const valid = draft.trim() !== '' && Number.isInteger(n) && n >= def.min && n <= def.max;
  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      min={def.min}
      max={def.max}
      value={draft}
      aria-invalid={!valid}
      className={`${field} w-24`}
      onChange={(e) => {
        setDraft(e.target.value);
        const next = Number(e.target.value);
        if (e.target.value.trim() !== '' && Number.isInteger(next) && next >= def.min && next <= def.max) onCommit(next);
      }}
    />
  );
}

function TextField({ def, value, onCommit, id }: { def: Extract<ParamDef, { kind: 'text' }>; value: string; onCommit(v: string): void; id: string }) {
  const [draft, setDraft] = useState(value);
  const valid = draft.length <= def.maxLength && def.pattern.test(draft);
  return (
    <input
      id={id}
      type="text"
      value={draft}
      maxLength={def.maxLength}
      autoComplete="off"
      spellCheck={false}
      aria-invalid={!valid}
      className={`${field} w-36 font-mono`}
      onChange={(e) => {
        setDraft(e.target.value);
        if (e.target.value.length <= def.maxLength && def.pattern.test(e.target.value)) onCommit(e.target.value);
      }}
    />
  );
}

function Control({ name, def, value, onChange }: { name: string; def: ParamDef; value: ParamValue; onChange(v: ParamValue): void }) {
  const id = useId();
  const label = t(def.labelKey);
  if (def.kind === 'boolean') {
    return (
      <label className="flex min-h-9 items-center gap-2 text-sm" htmlFor={id}>
        <input id={id} type="checkbox" className="size-5 accent-accent-fg" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
        {label}
      </label>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <label htmlFor={id} className="text-muted">
        {label}
      </label>
      {def.kind === 'number' && <NumberField id={id} def={def} value={Number(value)} onCommit={onChange} />}
      {def.kind === 'text' && <TextField id={id} def={def} value={String(value)} onCommit={onChange} />}
      {def.kind === 'select' && (
        <select
          id={id}
          name={name}
          className={field}
          value={String(value)}
          onChange={(e) => {
            const picked = def.options.find((o) => String(o) === e.target.value);
            if (picked !== undefined) onChange(picked);
          }}
        >
          {def.options.map((o) => (
            <option key={String(o)} value={String(o)}>
              {t(`${def.optionKeyPrefix}.${o}`)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

/** One control per ParamSpec entry. */
export default function ParamControls({ gen, params, onChange }: { gen: GeneratorDef; params: Params; onChange(next: Params): void }) {
  const names = Object.keys(gen.params);
  if (names.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {names.map((name) => {
        const def = gen.params[name];
        const value = params[name];
        if (def === undefined || value === undefined) return null;
        return <Control key={name} name={name} def={def} value={value} onChange={(v) => onChange({ ...params, [name]: v })} />;
      })}
    </div>
  );
}
