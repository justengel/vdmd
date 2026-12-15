// Every cheat-sheet sample in docs/SPEC-v1.3-draft.md is canonical vdoc md:
// `vdmd fmt` leaves it unchanged and it renders without structural warnings.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fmt, lint, render } from '../src/index.js';

const draft = readFileSync(new URL('../docs/SPEC-v1.3-draft.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const samples = [...draft.matchAll(/<!-- sample: ([\w-]+) -->\n(`{3,4})text\n([\s\S]*?)\n\2\n<!-- end -->/g)].map((m) => [m[1], m[3] + '\n']);

// The style-fence sample applies style=status without defining it, so the
// undefined style name is reported (W214, decided in revision 6). The
// theme-selection sample names brand.theme.json, supplied here as the file
// next to the document.
const PENDING = { 'style-fence': ['W214'] };
const THEMES = { brand: { classes: { brand: { color: '#ffffff', background: '#0b6bcb' } } } };

describe('spec cheat-sheet samples', () => {
  it('are all found', () => expect(samples.length).toBeGreaterThanOrEqual(23));
  it.each(samples)('%s is canonical under fmt and lint-clean', (name, src) => {
    expect(fmt(src)).toBe(src);
    expect(lint(src, { themes: THEMES }).map((w) => w.code)).toEqual(PENDING[name] || []);
    expect(render(src).html).not.toContain(':::');
  });
});
