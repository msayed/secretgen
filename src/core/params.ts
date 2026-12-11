// Parameters in the URL hash: `#length=24&charset=symbols`. Parameters only, never values.

import { assertParams } from './generator';
import type { ParamDef, ParamSpec, ParamValue, Params } from './generator';

function coerce(def: ParamDef, raw: string): ParamValue | undefined {
  switch (def.kind) {
    case 'number':
      return /^-?\d+$/.test(raw) ? Number(raw) : undefined;
    case 'boolean':
      return raw === '1' || raw === 'true' ? true : raw === '0' || raw === 'false' ? false : undefined;
    case 'select':
      return def.options.find((o) => String(o) === raw);
    case 'text':
      return raw;
  }
}

function isValid(name: string, def: ParamDef, value: ParamValue): boolean {
  try {
    assertParams({ [name]: def } as ParamSpec<Params>, { [name]: value });
    return true;
  } catch {
    return false;
  }
}

/** Never throws: unknown keys, malformed and out-of-range values fall back to `defaults`. */
export function parseParams<P extends Params>(spec: ParamSpec<P>, defaults: P, input: string): P {
  const search = new URLSearchParams(input.replace(/^[#?]/, ''));
  const out: Params = { ...defaults };
  for (const name of Object.keys(spec)) {
    const def = (spec as Record<string, ParamDef>)[name];
    const raw = search.get(name);
    if (def === undefined || raw === null) continue;
    const value = coerce(def, raw);
    if (value !== undefined && isValid(name, def, value)) out[name] = value;
  }
  return out as P;
}

/** Only values that differ from `defaults`; an empty string when nothing differs. */
export function serializeParams<P extends Params>(spec: ParamSpec<P>, params: P, defaults: P): string {
  const search = new URLSearchParams();
  for (const name of Object.keys(spec)) {
    const value = params[name];
    if (value === undefined || value === defaults[name]) continue;
    search.set(name, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
  }
  return search.toString();
}
