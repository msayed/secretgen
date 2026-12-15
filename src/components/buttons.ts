export const iconButton =
  'inline-flex size-9 items-center justify-center rounded-md border border-border bg-surface-raised text-fg hover:border-accent-fg disabled:opacity-40';

export const textButton =
  'inline-flex min-h-9 items-center justify-center rounded-md border border-border bg-surface-raised px-3 text-sm hover:border-accent-fg disabled:opacity-60';

export const primaryButton =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-md bg-accent px-3 text-sm font-bold text-on-accent hover:brightness-95 disabled:opacity-60';

export const cardFrame = 'relative flex h-full min-w-0 flex-col gap-3 rounded-xl border border-border bg-surface p-pad focus:outline-none focus-within:border-accent-fg';
export const boardGrid = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))] gap-gutter';

// Header toolbar, shared by the island and its server-rendered skeleton so the two always have the same size.
// Below sm the rows are fixed: search, then screen-share and appearance. Links sit by the logo. Letting items
// wrap where they fit made the row count hang on a few pixels of text width, which differs between the
// fallback fonts and Cairo (and between systems), so the header changed height when Cairo loaded.
export const toolbarRow = 'flex basis-full flex-wrap items-center justify-end gap-3 sm:flex-nowrap md:basis-0 md:flex-1';

export const toolbarSearch = 'relative min-w-40 grow basis-full sm:basis-0 sm:max-w-xs';

export const toolbarLinks = 'flex justify-end gap-3 max-sm:absolute max-sm:end-page max-sm:top-3';

export const toolbarControl =
  'inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-md border border-border px-3 text-sm hover:border-accent-fg';
