// Settings > Import theme and Settings > Install extension (decision
// settings-installed-extensions). Themes go through the same theme validator
// as every theme file; extensions are packages (NAME.vdocmd-ext.json) checked
// with the same package check as `vdocmd ext add`, installed only after a
// warning dialog, stored in this browser and run only in the sandboxed frame
// page of the hosted viewer. Documents, links, URL parameters, dropped and
// opened files never install or load extension code.
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, webcrypto } from 'node:crypto';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer } from '../scripts/build-viewer.js';
import { checkThemeImport } from '../src/themes.js';
import { packExtension } from '../src/local-extensions-node.js';
import { FRAME_LOADER, FRAME_BOOT, USER_FRAME_FILE } from '../src/ext-frame.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FX = join(root, 'tests', 'fixtures', 'extensions');
const SITE = 'http://localhost/';
const WARNING = 'Extensions can run JavaScript code. vdoc Markdown runs them in a sandboxed frame that cannot read your files or this page, but only install extensions you wrote yourself or fully trust.';
const ocean = readFileSync(join(root, 'docs', 'samples', 'ocean.theme.json'), 'utf8');
const sha = (t) => 'sha256-' + createHash('sha256').update(t, 'utf8').digest('base64');

const dist = mkdtempSync(join(tmpdir(), 'vdocmd-install-test-'));
let hosted; // hosted build on disk (CI variant): { page name -> html }
let single; // single-file build in memory
let operator; // hosted build with an operator extension named acme-echo
let off; // hosted build with --local-extensions off
let pkgFrame; // package text for acme-frame
let pkgEcho; // package text for acme-echo
afterAll(() => rmSync(dist, { recursive: true, force: true }));
beforeAll(async () => {
  await buildViewer({ quiet: true, siteUrl: SITE, localExtensions: 'opt-in', outDir: dist });
  hosted = { 'vdocmd-viewer.html': readFileSync(join(dist, 'vdocmd-viewer.html'), 'utf8'), 'design-review.html': readFileSync(join(dist, 'design-review.html'), 'utf8') };
  single = Object.fromEntries((await buildViewer({ quiet: true, write: false })).map((o) => [o.name, o.html]));
  operator = Object.fromEntries((await buildViewer({ quiet: true, write: false, siteUrl: SITE, extensions: [join(FX, 'acme-echo')] })).map((o) => [o.name, o.html]));
  off = Object.fromEntries((await buildViewer({ quiet: true, write: false, siteUrl: SITE, localExtensions: 'off' })).map((o) => [o.name, o.html]));
  pkgFrame = JSON.stringify(await packExtension(join(FX, 'acme-frame')));
  pkgEcho = JSON.stringify(await packExtension(join(FX, 'acme-echo')));
}, 240000);

const open = [];
afterEach(() => { while (open.length) open.pop().window.close(); });

function view(html, { stored = {}, url = SITE + 'vdocmd-viewer.html' } = {}) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url,
    virtualConsole: vc,
    beforeParse(win) {
      for (const [k, v] of Object.entries(stored)) win.localStorage.setItem(k, v);
      // jsdom has no SubtleCrypto; the hosted page (https) has it
      Object.defineProperty(win.crypto, 'subtle', { value: webcrypto.subtle, configurable: true });
      if (!win.TextEncoder) win.TextEncoder = TextEncoder;
    },
  });
  open.push(dom);
  const doc = dom.window.document;
  if (doc.documentElement.getAttribute('data-vd-ready') !== 'true' && !doc.getElementById('vd-empty')) throw new Error('viewer did not boot: ' + errors.join(' | '));
  return { dom, doc, win: dom.window, errors };
}

const until = async (fn, ms = 4000) => {
  const t = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - t > ms) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 10));
  }
};

function pickFiles(win, input, files) {
  Object.defineProperty(input, 'files', { configurable: true, value: files });
  input.dispatchEvent(new win.Event('change'));
}
const file = (win, name, text) => new win.File([text], name, { type: 'application/json' });
const message = (doc) => (doc.getElementById('vd-message').hidden ? '' : doc.getElementById('vd-message').textContent);
const installed = (win) => JSON.parse(win.localStorage.getItem('vdocmd:extensions') || '[]');

// ---------------------------------------------------------------------------

describe('theme import: the same theme validator as every theme file', () => {
  it('accepts a good NAME.theme.json and keeps the file JSON', () => {
    const t = checkThemeImport('ocean.theme.json', ocean);
    expect(t.name).toBe('ocean');
    expect(t.json).toEqual(JSON.parse(ocean));
    expect(checkThemeImport('Brand_2.json', '{"accent":"#0b6bcb"}').name).toBe('brand_2');
  });
  it('rejects invalid files: bad JSON, not an object, no tokens, bad file names', () => {
    expect(() => checkThemeImport('x.theme.json', '{nope')).toThrow(/not valid JSON/);
    expect(() => checkThemeImport('x.theme.json', '[1,2]')).toThrow(/JSON object/);
    expect(() => checkThemeImport('x.theme.json', '{"description":"empty"}')).toThrow(/no tokens/);
    expect(() => checkThemeImport('../x.theme.json', '{"accent":"#000"}')).toThrow(/theme file name/);
    expect(() => checkThemeImport('x.css', '{"accent":"#000"}')).toThrow(/theme file name/);
  });
  it('rejects unsafe or unknown values instead of keeping part of the file', () => {
    expect(() => checkThemeImport('x.theme.json', JSON.stringify({ bg: 'red;}body{background:url(https://evil.example/x)}' }))).toThrow(/not a color/);
    expect(() => checkThemeImport('x.theme.json', JSON.stringify({ accent: '#0b6bcb', css: 'body{display:none}' }))).toThrow(/unknown token "css"/);
    expect(() => checkThemeImport('x.theme.json', JSON.stringify({ font: 'x;}</style><script>alert(1)</script>' }))).toThrow(/font/);
    expect(() => checkThemeImport('x.theme.json', JSON.stringify({ radius: 'expression(alert(1))' }))).toThrow(/radius/);
    expect(() => checkThemeImport('x.theme.json', JSON.stringify({ classes: { brand: { background: 'url(javascript:x)' } } }))).toThrow(/not a color/);
    expect(() => checkThemeImport('x.theme.json', JSON.stringify({ dark: { bg: 'url(x)' } }))).toThrow(/"dark"/);
  });
  it('contrast adjustments are not errors', () => {
    const t = checkThemeImport('pale.theme.json', JSON.stringify({ text: '#eeeeee' }));
    expect(t.warnings.join(' ')).toMatch(/contrast floor; adjusted/);
  });
  it('rejects built-in theme names and aliases', () => {
    for (const n of ['clean', 'slate', 'warm', 'dark', 'default', 'light', 'Clean']) {
      expect(() => checkThemeImport(n + '.theme.json', '{"accent":"#0b6bcb"}'), n).toThrow(/built-in theme name/);
    }
  });
});

describe('Settings > Import theme', () => {
  it('imports, stores, lists and selects a theme; it survives a reload; Remove takes it away', async () => {
    const { doc, win } = view(single['vdocmd-viewer.html']);
    const btn = doc.getElementById('vd-add-theme');
    expect(btn.textContent).toBe('Import theme');
    expect(btn.hidden).toBe(false);
    pickFiles(win, doc.getElementById('vd-theme-file'), [file(win, 'ocean.theme.json', ocean)]);
    await until(() => win.localStorage.getItem('vdocmd:themes'));
    expect(JSON.parse(win.localStorage.getItem('vdocmd:themes'))).toEqual({ ocean: JSON.parse(ocean) });
    const sel = doc.getElementById('vd-theme');
    expect([...sel.options].map((o) => o.value)).toContain('ocean');
    const list = doc.getElementById('vd-theme-list');
    expect(list.hidden).toBe(false);
    expect(list.textContent).toContain('ocean');
    sel.value = 'ocean';
    sel.dispatchEvent(new win.Event('change'));
    expect(doc.documentElement.getAttribute('data-vd-theme')).toBe('ocean');
    expect(doc.getElementById('vd-file-themes').textContent).toContain('[data-vd-theme="ocean"]');

    // a reload of this or any other page of the viewer keeps it
    const stored = { 'vdocmd:themes': win.localStorage.getItem('vdocmd:themes'), 'vdocmd:theme': 'ocean' };
    const again = view(single['design-review.html'], { stored });
    expect([...again.doc.getElementById('vd-theme').options].map((o) => o.value)).toContain('ocean');
    expect(again.doc.documentElement.getAttribute('data-vd-theme')).toBe('ocean');
    expect(again.doc.getElementById('vd-theme-list').textContent).toContain('ocean');

    // Remove: storage, the theme list, the selector and the selection
    const rm = again.doc.querySelector('#vd-theme-list button');
    expect(rm.textContent).toBe('Remove');
    rm.click();
    expect(again.win.localStorage.getItem('vdocmd:themes')).toBeNull();
    expect(again.win.localStorage.getItem('vdocmd:theme')).toBeNull();
    expect([...again.doc.getElementById('vd-theme').options].map((o) => o.value)).not.toContain('ocean');
    expect(again.doc.getElementById('vd-theme-list').hidden).toBe(true);
    expect(again.doc.documentElement.getAttribute('data-vd-theme')).not.toBe('ocean');
  });
  it('refuses built-in names and unsafe values with a message, storing nothing', async () => {
    const { doc, win } = view(single['vdocmd-viewer.html']);
    pickFiles(win, doc.getElementById('vd-theme-file'), [file(win, 'clean.theme.json', '{"accent":"#0b6bcb"}')]);
    await until(() => message(doc));
    expect(message(doc)).toMatch(/clean\.theme\.json” was not imported: "clean" is a built-in theme name/);
    pickFiles(win, doc.getElementById('vd-theme-file'), [file(win, 'evil.theme.json', JSON.stringify({ bg: '#fff;}*{background:url(https://evil.example/)}' }))]);
    await until(() => /evil/.test(message(doc)));
    expect(message(doc)).toMatch(/not a color/);
    expect(win.localStorage.getItem('vdocmd:themes')).toBeNull();
    expect(doc.getElementById('vd-file-themes').textContent).not.toMatch(/evil|url\(/);
  });
  it('a stored built-in name (written by an older page) is ignored', () => {
    const { doc } = view(single['vdocmd-viewer.html'], { stored: { 'vdocmd:themes': JSON.stringify({ clean: { accent: '#ff0000' } }) } });
    expect(doc.getElementById('vd-theme-list').hidden).toBe(true);
    expect(doc.getElementById('vd-file-themes').textContent).not.toContain('[data-vd-theme="clean"]');
  });
});

// ---------------------------------------------------------------------------

describe('Settings > Install extension: availability and the hosted CSP', () => {
  it('is offered on the hosted viewer only, not on single-file pages or when local extensions are off', () => {
    expect(view(hosted['vdocmd-viewer.html']).doc.getElementById('vd-ext-group').hidden).toBe(false);
    expect(view(single['vdocmd-viewer.html']).doc.getElementById('vd-ext-group').hidden).toBe(true);
    expect(view(off['vdocmd-viewer.html']).doc.getElementById('vd-ext-group').hidden).toBe(true);
  });
  it('the main page CSP only adds framing of the frame page by exact URL; no eval, no extra scripts', () => {
    const csp = hosted['vdocmd-viewer.html'].match(/Content-Security-Policy" content="([^"]+)"/)[1];
    expect(csp.split('; ')).toContain('frame-src ' + SITE + USER_FRAME_FILE);
    expect(csp).not.toContain('unsafe-eval');
    const scriptSrc = /script-src ([^;]*)/.exec(csp)[1];
    expect(scriptSrc).not.toMatch(/unsafe|\*|'self'/);
    expect(scriptSrc.split(' ').filter((s) => s.startsWith('http'))).toEqual([SITE + 'ext/vdocmd-ext-vd-chart.js', SITE + 'vdocmd-mermaid.js']);
    expect(single['vdocmd-viewer.html']).not.toContain('frame-src');
    expect(single['vdocmd-viewer.html']).not.toContain('"userFrame"');
  });
  it('the frame page has its own strict CSP: no network, the loader and bootstrap by hash, eval only there', () => {
    const page = readFileSync(join(dist, USER_FRAME_FILE), 'utf8');
    const csp = page.match(/Content-Security-Policy" content="([^"]+)"/)[1];
    expect(csp).toBe("default-src 'none'; script-src '" + sha(FRAME_LOADER) + "' '" + sha(FRAME_BOOT) + "' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'");
    expect(page).not.toMatch(/connect-src|<script src|<link|<iframe/);
    const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
    expect(sw).toContain('"' + USER_FRAME_FILE + '"');
  });
  it('the frame page runs nothing unless it is in a sandboxed (opaque-origin) frame', async () => {
    const page = readFileSync(join(dist, USER_FRAME_FILE), 'utf8');
    const dom = new JSDOM(page, { runScripts: 'dangerously', url: SITE + USER_FRAME_FILE });
    open.push(dom);
    dom.window.postMessage({ type: 'vdocmd-ext-render', code: 'window.__ran = 1' }, '*');
    await new Promise((r) => setTimeout(r, 50));
    expect(dom.window.__ran).toBeUndefined();
  });
});

async function installFlow(html, pkgText, fileName, { confirm = true, stored = {} } = {}) {
  const v = view(html, { stored });
  const { doc, win } = v;
  pickFiles(win, doc.getElementById('vd-ext-file'), [file(win, fileName, pkgText)]);
  const dlg = doc.getElementById('vd-ext-confirm');
  const shown = await until(() => dlg.open || dlg.hasAttribute('open') || message(doc), 4000);
  void shown;
  return v;
}

describe('Settings > Install extension: confirm, store, toggle, remove', () => {
  it('shows the script warning with the name and blocks; Cancel installs nothing', async () => {
    const { doc, win } = await installFlow(hosted['vdocmd-viewer.html'], pkgFrame, 'acme-frame.vdocmd-ext.json');
    const dlg = doc.getElementById('vd-ext-confirm');
    expect(dlg.hasAttribute('open')).toBe(true);
    expect(dlg.textContent.replace(/\s+/g, ' ')).toContain(WARNING);
    expect(doc.getElementById('vd-ext-confirm-name').textContent).toMatch(/^acme-frame 1\.0\.0/);
    expect(doc.getElementById('vd-ext-confirm-blocks').textContent).toBe('::: acme-frame');
    expect(win.localStorage.getItem('vdocmd:extensions')).toBeNull();
    doc.getElementById('vd-ext-cancel').click();
    await until(() => message(doc));
    expect(message(doc)).toMatch(/acme-frame was not installed/);
    expect(dlg.hasAttribute('open')).toBe(false);
    expect(win.localStorage.getItem('vdocmd:extensions')).toBeNull();
  });
  it('Install stores it with its SHA-256; it is listed, can be turned off and on, and removed', async () => {
    const { doc, win } = await installFlow(hosted['vdocmd-viewer.html'], pkgFrame, 'acme-frame.vdocmd-ext.json');
    doc.getElementById('vd-ext-install').click();
    await until(() => installed(win).length);
    const [rec] = installed(win);
    const pkg = JSON.parse(pkgFrame);
    expect(rec.manifest.name).toBe('acme-frame');
    expect(rec.manifest.isolation).toBe('frame');
    expect(rec.code).toBe(pkg.code);
    expect(rec.hash).toBe(sha(pkg.code));
    expect(rec.enabled).toBe(true);
    expect(message(doc)).toMatch(/Installed acme-frame 1\.0\.0/);
    const box = doc.querySelector('#vd-ext-list input[data-vd-ext="acme-frame"]');
    expect(box.checked).toBe(true);
    box.checked = false;
    box.dispatchEvent(new win.Event('change'));
    expect(installed(win)[0].enabled).toBe(false);
    // a reload keeps it (turned off)
    const again = view(hosted['vdocmd-viewer.html'], { stored: { 'vdocmd:extensions': win.localStorage.getItem('vdocmd:extensions') } });
    const box2 = again.doc.querySelector('#vd-ext-list input[data-vd-ext="acme-frame"]');
    expect(box2.checked).toBe(false);
    box2.checked = true;
    box2.dispatchEvent(new again.win.Event('change'));
    expect(installed(again.win)[0].enabled).toBe(true);
    again.doc.querySelector('#vd-ext-list button').click();
    expect(installed(again.win)).toEqual([]);
    expect(again.doc.getElementById('vd-ext-list').textContent).toContain('No extensions installed.');
  });
  it('one name, one syntax (W607): a name the viewer already has is refused at install time', async () => {
    // the operator's own acme-echo
    const a = await installFlow(operator['vdocmd-viewer.html'], pkgEcho, 'acme-echo.vdocmd-ext.json');
    expect(a.doc.getElementById('vd-ext-confirm').hasAttribute('open')).toBe(false);
    expect(message(a.doc)).toMatch(/W607: the name acme-echo is already taken by the viewer's own extension/);
    expect(a.win.localStorage.getItem('vdocmd:extensions')).toBeNull();
    // one installed already (even turned off)
    const rec = { manifest: { ...JSON.parse(pkgFrame).manifest, isolation: 'frame' }, code: JSON.parse(pkgFrame).code, css: '', hash: sha(JSON.parse(pkgFrame).code), enabled: false };
    const b = await installFlow(hosted['vdocmd-viewer.html'], pkgFrame, 'acme-frame.vdocmd-ext.json', { stored: { 'vdocmd:extensions': JSON.stringify([rec]) } });
    expect(message(b.doc)).toMatch(/W607: an extension named acme-frame is already installed/);
    expect(installed(b.win)).toHaveLength(1);
    // built-in names are reserved (vd-)
    const pkg = JSON.parse(pkgFrame);
    pkg.manifest.name = 'vd-chart';
    const c = await installFlow(hosted['vdocmd-viewer.html'], JSON.stringify(pkg), 'vd-chart.vdocmd-ext.json');
    expect(message(c.doc)).toMatch(/not installed: manifest:[\s\S]*reserved/);
    expect(c.win.localStorage.getItem('vdocmd:extensions')).toBeNull();
  });
  it('refuses files that are not packages, and packages with code that could break out', async () => {
    const a = await installFlow(hosted['vdocmd-viewer.html'], '{"format":"other"}', 'x.vdocmd-ext.json');
    expect(message(a.doc)).toMatch(/not a vdocmd extension package/);
    const pkg = JSON.parse(pkgFrame);
    pkg.code += '/*<' + '/script>*/';
    const b = await installFlow(hosted['vdocmd-viewer.html'], JSON.stringify(pkg), 'acme-frame.vdocmd-ext.json');
    expect(message(b.doc)).toMatch(/code may not contain/);
    const pkg2 = JSON.parse(pkgFrame);
    pkg2.css = 'p{background:url(https://evil.example/)}';
    const c = await installFlow(hosted['vdocmd-viewer.html'], JSON.stringify(pkg2), 'acme-frame.vdocmd-ext.json');
    expect(message(c.doc)).toMatch(/CSS may not load anything/);
    for (const v of [a, b, c]) expect(v.win.localStorage.getItem('vdocmd:extensions')).toBeNull();
  });
});

// ---------------------------------------------------------------------------

const DOC = '# Report\n\n::: acme-frame\n### Numbers\n\n| A | B |\n|---|---|\n| 1 | 2 |\n:::\n';
function record(pkgText, extra = {}) {
  const p = JSON.parse(pkgText);
  return { manifest: { ...p.manifest, isolation: 'frame' }, code: p.code, css: p.css || '', hash: sha(p.code), enabled: true, ...extra };
}
async function openDoc(v, name = 'report.vdocmd', text = DOC) {
  pickFiles(v.win, v.doc.getElementById('vd-file'), [new v.win.File([text], name, { type: 'text/plain' })]);
  await until(() => v.doc.querySelector('#vd-doc [data-ext="acme-frame"]'));
}

describe('installed extensions run only in the sandboxed frame page', () => {
  it('a block of an installed extension mounts a sandbox="allow-scripts" frame of the frame page; no code enters the viewer page', async () => {
    const v = view(hosted['vdocmd-viewer.html'], { stored: { 'vdocmd:extensions': JSON.stringify([record(pkgFrame)]) } });
    await openDoc(v);
    const frame = await until(() => v.doc.querySelector('#vd-doc iframe.vd-ext-frame'));
    expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
    expect(frame.getAttribute('src')).toBe(SITE + USER_FRAME_FILE);
    expect(frame.hasAttribute('srcdoc')).toBe(false);
    const code = JSON.parse(pkgFrame).code;
    for (const s of v.doc.querySelectorAll('script')) expect(s.textContent.includes(code)).toBe(false);
    expect(v.doc.documentElement.outerHTML).not.toContain(code);
    expect(v.doc.querySelector('p.framed')).toBeNull();
  });
  it('turned off: the block stays plain content and no frame is made', async () => {
    const v = view(hosted['vdocmd-viewer.html'], { stored: { 'vdocmd:extensions': JSON.stringify([record(pkgFrame, { enabled: false })]) } });
    await openDoc(v);
    await new Promise((r) => setTimeout(r, 50));
    expect(v.doc.querySelector('#vd-doc iframe')).toBeNull();
  });
  it('changed stored code (hash mismatch) does not run: W606, no frame', async () => {
    const tampered = record(pkgFrame);
    tampered.code += ';window.top.__x=1';
    const v = view(hosted['vdocmd-viewer.html'], { stored: { 'vdocmd:extensions': JSON.stringify([tampered]) } });
    await openDoc(v);
    const el = await until(() => v.doc.querySelector('#vd-doc [data-ext="acme-frame"][data-ext-state="failed"]'));
    expect(el.textContent).toMatch(/W606/);
    expect(v.doc.querySelector('#vd-doc iframe')).toBeNull();
  });
  it('single-file pages ignore stored extensions (they have no frame page)', async () => {
    const v = view(single['vdocmd-viewer.html'], { stored: { 'vdocmd:extensions': JSON.stringify([record(pkgFrame)]) } });
    await openDoc(v);
    await new Promise((r) => setTimeout(r, 50));
    expect(v.doc.querySelector('#vd-doc iframe')).toBeNull();
  });
});

describe('documents, links, URL parameters, drops and + Open never install or load extension code', () => {
  const pkgDoc = () => '# Install me\n\n```json\n' + pkgFrame + '\n```\n\n[install](?install=acme-frame) [ext](#ext=acme-frame)\n';
  it('a document that carries a package, links and a block name installs nothing', async () => {
    const v = view(hosted['vdocmd-viewer.html']);
    await openDoc(v, 'evil.vdocmd', pkgDoc() + '\n' + DOC);
    for (const a of v.doc.querySelectorAll('#vd-doc a')) a.click();
    await new Promise((r) => setTimeout(r, 50));
    expect(v.win.localStorage.getItem('vdocmd:extensions')).toBeNull();
    expect(v.doc.querySelector('#vd-doc iframe')).toBeNull();
    expect(v.doc.getElementById('vd-ext-confirm').hasAttribute('open')).toBe(false);
  });
  it('URL parameters and hashes install nothing', async () => {
    for (const q of ['?src=acme-frame.vdocmd-ext.json', '?install=' + encodeURIComponent(pkgFrame), '?ext=acme-frame#install', '#' + encodeURIComponent(pkgFrame)]) {
      const v = view(hosted['vdocmd-viewer.html'], { url: SITE + 'vdocmd-viewer.html' + q });
      await new Promise((r) => setTimeout(r, 30));
      expect(v.win.localStorage.getItem('vdocmd:extensions'), q).toBeNull();
      expect(v.doc.getElementById('vd-ext-confirm').hasAttribute('open'), q).toBe(false);
    }
  });
  it('a dropped or opened package is refused with a note, never installed', async () => {
    const v = view(hosted['vdocmd-viewer.html']);
    pickFiles(v.win, v.doc.getElementById('vd-file'), [file(v.win, 'acme-frame.vdocmd-ext.json', pkgFrame)]);
    await until(() => message(v.doc));
    expect(message(v.doc)).toMatch(/only installed from Settings > Install extension/);
    const drop = new v.win.Event('drop', { cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file(v.win, 'acme-frame.vdocmd-ext.json', pkgFrame)] } });
    v.win.dispatchEvent(drop);
    await new Promise((r) => setTimeout(r, 30));
    expect(v.win.localStorage.getItem('vdocmd:extensions')).toBeNull();
    expect(v.win.localStorage.getItem('vdocmd:themes')).toBeNull();
    expect(v.doc.getElementById('vd-ext-confirm').hasAttribute('open')).toBe(false);
  });
  it('the only write of installed extensions is behind the Install button of the warning dialog', () => {
    const main = readFileSync(join(root, 'viewer', 'main.js'), 'utf8');
    expect(main.match(/installExtension\(/g)).toHaveLength(1);
    const flow = main.slice(main.indexOf('export async function installExtensionFile'), main.indexOf('function initExtensionSettings'));
    expect(flow.indexOf('await confirmInstall(')).toBeGreaterThan(0);
    expect(flow.indexOf('await confirmInstall(')).toBeLessThan(flow.indexOf('installExtension('));
    expect(main.match(/installExtensionFile\(/g)).toHaveLength(2); // its definition and the #vd-ext-file handler
    const ext = readFileSync(join(root, 'viewer', 'extensions.js'), 'utf8');
    expect(ext.match(/setItem\(LS_INSTALLED/g)).toHaveLength(1);
    // the page registry never supplies installed (or local) code
    expect(ext).toContain("if (!e || (e.source !== 'builtin' && e.source !== 'operator')) continue;");
  });
});
