// Viewer toolbar: auto-hides on scroll down, comes back on a slight scroll up,
// always shows near the top, while a panel is open and while focus is inside
// it; and on phones it is one compact row.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer } from '../scripts/build-viewer.js';
import { toolbarStep, toolbarPinned, TOOLBAR_TOP, TOOLBAR_THRESHOLD } from '../viewer/toolbar.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'viewer/styles.css'), 'utf8');

// run a list of scroll positions through the pure step
function run(ys, pinned = () => false, start = { hidden: false, anchor: 0 }) {
  let st = start;
  const out = [];
  ys.forEach((y, i) => {
    st = toolbarStep(st, y, pinned(i));
    out.push(st.hidden);
  });
  return out;
}

describe('toolbarStep (pure decision)', () => {
  it('uses a 48px top zone and an 8px threshold', () => {
    expect(TOOLBAR_TOP).toBe(48);
    expect(TOOLBAR_THRESHOLD).toBe(8);
  });
  it('hides after scrolling down past the threshold, below the top zone', () => {
    expect(run([0, 100, 300])).toEqual([false, true, true]);
  });
  it('is always visible near the top, however it got there', () => {
    expect(run([0, 20, 47])).toEqual([false, false, false]);
    expect(run([500, 600, 30])).toEqual([true, true, false]);
    expect(toolbarStep({ hidden: true, anchor: 900 }, 0, false).hidden).toBe(false);
  });
  it('a slight scroll up (more than the threshold) brings it back', () => {
    expect(run([0, 400, 800, 790])).toEqual([false, true, true, false]);
  });
  it('tiny jitters within the threshold never flip it', () => {
    expect(run([0, 400, 404, 398, 403, 397])).toEqual([false, true, true, true, true, true]);
    expect(run([0, 200, 195, 200, 196])).toEqual([false, true, true, true, true]);
    const shown = { hidden: false, anchor: 500 };
    expect(toolbarStep(shown, 506, false).hidden).toBe(false);
    expect(toolbarStep(shown, 509, false).hidden).toBe(true);
  });
  it('measures a reversal from the turning point (the anchor follows the travel)', () => {
    // down to 1000, up 9 -> back (from 1000, not from where it hid)
    let st = toolbarStep({ hidden: false, anchor: 60 }, 100, false);
    expect(st.hidden).toBe(true);
    st = toolbarStep(st, 1000, false);
    expect(st).toEqual({ hidden: true, anchor: 1000 });
    expect(toolbarStep(st, 991, false).hidden).toBe(false);
    // shown while scrolling up; then down 9 from the highest point hides it again
    st = { hidden: false, anchor: 800 };
    st = toolbarStep(st, 500, false);
    expect(st).toEqual({ hidden: false, anchor: 500 });
    expect(toolbarStep(st, 509, false).hidden).toBe(true);
  });
  it('a pinned toolbar (panel open / focus inside) never hides, and starts fresh after', () => {
    expect(run([0, 400, 800, 1200], (i) => i >= 1)).toEqual([false, false, false, false]);
    // unpinned again at 1200: needs a fresh scroll down to hide
    let st = toolbarStep({ hidden: true, anchor: 1200 }, 1200, true);
    expect(st).toEqual({ hidden: false, anchor: 1200 });
    st = toolbarStep(st, 1204, false);
    expect(st.hidden).toBe(false);
    expect(toolbarStep(st, 1300, false).hidden).toBe(true);
  });
  it('tolerates a missing previous state and odd scroll values', () => {
    expect(toolbarStep(undefined, 0, false)).toEqual({ hidden: false, anchor: 0 });
    expect(toolbarStep(null, -40, false)).toEqual({ hidden: false, anchor: 0 });
    expect(toolbarStep({ hidden: false, anchor: 0 }, NaN, false).hidden).toBe(false);
  });
});

// ---------------------------------------------------------------------------
let pages = null;
beforeAll(async () => {
  const out = await buildViewer({ quiet: true, write: false });
  pages = Object.fromEntries(out.map((o) => [o.name, o.html]));
}, 120000);

function view(name = 'showcase.html') {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(String(e && e.message ? e.message : e)));
  let y = 0;
  const dom = new JSDOM(pages[name], {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'http://localhost/viewer.html',
    virtualConsole: vc,
    beforeParse(win) {
      Object.defineProperty(win, 'scrollY', { configurable: true, get: () => y });
      Object.defineProperty(win, 'pageYOffset', { configurable: true, get: () => y });
    },
  });
  const win = dom.window;
  const doc = win.document;
  if (doc.documentElement.getAttribute('data-vd-ready') !== 'true') throw new Error('viewer did not boot: ' + errors.join(' | '));
  const bar = doc.querySelector('.vd-toolbar');
  const scrollTo = (to) => {
    y = to;
    win.dispatchEvent(new win.Event('scroll'));
  };
  const hidden = () => bar.classList.contains('is-hidden');
  const tick = () => new Promise((r) => win.setTimeout(r, 5));
  return { dom, doc, win, bar, scrollTo, hidden, tick };
}

describe('viewer: auto-hiding toolbar (jsdom)', () => {
  it('starts visible at the top of the page', () => {
    const v = view();
    expect(v.bar).not.toBeNull();
    expect(v.hidden()).toBe(false);
  });
  it('hides on scroll down and comes back on a slight scroll up', () => {
    const v = view();
    v.scrollTo(200);
    expect(v.hidden()).toBe(true);
    v.scrollTo(900);
    expect(v.hidden()).toBe(true);
    v.scrollTo(895); // jitter: stays hidden
    expect(v.hidden()).toBe(true);
    v.scrollTo(880); // a slight scroll up
    expect(v.hidden()).toBe(false);
    v.scrollTo(884); // jitter: stays visible
    expect(v.hidden()).toBe(false);
    v.scrollTo(1000);
    expect(v.hidden()).toBe(true);
  });
  it('is always visible near the top', () => {
    const v = view();
    v.scrollTo(600);
    expect(v.hidden()).toBe(true);
    v.scrollTo(40);
    expect(v.hidden()).toBe(false);
    v.scrollTo(47);
    expect(v.hidden()).toBe(false);
  });
  it('stays visible while Settings is open, and shows when it opens', async () => {
    const v = view();
    v.scrollTo(600);
    expect(v.hidden()).toBe(true);
    const menu = v.doc.getElementById('vd-settings');
    menu.open = true;
    await v.tick(); // the details toggle event is async
    expect(v.hidden()).toBe(false);
    v.scrollTo(1500);
    expect(v.hidden()).toBe(false);
    menu.open = false;
    await v.tick();
    v.scrollTo(1600);
    expect(v.hidden()).toBe(true);
  });
  it('stays visible while the lint panel is open', async () => {
    const v = view();
    v.scrollTo(600);
    expect(v.hidden()).toBe(true);
    v.doc.getElementById('vd-warn').click();
    expect(v.doc.getElementById('vd-lint').hidden).toBe(false);
    await v.tick(); // MutationObserver callbacks are microtasks
    expect(v.hidden()).toBe(false);
    v.scrollTo(1500);
    expect(v.hidden()).toBe(false);
    v.doc.getElementById('vd-lint-close').click();
    // Close hands focus back to the warnings button; it pins the bar only as
    // keyboard focus (:focus-visible), here it moves on to the page
    v.doc.getElementById('vd-warn').blur();
    await v.tick();
    v.scrollTo(1600);
    expect(v.hidden()).toBe(true);
  });
  it('stays visible while a dialog is open', async () => {
    const v = view();
    v.scrollTo(600);
    const dlg = v.doc.getElementById('vd-ext-confirm');
    dlg.setAttribute('open', '');
    await v.tick();
    expect(v.hidden()).toBe(false);
    v.scrollTo(1500);
    expect(v.hidden()).toBe(false);
    dlg.removeAttribute('open');
    await v.tick();
    v.scrollTo(1700);
    expect(v.hidden()).toBe(true);
  });
  it('shows when keyboard focus moves into it and stays while focus is inside', async () => {
    const v = view();
    v.scrollTo(600);
    expect(v.hidden()).toBe(true);
    v.doc.getElementById('vd-open').focus();
    expect(v.hidden()).toBe(false);
    v.scrollTo(1500);
    expect(v.hidden()).toBe(false);
    v.doc.getElementById('vd-open').blur();
    await v.tick();
    v.scrollTo(1600);
    expect(v.hidden()).toBe(true);
  });
  it('toolbarPinned reads the live page state', () => {
    const v = view();
    expect(toolbarPinned(v.doc, v.bar)).toBe(false);
    v.doc.getElementById('vd-settings').open = true;
    expect(toolbarPinned(v.doc, v.bar)).toBe(true);
    v.doc.getElementById('vd-settings').open = false;
    v.doc.getElementById('vd-lint').hidden = false;
    expect(toolbarPinned(v.doc, v.bar)).toBe(true);
    v.doc.getElementById('vd-lint').hidden = true;
    v.doc.getElementById('vd-warn').focus();
    expect(toolbarPinned(v.doc, v.bar)).toBe(true);
    v.doc.getElementById('vd-warn').blur();
    expect(toolbarPinned(v.doc, v.bar)).toBe(false);
    expect(toolbarPinned(v.doc, null)).toBe(false);
  });
  it('hiding never changes layout: only the class flips, the bar stays sticky', () => {
    const v = view();
    const style = v.bar.getAttribute('style');
    v.scrollTo(600);
    expect(v.bar.className).toBe('vd-toolbar is-hidden');
    expect(v.bar.getAttribute('style')).toBe(style);
    expect(v.bar.hidden).toBe(false);
  });
  it('the warnings button carries its count for the compact phone label; the text is unchanged', () => {
    const v = view();
    const w = v.doc.getElementById('vd-warn');
    expect(w.getAttribute('data-count')).toBe('0');
    expect(w.textContent).toBe('0 warnings');
  });
});

// ---------------------------------------------------------------------------
// CSS (jsdom has no layout; the real one-row check at 390px and 320px was
// done in a browser, these keep the rules that make it so)
function mediaBlocks(text, query) {
  const out = [];
  let at = 0;
  const head = `@media ${query} {`;
  while ((at = text.indexOf(head, at)) >= 0) {
    let depth = 1;
    let i = at + head.length;
    const start = i;
    for (; i < text.length && depth; i++) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}') depth--;
    }
    out.push(text.slice(start, i - 1));
    at = i;
  }
  return out.join('\n');
}
function decls(text, sel) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(',').map((s) => s.trim()).includes(sel)) out.push(m[2]);
  }
  return out.join(';');
}

describe('viewer CSS: toolbar', () => {
  it('stays sticky and hides with a transform only (no height, margin or top change)', () => {
    const base = decls(css, '.vd-toolbar');
    expect(base).toMatch(/position:\s*sticky/);
    expect(base).toMatch(/transition:\s*transform/);
    const hid = decls(css, '.vd-toolbar.is-hidden');
    expect(hid.trim()).toBe('transform: translateY(-100%);');
    expect(decls(css, '.vd-toolbar.is-hidden:has(:focus-visible)')).toMatch(/transform:\s*none/);
  });
  it('respects prefers-reduced-motion', () => {
    expect(decls(mediaBlocks(css, '(prefers-reduced-motion: reduce)'), '.vd-toolbar')).toMatch(/transition:\s*none/);
  });
  it('is hidden in print', () => {
    expect(mediaBlocks(css, 'print')).toMatch(/\.vd-toolbar[^{]*\{[^}]*display:\s*none/);
  });
  it('is one row on phones: no wrap, compact, the filename truncates', () => {
    const phone = mediaBlocks(css, '(max-width: 640px)');
    expect(decls(phone, '.vd-toolbar')).toMatch(/flex-wrap:\s*nowrap/);
    expect(decls(phone, '.vd-toolbar > *')).toMatch(/flex:\s*none/);
    const fn = decls(phone, '.vd-toolbar > .vd-filename');
    expect(fn).toMatch(/min-width:\s*0/);
    expect(fn).toMatch(/flex:\s*0 1 auto/);
    expect(decls(css, '.vd-filename')).toMatch(/text-overflow:\s*ellipsis/);
    expect(decls(css, '.vd-filename')).toMatch(/white-space:\s*nowrap/);
    expect(decls(phone, '.vd-toolbar .vd-btn')).toMatch(/white-space:\s*nowrap/);
    // short labels drawn by CSS; the real text stays (accessible name, tests)
    expect(decls(phone, '#vd-view-source::before')).toMatch(/content:\s*"Source"/);
    expect(decls(phone, '#vd-view-source[aria-pressed="true"]::before')).toMatch(/content:\s*"Rendered"/);
    expect(decls(phone, '#vd-warn::before')).toMatch(/attr\(data-count\)/);
    expect(decls(phone, '#vd-settings > summary::before')).toMatch(/content:/);
    // the phone block comes after the base rules, so it wins
    expect(css.indexOf('@media (max-width: 640px) {\n  .vd-toolbar')).toBeGreaterThan(css.indexOf('.vd-settings > summary::after'));
  });
  it('the toolbar never wraps on phones (the old wrap rule is overridden)', () => {
    expect(decls(css, '.vd-toolbar')).toMatch(/flex-wrap:\s*wrap/); // wide screens may wrap
    expect(decls(mediaBlocks(css, '(max-width: 640px)'), '.vd-toolbar')).not.toMatch(/flex-wrap:\s*wrap/);
  });
});
