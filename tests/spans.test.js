// Bracketed spans and opener parsing (SPEC-v1.3 §2, §7.2, §7.3, §8.2).
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { render, lint } from '../src/index.js';
import { parseOpener, classifyTokens, splitList } from '../src/schema.js';
import { parseSpanAttrs, CSS_NAMED_COLORS, isBuiltinWord } from '../src/spans.js';

const body = (src) => new JSDOM(`<body>${render(src).html}</body>`).window.document.body;
const span = (src) => body(src).querySelector('.vd-span');

describe('spans: built-in class words', () => {
  it('[Done]{.badge .green} is a green pill; [Draft]{.badge} is neutral', () => {
    const s = span('[Done]{.badge .green}\n');
    expect(s.tagName).toBe('SPAN');
    expect(s.classList.contains('vd-badge')).toBe(true);
    expect(s.getAttribute('data-color')).toBe('green');
    expect(s.textContent).toBe('Done');
    const d = span('[Draft]{.badge}\n');
    expect(d.classList.contains('vd-badge')).toBe(true);
    expect(d.hasAttribute('data-color')).toBe(false);
  });

  it('a badge is its own line: rendered as a paragraph holding only the span', () => {
    const p = body('[Done]{.badge .green}\n').querySelector('p');
    expect(p.children).toHaveLength(1);
    expect(p.textContent).toBe('Done');
  });

  it('bold and highlight; highlight renders as <mark>', () => {
    expect(span('[x]{.bold}\n').classList.contains('vd-bold')).toBe(true);
    const h = span('[really important]{.highlight}\n');
    expect(h.tagName).toBe('MARK');
    expect(h.classList.contains('vd-highlight')).toBe(true);
  });

  it('{.mark} is not read and ==text== is plain text', () => {
    expect(span('[x]{.mark}\n').classList.contains('vd-highlight')).toBe(false);
    expect(lint('[x]{.mark}\n').map((w) => w.code)).toEqual(['W209']);
    const b = body('==text==\n');
    expect(b.querySelector('mark')).toBeNull();
    expect(b.textContent.trim()).toBe('==text==');
  });

  it('direction words add an arrow and screen-reader text, never a color', () => {
    const up = span('[+8%]{.up}\n');
    expect(up.getAttribute('data-dir')).toBe('up');
    expect(up.hasAttribute('data-color')).toBe(false);
    expect(up.querySelector('.vd-arrow').getAttribute('aria-hidden')).toBe('true');
    expect(up.querySelector('.vd-arrow').textContent).toBe('▲');
    expect(up.querySelector('.vd-sr').textContent.trim()).toBe('up');
    expect(span('[-1]{.down .green}\n').querySelector('.vd-arrow').textContent).toBe('▼');
    expect(span('[0%]{.flat}\n').querySelector('.vd-sr').textContent.trim()).toBe('no change');
  });

  it('the arrow is never derived from the sign', () => {
    const s = span('[+8%]{.green}\n');
    expect(s.querySelector('.vd-arrow')).toBeNull();
    expect(s.hasAttribute('data-dir')).toBe(false);
  });
});

describe('spans: colors', () => {
  it('core six map to theme tokens; amber is an alias of yellow', () => {
    for (const c of ['red', 'green', 'yellow', 'blue', 'purple', 'gray']) {
      const s = span(`[x]{.${c}}\n`);
      expect(s.getAttribute('data-color')).toBe(c);
      expect(s.hasAttribute('data-color-kind')).toBe(false);
    }
    expect(span('[x]{.amber}\n').getAttribute('data-color')).toBe('yellow');
  });

  it('any other CSS named color is a literal color, with no style attribute', () => {
    const s = span('[x]{.tomato}\n');
    expect(s.getAttribute('data-color')).toBe('tomato');
    expect(s.getAttribute('data-color-kind')).toBe('css');
    expect(s.hasAttribute('style')).toBe(false);
    expect(CSS_NAMED_COLORS.size).toBe(148);
    expect(CSS_NAMED_COLORS.has('rebeccapurple')).toBe(true);
  });

  it('hex and unknown words are ignored with W209', () => {
    const s = span('[x]{.badge .ff0000 #ff0000 color=red .brandish}\n');
    expect(s.classList.contains('vd-badge')).toBe(true);
    expect(s.hasAttribute('data-color')).toBe(false);
    expect(s.hasAttribute('id')).toBe(false);
    const w = lint('[x]{.badge .ff0000 #ff0000 color=red .brandish}\n');
    expect(w.map((x) => x.code)).toEqual(['W209']);
    expect(w[0].message).toContain('#ff0000');
    expect(w[0].message).toContain('.brandish');
  });

  it('W209 reports the line of the span inside a multi-line paragraph', () => {
    expect(lint('one\ntwo [x]{.nope}\n').map((w) => w.line)).toEqual([2]);
  });
});

describe('spans: parsing', () => {
  it('names that are not built in are kept for named styles (pass 2)', () => {
    const a = parseSpanAttrs('.status .badge');
    expect(a.badge).toBe(true);
    expect(a.names).toEqual(['status']);
    expect(isBuiltinWord('Green')).toBe(true);
    expect(isBuiltinWord('status')).toBe(false);
  });

  it('spans nest, hold inline Markdown, and work in tables, lists and headings', () => {
    const b = body('[**bold** and [inner]{.red}]{.badge}\n\n| A |\n|---|\n| [x]{.green} |\n\n- [y]{.blue}\n\n### [h]{.purple}\n');
    expect(b.querySelector('.vd-badge strong').textContent).toBe('bold');
    expect(b.querySelector('.vd-badge .vd-span').getAttribute('data-color')).toBe('red');
    expect(b.querySelector('td .vd-span').getAttribute('data-color')).toBe('green');
    expect(b.querySelector('li .vd-span').getAttribute('data-color')).toBe('blue');
    expect(b.querySelector('h3 .vd-span').getAttribute('data-color')).toBe('purple');
  });

  it('links and plain brackets are unaffected', () => {
    const b = body('[a](http://x.test) [b] {.red} [c]\n');
    expect(b.querySelector('a').getAttribute('href')).toBe('http://x.test');
    expect(b.querySelector('.vd-span')).toBeNull();
  });
});

describe('opener parsing', () => {
  it('the first bare word is the block; block= is the implicit first key', () => {
    expect(parseOpener('cards cols=3').name).toBe('cards');
    expect(parseOpener('block=cards cols=3').name).toBe('cards');
    expect(parseOpener('{Cards} cols=3')).toMatchObject({ name: 'cards', braced: true });
    expect(parseOpener('cards  cols : 3').toks).toEqual([{ key: 'cols', value: '3' }]);
  });

  it('bare words: flags, callout tones, values (W208) and title words (W206)', () => {
    const t = parseOpener('callout warning collapse Heads up').toks;
    const c = classifyTokens('callout', true, t);
    expect(c.opts).toEqual([
      { key: 'tone', value: 'warning', flag: false, bareTone: true },
      { key: 'collapse', value: true, flag: true },
    ]);
    expect(c.titleWords).toEqual(['Heads', 'up']);
    const d = classifyTokens('cards', true, parseOpener('cards carousel').toks);
    expect(d.bareValues).toEqual([{ word: 'carousel', keys: ['mobile'] }]);
  });

  it('quoted values keep spaces and commas', () => {
    expect(parseOpener('table filter="Due date",Owner').toks).toEqual([{ key: 'filter', value: '"Due date",Owner' }]);
    expect(splitList('"Due date",Owner')).toEqual(['Due date', 'Owner']);
    expect(splitList('"a, b",c')).toEqual(['a, b', 'c']);
  });
});
