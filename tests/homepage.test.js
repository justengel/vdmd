// The hosted homepage (https://vdocmd.com/) is a vdocmd document:
// pages/index.vdocmd, built by the hosted build into dist/index.html exactly
// like a sample page (viewer + embedded source). The Pages workflow only adds
// dist/.nojekyll; nothing overwrites dist/index.html.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer } from '../scripts/build-viewer.js';
import { lint } from '../src/index.js';
import { fileThemeResolver } from '../src/themes-node.js';
import { readBuiltinExtensions } from '../src/extensions-node.js';
import { createRegistry } from '../src/extensions.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://vdocmd.com/';
const HEADLINE = 'Stop reading walls of Markdown.';
const INTRO_MD = "Plain text in, rich UI out. **vdoc Markdown** is a lightweight Markdown extension that's easy for AI and humans to write and effortless to read—turning simple .vdocmd files into real browser UI like cards, tabs, collapsibles, trees, and charts. Install it once in a single click, then double-click any .vdocmd file to view it instantly. No servers, no setup, nothing uploaded: everything stays fast, offline-ready, and completely local.";
const INTRO = INTRO_MD.replace(/\*\*/g, '');
const SAMPLES = ['cheat-sheet.html', 'showcase.html', 'extensions.html', 'design-review.html', 'sloppy-ai.html', 'vdocmd-viewer.html'];
const src = readFileSync(join(root, 'pages', 'index.vdocmd'), 'utf8');

// the CI variant of the hosted build, straight into a temp folder
const dist = mkdtempSync(join(tmpdir(), 'vdocmd-home-test-'));
let html = '';
const doms = [];
afterAll(() => {
  for (const d of doms) d.window.close();
  rmSync(dist, { recursive: true, force: true });
});
beforeAll(async () => {
  await buildViewer({ quiet: true, siteUrl: SITE, localExtensions: 'opt-in', outDir: dist });
  html = readFileSync(join(dist, 'index.html'), 'utf8');
}, 120000);

function view() {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: SITE,
    virtualConsole: vc,
    beforeParse(win) {
      Object.defineProperty(win.crypto, 'subtle', { value: webcrypto.subtle, configurable: true });
      if (!win.TextEncoder) win.TextEncoder = TextEncoder;
    },
  });
  doms.push(dom);
  const doc = dom.window.document;
  if (doc.documentElement.getAttribute('data-vd-ready') !== 'true') throw new Error('viewer did not boot: ' + errors.join(' | '));
  return doc;
}

describe('pages/index.vdocmd', () => {
  it('has zero lint warnings, also with the hosted built-in extensions (vdocmd check)', () => {
    const themes = fileThemeResolver(join(root, 'pages', 'index.vdocmd'));
    expect(lint(src, { themes })).toEqual([]);
    const extensions = createRegistry(readBuiltinExtensions().map((e) => ({ manifest: e.manifest, source: 'builtin', enabled: true, css: e.css })), { allowLocalExtensions: 'opt-in' });
    expect(lint(src, { themes, extensions })).toEqual([]);
  });
  it('starts with the headline (the first h1 is the tab title) and the intro verbatim', () => {
    const firstHeading = src.split('\n').find((l) => /^#{1,6} /.test(l));
    expect(firstHeading).toBe('# ' + HEADLINE);
    expect(src).toContain('\n' + INTRO_MD + '\n');
    expect(src).not.toMatch(/<(?!!-- vdocmd: )[a-z!/]/i);
  });
  it('README features the same headline and intro (Option B copy)', () => {
    const readme = readFileSync(join(root, 'README.md'), 'utf8');
    expect(readme).toContain(HEADLINE);
    expect(readme).toContain(INTRO_MD);
  });
});

describe('dist/index.html (hosted build)', () => {
  it('embeds pages/index.vdocmd as its text/vdocmd source', () => {
    const m = html.match(/<script type="text\/vdocmd" id="vdocmd-src" data-name="index\.vdocmd">\n([\s\S]*?)<\/script>/);
    expect(m).toBeTruthy();
    expect(m[1].replace(/</g, '<')).toBe(src);
  });
  it('is a hosted viewer page: manifest, service worker, install hint', () => {
    expect(html).toContain('<link rel="manifest" href="manifest.webmanifest">');
    expect(html).toMatch(/serviceWorker\.register\(/);
    expect(html).toContain('id="vd-install-hint"');
    const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
  });
  it('renders the headline as the h1 and the tab title, and the intro', () => {
    const doc = view();
    expect(doc.querySelector('h1').textContent.trim()).toBe(HEADLINE);
    expect(doc.title).toBe(HEADLINE);
    const intro = [...doc.querySelectorAll('p')].find((p) => p.textContent.startsWith('Plain text in, rich UI out.'));
    expect(intro.textContent).toBe(INTRO);
    expect(intro.querySelector('strong').textContent).toBe('vdoc Markdown');
  });
  it('links Open Viewer, GitHub and every hosted sample, and each one exists', () => {
    const doc = view();
    const hrefs = [...doc.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('https://github.com/justengel/vdocmd');
    const open = [...doc.querySelectorAll('a[href="vdocmd-viewer.html"]')].map((a) => a.textContent.trim());
    expect(open).toContain('Open Viewer');
    for (const f of SAMPLES) expect(hrefs, f).toContain(f);
    for (const f of SAMPLES) expect(existsSync(join(dist, f)), f).toBe(true);
    for (const f of ['vdocmd-for-agents.md', 'llms.txt']) expect(hrefs, f).toContain(f);
  });
  it('the service worker does not precache the homepage', () => {
    const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
    expect(sw).toMatch(/const PRECACHE = \[/);
    expect(sw).not.toMatch(/const PRECACHE = \[[^\]]*"index\.html"/);
  });
  it('What you write / what you get: a 2-column section, the code on the left, its rendered result on the right', () => {
    const doc = view();
    const h2 = [...doc.querySelectorAll('#vd-doc > h2')].find((h) => h.textContent === 'What you write, what you get');
    const sec = h2.nextElementSibling;
    expect(sec.matches('section.vd-section[data-cols="2"]')).toBe(true);
    const cols = [...sec.children];
    expect(cols.length).toBe(2);
    expect(cols.map((c) => c.querySelector(':scope > .vd-title').textContent)).toEqual(['What you write', 'What you get']);
    const code = cols[0].querySelector('pre > code.language-vdocmd');
    expect(code).not.toBeNull();
    // the right column is the same snippet, rendered
    const m = /\x60\x60\x60vdocmd\n([\s\S]*?)\n\x60\x60\x60\n/.exec(src);
    const snippet = m[1];
    expect(code.textContent).toBe(snippet + '\n');
    const right = src.slice(src.indexOf('### What you get\n'));
    expect(right.startsWith('### What you get\n\n' + snippet + '\n')).toBe(true);
    expect(cols[1].querySelector('.vd-badge, [class*="badge"]')).not.toBeNull();
    // the old tabs and the out-of-context chart tab are gone
    expect(src).not.toContain('### A chart');
    expect(sec.querySelector('.vd-tabs, .vd-ext')).toBeNull();
  });
  it('a live component preview sits right before See it in action', () => {
    const heads = src.split('\n').filter((l) => /^## /.test(l));
    const i = heads.indexOf('## See it in action');
    expect(i).toBeGreaterThan(0);
    expect(heads[i - 1]).toBe('## Built-in components, right out of plain text');
    const part = src.slice(src.indexOf(heads[i - 1]), src.indexOf('## See it in action'));
    for (const b of ['::: tabs', '::: details', '::: tree', '::: cards', '::: vd-chart', '::: section cols=2']) expect(part, b).toContain(b);
    expect(part).toMatch(/::: vd-chart [^\n]*\n### \S/); // the chart has a real title
    expect(part).toContain('{.badge');
  });
  it('keeps the drop-a-file and this-page-is-vdocmd callouts, the feature cards, samples and Install', () => {
    for (const t of ['### Drop a file here to view it', '### This homepage is a .vdocmd file', '## Readable by default', '## See it in action', '### Install on desktop, phone or tablet']) expect(src, t).toContain(t);
  });
  it('is only written by hosted builds', async () => {
    const out = await buildViewer({ quiet: true, write: false });
    expect(out.map((o) => o.name)).not.toContain('index.html');
  }, 120000);
});

describe('no hand-written homepage', () => {
  it('pages/index.html is gone and the Pages workflow does not copy it', () => {
    expect(existsSync(join(root, 'pages', 'index.html'))).toBe(false);
    const wf = readFileSync(join(root, '.github', 'workflows', 'pages.yml'), 'utf8');
    expect(wf).not.toContain('pages/index.html');
    expect(wf).toContain('touch dist/.nojekyll');
  });
});
