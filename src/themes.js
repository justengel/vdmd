// Token themes (SPEC.md §9). Browser-safe: no fs.
//
// A theme is NAME.theme.json: a flat object of token values plus an optional
// "classes" object of theme-defined class words (§9.3). Documents only name a
// theme; they never supply CSS. Every value is validated (colors, lengths,
// font names, enum words) and compiled to CSS custom properties scoped to
// [data-vd-theme="ID"]. There is no raw CSS anywhere in a theme.
//
//   validateTheme(json)            -> { tokens, classes, warnings }
//   compileThemeCss(id, theme)     -> css string (theme = validateTheme result)
//   resolveThemeRef(ref, resolver) -> { ref, id, origin: 'file'|'builtin'|'missing', theme }
//   BUILTIN_THEMES, BUILTIN_ALIASES, THEME_ICONS, TOKEN_NAMES

import { BUILTIN_WORDS, CORE_COLORS, CSS_NAMED_COLORS } from './spans.js';

// Built-in themes. These values mirror viewer/styles.css (a test keeps them
// in sync); file themes start from `clean`, or from `dark` when "dark": true.
const T = (o) => o;
export const BUILTIN_THEMES = {
  clean: T({
    bg: '#ffffff', surface: '#f7f8fa', 'surface-2': '#eef1f5', text: '#1f2328', muted: '#59636e', border: '#d8dee4',
    accent: '#0b5cc7', 'accent-soft': '#e7f0fd', 'on-accent': '#ffffff',
    info: '#0b5cc7', 'info-bg': '#eaf2fd', tip: '#6a3fc0', 'tip-bg': '#f3eefc',
    success: '#1a7f37', 'success-bg': '#e7f5eb', warning: '#8a5a00', 'warning-bg': '#fff5d9',
    danger: '#c4202c', 'danger-bg': '#fdecec', neutral: '#57606a', 'neutral-bg': '#eef1f5',
    dark: false,
  }),
  slate: T({
    bg: '#f3f5f8', surface: '#ffffff', 'surface-2': '#e7ebf0', text: '#1b2633', muted: '#4f5d6d', border: '#cdd5df',
    accent: '#2b5a8c', 'accent-soft': '#e3ebf5', 'on-accent': '#ffffff',
    info: '#2b5a8c', 'info-bg': '#e3ebf5', tip: '#5b47a8', 'tip-bg': '#ece9f7',
    success: '#24704a', 'success-bg': '#e2f1e9', warning: '#855b06', 'warning-bg': '#f8efd9',
    danger: '#b42335', 'danger-bg': '#f8e5e8', neutral: '#4f5d6d', 'neutral-bg': '#e7ebf0',
    dark: false,
  }),
  warm: T({
    bg: '#fbf7f0', surface: '#fffdf9', 'surface-2': '#f3eadc', text: '#2b2118', muted: '#67543f', border: '#e3d5c1',
    accent: '#a8431a', 'accent-soft': '#f8e6da', 'on-accent': '#ffffff',
    info: '#2f5f8a', 'info-bg': '#e9eff4', tip: '#7a3f8f', 'tip-bg': '#f4e9f3',
    success: '#3d6b21', 'success-bg': '#ecf2df', warning: '#8a5300', 'warning-bg': '#fbecd0',
    danger: '#b0281d', 'danger-bg': '#f9e3dd', neutral: '#67543f', 'neutral-bg': '#f1e8da',
    dark: false,
  }),
  dark: T({
    bg: '#0f1217', surface: '#171b22', 'surface-2': '#212833', text: '#e6e9ee', muted: '#a3adbb', border: '#2f3844',
    accent: '#78b6ff', 'accent-soft': '#15263c', 'on-accent': '#0f1217',
    info: '#78b6ff', 'info-bg': '#132339', tip: '#c0a8ff', 'tip-bg': '#221a3a',
    success: '#5ccf86', 'success-bg': '#11291b', warning: '#ecc057', 'warning-bg': '#2c2410',
    danger: '#ff8a80', 'danger-bg': '#351816', neutral: '#b3bcc8', 'neutral-bg': '#232a34',
    dark: true,
  }),
};
export const BUILTIN_ALIASES = { default: 'clean', light: 'clean' };

export function builtinThemeName(name) {
  const n = String(name || '').toLowerCase();
  if (n in BUILTIN_THEMES) return n;
  if (n in BUILTIN_ALIASES) return BUILTIN_ALIASES[n];
  return null;
}

// Badge defaults (§7.2) shared by every built-in theme.
export const BADGE_DEFAULTS = { 'badge-shape': 'pill', 'badge-style': 'outline', 'badge-size': 'sm', 'badge-weight': '600', 'badge-case': 'none' };

// ---- token table (§9.2) -----------------------------------------------------

const SEMANTIC = ['info', 'tip', 'success', 'warning', 'danger', 'neutral'];
const PALETTE = ['red', 'green', 'yellow', 'blue', 'purple', 'gray'];
const COLOR_TOKENS = ['bg', 'surface', 'surface-2', 'text', 'muted', 'border', 'accent', 'accent-soft', 'on-accent'];
for (const n of [...SEMANTIC, ...PALETTE]) COLOR_TOKENS.push(n, `${n}-bg`);
// Foreground tokens held to the contrast floor against bg and surface.
const FG_TOKENS = ['text', 'muted', 'accent', ...SEMANTIC, ...PALETTE];

const ENUMS = {
  density: ['compact', 'comfortable', 'spacious'],
  'badge-shape': ['pill', 'rounded', 'square'],
  'badge-style': ['outline', 'soft', 'solid'],
  'badge-size': ['xs', 'sm', 'md'],
  'badge-case': ['none', 'upper'],
};

export const TOKEN_NAMES = [...COLOR_TOKENS, 'font', 'mono-font', 'radius', 'density', 'dark', 'badge-shape', 'badge-style', 'badge-size', 'badge-weight', 'badge-case'];

// Metadata keys a theme file may carry; they have no effect.
const META_KEYS = new Set(['$schema', 'name', 'description']);

// Built-in icon set for theme class words (§9.3 `icon`). Names map to plain
// Unicode symbols, so no fonts or images are fetched.
export const THEME_ICONS = {
  check: '✓', cross: '✗', x: '✗', warning: '⚠', info: 'ℹ', star: '★', flag: '⚑', dot: '●', circle: '○',
  square: '■', diamond: '◆', heart: '♥', bolt: 'ϟ', clock: '◷', lock: '⚿', 'arrow-up': '↑', 'arrow-down': '↓',
  'arrow-right': '→', plus: '+', minus: '−', question: '?', pin: '⚲',
};

export const CLASS_PROPS = ['color', 'background', 'border', 'radius', 'icon', 'weight'];

// ---- value validation ---------------------------------------------------------

// Colors are #rgb, #rrggbb or rgb(r, g, b). CSS color names are document
// words (§7.2); theme files use exact values so contrast can be checked.
export function parseColor(v) {
  const s = String(v).trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return m[1].split('').map((c) => parseInt(c + c, 16));
  m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(s);
  if (m && [m[1], m[2], m[3]].every((x) => +x <= 255)) return [+m[1], +m[2], +m[3]];
  return null;
}
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

function lum([r, g, b]) {
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrastRatio(a, b) {
  const la = lum(a);
  const lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
export const CONTRAST_FLOOR = 4.5; // WCAG AA for body text

// Move fg toward black or white until it meets the floor against every bg.
// Both directions are tried; the one that meets the floor in fewer steps
// wins (for a mid-gray background only one direction can reach 4.5:1).
export function meetFloor(fg, bgs) {
  const worst = (c) => Math.min(...bgs.map((b) => contrastRatio(c, b)));
  const walk = (target) => {
    let c = fg;
    let k = 0;
    for (; k < 30 && worst(c) < CONTRAST_FLOOR; k++) c = c.map((v, i) => v + (target[i] - v) * 0.2);
    c = c.map((v) => Math.round(v));
    return { c, ok: worst(c) >= CONTRAST_FLOOR, k };
  };
  const [a, b] = lum(bgs[0]) < 0.5 ? [walk([255, 255, 255]), walk([0, 0, 0])] : [walk([0, 0, 0]), walk([255, 255, 255])];
  if (a.ok && (!b.ok || a.k <= b.k)) return a.c;
  if (b.ok) return b.c;
  return worst(a.c) >= worst(b.c) ? a.c : b.c;
}

const LENGTH_RE = /^(0|\d{1,3}(\.\d{1,3})?(px|em|rem))$/;
const GENERIC_FONTS = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math']);

// Font family list: names of letters, digits, spaces and hyphens, separated by
// commas. Re-emitted with our own quoting, so a value can never break out.
export function parseFontList(v) {
  if (typeof v !== 'string' || v.length > 300) return null;
  const fams = v.split(',').map((f) => f.trim().replace(/^(["'])(.*)\1$/, '$2').trim());
  if (!fams.length || fams.some((f) => !/^[A-Za-z0-9][A-Za-z0-9 -]{0,63}$/.test(f))) return null;
  return fams.map((f) => (GENERIC_FONTS.has(f.toLowerCase()) ? f.toLowerCase() : `"${f}"`)).join(', ');
}

function parseWeight(v) {
  const s = String(v).trim().toLowerCase();
  if (s === 'normal' || s === 'bold') return s;
  if (/^[1-9]00$/.test(s)) return s;
  return null;
}

// border: "1px #0b6bcb", "#0b6bcb" (1px) or "2px solid #0b6bcb".
function parseBorder(v) {
  const parts = String(v).trim().split(/\s+/);
  let width = '1px';
  let color = null;
  for (const p of parts) {
    if (LENGTH_RE.test(p)) width = p;
    else if (p === 'solid') continue;
    else if (parseColor(p)) color = parseColor(p);
    else return null;
  }
  return color ? { width, color } : null;
}

// A theme class word: lowercase letters, digits and hyphens, not a built-in
// word or a CSS color name (those always keep their built-in meaning).
export function isClassWordName(n) {
  return /^[a-z][a-z0-9-]{0,31}$/.test(n) && !BUILTIN_WORDS.has(n) && !(n in CORE_COLORS) && !CSS_NAMED_COLORS.has(n);
}

// ---- validateTheme -------------------------------------------------------------

export function validateTheme(json) {
  const warnings = [];
  const tokens = {};
  const classes = {};
  const warn = (m) => warnings.push(m);
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    warn('a theme file must be a JSON object of tokens');
    return { tokens, classes, warnings };
  }
  const modes = {};
  for (const m of ['light', 'dark']) {
    if (json[m] === undefined) continue;
    // "dark": true / false is the older token saying the theme's colors are dark.
    if (m === 'dark' && typeof json[m] === 'boolean') continue;
    if (!json[m] || typeof json[m] !== 'object' || Array.isArray(json[m])) {
      warn('"' + m + '" must be an object of tokens (and optional "classes") for ' + m + ' mode; ignored');
      continue;
    }
    const sub = { ...json[m] };
    delete sub.light;
    delete sub.dark;
    const v = validateTheme(sub);
    for (const w of v.warnings) warn('"' + m + '": ' + w);
    modes[m] = v;
  }
  for (const [k, raw] of Object.entries(json)) {
    if (META_KEYS.has(k)) continue;
    if (k === 'classes' || k === 'light' || (k === 'dark' && typeof raw !== 'boolean')) continue;
    if (!TOKEN_NAMES.includes(k)) {
      warn(`unknown token "${k}" ignored`);
      continue;
    }
    if (COLOR_TOKENS.includes(k)) {
      const c = typeof raw === 'string' ? parseColor(raw) : null;
      if (!c) warn(`token "${k}": "${raw}" is not a color (#rgb, #rrggbb or rgb(r, g, b)); ignored`);
      else tokens[k] = hex(c);
    } else if (k === 'font' || k === 'mono-font') {
      const f = parseFontList(raw);
      if (!f) warn(`token "${k}": "${raw}" is not a list of font names; ignored`);
      else tokens[k] = f;
    } else if (k === 'radius') {
      if (typeof raw === 'string' && LENGTH_RE.test(raw.trim())) tokens[k] = raw.trim();
      else warn(`token "radius": "${raw}" is not a length (px, em or rem); ignored`);
    } else if (k === 'dark') {
      if (typeof raw === 'boolean') tokens.dark = raw;
      else warn('token "dark" must be true or false; ignored');
    } else if (k === 'badge-weight') {
      const w = parseWeight(raw);
      if (!w) warn(`token "badge-weight": "${raw}" is not a font weight; ignored`);
      else tokens[k] = w;
    } else if (ENUMS[k]) {
      const s = String(raw).toLowerCase();
      if (!ENUMS[k].includes(s)) warn(`token "${k}": "${raw}" must be one of ${ENUMS[k].join(', ')}; ignored`);
      else tokens[k] = s;
    }
  }
  const cls = json.classes;
  if (cls !== undefined) {
    if (!cls || typeof cls !== 'object' || Array.isArray(cls)) warn('"classes" must be an object of class words');
    else {
      for (const [name, def] of Object.entries(cls)) {
        const n = name.toLowerCase();
        if (!isClassWordName(n)) {
          warn(`class word "${name}" ignored: use lowercase letters, digits and hyphens, and not a built-in word or CSS color name`);
          continue;
        }
        if (!def || typeof def !== 'object' || Array.isArray(def)) {
          warn(`class word "${name}" must be an object of properties`);
          continue;
        }
        const out = {};
        for (const [p, v] of Object.entries(def)) {
          if (!CLASS_PROPS.includes(p)) {
            warn(`class word "${name}": property "${p}" is not allowed (${CLASS_PROPS.join(', ')}); ignored`);
            continue;
          }
          if (p === 'color' || p === 'background') {
            const c = typeof v === 'string' ? parseColor(v) : null;
            if (c) out[p] = c;
            else warn(`class word "${name}": ${p} "${v}" is not a color; ignored`);
          } else if (p === 'border') {
            const b = parseBorder(v);
            if (b) out.border = b;
            else warn(`class word "${name}": border "${v}" must be "[width] color"; ignored`);
          } else if (p === 'radius') {
            if (typeof v === 'string' && LENGTH_RE.test(v.trim())) out.radius = v.trim();
            else warn(`class word "${name}": radius "${v}" is not a length; ignored`);
          } else if (p === 'icon') {
            const i = String(v).toLowerCase();
            if (i in THEME_ICONS) out.icon = i;
            else warn(`class word "${name}": unknown icon "${v}" (${Object.keys(THEME_ICONS).join(', ')}); ignored`);
          } else if (p === 'weight') {
            const w = parseWeight(v);
            if (w) out.weight = w;
            else warn(`class word "${name}": weight "${v}" is not a font weight; ignored`);
          }
        }
        classes[n] = out;
      }
    }
  }
  // Contrast floor (§9.1): foreground tokens against bg and surface; class
  // word colors against their own background, or the page background.
  const base = BUILTIN_THEMES[tokens.dark || (tokens.bg && lum(parseColor(tokens.bg)) < 0.5) ? 'dark' : 'clean'];
  const bg = parseColor(tokens.bg || base.bg);
  const surface = parseColor(tokens.surface || base.surface);
  for (const k of FG_TOKENS) {
    if (!tokens[k]) continue;
    const c = parseColor(tokens[k]);
    if (Math.min(contrastRatio(c, bg), contrastRatio(c, surface)) < CONTRAST_FLOOR) {
      const fixed = hex(meetFloor(c, [bg, surface]));
      warn(`token "${k}" ${tokens[k]} is below the ${CONTRAST_FLOOR}:1 contrast floor; adjusted to ${fixed}`);
      tokens[k] = fixed;
    }
  }
  for (const [n, d] of Object.entries(classes)) {
    if (!d.color) continue;
    const against = d.background ? [d.background] : [bg, surface];
    if (Math.min(...against.map((b) => contrastRatio(d.color, b))) < CONTRAST_FLOOR) {
      const fixed = meetFloor(d.color, against);
      warn(`class word "${n}": color ${hex(d.color)} is below the ${CONTRAST_FLOOR}:1 contrast floor; adjusted to ${hex(fixed)}`);
      d.color = fixed;
    }
  }
  const result = { tokens, classes, warnings };
  result.modes = resolveModes(result, modes);
  return result;
}


// ---- light and dark variants ------------------------------------------------
// Mode (Auto / Light / Dark) is the reader's choice; a theme supplies colors for
// both modes. A theme may give "light" and "dark" sections. A missing variant is
// derived from the built-in palette: neutral surfaces and text come from the
// base palette of that mode, and accent, semantic and palette colors keep their
// hue but move to a tone that reads on that mode's background.

const HUE_KEYS = ['accent', 'accent-soft', ...SEMANTIC, ...SEMANTIC.map((n) => n + '-bg'), ...PALETTE, ...PALETTE.map((n) => n + '-bg')];

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, sat, l];
}
function hslToRgb([h, sat, l]) {
  if (sat === 0) return [l * 255, l * 255, l * 255].map(Math.round);
  const q = l < 0.5 ? l * (1 + sat) : l + sat - l * sat;
  const p = 2 * l - q;
  const f = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255));
}
function mixRgb(a, b, t) {
  return a.map((v, i) => Math.round(v + (b[i] - v) * t));
}
function fgTone(c, mode) {
  const [h, sat, l] = rgbToHsl(c);
  const nl = mode === 'dark' ? Math.max(l, 0.72) : Math.min(l, 0.36);
  return hslToRgb([h, sat, nl]);
}
function bgTone(c, mode, pageBg) {
  return mixRgb(pageBg, fgTone(c, mode), mode === 'dark' ? 0.16 : 0.12);
}
function isBgKey(k) {
  return k.endsWith('-bg') || k === 'accent-soft';
}

function fullTokens(partial, baseName) {
  const base = BUILTIN_THEMES[baseName];
  const out = {};
  for (const [k, v] of Object.entries(base)) if (k !== 'dark') out[k] = v;
  for (const k of COLOR_TOKENS) if (partial[k]) out[k] = partial[k];
  if (partial.accent && !partial['accent-soft']) out['accent-soft'] = hex(mixRgb(parseColor(out.bg), parseColor(partial.accent), 0.12));
  return out;
}

function floor(c, against) {
  return Math.min(...against.map((b) => contrastRatio(c, b))) < CONTRAST_FLOOR ? meetFloor(c, against) : c;
}

function deriveVariant(src, classes, mode) {
  const baseName = mode === 'dark' ? 'dark' : 'clean';
  const base = BUILTIN_THEMES[baseName];
  const out = {};
  for (const [k, v] of Object.entries(base)) if (k !== 'dark') out[k] = v;
  const pageBg = parseColor(base.bg);
  const surface = parseColor(base.surface);
  for (const k of HUE_KEYS) {
    if (!src[k]) continue;
    // A soft background takes its hue from its foreground partner (accent,
    // info, red, ...), because authored soft backgrounds are often near-white.
    const partner = k === 'accent-soft' ? 'accent' : k.endsWith('-bg') ? k.slice(0, -3) : null;
    const c = parseColor(partner && src[partner] ? src[partner] : src[k]);
    out[k] = hex(isBgKey(k) ? bgTone(c, mode, pageBg) : fgTone(c, mode));
  }
  if (src.accent && !src['accent-soft']) out['accent-soft'] = hex(bgTone(parseColor(src.accent), mode, pageBg));
  // A theme that sets its own page background keeps a hint of its color in the
  // other mode: the base surfaces are tinted with the theme's accent (or its
  // background hue), so a themed section stays distinct from the page.
  const other = BUILTIN_THEMES[mode === 'dark' ? 'clean' : 'dark'];
  if (src.bg && src.bg !== other.bg) {
    const tint = fgTone(parseColor(src.accent || src.bg), mode);
    const k = mode === 'dark' ? 0.1 : 0.06;
    out.bg = hex(mixRgb(pageBg, tint, k));
    out.surface = hex(mixRgb(parseColor(base.surface), tint, k));
    out['surface-2'] = hex(mixRgb(parseColor(base['surface-2']), tint, k));
    out.border = hex(mixRgb(parseColor(base.border), tint, k * 2));
  }
  for (const k of FG_TOKENS) if (out[k]) out[k] = hex(floor(parseColor(out[k]), [parseColor(out.bg), parseColor(out.surface)]));
  const cls = {};
  for (const [n, d] of Object.entries(classes || {})) {
    const o = { ...d };
    if (d.background) o.background = bgTone(d.background, mode, pageBg);
    if (d.color) {
      let c = fgTone(d.color, mode);
      if (d.background && contrastRatio(d.color, d.background) >= CONTRAST_FLOOR && lum(d.color) > 0.6 && mode === 'dark') {
        c = o.background && lum(o.background) < 0.4 ? d.color : parseColor(base.text);
      }
      o.color = floor(c, o.background ? [o.background] : [pageBg, surface]);
    }
    if (d.border) o.border = { ...d.border, color: fgTone(d.border.color, mode) };
    cls[n] = o;
  }
  return { tokens: out, classes: cls };
}

function looksDark(t) {
  return t.dark === true || (!!t.bg && lum(parseColor(t.bg)) < 0.5);
}

function explicitVariant(merged, classes) {
  return { tokens: fullTokens(merged, looksDark(merged) ? 'dark' : 'clean'), classes };
}

function resolveModes(result, modes) {
  const top = result.tokens;
  const out = {};
  for (const mode of ['light', 'dark']) {
    const other = mode === 'dark' ? 'light' : 'dark';
    if (modes[mode]) {
      out[mode] = explicitVariant({ ...top, ...modes[mode].tokens }, { ...result.classes, ...modes[mode].classes });
      continue;
    }
    if (modes[other]) {
      const src = { ...top, ...modes[other].tokens };
      const cls = { ...result.classes, ...modes[other].classes };
      if (looksDark(src) === (mode === 'dark')) out[mode] = explicitVariant(src, cls);
      else out[mode] = deriveVariant(src, cls, mode);
      continue;
    }
    if (looksDark(top) === (mode === 'dark')) out[mode] = explicitVariant(top, result.classes);
    else out[mode] = deriveVariant(top, result.classes, mode);
  }
  return out;
}

// ---- CSS ---------------------------------------------------------------------

const BADGE_RADIUS = { pill: '999px', rounded: '4px', square: '0' };
const BADGE_SIZE = { xs: '.7em', sm: '.8em', md: '.9em' };

const cssString = (s) => '"' + [...s].map((ch) => '\\' + ch.codePointAt(0).toString(16) + ' ').join('') + '"';

// Theme ids are bare names or relative paths ([\w./-]); they go inside a
// quoted attribute selector, so only those characters are allowed.
export function themeIdOf(ref) {
  const s = String(ref || '').replace(/^\.\//, '');
  return /^[\w./-]+$/.test(s) ? s.toLowerCase() : null;
}

const DENSITY_SCALE = {
  compact: '--vd-sy-1:2px;--vd-sy-2:4px;--vd-sy-3:8px;--vd-sy-4:12px;--vd-sy-5:16px;--vd-sy-6:16px;--vd-sy-8:24px;--vd-sx-2:6px;--vd-sx-3:8px;--vd-sx-4:12px;--vd-sx-5:16px;--vd-sx-6:20px;--vd-page-x:12px;--vd-page-y:20px;--vd-lh:1.45;--vd-gap:12px',
  comfortable: '--vd-sy-1:4px;--vd-sy-2:8px;--vd-sy-3:12px;--vd-sy-4:16px;--vd-sy-5:20px;--vd-sy-6:24px;--vd-sy-8:32px;--vd-sx-2:8px;--vd-sx-3:12px;--vd-sx-4:16px;--vd-sx-5:20px;--vd-sx-6:24px;--vd-page-x:24px;--vd-page-y:32px;--vd-lh:1.6;--vd-gap:16px',
  spacious: '--vd-sy-1:6px;--vd-sy-2:12px;--vd-sy-3:16px;--vd-sy-4:20px;--vd-sy-5:24px;--vd-sy-6:32px;--vd-sy-8:40px;--vd-sx-2:10px;--vd-sx-3:16px;--vd-sx-4:20px;--vd-sx-5:24px;--vd-sx-6:32px;--vd-page-x:32px;--vd-page-y:40px;--vd-lh:1.75;--vd-gap:24px',
};
const decl = (vars) => Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';');

function themeVars(t, classes) {
  const vars = {};
  for (const [k, v] of Object.entries(t)) if (k !== 'dark') vars[`--vd-${k}`] = v;
  for (const [n, d] of Object.entries(classes || {})) {
    if (d.color) vars[`--vd-cw-${n}-color`] = hex(d.color);
    if (d.background) vars[`--vd-cw-${n}-bg`] = hex(d.background);
    if (d.border) vars[`--vd-cw-${n}-border`] = `${d.border.width} solid ${hex(d.border.color)}`;
    if (d.radius) vars[`--vd-cw-${n}-radius`] = d.radius;
    if (d.weight) vars[`--vd-cw-${n}-weight`] = d.weight;
    if (d.icon) vars[`--vd-cw-${n}-icon`] = cssString(THEME_ICONS[d.icon] + ' ');
    if (d.background || d.border) vars[`--vd-cw-${n}-pad`] = '0 .35em';
  }
  return vars;
}

// A theme compiles to a light block and a dark block. The dark block applies
// when the resolved appearance (data-vd-scheme on <html>) is dark.
export function compileThemeCss(id, theme) {
  if (!/^[\w./-]+$/.test(id)) throw new Error(`invalid theme id ${id}`);
  const t = theme.tokens || {};
  const modes = theme.modes || resolveModes({ tokens: t, classes: theme.classes || {} }, {});
  const vars = themeVars(modes.light.tokens, modes.light.classes);
  if (t.font) vars['--vd-font'] = t.font;
  if (t['mono-font']) vars['--vd-mono'] = t['mono-font'];
  if (t.radius) vars['--vd-radius'] = t.radius;
  const b = { ...BADGE_DEFAULTS, ...pick(t, Object.keys(BADGE_DEFAULTS)) };
  vars['--vd-badge-radius'] = BADGE_RADIUS[b['badge-shape']];
  vars['--vd-badge-size'] = BADGE_SIZE[b['badge-size']];
  vars['--vd-badge-weight'] = b['badge-weight'];
  vars['--vd-badge-case'] = b['badge-case'] === 'upper' ? 'uppercase' : 'none';
  const sel = `[data-vd-theme="${id}"]`;
  let css = `${sel}{${decl(vars)};color-scheme:light}\n`;
  const dvars = themeVars(modes.dark.tokens, modes.dark.classes);
  const dsel = `:root[data-vd-scheme="dark"] ${sel},:root[data-vd-scheme="dark"]${sel}`;
  css += `${dsel}{${decl(dvars)};color-scheme:dark}\n`;
  if (t.density && DENSITY_SCALE[t.density]) css += `${sel}{${DENSITY_SCALE[t.density]}}\n`;
  // badge look (§7.2); outline is the default in viewer/styles.css
  if (b['badge-style'] === 'soft') css += `${sel} .vd-badge{border-color:transparent}\n`;
  if (b['badge-style'] === 'solid') css += `${sel} .vd-badge{background:var(--vd-span-color);color:var(--vd-bg)}\n`;
  if (b['badge-style'] === 'outline') css += `${sel} .vd-badge{background:var(--vd-span-bg);border-color:var(--vd-span-color);color:var(--vd-span-color)}\n`;
  css += classWordCss(Object.keys(theme.classes || {}));
  return css;
}

// One rule per class word name; values come from the theme scope's custom
// properties (unset properties leave the text plain).
export function classWordCss(names) {
  let css = '';
  for (const n of names) {
    if (!isClassWordName(n)) continue;
    css +=
      `.vd-cw-${n}{color:var(--vd-cw-${n}-color);background:var(--vd-cw-${n}-bg);border:var(--vd-cw-${n}-border);` +
      `border-radius:var(--vd-cw-${n}-radius);font-weight:var(--vd-cw-${n}-weight);padding:var(--vd-cw-${n}-pad)}\n` +
      `.vd-cw-${n}::before{content:var(--vd-cw-${n}-icon)}\n`;
  }
  return css;
}

function pick(o, keys) {
  const r = {};
  for (const k of keys) if (o[k] !== undefined) r[k] = o[k];
  return r;
}

// ---- importing a theme file into a viewer (Settings > Import theme) ------------
//
// The theme file format is the one documents use (NAME.theme.json, §9.2). An
// imported theme goes through validateTheme like every other theme file, and
// is refused (not partly kept) when validateTheme had to ignore anything:
// unknown keys or values that are not a color, length, font list or listed
// word. Contrast adjustments are not errors. The name comes from the file
// name and may not be a built-in theme name (or alias).
export const THEME_NAME_RE = /^[a-z0-9][\w-]*$/;
export function checkThemeImport(fileName, text) {
  const m = /^(.+?)(\.theme)?\.json$/i.exec(String(fileName || ''));
  const name = m ? m[1].toLowerCase() : '';
  if (!THEME_NAME_RE.test(name)) throw new Error('not a theme file name (use NAME.theme.json with letters, digits, - or _)');
  if (builtinThemeName(name)) throw new Error('"' + name + '" is a built-in theme name; rename the file (for example ' + name + '-custom.theme.json)');
  let json;
  try {
    json = typeof text === 'string' ? JSON.parse(text) : text;
  } catch (e) {
    throw new Error('not valid JSON: ' + e.message);
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('a theme file must be a JSON object of tokens');
  const v = validateTheme(json);
  const errors = v.warnings.filter((w) => !/contrast floor; adjusted/.test(w));
  if (errors.length) throw new Error(errors.join('; '));
  const modes = ['light', 'dark'].some((k) => json[k] && typeof json[k] === 'object');
  if (!Object.keys(v.tokens).length && !Object.keys(v.classes).length && !modes) throw new Error('the theme has no tokens');
  return { name, json, warnings: v.warnings };
}

// ---- resolution (§9.3) ---------------------------------------------------------
//
// resolver(ref) returns the parsed JSON of the theme file the reference names
// (NAME.theme.json next to the document, or ./path/NAME.theme.json), or
// null/undefined if there is none. `theme: brand` resolves the local file
// first, then the built-in themes. A missing theme falls back to the default.

export function resolveThemeRef(ref, resolver) {
  const r = String(ref || '');
  let json = null;
  let error = null;
  if (typeof resolver === 'function') {
    try {
      json = resolver(r);
    } catch (e) {
      error = e && e.message ? e.message : String(e);
    }
  } else if (resolver && typeof resolver === 'object') json = resolver[r] ?? null;
  if (json !== null && json !== undefined) {
    const theme = validateTheme(json);
    return { ref: r, id: themeIdOf(r), origin: 'file', theme };
  }
  const b = r.startsWith('./') ? null : builtinThemeName(r);
  if (b) return { ref: r, id: b, origin: 'builtin', theme: null };
  return { ref: r, id: null, origin: 'missing', theme: null, error };
}
