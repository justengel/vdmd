// ?src= same-origin rule: inside the viewer's folder, refused before any fetch
// (links to other sites: tests/external-src.test.js).
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { allowedSrcUrl } from '../src/src-param.js';
import { buildViewer } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = 'https://vdocmd.com/vdocmd-viewer.html';

describe('allowedSrcUrl', () => {
  it('allows documents inside the viewer folder on the same origin', () => {
    // the hosted viewer is at the root of vdocmd.com, so the whole origin is the viewer's folder
    for (const s of ['showcase.vdocmd', './docs/samples/showcase.vdocmd', '/a/b.vdocmd', '/x.vdocmd', '../x.vdocmd', 'https://vdocmd.com/x.vdocmd', 'a/../b.vdocmd', 'x.vdocmd?v=1#top']) {
      expect(allowedSrcUrl(s, PAGE), s).not.toBe(null);
    }
    expect(allowedSrcUrl('showcase.vdocmd', PAGE).href).toBe('https://vdocmd.com/showcase.vdocmd');
  });
  it('refuses other origins, other folders and tricks', () => {
    for (const s of [
      'https://evil.example/x.vdocmd',
      '//evil.example/x.vdocmd',
      'http://vdocmd.com/x.vdocmd',
      'https://www.vdocmd.com/x.vdocmd',
      'https://vdocmd.com.evil.example/x.vdocmd',
      '/a/..%2fother/x.vdocmd',
      '/a%5c..%5c..%5cx.vdocmd',
      'https://user:pw@vdocmd.com/x.vdocmd',
      'https://raw.githubusercontent.com/a/b/main/x.vdocmd',
      'javascript:alert(1)',
      'data:text/plain,# hi',
      'blob:https://vdocmd.com/1',
      'file:///etc/passwd',
      '',
      '   ',
      '/',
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
    html = (await buildViewer({ quiet: true, write: false })).find((o) => o.name === 'vdocmd-viewer.html').html;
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

  it('asks before loading another site and makes no request until Load document', async () => {
    const { dom, calls } = boot('?src=' + encodeURIComponent('https://evil.example/x.vdocmd'));
    await settle();
    const card = dom.window.document.getElementById('vd-src-confirm');
    expect(calls).toEqual([]);
    expect(card.textContent).toContain('Open external document from evil.example?');
    expect(card.textContent).toContain('https://evil.example/x.vdocmd');
    expect(dom.window.document.getElementById('vd-doc').textContent).not.toContain('Fetched doc');
  });

  it('refuses a same-site path outside the viewer folder and other schemes with a message', async () => {
    for (const src of ['/a/..%2fother/x.vdocmd', 'http://evil.example/x.vdocmd']) {
      const { dom, calls } = boot('?src=' + encodeURIComponent(src));
      await settle();
      const msg = dom.window.document.getElementById('vd-message');
      expect(calls).toEqual([]);
      expect(msg.hidden).toBe(false);
      expect(msg.textContent).toMatch(/This link was not opened/);
      expect(msg.textContent).toContain(src);
    }
  });

  it('loads a document inside the site folder', async () => {
    const { dom, calls } = boot('?src=docs/samples/showcase.vdocmd');
    await settle();
    expect(calls[0]).toBe('https://vdocmd.com/docs/samples/showcase.vdocmd');
    expect(dom.window.document.getElementById('vd-doc').textContent).toContain('Fetched doc');
  });
});
