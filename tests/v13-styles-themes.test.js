// V1.3 rev6 pass 2: named styles (§10.2), the block-local style fence
// (§10.3), token themes, theme class words and theme inclusion (§9).
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { JSDOM, VirtualConsole } from 'jsdom';
import { render, lint, fmt, fileThemeResolver } from '../src/index.js';
import { parseYaml } from '../src/yaml-lite.js';
import { validateTheme, compileThemeCss, contrastRatio, parseColor, BUILTIN_THEMES, resolveThemeRef } from '../src/themes.js';
import { buildViewer } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fx = join(root, 'tests', 'fixtures', 'theme-doc');
const html = (src, opts = {}) => render(src, { sanitize: false, ...opts }).html;
const codes = (src, opts) => lint(src, opts).map((w) => w.code);

const FM = `---
styles:
  status:
    Done: badge green
    Blocked: badge red
    On hold: badge yellow
  risk:
    High: red bold
    Blocked: gray
---
`;
const table = (opener, rows, header = 'Status') =>
  `${opener}\n| Task | ${header} |\n|---|---|\n${rows.map((r) => `| t | ${r} |`).join('\n')}\n\n:::\n`;
// the <td> holding the second column of each row
const cells = (h) => [...h.matchAll(/<tr>\n<td>t<\/td>\n<td>(.*?)<\/td>/g)].map((m) => m[1]);

describe('YAML front matter subset', () => {
  it('reads maps, quoted keys, comments and lists', () => {
    const { root: r, errors } = parseYaml(['styles:', '  s:', '    "On: hold": badge # note', "    'x': red", 'tags: [a, b]', 'list:', '  - one', 'text: |', '  a', '  b'], 0);
    expect(errors).toEqual([]);
    const s = r.entries[0].value.entries[0].value.entries;
    expect(s.map((e) => [e.key, e.value.value])).toEqual([
      ['On: hold', 'badge'],
      ['x', 'red'],
    ]);
    expect(r.entries[1].value.items.map((i) => i.value)).toEqual(['a', 'b']);
    expect(r.entries[2].value.items[0].value).toBe('one');
    expect(r.entries[3].value.value).toBe('a\nb');
  });

  it('reports tabs and anchors as errors', () => {
    expect(parseYaml(['a:', '\tb: c'], 0).errors.length).toBeGreaterThan(0);
    expect(parseYaml(['a: &x b'], 0).errors.length).toBeGreaterThan(0);
  });

  it('bad YAML under styles: is W214; front matter is never rendered', () => {
    const src = '---\nstyles:\n  status:\n\tDone: badge\n---\n\ntext\n';
    expect(codes(src)).toContain('W214');
    expect(html(src)).not.toContain('styles');
  });
});

describe('named styles (§10.2)', () => {
  it('a listed value in a style= table gets its class words; unlisted values stay plain', () => {
    const h = html(FM + table('::: table style=status', ['Done', 'Blocked', 'Shipped']));
    const c = cells(h);
    expect(c[0]).toBe('<span class="vd-span vd-badge" data-color="green">Done</span>');
    expect(c[1]).toBe('<span class="vd-span vd-badge" data-color="red">Blocked</span>');
    expect(c[2]).toBe('Shipped');
  });

  it('nothing is applied without style= (no automatic styling)', () => {
    const h = html(FM + table('::: table', ['Done']));
    expect(cells(h)).toEqual(['Done']);
    expect(html(FM + '\n| a | b |\n|---|---|\n| t | Done |\n')).not.toContain('vd-badge');
  });

  it('matching is exact, case-sensitive and trimmed, on the whole cell text', () => {
    const c = cells(html(FM + table('::: table style=status', ['done', '  Done  ', 'Done now', 'On hold', '**Done**'])));
    expect(c[0]).toBe('done');
    expect(c[1]).toContain('vd-badge');
    expect(c[2]).toBe('Done now');
    expect(c[3]).toContain('data-color="yellow"');
    expect(c[4]).toBe('<strong>Done</strong>');
  });

  it('header cells are never styled', () => {
    const h = html(FM + table('::: table style=status', ['x'], 'Done'));
    expect(h).toContain('<th>Done</th>');
  });

  it('style=a,b: the later style wins, replacing the earlier words', () => {
    const c = cells(html(FM + table('::: table style=status,risk', ['Blocked', 'High'])));
    expect(c[0]).toBe('<span class="vd-span" data-color="gray">Blocked</span>');
    expect(c[1]).toBe('<span class="vd-span vd-bold" data-color="red">High</span>');
    const d = cells(html(FM + table('::: table style=risk,status', ['Blocked'])));
    expect(d[0]).toContain('vd-badge');
  });

  it('style=name:Column limits a style to one column; the header match is exact', () => {
    const src = FM + '\n::: table style=status:Status\n| Status | Other |\n|---|---|\n| Done | Done |\n\n:::\n';
    const h = html(src);
    expect(h).toContain('<td><span class="vd-span vd-badge" data-color="green">Done</span></td>\n<td>Done</td>');
    const lower = FM + '\n::: table style=status:status\n| Status |\n|---|\n| Done |\n\n:::\n';
    expect(html(lower)).not.toContain('vd-badge');
    expect(codes(lower)).toContain('W214');
  });

  it('an undefined style name is ignored with W214', () => {
    const src = FM + table('::: table style=nope,status', ['Done']);
    expect(cells(html(src))[0]).toContain('vd-badge');
    const w = lint(src).filter((x) => x.code === 'W214');
    expect(w).toHaveLength(1);
    expect(w[0].message).toMatch(/"nope" is not defined/);
  });

  it('style values list only built-in or theme class words; styles cannot reference styles', () => {
    const src = '---\nstyles:\n  a:\n    Done: badge status\n    X: tomato\n  status:\n    Y: green\n  b:\n    Z:\n      inherit: status\n---\n' + table('::: table style=a,b', ['Done', 'X', 'Y']);
    const ws = lint(src).filter((w) => w.code === 'W214');
    expect(ws.some((w) => /unknown class word "status"/.test(w.message))).toBe(true);
    expect(ws.some((w) => /cannot nest or reference other styles/.test(w.message))).toBe(true);
    const c = cells(html(src));
    expect(c[0]).toBe('<span class="vd-span vd-badge">Done</span>');
    expect(c[1]).toBe('<span class="vd-span" data-color="tomato" data-color-kind="css">X</span>');
    expect(c[2]).toBe('Y'); // style "status" is not applied by "a"
  });

  it('a style named like a built-in word is never read as a style', () => {
    const src = '---\nstyles:\n  green:\n    Done: red\n---\n\n[Done]{.green}\n';
    expect(codes(src)).toContain('W214');
    expect(html(src)).toContain('data-color="green"');
  });

  it('a span written in a cell wins over the style', () => {
    const c = cells(html(FM + table('::: table style=status', ['[Done]{.badge .blue}'])));
    expect(c[0]).toBe('<span class="vd-span vd-badge" data-color="blue">Done</span>');
  });

  it('a section with style= opts in the tables inside it, including nested blocks', () => {
    const src = FM + '\n::: section style=status\n| a | b |\n|---|---|\n| t | Done |\n\n::: table\n| a | b |\n|---|---|\n| t | Blocked |\n\n:::\n:::\n';
    const c = cells(html(src));
    expect(c[0]).toContain('data-color="green"');
    expect(c[1]).toContain('data-color="red"');
  });

  it('W215: a value that matches no cell where the style is applied (typos)', () => {
    const src = FM.replace('Blocked: badge red', 'Blokced: badge red') + table('::: table style=status', ['Done', 'Blocked', 'On hold']);
    const w = lint(src).filter((x) => x.code === 'W215');
    expect(w.map((x) => x.message)).toEqual([expect.stringMatching(/"Blokced"/)]);
    expect(w[0].line).toBe(5);
  });

  it('styles defined but never applied give no W215', () => {
    expect(codes(FM + '\ntext\n')).toEqual([]);
  });
});

describe('inline lookups [x]{.name} (§7.2, §10.2)', () => {
  it('looks the span text up in the named style', () => {
    expect(html(FM + '\nKMS is [Blocked]{.status}.\n')).toContain('<span class="vd-span vd-badge" data-color="red">Blocked</span>');
  });

  it('no entry for the text: plain, with W216', () => {
    const src = FM + '\n[Blokced]{.status}\n';
    expect(html(src)).toContain('<span class="vd-span">Blokced</span>');
    expect(codes(src)).toEqual(['W216']);
  });

  it('the lookup is exact and case-sensitive', () => {
    expect(codes(FM + '\n[blocked]{.status}\n')).toEqual(['W216']);
  });

  it('words written on the span win over the style; later styles win', () => {
    expect(html(FM + '\n[Blocked]{.status .blue .up}\n')).toContain('class="vd-span vd-badge" data-color="blue" data-dir="up"');
    expect(html(FM + '\n[Blocked]{.status .risk}\n')).toContain('<span class="vd-span vd-badge" data-color="gray">');
  });

  it('an unknown name stays W209 and renders plain', () => {
    const src = FM + '\n[Done]{.nope}\n';
    expect(codes(src)).toEqual(['W209']);
    expect(html(src)).toContain('<span class="vd-span">Done</span>');
  });

  it('inline lookups work in table cells without style=', () => {
    expect(cells(html(FM + table('::: table', ['[Done]{.status}'])))[0]).toContain('data-color="green"');
  });
});

describe('block-local style fence (§10.3)', () => {
  const fence = (opener, body, rows) => `${opener}\n\`\`\`style\n${body}\n\`\`\`\n### Title\n\n| Task | State |\n|---|---|\n${rows.map((r) => `| t | ${r} |`).join('\n')}\n\n:::\n`;

  it('applies to its block automatically, with no style= on the opener', () => {
    const h = html(fence('::: table', 'Late: badge red', ['Late', 'Done']));
    expect(cells(h)).toEqual(['<span class="vd-span vd-badge" data-color="red">Late</span>', 'Done']);
    expect(h).not.toContain('<code');
    expect(h).toContain('<div class="vd-title" data-level="3">Title</div>');
  });

  it('wins conflicts with the named styles of the block', () => {
    const c = cells(html(FM + fence('::: table style=status', 'Done: badge purple', ['Done', 'Blocked'])));
    expect(c[0]).toContain('data-color="purple"');
    expect(c[1]).toContain('data-color="red"');
  });

  it('applies only to its own block', () => {
    const src = fence('::: table', 'Late: badge red', ['Late']) + '\n' + table('::: table', ['Late'], 'State');
    expect(cells(html(src))).toEqual(['<span class="vd-span vd-badge" data-color="red">Late</span>', 'Late']);
  });

  it('works in child blocks: the fence is not an intro', () => {
    const src = '::: cards\n```style\nLate: red\n```\n### A\n| x | y |\n|---|---|\n| t | Late |\n\n### B\nb\n:::\n';
    const h = html(src);
    expect(h).not.toContain('vd-intro');
    expect(h).toContain('<span class="vd-span" data-color="red">Late</span>');
  });

  it('a fence that is not first in a block, or outside blocks, is code with W214', () => {
    const later = '::: table\n### T\n```style\nLate: red\n```\n\n| a | b |\n|---|---|\n| t | Late |\n\n:::\n';
    expect(html(later)).toContain('<code class="language-style">');
    expect(cells(html(later))).toEqual(['Late']);
    expect(codes(later)).toContain('W214');
    const top = '```style\nLate: red\n```\n';
    expect(codes(top)).toEqual(['W214']);
  });

  it('the fence is a flat map: unknown words W214, unused values W215', () => {
    const src = fence('::: table', 'Late: badge shiny\nGone: red', ['Late']);
    expect(codes(src)).toEqual(['W214', 'W215']);
  });

  it('fmt leaves the fence alone', () => {
    const src = fence('::: table', 'Late: badge red', ['Late']);
    expect(fmt(src)).toBe(src);
  });
});

describe('token themes and class words (§9)', () => {
  const BRAND = { accent: '#0b6bcb', classes: { brand: { color: '#ffffff', background: '#0b6bcb', radius: '4px', weight: '600' } } };

  it('theme: brand resolves the file first; class words render with a vd-cw- class', () => {
    const seen = [];
    const r = render('---\ntheme: brand\n---\n\n[Launch]{.brand}\n', { sanitize: false, themes: (ref) => (seen.push(ref), ref === 'brand' ? BRAND : null) });
    expect(seen).toEqual(['brand']);
    expect(r.html).toContain('<span class="vd-span vd-cw-brand">Launch</span>');
    expect(r.warnings).toEqual([]);
    expect(r.themes).toEqual([{ ref: 'brand', id: 'brand', origin: 'file', classes: ['brand'] }]);
    expect(r.css).toContain('[data-vd-theme="brand"]{');
    expect(r.css).toContain('--vd-cw-brand-color:#ffffff');
    expect(r.css).toContain('.vd-cw-brand{');
  });

  it('class words work in style values and combine with built-in words', () => {
    const src = '---\ntheme: brand\nstyles:\n  s:\n    Launch: badge brand\n---\n\n[Launch]{.s}\n';
    const r = render(src, { sanitize: false, themes: { brand: BRAND } });
    expect(r.html).toContain('<span class="vd-span vd-badge vd-cw-brand">Launch</span>');
    expect(r.warnings).toEqual([]);
  });

  it('without the theme file, the class word renders plain with a lint warning and the default theme is used', () => {
    const src = '---\ntheme: brand\n---\n\n[Launch]{.brand}\n';
    const r = render(src, { sanitize: false });
    expect(r.html).toContain('<span class="vd-span">Launch</span>');
    expect(r.warnings.map((w) => w.code)).toEqual(['W217', 'W209']);
    expect(r.themes[0].origin).toBe('missing');
    expect(r.css).toBe('');
  });

  it('a bare name falls back to the built-in themes; a local file of that name wins', () => {
    expect(codes('---\ntheme: warm\n---\n\nx\n')).toEqual([]);
    expect(resolveThemeRef('warm', {}).origin).toBe('builtin');
    expect(resolveThemeRef('warm', { warm: { accent: '#123456' } }).origin).toBe('file');
    expect(resolveThemeRef('./warm', {}).origin).toBe('missing');
  });

  it('theme: ./themes/brand is a relative path; paths leaving the folder are refused', () => {
    const seen = [];
    render('---\ntheme: ./themes/brand\n---\n\nx\n', { sanitize: false, themes: (r) => (seen.push(r), BRAND) });
    expect(seen).toEqual(['./themes/brand']);
    for (const bad of ['../brand', './../brand', '/etc/brand', 'https://example.com/brand']) {
      const calls = [];
      const ws = lint(`---\ntheme: ${bad}\n---\n\nx\n`, { themes: (r) => (calls.push(r), BRAND) });
      expect(ws.map((w) => w.code), bad).toEqual(['W217']);
      expect(calls, bad).toEqual([]);
    }
  });

  it('a section names its own theme', () => {
    const r = render('::: section theme=brand\n[x]{.brand}\n:::\n', { sanitize: false, themes: { brand: BRAND } });
    expect(r.html).toContain('data-theme="brand"');
    expect(r.html).toContain('vd-cw-brand');
    expect(codes('::: section theme=nothere\nx\n:::\n')).toEqual(['W217']);
  });

  it('no raw CSS: only the fixed token set and class properties, validated', () => {
    const t = validateTheme({
      accent: 'red; background:url(https://x)',
      text: 'tomato',
      font: 'Inter, "Segoe UI", sans-serif',
      'mono-font': 'x}body{display:none',
      css: 'body{}',
      radius: '6px',
      'badge-style': 'neon',
      classes: {
        brand: { color: '#fff', css: 'x', background: 'url(x)', border: '2px #0b6bcb', icon: 'star' },
        green: { color: '#000' },
        'Bad Name': {},
      },
    });
    expect(t.tokens).toEqual({ font: '"Inter", "Segoe UI", sans-serif', radius: '6px' });
    expect(Object.keys(t.classes)).toEqual(['brand']);
    // white text with no valid background is held to the floor against the page
    expect(t.classes.brand.border).toEqual({ width: '2px', color: [11, 107, 203] });
    expect(t.classes.brand.icon).toBe('star');
    expect(contrastRatio(t.classes.brand.color, [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    expect(t.warnings.length).toBeGreaterThanOrEqual(8);
    const css = compileThemeCss('x', t);
    expect(css).not.toMatch(/url\(|display:none|body\{/);
    expect(css).toContain('--vd-cw-brand-border:2px solid #0b6bcb');
    expect(css).toContain('--vd-cw-brand-icon:"\\2605 \\20 "');
  });

  it('theme warnings are W217 lint warnings at the theme line', () => {
    const ws = lint('---\ntitle: x\ntheme: brand\n---\n\nx\n', { themes: { brand: { accent: 'nope', bogus: 1 } } });
    expect(ws.map((w) => [w.code, w.line])).toEqual([
      ['W217', 3],
      ['W217', 3],
    ]);
  });

  it('contrast floor: low-contrast colors are adjusted to at least 4.5:1', () => {
    const t = validateTheme({ bg: '#ffffff', muted: '#cccccc', classes: { faint: { color: '#888888', background: '#999999' } } });
    expect(contrastRatio(parseColor(t.tokens.muted), [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(t.classes.faint.color, [153, 153, 153])).toBeGreaterThanOrEqual(4.5);
    expect(t.warnings.filter((w) => /contrast floor/.test(w))).toHaveLength(2);
  });

  it('badge tokens compile to the badge look; dark themes start from the dark base', () => {
    const css = compileThemeCss('b', validateTheme({ 'badge-style': 'solid', 'badge-shape': 'square', 'badge-case': 'upper', dark: true }));
    expect(css).toContain('--vd-badge-radius:0');
    expect(css).toContain('--vd-badge-case:uppercase');
    expect(css).toContain('[data-vd-theme="b"] .vd-badge{background:var(--vd-span-color);color:var(--vd-bg)}');
    expect(css).toContain(`--vd-bg:${BUILTIN_THEMES.dark.bg}`);
    expect(css).toContain('color-scheme:dark');
  });

  it('built-in theme tokens in src/themes.js match viewer/styles.css', () => {
    const cssText = readFileSync(join(root, 'viewer', 'styles.css'), 'utf8');
    for (const [name, tokens] of Object.entries(BUILTIN_THEMES)) {
      const block = new RegExp(`\\[data-vd-theme="${name}"\\] \\{([^}]*)\\}`).exec(cssText)[1];
      for (const [k, v] of Object.entries(tokens)) {
        if (k === 'dark') expect(block).toContain(`color-scheme: ${v ? 'dark' : 'light'}`);
        else expect(block, `${name} ${k}`).toContain(`--vd-${k}: ${v};`);
      }
    }
  });
});

describe('themes next to the document (CLI and Node)', () => {
  const doc = join(fx, 'report.vdocmd');
  const src = readFileSync(doc, 'utf8');
  const bin = join(root, 'bin', 'vdocmd.js');
  const run = (...a) => spawnSync(process.execPath, [bin, ...a], { encoding: 'utf8' });

  it('fileThemeResolver finds NAME.theme.json and ./path themes in the document folder', () => {
    const r = render(src, { sanitize: false, themes: fileThemeResolver(doc) });
    expect(r.warnings).toEqual([]);
    expect(r.themes.map((t) => [t.ref, t.id, t.origin])).toEqual([
      ['brand', 'brand', 'file'],
      ['./themes/night', 'themes/night', 'file'],
    ]);
    expect(r.html).toContain('<span class="vd-span vd-cw-brand">New</span>');
    expect(r.html).toContain('<span class="vd-span vd-badge vd-cw-brand">Launch</span>');
    expect(r.css).toContain('[data-vd-theme="themes/night"]{');
  });

  it('a theme file with bad JSON falls back to the default with W217', () => {
    const ws = lint('---\ntheme: broken\n---\n\nx\n', { themes: fileThemeResolver(doc) });
    expect(ws.map((w) => w.code)).toEqual(['W217']);
    expect(ws[0].message).toMatch(/could not be loaded/);
  });

  it('vdocmd lint resolves the theme next to the document', () => {
    const r = run('lint', doc);
    expect(r.stdout).toBe('');
    expect(r.status).toBe(0);
  });

  it('vdocmd lint NAME.theme.json checks a theme file', () => {
    expect(run('lint', join(fx, 'brand.theme.json')).stdout).toBe('');
    const bad = run('lint', join(fx, 'broken.theme.json'));
    expect(bad.status).toBe(1);
    expect(bad.stdout).toMatch(/W217/);
  });

  it('vdocmd render --theme FILE names a theme file directly', () => {
    const r = run('render', join(root, 'tests', 'golden', '27-section.vdocmd'), '--theme', join(fx, 'brand.theme.json'));
    expect(r.status).toBe(0);
    const plain = run('lint', join(root, 'tests', 'golden', '27-section.vdocmd'), '--theme', join(fx, 'brand.theme.json'));
    expect(plain.stdout).toMatch(/W217 section theme "ocean"/);
    expect(plain.stdout).not.toMatch(/document theme/);
  });
});

describe('viewer applies a theme shipped next to the document', () => {
  let pages = null;
  beforeAll(async () => {
    pages = await buildViewer({ quiet: true, write: false, themes: [join(fx, 'brand.theme.json')] });
  }, 120000);

  function load(page, src) {
    const errors = [];
    const vc = new VirtualConsole();
    vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
    const tag = `<script type="text/vdocmd" id="vdocmd-src" data-name="t.vdocmd">\n${src}</script>`;
    const h = page.replace('<script type="text/plain" id="vdocmd-mermaid">', () => `${tag}\n<script type="text/plain" id="vdocmd-mermaid">`);
    const dom = new JSDOM(h, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'file:///C:/vdocmd/dist/page.html', virtualConsole: vc });
    return { doc: dom.window.document, errors };
  }

  it('build --theme embeds the theme file; the document theme and class words apply', () => {
    const page = pages.find((p) => p.name === 'vdocmd-viewer.html').html;
    expect(page).toContain('<script type="application/json" data-vd-theme-ref="brand">');
    const { doc, errors } = load(page, '---\ntheme: brand\n---\n\n# T\n\n[Launch]{.brand}\n\n::: section theme=brand\nx\n:::\n');
    expect(doc.documentElement.getAttribute('data-vd-ready')).toBe('true');
    expect(errors.filter((e) => !/mermaid|SVG/i.test(e))).toEqual([]);
    expect(doc.documentElement.getAttribute('data-vd-theme')).toBe('brand');
    expect(doc.querySelector('.vd-section').getAttribute('data-vd-theme')).toBe('brand');
    expect(doc.querySelector('.vd-cw-brand').textContent).toBe('Launch');
    const css = doc.getElementById('vd-file-themes').textContent;
    expect(css).toContain('[data-vd-theme="brand"]{');
    expect(doc.getElementById('vd-warn').textContent).toBe('0 warnings');
    expect([...doc.querySelectorAll('#vd-theme option')].map((o) => o.value)).toContain('brand');
  });

  it('a missing theme falls back to the default with W217 in the warnings panel', () => {
    const page = pages.find((p) => p.name === 'vdocmd-viewer.html').html;
    const { doc } = load(page, '---\ntheme: nothere\n---\n\n# T\n');
    expect(doc.documentElement.getAttribute('data-vd-theme')).toBe('clean');
    expect(doc.getElementById('vd-lint-list').textContent).toMatch(/W217/);
  });
});
