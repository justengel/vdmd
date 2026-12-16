// GitHub-readability: canonical .vdocmd files rendered by PLAIN markdown-it
// (GFM-ish: tables, footnotes, html:false, no vdocmd plugin) must keep every
// word, keep tables as tables, and never append a ::: opener or +++ line to
// ordinary text before it. (Closers may trail the last paragraph: that is the
// compact form SPEC-v1.3 §3.1 accepts, where GitHub shows a trailing ' :::'.)
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';
import { JSDOM } from 'jsdom';
import { fmt, lint, scan, fileThemeResolver } from '../src/index.js';

const root = dirname(fileURLToPath(import.meta.url));
const golden = join(root, 'golden');
const samples = join(root, '..', 'docs', 'samples');

// Deliberately messy samples: the raw file is not canonical (that is the
// point); its fmt output is checked for readability instead.
const SLOPPY = new Set(['sloppy-ai.vdocmd']);
const SLOPPY_FMT = new Set(['sloppy-ai.fmt.vdocmd']);

const files = [
  ...readdirSync(golden)
    .filter((f) => f.endsWith('.fmt.vdocmd'))
    .map((f) => join(golden, f)),
  ...readdirSync(samples)
    .filter((f) => f.endsWith('.vdocmd') && !SLOPPY.has(f))
    .map((f) => join(samples, f)),
];

describe('readability file list', () => {
  it('includes the design-review sample and the formatted sloppy sample', () => {
    expect(files.some((f) => f.endsWith('design-review.vdocmd'))).toBe(true);
    expect(files.some((f) => f.endsWith('sloppy-ai.fmt.vdocmd'))).toBe(true);
  });
});

const plain = new MarkdownIt({ html: false, linkify: true }).use(footnote);

function outputText(html) {
  const b = new JSDOM(`<body>${html}</body>`).window.document.body;
  let text = b.textContent;
  for (const el of b.querySelectorAll('[title],[alt],[href],[src]')) {
    for (const a of ['title', 'alt', 'href', 'src']) if (el.hasAttribute(a)) text += ' ' + el.getAttribute(a);
  }
  return text;
}

const words = (s) => s.match(/[A-Za-z0-9]+/g) || [];

// Markup that is not document text: fence info strings (```mermaid) and
// ordered-list numerals (1. 2. 3.).
const stripSyntax = (src) =>
  src
    .split('\n')
    .map((l) => l.replace(/^(\s*)(`{3,}|~{3,})\s*\S*.*$/, '$1$2').replace(/^(\s*)\d+[.)](\s)/, '$1$2'))
    .join('\n');

describe.each(files.map((f) => [f.slice(root.length - 5), f]))('%s', (_name, file) => {
  const src = readFileSync(file, 'utf8');
  const tokens = plain.parse(src, {});
  const html = plain.renderer.render(tokens, plain.options, {});

  it('every word of the source survives plain rendering', () => {
    const out = new Set(words(outputText(html)));
    const missing = words(stripSyntax(src)).filter((w) => !out.has(w));
    expect(missing).toEqual([]);
  });

  it('tables stay tables', () => {
    const delimiterRows = src.split('\n').filter((l) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(l)).length;
    expect((html.match(/<table>/g) || []).length).toBe(delimiterRows);
  });

  it('no ::: opener or +++ line is appended to ordinary text before it', () => {
    // structural lines as the vdocmd scanner sees them: openers and +++ titles
    const { info } = scan(src);
    const syntax = (i) => !!info[i] && (info[i].kind === 'open' || info[i].kind === 'close' || (info[i].kind === 'marker' && (info[i].role === 'child' || info[i].role === 'title')));
    for (const t of tokens) {
      if (t.type !== 'inline' || !t.map) continue;
      for (let i = t.map[0]; i < t.map[1]; i++) {
        if (!syntax(i) || info[i].kind === 'close') continue; // closers may trail
        for (let k = t.map[0]; k < i; k++) expect(syntax(k), JSON.stringify(t.content)).toBe(true);
      }
    }
  });
});

describe('docs samples are canonical and lint-clean', () => {
  const docs = readdirSync(samples).filter((f) => f.endsWith('.vdocmd') && !SLOPPY.has(f) && !SLOPPY_FMT.has(f));
  it('design-review.vdocmd is among them', () => expect(docs).toContain('design-review.vdocmd'));
  it.each(docs)('%s', (f) => {
    const src = readFileSync(join(samples, f), 'utf8');
    expect(fmt(src)).toBe(src);
    // themes resolve next to the document (docs/samples/ocean.theme.json, §9.3)
    expect(lint(src, { themes: fileThemeResolver(join(samples, f)) })).toEqual([]);
  });
});

describe('sloppy-ai sample', () => {
  const raw = readFileSync(join(samples, 'sloppy-ai.vdocmd'), 'utf8');
  const saved = readFileSync(join(samples, 'sloppy-ai.fmt.vdocmd'), 'utf8');
  it('sloppy-ai.fmt.vdocmd is exactly `vdocmd fmt sloppy-ai.vdocmd`', () => {
    expect(fmt(raw)).toBe(saved);
    expect(fmt(saved)).toBe(saved);
  });
  it('raw file triggers the recovery and unknown-option warnings', () => {
    const codes = lint(raw).map((w) => w.code);
    expect(codes.filter((c) => c === 'W101').length).toBeGreaterThanOrEqual(2);
    expect(codes).toContain('W202');
  });
  it('formatted file keeps only the unknown-option warning (fmt never deletes text)', () => {
    expect(lint(saved).map((w) => w.code)).toEqual(['W202']);
  });
});
