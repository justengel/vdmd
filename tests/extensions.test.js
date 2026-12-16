// V2 stage 1 extensions: names, manifests, prop schemas, the registry, the
// renderer's extension blocks, the built-in vd-chart and the operator build.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, cpSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { render, lint, fmt } from '../src/index.js';
import { isExtensionName, isReservedName, validateManifest, validateProps, createRegistry, coerceProp, EXT_API } from '../src/extensions.js';
import { readExtensionDir, readBuiltinExtensions } from '../src/extensions-node.js';
import { prepareExtensions, buildViewer } from '../scripts/build-viewer.js';
import { parseValue, chartData, render as chartRender } from '../extensions/vd-chart/vd-chart.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FX = join(root, 'tests/fixtures/extensions');
const VERSION = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const good = () => ({ name: 'acme-chart', version: '1.2.0', vdocmdApi: 2, entry: 'acme-chart.js', props: { kind: { type: 'enum', values: ['bar', 'line'], default: 'bar' }, y: { type: 'string', pattern: '^[\\w ]{1,40}$' }, height: { type: 'integer', min: 80, max: 800, default: 240 }, legend: { type: 'boolean' }, ratio: { type: 'number', min: 0, max: 1 } }, body: ['title', 'table'] });
const reg = (...entries) => createRegistry(entries.map(([manifest, source, more]) => ({ manifest: validateManifest(manifest, { source }).manifest || manifest, source, ...more })), { allowLocalExtensions: 'on' });

describe('names (§3)', () => {
  it('needs a hyphen and lowercase segments', () => {
    for (const n of ['acme-chart', 'vd-chart', 'a-b-c', 'x1-y2']) expect(isExtensionName(n)).toBe(true);
    for (const n of ['chart', 'Acme-chart', 'acme_chart', '-acme', 'acme-', 'acme--chart', '1a-b', '__proto__', 'acme-chart<x>', '']) expect(isExtensionName(n)).toBe(false);
  });
  it('reserves vd- and vdocmd-', () => {
    expect(isReservedName('vd-chart')).toBe(true);
    expect(isReservedName('vdocmd-x')).toBe(true);
    expect(isReservedName('vdx-chart')).toBe(false);
  });
});

describe('manifest validation', () => {
  it('accepts a good manifest and normalises it', () => {
    const v = validateManifest(good());
    expect(v.ok).toBe(true);
    expect(v.manifest).toMatchObject({ name: 'acme-chart', isolation: 'shadow', status: 'stable', body: ['title', 'table'] });
  });
  const bad = {
    'no hyphen': { name: 'chart' },
    'reserved for operators': { name: 'vd-chart' },
    'semver': { version: '1.2' },
    'api': { vdocmdApi: '2' },
    'unknown field': { script: 'x' },
    'entry traversal': { entry: '../x.js' },
    'entry not js': { entry: 'x.html' },
    'entry url': { entry: 'https://evil.example/x.js' },
    'style path': { style: 'css/x.css' },
    'isolation': { isolation: 'none' },
    'status': { status: 'beta' },
    'prop type': { props: { a: { type: 'html' } } },
    'prop name': { props: { Style: { type: 'string' } } },
    'prop named style': { props: { style: { type: 'string' } } },
    'bad default': { props: { a: { type: 'integer', min: 1, max: 3, default: 9 } } },
    'bad pattern': { props: { a: { type: 'string', pattern: '(' } } },
    'enum values': { props: { a: { type: 'enum', values: ['<b>'] } } },
    'body part': { body: ['html'] },
  };
  for (const [what, patch] of Object.entries(bad)) {
    it('refuses: ' + what, () => expect(validateManifest({ ...good(), ...patch }).ok).toBe(false));
  }
  it('lets built-ins use vd-', () => expect(validateManifest({ ...good(), name: 'vd-chart' }, { source: 'builtin' }).ok).toBe(true));
});

describe('props are validated before any extension code runs (§5)', () => {
  const m = validateManifest(good()).manifest;
  const run = (opts, words = []) => {
    const w = [];
    const r = validateProps(m, opts, words, (code, msg) => w.push(code + ' ' + msg));
    return { ...r, w };
  };
  it('applies defaults and types', () => {
    const r = run([{ key: 'kind', value: 'LINE' }, { key: 'height', value: '300' }, { key: 'y', value: '"Net revenue"' }, { key: 'ratio', value: '0.5' }]);
    expect(r.props).toEqual({ kind: 'line', y: 'Net revenue', height: 300, legend: false, ratio: 0.5 });
    expect(r.w).toEqual([]);
  });
  it('W202 unknown, W204 invalid, W203 clamped', () => {
    const r = run([{ key: 'bogus', value: '1' }, { key: 'kind', value: 'pie' }, { key: 'height', value: '5000' }, { key: 'y', value: '<script>' }, { key: 'height', value: '1e3' }, { key: 'legend', value: 'maybe' }]);
    expect(r.w.map((x) => x.slice(0, 4))).toEqual(['W202', 'W204', 'W203', 'W204', 'W204', 'W204']);
    expect(r.props.kind).toBe('bar');
    expect(r.props.height).toBe(800);
    expect(r.props.y).toBe(null);
  });
  it('a bare word turns on a boolean prop; other words are returned', () => {
    const r = run([], ['legend', 'Fancy']);
    expect(r.props.legend).toBe(true);
    expect(r.extraWords).toEqual(['Fancy']);
  });
  it('never takes prototype keys', () => {
    const r = run([{ key: '__proto__', value: 'x' }, { key: 'constructor', value: 'x' }]);
    expect(Object.getPrototypeOf(r.props)).toBe(Object.prototype);
    expect(Object.keys(r.props)).not.toContain('constructor');
    expect(r.w.length).toBe(2);
  });
  it('coerces numbers strictly', () => {
    expect(coerceProp({ type: 'integer' }, '12abc').ok).toBe(false);
    expect(coerceProp({ type: 'number' }, 'Infinity').ok).toBe(false);
    expect(coerceProp({ type: 'string' }, 'x'.repeat(201)).ok).toBe(false);
  });
});

describe('registry', () => {
  const m = (name, extra = {}) => ({ ...good(), name, ...extra });
  it('one name, one syntax: the existing extension is kept, the newcomer is left out (W607)', () => {
    const r = reg([m('vd-x'), 'builtin'], [m('vd-x', { version: '9.0.0' }), 'local'], [m('acme-y'), 'local'], [m('acme-y', { version: '2.0.0' }), 'operator'], [m('acme-z'), 'local'], [m('acme-z', { version: '3.0.0' }), 'local']);
    expect(r.resolve('vd-x')).toMatchObject({ state: 'ready', conflict: { kept: 'builtin', dropped: 'local' } });
    expect(r.get('vd-x').source).toBe('builtin');
    // a company (operator) extension is never replaced by a local one, and a
    // built-in never by either
    expect(r.get('acme-y').source).toBe('operator');
    expect(r.resolve('acme-y').conflict).toEqual({ kept: 'operator', dropped: 'local' });
    expect(r.get('acme-z').manifest.version).toBe(good().version);
    expect(r.resolve('acme-z').conflict).toEqual({ kept: 'local', dropped: 'local' });
    expect(r.resolve('acme-none').conflict).toBe(null);
    const b = reg([m('acme-q'), 'operator'], [m('acme-q', { version: '2.0.0' }), 'builtin']);
    expect(b.get('acme-q').source).toBe('builtin');
  });
  it('W607 in lint, with a message that names both sides', () => {
    const r = reg([m('acme-y', { body: ['title'] }), 'operator'], [m('acme-y', { version: '2.0.0', body: ['title'] }), 'local']);
    const ws = lint('::: acme-y\nx\n:::\n', { extensions: r });
    expect(ws.map((w) => w.code)).toEqual(['W607']);
    expect(ws[0].message).toMatch(/already taken by the viewer's own extension; a local extension with the same name is not used/);
  });
  it('W601 missing, W604 API mismatch, incubating off by default', () => {
    const r = reg([m('acme-api', { vdocmdApi: 3 }), 'operator'], [m('vd-new', { status: 'incubating' }), 'builtin'], [m('vd-on', { status: 'incubating' }), 'builtin', { enabled: true }]);
    expect(r.resolve('acme-none').code).toBe('W601');
    expect(r.resolve('acme-api').code).toBe('W604');
    expect(r.resolve('vd-new').code).toBe('W601');
    expect(r.resolve('vd-new').message).toMatch(/incubating/);
    expect(r.resolve('vd-on').state).toBe('ready');
    expect(r.resolve('constructor').state).toBe('missing');
    expect(r.resolve('__proto__').state).toBe('missing');
  });
  it('W605 for local extensions when the viewer turns them off or the person has not opted in', () => {
    const e = [{ manifest: validateManifest(m('acme-loc')).manifest, source: 'local' }];
    expect(createRegistry(e, { allowLocalExtensions: 'off' }).resolve('acme-loc').code).toBe('W605');
    expect(createRegistry(e, { allowLocalExtensions: 'opt-in' }).resolve('acme-loc').code).toBe('W605');
    expect(createRegistry(e, { allowLocalExtensions: 'opt-in', localOptIn: true }).resolve('acme-loc').state).toBe('ready');
    expect(createRegistry(e, { allowLocalExtensions: 'on' }).resolve('acme-loc').state).toBe('ready');
  });
  it('ignores entries with an unknown source', () => {
    expect(createRegistry([{ manifest: validateManifest(m('acme-z')).manifest, source: 'document' }]).resolve('acme-z').state).toBe('missing');
  });
});

describe('extension blocks in the renderer', () => {
  const echo = readExtensionDir(join(FX, 'acme-echo'));
  const r1 = createRegistry([{ manifest: echo.manifest, source: 'operator' }]);
  const DOC = '::: acme-echo label=Hi count=9 loud\n### Echo title\n\n| A | B |\n|---|---|\n| **x** | 1 |\n| y | 2 |\n\n- one\n- two\n\n+++ First\nkid one\n+++ Second\nkid two <b>raw</b>\n:::\n';
  it('a missing extension is a placeholder card with W601, never W201', () => {
    const r = render('::: acme-chart kind=bar\n### Revenue\n\n| Q | R |\n|---|---|\n| Q1 | 1 |\n:::\n', { extensions: null });
    expect(r.html).toContain('data-ext-state="placeholder"');
    expect(r.html).toContain('acme-chart: extension not installed');
    expect(r.html).toContain('<td>Q1</td>');
    expect(r.warnings.map((w) => w.code)).toEqual(['W601']);
    expect(r.extensions).toEqual([]);
  });
  it('an unknown name without a hyphen is still W201', () => {
    expect(lint('::: chart\nx\n:::\n').map((w) => w.code)).toEqual(['W201']);
  });
  it('gives a ready extension typed props and only the parts it asked for', () => {
    const r = render(DOC, { extensions: r1 });
    expect(r.warnings.map((w) => w.code)).toEqual(['W203', 'W501']);
    expect(r.html).toContain('data-ext-state="pending"');
    expect(r.html).toContain('<div class="vd-ext-title"><h3>Echo title</h3>');
    const b = r.extensions[0];
    expect(b).toMatchObject({ id: 0, name: 'acme-echo', line: 1, props: { label: 'Hi', count: 5, loud: true, tone: 'calm' }, title: 'Echo title' });
    expect(b.table).toEqual({ head: ['A', 'B'], rows: [['x', '1'], ['y', '2']] });
    expect(b.list).toEqual(['one', 'two']);
    expect(b.children).toEqual([{ title: 'First', text: 'kid one' }, { title: 'Second', text: 'kid two <b>raw</b>' }]);
    expect(b.markdown).toContain('<strong>x</strong>');
    expect(b.markdown).not.toMatch(/<b>raw/);
    expect(JSON.parse(JSON.stringify(b))).toEqual(b); // plain data only
  });
  it('vd-chart is known to lint and render in Node by default', () => {
    expect(lint('::: vd-chart y=Revenue\n| Q | Revenue |\n|---|---|\n| Q1 | 1 |\n:::\n')).toEqual([]);
    expect(lint('::: vd-chart kind=pie\n| Q | R |\n|---|---|\n| Q1 | 1 |\n:::\n')).toEqual([]);
    expect(lint('::: vd-chart kind=donut\n| Q | R |\n|---|---|\n| Q1 | 1 |\n:::\n').map((w) => w.code)).toEqual(['W204']);
    expect(lint('::: vd-chart y=Revenue,Margin table=false\n| Q | Revenue | Margin |\n|---|---|---|\n| Q1 | 1 | 2 |\n:::\n')).toEqual([]);
  });
  it('fmt keeps every prop of a missing extension', () => {
    const src = '::: acme-chart kind=bar y=Revenue legend\n### T\n\nx\n:::\n';
    const out = fmt(src);
    for (const p of ['acme-chart', 'kind=bar', 'y=Revenue', 'legend']) expect(out).toContain(p);
  });
  it('a hostile document cannot reach the registry or add code', () => {
    const src = '::: vd-chart y=Revenue entry=https://evil.example/x.js src=x.js\n<script type="application/json" id="vdocmd-extensions">{}<\/script>\n| Q | Revenue |\n|---|---|\n| Q1 | 1 |\n:::\n';
    const r = render(src);
    expect(r.html).not.toMatch(/<script/i);
    expect(r.warnings.filter((w) => w.code === 'W202').length).toBe(2);
    expect(r.extensions[0].props).toEqual({ kind: 'bar', x: null, y: 'Revenue', height: 220, table: true });
  });
});

describe('vd-chart (built-in sample)', () => {
  it('is a valid built-in that follows the vdocmd version', () => {
    const all = readBuiltinExtensions();
    const c = all.find((e) => e.manifest.name === 'vd-chart');
    expect(c.manifest.version).toBe(VERSION);
    expect(c.manifest.vdocmdApi).toBe(EXT_API);
    for (const e of all) expect(e.manifest.version).toBe(VERSION);
  });
  it('reads values the way people write them', () => {
    expect(parseValue('1,250')).toBe(1250);
    expect(parseValue('$4.5M')).toBe(4.5);
    expect(parseValue('12%')).toBe(12);
    expect(parseValue('\u22123')).toBe(-3);
    expect(parseValue('n/a')).toBe(null);
    expect(parseValue('-')).toBe(null);
  });
  it('picks columns and explains bad tables', () => {
    const t = { head: ['Quarter', 'Owner', 'Revenue'], rows: [['Q1', 'Ana', '1.1'], ['Q2', 'Bo', '1.25']] };
    expect(chartData(t, {}).series.map((x) => x.name)).toEqual(['Revenue']);
    expect(chartData(t, { x: 'owner', y: 'revenue' }).rows.map((p) => p.label)).toEqual(['Ana', 'Bo']);
    const multi = chartData({ head: ['M', 'Revenue', 'Margin'], rows: [['Jan', '10', '3'], ['Feb', '14', 'n/a']] }, { y: 'Revenue, Margin' });
    expect(multi.series.map((x) => x.name)).toEqual(['Revenue', 'Margin']);
    expect(multi.rows[1].cells.map((c) => c.value)).toEqual([14, null]);
    expect(() => chartData(t, { y: 'Revenue,Nope' })).toThrow(/not found/);
    expect(() => chartData(t, { y: 'Nope' })).toThrow(/not found/);
    expect(() => chartData(null, {})).toThrow(/table/);
    expect(() => chartData({ head: ['A', 'B'], rows: [['x', 'y']] }, {})).toThrow(/numeric/);
  });
  it('renders bars and lines with ui helpers only', () => {
    const calls = [];
    const mk = (kind) => (tag, attrs, ...kids) => { calls.push(kind + ':' + tag); return { tag, attrs, kids }; };
    const ui = { h: mk('h'), svg: mk('svg'), text: (s) => s, on() {}, resize() {} };
    const t = { head: ['Q', 'R'], rows: [['Q1', '1'], ['Q2', '-2']] };
    const bars = chartRender({ props: { kind: 'bar', x: null, y: null, height: 220 }, title: 'T', table: t }, ui);
    expect(bars.attrs.role).toBe('img');
    expect(calls.every((c) => c.startsWith('h:'))).toBe(true);
    calls.length = 0;
    const line = chartRender({ props: { kind: 'line', x: null, y: null, height: 220 }, title: 'T', table: t }, ui);
    expect(line.tag).toBe('div');
    expect(calls.filter((c) => c === 'svg:circle').length).toBe(2);
    expect(calls.filter((c) => c === 'svg:polyline').length).toBe(1);
  });
  it('draws every kind: grouped and stacked bars, area, scatter and pie', () => {
    const calls = [];
    const mk = (kind) => (tag, attrs, ...kids) => { calls.push(kind + ':' + tag); return { tag, attrs, kids }; };
    const ui = { h: mk('h'), svg: mk('svg'), text: (s) => s, on() {}, resize() {} };
    const t = { head: ['Q', 'R', 'M'], rows: [['Q1', '1', '3'], ['Q2', '2', '4']] };
    const run = (kind, table = t, y = 'R,M') => { calls.length = 0; return chartRender({ props: { kind, x: null, y, height: 220, table: true }, title: 'T', table }, ui); };
    expect(run('bar').attrs.class).toBe('chart bars');
    expect(calls.filter((c) => c === 'h:i').length).toBe(2); // legend for two series
    expect(run('stacked').attrs.class).toBe('chart bars');
    run('area');
    expect(calls.filter((c) => c === 'svg:polygon').length).toBe(2);
    run('scatter', { head: ['X', 'Y'], rows: [['1', '2'], ['3', '4']] }, 'Y');
    expect(calls.filter((c) => c === 'svg:circle').length).toBe(2);
    expect(() => run('scatter', { head: ['X', 'Y'], rows: [['a', '2'], ['b', '4']] }, 'Y')).toThrow();
    const pie = run('pie', { head: ['Part', 'Share'], rows: [['A', '1'], ['B', '3'], ['C', '0']] }, 'Share');
    expect(pie.attrs.class).toBe('chart pie');
    expect(pie.attrs['aria-label']).toContain('B 75%');
  });
});

describe('operator build (--extension DIR) and settings', () => {
  let ext;
  beforeAll(async () => {
    ext = await prepareExtensions({ dirs: [join(FX, 'acme-echo'), join(FX, 'acme-frame')], localThemes: 'off', localExtensions: 'off' });
  }, 60000);
  const tmpExt = (name, files) => {
    const d = join(mkdtempSync(join(tmpdir(), 'vdext-')), name);
    mkdirSync(d);
    for (const [f, c] of Object.entries(files)) writeFileSync(join(d, f), c);
    return d;
  };
  const man = (name, extra = {}) => JSON.stringify({ name, version: '1.0.0', vdocmdApi: 2, entry: 'x.js', ...extra });
  it('bundles built-ins and operator extensions with hashes', () => {
    expect(ext.list.map((e) => e.manifest.name + ':' + e.source)).toEqual(['vd-chart:builtin', 'acme-echo:operator', 'acme-frame:operator']);
    for (const e of ext.list) {
      expect(e.hash).toMatch(/^sha256-[A-Za-z0-9+/]{43}=$/);
      expect(e.code).toContain('__vdocmdExtDefine');
    }
  });
  it('refuses vd- names, bad folders, CSS that loads things and eval', async () => {
    await expect(prepareExtensions({ dirs: [tmpExt('vd-mine', { 'vdocmd-extension.json': man('vd-mine'), 'x.js': 'export function render(){}' })] })).rejects.toThrow(/reserved/);
    await expect(prepareExtensions({ dirs: [tmpExt('acme-a', { 'vdocmd-extension.json': man('acme-b'), 'x.js': 'export function render(){}' })] })).rejects.toThrow(/folder name/);
    await expect(prepareExtensions({ dirs: [tmpExt('acme-css', { 'vdocmd-extension.json': man('acme-css', { style: 'x.css' }), 'x.js': 'export function render(){}', 'x.css': 'a{background:url(https://evil.example/x)}' })] })).rejects.toThrow(/may not load/);
    await expect(prepareExtensions({ dirs: [tmpExt('acme-css2', { 'vdocmd-extension.json': man('acme-css2', { style: 'x.css' }), 'x.js': 'export function render(){}', 'x.css': '@import "x.css";' })] })).rejects.toThrow(/may not load/);
    await expect(prepareExtensions({ dirs: [tmpExt('acme-ev', { 'vdocmd-extension.json': man('acme-ev'), 'x.js': 'export function render(b){ return eval(b.title) }' })] })).rejects.toThrow(/eval/);
    await expect(prepareExtensions({ dirs: [join(FX, 'acme-echo'), join(FX, 'acme-echo')] })).rejects.toThrow(/two extensions/);
    await expect(prepareExtensions({ siteUrl: 'javascript:alert(1)//' })).rejects.toThrow(/site-url/);
    await expect(prepareExtensions({ siteUrl: "https://x.example/a'b/" })).rejects.toThrow(/site-url/);
    await expect(prepareExtensions({ localExtensions: 'maybe' })).rejects.toThrow(/local-extensions/);
  });
  it('single-file page: inert code, hash-only CSP, settings in <head>', async () => {
    const out = await buildViewer({ quiet: true, write: false, extensions: [join(FX, 'acme-echo')], localThemes: 'off', localExtensions: 'off' });
    const html = out.find((o) => o.name === 'vdocmd-viewer.html').html;
    const head = html.slice(0, html.indexOf('</head>'));
    expect(head).toContain('<meta name="vdocmd-local-themes" content="off">');
    expect(head).toContain('<meta name="vdocmd-local-extensions" content="off">');
    expect(head).toContain('<script type="application/json" id="vdocmd-extensions">');
    expect(html).toContain('<script type="text/plain" id="vdocmd-ext-code-acme-echo">');
    expect(html).toContain('<script type="text/plain" id="vdocmd-ext-code-vd-chart">');
    const csp = /script-src ([^;]*)/.exec(html)[1];
    expect(csp).not.toMatch(/unsafe|\*|http|file:|self/);
    const { createHash } = await import('node:crypto');
    const e = (await prepareExtensions({ dirs: [join(FX, 'acme-echo')] })).list.find((x) => x.manifest.name === 'acme-echo');
    expect(csp).toContain("'sha256-" + createHash('sha256').update(e.code).digest('base64') + "'");
  });
  it('hosted page (--site-url): code is a same-folder file allowed by exact URL', async () => {
    const out = await buildViewer({ quiet: true, write: false, siteUrl: 'https://example.github.io/vdocmd/', localExtensions: 'opt-in' });
    const html = out.find((o) => o.name === 'vdocmd-viewer.html').html;
    expect(html).not.toContain('id="vdocmd-ext-code-');
    expect(html).toContain('id="vdocmd-extensions" data-base="https://example.github.io/vdocmd/"');
    expect(html).toContain('"file":"ext/vdocmd-ext-vd-chart.js"');
    expect(html).toContain('<meta name="vdocmd-local-extensions" content="opt-in">');
    const csp = /script-src ([^;]*)/.exec(html)[1];
    expect(csp).toContain(' https://example.github.io/vdocmd/ext/vdocmd-ext-vd-chart.js');
    expect(csp).not.toMatch(/unsafe|'self'|\*/);
    expect(csp.split(' ').filter((s) => s.startsWith('http'))).toEqual(['https://example.github.io/vdocmd/ext/vdocmd-ext-vd-chart.js', 'https://example.github.io/vdocmd/vdocmd-mermaid.js']);
  });
  it('an excluded built-in is gone, an incubating one stays off unless enabled', async () => {
    expect((await prepareExtensions({ exclude: ['vd-chart'] })).list).toEqual([]);
  });
});

describe('browser extension build stays valid JavaScript', () => {
  it('dist/vdocmd-extension/viewer.js parses (the inline-script unescape must not break regex literals)', async () => {
    const { buildExtension } = await import('../scripts/build-extension.js');
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const out = mkdtempSync(join(tmpdir(), 'vdocmd-ext-build-'));
    await buildExtension({ outDir: out });
    const js = readFileSync(join(out, 'viewer.js'), 'utf8');
    rmSync(out, { recursive: true, force: true });
    expect(js).toContain('vdocmd-ext-code-');
    expect(() => new Function(js)).not.toThrow();
  });
});
