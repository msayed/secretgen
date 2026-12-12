// The JavaScript a built page loads, read with a spec-compliant HTML parser (parse5) rather than regular expressions,
// so tag and attribute case, unquoted or single-quoted values, `</script >` and comments are handled as browsers do.
import { parse } from 'parse5';
import type { DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

// Script types a browser runs: none or empty, "module", or a JavaScript MIME type essence (exact, ASCII
// case-insensitive, no parameters). https://html.spec.whatwg.org/multipage/scripting.html#prepare-the-script-element
// and https://mimesniff.spec.whatwg.org/#javascript-mime-type
const JS_MIME = new Set([
  'application/ecmascript',
  'application/javascript',
  'application/x-ecmascript',
  'application/x-javascript',
  'text/ecmascript',
  'text/javascript',
  'text/javascript1.0',
  'text/javascript1.1',
  'text/javascript1.2',
  'text/javascript1.3',
  'text/javascript1.4',
  'text/javascript1.5',
  'text/jscript',
  'text/livescript',
  'text/x-ecmascript',
  'text/x-javascript',
]);

// Attributes on Astro islands that name modules the island loads when it hydrates.
const ISLAND_URLS = ['component-url', 'renderer-url', 'before-hydration-url'];

export interface PageScripts {
  /** URLs of external modules: `<script src>` and island modules, in document order. */
  modules: string[];
  /** Source of each inline script that runs. */
  inline: string[];
}

const isElement = (node: Node): node is Element => 'tagName' in node;
const attr = (el: Element, name: string): string | undefined => el.attrs.find((a) => a.name === name)?.value;

function runs(el: Element): boolean {
  const type = (attr(el, 'type') ?? '').trim().toLowerCase();
  return type === '' || type === 'module' || JS_MIME.has(type);
}

export function pageScripts(html: string): PageScripts {
  const result: PageScripts = { modules: [], inline: [] };
  // Elements inside <template> sit in its content fragment, not childNodes, so their inert scripts are skipped.
  const visit = (node: Node): void => {
    if (isElement(node)) {
      if (node.tagName === 'script' && runs(node)) {
        const src = attr(node, 'src');
        // With a src attribute, even an empty one, the inline body never runs.
        if (src !== undefined) {
          if (src.trim()) result.modules.push(src.trim());
        } else {
          const body = node.childNodes.map((c) => ('value' in c && c.nodeName === '#text' ? c.value : '')).join('');
          if (body.trim()) result.inline.push(body);
        }
      }
      for (const name of ISLAND_URLS) {
        const url = attr(node, name);
        if (url) result.modules.push(url);
      }
    }
    if ('childNodes' in node) for (const child of node.childNodes) visit(child);
  };
  visit(parse(html));
  return result;
}
