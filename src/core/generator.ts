// The generator contract (docs/PLAN.md §4). Pure types and helpers, no DOM access.

export type Category = 'password' | 'developer' | 'encryption' | 'enterprise';

/** Output formatters (Phase 2). Declared here so `GeneratorDef.formats` is stable. */
export type FormatId =
  | 'env'
  | 'json'
  | 'csharp'
  | 'powershell'
  | 'bash'
  | 'appsettings'
  | 'k8s-secret'
  | 'user-secrets'
  | 'az-keyvault'
  /** Opt-in: a C# SymmetricSecurityKey built from a Base64 key. */
  | 'symmetric-key';

export type ParamValue = string | number | boolean;
export type Params = Record<string, ParamValue>;

interface ParamBase {
  /** i18n key of the control label. */
  labelKey: string;
}

export interface NumberParam extends ParamBase {
  kind: 'number';
  /** Inclusive integer bounds. */
  min: number;
  max: number;
}

export interface BooleanParam extends ParamBase {
  kind: 'boolean';
}

export interface SelectParam extends ParamBase {
  kind: 'select';
  options: readonly (string | number)[];
  /** i18n key per option value is `${optionKeyPrefix}.${value}`. */
  optionKeyPrefix: string;
}

export interface TextParam extends ParamBase {
  kind: 'text';
  maxLength: number;
  /** Accepted values; the whole string must match. */
  pattern: RegExp;
}

export type ParamDef = NumberParam | BooleanParam | SelectParam | TextParam;

/** One control definition per parameter; drives UI controls, #hash parsing and validation. */
export type ParamSpec<P extends Params> = { readonly [K in keyof P]: ParamDef };

/**
 * Text the user types for one generation only, such as an account name a policy must avoid. Held in memory by
 * the page: never in the URL hash, never in storage.
 */
export type LocalInputs = Readonly<Record<string, string>>;

export interface DocLink {
  url: string;
  /** i18n key of the link text. */
  labelKey: string;
}

export interface LocalInputDef {
  id: string;
  /** i18n key of the field label. */
  labelKey: string;
}

/** 'unchecked' when a rule depends on a local input that was left empty. */
export type RuleState = 'pass' | 'fail' | 'unchecked';

export interface RuleResult {
  /** i18n key of the rule text. */
  key: string;
  vars?: Readonly<Record<string, string | number>>;
  state: RuleState;
}

export interface GeneratorDef<P extends Params = Params> {
  /** Kebab-case; also the URL slug. */
  id: string;
  category: Category;
  titleKey: string;
  descriptionKey: string;
  params: ParamSpec<P>;
  defaults: P;
  /** Throws RangeError on invalid params. */
  generate(p: P, local?: LocalInputs): string;
  /** Exact entropy in bits of one generated value, derived from the params. */
  entropyBits(p: P, local?: LocalInputs): number;
  /** Fields whose text feeds generate/entropyBits/rules but is never stored. */
  localInputs?: readonly LocalInputDef[];
  /** One row per policy rule, evaluated over every shown value. */
  rules?(values: readonly string[], p: P, local?: LocalInputs): readonly RuleResult[];
  /** A shell command producing the same shape of output, or null. */
  terminal?(p: P): string | null;
  /**
   * Characters a long value may wrap after, e.g. '-' for a UUID. The text between them is a segment that
   * stays on one line. Omit for values that may wrap anywhere (hex, base64, random strings).
   */
  breaksAt?(p: P): string;
  /** i18n key of a short caveat shown under the strength meter. */
  noteKey?: string;
  /** Its generator page offers a printable guest card with a Wi-Fi QR code for the first value. */
  wifiCard?: boolean;
  /** Pinned to a first-time visitor's board. */
  defaultOnBoard?: boolean;
  formats?: readonly FormatId[];
  /**
   * Authoritative source for the format or rule; omitted when there is none (e.g. a custom builder). Several
   * sources, or one whose version matters, are listed with an i18n label each.
   */
  docsUrl?: string | readonly DocLink[];
}

/** Throws RangeError unless every param in `spec` is present in `p` and valid. */
export function assertParams<P extends Params>(spec: ParamSpec<P>, p: P): void {
  for (const name of Object.keys(spec) as (keyof P & string)[]) {
    const def = spec[name];
    const value: unknown = p[name];
    if (def === undefined) continue;
    switch (def.kind) {
      case 'number':
        if (typeof value !== 'number' || !Number.isInteger(value) || value < def.min || value > def.max) {
          throw new RangeError(`${name} must be an integer in [${def.min}, ${def.max}]`);
        }
        break;
      case 'boolean':
        if (typeof value !== 'boolean') throw new RangeError(`${name} must be a boolean`);
        break;
      case 'select':
        if (typeof value === 'boolean' || value === undefined || !def.options.includes(value as string | number)) {
          throw new RangeError(`${name} must be one of: ${def.options.join(', ')}`);
        }
        break;
      case 'text':
        if (typeof value !== 'string' || value.length > def.maxLength || !def.pattern.test(value)) {
          throw new RangeError(`${name} is not a valid value`);
        }
        break;
    }
  }
}

/**
 * Builds a GeneratorDef whose `generate`, `entropyBits` and `terminal` validate
 * params against the spec first, so each generator body can assume valid input.
 */
export function defineGenerator<P extends Params>(def: GeneratorDef<P>): GeneratorDef<P> {
  const { generate, entropyBits, terminal, rules } = def;
  const wrapped: GeneratorDef<P> = {
    ...def,
    generate(p, local = {}) {
      assertParams(def.params, p);
      return generate(p, local);
    },
    entropyBits(p, local = {}) {
      assertParams(def.params, p);
      return entropyBits(p, local);
    },
  };
  if (rules) {
    wrapped.rules = (values, p, local = {}) => {
      assertParams(def.params, p);
      return rules(values, p, local);
    };
  }
  if (terminal) {
    wrapped.terminal = (p) => {
      assertParams(def.params, p);
      return terminal(p);
    };
  }
  return wrapped;
}
