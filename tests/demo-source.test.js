
// Website-only "View source" button: the hosted build marks only the homepage
// (dist/index.html) and the sample pages with <meta name="vdocmd-demo-source">.
// The blank viewer, single-file builds and the browser extension never get it.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://vdocmd.com/';
const META = '<meta name="vdocmd-demo-source" content="1">';
const DEMO = ['index.html', 'cheat-sheet.html', 'showcase.html', 'extensions.html', 'design-review.html', 'sloppy-ai.html'];
const dist = mkdtempSync(join(tmpdir(), 'vdocmd-demo-source-test-'));
const doms = [];
afterAll(() => { for (const d of doms) d.window.close(); rmSync(dist, { recursive: true, force: true }); });
let single = [];
beforeAll(async () => {
  await buildViewer({ quiet: true, siteUrl: SITE, localExtensions: 'opt-in', outDir: dist });
  single = await buildViewer({ quiet: true, write: false });
}, 180000);

async function view(html, wait = false) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: SITE, virtualConsole: vc,
    beforeParse(win) {
      Object.defineProperty(win.crypto, 'subtle', { value: webcrypto.subtle, configurable: true });
      if (!win.TextEncoder) win.TextEncoder = TextEncoder;
    },
  });
  doms.push(dom);
  const doc = dom.window.document;
  for (let i = 0; wait && i < 40 && doc.documentElement.getAttribute('data-vd-ready') !== 'true'; i++) await new Promise((r) => setTimeout(r, 50));
  if (doc.documentElement.getAttribute('data-vd-ready') !== 'true') throw new Error('viewer did not boot: ' + errors.join(' | '));
  return doc;
}

describe('website-only View source button', () => {
  it('marks only the hosted homepage and sample pages', async () => {
    for (const f of DEMO) expect(readFileSync(join(dist, f), 'utf8'), f).toContain(META);
    expect(readFileSync(join(dist, 'vdocmd-viewer.html'), 'utf8')).not.toContain(META);
    expect(single.map((o) => o.name)).toContain('vdocmd-viewer-lite.html');
    for (const o of single) expect(o.html, o.name).not.toContain(META);
  });
  it('every built page carries the button markup hidden, and shows it only on a demo page', async () => {
    for (const o of single) if (o.name.endsWith('.html')) expect(o.html, o.name).toMatch(/id="vd-view-source"[^>]* hidden>/);
    const doc = await view(readFileSync(join(dist, 'index.html'), 'utf8'));
    const btn = doc.getElementById('vd-view-source');
    expect(btn.hidden).toBe(false);
    expect(btn.textContent).toBe('View source');
    const blank = readFileSync(join(dist, 'vdocmd-viewer.html'), 'utf8');
    expect(blank).toMatch(/id="vd-view-source"[^>]* hidden>/);
    expect(blank).not.toContain(META);
  });
  it('toggles the whole page between the rendered document and the plain .vdocmd text', async () => {
    const src = readFileSync(join(root, 'pages', 'index.vdocmd'), 'utf8');
    const doc = await view(readFileSync(join(dist, 'showcase.html'), 'utf8'));
    const btn = doc.getElementById('vd-view-source');
    expect(btn.hidden).toBe(false);
    btn.click();
    const pre = doc.getElementById('vd-demo-source');
    expect(pre.hidden).toBe(false);
    expect(pre.textContent).toBe(readFileSync(join(root, 'docs', 'samples', 'showcase.vdocmd'), 'utf8').replace(/\r\n?/g, '\n'));
    expect(doc.getElementById('vd-doc').hidden).toBe(true);
    expect(btn.textContent).toBe('View rendered');
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    // no per-block Source buttons are added by this toggle
    expect(doc.querySelectorAll('.vd-src-btn')).toHaveLength(0);
    btn.click();
    expect(pre.hidden).toBe(true);
    expect(doc.getElementById('vd-doc').hidden).toBe(false);
    expect(btn.textContent).toBe('View source');
    expect(src.length).toBeGreaterThan(0);
  });
  it('hides when the visitor opens their own file on a demo page', async () => {
    const doc = await view(readFileSync(join(dist, 'index.html'), 'utf8'));
    const btn = doc.getElementById('vd-view-source');
    btn.click();
    expect(doc.getElementById('vd-demo-source').hidden).toBe(false);
    const input = doc.getElementById('vd-file');
    const file = new doc.defaultView.File(['# Mine\n\nHello.'], 'mine.vdocmd', { type: 'text/markdown' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new doc.defaultView.Event('change'));
    await new Promise((r) => setTimeout(r, 300));
    expect(doc.querySelector('#vd-doc h1').textContent).toBe('Mine');
    expect(btn.hidden).toBe(true);
    expect(doc.getElementById('vd-demo-source').hidden).toBe(true);
    expect(doc.getElementById('vd-doc').hidden).toBe(false);
  });
});

