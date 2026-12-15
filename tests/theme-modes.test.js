// Theme x mode: appearance (light/dark) and theme are independent. Every theme
// supplies colors for both modes; a missing variant is derived from the
// built-in palette. Body text meets WCAG AA 4.5:1 in both modes.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateTheme, compileThemeCss, contrastRatio, parseColor, BUILTIN_THEMES } from '../src/themes.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'viewer', 'styles.css'), 'utf8');

function builtinBlock(name, scheme) {
  const authored = name === 'dark' ? 'dark' : 'light';
  const re = scheme === authored
    ? new RegExp(`\\n\\[data-vd-theme="${name}"\\] \\{([^}]*)\\}`)
    : new RegExp(`:root\\[data-vd-scheme="${scheme}"\\]\\[data-vd-theme="${name}"\\] \\{([^}]*)\\}`);
  const m = re.exec(css);
  if (!m) throw new Error(`no ${scheme} block for ${name}`);
  const vars = {};
  for (const d of m[1].split(';')) {
    const i = d.indexOf(':');
    if (i > 0) vars[d.slice(0, i).trim()] = d.slice(i + 1).trim();
  }
  return vars;
}

describe('theme and appearance mode', () => {
  for (const name of Object.keys(BUILTIN_THEMES)) {
    for (const scheme of ['light', 'dark']) {
      it(`built-in theme ${name} has a ${scheme} variant with AA body text`, () => {
        const v = builtinBlock(name, scheme);
        const bg = parseColor(v['--vd-bg']);
        const text = parseColor(v['--vd-text']);
        expect(bg).not.toBeNull();
        const isDarkBg = (bg[0] * 0.2126 + bg[1] * 0.7152 + bg[2] * 0.0722) < 100;
        expect(isDarkBg).toBe(scheme === 'dark');
        expect(contrastRatio(text, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(parseColor(v['--vd-muted']), bg)).toBeGreaterThanOrEqual(4.5);
        for (const k of ['--vd-accent', '--vd-info', '--vd-tip', '--vd-success', '--vd-warning', '--vd-danger']) {
          expect(contrastRatio(parseColor(v[k]), bg), `${name} ${scheme} ${k}`).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }

  it('a file theme with one set of colors gets a derived dark variant that keeps its accent hue', () => {
    const ocean = JSON.parse(readFileSync(join(root, 'docs', 'samples', 'ocean.theme.json'), 'utf8'));
    const v = validateTheme(ocean);
    expect(v.warnings).toEqual([]);
    expect(v.modes.light.tokens.bg).toBe('#f4f8fb');
    const dark = v.modes.dark.tokens;
    expect(dark.bg).not.toBe(BUILTIN_THEMES.dark.bg);
    expect(dark.text).toBe(BUILTIN_THEMES.dark.text);
    expect(contrastRatio(parseColor(dark.text), parseColor(dark.bg))).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(parseColor(dark.accent), parseColor(dark.bg))).toBeGreaterThanOrEqual(4.5);
    const out = compileThemeCss('ocean', v);
    expect(out).toContain('[data-vd-theme="ocean"]{');
    expect(out).toContain(':root[data-vd-scheme="dark"] [data-vd-theme="ocean"]');
    expect(out).toContain(`--vd-bg:${dark.bg}`);
  });

  it('explicit light and dark sections are both used', () => {
    const v = validateTheme({ light: { bg: '#fffdf0', accent: '#7a4b00' }, dark: { bg: '#101418', accent: '#ffd27a' } });
    expect(v.warnings).toEqual([]);
    expect(v.modes.light.tokens.bg).toBe('#fffdf0');
    expect(v.modes.dark.tokens.bg).toBe('#101418');
    expect(v.modes.dark.tokens.accent).toBe('#ffd27a');
  });

  it('a dark-only theme gets a derived light variant', () => {
    const v = validateTheme({ dark: true, bg: '#0f1217', accent: '#78b6ff' });
    expect(v.modes.dark.tokens.bg).toBe('#0f1217');
    expect(v.modes.light.tokens.bg).toBe(BUILTIN_THEMES.clean.bg);
    expect(contrastRatio(parseColor(v.modes.light.tokens.accent), parseColor(v.modes.light.tokens.bg))).toBeGreaterThanOrEqual(4.5);
  });
  it('derived variants keep the theme hue in both directions', () => {
    const hue = (c) => {
      const [r, g, b] = parseColor(c).map((v) => v / 255);
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      if (!d) return 0;
      const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return (h * 60 + 360) % 360;
    };
    const fromLight = validateTheme({ accent: '#a8431a' });
    expect(Math.abs(hue(fromLight.modes.dark.tokens.accent) - hue('#a8431a'))).toBeLessThan(8);
    expect(fromLight.modes.dark.tokens.accent).not.toBe(BUILTIN_THEMES.dark.accent);
    const fromDarkSection = validateTheme({ dark: { bg: '#101418', accent: '#ffb27a' } });
    expect(contrastRatio(parseColor(fromDarkSection.modes.light.tokens.bg), [0, 0, 0])).toBeGreaterThan(15);
    expect(Math.abs(hue(fromDarkSection.modes.light.tokens.accent) - hue('#ffb27a'))).toBeLessThan(8);
    expect(contrastRatio(parseColor(fromDarkSection.modes.light.tokens.accent), parseColor('#ffffff'))).toBeGreaterThanOrEqual(4.5);
  });
});
