import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import createDOMPurify from 'dompurify';
import { render } from '../src/index.js';
import { nodeSanitize } from '../src/sanitize-node.js';

const body = (html) => new JSDOM(`<body>${html}</body>`).window.document.body;

const EVIL = [
  '<script>alert(1)</script>',
  '<img src=x onerror="alert(1)">',
  '<a href="javascript:alert(1)">x</a>',
  '<p style="color:red">x</p>',
  '<iframe src="https://evil.example"></iframe>',
  '<svg onload=alert(1)>',
];

function assertInert(html) {
  const b = body(html);
  expect(b.querySelector('script, iframe, style, object, embed, form, input')).toBeNull();
  for (const el of b.querySelectorAll('*')) {
    for (const a of el.attributes) {
      expect(a.name.startsWith('on'), `${el.tagName} ${a.name}`).toBe(false);
      expect(a.name).not.toBe('style');
      expect(/^\s*javascript:/i.test(a.value), `${a.name}=${a.value}`).toBe(false);
    }
  }
}

describe('sanitizer: the sanitizer itself strips dangerous markup', () => {
  it.each(EVIL)('strips %s', (evil) => {
    const out = nodeSanitize(`<div>${evil}</div>`);
    assertInert(out);
    expect(out).not.toMatch(/onerror|onload|javascript:|<script|style=/i);
  });

  it('keeps the markup vdocmd generates', () => {
    const html =
      '<section class="vd-block vd-cards" data-cols="2"><article class="vd-child" data-label="A"></article></section><span class="vd-tip" tabindex="0" data-tip="d">t</span><progress max="100" value="5"></progress><details open><summary>s</summary></details><time datetime="2026-01-01">x</time>';
    const out = nodeSanitize(html);
    const b = body(out);
    expect(b.querySelector('.vd-cards').getAttribute('data-cols')).toBe('2');
    expect(b.querySelector('.vd-tip').getAttribute('tabindex')).toBe('0');
    expect(b.querySelector('progress').getAttribute('value')).toBe('5');
    expect(b.querySelector('details').hasAttribute('open')).toBe(true);
    expect(b.querySelector('time').getAttribute('datetime')).toBe('2026-01-01');
  });

  it('accepts an injected DOMPurify instance (browser path)', () => {
    const purify = createDOMPurify(new JSDOM('').window);
    const { html } = render('<script>x</script> hi', { sanitize: purify });
    expect(html).not.toContain('<script>');
  });
});

describe('render: document text can never inject HTML', () => {
  it.each(EVIL)('raw HTML in a paragraph is escaped text: %s', (evil) => {
    const { html, warnings } = render(`Hello ${evil} world\n`);
    assertInert(html);
    expect(body(html).querySelector('p').textContent).toBe(`Hello ${evil} world`);
    expect(warnings.map((w) => w.code)).toContain('W501');
  });

  it('even without sanitizing, generated HTML escapes document text', () => {
    const payload = '"><img src=x onerror=alert(1)>';
    const docs = [
      `::: cards T${payload}\n### L${payload}\nx\n+++\n:::\n`,
      `::: cards\n+++ L${payload}\nx\n:::\n`,
      `::: callout\n### ${payload}\nx\n:::\n`,
      `::: callout collapse\n+++ ${payload}\nx\n:::\n`,
      `::: metrics\n- A${payload}: 5${payload} [+1${payload}]{.up}${payload}\n:::\n`,
      `::: metrics\n+++ A${payload}\n5${payload}\nd${payload}\n:::\n`,
      `::: progress\n- A${payload}: 50${payload}\n:::\n`,
      `::: timeline\n- 2026${payload}: e${payload}\n:::\n`,
      `::: props\n- K${payload}: v${payload}\n:::\n`,
      `::: table filter=X${payload} hide=${payload} style=${payload}\n| a |\n|---|\n| b |\n\n:::\n`,
      `::: gallery${payload}\nx\n:::\n`,
      `::: section theme=${payload}\nx\n:::\n`,
      `---\ntheme: ${payload}\n---\nx\n`,
      `[t${payload}]{.badge .${payload} ${payload}}\n`,
      `[t]{.red${payload}}\n`,
      `[t](# "d${payload}")\n`,
      '```mermaid\n</pre><script>alert(1)</script>\n```\n',
      `![a${payload}](x.png)\n`,
      '::: callout\nunclosed\n',
    ];
    for (const d of docs) {
      const { html } = render(d, { sanitize: false });
      expect(html, d).not.toMatch(/<img src=x|<script|onerror=alert\(1\)>/);
      assertInert(html);
    }
  });

  it('javascript: links are not linked', () => {
    const { html } = render('[x](javascript:alert(1)) <javascript:alert(1)>\n');
    assertInert(html);
    expect(body(html).querySelector('a[href^="javascript"]')).toBeNull();
  });

  it('style attributes and classes from documents never appear', () => {
    const { html } = render('<p style="color:red" class="evil">x</p>\n\n::: callout style=color:red class=evil\nx\n:::\n\n[x]{.evil style=color:red}\n');
    const b = body(html);
    expect(b.querySelector('[style]')).toBeNull();
    expect(b.querySelector('.evil')).toBeNull();
    // the raw HTML survives only as visible, escaped text
    expect(b.querySelector('p').textContent).toBe('<p style="color:red" class="evil">x</p>');
  });
});
