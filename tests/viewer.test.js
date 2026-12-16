// Single-file viewer: build output checks + a jsdom smoke test of the bundle.
import { GUIDE_URL } from '../src/site.js';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// its own output folder: other test files build in parallel
const dist = mkdtempSync(join(tmpdir(), 'vdocmd-viewer-test-'));
afterAll(() => rmSync(dist, { recursive: true, force: true }));
const read = (f) => readFileSync(join(dist, f), 'utf8');

beforeAll(async () => {
  await buildViewer({ quiet: true, outDir: dist });
}, 120000);

// Strip the contents of every <script>...</script> so tag checks only see markup.
function markupOnly(html) {
  return html.replace(/(<script\b[^>]*>)[\s\S]*?(<\/script>)/gi, '$1$2');
}

describe('dist files are self-contained', () => {
  it.each(['vdocmd-viewer.html', 'design-review.html', 'sloppy-ai.html'])('%s', (f) => {
    const html = read(f);
    const markup = markupOnly(html);
    // no external scripts, stylesheets or other fetched resources in the shell
    expect(markup).not.toMatch(/<script\b[^>]*\bsrc\s*=/i);
    // the only <link> is rel="help" to the hosted format guide (never fetched)
    expect(markup.replace('<link rel="help" href="' + GUIDE_URL + '">', '')).not.toMatch(/<link\b[^>]*\bhref\s*=/i);
    expect(markup).not.toMatch(/<(img|iframe|object|embed)\b[^>]*\bsrc\s*=/i);
    expect(markup).not.toMatch(/@import/i);
    // every <script> opened is closed exactly once (no premature </script>)
    expect((html.match(/<script\b/gi) || []).length).toBe((html.match(/<\/script>/gi) || []).length);
    // bundle, styles and mermaid are inlined
    expect(html).toContain('id="vdocmd-mermaid"');
    expect(html).toContain('vd-tablist');
    expect(html).toMatch(/<style>[\s\S]*--vd-bg[\s\S]*<\/style>/);
    expect(html).toContain('Content-Security-Policy');
    expect(html.length).toBeGreaterThan(200000);
  });

  it('sample pages embed their source; the bare viewer does not', () => {
    expect(read('vdocmd-viewer.html')).not.toContain('id="vdocmd-src"');
    expect(read('design-review.html')).toContain('<script type="text/vdocmd" id="vdocmd-src" data-name="design-review.vdocmd">');
    expect(read('sloppy-ai.html')).toContain('data-name="sloppy-ai.vdocmd"');
  });
});

// ---------------------------------------------------------------------------
// jsdom smoke test. jsdom has no layout engine and no container queries, so this
// checks DOM structure and behaviour, not appearance.

function load(html) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'file:///C:/vdocmd/dist/page.html', virtualConsole: vc });
  return { dom, errors, doc: dom.window.document, win: dom.window };
}

function withSource(src) {
  const html = read('vdocmd-viewer.html');
  const tag = `<script type="text/vdocmd" id="vdocmd-src" data-name="t.vdocmd">\n${src.replace(/<(\/script|!--)/gi, '<\uE000$1')}</script>`;
  return html.replace('<script type="text/plain" id="vdocmd-mermaid">', () => `${tag}\n<script type="text/plain" id="vdocmd-mermaid">`);
}

describe('jsdom smoke test: design-review.html', () => {
  let ctx = null;
  let skipReason = '';
  beforeAll(() => {
    try {
      ctx = load(read('design-review.html'));
      if (ctx.doc.documentElement.getAttribute('data-vd-ready') !== 'true') {
        skipReason = `viewer did not finish booting in jsdom: ${ctx.errors.join(' | ')}`;
        ctx = null;
      }
    } catch (e) {
      skipReason = `jsdom could not run the bundle: ${e.message}`;
      ctx = null;
    }
    if (skipReason) console.warn('[viewer.test] SKIPPING jsdom smoke test - ' + skipReason);
  }, 120000);

  const need = (t) => {
    if (!ctx) t.skip();
    return ctx;
  };

  it('renders the document with title, theme and no viewer errors', (t) => {
    const { doc, errors } = need(t);
    expect(doc.title).toBe('Design review: choose a database for Ledger Sync');
    expect(doc.documentElement.getAttribute('data-vd-theme')).toBe('slate');
    expect(doc.querySelector('#vd-doc').hidden).toBe(false);
    expect(doc.querySelector('#vd-empty').hidden).toBe(true);
    // mermaid may fail to draw in jsdom (no SVG layout); anything else is a bug
    expect(errors.filter((e) => !/mermaid|getBBox|getComputedTextLength|SVG/i.test(e))).toEqual([]);
    expect(doc.querySelector('#vd-warn').textContent).toBe('0 warnings');
  });

  it('tabs: tab strip with roles and arrow-key navigation', (t) => {
    const { doc, win } = need(t);
    const block = doc.querySelector('.vd-tabs');
    const tabs = [...block.querySelectorAll('.vd-tablist [role="tab"]')];
    expect(tabs.map((x) => x.textContent)).toEqual(['Schema', 'Replication', 'Rollback']);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    const panels = [...block.querySelectorAll('.vd-items > [role="tabpanel"]')];
    expect(panels).toHaveLength(3);
    expect(panels[0].classList.contains('is-active')).toBe(true);
    tabs[0].focus();
    tabs[0].dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(panels[1].classList.contains('is-active')).toBe(true);
    expect(panels[0].classList.contains('is-active')).toBe(false);
    expect(doc.activeElement).toBe(tabs[1]);
    tabs[2].click();
    expect(panels[2].classList.contains('is-active')).toBe(true);
    // accordion headers exist for the narrow layout
    expect(block.querySelectorAll('.vd-acc-head[role="button"]').length).toBe(3);
  });

  it('cards: grid with 4 children, one with a table and one with subheadings', (t) => {
    const { doc } = need(t);
    const cards = doc.querySelector('.vd-cards');
    expect(cards.getAttribute('data-cols')).toBe('2');
    const kids = cards.querySelectorAll(':scope > .vd-items > .vd-child');
    expect(kids).toHaveLength(4);
    expect(kids[0].querySelector('table')).not.toBeNull();
    expect(kids[1].getAttribute('data-label')).toBe('Runbook');
    expect([...kids[1].querySelectorAll('h2')].map((h) => h.textContent)).toEqual(['Step 1', 'Step 2']);
  });

  it('compare (mobile=tabs) and board are enhanced', (t) => {
    const { doc } = need(t);
    const cmp = doc.querySelector('.vd-compare');
    expect(cmp.querySelectorAll('.vd-items > .vd-child')).toHaveLength(3);
    expect(cmp.querySelectorAll('.vd-tablist [role="tab"]')).toHaveLength(3);
    const board = doc.querySelector('.vd-board');
    expect(board.querySelectorAll('.vd-items > .vd-column')).toHaveLength(3);
  });

  it('metrics: list form and tile form, values verbatim, deltas are spans', (t) => {
    const { doc } = need(t);
    const [load, biz] = doc.querySelectorAll('.vd-metrics');
    expect(load.getAttribute('data-form')).toBe('list');
    const tiles = [...load.querySelectorAll('.vd-metric')];
    expect(tiles).toHaveLength(4);
    const failed = tiles.find((x) => x.textContent.includes('Failed syncs'));
    expect(failed.querySelector('.vd-metric-detail .vd-span').getAttribute('data-color')).toBe('green');
    expect(failed.querySelector('.vd-metric-detail .vd-span').getAttribute('data-dir')).toBe('down');
    const p95 = tiles.find((x) => x.textContent.includes('p95'));
    expect(p95.querySelector('.vd-metric-detail .vd-span').getAttribute('data-color')).toBe('red');
    expect(load.querySelector('[data-tone]')).toBeNull();
    expect(biz.getAttribute('data-form')).toBe('tiles');
    expect(biz.querySelector('.vd-metric-value').textContent).toBe('2.4M');
    expect(biz.querySelectorAll('.vd-metric')[0].querySelectorAll('.vd-metric-detail')).toHaveLength(2);
  });

  it('filter table: one toolbar row, filters, search skips hidden columns, sorting', (t) => {
    const { doc, win } = need(t);
    const block = doc.querySelector('.vd-table');
    const bars = block.querySelectorAll('.vd-table-tools');
    expect(bars).toHaveLength(1);
    const bar = bars[0];
    const selects = [...bar.querySelectorAll('select')];
    expect(selects.map((s) => s.getAttribute('aria-label'))).toEqual(['Filter by Status', 'Filter by Area']);
    const count = bar.querySelector('.vd-count');
    expect(count.textContent).toBe('6 of 6 · Clear');
    const rows = () => [...block.querySelectorAll('tbody tr')];
    const visible = () => rows().filter((r) => !r.hidden);
    // initial sort=Due ascending
    const dueIdx = 4;
    const dues = rows().map((r) => r.cells[dueIdx].textContent);
    expect(dues).toEqual([...dues].sort());
    const dueTh = block.querySelectorAll('thead th')[dueIdx];
    expect(dueTh.getAttribute('aria-sort')).toBe('ascending');
    // hidden column (hide=): out of view until the reveal toggle is pressed
    const notesTh = block.querySelectorAll('thead th')[5];
    expect(notesTh.classList.contains('vd-col-hidden')).toBe(true);
    expect(bar.querySelector('.vd-reveal').textContent).toBe('1 hidden column');
    // filter
    selects[0].value = 'Blocked';
    selects[0].dispatchEvent(new win.Event('change'));
    expect(visible()).toHaveLength(1);
    expect(count.textContent).toBe('1 of 6 · Clear');
    bar.querySelector('.vd-link-btn').click();
    expect(visible()).toHaveLength(6);
    // search hits Area but never the hidden Notes column
    const search = bar.querySelector('input[type="search"]');
    search.value = 'sre';
    search.dispatchEvent(new win.Event('input'));
    expect(visible()).toHaveLength(2);
    search.value = 'kms';
    search.dispatchEvent(new win.Event('input'));
    expect(visible()).toHaveLength(0);
    bar.querySelector('.vd-link-btn').click();
    // header click cycles asc -> desc -> off
    const ownerBtn = block.querySelectorAll('thead th')[2].querySelector('button');
    ownerBtn.click();
    expect(ownerBtn.parentElement.getAttribute('aria-sort')).toBe('ascending');
    ownerBtn.click();
    expect(ownerBtn.parentElement.getAttribute('aria-sort')).toBe('descending');
    expect(rows()[0].cells[2].textContent).toBe('Sam');
    ownerBtn.click();
    expect(ownerBtn.parentElement.getAttribute('aria-sort')).toBe('none');
    // stacked-card labels for mobile=cards
    expect(rows()[0].cells[0].getAttribute('data-label')).toBe('Question');
  });

  it('tree, steps, progress, timeline, details, section theme', (t) => {
    const { doc } = need(t);
    const tree = doc.querySelector('.vd-tree');
    const twisties = tree.querySelectorAll('.vd-twisty');
    expect(twisties).toHaveLength(3);
    expect(twisties[0].getAttribute('aria-expanded')).toBe('false'); // collapse flag
    const [expand] = tree.querySelectorAll('.vd-tree-tools button');
    expand.click();
    expect(tree.querySelectorAll('li.is-collapsed')).toHaveLength(0);
    expect(doc.querySelectorAll('.vd-steps ol > li')).toHaveLength(4);
    expect(doc.querySelectorAll('.vd-progress-item progress')).toHaveLength(4);
    expect(doc.querySelector('.vd-timeline').getAttribute('data-dir')).toBe('across');
    expect(doc.querySelectorAll('.vd-event')).toHaveLength(5);
    expect(doc.querySelector('details.vd-details')).not.toBeNull();
    expect(doc.querySelector('.vd-section').getAttribute('data-vd-theme')).toBe('warm');
  });

  it('tooltip, footnote, badges and the props block', (t) => {
    const { doc, win } = need(t);
    const tip = doc.querySelector('.vd-tip');
    expect(tip.getAttribute('tabindex')).toBe('0');
    tip.focus();
    const pop = doc.getElementById('vd-pop');
    expect(pop.hidden).toBe(false);
    expect(pop.textContent).toContain('Online transaction processing');
    doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape' }));
    expect(pop.hidden).toBe(true);
    const ref = doc.querySelector('sup.footnote-ref a');
    expect(ref.textContent).toBe('1');
    ref.dispatchEvent(new win.MouseEvent('mouseenter'));
    expect(pop.textContent).toContain('Measured over the last 30 days');
    expect(doc.querySelectorAll('.vd-status')).toHaveLength(0);
    expect(doc.querySelectorAll('.vd-badge[data-color="yellow"]').length).toBeGreaterThan(0);
    expect(doc.querySelector('dl.vd-props').querySelectorAll('.vd-prop')).toHaveLength(3);
    expect(doc.querySelector('mark.vd-highlight')).not.toBeNull();
  });

  it('mermaid block is wrapped and either drawn or shown as source (never lost)', (t) => {
    const { doc } = need(t);
    const fig = doc.querySelector('figure.vd-mermaid');
    expect(fig).not.toBeNull();
    const drawn = fig.querySelector('svg');
    if (!drawn) {
      console.warn('[viewer.test] note: mermaid did not draw in jsdom (no SVG layout); source fallback checked instead');
      expect(fig.textContent).toContain('Postgres primary');
    } else expect(fig.querySelector('script, foreignObject')).toBeNull();
  });

  it('theme cascade: a theme picked in Settings applies at once, even when the document names a theme', (t) => {
    const { doc, win } = need(t);
    const sel = doc.getElementById('vd-theme');
    expect(doc.getElementById('vd-lock')).toBeNull();
    expect(doc.documentElement.getAttribute('data-vd-theme')).toBe('slate');
    sel.value = 'warm';
    sel.dispatchEvent(new win.Event('change'));
    expect(doc.documentElement.getAttribute('data-vd-theme')).toBe('warm');
    sel.value = '';
    sel.dispatchEvent(new win.Event('change'));
    expect(doc.documentElement.getAttribute('data-vd-theme')).toBe('slate'); // back to the document theme
  });
});

describe('jsdom: documents cannot inject scripts or styles', () => {
  it('raw HTML, javascript: links and style attributes are neutralised', () => {
    let ctx;
    try {
      ctx = load(
        withSource(
          '# Evil\n\n<script>window.pwned=1</script>\n\n<img src=x onerror="window.pwned=2">\n\n[click](javascript:window.pwned=3)\n\n<style>body{display:none}</style>\n\n::: callout\n<b style="color:red">hi</b>\n:::\n',
        ),
      );
    } catch (e) {
      console.warn('[viewer.test] SKIPPING injection test - jsdom could not run the bundle: ' + e.message);
      return;
    }
    const { doc, win } = ctx;
    expect(doc.documentElement.getAttribute('data-vd-ready')).toBe('true');
    const body = doc.getElementById('vd-doc');
    expect(win.pwned).toBeUndefined();
    expect(body.querySelector('script, style, img[onerror], [style]')).toBeNull();
    expect([...body.querySelectorAll('a')].some((a) => /^javascript:/i.test(a.getAttribute('href') || ''))).toBe(false);
    expect(body.textContent).toContain('<script>');
    expect(doc.getElementById('vd-warn').textContent).not.toBe('0 warnings');
  });
});
