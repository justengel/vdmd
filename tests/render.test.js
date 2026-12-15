import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { render } from '../src/index.js';

const dom = (html) => new JSDOM(`<body>${html}</body>`).window.document.body;
const r = (src) => {
  const out = render(src);
  return { ...out, body: dom(out.html), codes: out.warnings.map((w) => w.code) };
};

describe('render: openers (SPEC-v1.3 §2)', () => {
  it('no braces; block is the implicit first key; nothing on the opener renders', () => {
    const a = r('::: cards\n### A\nx\n:::\n').html;
    expect(r('::: block=cards\n### A\nx\n:::\n').html).toBe(a);
    expect(r('::: {Cards}\n### A\nx\n:::\n').html).toBe(a);
    expect(r(':::cards\n### A\nx\n:::\n').html).toBe(a);
    const t = r('::: cards Team Plan\n### A\nx\n:::\n');
    expect(t.body.textContent).not.toContain('Team');
    expect(t.codes).toEqual(['W206']);
  });

  it('bare non-flag values are ignored with W208', () => {
    const { body, codes } = r('::: cards carousel\n### A\nx\n:::\n');
    expect(body.querySelector('.vd-cards').getAttribute('data-mobile')).toBe('stack');
    expect(codes).toEqual(['W208']);
  });

  it('key: value and quoted values', () => {
    const { body } = r('::: table filter="Due date",Owner sort: Owner\n| Due date | Owner |\n|---|---|\n| 1 | a |\n\n:::\n');
    const s = body.querySelector('.vd-table');
    expect(s.getAttribute('data-filter')).toBe('Due date,Owner');
    expect(s.getAttribute('data-sort')).toBe('Owner');
  });
});

describe('render: callouts (§6)', () => {
  it('bare tone is canonical; tone= and the alias work; no tone is a plain note', () => {
    const { body } = r('::: callout warning\n### Freeze\nBody.\n:::\n\n::: callout tone=danger\nX\n:::\n\n::: tip\nY\n:::\n\n::: callout\nPlain.\n:::\n');
    const cs = body.querySelectorAll('.vd-block.vd-callout');
    expect([...cs].map((c) => c.getAttribute('data-tone'))).toEqual(['warning', 'danger', 'tip', null]);
    expect(cs[0].querySelector('.vd-title').textContent).toBe('Freeze');
    expect(cs[0].querySelector('.vd-body').textContent.trim()).toBe('Body.');
    expect(cs[0].querySelector('.vd-body h3')).toBeNull();
    expect(cs[3].querySelector('.vd-title')).toBeNull();
  });

  it('a +++ Title on the first body line is the title', () => {
    const { body } = r('::: callout\n+++ Heads up\nBody.\n:::\n');
    expect(body.querySelector('.vd-title').textContent).toBe('Heads up');
    expect(body.textContent).not.toContain('+++');
  });

  it('collapse uses <details>; summary is the title, else the tone, else Note', () => {
    const { body } = r('::: callout danger collapse\n### Stop\nNo.\n:::\n\n::: callout tip collapse\nx\n:::\n\n::: callout collapse\ny\n:::\n');
    const ds = [...body.querySelectorAll('details.vd-callout')];
    expect(ds.map((d) => d.querySelector('summary').textContent)).toEqual(['Stop', 'Tip', 'Note']);
  });

  it('only the first body line can be a title; later headings are content', () => {
    const { body } = r('::: callout\nIntro.\n### Later\n:::\n');
    expect(body.querySelector('.vd-title')).toBeNull();
    expect(body.querySelector('.vd-body h3').textContent).toBe('Later');
  });
});

describe('render: children (§4)', () => {
  it('heading mode: first heading level is the child level; deeper headings are content', () => {
    const { body, codes } = r('::: cards cols=2\n### Build\nOne.\n\n### QA\n#### Waiting on\n- x\n:::\n');
    const kids = [...body.querySelectorAll('article.vd-child')];
    expect(kids.map((k) => k.getAttribute('data-label'))).toEqual(['Build', 'QA']);
    expect(kids[1].querySelector('h4').textContent).toBe('Waiting on');
    expect(codes).toEqual([]);
  });

  it('first heading wins over the largest heading (D3)', () => {
    const { body, codes } = r('::: cards\n### Build\nx\n## sub heading\ny\n### QA\nz\n:::\n');
    expect(body.querySelectorAll('article.vd-child')).toHaveLength(2);
    expect(body.querySelector('article.vd-child h2').textContent).toBe('sub heading');
    expect(codes).toEqual(['W402']);
  });

  it('marker mode: +++ Label children; every heading is content (D5)', () => {
    const { body } = r('::: cards\n+++ A\n## In\ntext\n:::\n');
    const kids = body.querySelectorAll('article.vd-child');
    expect(kids).toHaveLength(1);
    expect(kids[0].getAttribute('data-label')).toBe('A');
    expect(kids[0].querySelector('h2').textContent).toBe('In');
  });

  it('bare +++ is an untitled child', () => {
    const { body } = r('::: tabs\n+++\nFirst.\n+++ Two\nSecond.\n:::\n');
    const kids = body.querySelectorAll('article.vd-child');
    expect(kids).toHaveLength(2);
    expect(kids[0].classList.contains('vd-untitled')).toBe(true);
    expect(kids[0].querySelector('.vd-label')).toBeNull();
  });

  it('+++ is recognized with or without surrounding blank lines', () => {
    const a = r('::: cards\n+++ A\nx\n+++ B\ny\n:::\n');
    const b = r('::: cards\n\n+++ A\n\nx\n\n+++ B\n\ny\n\n:::\n');
    expect(a.html).toBe(b.html);
  });

  it('content before the first child is an intro above the children', () => {
    const { body } = r('::: cards\nShortlist.\n\n### Build\nx\n### Buy\ny\n:::\n');
    const s = body.querySelector('.vd-cards');
    expect(s.firstElementChild.className).toBe('vd-intro');
    expect(s.querySelector('.vd-intro').textContent.trim()).toBe('Shortlist.');
    expect(s.querySelectorAll('article.vd-child')).toHaveLength(2);
  });

  it('no titles: one untitled child with W404', () => {
    const { body, codes } = r('::: cards\nJust text.\n:::\n');
    expect(body.querySelectorAll('article.vd-child')).toHaveLength(1);
    expect(codes).toEqual(['W404']);
  });

  it('V1 --- Label renders as text with W303; --- *** ___ are hrs (D4, D6)', () => {
    const { body, codes } = r('::: cards\n### A\none\n\n---\n\ntwo\n\n***\n\n___\n:::\n\n::: tabs\n### T\nx\n--- QA\n:::\n');
    expect(body.querySelectorAll('.vd-cards .vd-child hr')).toHaveLength(3);
    expect(body.querySelectorAll('.vd-tabs .vd-child')).toHaveLength(1);
    expect(body.querySelector('.vd-tabs').textContent).toContain('--- QA');
    expect(codes).toEqual(['W303']);
  });

  it('headings inside lists, blockquotes, fences and nested blocks are never titles', () => {
    const src = '::: cards\n### A\n- item\n  ### in list\n> ### quoted\n```\n### code\n```\n::: callout\n### Inner title\n:::\n### B\nb\n:::\n';
    const { body } = r(src);
    const kids = [...body.querySelectorAll('.vd-cards > article.vd-child')];
    expect(kids.map((k) => k.getAttribute('data-label'))).toEqual(['A', 'B']);
    expect(kids[0].querySelector('.vd-callout .vd-title').textContent).toBe('Inner title');
  });

  it('setext headings are never titles (W403)', () => {
    const { body, codes } = r('::: cards\n### A\nText\n---\n:::\n');
    expect(body.querySelectorAll('article.vd-child')).toHaveLength(1);
    expect(codes).toEqual(['W403']);
  });

  it('cards: cols auto rule 1-3 -> n, 4 -> 2, 5-6 -> 3, 7+ -> 4, clamp 6 -> 4', () => {
    const mk = (n, opt = '') => `::: cards${opt}\n` + Array.from({ length: n }, (_, i) => `### C${i}\nx\n`).join('') + ':::\n';
    const cols = (src) => r(src).body.querySelector('.vd-cards').getAttribute('data-cols');
    expect(cols(mk(1))).toBe('1');
    expect(cols(mk(3))).toBe('3');
    expect(cols(mk(4))).toBe('2');
    expect(cols(mk(5))).toBe('3');
    expect(cols(mk(6))).toBe('3');
    expect(cols(mk(8))).toBe('4');
    expect(cols(mk(2, ' cols=6'))).toBe('4');
  });

  it('tabs, compare and board defaults', () => {
    const { body } = r('::: tabs\n### One\n1\n:::\n\n::: compare mobile=tabs\n### X\nx\n### Y\ny\n:::\n\n::: board\n### Todo\n- a\n- Blocked\n:::\n');
    expect(body.querySelector('.vd-tabs').getAttribute('data-mobile')).toBe('accordion');
    expect(body.querySelector('.vd-compare').getAttribute('data-mobile')).toBe('tabs');
    expect(body.querySelectorAll('.vd-compare .vd-child')).toHaveLength(2);
    const board = body.querySelector('.vd-board');
    expect(board.getAttribute('data-mobile')).toBe('scroll');
    expect(board.querySelectorAll('article.vd-column li')).toHaveLength(2);
    // no automatic status pill (D8)
    expect(board.querySelector('.vd-status, .vd-badge')).toBeNull();
  });

  it('nesting: block inside a child; 3rd level flattened', () => {
    const { body, codes } = r('::: tabs\n### A\n::: cards\n### B\n::: callout\nDeep.\n:::\n:::\n:::\n');
    expect(body.querySelector('.vd-tabs .vd-child .vd-cards .vd-child .vd-overnested')).not.toBeNull();
    expect(codes).toEqual(['W301']);
  });
});

describe('render: unclosed blocks (§4.5, D13)', () => {
  it('an unclosed callout runs to EOF: the ## heading is inside; banner at the top', () => {
    const { body, codes, html } = r('::: callout\nsome text\n## Next\nMore.\n');
    const c = body.querySelector('.vd-callout');
    expect(c.querySelector('h2').textContent).toBe('Next');
    expect(c.textContent).toContain('More.');
    expect(codes).toEqual(['W101']);
    const banner = body.firstElementChild;
    expect(banner.classList.contains('vd-banner')).toBe(true);
    expect(banner.getAttribute('role')).toBe('alert');
    expect(banner.textContent).toBe('1 block is not closed: line 1');
    expect(html.indexOf('vd-banner')).toBeLessThan(html.indexOf('vd-callout'));
  });

  it('an unclosed inner block ends at the outer closer', () => {
    const { body, codes } = r('::: cards\n+++ A\n::: callout\nInner.\n:::\n\nAfter.\n');
    const cards = body.querySelector('section.vd-cards');
    expect(cards.querySelector('.vd-callout').textContent).toContain('Inner.');
    expect(cards.textContent).not.toContain('After.');
    expect(cards.nextElementSibling.textContent).toBe('After.');
    expect(codes).toEqual(['W101']);
  });

  it('tabs never closed run to EOF; no banner when everything is closed', () => {
    const { body, codes } = r('::: tabs\n### One\nFirst\n### Two\nSecond\n');
    expect(body.querySelectorAll('.vd-tabs .vd-child')).toHaveLength(2);
    expect(codes).toEqual(['W101']);
    expect(r('::: tabs\n### One\nx\n:::\n').body.querySelector('.vd-banner')).toBeNull();
  });

  it('banner counts several unclosed blocks', () => {
    const { body } = r('::: cards\n+++ A\n::: callout\nInner.\n');
    expect(body.querySelector('.vd-banner').textContent).toBe('2 blocks are not closed: lines 1, 3');
  });

  it('::: inside code fences is code', () => {
    const { body, warnings } = r('```\n::: cards\n## x\n```\n');
    expect(body.querySelector('pre code').textContent).toBe('::: cards\n## x\n');
    expect(body.querySelector('.vd-block')).toBeNull();
    expect(warnings).toEqual([]);
  });
});

describe('render: no inference (§1)', () => {
  it('Key: Value paragraphs, status words and dates stay plain (D8, D9, D12)', () => {
    const { body } = r('Owner: Ops\nStatus: Done\n\n- Done\n- Blocked\n\n| Status |\n|---|\n| Done |\n\nDue 2026-12-20.\n');
    expect(body.querySelector('dl, .vd-props, .vd-status, .vd-badge')).toBeNull();
    expect(body.querySelector('p').textContent).toBe('Owner: Ops\nStatus: Done');
    expect(body.textContent).toContain('2026-12-20');
  });

  it('a uses: header is not read (W105) and renders as text', () => {
    const { body, theme, codes } = r('uses: theme=ocean\n# T\n');
    expect(theme).toBeNull();
    expect(body.querySelector('p').textContent).toBe('uses: theme=ocean');
    expect(codes).toEqual(['W105']);
  });

  it('front matter theme is read and front matter is not rendered', () => {
    const { body, theme } = r('---\ntheme: Ocean\nstyles:\n  s:\n    Done: badge green\n---\n# T\n');
    expect(theme).toBe('ocean');
    expect(body.querySelector('hr')).toBeNull();
    expect(body.textContent).not.toContain('theme');
    expect(r('---\ntheme: ./themes/brand\n---\nx\n').theme).toBe('./themes/brand');
    // a leading --- hr followed by prose is not front matter
    const hr = r('---\nJust a paragraph.\n\n---\nMore.\n');
    expect(hr.body.querySelectorAll('hr')).toHaveLength(2);
    expect(hr.body.textContent).toContain('Just a paragraph.');
  });

  it('exclude= and highlight= are unknown options (D15)', () => {
    const { body, codes } = r('::: table exclude=Notes highlight=Done:green\n| A | Notes |\n|---|---|\n| Done | n |\n\n:::\n');
    expect(codes).toEqual(['W202', 'W202']);
    expect(body.querySelector('.vd-table').hasAttribute('data-exclude')).toBe(false);
    expect(body.querySelectorAll('th')).toHaveLength(2);
    expect(body.querySelector('td').textContent).toBe('Done');
  });
});

describe('render: list blocks', () => {
  it('props: a <dl> of key/value; values verbatim, inline Markdown works', () => {
    const { body } = r('::: props\n### Ownership\n- Owner: Platform team\n- Decision due: 2027-01-15\n- Status: [Done]{.badge .green}\n:::\n');
    const dl = body.querySelector('.vd-props dl.vd-props, .vd-props');
    const props = [...body.querySelectorAll('dl.vd-props .vd-prop')];
    expect(dl).not.toBeNull();
    expect(props.map((p) => p.querySelector('dt').textContent)).toEqual(['Owner', 'Decision due', 'Status']);
    expect(props[1].querySelector('dd').textContent).toBe('2027-01-15');
    expect(props[2].querySelector('dd .vd-badge').textContent).toBe('Done');
    expect(body.querySelector('section.vd-props .vd-title').textContent).toBe('Ownership');
  });

  it('definition lists are not supported outside props', () => {
    const { body } = r('Term\n: definition\n');
    expect(body.querySelector('dl')).toBeNull();
  });

  it('progress: N% and a/b give a native <progress>; a bare number is text (W211)', () => {
    const { body, codes } = r('::: progress\n- Docs: 60%\n- Tests: 3/4\n- Bare: 60\n:::\n');
    const items = [...body.querySelectorAll('.vd-progress-item')];
    expect(items.map((i) => i.querySelector('progress')?.getAttribute('value') ?? null)).toEqual(['60', '75', null]);
    expect(items[2].querySelector('.vd-progress-value').textContent).toBe('60');
    expect(codes).toEqual(['W211']);
  });

  it('timeline: labels verbatim, datetime attribute kept', () => {
    const { body } = r('::: timeline dir=across\n- 2026-03: Kickoff\n- 2026-12-20: Launch\n- Q4: Later\n:::\n');
    const s = body.querySelector('.vd-timeline');
    expect(s.getAttribute('data-dir')).toBe('across');
    expect([...s.querySelectorAll('time')].map((t) => t.textContent)).toEqual(['2026-03', '2026-12-20', 'Q4']);
    expect(s.querySelector('time').getAttribute('datetime')).toBe('2026-03');
  });

  it('steps: a - list is numbered; tree keeps nested bullets', () => {
    const { body } = r('::: steps\n### Go\n- a\n- b\n:::\n\n::: steps\n1. x\n2. y\n:::\n\n::: tree collapse\n- src\n  - x\n:::\n');
    const steps = body.querySelectorAll('.vd-steps');
    expect(steps[0].querySelectorAll('ol > li')).toHaveLength(2);
    expect(steps[0].querySelector('ul')).toBeNull();
    expect(steps[1].querySelectorAll('ol > li')).toHaveLength(2);
    const t = body.querySelector('.vd-tree');
    expect(t.getAttribute('data-collapse')).toBe('true');
    expect(t.querySelector('ul ul li').textContent).toBe('x');
  });
});

describe('render: metrics (§8)', () => {
  it('one-line form: value verbatim, the first span starts the detail line', () => {
    const src = '::: metrics\n### Quarter\n- Revenue: $1.25M [+8%]{.up .green} vs Q3\n- Raw: 1250000 (+8%)\n- Founded: 2019\n:::\n';
    const { body, codes } = r(src);
    const tiles = [...body.querySelectorAll('.vd-metric')];
    expect(tiles.map((t) => t.querySelector('.vd-metric-value').textContent)).toEqual(['$1.25M', '1250000 (+8%)', '2019']);
    const d = tiles[0].querySelector('.vd-metric-detail');
    expect(d.textContent).toBe('▲up +8% vs Q3');
    expect(d.querySelector('.vd-span').getAttribute('data-color')).toBe('green');
    expect(d.querySelector('.vd-span').getAttribute('data-dir')).toBe('up');
    expect(tiles[1].querySelector('.vd-metric-detail')).toBeNull();
    expect(body.querySelector('.vd-metrics .vd-title').textContent).toBe('Quarter');
    expect(body.querySelector('.vd-metric-grid').getAttribute('data-cols')).toBe('3');
    expect(codes).toEqual([]);
  });

  it('a span straight after ": " gives an empty value and W213', () => {
    const { body, codes } = r('::: metrics\n- Revenue: [+8%]{.up} vs Q3\n:::\n');
    expect(body.querySelector('.vd-metric-value').textContent).toBe('');
    expect(codes).toEqual(['W213']);
  });

  it('tile form: +++ Label, value line, each later line its own row; intro above', () => {
    const src = '::: metrics cols=3\n### Quarter\n+++ Revenue\n$1.25M\n[+8%]{.up .green} vs Q3\nTarget was $1.2M\n\n+++ Uptime\n[99.95%]{.green}\n:::\n';
    const { body } = r(src);
    const s = body.querySelector('.vd-metrics');
    expect(s.getAttribute('data-form')).toBe('tiles');
    expect(s.querySelector('.vd-intro h3').textContent).toBe('Quarter');
    const tiles = [...s.querySelectorAll('.vd-metric')];
    expect(tiles.map((t) => t.querySelector('.vd-metric-label').textContent)).toEqual(['Revenue', 'Uptime']);
    expect(tiles[0].querySelector('.vd-metric-value').textContent).toBe('$1.25M');
    expect([...tiles[0].querySelectorAll('.vd-metric-detail')].map((d) => d.textContent)).toEqual(['▲up +8% vs Q3', 'Target was $1.2M']);
    expect(tiles[1].querySelector('.vd-metric-value .vd-span').getAttribute('data-color')).toBe('green');
    expect(s.querySelector('.vd-metric-grid').getAttribute('data-cols')).toBe('3');
  });

  it('good= is gone: W202, and no tone is computed', () => {
    const { body, codes } = r('::: metrics good=up\n- A: 5 [+1]{.up}\n:::\n');
    expect(codes).toEqual(['W202']);
    expect(body.querySelector('[data-tone]')).toBeNull();
    expect(body.querySelector('.vd-span').hasAttribute('data-color')).toBe(false);
  });
});

describe('render: tables, details, figure, section', () => {
  it('table: options become data attributes; hide= and limit=', () => {
    const src = '::: table search filter=status:Open|Blocked, category sort=Due:desc hide=Notes limit=20 mobile=cards\n### Tasks\n\n| Task | Status | Category | Due | Notes |\n|---|---|---|---|---|\n| a | Blocked | x | 1 | n |\n\n:::\n';
    const { body, codes } = r(src);
    const s = body.querySelector('section.vd-table');
    expect(s.getAttribute('data-search')).toBe('true');
    expect(s.getAttribute('data-filter')).toBe('Status,Category');
    expect(JSON.parse(s.getAttribute('data-filter-preset'))).toEqual({ Status: ['Open', 'Blocked'] });
    expect(s.getAttribute('data-sort')).toBe('Due');
    expect(s.getAttribute('data-sort-dir')).toBe('desc');
    expect(s.getAttribute('data-hide')).toBe('Notes');
    expect(s.getAttribute('data-limit')).toBe('20');
    expect(s.getAttribute('data-mobile')).toBe('cards');
    expect(s.querySelector('.vd-title').textContent).toBe('Tasks');
    expect(s.querySelector('td:nth-child(2)').textContent).toBe('Blocked');
    expect(s.querySelector('td .vd-status, td .vd-badge')).toBeNull();
    expect(codes).toEqual([]);
  });

  it('details, figure, section', () => {
    const { body } = r(
      '::: details open\n### More\nHidden.\n:::\n\n::: figure width=wide\n![alt text](a.png)\nCaption here.\n:::\n\n::: section theme=Ocean density=compact\n### Scope\n\nScoped.\n\n:::\n',
    );
    const d = body.querySelector('details.vd-details');
    expect(d.hasAttribute('open')).toBe(true);
    expect(d.querySelector('summary').textContent).toBe('More');
    expect(d.querySelector('.vd-body').textContent.trim()).toBe('Hidden.');
    const f = body.querySelector('figure.vd-figure');
    expect(f.getAttribute('data-width')).toBe('wide');
    expect(f.querySelector('img').getAttribute('alt')).toBe('alt text');
    expect(f.querySelector('figcaption').textContent.trim()).toBe('Caption here.');
    const s = body.querySelector('section.vd-section');
    expect(s.getAttribute('data-theme')).toBe('ocean');
    expect(s.getAttribute('data-density')).toBe('compact');
    expect(s.querySelector('.vd-title').textContent).toBe('Scope');
  });

  it('unknown block renders as a generic container with a chip', () => {
    const { body, codes } = r('::: gallery\nStuff.\n:::\n');
    const u = body.querySelector('.vd-block.vd-unknown');
    expect(u.getAttribute('data-block')).toBe('gallery');
    expect(u.querySelector('.vd-unknown-chip')).not.toBeNull();
    expect(u.textContent).toContain('Stuff.');
    expect(codes).toEqual(['W201']);
  });
});

describe('render: inline', () => {
  it('tooltips render as focusable spans', () => {
    const { body } = r('A [SLA](# "Service level agreement") here.\n');
    const tip = body.querySelector('span.vd-tip');
    expect(tip.textContent).toBe('SLA');
    expect(tip.getAttribute('data-tip')).toBe('Service level agreement');
    expect(tip.getAttribute('tabindex')).toBe('0');
    expect(body.querySelector('a')).toBeNull();
  });

  it('footnotes render', () => {
    const { body } = r('Text.[^1]\n\n[^1]: Source.\n');
    expect(body.querySelector('sup.footnote-ref a').getAttribute('href')).toBe('#fn1');
    expect(body.querySelector('section.footnotes li').textContent).toContain('Source.');
  });

  it('mermaid fences become <pre class="mermaid"> with escaped text', () => {
    const { html, body } = r('```mermaid\ngraph TD\n  A-->B<script>\n```\n');
    const pre = body.querySelector('pre.mermaid');
    expect(pre.textContent).toBe('graph TD\n  A-->B<script>\n');
    expect(html).not.toContain('<script>');
  });
});
