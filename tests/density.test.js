// Density: one spacing scale, three shared names (compact | comfortable | spacious), cozy dropped.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, lint } from '../src/index.js';
import { compileThemeCss, validateTheme } from '../src/themes.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'viewer', 'styles.css'), 'utf8');

describe('density', () => {
  it('section density= accepts compact, comfortable and spacious', () => {
    for (const d of ['compact', 'comfortable', 'spacious']) {
      const src = `::: section density=${d}\n### S\n\nText.\n:::\n`;
      expect(render(src).html).toContain(`data-density="${d}"`);
      expect(lint(src).filter((w) => /^W2/.test(w.code))).toEqual([]);
    }
  });

  it('cozy is no longer a density value', () => {
    const src = '::: section density=cozy\n### S\n\nText.\n:::\n';
    expect(render(src).html).not.toContain('data-density="cozy"');
    expect(lint(src).some((w) => /density/.test(w.message))).toBe(true);
    expect(css).not.toContain('cozy');
  });

  it('the stylesheet defines one 4px-based spacing scale and density changes the scale', () => {
    for (const v of ['--vd-sy-1: 4px', '--vd-sy-4: 16px', '--vd-sx-4: 16px', '--vd-page-x: 24px']) expect(css).toContain(v);
    expect(css).toMatch(/:root\[data-vd-density="compact"\][^{]*\{[^}]*--vd-page-x: 12px/);
    expect(css).toMatch(/\.vd-section\[data-density="spacious"\]/);
    for (const rule of ['.vd-doc th, .vd-doc td { padding: var(--vd-sy-2) var(--vd-sx-3); }', '.vd-callout { padding: var(--vd-sy-3) var(--vd-sx-4); }', '.vd-doc pre { padding: var(--vd-sy-3) var(--vd-sx-4); }']) {
      expect(css).toContain(rule);
    }
    expect(css).toContain('--vd-tap: 44px');
  });

  it('a theme density token applies the same scale', () => {
    const out = compileThemeCss('t', validateTheme({ density: 'compact' }));
    expect(out).toContain('--vd-page-x:12px');
    const cozy = validateTheme({ density: 'cozy' });
    expect(compileThemeCss('t', cozy)).not.toContain('--vd-page-x');
  });
});
