// Auto-hiding viewer toolbar: the sticky header slides away (transform only,
// so nothing below it moves) when the reader scrolls down and comes back on a
// slight scroll up. It always shows near the top of the page, while one of
// its panels (Settings, the lint list, a dialog) is open, and while keyboard
// focus is inside it (:focus-visible, so a mouse click on a button does not
// keep the bar pinned).

export const TOOLBAR_TOP = 48; // px from the top where the bar always shows
export const TOOLBAR_THRESHOLD = 8; // px of travel in one direction before it toggles

// Pure decision step. prev = { hidden, anchor } (anchor: the scroll position
// the current direction started from); returns the next { hidden, anchor }.
export function toolbarStep(prev, y, pinned, { top = TOOLBAR_TOP, threshold = TOOLBAR_THRESHOLD } = {}) {
  const p = prev || { hidden: false, anchor: 0 };
  const sy = Math.max(0, Number(y) || 0);
  if (pinned || sy < top) return { hidden: false, anchor: sy };
  let { hidden, anchor } = p;
  // the anchor follows the travel that keeps the current state, so a
  // reversal is always measured from the turning point
  if (hidden ? sy > anchor : sy < anchor) anchor = sy;
  if (!hidden && sy - anchor > threshold) return { hidden: true, anchor: sy };
  if (hidden && anchor - sy > threshold) return { hidden: false, anchor: sy };
  return { hidden, anchor };
}

// A panel or popover of the toolbar is open, or keyboard focus is inside it.
export function toolbarPinned(doc, bar) {
  if (!bar) return false;
  const settings = doc.getElementById('vd-settings');
  if (settings && settings.open) return true;
  const lint = doc.getElementById('vd-lint');
  if (lint && !lint.hidden) return true;
  if (doc.querySelector('dialog[open]')) return true;
  const a = doc.activeElement;
  if (!a || a === doc.body || !bar.contains(a)) return false;
  try {
    return a.matches(':focus-visible');
  } catch {
    return true; // no :focus-visible support: any focus inside counts
  }
}

// Wires the toolbar up; returns { update } so callers that open or close a
// panel can re-check at once.
export function initAutoHideToolbar(win = window) {
  const doc = win.document;
  const bar = doc.querySelector('.vd-toolbar');
  if (!bar) return { update() {} };
  let st = { hidden: false, anchor: win.scrollY || 0 };
  const update = () => {
    st = toolbarStep(st, win.scrollY || doc.documentElement.scrollTop || 0, toolbarPinned(doc, bar));
    bar.classList.toggle('is-hidden', st.hidden);
  };
  win.addEventListener('scroll', update, { passive: true });
  bar.addEventListener('focusin', update);
  bar.addEventListener('focusout', () => win.setTimeout(update, 0));
  const settings = doc.getElementById('vd-settings');
  if (settings) settings.addEventListener('toggle', update);
  // the lint panel and dialogs open and close through the hidden / open attributes
  if (win.MutationObserver) {
    const mo = new win.MutationObserver(update);
    const lint = doc.getElementById('vd-lint');
    if (lint) mo.observe(lint, { attributes: true, attributeFilter: ['hidden'] });
    for (const d of doc.querySelectorAll('dialog')) mo.observe(d, { attributes: true, attributeFilter: ['open'] });
  }
  update();
  return { update };
}
