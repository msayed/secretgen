import { describe, expect, it } from 'vitest';
import { pageScripts } from '../../scripts/page-scripts';

// Each payload would have slipped past the old regular expression (`/<script\b([^>]*)>([\s\S]*?)<\/script>/g`
// plus `/\bsrc="([^"]+)"/`) and gone uncounted, or been counted when the browser never runs it.
describe('pageScripts', () => {
  it.each([
    ['upper-case tags', '<SCRIPT SRC="/a.js"></SCRIPT>'],
    ['mixed-case tags', '<ScRiPt sRc="/a.js"></sCrIpT>'],
    ['unquoted src', '<script src=/a.js></script>'],
    ['single-quoted src', "<script src='/a.js'></script>"],
    ['whitespace in the end tag', '<script src="/a.js"></script >'],
    ['newline in the end tag', '<script src="/a.js"></script\n>'],
    ['tab before the attribute', '<script\tsrc="/a.js"></script>'],
    ['a `>` inside an earlier attribute value', '<script data-x="a>b" src="/a.js"></script>'],
    ['no end tag at the end of the document', '<script src="/a.js">'],
    ['whitespace around the src value', '<script src="  /a.js "></script>'],
  ])('finds the module with %s', (_, html) => {
    expect(pageScripts(html)).toEqual({ modules: ['/a.js'], inline: [] });
  });

  it.each([
    ['upper-case tags', '<SCRIPT>run()</SCRIPT>'],
    ['whitespace in the end tag', '<script>run()</script >'],
    ['a JavaScript MIME type in odd case', '<script type=" Text/JavaScript ">run()</script>'],
    ['type="module"', '<script type=MODULE>run()</script>'],
  ])('counts an inline script with %s', (_, html) => {
    expect(pageScripts(html)).toEqual({ modules: [], inline: ['run()'] });
  });

  it('ends the script at the first `</script`, as a browser does, even inside a string', () => {
    expect(pageScripts('<script>a("</script>");</script>').inline).toEqual(['a("']);
  });

  it.each([
    ['inside a comment', '<!-- <script src="/a.js"></script> -->'],
    ['inside a <template>', '<template><script src="/a.js"></script></template>'],
    ['as text in a <textarea>', '<textarea><script src="/a.js"></script></textarea>'],
    ['as text in a <title>', '<title><script src="/a.js"></script></title>'],
    ['as an attribute value', '<p title="<script src=/a.js></script>"></p>'],
    ['with data-src, not src', '<script data-src="/a.js"></script>'],
    ['with a JSON type', '<script type="application/ld+json">{"a":1}</script>'],
    ['with a JSON type in upper case', '<script TYPE="Application/JSON">{"a":1}</script>'],
    ['with a MIME type that has parameters', '<script type="text/javascript; charset=utf-8">run()</script>'],
    ['as an importmap', '<script type="importmap">{"imports":{}}</script>'],
    ['with an empty src', '<script src="">run()</script>'],
    ['that is only whitespace', '<script>  \n </script>'],
  ])('ignores a script %s', (_, html) => {
    expect(pageScripts(html)).toEqual({ modules: [], inline: [] });
  });

  it('reads island module URLs whatever the attribute case or quoting', () => {
    const html =
      '<astro-island COMPONENT-URL=/c.js renderer-url=\'/r.js\' before-hydration-url="/h.js"></astro-island>';
    expect(pageScripts(html).modules).toEqual(['/c.js', '/r.js', '/h.js']);
  });

  it('keeps document order and the bodies of several scripts', () => {
    const html = '<head><script src="/1.js"></script><script>one()</script></head><body><script>two()</script></body>';
    expect(pageScripts(html)).toEqual({ modules: ['/1.js'], inline: ['one()', 'two()'] });
  });
});
