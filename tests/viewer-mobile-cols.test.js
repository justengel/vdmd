// Phones: cols= is a maximum (at most 2 cards / metric tiles per row), and
// mobile=scroll on cards and metrics gives one swipeable row instead.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer } from '../scripts/build-viewer.js';
import { render, lint, fmt } from '../src/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'viewer/styles.css'), 'utf8');

const dom = (html) => new JSDOM(`<body>${html}</body>`).window.document.body;
const codes = (src) => lint(src).map((w) => w.code);

// Body of the first `@container vdblock (max-width: Npx) {` at-rule.
function container(px) {
  const head = `@container vdblock (max-width: ${px}px) {`;
  const at = css.indexOf(head);
  if (at < 0) return '';
  let depth = 1;
  let i = at + head.length;
  const start = i;
  for (; i < css.length && depth; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') depth--;
  }
  return css.slice(start, i - 1);
}

// Declarations of every rule (in `text`) whose selector list includes `sel`.
function rule(text, sel) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1].split(',').map((s) => s.replace(/\/\*[\s\S]*?\*\//g, '').trim()).includes(sel)) out.push(m[2]);
  }
  return out.join(';');
}

// The same text with every @container / @media block removed (wide screens).
function topLevel(text) {
  let out = '';
  let depth = 0;
  let inAt = false;
  for (let i = 0; i < text.length; i++) {
    if (!inAt && text[i] === '@' && /^@(container|media)/.test(text.slice(i))) {
      inAt = true;
      depth = 0;
    }
    if (inAt) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}' && --depth === 0) inAt = false;
      continue;
    }
    out += text[i];
  }
  return out;
}

const cards = (opener, n = 4) => `::: cards ${opener}\n${Array.from({ length: n }, (_, i) => `### C${i}\nx\n`).join('\n')}:::\n`;
const metrics = (opener, n = 4) => `::: metrics ${opener}\n${Array.from({ length: n }, (_, i) => `- M${i}: ${i}`).join('\n')}\n:::\n`;

describe('render: mobile=scroll on cards and metrics', () => {
  it('cards mobile=scroll renders data-mobile scroll and keeps data-cols', () => {
    const s = dom(render(cards('cols=4 mobile=scroll')).html).querySelector('.vd-cards');
    expect(s.getAttribute('data-mobile')).toBe('scroll');
    expect(s.getAttribute('data-cols')).toBe('4');
  });

  it('metrics mobile=scroll renders data-mobile scroll in list form', () => {
    const s = dom(render(metrics('cols=4 mobile=scroll')).html).querySelector('.vd-metrics');
    expect(s.getAttribute('data-form')).toBe('list');
    expect(s.getAttribute('data-mobile')).toBe('scroll');
    expect(s.querySelector(':scope > .vd-metric-grid').getAttribute('data-cols')).toBe('4');
  });

  it('metrics mobile=scroll renders data-mobile scroll in tile form', () => {
    const s = dom(render('::: metrics mobile=scroll\n+++ A\n1\n\n+++ B\n2\n:::\n').html).querySelector('.vd-metrics');
    expect(s.getAttribute('data-form')).toBe('tiles');
    expect(s.getAttribute('data-mobile')).toBe('scroll');
    expect(s.querySelector(':scope > .vd-metric-grid')).not.toBeNull();
  });

  it('metrics mobile=stack is accepted', () => {
    const s = dom(render(metrics('mobile=stack')).html).querySelector('.vd-metrics');
    expect(s.getAttribute('data-mobile')).toBe('stack');
    expect(codes(metrics('mobile=stack'))).toEqual([]);
  });

  it('no mobile option: metrics have no data-mobile, cards keep the stack default', () => {
    expect(render(metrics('cols=3')).html).not.toContain('data-mobile');
    expect(dom(render(cards('cols=3')).html).querySelector('.vd-cards').getAttribute('data-mobile')).toBe('stack');
  });
});

describe('lint and fmt: mobile=scroll', () => {
  it('mobile=scroll on cards and metrics is lint-clean', () => {
    expect(codes(cards('mobile=scroll'))).toEqual([]);
    expect(codes(metrics('mobile=scroll'))).toEqual([]);
  });

  it('unknown mobile values still warn W204 on cards and metrics', () => {
    const w = lint(metrics('mobile=wiggle'));
    expect(w.map((x) => x.code)).toEqual(['W204']);
    expect(w[0].message).toContain('stack|scroll');
    expect(codes(cards('mobile=wiggle'))).toEqual(['W204']);
    expect(lint(cards('mobile=wiggle'))[0].message).toContain('stack|carousel|scroll');
  });

  it('bare scroll is ignored with W208 and fmt rewrites it to mobile scroll', () => {
    expect(codes(cards('scroll'))).toEqual(['W208']);
    expect(codes(metrics('scroll'))).toEqual(['W208']);
    expect(dom(render(cards('scroll')).html).querySelector('.vd-cards').getAttribute('data-mobile')).toBe('stack');
    expect(render(metrics('scroll')).html).not.toContain('data-mobile');
    expect(fmt(cards('scroll', 1))).toBe(cards('mobile=scroll', 1));
    expect(fmt(metrics('scroll', 1))).toBe(metrics('mobile=scroll', 1));
  });
});

describe('css: phones wrap at most 2 per row; mobile=scroll is one row', () => {
  const phone = container(600);
  const small = container(520);

  it('phones: cols is a maximum, at most 2 per row and never an automatic carousel', () => {
    // cards: 2 per row by default on phones, 1 when cols=1
    expect(rule(phone, '.vd-cards > .vd-items')).toMatch(/grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
    expect(rule(phone, '.vd-cards[data-cols="1"] > .vd-items')).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(rule(phone, '.vd-cards > .vd-items')).not.toMatch(/display:\s*flex|overflow/);
    // metrics: 2 per row by default on phones, 1 when cols=1
    expect(rule(small, '.vd-metric-grid')).toMatch(/grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
    expect(rule(small, '.vd-metric-grid[data-cols="1"]')).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(rule(small, '.vd-metric-grid')).not.toMatch(/display:\s*flex|overflow/);
    // the old rule (one card per row whatever cols= says) is gone
    expect(rule(phone, '.vd-cards > .vd-items')).not.toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)\s*(;|$)/);
  });

  it.each([
    [600, '.vd-cards[data-mobile="scroll"] > .vd-items'],
    [520, '.vd-metrics[data-mobile="scroll"] > .vd-metric-grid'],
  ])('narrow %ipx: %s is one sideways row with scroll snap and no vertical scrollbar', (px, sel) => {
    const r = rule(container(px), sel);
    expect(r).toMatch(/display:\s*flex/);
    expect(r).toMatch(/overflow-x:\s*auto/);
    expect(r).toMatch(/overflow-y:\s*hidden/);
    expect(r).toMatch(/scroll-snap-type:\s*x mandatory/);
  });

  it('scroll items do not shrink and snap to their start', () => {
    for (const r of [rule(phone, '.vd-cards[data-mobile="scroll"] > .vd-items > .vd-child'), rule(small, '.vd-metrics[data-mobile="scroll"] > .vd-metric-grid > .vd-metric')]) {
      expect(r).toMatch(/flex:\s*0 0 \d+%/);
      expect(r).toMatch(/scroll-snap-align:\s*start/);
    }
  });

  it('wide screens: mobile scroll has no effect outside the narrow container rules', () => {
    const wide = topLevel(css);
    expect(wide).not.toContain('data-mobile="scroll"');
    expect(wide).not.toContain('data-mobile="carousel"');
  });
});

describe('viewer: mobile=scroll strips are focusable scroll regions', () => {
  let html;
  beforeAll(async () => {
    const out = await buildViewer({ quiet: true, write: false });
    html = out.find((o) => o.name === 'vdocmd-viewer.html').html;
  }, 120000);

  function view(src) {
    const tag = `<script type="text/vdocmd" id="vdocmd-src" data-name="t.vdocmd">\n${src}</script>`;
    const page = html.replace('<script type="text/plain" id="vdocmd-mermaid">', () => `${tag}\n<script type="text/plain" id="vdocmd-mermaid">`);
    const d = new JSDOM(page, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'file:///C:/vdocmd/dist/page.html', virtualConsole: new VirtualConsole() });
    return d.window.document;
  }

  it('cards and metrics with mobile scroll get tabindex 0 and role region', () => {
    const doc = view(`${cards('mobile=scroll', 2)}\n${metrics('mobile=scroll', 3)}`);
    const strip = doc.querySelector('.vd-cards[data-mobile="scroll"] > .vd-items');
    expect(strip.getAttribute('tabindex')).toBe('0');
    expect(strip.getAttribute('role')).toBe('region');
    const grid = doc.querySelector('.vd-metrics[data-mobile="scroll"] > .vd-metric-grid');
    expect(grid.getAttribute('tabindex')).toBe('0');
    expect(grid.getAttribute('role')).toBe('region');
    expect(grid.getAttribute('aria-label')).toBe('Scrollable metrics');
  });

  it('metrics without mobile scroll are not focusable', () => {
    const doc = view(metrics('cols=4', 3));
    expect(doc.querySelector('.vd-metric-grid').hasAttribute('tabindex')).toBe(false);
  });
});
