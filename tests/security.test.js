// Security hardening: URL allow-list, sanitizer config, CSP of built pages,
// and the Windows command line of `vdocmd open`.
import { describe, it, expect } from 'vitest';
import { render, PURIFY_CONFIG } from '../src/index.js';
import { safeUrl } from '../src/render.js';
import { buildDocumentPage } from '../scripts/build-viewer.js';
import { browserCommand, cmdSafeUrl } from '../src/open-node.js';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { tmpdir } from 'node:os';

describe('safeUrl', () => {
  it('allows web, mail, in-page and relative URLs', () => {
    for (const u of ['https://example.com/a', 'http://x', 'mailto:a@b.c', 'tel:123', '#fn1', 'images/flow.png', './a.vdocmd', '../a', '/abs', 'a.png', '?q=1']) expect(safeUrl(u), u).toBe(true);
  });
  it('refuses script and local schemes, however they are written', () => {
    for (const u of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:x', 'java\tscript:x', 'java\nscript:x', '\u0001javascript:x', 'vbscript:x', 'data:text/html,x', 'file:///etc/passwd', 'blob:https://x/y', 'C:\\x']) expect(safeUrl(u), JSON.stringify(u)).toBe(false);
  });
  it('allows raster data images only', () => {
    expect(safeUrl('data:image/png;base64,AAAA', true)).toBe(true);
    expect(safeUrl('data:image/svg+xml;base64,AAAA', true)).toBe(false);
  });
});

describe('sanitizer', () => {
  it('forbids SVG, MathML, templates and frames in documents', () => {
    for (const t of ['svg', 'math', 'template', 'iframe', 'frame', 'style', 'script']) expect(PURIFY_CONFIG.FORBID_TAGS).toContain(t);
  });
  it('renders no script URL, handler or raw tag from a hostile document', () => {
    const src = [
      '[a](javascript:alert(1)) [b](JaVaScRiPt:alert(1)) [c](&#106;avascript:alert(1)) <javascript:alert(1)>',
      '![i](javascript:alert(1)) [t](# "x\" onmouseover=\"alert(1)") [s]{.badge onclick=alert(1)}',
      '<img src=x onerror=alert(1)> <svg onload=alert(1)>',
      '::: cards cols="1\" onmouseover=\"alert(1)"',
      '### x',
      ':::',
    ].join('\n\n');
    const { html } = render(src);
    const doc = new JSDOM('<body>' + html + '</body>').window.document;
    expect(doc.querySelectorAll('img, svg, script').length).toBe(0);
    for (const el of doc.querySelectorAll('*')) {
      for (const a of el.attributes) {
        expect(a.name.startsWith('on'), a.name).toBe(false);
        if (/^(href|src)$/.test(a.name)) expect(safeUrl(a.value), a.value).toBe(true);
      }
    }
  });
});

describe('built page CSP', () => {
  it('allows only hashed scripts: no unsafe-inline, no unsafe-eval, and no hash from the document', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vdocmd-csp-'));
    const doc = join(dir, 'x.vdocmd');
    writeFileSync(doc, '# t\n\n</script><script>alert(1)</script>\n');
    const a = await buildDocumentPage(doc);
    writeFileSync(doc, '# other\n');
    const b = await buildDocumentPage(doc);
    const csp = (h) => /Content-Security-Policy" content="([^"]*)"/.exec(h)[1];
    expect(csp(a)).not.toMatch(/unsafe-inline'[^;]*;.*style|script-src[^;]*unsafe/);
    expect(csp(a)).toMatch(/script-src 'sha256-[^;]+;/);
    expect(csp(a)).toBe(csp(b));
  }, 60000);
});

describe('vdocmd open on Windows', () => {
  it('percent-encodes cmd.exe syntax characters in the page URL', () => {
    expect(cmdSafeUrl('file:///C:/t/a&calc&(x)^!|<>.html')).toBe('file:///C:/t/a%26calc%26%28x%29%5E%21%7C%3C%3E.html');
    const cmd = browserCommand('C:\\t\\a&calc&.html', null, 'win32');
    expect(cmd.args.join(' ')).not.toMatch(/&/);
  });
});
