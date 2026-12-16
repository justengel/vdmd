// ?src= allow-list: same origin, inside the viewer's folder, refused before any fetch.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { allowedSrcUrl } from '../src/src-param.js';
import { buildViewer } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = 'https://justengel.github.io/vdocmd/vdocmd-viewer.html';

describe('allowedSrcUrl', () => {
  it('allows documents inside the viewer folder on the same origin', () => {
    for (const s of ['showcase.vdocmd', './docs/samples/showcase.vdocmd', '/vdocmd/a/b.vdocmd', 'https://justengel.github.io/vdocmd/x.vdocmd', 'a/../b.vdocmd', 'x.vdocmd?v=1#top']) {
      expect(allowedSrcUrl(s, PAGE), s).not.toBe(null);
    }
    expect(allowedSrcUrl('showcase.vdocmd', PAGE).href).toBe('https://justengel.github.io/vdocmd/showcase.vdocmd');
  });
  it('refuses other origins, other folders and tricks', () => {
    for (const s of [
      'https://evil.example/x.vdocmd',
      '//evil.example/x.vdocmd',
      'http://justengel.github.io/vdocmd/x.vdocmd',
      'https://justengel.github.io/other-project/x.vdocmd',
      '/x.vdocmd',
      '../x.vdocmd',
      '/vdocmd/../other/x.vdocmd',
      '/vdocmd/%2e%2e/other/x.vdocmd',
      '/vdocmd/..%2fother/x.vdocmd',
      '/vdocmd/a%5c..%5c..%5cx.vdocmd',
      '/vdocmdx/x.vdocmd',
      'https://user:pw@justengel.github.io/vdocmd/x.vdocmd',
      'https://raw.githubusercontent.com/a/b/main/x.vdocmd',
      'javascript:alert(1)',
      'data:text/plain,# hi',
      'blob:https://justengel.github.io/1',
      'file:///etc/passwd',
      '',
      '   ',
      '/vdocmd/',
    ]) {
      expect(allowedSrcUrl(s, PAGE), s).toBe(null);
    }
  });
  it('works the same for a local build (the viewer directory tree)', () => {
    const local = 'file:///C:/vdocmd/dist/vdocmd-viewer.html';
    expect(allowedSrcUrl('samples/a.vdocmd', local)).not.toBe(null);
    expect(allowedSrcUrl('../secret.vdocmd', local)).toBe(null);
    expect(allowedSrcUrl('file:///C:/other/a.vdocmd', local)).toBe(null);
    expect(allowedSrcUrl('file://server/share/a.vdocmd', local)).toBe(null);
    const dev = 'http://localhost:8080/dist/vdocmd-viewer.html';
    expect(allowedSrcUrl('/dist/docs/a.vdocmd', dev)).not.toBe(null);
    expect(allowedSrcUrl('/a.vdocmd', dev)).toBe(null);
    expect(allowedSrcUrl('http://localhost:9999/dist/a.vdocmd', dev)).toBe(null);
  });
});

describe('viewer page: ?src= outside the site', () => {
  let html;
  beforeAll(async () => {
    await buildViewer({ quiet: true });
    html = readFileSync(join(root, 'dist', 'vdocmd-viewer.html'), 'utf8');
  }, 120000);

  function boot(query) {
    const calls = [];
    const vc = new VirtualConsole();
    const dom = new JSDOM(html, {
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      url: PAGE + query,
      virtualConsole: vc,
      beforeParse(win) {
        win.fetch = (u) => {
          calls.push(String(u));
          return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('# Fetched doc'), json: () => Promise.resolve({}) });
        };
      },
    });
    return { dom, calls };
  }
  const settle = () => new Promise((r) => setTimeout(r, 200));

  it('refuses another site with a message and makes no request', async () => {
    const { dom, calls } = boot('?src=' + encodeURIComponent('https://evil.example/x.vdocmd'));
    await settle();
    const msg = dom.window.document.getElementById('vd-message');
    expect(calls).toEqual([]);
    expect(msg.hidden).toBe(false);
    expect(msg.textContent).toMatch(/only opens documents from its own site/);
    expect(msg.textContent).toContain('https://evil.example/x.vdocmd');
    expect(dom.window.document.getElementById('vd-doc').textContent).not.toContain('Fetched doc');
  });

  it('loads a document inside the site folder', async () => {
    const { dom, calls } = boot('?src=docs/samples/showcase.vdocmd');
    await settle();
    expect(calls[0]).toBe('https://justengel.github.io/vdocmd/docs/samples/showcase.vdocmd');
    expect(dom.window.document.getElementById('vd-doc').textContent).toContain('Fetched doc');
  });
});
