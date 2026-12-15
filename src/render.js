// Browser-safe renderer. Does not import jsdom: the sanitizer is injected.
//   render(src, { sanitize })
//     sanitize: function(html) -> html | a DOMPurify instance | false (skip)
//     default: the sanitizer registered with setDefaultSanitizer() (src/index.js
//     registers a jsdom-backed DOMPurify in Node) or globalThis.DOMPurify.

import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import vdmdPlugin from './plugin.js';

export const PURIFY_CONFIG = {
  FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'link', 'meta', 'base'],
  FORBID_ATTR: ['style'],
  ALLOW_DATA_ATTR: true,
  ALLOW_UNKNOWN_PROTOCOLS: false,
};

export function makeSanitizer(purify) {
  return (html) => purify.sanitize(html, PURIFY_CONFIG);
}

let defaultSanitizer = null;
export function setDefaultSanitizer(fn) {
  defaultSanitizer = fn && typeof fn.sanitize === 'function' ? makeSanitizer(fn) : fn;
}

export function createMarkdown() {
  return new MarkdownIt({ html: false, linkify: true, typographer: false }).use(footnote).use(vdmdPlugin);
}

let md = null;

function resolveSanitizer(s) {
  if (s === false) return (h) => h;
  if (typeof s === 'function') return s;
  if (s && typeof s.sanitize === 'function') return makeSanitizer(s);
  if (defaultSanitizer) return defaultSanitizer;
  const g = globalThis.DOMPurify || (globalThis.window && globalThis.window.DOMPurify);
  if (g && typeof g.sanitize === 'function') return makeSanitizer(g);
  throw new Error('vdmd render: no sanitizer available (pass {sanitize} or import src/index.js in Node)');
}

// opts.themes: resolver(ref) -> parsed NAME.theme.json | null (or an object
//   map of ref -> JSON). The CLI resolves files next to the document; the
//   viewer resolves embedded, stored and same-origin themes (§9.3).
// opts.theme: a theme reference that overrides the document's `theme:`.
// opts.sourceMap: add data-vd-src="START-END" (1-based, inclusive source
//   lines) to ::: blocks, their children and top-level Markdown chunks, and
//   data-vd-section to top-level headings. Off by default, so CLI output and
//   golden HTML are unchanged; the viewer turns it on for its source toggles.
// Returns { html, warnings, theme, themes, css }: theme is the document's theme
// reference, themes the resolved references ({ ref, id, origin, classes }),
// css the compiled CSS of the file themes used (validated tokens only).
export function render(src, opts = {}) {
  if (!md) md = createMarkdown();
  const sanitize = resolveSanitizer(opts.sanitize);
  const env = { vdmdOptions: { themes: opts.themes, theme: opts.theme, sourceMap: !!opts.sourceMap } };
  const raw = md.render(String(src ?? ''), env);
  const sc = env.vdmd;
  return {
    html: sanitize(raw),
    warnings: sc ? sc.warnings : [],
    theme: sc ? sc.theme : null,
    themes: sc ? sc.themes.map((r) => ({ ref: r.ref, id: r.id, origin: r.origin, classes: r.theme ? Object.keys(r.theme.classes) : [] })) : [],
    css: sc ? sc.themeCss : '',
  };
}
