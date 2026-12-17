// V1.3 rev6 pass 3: viewer, linter, formatter and the unclosed-block banner.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer } from '../scripts/build-viewer.js';
import { render, lint, fmt } from '../src/index.js';
import { BLOCKS } from '../src/schema.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// ---------------------------------------------------------------------------
// jsdom harness (pages are built in memory so this file never races
// tests/viewer.test.js writing dist/)

let pages = null;
beforeAll(async () => {
  const out = await buildViewer({ quiet: true, write: false });
  pages = Object.fromEntries(out.map((o) => [o.name, o.html]));
}, 120000);

function load(html) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'file:///C:/vdocmd/dist/page.html', virtualConsole: vc });
  const doc = dom.window.document;
  if (doc.documentElement.getAttribute('data-vd-ready') !== 'true') throw new Error('viewer did not boot: ' + errors.join(' | '));
  return { dom, errors, doc, win: dom.window };
}

function view(src) {
  const html = pages['vdocmd-viewer.html'];
  const tag = `<script type="text/vdocmd" id="vdocmd-src" data-name="t.vdocmd">\n${src.replace(/<(\/script|!--)/gi, '<\uE000$1')}</script>`;
  return load(html.replace('<script type="text/plain" id="vdocmd-mermaid">', () => `${tag}\n<script type="text/plain" id="vdocmd-mermaid">`));
}

const realErrors = (errors) => errors.filter((e) => !/mermaid|getBBox|getComputedTextLength|SVG/i.test(e));

// ---------------------------------------------------------------------------

describe('viewer: every V1.3 component (dist/showcase.html)', () => {
  let ctx;
  beforeAll(() => {
    ctx = load(pages['showcase.html']);
  });

  it('boots lint-clean with no viewer errors', () => {
    expect(realErrors(ctx.errors)).toEqual([]);
    expect(ctx.doc.getElementById('vd-warn').textContent).toBe('0 warnings');
    expect(ctx.doc.querySelector('.vd-banner')).toBeNull();
  });

  it('renders each component', () => {
    const d = ctx.doc.getElementById('vd-doc');
    const has = (sel) => expect(d.querySelector(sel), sel).not.toBeNull();
    for (const sel of [
      '.vd-cards > .vd-items > .vd-child',
      '.vd-tabs > .vd-tablist [role="tab"]',
      '.vd-metrics .vd-metric .vd-metric-value',
      '.vd-callout[data-tone="tip"]',
      '.vd-callout:not([data-tone])',
      '.vd-table .vd-table-tools input[type="search"]',
      'details.vd-details > summary',
      '.vd-tree .vd-twisty',
      '.vd-steps ol > li',
      'figure.vd-mermaid',
      '.vd-compare > .vd-items > .vd-child',
      '.vd-board .vd-column',
      '.vd-progress-item progress',
      '.vd-timeline .vd-event time',
      'dl.vd-props .vd-prop dt',
      'mark.vd-highlight',
      '.vd-badge[data-color="red"]',
      '.vd-span[data-color="teal"][data-color-kind="css"]',
      '.vd-span[data-dir="up"] .vd-arrow[aria-hidden="true"]',
      '.vd-tip[tabindex="0"]',
      'sup.footnote-ref a',
      '.vd-section[data-vd-theme="warm"]',
      'figure.vd-figure figcaption',
    ])
      has(sel);
  });

  it('the section theme is built in, so the sample needs no theme file next to it (no W217 anywhere)', () => {
    expect(ctx.doc.querySelector('.vd-section[data-vd-theme="warm"]')).not.toBeNull();
    expect(pages['showcase.html']).not.toContain('data-vd-theme-ref="ocean"');
  });
});

describe('viewer: unclosed-block banner (§4.5, D13)', () => {
  const src = '# Doc\n\n::: callout warning\n### Freeze\nBody\n\n## Next\n\n::: cards\n### A\nx\n';
  let ctx;
  beforeAll(() => {
    ctx = view(src);
  });

  it('is the first element of the page and lists the lines', () => {
    const d = ctx.doc.getElementById('vd-doc');
    const banner = d.firstElementChild;
    expect(banner.classList.contains('vd-banner')).toBe(true);
    expect(banner.getAttribute('role')).toBe('alert');
    expect(banner.textContent).toMatch(/^2 blocks are not closed: lines 3, 9\./);
  });

  it('links each line to its block and opens the warnings panel', () => {
    const { doc } = ctx;
    const banner = doc.querySelector('.vd-banner');
    const links = [...banner.querySelectorAll('a')];
    expect(links.map((a) => a.textContent)).toEqual(['3', '9']);
    const target = doc.getElementById(links[0].getAttribute('href').slice(1));
    expect(target.getAttribute('data-unclosed')).toBe('3');
    expect(target.classList.contains('vd-callout')).toBe(true);
    links[0].click();
    expect(doc.activeElement).toBe(target);
    const panel = doc.getElementById('vd-lint');
    expect(panel.hidden).toBe(true);
    banner.querySelector('button').click();
    expect(panel.hidden).toBe(false);
    expect(panel.textContent).toContain('W101');
  });

  it('the CLI/renderer output carries the banner too, and only unclosed blocks are marked', () => {
    const { html } = render(src);
    expect(html.startsWith('<div class="vd-banner vd-banner-unclosed"')).toBe(true);
    const ok = render('::: callout\nx\n:::\n').html;
    expect(ok).not.toContain('data-unclosed');
    expect(ok).not.toContain('vd-banner');
  });
});

describe('viewer: filter tables (§10.1)', () => {
  const table = (opener) =>
    `${opener}\n### Tasks\n\n| Task | Status | Area | Due | Notes |\n|---|---|---|---|---|\n` +
    '| a | Open | Data | 2027-01-03 | kms quota |\n| b | Blocked | SRE | 2027-01-01 | waiting |\n| c | Done | Data | 2027-01-02 | none |\n| d | Open | SRE | 2027-01-04 | none |\n\n:::\n';
  const rowsOf = (block) => [...block.querySelectorAll('tbody tr')];
  const visible = (block) => rowsOf(block).filter((r) => !r.hidden);
  const fire = (win, el, type) => el.dispatchEvent(new win.Event(type));

  it('a multi-value preset starts selected, shows "N of M · Clear", and Clear shows every row', () => {
    const { doc, win } = view(table('::: table filter=Status:Open|Blocked,Area'));
    const block = doc.querySelector('.vd-table');
    const [status, area] = block.querySelectorAll('select');
    expect(status.options[status.selectedIndex].textContent).toBe('Status: Open or Blocked');
    expect(area.value).toBe('');
    expect(visible(block)).toHaveLength(3);
    expect(block.querySelector('.vd-count').textContent).toBe('3 of 4 · Clear');
    block.querySelector('.vd-count button').click();
    expect(visible(block)).toHaveLength(4);
    expect(status.value).toBe('');
    // the preset stays available as an option
    status.value = status.options[1].value;
    fire(win, status, 'change');
    expect(visible(block)).toHaveLength(3);
    area.value = 'SRE';
    fire(win, area, 'change');
    expect(visible(block).map((r) => r.cells[0].textContent)).toEqual(['b', 'd']);
  });

  it('a single-value preset selects that value', () => {
    const { doc } = view(table('::: table filter=Status:Done'));
    const block = doc.querySelector('.vd-table');
    expect(block.querySelector('select').value).toBe('Done');
    expect(visible(block)).toHaveLength(1);
  });

  it('hide= columns are hidden, not searched, and a toggle reveals them', () => {
    const { doc, win } = view(table('::: table search hide=Notes,Area'));
    const block = doc.querySelector('.vd-table');
    const reveal = block.querySelector('.vd-reveal');
    expect(reveal.textContent).toBe('2 hidden columns');
    expect(reveal.getAttribute('aria-pressed')).toBe('false');
    const notesCells = [...block.querySelectorAll('th, td')].filter((c) => c.classList.contains('vd-col-hidden'));
    expect(notesCells).toHaveLength(10); // 2 headers + 2 x 4 cells
    expect(block.classList.contains('is-revealed')).toBe(false);
    const search = block.querySelector('input[type="search"]');
    search.value = 'kms';
    fire(win, search, 'input');
    expect(visible(block)).toHaveLength(0);
    reveal.click();
    expect(block.classList.contains('is-revealed')).toBe(true);
    expect(reveal.getAttribute('aria-pressed')).toBe('true');
    expect(reveal.textContent).toBe('Hide 2 columns');
    expect(visible(block)).toHaveLength(1);
    // revealed columns are sortable
    const notesTh = block.querySelectorAll('thead th')[4];
    notesTh.querySelector('button').click();
    expect(notesTh.getAttribute('aria-sort')).toBe('ascending');
  });

  it('limit=N shows the first N rows, then "Show all M"', () => {
    const { doc, win } = view(table('::: table filter=Area limit=2 sort=Due'));
    const block = doc.querySelector('.vd-table');
    expect(visible(block).map((r) => r.cells[0].textContent)).toEqual(['b', 'c']);
    const more = block.querySelector('.vd-show-all');
    expect(more.hidden).toBe(false);
    expect(more.textContent).toBe('Show all 4');
    // the count reports every matching row, not just the shown ones
    expect(block.querySelector('.vd-count').textContent).toBe('4 of 4 · Clear');
    const area = block.querySelector('select');
    area.value = 'Data';
    fire(win, area, 'change');
    expect(more.hidden).toBe(true);
    area.value = '';
    fire(win, area, 'change');
    expect(more.hidden).toBe(false);
    more.click();
    expect(visible(block)).toHaveLength(4);
    expect(more.hidden).toBe(true);
  });

  it('sort=Col:desc sets the initial order and aria-sort; mobile=cards labels every cell', () => {
    const { doc } = view(table('::: table sort=Due:desc mobile=cards'));
    const block = doc.querySelector('.vd-table');
    expect(rowsOf(block).map((r) => r.cells[0].textContent)).toEqual(['d', 'a', 'c', 'b']);
    expect(block.querySelectorAll('thead th')[3].getAttribute('aria-sort')).toBe('descending');
    expect(block.getAttribute('data-mobile')).toBe('cards');
    expect(rowsOf(block)[0].cells[4].getAttribute('data-label')).toBe('Notes');
  });

  it('named styles still badge the cells inside the enhanced table', () => {
    const { doc } = view('---\nstyles:\n  status:\n    Done: badge green\n---\n\n' + table('::: table search style=status:Status'));
    expect(doc.querySelector('.vd-table td .vd-badge[data-color="green"]').textContent).toBe('Done');
  });

  it('filter presets are emitted as JSON so commas in values survive', () => {
    const { html } = render('::: table filter=Area:"Sea, port"|Data\n| Area |\n|---|\n| Data |\n\n:::\n');
    const m = /data-filter-preset="([^"]*)"/.exec(html);
    expect(JSON.parse(m[1].replace(/&quot;/g, '"'))).toEqual({ Area: ['Sea, port', 'Data'] });
  });
});

describe('viewer: layouts', () => {
  it('cards mobile=carousel: the strip is a focusable scroll region', () => {
    const { doc } = view('::: cards mobile=carousel\n### A\nx\n\n### B\ny\n:::\n');
    const wrap = doc.querySelector('.vd-cards[data-mobile="carousel"] > .vd-items');
    expect(wrap.getAttribute('tabindex')).toBe('0');
    expect(wrap.getAttribute('role')).toBe('region');
  });

  it('the stylesheet has the carousel, hidden-column and tone-icon rules', () => {
    const css = readFileSync(join(root, 'viewer/styles.css'), 'utf8');
    expect(css).toContain('.vd-cards[data-mobile="carousel"]');
    // no stale cards CSS: every cards data-mobile value in the stylesheet is a schema value
    // (scroll became a cards value with viewer-mobile-cols-max-two)
    for (const m of css.matchAll(/\.vd-cards\[data-mobile="(\w+)"\]/g)) expect(BLOCKS.cards.mobile.values).toContain(m[1]);
    expect(css).toContain('.vd-table:not(.is-revealed) .vd-col-hidden');
    expect(css).toMatch(/\.vd-callout\[data-tone="warning"\] \{ --tone-icon/);
    expect(css).not.toContain('.vd-status');
  });

  it('metric tiles: intro above the tiles, each source line its own row', () => {
    const { doc } = view('::: metrics cols=3\n### Quarter\n+++ Revenue\n$1.25M\n[+8%]{.up .green} vs Q3\nTarget was $1.2M\n:::\n');
    const block = doc.querySelector('.vd-metrics');
    expect(block.querySelector(':scope > .vd-title, :scope > .vd-intro').textContent).toContain('Quarter');
    const tile = block.querySelector('.vd-metric');
    expect(tile.querySelector('.vd-metric-value').textContent).toBe('$1.25M');
    expect([...tile.querySelectorAll('.vd-metric-detail')].map((x) => x.textContent)).toEqual(['▲up +8% vs Q3', 'Target was $1.2M']);
  });
});

// ---------------------------------------------------------------------------
// linter: every code in "Lint codes changed in V1.3"

describe('lint codes (spec: "Lint codes changed in V1.3")', () => {
  const codes = (src, opts) => lint(src, opts).map((w) => w.code);
  const cases = [
    ['W101', '::: callout\nx\n'],
    ['W105', 'uses: theme=ocean\n\n# T\n'],
    ['W202', '::: table exclude=Notes\n| a |\n|---|\n| 1 |\n\n:::\n'],
    ['W202', '::: table highlight=Done:green\n| a |\n|---|\n| 1 |\n\n:::\n'],
    ['W206', '::: details My title\nx\n:::\n'],
    ['W208', '::: cards carousel\n### A\nx\n:::\n'],
    ['W209', '[x]{.sparkle}\n'],
    ['W211', '::: progress\n- Docs: 60\n:::\n'],
    ['W213', '::: metrics\n- Revenue: [+8%]{.up}\n:::\n'],
    ['W214', '---\nstyles:\n  status:\n    Done: badge sparkle\n---\n'],
    ['W214', '::: table style=nope\n| a |\n|---|\n| 1 |\n\n:::\n'],
    ['W215', '---\nstyles:\n  status:\n    Blokced: badge red\n---\n\n::: table style=status\n| S |\n|---|\n| Blocked |\n\n:::\n'],
    ['W216', '---\nstyles:\n  status:\n    Done: badge green\n---\n\n[Open]{.status}\n'],
    ['W217', '---\ntheme: nothere\n---\n\n# T\n'],
    ['W303', '::: cards\n--- Build\nx\n:::\n'],
    ['W401', '::: callout\n**Bold title**\nx\n:::\n'],
    ['W402', '::: cards\n### A\nx\n\n## Big\ny\n:::\n'],
    ['W403', '::: cards\nSetext\n------\n### A\nx\n:::\n'],
    ['W404', '::: cards\nno titles here\n:::\n'],
  ];
  it.each(cases)('%s', (code, src) => {
    expect(codes(src)).toContain(code);
  });

  it('dropped codes W207, W210 and W212 never appear', () => {
    const all = cases.flatMap(([, src]) => codes(src));
    const extra = codes('::: metrics good=up\n- Revenue: 1250000 (+8%)\n:::\n\n::: table exclude=A\n| A |\n|---|\n| 1 |\n\n:::\n');
    for (const c of ['W207', 'W210', 'W212']) expect([...all, ...extra]).not.toContain(c);
  });

  it('unknown class words and missing themes are warnings (exit 0), not errors', async () => {
    const { isError } = await import('../src/lint.js');
    const ws = lint('---\ntheme: nothere\n---\n\n[x]{.brand}\n');
    expect(ws.map((w) => w.code).sort()).toEqual(['W209', 'W217']);
    expect(ws.some(isError)).toBe(false);
  });

  it('every lint warning has a 1-based line number', () => {
    for (const [, src] of cases) for (const w of lint(src)) expect(w.line).toBeGreaterThanOrEqual(1);
  });
});

// ---------------------------------------------------------------------------
// formatter: V1 rewrites and per-component spacing (§3.1, D18)

describe('fmt: V1 rewrites', () => {
  it('--- Label -> +++ Label in child blocks', () => {
    expect(fmt('::: cards\n--- Build\nx\n--- QA\ny\n:::\n')).toBe('::: cards\n+++ Build\nx\n\n+++ QA\ny\n:::\n');
  });

  it('uses: -> front matter theme header', () => {
    expect(fmt('uses: theme=Ocean\n\n# Title\n')).toBe('---\ntheme: ocean\n---\n\n# Title\n');
  });

  it('opener titles move into the body (panel) or above the block (children)', () => {
    expect(fmt('::: callout warning Freeze window\nBody\n:::\n')).toBe('::: callout warning\n### Freeze window\nBody\n:::\n');
    expect(fmt('::: cards Overview\n### A\nx\n:::\n')).toBe('## Overview\n\n::: cards\n### A\nx\n:::\n');
  });

  it('aliases and option spellings become canonical', () => {
    expect(fmt(':::alert tone=warning\nx\n:::\n')).toBe('::: callout warning\nx\n:::\n');
    expect(fmt('::: {Cards} carousel\n### A\nx\n:::\n')).toBe('::: cards mobile=carousel\n### A\nx\n:::\n');
  });
});

describe('fmt: per-component spacing', () => {
  const same = (a, b) => expect(render(a).html).toBe(render(b).html);
  const cases = [
    ['callout compact', '::: callout warning\n\n### Freeze\n\nBody\n\n:::\n', '::: callout warning\n### Freeze\nBody\n:::\n'],
    ['details compact', '::: details\n\n### Why\n\nBecause.\n\n:::\n', '::: details\n### Why\nBecause.\n:::\n'],
    ['list blocks compact', '::: progress\n\n### R\n\n- A: 60%\n\n:::\n', '::: progress\n### R\n- A: 60%\n:::\n'],
    ['children: one blank line before later titles', '::: tabs\n\n### A\na\n### B\nb\n\n:::\n', '::: tabs\n### A\na\n\n### B\nb\n:::\n'],
    ['metric tiles', '::: metrics\n### Q\n\n+++ R\n$1\n+++ C\n2%\n:::\n', '::: metrics\n### Q\n+++ R\n$1\n\n+++ C\n2%\n:::\n'],
    ['table: blank line before and after', '::: table\n### T\n| a |\n|---|\n| 1 |\n:::\n', '::: table\n### T\n\n| a |\n|---|\n| 1 |\n\n:::\n'],
    ['section: blank lines around nested blocks', '::: section\n### S\ntext\n::: callout\nx\n:::\n:::\n', '::: section\n### S\n\ntext\n\n::: callout\nx\n:::\n\n:::\n'],
    ['top-level blocks: one blank line around', 'Intro\n::: callout\nx\n:::\nAfter\n', 'Intro\n\n::: callout\nx\n:::\n\nAfter\n'],
  ];
  it.each(cases)('%s', (_, input, want) => {
    const out = fmt(input);
    expect(out).toBe(want);
    expect(fmt(out)).toBe(out); // idempotent
    if (!/^::: table/.test(input) && !/^Intro/.test(input)) same(input, out);
  });

  it('proposes closers for unclosed blocks before the next # or ## heading', () => {
    expect(fmt('::: callout\n### Open\nx\n\n## Next\ntext\n')).toBe('::: callout\n### Open\nx\n:::\n\n## Next\ntext\n');
  });
});
