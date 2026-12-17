// ::: section cols=2|3|4|auto: the section's direct children side by side
// (the same cols= option name cards and metrics use). Schema, parser,
// renderer, linter, fmt, describe, the viewer CSS and the source toggles.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { render, lint, fmt } from '../src/index.js';
import { BLOCKS, validateOptions, classifyTokens, parseOpener } from '../src/schema.js';
import { scan } from '../src/scan.js';
import { describeFormat } from '../src/describe.js';
import { buildViewer } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'viewer/styles.css'), 'utf8');
const body = (html) => new JSDOM(`<body>${html}</body>`).window.document.body;
const codes = (src) => lint(src).map((w) => w.code);
const sectionEl = (src) => body(render(src).html).querySelector('.vd-section');

const TWO = [
  '::: section cols=2',
  '::: section',
  '### What you write',
  '',
  'Left.',
  '',
  ':::',
  '',
  '::: section',
  '### What you get',
  '',
  'Right.',
  '',
  ':::',
  '',
  ':::',
  '',
].join('\n');

function opts(opener) {
  const p = parseOpener(opener);
  const cls = classifyTokens('section', true, p.toks);
  const warns = [];
  const v = validateOptions('section', true, null, cls.opts, (code, msg) => warns.push({ code, msg }));
  return { resolved: v.resolved, canonical: v.canonical, warns, bare: cls.bareValues, title: cls.titleWords };
}

describe('schema: section cols=', () => {
  it('uses the existing cols option type, 1-4, with no default (no columns)', () => {
    expect(BLOCKS.section.cols).toEqual({ type: 'cols', min: 1, max: 4, default: null });
    expect(opts('section').resolved.cols).toBeNull();
  });
  it('cards and metrics keep cols=auto as their default', () => {
    expect(scan('::: cards\n### A\nx\n:::\n').blocks[0].opts.cols).toBe('auto');
    expect(scan('::: metrics\n- A: 1\n:::\n').blocks[0].opts.cols).toBe('auto');
  });
  it.each([['2', 2], ['3', 3], ['4', 4], ['1', 1], ['auto', 'auto'], ['AUTO', 'auto']])('cols=%s resolves to %s', (v, want) => {
    const o = opts(`section cols=${v}`);
    expect(o.resolved.cols).toBe(want);
    expect(o.warns).toEqual([]);
    expect(o.canonical).toContain(`cols=${String(v).toLowerCase()}`);
  });
  it('clamps out-of-range numbers like cards (W203) and ignores anything else (W204)', () => {
    expect(opts('section cols=6').resolved.cols).toBe(4);
    expect(opts('section cols=6').warns.map((w) => w.code)).toEqual(['W203']);
    expect(opts('section cols=0').resolved.cols).toBe(1);
    expect(opts('section cols=0').warns.map((w) => w.code)).toEqual(['W203']);
    expect(opts('section cols=two').resolved.cols).toBeNull();
    expect(opts('section cols=two').warns.map((w) => w.code)).toEqual(['W204']);
  });
  it('accepts the key: value and spaced forms like every option', () => {
    expect(opts('section cols: 3').resolved.cols).toBe(3);
    expect(opts('section cols = 2 theme=warm').resolved).toMatchObject({ cols: 2, theme: 'warm' });
  });
  it('a bare number is a bare value (W208), as on cards', () => {
    const o = opts('section 2');
    expect(o.bare).toEqual([{ word: '2', keys: ['cols'] }]);
    expect(o.resolved.cols).toBeNull();
  });
});

describe('render: section cols=', () => {
  it('without cols= the section HTML is unchanged (no data-cols)', () => {
    const html = render('::: section theme=warm\n### T\n\nText.\n\n:::\n').html;
    expect(html).not.toContain('data-cols');
    expect(html).toMatch(/^<section class="vd-block vd-section" data-block="section" data-theme="warm">/);
    expect(html).not.toContain('data-density');
  });
  it('cols=N is written as data-cols on the section, after theme and density', () => {
    const html = render('::: section cols=3 theme=warm\nx\n:::\n').html;
    expect(html).toMatch(/^<section class="vd-block vd-section" data-block="section" data-theme="warm" data-cols="3">/);
    const dense = render('::: section cols=3 theme=warm density=spacious\nx\n:::\n').html;
    expect(dense).toMatch(/^<section class="vd-block vd-section" data-block="section" data-theme="warm" data-density="spacious" data-cols="3">/);
  });
  it.each([['cols=2', '2'], ['cols=4', '4'], ['cols=auto', 'auto'], ['cols=1', '1'], ['cols=9', '4'], ['cols=x', null]])('%s -> data-cols=%s', (o, want) => {
    expect(sectionEl(`::: section ${o}\nx\n:::\n`).getAttribute('data-cols')).toBe(want);
  });
  it('direct children stay in source order; nested sections keep their title with their content', () => {
    const s = sectionEl(TWO);
    expect(s.getAttribute('data-cols')).toBe('2');
    const kids = [...s.children];
    expect(kids.length).toBe(2);
    expect(kids.map((k) => k.querySelector(':scope > .vd-title').textContent)).toEqual(['What you write', 'What you get']);
    expect(kids[0].querySelector(':scope > p').textContent).toBe('Left.');
    expect(kids[1].querySelector(':scope > p').textContent).toBe('Right.');
    expect(kids.every((k) => !k.hasAttribute('data-cols'))).toBe(true);
  });
  it('a section title is the first child (it spans all columns in the viewer)', () => {
    const s = sectionEl('::: section cols=2\n### Options\n\n::: callout\nA\n:::\n\n::: callout\nB\n:::\n\n:::\n');
    expect(s.firstElementChild.className).toBe('vd-title');
    expect(s.firstElementChild.textContent).toBe('Options');
    expect(s.querySelectorAll(':scope > .vd-callout').length).toBe(2);
  });
  it('plain Markdown children are columns too (each paragraph / list / code block)', () => {
    const s = sectionEl('::: section cols=2\nLeft paragraph.\n\n- right\n- list\n:::\n');
    expect([...s.children].map((k) => k.tagName)).toEqual(['P', 'UL']);
  });
  it('with sourceMap, nested blocks in a column section keep their own data-vd-src', () => {
    const html = render(TWO, { sourceMap: true }).html;
    expect(html).toMatch(/<section class="vd-block vd-section"[^>]*data-cols="2" data-vd-src="1-16">/);
    expect(html).toMatch(/<section class="vd-block vd-section"[^>]*data-vd-src="2-7">/);
    expect(html).toMatch(/<section class="vd-block vd-section"[^>]*data-vd-src="9-14">/);
  });
  it('the HTML has no style attributes (layout is CSS only)', () => {
    expect(render(TWO).html).not.toMatch(/style=/);
  });
});

describe('lint and fmt: section cols=', () => {
  it('valid values lint clean', () => {
    for (const v of ['2', '3', '4', 'auto', '1']) expect(codes(`::: section cols=${v}\nx\n:::\n`), v).toEqual([]);
    expect(codes(TWO)).toEqual([]);
  });
  it('warns on invalid values exactly as cards does', () => {
    for (const [v, code] of [['6', 'W203'], ['0', 'W203'], ['many', 'W204'], ['2.5', 'W204']]) {
      expect(codes(`::: section cols=${v}\nx\n:::\n`), v).toEqual([code]);
      expect(codes(`::: cards cols=${v}\n### A\nx\n:::\n`), `cards ${v}`).toEqual([code]);
    }
  });
  it('the messages name the option and the clamped value', () => {
    expect(lint('::: section cols=7\nx\n:::\n')[0].message).toBe('cols=7 out of range, clamped to 4');
    expect(lint('::: section cols=wide\nx\n:::\n')[0].message).toBe('invalid value "wide" for cols; default used');
  });
  it('a bare number on a section opener is W208 with the cols= fix', () => {
    const w = lint('::: section 2\nx\n:::\n');
    expect(w.map((x) => x.code)).toEqual(['W208']);
    expect(w[0].message).toContain('cols=2');
  });
  it('nesting a block inside a column of a column section is still limited to 2 levels', () => {
    expect(codes('::: section cols=2\n::: section\n::: callout\nx\n:::\n:::\n:::\n')).toContain('W301');
  });
  it('fmt keeps cols= (lowercased) and writes the section spacing', () => {
    expect(fmt('::: section   COLS=AUTO\nx\n:::\n')).toBe('::: section cols=auto\nx\n\n:::\n');
    expect(fmt(TWO)).toBe(TWO);
    expect(fmt('::: section cols=2\n::: callout\nA\n:::\n::: callout\nB\n:::\n:::\n')).toBe('::: section cols=2\n::: callout\nA\n:::\n\n::: callout\nB\n:::\n\n:::\n');
  });
  it('fmt never changes the rendered HTML of a column section', () => {
    const src = '::: section cols=2\n::: callout\nA\n:::\n::: callout\nB\n:::\n:::\n';
    expect(render(fmt(src)).html).toBe(render(src).html);
  });
  it('fmt keeps an out-of-range value as written (lint reports it)', () => {
    expect(fmt('::: section cols=9\nx\n:::\n')).toBe('::: section cols=9\nx\n\n:::\n');
  });
});

describe('describe: section cols=', () => {
  const d = describeFormat();
  const sec = d.blocks.find((b) => b.name === 'section');
  it('lists cols for section with its own wording, and the example lints clean', () => {
    const c = sec.options.find((o) => o.name === 'cols');
    expect(c).toMatchObject({ name: 'cols', type: 'cols', min: 1, max: 4 });
    expect(c.description).toMatch(/side by side|direct children/);
    expect(c.description).toMatch(/stack/);
    expect(sec.example).toContain('::: section cols=2');
    expect(lint(sec.example)).toEqual([]);
  });
  it('cards keep the shared cols wording', () => {
    const cards = d.blocks.find((b) => b.name === 'cards');
    expect(cards.options.find((o) => o.name === 'cols').description).toBe('columns: auto or a number (a maximum; phones show at most 2)');
  });
});

describe('viewer CSS: section columns', () => {
  it('2, 3, 4 and auto are a grid of equal minmax(0, 1fr) columns', () => {
    expect(css).toMatch(/\.vd-section\[data-cols="2"\]\s*\{\s*--cols:\s*2;/);
    expect(css).toMatch(/\.vd-section\[data-cols="3"\]\s*\{\s*--cols:\s*3;/);
    expect(css).toMatch(/\.vd-section\[data-cols="4"\]\s*\{\s*--cols:\s*4;/);
    const grid = /\.vd-section:is\(\[data-cols="2"\], \[data-cols="3"\], \[data-cols="4"\], \[data-cols="auto"\]\) \{([^}]*)\}/.exec(css);
    expect(grid).not.toBeNull();
    expect(grid[1]).toMatch(/display:\s*grid/);
    expect(grid[1]).toMatch(/grid-template-columns:\s*repeat\(var\(--cols, 2\), minmax\(0, 1fr\)\)/);
    expect(grid[1]).toMatch(/gap:/);
    expect(css).toMatch(/\.vd-section\[data-cols="auto"\] \{ grid-template-columns: repeat\(auto-fit/);
  });
  it('cols=1 is not a grid', () => {
    expect(css).not.toMatch(/\.vd-section\[data-cols="1"\][^{]*\{[^}]*display:\s*grid/);
  });
  it('the title spans every column', () => {
    expect(css).toMatch(/\.vd-section\[data-cols\] > \.vd-title \{ grid-column: 1 \/ -1; \}/);
  });
  it('stacks to one column at 720px and below', () => {
    const at = css.indexOf('@media (max-width: 720px) {');
    expect(at).toBeGreaterThan(0);
    expect(css.slice(at, css.indexOf('}', at))).toMatch(/\.vd-section\[data-cols\] \{ grid-template-columns: minmax\(0, 1fr\);/);
  });
});

describe('viewer: source toggles inside a column section', () => {
  let page = null;
  beforeAll(async () => {
    const out = await buildViewer({ quiet: true, write: false });
    page = out.find((o) => o.name === 'vdocmd-viewer.html').html;
  }, 120000);

  function open(src, stored = {}) {
    const errors = [];
    const vc = new VirtualConsole();
    vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
    const tag = `<script type="text/vdocmd" id="vdocmd-src" data-name="cols.vdocmd">\n${src}</script>`;
    const html = page.replace('<script type="text/plain" id="vdocmd-mermaid">', () => `${tag}\n<script type="text/plain" id="vdocmd-mermaid">`);
    const dom = new JSDOM(html, {
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      url: 'http://localhost/viewer.html',
      virtualConsole: vc,
      beforeParse(win) {
        for (const [k, v] of Object.entries(stored)) win.localStorage.setItem(k, v);
      },
    });
    const doc = dom.window.document;
    if (doc.documentElement.getAttribute('data-vd-ready') !== 'true') throw new Error('viewer did not boot: ' + errors.join(' | '));
    return { dom, doc, win: dom.window };
  }
  const toggle = (doc, win, on) => {
    const box = doc.getElementById('vd-source-setting');
    box.checked = on;
    box.dispatchEvent(new win.Event('change'));
  };

  it('each nested block, its Source bar and its source text share one column cell', () => {
    const { doc, win } = open(TWO);
    const outer = doc.querySelector('#vd-doc > .vd-section[data-cols="2"]');
    expect(outer).not.toBeNull();
    toggle(doc, win, true);
    const kids = [...outer.children];
    expect(kids.map((k) => k.className)).toEqual(['vd-src-cell', 'vd-src-cell']);
    for (const cell of kids) {
      expect([...cell.children].map((c) => c.className)).toEqual(['vd-src-bar', 'vd-src', 'vd-block vd-section']);
    }
    // the outer section's own bar stays outside it, at the top level
    expect(outer.previousElementSibling.className).toBe('vd-src');
    // showing a column's source swaps it in place, inside the same cell
    const btn = kids[1].querySelector('.vd-src-btn');
    btn.click();
    expect(kids[1].querySelector('pre.vd-src').hidden).toBe(false);
    expect(kids[1].querySelector('.vd-section').hidden).toBe(true);
    expect(kids[1].querySelector('pre.vd-src').textContent).toBe('::: section\n### What you get\n\nRight.\n\n:::');
  });
  it('turning the toggles off unwraps the cells and restores the original children', () => {
    const { doc, win } = open(TWO);
    const outer = doc.querySelector('#vd-doc > .vd-section[data-cols="2"]');
    const before = outer.innerHTML;
    toggle(doc, win, true);
    toggle(doc, win, false);
    expect(outer.querySelector('.vd-src-cell, .vd-src-bar, pre.vd-src')).toBeNull();
    expect(outer.innerHTML).toBe(before);
  });
  it('sections without columns keep the bar before the block (no cell)', () => {
    const { doc, win } = open('::: section\n::: callout\nA\n:::\n\n:::\n');
    toggle(doc, win, true);
    expect(doc.querySelector('.vd-src-cell')).toBeNull();
    const call = doc.querySelector('.vd-section .vd-callout');
    expect(call.previousElementSibling.tagName).toBe('PRE');
    expect(call.previousElementSibling.previousElementSibling.className).toBe('vd-src-bar');
  });
});
