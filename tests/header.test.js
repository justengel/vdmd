// The optional hidden first line <!-- vdmd: URL --> (Justin's decision, Dec 15, 2026).
import { describe, it, expect } from 'vitest';
import { lint, render, fmt, scan } from '../src/index.js';
import { GUIDE_URL } from '../src/site.js';

const H = '<!-- vdmd: ' + GUIDE_URL + ' -->';

describe('hidden header <!-- vdmd: URL -->', () => {
  it('is metadata on line 1: never rendered, no warning, kept by fmt', () => {
    const src = H + '\n# Hi\n\nText.\n';
    expect(scan(src).header).toEqual({ line: 1, value: GUIDE_URL });
    expect(lint(src)).toEqual([]);
    expect(render(src).html).not.toMatch(/vdmd:|&lt;!--|<!--/);
    expect(fmt(src).startsWith(H + '\n\n# Hi')).toBe(true);
    const withFm = H + '\n---\ntheme: slate\n---\n\n# Hi\n';
    expect(lint(withFm)).toEqual([]);
    expect(render(withFm).html).not.toMatch(/theme: slate|vdmd:/);
  });
  it('only the exact form on line 1 is read; anything else stays escaped HTML (W501)', () => {
    for (const bad of ['<!-- vdmd: x"><script>alert(1)<\/script> -->', '<!--vdmd: x-->', '<!-- VDMD: x -->', '<!-- vdmd: a b -->', '<!-- other -->']) {
      const r = render(bad + '\n\n# Hi\n');
      expect(r.html, bad).not.toMatch(/<script|<!--/);
      expect(r.html, bad).toContain('&lt;!--');
      expect(lint(bad + '\n\n# Hi\n').map((w) => w.code), bad).toEqual(['W501']);
    }
    expect(render('# Hi\n' + H + '\n').html).toContain('&lt;!-- vdmd:');
  });
});
