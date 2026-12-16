// V2 extensions stage 2: local extensions (CLI, launcher pages, browser
// extension build), lazy Mermaid on hosted pages, the lite viewer, the
// vd-chart table view, and the static self-description in built pages.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, writeFileSync, mkdtempSync, existsSync, appendFileSync, cpSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { packExtension, addExtension, listExtensions, removeExtension, readInstalled, localPageParts, documentExtensionNames, checkPackage, extensionsDir, PACKAGE_FORMAT } from '../src/local-extensions-node.js';
import { validateManifest } from '../src/extensions.js';
import { buildViewer, buildDocumentPage } from '../scripts/build-viewer.js';
import { buildExtension } from '../scripts/build-extension.js';

const root = resolve(__dirname, '..');
const FIX = join(root, 'tests', 'fixtures', 'extensions');
const sha = (t) => 'sha256-' + createHash('sha256').update(t, 'utf8').digest('base64');

describe('local extensions on this machine (vdocmd ext)', () => {
  let dir;
  let pkgFile;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'vdocmd-local-'));
    const pkg = await packExtension(join(FIX, 'acme-echo'));
    pkgFile = join(dir, 'acme-echo.vdocmd-ext.json');
    writeFileSync(pkgFile, JSON.stringify(pkg));
  }, 30000);
  it('the data folder is outside the install folder, with an override', () => {
    expect(extensionsDir({ VDOCMD_EXTENSIONS_DIR: '/x/y' }, 'linux')).toBe(resolve('/x/y'));
    expect(extensionsDir({ XDG_DATA_HOME: '/d' }, 'linux')).toBe(join('/d', 'vdocmd-extensions'));
    expect(extensionsDir({ LOCALAPPDATA: 'C:/L' }, 'win32')).toBe(join('C:/L', 'vdocmd-extensions'));
  });
  it('pack makes one data file; add checks it and records the hash; never runs it', async () => {
    const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));
    expect(pkg.format).toBe(PACKAGE_FORMAT);
    expect(pkg.code).toContain('__vdocmdExtDefine');
    const d = join(dir, 'store');
    const r = await addExtension(pkgFile, { dir: d });
    expect(r.hash).toBe(sha(pkg.code));
    expect(readFileSync(join(d, 'acme-echo', 'sha256'), 'utf8').trim()).toBe(r.hash);
    expect(listExtensions({ dir: d })).toEqual([{ name: 'acme-echo', version: '1.0.0', changed: false, ok: true }]);
    expect(readInstalled('acme-echo', { dir: d }).entry.manifest.isolation).toBe('frame');
    // a folder works too
    await addExtension(join(FIX, 'acme-frame'), { dir: d });
    expect(listExtensions({ dir: d }).map((e) => e.name)).toEqual(['acme-echo', 'acme-frame']);
    removeExtension('acme-frame', { dir: d });
    expect(listExtensions({ dir: d }).map((e) => e.name)).toEqual(['acme-echo']);
    expect(() => removeExtension('../etc', { dir: d })).toThrow(/not an extension name/);
  });
  it('one name, one syntax: a different extension under an installed name is refused unless --replace', async () => {
    const d = join(dir, 'dup');
    await addExtension(pkgFile, { dir: d });
    await addExtension(pkgFile, { dir: d }); // the same code again is fine
    const other = JSON.parse(readFileSync(pkgFile, 'utf8'));
    other.code += '\n;';
    const f = join(dir, 'other.vdocmd-ext.json');
    writeFileSync(f, JSON.stringify(other));
    await expect(addExtension(f, { dir: d })).rejects.toThrow(/already installed; give your extension its own name/);
    await addExtension(f, { dir: d, replace: true });
    expect(readInstalled('acme-echo', { dir: d }).code.endsWith(';')).toBe(true);
  });
  it('refuses bad packages: format, vd- names, script breakouts, loading CSS', () => {
    const base = JSON.parse(readFileSync(pkgFile, 'utf8'));
    expect(() => checkPackage({ ...base, format: 'x' })).toThrow(/format/);
    expect(() => checkPackage({ ...base, manifest: { ...base.manifest, name: 'vd-echo' } })).toThrow(/manifest/);
    expect(() => checkPackage({ ...base, code: 'x<\/script><script>alert(1)' })).toThrow(/script/);
    expect(() => checkPackage({ ...base, css: '@import url(https://e.example/x.css);' })).toThrow(/CSS/);
  });
  it('a changed code file is detected (W606) and left out of pages', async () => {
    const d = join(dir, 'tamper');
    await addExtension(pkgFile, { dir: d });
    appendFileSync(join(d, 'acme-echo', 'code.js'), ';alert(1)');
    const r = readInstalled('acme-echo', { dir: d });
    expect(r.changed).toBe(true);
    expect(r.code).toBe(null);
    const parts = localPageParts('::: acme-echo\n- a\n:::\n', { dir: d });
    expect(parts.head).toContain('"changed":true');
    expect(parts.head).not.toContain('vdocmd-local-code-acme-echo');
    expect(parts.hashes).toEqual([]);
  });
  it('pages embed only the extensions the document names, allowed by hash in the CSP', async () => {
    const d = join(dir, 'page');
    await addExtension(pkgFile, { dir: d });
    await addExtension(join(FIX, 'acme-frame'), { dir: d });
    expect(documentExtensionNames('::: acme-echo\n:::\n::: {block=acme-frame}\n:::\n::: cards\n:::\n')).toEqual(['acme-echo', 'acme-frame']);
    const doc = join(dir, 'doc.vdocmd');
    writeFileSync(doc, '# T\n\n::: acme-echo\n- a\n:::\n');
    const html = await buildDocumentPage(doc, { local: true, localDir: d });
    expect(html).toContain('<script type="application/json" id="vdocmd-local-extensions">');
    expect(html).toContain('id="vdocmd-local-code-acme-echo"');
    expect(html).not.toContain('acme-frame');
    const csp = /script-src ([^;]*)/.exec(html)[1];
    expect(csp).toContain("'" + readInstalled('acme-echo', { dir: d }).entry.hash + "'");
    expect(csp).not.toMatch(/unsafe/);
    // without local: nothing local
    expect(await buildDocumentPage(doc, {})).not.toContain('<script type="application/json" id="vdocmd-local-extensions">');
  }, 60000);
});

describe('manifest tableView and example', () => {
  const good = () => ({ name: 'acme-t', version: '1.0.0', vdocmdApi: 2, entry: 'acme-t.js', props: { table: { type: 'boolean', default: true } }, body: ['table'] });
  it('tableView must name a boolean prop', () => {
    expect(validateManifest({ ...good(), tableView: 'table' }).ok).toBe(true);
    expect(validateManifest({ ...good(), tableView: 'nope' }).ok).toBe(false);
    expect(validateManifest({ ...good(), props: { table: { type: 'string' } }, tableView: 'table' }).ok).toBe(false);
  });
  it('example is optional text', () => {
    expect(validateManifest({ ...good(), example: '::: acme-t\n:::' }).manifest.example).toBe('::: acme-t\n:::');
    expect(validateManifest({ ...good(), example: 3 }).ok).toBe(false);
  });
});

describe('Mermaid: lazy on hosted pages, left out of the lite viewer', () => {
  let single;
  let hosted;
  beforeAll(async () => {
    single = await buildViewer({ quiet: true, write: false });
    hosted = await buildViewer({ quiet: true, write: false, siteUrl: 'https://example.github.io/vdocmd/' });
  }, 120000);
  const get = (out, n) => (out.find((o) => o.name === n) || {}).html;
  it('hosted pages carry a data-src holder with SRI instead of the library', () => {
    const h = get(hosted, 'vdocmd-viewer.html');
    expect(h.length).toBeLessThan(600000);
    expect(h).toMatch(/<script type="text\/plain" id="vdocmd-mermaid" data-src="https:\/\/example\.github\.io\/vdocmd\/vdocmd-mermaid\.js" data-integrity="sha256-[A-Za-z0-9+/]{43}="><\/script>/);
    expect(get(hosted, 'vdocmd-viewer-lite.html')).toBeUndefined();
  });
  it('the full single-file viewer embeds it; the lite one has no Mermaid at all', () => {
    const full = get(single, 'vdocmd-viewer.html');
    const lite = get(single, 'vdocmd-viewer-lite.html');
    expect(full.length).toBeGreaterThan(5000000);
    expect(lite.length).toBeLessThan(600000);
    expect(lite).not.toContain('id="vdocmd-mermaid"');
    const csp = /script-src ([^;]*)/.exec(lite)[1];
    expect(csp).not.toMatch(/unsafe|https?:/);
  });
  it('every built page has the static self-description and a help link', () => {
    for (const out of [single, hosted]) {
      const h = get(out, 'vdocmd-viewer.html');
      const m = /<script type="application\/json" id="vdocmd-describe">([^<]*)<\/script>/.exec(h);
      expect(m).not.toBe(null);
      const d = JSON.parse(m[1].replace(/\ue000/g, ''));
      expect(d.format).toBe('vdocmd');
      expect(d.extensions.map((e) => e.name)).toContain('vd-chart');
      expect(h).toMatch(/<link rel="help" href="https:\/\/[^"]+vdocmd-for-agents\.md">/);
    }
  });
});

describe('browser extension build (stage 2)', () => {
  // its own folder: extensions.test.js builds the extension in parallel
  const out = mkdtempSync(join(tmpdir(), 'vdocmd-ext-stage2-'));
  beforeAll(async () => { await buildExtension({ outDir: out }); }, 120000);
  afterAll(() => rmSync(out, { recursive: true, force: true }));
  it('packages the built-in extensions as files with a registry', () => {
    const reg = readFileSync(join(out, 'ext-registry.js'), 'utf8');
    expect(reg).toContain('ext/vdocmd-ext-vd-chart.js');
    expect(existsSync(join(out, 'ext', 'vdocmd-ext-vd-chart.js'))).toBe(true);
    expect(readFileSync(join(out, 'viewer.html'), 'utf8')).toContain('id="vdocmd-extensions"');
  });
  it('manifest: storage, options page, a sandbox page with no network', () => {
    const m = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
    expect(m.permissions).toEqual(['scripting', 'storage']);
    expect(m.options_page).toBe('options.html');
    expect(m.sandbox.pages).toEqual(['sandbox.html']);
    expect(m.content_security_policy.sandbox).toMatch(/default-src 'none'/);
    expect(m.content_security_policy.sandbox).not.toMatch(/connect-src|https?:/);
    expect(m.content_scripts[0].js).toEqual(['viewer-body.js', 'ext-registry.js', 'host.js', 'content.js']);
    expect(m.host_permissions).toEqual(['file:///*', 'https://raw.githubusercontent.com/*', 'https://gist.githubusercontent.com/*']);
    for (const f of ['host.js', 'options.html', 'options.js', 'sandbox.html', 'sandbox-load.js', 'sandbox-boot.js']) expect(existsSync(join(out, f)), f).toBe(true);
  });
  it('the options page refuses vd- names and names that are already installed without asking', () => {
    const o = readFileSync(join(out, 'options.js'), 'utf8');
    expect(o).toMatch(/\^vd-/);
    expect(o).toContain('already installed');
  });
});

describe('decisions from Justin (Dec 15, 2026)', () => {
  it('vd-chart has no table-size limit or warning', async () => {
    const { lint } = await import('../src/index.js');
    const { chartData } = await import('../extensions/vd-chart/vd-chart.js');
    const rows = Array.from({ length: 2000 }, (_, i) => '| R' + i + ' | ' + i + ' |').join('\n');
    expect(lint('::: vd-chart\n| Row | Value |\n|---|---|\n' + rows + '\n:::\n')).toEqual([]);
    const head = ['Row', 'Value'];
    expect(chartData({ head, rows: Array.from({ length: 2000 }, (_, i) => ['R' + i, String(i)]) }, {}).rows.length).toBe(2000);
  });
  it('vd-chart: Chart / Table toggle on by default, table=false turns it off', async () => {
    const m = JSON.parse(readFileSync(join(root, 'extensions', 'vd-chart', 'vdocmd-extension.json'), 'utf8'));
    expect(m.tableView).toBe('table');
    expect(m.props.table).toEqual(expect.objectContaining({ type: 'boolean', default: true }));
    const { render } = await import('../src/index.js');
    const t = '| Q | R |\n|---|---|\n| Q1 | 1 |\n';
    expect(render('::: vd-chart\n' + t + ':::\n').extensions[0].props.table).toBe(true);
    expect(render('::: vd-chart table=false\n' + t + ':::\n').extensions[0].props.table).toBe(false);
  });
  it('the site URL is one constant (src/site.js)', async () => {
    const { readdirSync, statSync } = await import('node:fs');
    const walk = (d) => readdirSync(join(root, d)).flatMap((f) => (statSync(join(root, d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
    const files = ['src', 'scripts', 'bin', 'viewer', 'extension', 'extensions'].flatMap(walk).filter((f) => /\.(js|html|json)$/.test(f));
    const hits = files.filter((f) => readFileSync(join(root, f), 'utf8').includes('vdocmd.com'));
    expect(hits).toEqual([join('src', 'site.js')]);
  });
});

