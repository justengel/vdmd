// ?src= allow-list: same origin, inside the viewer's folder, refused before any fetch.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { allowedSrcUrl } from '../src/src-param.js';
import { buildViewer } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = 'https://justengel.github.io/vdmd/vdmd-viewer.html';

describe('allowedSrcUrl', () => {
  it('allows documents inside the viewer folder on the same origin', () => {
    for (const s of ['showcase.vdmd', './docs/samples/showcase.vdmd', '/vdmd/a/b.vdmd', 'https://justengel.github.io/vdmd/x.vdmd', 'a/../b.vdmd', 'x.vdmd?v=1#top']) {
      expect(allowedSrcUrl(s, PAGE), s).not.toBe(null);
    }
    expect(allowedSrcUrl('showcase.vdmd', PAGE).href).toBe('https://justengel.github.io/vdmd/showcase.vdmd');
  });
  it('refuses other origins, other folders and tricks', () => {
    for (const s of [
      'https://evil.example/x.vdmd',
      '//evil.example/x.vdmd',
      'http://justengel.github.io/vdmd/x.vdmd',
      'https://justengel.github.io/other-project/x.vdmd',
      '/x.vdmd',
      '../x.vdmd',
      '/vdmd/../other/x.vdmd',
      '/vdmd/%2e%2e/other/x.vdmd',
      '/vdmd/..%2fother/x.vdmd',
      '/vdmd/a%5c..%5c..%5cx.vdmd',
      '/vdmdx/x.vdmd',
      'https://user:pw@justengel.github.io/vdmd/x.vdmd',
      'https://raw.githubusercontent.com/a/b/main/x.vdmd',
      'javascript:alert(1)',
      'data:text/plain,# hi',
      'blob:https://justengel.github.io/1',
      'file:///etc/passwd',
      '',
      '   ',
      '/vdmd/',
    ]) {
      expect(allowedSrcUrl(s, PAGE), s).toBe(null);
    }
  });
  it('works the same for a local build (the viewer directory tree)', () => {
    const local = 'file:///C:/vdmd/dist/vdmd-viewer.html';
    expect(allowedSrcUrl('samples/a.vdmd', local)).not.toBe(null);
    expect(allowedSrcUrl('../secret.vdmd', local)).toBe(null);
    expect(allowedSrcUrl('file:///C:/other/a.vdmd', local)).toBe(null);
    expect(allowedSrcUrl('file://server/share/a.vdmd', local)).toBe(null);
    const dev = 'http://localhost:8080/dist/vdmd-viewer.html';
    expect(allowedSrcUrl('/dist/docs/a.vdmd', dev)).not.toBe(null);
    expect(allowedSrcUrl('/a.vdmd', dev)).toBe(null);
    expect(allowedSrcUrl('http://localhost:9999/dist/a.vdmd', dev)).toBe(null);
  });
});

describe('viewer page: ?src= outside the site', () => {
  let html;
  beforeAll(async () => {
    await buildViewer({ quiet: true });
    html = readFileSync(join(root, 'dist', 'vdmd-viewer.html'), 'utf8');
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
    const { dom, calls } = boot('?src=' + encodeURIComponent('https://evil.example/x.vdmd'));
    await settle();
    const msg = dom.window.document.getElementById('vd-message');
    expect(calls).toEqual([]);
    expect(msg.hidden).toBe(false);
    expect(msg.textContent).toMatch(/only opens documents from its own site/);
    expect(msg.textContent).toContain('https://evil.example/x.vdmd');
    expect(dom.window.document.getElementById('vd-doc').textContent).not.toContain('Fetched doc');
  });

  it('loads a document inside the site folder', async () => {
    const { dom, calls } = boot('?src=docs/samples/showcase.vdmd');
    await settle();
    expect(calls[0]).toBe('https://justengel.github.io/vdmd/docs/samples/showcase.vdmd');
    expect(dom.window.document.getElementById('vd-doc').textContent).toContain('Fetched doc');
  });
});
