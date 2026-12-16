// Viewer: hidden "Show source toggles" setting (data-vd-src line ranges from
// the renderer) and the tab-strip vertical scrollbar fix.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer } from '../scripts/build-viewer.js';
import { render } from '../src/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const DOC = [
  '---', // 1
  'theme: clean', // 2
  '---', // 3
  '', // 4
  '# Title', // 5
  '', // 6
  'Intro <b>not html</b> &amp;', // 7
  'second   line  with   spaces', // 8
  '', // 9
  '## Tabs', // 10
  '', // 11
  '::: tabs', // 12
  '### A', // 13
  'Hello', // 14
  '', // 15
  '::: callout warning', // 16
  'Inner', // 17
  ':::', // 18
  '', // 19
  '### B', // 20
  '- x', // 21
  '- y', // 22
  ':::', // 23
  '', // 24
  '```js', // 25
  '  let a = 1;', // 26
  '```', // 27
  '', // 28
  '## Next', // 29
  '', // 30
  'Last paragraph.', // 31
  '',
].join('\n');
const LINES = DOC.split('\n');
const slice = (a, b) => LINES.slice(a - 1, b).join('\n');

const strip = (h) => h.replace(/ data-vd-(src|section)="[^"]*"/g, '');

// ---------------------------------------------------------------------------
describe('renderer: source line ranges (render sourceMap option)', () => {
  const html = render(DOC, { sourceMap: true }).html;

  it('::: blocks, nested blocks and children carry 1-based inclusive ranges', () => {
    expect(html).toMatch(/<section class="vd-block vd-tabs"[^>]*data-vd-src="12-23"/);
    expect(html).toMatch(/<aside class="vd-block vd-callout"[^>]*data-vd-src="16-18"/);
    expect(html).toMatch(/<article class="vd-child" data-label="A"[^>]*data-vd-src="13-18"/);
    expect(html).toMatch(/<article class="vd-child" data-label="B"[^>]*data-vd-src="20-22"/);
  });

  it('top-level Markdown chunks and heading sections carry ranges', () => {
    expect(html).toContain('<h1 data-vd-src="5-5" data-vd-section="5-31">');
    expect(html).toContain('<p data-vd-src="7-8">');
    expect(html).toContain('<h2 data-vd-src="10-10" data-vd-section="10-27">');
    expect(html).toContain('<h2 data-vd-src="29-29" data-vd-section="29-31">');
    expect(html).toMatch(/<pre data-vd-src="25-27"><code class="language-js">/);
    // markdown inside ::: blocks is not a top-level chunk
    expect(html).toContain('<p>Hello</p>');
  });

  it('front matter is never a chunk', () => {
    expect(html).not.toMatch(/data-vd-src="1-/);
  });

  it('is off by default: no attributes and otherwise byte-identical HTML', () => {
    expect(render(DOC).html).not.toContain('data-vd-');
    const files = [
      ...readdirSync(join(root, 'docs', 'samples')).filter((f) => f.endsWith('.vdocmd')).map((f) => join(root, 'docs', 'samples', f)),
      ...readdirSync(join(root, 'tests', 'golden')).filter((f) => f.endsWith('.vdocmd')).map((f) => join(root, 'tests', 'golden', f)),
    ];
    expect(files.length).toBeGreaterThan(40);
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      const plain = render(src, { sanitize: false }).html;
      expect(plain, f).not.toContain('data-vd-src');
      expect(strip(render(src, { sanitize: false, sourceMap: true }).html), f).toBe(plain);
    }
  });

  it('data attributes survive the sanitizer', () => {
    expect(render(DOC, { sourceMap: true, sanitize: true }).html).toContain('data-vd-src="12-23"');
  });
});

// ---------------------------------------------------------------------------
// jsdom (pages built in memory so this file never races tests writing dist/)

let pages = null;
beforeAll(async () => {
  const out = await buildViewer({ quiet: true, write: false });
  pages = Object.fromEntries(out.map((o) => [o.name, o.html]));
}, 120000);

function view(src, { url = 'http://localhost/viewer.html', stored = null } = {}) {
  const html = pages['vdocmd-viewer.html'];
  const tag = `<script type="text/vdocmd" id="vdocmd-src" data-name="t.vdocmd">\n${src.replace(/<(\/script|!--)/gi, '<\uE000$1')}</script>`;
  const page = html.replace('<script type="text/plain" id="vdocmd-mermaid">', () => `${tag}\n<script type="text/plain" id="vdocmd-mermaid">`);
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
  const dom = new JSDOM(page, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url,
    virtualConsole: vc,
    beforeParse(win) {
      if (stored !== null) win.localStorage.setItem('vdocmd:source-toggles', stored);
    },
  });
  const doc = dom.window.document;
  if (doc.documentElement.getAttribute('data-vd-ready') !== 'true') throw new Error('viewer did not boot: ' + errors.join(' | '));
  return { dom, doc, win: dom.window, errors };
}

const btns = (doc) => [...doc.querySelectorAll('#vd-doc .vd-src-btn')];
const btnFor = (doc, name) => btns(doc).find((b) => b.getAttribute('aria-label') === `Source of: ${name}`);
const turnOn = (ctx) => {
  const box = ctx.doc.querySelector('#vd-source-setting');
  box.checked = true;
  box.dispatchEvent(new ctx.win.Event('change'));
};

describe('viewer: source toggles are a hidden setting', () => {
  it('normal view: no source buttons, setting off, no Show all switch', () => {
    const { doc, errors } = view(DOC);
    expect(btns(doc)).toHaveLength(0);
    expect(doc.querySelectorAll('pre.vd-src')).toHaveLength(0);
    expect(doc.querySelector('#vd-source-setting').checked).toBe(false);
    expect(doc.querySelector('#vd-source-all-wrap').hidden).toBe(true);
    // the setting lives inside a Settings menu in the toolbar
    const menu = doc.querySelector('.vd-toolbar details#vd-settings');
    expect(menu.querySelector('summary').textContent).toBe('Settings');
    expect(menu.contains(doc.querySelector('#vd-source-setting'))).toBe(true);
    expect(menu.querySelector('summary').getAttribute('aria-expanded')).toBe('false');
    expect(errors.filter((e) => !/mermaid|SVG/i.test(e))).toEqual([]);
  });

  it('turning the setting on adds real buttons and is remembered in localStorage', () => {
    const ctx = view(DOC);
    turnOn(ctx);
    const { doc, win } = ctx;
    expect(win.localStorage.getItem('vdocmd:source-toggles')).toBe('1');
    expect(doc.querySelector('#vd-source-all-wrap').hidden).toBe(false);
    const names = btns(doc).map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual([
      'Source of: section “Title”',
      'Source of: paragraph',
      'Source of: section “Tabs”',
      'Source of: Tabs',
      'Source of: Callout',
      'Source of: code block',
      'Source of: section “Next”',
      'Source of: paragraph',
    ]);
    for (const b of btns(doc)) {
      expect(b.tagName).toBe('BUTTON');
      expect(b.type).toBe('button');
      expect(b.getAttribute('aria-pressed')).toBe('false');
    }
  });

  it('each block, chunk and section gets one Source button', () => {
    const ctx = view(DOC);
    turnOn(ctx);
    const { doc } = ctx;
    // one per ::: block (nested too), one per top-level chunk or heading section, none on children
    const owners = [...doc.querySelectorAll('#vd-doc .vd-src-bar')].map((b) => b.nextElementSibling.nextElementSibling);
    expect(owners.map((e) => e.tagName + (e.getAttribute('data-block') ? ':' + e.getAttribute('data-block') : ''))).toEqual([
      'H1',
      'P',
      'H2',
      'SECTION:tabs',
      'ASIDE:callout',
      'PRE',
      'H2',
      'P',
    ]);
    expect(doc.querySelectorAll('#vd-doc .vd-child > .vd-src-bar, #vd-doc .vd-items > .vd-src-bar')).toHaveLength(0);
    // the source comes from the parser's line ranges
    expect(doc.querySelector('#vd-doc .vd-tabs').previousElementSibling.textContent).toBe(slice(12, 23));
  });

  it('a toggle swaps the rendered view for the exact, escaped source and back', () => {
    const ctx = view(DOC);
    turnOn(ctx);
    const { doc } = ctx;
    const tabs = doc.querySelector('#vd-doc .vd-tabs');
    const b = btnFor(doc, 'Tabs');
    b.click();
    expect(b.getAttribute('aria-pressed')).toBe('true');
    expect(tabs.hidden).toBe(true);
    const pre = [...doc.querySelectorAll('pre.vd-src')].find((p) => !p.hidden);
    expect(pre.querySelector('code').textContent).toBe(slice(12, 23));
    b.click();
    expect(b.getAttribute('aria-pressed')).toBe('false');
    expect(tabs.hidden).toBe(false);
    expect([...doc.querySelectorAll('pre.vd-src')].every((p) => p.hidden)).toBe(true);

    // whitespace preserved, HTML shown as text (escaped), never parsed
    const para = btnFor(doc, 'paragraph');
    para.click();
    const p2 = [...doc.querySelectorAll('pre.vd-src')].find((p) => !p.hidden);
    expect(p2.textContent).toBe(slice(7, 8));
    expect(p2.querySelector('b')).toBeNull();
    expect(p2.querySelector('code').innerHTML).toContain('&lt;b&gt;not html&lt;/b&gt; &amp;amp;');
  });

  it('a section toggle hides the heading and its content up to the next same-level heading', () => {
    const ctx = view(DOC);
    turnOn(ctx);
    const { doc } = ctx;
    btnFor(doc, 'section “Tabs”').click();
    const shown = [...doc.querySelectorAll('pre.vd-src')].filter((p) => !p.hidden);
    expect(shown).toHaveLength(1);
    expect(shown[0].textContent).toBe(slice(10, 27));
    const h2s = [...doc.querySelectorAll('#vd-doc > h2')];
    expect(h2s[0].hidden).toBe(true);
    expect(doc.querySelector('#vd-doc .vd-tabs').hidden).toBe(true);
    expect(h2s[1].hidden).toBe(false);
    expect(btnFor(doc, 'section “Next”').closest('[hidden]')).toBeNull();
    btnFor(doc, 'section “Tabs”').click();
    expect(h2s[0].hidden).toBe(false);
    expect(doc.querySelector('#vd-doc .vd-tabs').hidden).toBe(false);
  });

  it('nested blocks: the outer button shows the whole outer block, the inner one its own lines', () => {
    const ctx = view(DOC);
    turnOn(ctx);
    const { doc } = ctx;
    btnFor(doc, 'Callout').click();
    const shown = [...doc.querySelectorAll('pre.vd-src')].filter((p) => !p.hidden);
    expect(shown.map((p) => p.textContent)).toEqual([slice(16, 18)]);
    btnFor(doc, 'Tabs').click();
    const outer = [...doc.querySelectorAll('pre.vd-src')].filter((p) => !p.hidden && !p.closest('[hidden]'));
    expect(outer.map((p) => p.textContent)).toEqual([slice(12, 23)]);
  });

  it('Show all source puts every outermost unit in source view; off restores', () => {
    const ctx = view(DOC);
    turnOn(ctx);
    const { doc, win } = ctx;
    const all = doc.querySelector('#vd-source-all');
    all.checked = true;
    all.dispatchEvent(new win.Event('change'));
    const visible = [...doc.querySelectorAll('pre.vd-src')].filter((p) => !p.hidden && !p.closest('[hidden]'));
    // the h1 section covers the whole document after the front matter
    expect(visible.map((p) => p.textContent)).toEqual([slice(5, 31)]);
    all.checked = false;
    all.dispatchEvent(new win.Event('change'));
    expect([...doc.querySelectorAll('pre.vd-src')].every((p) => p.hidden)).toBe(true);
    expect([...doc.querySelectorAll('#vd-doc [hidden]')].filter((e) => !e.matches('pre.vd-src'))).toHaveLength(0);
  });

  it('turning the setting off removes every button and restores rendered views', () => {
    const ctx = view(DOC);
    const before = ctx.doc.querySelector('#vd-doc').innerHTML;
    turnOn(ctx);
    const { doc, win } = ctx;
    btnFor(doc, 'Tabs').click();
    btnFor(doc, 'section “Next”').click();
    const box = doc.querySelector('#vd-source-setting');
    box.checked = false;
    box.dispatchEvent(new win.Event('change'));
    expect(btns(doc)).toHaveLength(0);
    expect(doc.querySelectorAll('.vd-src-bar, pre.vd-src')).toHaveLength(0);
    expect(doc.querySelector('#vd-doc').innerHTML).toBe(before);
    expect(doc.querySelector('#vd-source-all-wrap').hidden).toBe(true);
    expect(win.localStorage.getItem('vdocmd:source-toggles')).toBeNull();
  });

  it('a saved setting turns the toggles on at load', () => {
    const { doc } = view(DOC, { stored: '1' });
    expect(doc.querySelector('#vd-source-setting').checked).toBe(true);
    expect(btns(doc).length).toBeGreaterThan(0);
  });

  it.each(['http://localhost/viewer.html?source', 'http://localhost/viewer.html?source=1', 'http://localhost/viewer.html#source'])(
    'URL flag %s turns it on for this load without saving it',
    (url) => {
      const { doc, win } = view(DOC, { url });
      expect(btns(doc).length).toBeGreaterThan(0);
      expect(doc.querySelector('#vd-source-setting').checked).toBe(true);
      expect(win.localStorage.getItem('vdocmd:source-toggles')).toBeNull();
    },
  );

  it('?source=0 does not turn it on', () => {
    const { doc } = view(DOC, { url: 'http://localhost/viewer.html?source=0' });
    expect(btns(doc)).toHaveLength(0);
  });

  it('works on file:// pages where storage may be unavailable', () => {
    const { doc } = view(DOC, { url: 'file:///C:/vdocmd/dist/page.html' });
    expect(btns(doc)).toHaveLength(0);
  });

  it('every built sample page boots with no buttons, and with ?source gets them', { timeout: 60000 }, () => {
    for (const name of ['design-review.html', 'sloppy-ai.html', 'showcase.html', 'cheat-sheet.html']) {
      for (const [url, want] of [
        ['http://localhost/p.html', false],
        ['http://localhost/p.html?source', true],
      ]) {
        const dom = new JSDOM(pages[name], { runScripts: 'dangerously', pretendToBeVisual: true, url, virtualConsole: new VirtualConsole() });
        const doc = dom.window.document;
        expect(doc.documentElement.getAttribute('data-vd-ready'), name).toBe('true');
        expect(doc.querySelectorAll('#vd-doc .vd-src-btn').length > 0, `${name} ${url}`).toBe(want);
        if (want) {
          // every ::: block has a button
          const blocks = doc.querySelectorAll('#vd-doc [data-block]').length;
          const blockBtns = [...doc.querySelectorAll('#vd-doc .vd-src-bar')].filter((b) => b.nextElementSibling.nextElementSibling.hasAttribute('data-block')).length;
          expect(blockBtns, name).toBe(blocks);
        }
        dom.window.close();
      }
    }
  });
});

// ---------------------------------------------------------------------------
// B) tab strip vertical scrollbar (Windows, dark theme, cheat-sheet Tabs block)

describe('viewer CSS: horizontal scrollers never scroll vertically', () => {
  const css = readFileSync(join(root, 'viewer', 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (sel) => {
    const out = [];
    const re = /([^{}]+)\{([^{}]*)\}/g;
    let m;
    while ((m = re.exec(css))) {
      if (m[1].split(',').map((s) => s.trim()).includes(sel)) out.push(m[2]);
    }
    return out.join(';');
  };

  it('tab strip: overflow-x auto with overflow-y hidden, underline kept inside the box', () => {
    const list = rule('.vd-tablist');
    expect(list).toMatch(/overflow-x:\s*auto/);
    expect(list).toMatch(/overflow-y:\s*hidden/);
    const tab = rule('.vd-tab');
    expect(tab).not.toMatch(/margin(-bottom)?:[^;]*-\d/);
  });

  it.each(['.vd-table-scroll', '.vd-board > .vd-items', '.vd-cards[data-mobile="carousel"] > .vd-items', '.vd-doc pre', '.vd-doc > table', '.vd-timeline[data-dir="across"] .vd-timeline-list', '.vd-doc pre.vd-src'])(
    '%s scrolls sideways only',
    (sel) => {
      const r = rule(sel);
      expect(r).toMatch(/overflow-x:\s*auto/);
      expect(r).toMatch(/overflow-y:\s*hidden/);
    },
  );

  it('jsdom: the tab strip computes overflow-y hidden in the built cheat sheet', () => {
    const dom = new JSDOM(pages['cheat-sheet.html'], { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/c.html', virtualConsole: new VirtualConsole() });
    const list = dom.window.document.querySelector('.vd-tabs .vd-tablist');
    expect([...list.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(['Schema', 'Replication', 'Rollback']);
    const cs = dom.window.getComputedStyle(list);
    expect(cs.overflowX).toBe('auto');
    expect(cs.overflowY).toBe('hidden');
    dom.window.close();
  });
});
