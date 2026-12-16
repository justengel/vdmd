// Behaviour pins for pdt records that previously checked only the spec wording.
// Each test renders, lints or formats real input, so the rejected option fails it.
import { describe, it, expect } from 'vitest';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, lint, fileThemeResolver } from '../src/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const fx = join(root, 'tests', 'fixtures', 'theme-doc');
const html = (src, opts) => render(src, opts).html;
const codes = (src, opts) => lint(src, opts).map((w) => w.code);
const styles = (body) => '---\nstyles:\n  status:\n    Done: badge green\n    Blocked: badge red\n  risk:\n    High: red bold\n---\n\n' + body;

describe('pdt behaviour: revision 5 style rules', () => {
  it('pdt: style values use only class words; icon: in a style has no effect', () => {
    const src = '---\nstyles:\n  s:\n    Done: badge green icon:star\n---\n\n::: table style=s\n\n| A |\n|---|\n| Done |\n\n:::\n';
    const h = html(src);
    expect(h).toMatch(/vd-badge/);
    expect(h).not.toMatch(/star|icon/i);
  });
  it('pdt: style matching is exact and case-sensitive, whole table cells only', () => {
    const h = html(styles('::: table style=status\n\n| A |\n|---|\n| Done |\n| done |\n\n:::\n'));
    expect(h).toMatch(/<span[^>]*vd-badge[^>]*>Done<\/span>/);
    expect(h).not.toMatch(/<span[^>]*vd-badge[^>]*>done<\/span>/);
    const prose = html(styles('::: section style=risk\n\nHigh risk here.\n\n:::\n'));
    expect(prose).not.toMatch(/data-color="red"/);
  });
  it('pdt: inline style lookup looks the text up in the named style', () => {
    const h = html(styles('The quota is [Blocked]{.status} today.\n'));
    expect(h).toMatch(/<span[^>]*vd-badge[^>]*data-color="red"[^>]*>Blocked<\/span>|<span[^>]*data-color="red"[^>]*vd-badge[^>]*>Blocked<\/span>/);
  });
  it('pdt: the column filter limits a style to one column, matching the header exactly', () => {
    const h = html(styles('::: table style=status:Status\n\n| Status | Other |\n|---|---|\n| Done | Done |\n\n:::\n'));
    expect((h.match(/vd-badge/g) || []).length).toBe(1);
    const loose = html(styles('::: table style=status:status\n\n| Status | Other |\n|---|---|\n| Done | Done |\n\n:::\n'));
    expect((loose.match(/vd-badge/g) || []).length).not.toBe(1);
  });
  it('pdt: style chaining applies both styles and the later one wins', () => {
    const src = '---\nstyles:\n  a:\n    Done: red\n  b:\n    Done: blue\n---\n\n::: table style=a,b\n\n| A |\n|---|\n| Done |\n\n:::\n';
    const h = html(src);
    expect(h).toMatch(/data-color="blue"/);
    expect(h).not.toMatch(/data-color="red"/);
    const ref = html('---\nstyles:\n  base:\n    Done: green\n  s:\n    Done: base\n---\n\n::: table style=s\n\n| A |\n|---|\n| Done |\n\n:::\n');
    expect(ref).not.toMatch(/data-color="green"/);
  });
});

describe('pdt behaviour: revision 6 decisions', () => {
  it('pdt: highlight span renders a mark and double equals stays literal', () => {
    expect(html('[really important]{.highlight}\n')).toMatch(/<mark[^>]*>really important<\/mark>/);
    const h = html('==really important==\n');
    expect(h).not.toMatch(/<mark/);
    expect(h).toContain('==really important==');
  });
  it('pdt: hex colors in a document are not color words', () => {
    const h = html('[x]{.#ff0000} [y]{.ff0000}\n');
    expect(h).not.toMatch(/data-color=/);
    expect(h).not.toMatch(/style=/);
  });
  it('pdt: the arrow is not derived from the plus or minus sign', () => {
    const h = html('[+8%]{.green} [-3%]{.red}\n');
    expect(h).not.toMatch(/vd-arrow/);
  });
  it('pdt: front matter theme: resolves a theme next to the document; a theme block does not', () => {
    const r = render('---\ntheme: ocean\n---\n\n# T\n', { themeDir: fx, resolveTheme: undefined });
    const r2 = render('---\ntheme: ocean\n---\n\n# T\n', { baseDir: fx });
    expect(JSON.stringify([r.theme, r2.theme])).toMatch(/ocean/);
    const b = render('::: theme ocean\n:::\n\n# T\n', { baseDir: fx });
    expect(JSON.stringify(b.theme ?? null)).not.toMatch(/ocean/);
  });
  it('pdt: badge and color spans render as a badge and colored text', () => {
    const h = html('[Done]{.badge .green}\n\n[late]{.red}\n');
    expect(h).toMatch(/vd-badge/);
    expect(h).toMatch(/data-color="red"/);
  });
  it('pdt: any CSS named color is a color word; core colors use theme tokens', () => {
    const h = html('[a]{.tomato} [b]{.teal} [c]{.green}\n');
    expect(h).toMatch(/data-color="tomato"/);
    expect(h).toMatch(/data-color="teal"/);
    expect(h).toMatch(/data-color="green"/);
  });
  it('pdt: delta words .up .down .flat draw arrows; .trend-up does not', () => {
    expect(html('[+1]{.up}\n')).toMatch(/vd-arrow/);
    expect(html('[-1]{.down}\n')).toMatch(/vd-arrow/);
    expect(html('[0]{.flat}\n')).toMatch(/vd-arrow/);
    expect(html('[+1]{.trend-up}\n')).not.toMatch(/vd-arrow/);
  });
  it('pdt: an undefined style name is ignored with a lint warning and the table still renders', () => {
    const src = '::: table style=nope\n\n| A |\n|---|\n| Done |\n\n:::\n';
    expect(html(src)).toMatch(/<table/);
    expect(html(src)).not.toMatch(/vd-banner/);
    expect(codes(src)).toContain('W214');
  });
  it('pdt: the props block renders key/value pairs; definition list syntax stays plain text', () => {
    expect(html('::: props\n- Owner: Ops\n:::\n')).toMatch(/<dl/);
    expect(html('Term\n: definition\n')).not.toMatch(/<dl/);
  });
  it('pdt: each source line of a metric tile is its own row', () => {
    const h = html('::: metrics\n+++ Revenue\n$1.25M\n[+8%]{.up .green} vs Q3\nTarget was $1.2M\n:::\n');
    expect(h).toMatch(/Target was \$1\.2M/);
    expect(h).not.toMatch(/vs Q3 Target/);
    const rows = (h.match(/vd-metric-(row|detail|line)/g) || []).length;
    expect(rows).toBeGreaterThanOrEqual(2);
  });
  it('pdt: content before the first child is an intro above the children', () => {
    const h = html('::: cards\nIntro text here.\n\n### A\n\nBody A\n\n### B\n\nBody B\n:::\n');
    const intro = h.indexOf('Intro text here.');
    const a = h.indexOf('Body A');
    expect(intro).toBeGreaterThan(-1);
    expect(intro).toBeLessThan(a);
    expect(h).not.toMatch(/vd-untitled/);
  });
  it('pdt: amber is an alias of yellow', () => {
    expect(html('[x]{.amber}\n')).toMatch(/data-color="yellow"/);
  });
  it('pdt: style values may use theme-defined class words', () => {
    const src = '---\ntheme: brand\nstyles:\n  s:\n    Launch: badge brand\n---\n\n::: table style=s\n\n| A |\n|---|\n| Launch |\n\n:::\n';
    const h = html(src, { themes: fileThemeResolver(join(root, 'docs', 'samples', 'cheat-sheet.vdocmd')) });
    expect(h).toMatch(/brand/);
    expect(h).toMatch(/vd-badge/);
  });
  it('pdt: mark span is not a highlight', () => {
    expect(html('[x]{.mark}\n')).not.toMatch(/<mark/);
  });
});
