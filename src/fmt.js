// vdmd fmt: canonical text (SPEC.md §2.3, §3.1, §4.5).
// Idempotent: fmt(fmt(x)) === fmt(x).
//
// 1. Closers: an unclosed block gets a proposed closer before the next # or ##
//    heading of its own (outside fences), else at its parent's closer or EOF.
// 2. Rewrites with exactly one meaning: "::: name key=value", callout aliases,
//    V1 forms (--- Label -> +++ Label, uses: -> front matter, opener titles
//    moved into the body), bare values -> key=value when one option accepts them.
// 3. Per-component blank-line spacing next to vdoc md syntax lines only. The
//    spacing pass is applied only if the rendered HTML is unchanged.

import { scan, ownTopLines, startsTable, inTable } from './scan.js';
import { spacingOf } from './schema.js';
import { createMarkdown } from './render.js';

let md = null;
const htmlOf = (text) => {
  if (!md) md = createMarkdown();
  return md.render(text, {});
};

const join = (lines) => (lines.length ? lines.join('\n') + '\n' : '');

// ---- 1. closers ---------------------------------------------------------------

function fixClosers(text) {
  let sc = scan(text);
  let lines = [...sc.lines];
  if (sc.openFence) {
    lines.push(sc.openFence.ch.repeat(sc.openFence.len));
    sc = scan(join(lines));
    lines = [...sc.lines];
  }
  for (let guard = 0; guard < 20; guard++) {
    const open = sc.blocks.filter((b) => b.autoClosed);
    if (!open.length) break;
    // Propose every closer in one pass. A block's closer goes before the first
    // # or ## heading in its range that is not a title or child title, not in
    // a fence or list, and not inside a closed nested block (unclosed nested
    // blocks are transparent: they end there too). Otherwise it goes at the
    // parent's closer or the end of the file.
    const top = new Map();
    const isTop = (blk, i) => {
      if (!top.has(blk)) top.set(blk, new Set(ownTopLines(sc, blk)));
      return top.get(blk).has(i);
    };
    const inserts = [];
    for (const b of open) {
      let at = b.contentEnd;
      for (let i = b.line + 1; i < b.contentEnd; i++) {
        const li = sc.info[i];
        if (li.kind !== 'heading' || li.level > 2 || li.role) continue;
        let o = li.owner;
        while (o && o !== b && o.autoClosed) o = o.parent;
        if (o !== b || !isTop(li.owner, i)) continue;
        at = i;
        break;
      }
      // keep blank lines before the heading after the closer
      while (at > b.line + 1 && lines[at - 1].trim() === '') at--;
      inserts.push({ at, depth: b.depth });
    }
    // deeper blocks close first at the same spot; insert from the bottom up
    inserts.sort((x, y) => y.at - x.at || x.depth - y.depth);
    for (const ins of inserts) lines.splice(ins.at, 0, ':::');
    sc = scan(join(lines));
    lines = [...sc.lines];
  }
  return join(lines);
}

// ---- 2. rewrites ----------------------------------------------------------------

function openerLine(b) {
  if (!b.known) {
    const words = [b.srcName, ...b.unknownWords];
    return `::: ${[...words, ...b.canonicalOpts].join(' ')}`.trimEnd();
  }
  const parts = [b.type, ...b.canonicalOpts];
  const given = new Set(Object.keys(b.opts).filter((k) => b.canonicalOpts.some((c) => c === k || c.startsWith(k + '='))));
  for (const bv of b.bareValues) {
    if (bv.keys.length === 1 && !given.has(bv.keys[0])) {
      parts.push(`${bv.keys[0]}=${bv.word.toLowerCase()}`);
      given.add(bv.keys[0]);
    } else parts.push(bv.word);
  }
  return `::: ${parts.join(' ')}`;
}

function rewrite(text) {
  const sc = scan(text);
  const { lines, info } = sc;
  const out = [];
  const itemAt = new Map(); // line -> canonical item text
  for (const b of sc.blocks) {
    if (b.items) for (const it of b.items) itemAt.set(it.line, `- ${it.label}: ${it.value}`);
    if (b.type === 'steps' && b.known && !b.overNested) stepsItems(sc, b, itemAt);
  }
  for (let i = 0; i < lines.length; i++) {
    const li = info[i];
    const line = lines[i];
    if (itemAt.has(i)) {
      out.push(itemAt.get(i));
      continue;
    }
    if (li.kind === 'text' && li.uses && i === 0) {
      out.push('---', `theme: ${li.uses}`, '---', '');
      continue;
    }
    if (li.kind === 'open') {
      const b = li.block;
      const title = b.titleWords.join(' ');
      if (title && b.known && (b.childBlock || ['cards', 'tabs', 'compare', 'board'].includes(b.type))) {
        const v1 = lines.some((l, k) => k > b.line && k < b.contentEnd && info[k].v1Child && info[k].owner === b);
        const level = b.mode === 'heading' && !v1 ? Math.max(1, b.childLevel - 1) : 2;
        out.push('#'.repeat(level) + ' ' + title, '');
        out.push(openerLine(b));
      } else if (title && b.known) {
        out.push(openerLine(b), `### ${title}`);
      } else out.push(openerLine(b));
      continue;
    }
    if (li.kind === 'close') {
      out.push(':::');
      continue;
    }
    if (li.kind === 'marker' && (li.role === 'child' || li.role === 'title')) {
      out.push(li.label ? `+++ ${li.label}` : '+++');
      continue;
    }
    if (li.kind === 'text' && li.v1Child) {
      out.push(`+++ ${li.v1Label}`);
      continue;
    }
    out.push(line);
  }
  return join(out);
}

// steps: canonical is a 1. list (§3). Rewritten only when every body line is a
// single-line item with the same bullet, so the rendered list cannot change.
function stepsItems(sc, b, itemAt) {
  const { lines, info } = sc;
  const items = [];
  for (let i = b.line + 1; i < b.contentEnd; i++) {
    const li = info[i];
    if (li.kind === 'blank' || (b.title && i === b.title.line)) continue;
    if (li.owner !== b || li.kind !== 'text') return;
    const m = /^([-*+])[ \t]+(\S.*)$/.exec(lines[i]);
    if (!m) return;
    items.push({ i, ch: m[1], text: m[2] });
  }
  if (!items.length || items.some((x) => x.ch !== items[0].ch)) return;
  items.forEach((x, k) => itemAt.set(x.i, `${k + 1}. ${x.text}`));
}

// ---- 3. spacing -----------------------------------------------------------------

function roleOf(sc, i) {
  const li = sc.info[i];
  if (li.kind === 'header') return { kind: sc.frontMatter ? 'fm' : 'fm-end' };
  if (li.kind === 'frontmatter') return { kind: i === sc.frontMatter.end - 1 ? 'fm-end' : 'fm' };
  if (li.kind === 'open') return { kind: 'open', b: li.block };
  if (li.kind === 'close') return { kind: 'close', b: li.block };
  if (li.role === 'title') return { kind: 'title', b: li.block };
  if (li.role === 'child') return { kind: 'child', b: li.block, first: li.block.parts[0].line === i };
  return { kind: 'content', owner: li.owner };
}

// Blank lines wanted between non-blank lines p and n (roles), given the
// author's count. Only gaps next to vdoc md syntax lines are changed (§3.1).
function want(sc, p, n, pi, ni, count) {
  const keep = count > 0 ? 1 : 0;
  const lines = sc.lines;
  if (p.kind === 'fm') return keep;
  if (n.kind === 'open' && n.b.depth === 1) return 1;
  if (p.kind === 'fm-end') return 1;
  if (p.kind === 'close' && p.b.depth === 1) return 1;
  if (n.kind === 'close') {
    const B = n.b;
    const s = spacingOf(B);
    if (p.kind === 'open' && p.b === B) return 0;
    if (s === 'keep') return keep;
    if (inTable(lines, pi)) return 1;
    if (s === 'section' || s === 'table') return 1;
    return 0;
  }
  if (n.kind === 'child') {
    if (p.kind === 'open' && p.b === n.b) return 0;
    // an intro that ends with a heading stays compact, as in the spec's
    // metrics tile sample (### Quarter / +++ Revenue)
    if (n.first && p.kind === 'content' && sc.info[pi].kind === 'heading' && p.owner === n.b) return 0;
    return 1;
  }
  if (p.kind === 'open') return spacingOf(p.b) === 'keep' ? keep : 0;
  if (p.kind === 'title' || p.kind === 'child') {
    if (startsTable(lines, ni)) return 1;
    if (p.kind === 'title' && spacingOf(p.b) === 'section') return 1;
    return 0;
  }
  if (n.kind === 'open' && n.b.parent && spacingOf(n.b.parent) === 'section') return 1;
  if (p.kind === 'close' && p.b.parent && spacingOf(p.b.parent) === 'section') return 1;
  return keep;
}

function isStructural(r) {
  return r.kind === 'open' || r.kind === 'close' || r.kind === 'title' || r.kind === 'child';
}

function space(text) {
  const sc = scan(text);
  const { lines, info } = sc;
  const out = [];
  let prev = null;
  let prevIdx = -1;
  let blanks = 0;
  for (let i = 0; i < lines.length; i++) {
    const li = info[i];
    if (li.kind === 'blank') {
      blanks++;
      continue;
    }
    const r = roleOf(sc, i);
    const w = prev ? want(sc, prev, r, prevIdx, i, blanks) : 0;
    for (let k = 0; k < w; k++) out.push('');
    let line = lines[i];
    if (li.kind !== 'code' && li.kind !== 'frontmatter') {
      const next = lines[i + 1];
      const hardBreak = / {2,}$/.test(line) && li.kind === 'text' && next !== undefined && info[i + 1].kind === 'text';
      if (isStructural(r) || !hardBreak) line = line.replace(/[ \t]+$/, '');
    }
    out.push(line);
    prev = r;
    prevIdx = i;
    blanks = 0;
  }
  return join(out);
}

export function fmt(input) {
  const a = fixClosers(input);
  const b = rewrite(a);
  const c = space(b);
  if (htmlOf(c) === htmlOf(b)) return c;
  // spacing would change the rendered HTML: keep the author's spacing
  return b;
}

