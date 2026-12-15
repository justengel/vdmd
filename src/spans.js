// Bracketed spans: [text]{.word .word} (docs/SPEC-v1.3-draft.md §7.2, §7.3, §8.2).
// Pandoc/Djot syntax. Only the built-in class words have an effect in pass 1;
// other `.words` are kept on the token as candidate style or theme class names
// (named styles and theme class words are resolved in pass 2).

import { escapeHtml as esc } from './util.js';

// Core palette words map to theme tokens; amber is an alias of yellow.
export const CORE_COLORS = {
  red: 'red',
  green: 'green',
  yellow: 'yellow',
  amber: 'yellow',
  blue: 'blue',
  purple: 'purple',
  gray: 'gray',
  grey: 'gray',
};

// The CSS Color Module Level 4 named colors (148 names, including the
// gray/grey spellings). `transparent` and `currentcolor` are not named colors.
export const CSS_NAMED_COLORS = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood ' +
    'cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray ' +
    'darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
    'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue ' +
    'firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew ' +
    'hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
    'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray ' +
    'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue ' +
    'mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred ' +
    'midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid ' +
    'palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple ' +
    'rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue ' +
    'slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white ' +
    'whitesmoke yellow yellowgreen'
  ).split(' '),
);

export const DIRECTIONS = {
  up: { arrow: '▲', sr: 'up' },
  down: { arrow: '▼', sr: 'down' },
  flat: { arrow: '–', sr: 'no change' },
};

export const BUILTIN_WORDS = new Set(['badge', 'bold', 'highlight', ...Object.keys(DIRECTIONS)]);

// A word that is built in (never read as a style name, §7.2).
export function isBuiltinWord(w) {
  const lw = String(w).toLowerCase();
  return BUILTIN_WORDS.has(lw) || lw in CORE_COLORS || CSS_NAMED_COLORS.has(lw);
}

// Parse the text between { and }. Returns
//   { badge, bold, highlight, dir, color, names: [...], unknown: [...] }
// names: `.words` that are not built in (candidate style / theme class names).
// unknown: `#id`, key=value and words without a dot (always W209).
export function parseSpanAttrs(text) {
  const out = { badge: false, bold: false, highlight: false, dir: null, color: null, classes: [], names: [], unknown: [] };
  for (const tok of String(text).trim().split(/\s+/).filter(Boolean)) {
    if (!/^\.[A-Za-z][\w-]*$/.test(tok)) {
      out.unknown.push(tok);
      continue;
    }
    const w = tok.slice(1);
    const lw = w.toLowerCase();
    if (lw === 'badge') out.badge = true;
    else if (lw === 'bold') out.bold = true;
    else if (lw === 'highlight') out.highlight = true;
    else if (lw in DIRECTIONS) out.dir = lw; // later word wins
    else if (lw in CORE_COLORS) out.color = CORE_COLORS[lw];
    else if (CSS_NAMED_COLORS.has(lw)) out.color = lw;
    else out.names.push(w);
  }
  return out;
}

// Class words from a style value or a theme (bare words, no dots). Built-in
// words are matched case-insensitively (input tolerance); theme class words
// are lowercase. Returns { attrs, unknown: [words] }.
export function wordsToAttrs(words, classWords = new Set()) {
  const a = { badge: false, bold: false, highlight: false, dir: null, color: null, classes: [], names: [], unknown: [] };
  const unknown = [];
  for (const w of words) {
    const lw = String(w).toLowerCase();
    if (lw === 'badge') a.badge = true;
    else if (lw === 'bold') a.bold = true;
    else if (lw === 'highlight') a.highlight = true;
    else if (lw in DIRECTIONS) a.dir = lw;
    else if (lw in CORE_COLORS) a.color = CORE_COLORS[lw];
    else if (CSS_NAMED_COLORS.has(lw)) a.color = lw;
    else if (classWords.has(lw)) {
      if (!a.classes.includes(lw)) a.classes.push(lw);
    } else unknown.push(w);
  }
  return { attrs: a, unknown };
}

// Combine class words: `over` wins for color and direction; flags and theme
// class words add up.
export function mergeAttrs(base, over) {
  return {
    ...over,
    badge: base.badge || over.badge,
    bold: base.bold || over.bold,
    highlight: base.highlight || over.highlight,
    dir: over.dir || base.dir,
    color: over.color || base.color,
    classes: [...new Set([...(base.classes || []), ...(over.classes || [])])],
  };
}

export function spanOpenHtml(a) {
  const tag = a.highlight ? 'mark' : 'span';
  const cls = ['vd-span'];
  if (a.badge) cls.push('vd-badge');
  if (a.bold) cls.push('vd-bold');
  if (a.highlight) cls.push('vd-highlight');
  for (const c of a.classes || []) if (/^[a-z][a-z0-9-]*$/.test(c)) cls.push('vd-cw-' + c);
  let attrs = ` class="${cls.join(' ')}"`;
  if (a.color) attrs += ` data-color="${esc(a.color)}"`;
  if (a.color && !(a.color in CORE_COLORS)) attrs += ' data-color-kind="css"';
  if (a.dir) attrs += ` data-dir="${a.dir}"`;
  let html = `<${tag}${attrs}>`;
  if (a.dir) {
    const d = DIRECTIONS[a.dir];
    html += `<span class="vd-arrow" aria-hidden="true">${d.arrow}</span><span class="vd-sr">${d.sr} </span>`;
  }
  return html;
}

export function spanCloseHtml(a) {
  return a.highlight ? '</mark>' : '</span>';
}

// markdown-it inline rule. Placed before `link` so [x]{...} is never a link.
export function spanRule(state, silent) {
  if (state.src.charCodeAt(state.pos) !== 0x5b /* [ */) return false;
  const labelStart = state.pos + 1;
  const labelEnd = state.md.helpers.parseLinkLabel(state, state.pos, false);
  if (labelEnd < 0) return false;
  const brace = labelEnd + 1;
  if (state.src.charCodeAt(brace) !== 0x7b /* { */) return false;
  const close = state.src.indexOf('}', brace + 1);
  if (close < 0) return false;
  const attrText = state.src.slice(brace + 1, close);
  if (/[{\n]/.test(attrText)) return false;
  if (!silent) {
    const attrs = parseSpanAttrs(attrText);
    const oldMax = state.posMax;
    attrs.label = state.src.slice(labelStart, labelEnd);
    const open = state.push('vdmd_span_open', 'span', 1);
    open.meta = attrs;
    state.pos = labelStart;
    state.posMax = labelEnd;
    state.md.inline.tokenize(state);
    const c = state.push('vdmd_span_close', 'span', -1);
    c.meta = attrs;
    state.posMax = oldMax;
  }
  state.pos = close + 1;
  return true;
}
