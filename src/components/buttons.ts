export const iconButton =
  'inline-flex size-9 items-center justify-center rounded-md border border-border bg-surface-raised text-fg hover:border-accent-fg disabled:opacity-40';

export const textButton =
  'inline-flex min-h-9 items-center justify-center rounded-md border border-border bg-surface-raised px-3 text-sm hover:border-accent-fg disabled:opacity-60';

// Header toolbar, shared by the island and its server-rendered skeleton so the two always have the same size.
// Below sm the rows are fixed: search, then screen-share and appearance, then the language link. Letting items
// wrap where they fit made the row count hang on a few pixels of text width, which differs between the
// fallback fonts and Cairo (and between systems), so the header changed height when Cairo loaded.
export const toolbarRow = 'flex basis-full flex-wrap items-center justify-end gap-3 sm:basis-0 sm:flex-1 sm:flex-nowrap';

export const toolbarSearch = 'relative min-w-40 grow basis-full sm:basis-0 sm:max-w-xs';

/** Holds the language link: a row of its own below sm, an ordinary item from sm up. */
export const toolbarLangCell = 'flex basis-full justify-end sm:basis-auto';

export const toolbarControl =
  'inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-md border border-border px-3 text-sm hover:border-accent-fg';
