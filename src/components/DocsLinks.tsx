import type { GeneratorDef } from '../core/generator';
import { t } from '../i18n';

/** The generator's specification link(s); a plain URL is shown as "Specification". */
export default function DocsLinks({ docs, className }: { docs: GeneratorDef['docsUrl']; className: string }) {
  if (docs === undefined) return null;
  const links = typeof docs === 'string' ? [{ url: docs, label: t('card.docs') }] : docs.map((l) => ({ url: l.url, label: t(l.labelKey) }));
  return (
    <>
      {links.map((l) => (
        <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className={className}>
          {l.label}
        </a>
      ))}
    </>
  );
}
