// The hosted homepage (pages/index.html, deployed as https://vdocmd.com/ by
// the Pages workflow: `cp pages/index.html dist/index.html` after the hosted
// build). One self-contained file with a strict CSP, the web app manifest and
// the service worker, the product copy, and links to every hosted sample.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, existsSync, mkdtempSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { buildViewer } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const HEADLINE = 'Stop reading walls of raw Markdown.';
const INTRO_MD = "Plain text in, rich UI out. **vdocmd** is a lightweight Markdown extension that's easy for AI and humans to write and effortless to read—turning simple .vdocmd files into real browser UI like cards, tabs, collapsibles, trees, and charts. Install it once in a single click, then double-click any .vdocmd file to view it instantly. No servers, no setup, nothing uploaded: everything stays fast, offline-ready, and completely local.";
const INTRO = INTRO_MD.replace(/\*\*/g, '');
const SAMPLES = ['cheat-sheet.html', 'showcase.html', 'extensions.html', 'design-review.html', 'sloppy-ai.html', 'vdocmd-viewer.html'];
const html = readFileSync(join(root, 'pages', 'index.html'), 'utf8');
const b64 = (t) => createHash('sha256').update(t, 'utf8').digest('base64');

// the CI variant of the build, then the homepage copied in like the workflow does
const dist = mkdtempSync(join(tmpdir(), 'vdocmd-home-test-'));
afterAll(() => rmSync(dist, { recursive: true, force: true }));
beforeAll(async () => {
  await buildViewer({ quiet: true, siteUrl: 'https://vdocmd.com/', localExtensions: 'opt-in', outDir: dist });
  copyFileSync(join(root, 'pages', 'index.html'), join(dist, 'index.html'));
}, 120000);

function page({ standalone = false } = {}) {
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    url: 'https://vdocmd.com/',
    beforeParse(win) {
      win.matchMedia = (q) => ({ matches: standalone && /standalone/.test(q), addEventListener() {}, removeEventListener() {} });
    },
  });
  return { dom, doc: dom.window.document, win: dom.window };
}

describe('homepage copy (Option B)', () => {
  it('has the headline and the intro paragraph verbatim', () => {
    const { doc } = page();
    expect(doc.querySelector('h1').textContent).toBe(HEADLINE);
    expect(doc.querySelector('.intro').textContent).toBe(INTRO);
    expect(doc.querySelector('.intro strong').textContent).toBe('vdocmd');
    expect(doc.querySelector('.brand img').getAttribute('src')).toBe('icons/icon-192.png');
  });
  it('README features the same headline and intro', () => {
    const readme = readFileSync(join(root, 'README.md'), 'utf8');
    expect(readme).toContain(HEADLINE);
    expect(readme).toContain(INTRO_MD);
  });
  it('has the Open Viewer, Install App and GitHub calls to action', () => {
    const { doc } = page();
    const cta = doc.querySelector('.cta');
    expect(cta.querySelector('a[href="vdocmd-viewer.html"]').textContent.trim()).toBe('Open Viewer');
    expect(cta.querySelector('button#install').textContent.trim()).toBe('Install App');
    expect(cta.querySelector('a[href="https://github.com/justengel/vdocmd"]').textContent.trim()).toBe('GitHub');
  });
  it('has the four feature cards', () => {
    const { doc } = page();
    const titles = [...doc.querySelectorAll('#features .feature h3')].map((h) => h.textContent);
    expect(titles).toHaveLength(4);
    expect(titles.join(' | ')).toMatch(/Plain text, rich UI \| 1-click install, double-click to open \| 100% local and offline \| Custom themes and extensions/);
    const text = doc.getElementById('features').textContent.toLowerCase();
    for (const w of ['cards', 'tabs', 'collapsibles', 'trees', 'charts', 'reload', 'never uploaded', 'wi-fi off', 'settings', 'sandboxed']) expect(text, w).toContain(w);
  });
});

describe('homepage build and web app wiring', () => {
  it('links every hosted sample, and each one exists in the hosted build', () => {
    const { doc } = page();
    const hrefs = [...doc.querySelectorAll('#samples a.sample')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(SAMPLES);
    for (const a of doc.querySelectorAll('#samples a.sample')) expect(a.querySelector('p').textContent.length, a.href).toBeGreaterThan(20);
    for (const f of SAMPLES) expect(existsSync(join(dist, f)), f).toBe(true);
    for (const f of ['manifest.webmanifest', 'sw.js', 'icons/icon-192.png', 'vdocmd-for-agents.md', 'llms.txt']) expect(existsSync(join(dist, f)), f).toBe(true);
  });
  it('links the manifest and registers sw.js; the service worker precaches the homepage', () => {
    expect(html).toContain('<link rel="manifest" href="manifest.webmanifest">');
    expect(html).toMatch(/navigator\.serviceWorker\.register\('sw\.js'\)/);
    const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
    expect(sw).toMatch(/const PRECACHE = \[[^\]]*"index\.html"/);
    expect(readFileSync(join(dist, 'index.html'), 'utf8')).toBe(html);
  });
  it('is self-contained with a strict CSP: its one script and one style allowed by hash, nothing external', () => {
    const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
    expect(scripts).toHaveLength(1);
    expect(styles).toHaveLength(1);
    expect(csp).toBe(`default-src 'none'; script-src 'sha256-${b64(scripts[0])}'; style-src 'sha256-${b64(styles[0])}'; img-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'`);
    expect(html).not.toMatch(/<script[^>]+src=|<link[^>]+stylesheet|@import|url\(|\sstyle=|\son[a-z]+=/i);
    expect(html).toMatch(/prefers-color-scheme:\s*dark/);
    expect(html).toContain('name="viewport"');
  });
});

describe('Install App button', () => {
  it('opens the browser install prompt when the browser offers it', async () => {
    const { doc, win } = page();
    let prompted = 0;
    const ev = new win.Event('beforeinstallprompt', { cancelable: true });
    ev.prompt = () => { prompted++; };
    ev.userChoice = Promise.resolve({ outcome: 'accepted' });
    win.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    doc.getElementById('install').click();
    expect(prompted).toBe(1);
    await new Promise((r) => setTimeout(r, 10));
    expect(doc.getElementById('install-note').textContent).toMatch(/installed/);
  });
  it('without an install prompt, explains the address-bar Install icon and the menu', () => {
    const { doc } = page();
    doc.getElementById('install').click();
    const note = doc.getElementById('install-note');
    expect(note.hidden).toBe(false);
    expect(note.textContent).toMatch(/Install icon in the address bar/);
    expect(note.textContent).toMatch(/menu/);
  });
  it('inside the installed app, says it is already installed', () => {
    const { doc } = page({ standalone: true });
    doc.getElementById('install').click();
    expect(doc.getElementById('install-note').textContent).toMatch(/already installed/);
  });
  it('after appinstalled, says so', () => {
    const { doc, win } = page();
    win.dispatchEvent(new win.Event('appinstalled'));
    expect(doc.getElementById('install-note').textContent).toMatch(/is installed/);
  });
});
