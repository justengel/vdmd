import { createMarkdown } from './render.js';

let md = null;

// lint(src) -> [{ code, line (1-based), message }]
// Structure warnings come from the scanner; span warnings (W209) need the
// inline parser, so lint parses the document without rendering it.
// opts: { themes, theme } as for render().
export function lint(src, opts = {}) {
  if (!md) md = createMarkdown();
  const env = { vdocmdOptions: { themes: opts.themes, theme: opts.theme, extensions: opts.extensions } };
  md.parse(String(src ?? ''), env);
  return env.vdocmd.warnings.map((w) => ({ ...w }));
}

// W1xx (structure) and W3xx (nesting/children) make `vdocmd lint` exit non-zero.
export function isError(w) {
  return /^W[13]/.test(w.code);
}
