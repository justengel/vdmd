// vdoc Markdown editor (hosted /edit/): a text pane on the left and the viewer
// itself as a live preview on the right. Bundled with viewer/main.js by
// viewer/editor-entry.js into the editor page (viewer/edit.html). Everything
// stays in the browser: text is rendered by showDocument (html:false +
// DOMPurify, like any opened file), files are read and written locally and the
// draft is kept in localStorage. Nothing is uploaded.

import { showDocument, showGuide, helpRequested } from './main.js';
import { SITE_URL, GUIDE_URL } from '../src/site.js';

export const LS_DRAFT = 'vdocmd:editor-draft';
export const LS_NAME = 'vdocmd:editor-name';
export const LS_SPLIT = 'vdocmd:editor-split';
export const DEBOUNCE_MS = 250; // auto-render this long after the last input
export const LARGE_BYTES = 50 * 1024; // above this (UTF-8), Auto turns off
export const SLOW_MS = 120; // a render slower than this turns Auto off
const SAVE_DRAFT_MS = 300;
const DOC_RE = /\.(vdocmd|md|markdown|txt)$/i;
const DEFAULT_NAME = 'document.vdocmd';
const PICKER_TYPES = [{ description: 'vdoc Markdown', accept: { 'text/markdown': ['.vdocmd', '.md', '.markdown'], 'text/plain': ['.txt'] } }];

export const STARTER = `<!-- vdocmd: ${GUIDE_URL} -->
# Launch plan

Type on the left; the preview on the right updates as you go. Everything stays in this browser.

::: callout tip
### Try it

Change a badge color below, or add a row to the chart table.
:::

::: tabs
+++ Board

::: board
### To do
- Write release notes
- Record the demo

### In progress
- Editor page

### Done
- Viewer
- CLI
:::

+++ Notes

Plain Markdown works too: **bold**, *italic*, \`code\` and [links](${SITE_URL}).
:::

## Status

| Area | Owner | Status |
|---|---|---|
| Viewer | Ana | [Done]{.badge .green} |
| Editor | Ben | [In progress]{.badge .blue} |
| Docs | Cy | [Blocked]{.badge .red} |

::: vd-chart kind=bar x=Week y=Visits
### Visits per week

| Week | Visits |
|---|---|
| W1 | 120 |
| W2 | 180 |
| W3 | 260 |
| W4 | 310 |
:::
`;

// UTF-8 size without encoding when the length already decides it.
export function utf8Bytes(text) {
  const s = String(text);
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) { n += 4; i++; } else n += 3;
  }
  return n;
}
export function isLarge(text) {
  const len = String(text).length;
  if (len > LARGE_BYTES) return true; // at least one byte per character
  if (len * 3 <= LARGE_BYTES) return false; // at most three bytes per UTF-16 unit
  return utf8Bytes(text) > LARGE_BYTES;
}

// Tab / Shift+Tab. A caret without selection inserts two spaces (Tab) or
// outdents its line (Shift+Tab); a selection indents or outdents every line it
// touches. Returns the replaced range and the new selection.
export function indentEdit(value, start, end, outdent) {
  if (start === end && !outdent) return { from: start, to: end, text: '  ', start: start + 2, end: start + 2 };
  const from = value.lastIndexOf('\n', start - 1) + 1;
  // a selection that ends at the start of a line does not touch that line
  const last = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const nl = value.indexOf('\n', last);
  const to = nl === -1 ? value.length : nl;
  const lines = value.slice(from, to).split('\n');
  let removed = 0;
  let firstRemoved = 0;
  const out = lines.map((line, i) => {
    if (!outdent) return '  ' + line;
    const n = line.startsWith('  ') ? 2 : /^[ \t]/.test(line) ? 1 : 0;
    if (i === 0) firstRemoved = n;
    removed += n;
    return line.slice(n);
  });
  const text = out.join('\n');
  if (!outdent) return { from, to, text, start: start + 2, end: end + 2 * lines.length };
  const ns = Math.max(from, start - firstRemoved);
  return { from, to, text, start: ns, end: Math.max(ns, end - removed) };
}

export function clampSplit(pct) {
  const n = Number(pct);
  return Math.min(80, Math.max(20, Number.isFinite(n) ? n : 50));
}

export function initEditor({ win = window } = {}) {
  const doc = win.document;
  if (!doc.body || !doc.body.hasAttribute('data-vd-editor')) return null;
  const $ = (id) => doc.getElementById(id);
  const ta = $('vd-editor');
  const autoBox = $('vd-ed-auto');
  const renderBtn = $('vd-ed-render');
  const dirtyEl = $('vd-ed-dirty');
  const statusEl = $('vd-ed-status');
  const fileInput = $('vd-ed-file');
  const modeBtn = $('vd-ed-mode');
  const split = $('vd-ed-split');
  const divider = $('vd-ed-divider');
  if (!ta) return null;

  const lsGet = (k) => { try { return win.localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => {
    try {
      if (v === null) win.localStorage.removeItem(k);
      else win.localStorage.setItem(k, v);
      return true;
    } catch { return false; }
  };

  const st = {
    name: lsGet(LS_NAME) || '',
    handle: null,
    rendered: null, // text shown in the preview
    timer: null,
    draftTimer: null,
    forcedManual: false, // Auto was turned off by size or speed, not by the person
    userAuto: false, // the person turned Auto back on for this file: leave it on
  };

  const setStatus = (text) => { statusEl.textContent = text || ''; statusEl.title = text || ''; };
  const isAuto = () => autoBox.checked;
  const isDirty = () => ta.value !== st.rendered;
  function updateDirty() {
    const d = isDirty();
    dirtyEl.hidden = !d;
    renderBtn.classList.toggle('vd-ed-pending', d && !isAuto());
  }
  function setAuto(on, note = '') {
    autoBox.checked = on;
    st.forcedManual = !on && !!note;
    if (!on) clearTimeout(st.timer);
    setStatus(note);
    updateDirty();
  }
  function showName() {
    const fn = $('vd-filename');
    if (fn) fn.textContent = st.name;
  }

  function saveDraftNow() {
    clearTimeout(st.draftTimer);
    st.draftTimer = null;
    lsSet(LS_DRAFT, ta.value);
    lsSet(LS_NAME, st.name || null);
  }
  function saveDraftSoon() {
    clearTimeout(st.draftTimer);
    st.draftTimer = win.setTimeout(saveDraftNow, SAVE_DRAFT_MS);
  }

  // Render the text now; measure the synchronous part of showDocument.
  function render() {
    clearTimeout(st.timer);
    st.timer = null;
    const text = ta.value;
    const t0 = win.performance.now();
    st.rendered = text;
    try {
      showDocument(text, st.name, 'editor');
    } catch (e) {
      setStatus('Render failed: ' + (e && e.message ? e.message : String(e)));
    }
    const ms = win.performance.now() - t0;
    if (ms > SLOW_MS && isAuto() && !st.userAuto) setAuto(false, `Slow file: manual Render (${Math.round(ms)} ms)`);
    updateDirty();
    return ms;
  }

  // Large text: Auto off with a note (unless the person turned it back on).
  function checkSize() {
    if (st.userAuto || !isAuto() || !isLarge(ta.value)) return false;
    setAuto(false, `Large file (${Math.round(utf8Bytes(ta.value) / 1024)} KB): manual Render`);
    return true;
  }

  function onInput() {
    saveDraftSoon();
    checkSize();
    updateDirty();
    if (!isAuto()) return;
    clearTimeout(st.timer);
    st.timer = win.setTimeout(render, DEBOUNCE_MS);
  }

  // Put new text in the editor (opened file, dropped file, viewer document).
  function loadText(text, name, handle = null) {
    ta.value = String(text);
    st.name = name || '';
    st.handle = handle;
    st.userAuto = false;
    showName();
    try { ta.setSelectionRange(0, 0); } catch { /* not focusable yet */ }
    ta.scrollTop = 0;
    saveDraftNow();
    if (st.forcedManual && !isLarge(ta.value)) setAuto(true);
    else if (!checkSize()) setStatus('');
    render();
  }

  async function loadFile(file, handle = null) {
    if (!file) return;
    if (!DOC_RE.test(file.name || '')) {
      setStatus(`“${file.name}” is not a .vdocmd or .md file`);
      return;
    }
    try {
      loadText(await file.text(), file.name, handle);
    } catch {
      setStatus(`Could not read “${file.name}”`);
    }
  }

  async function openFile() {
    if (typeof win.showOpenFilePicker === 'function') {
      let handle;
      try {
        [handle] = await win.showOpenFilePicker({ types: PICKER_TYPES, multiple: false });
      } catch (e) {
        if (!e || e.name !== 'AbortError') fileInput.click();
        return;
      }
      if (!handle) return;
      try {
        await loadFile(await handle.getFile(), handle);
      } catch {
        setStatus('Could not read the file');
      }
      return;
    }
    fileInput.click();
  }

  function download(text, name) {
    const url = win.URL.createObjectURL(new win.Blob([text], { type: 'text/markdown;charset=utf-8' }));
    const a = doc.createElement('a');
    a.href = url;
    a.download = name;
    a.hidden = true;
    doc.body.append(a);
    a.click();
    a.remove();
    win.setTimeout(() => win.URL.revokeObjectURL(url), 2000);
  }

  async function save() {
    const text = ta.value;
    saveDraftNow();
    try {
      let h = st.handle;
      if (h && typeof h.createWritable === 'function') {
        const opts = { mode: 'readwrite' };
        if (typeof h.queryPermission === 'function' && (await h.queryPermission(opts)) !== 'granted') {
          if (typeof h.requestPermission !== 'function' || (await h.requestPermission(opts)) !== 'granted') {
            setStatus('Not saved: permission to write the file was not given');
            return;
          }
        }
      } else if (typeof win.showSaveFilePicker === 'function') {
        h = await win.showSaveFilePicker({ suggestedName: st.name || DEFAULT_NAME, types: PICKER_TYPES });
      } else {
        download(text, st.name || DEFAULT_NAME);
        setStatus('Downloaded ' + (st.name || DEFAULT_NAME));
        return;
      }
      const w = await h.createWritable();
      await w.write(text);
      await w.close();
      st.handle = h;
      if (h.name && h.name !== st.name) {
        st.name = h.name;
        showName();
        saveDraftNow();
      }
      setStatus('Saved ' + (st.name || DEFAULT_NAME));
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      setStatus('Not saved: ' + (e && e.message ? e.message : 'the file could not be written'));
    }
  }

  // ---- keys --------------------------------------------------------------
  ta.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const r = indentEdit(ta.value, ta.selectionStart, ta.selectionEnd, e.shiftKey);
    ta.setSelectionRange(r.from, r.to);
    // insertText keeps the browser's undo history; setRangeText where it is missing
    let done = false;
    try { done = typeof doc.execCommand === 'function' && doc.execCommand('insertText', false, r.text) && ta.value.slice(r.from, r.from + r.text.length) === r.text; } catch { done = false; }
    if (!done) {
      ta.setRangeText(r.text, r.from, r.to, 'end');
      ta.dispatchEvent(new win.Event('input', { bubbles: true }));
    }
    ta.setSelectionRange(r.start, r.end);
  });
  ta.addEventListener('input', onInput);
  doc.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      render();
    } else if (e.key === 's' || e.key === 'S') {
      e.preventDefault();
      save();
    }
  });
  win.addEventListener('pagehide', () => { if (st.draftTimer) saveDraftNow(); });

  // ---- toolbar -----------------------------------------------------------
  autoBox.addEventListener('change', () => {
    if (autoBox.checked) {
      st.userAuto = st.forcedManual;
      st.forcedManual = false;
      setStatus('');
      if (isDirty()) render();
    } else {
      st.forcedManual = false;
      st.userAuto = false;
      clearTimeout(st.timer);
      setStatus('');
    }
    updateDirty();
  });
  renderBtn.addEventListener('click', () => render());
  $('vd-open').addEventListener('click', openFile);
  fileInput.addEventListener('change', () => {
    const f = fileInput.files && fileInput.files[0];
    loadFile(f, null);
    try { fileInput.value = ''; } catch { /* read-only */ }
  });
  $('vd-ed-save').addEventListener('click', save);

  // Light / Dark: drives the viewer's own Appearance radios.
  const scheme = () => (doc.documentElement.getAttribute('data-vd-scheme') === 'dark' ? 'dark' : 'light');
  const syncMode = () => {
    const dark = scheme() === 'dark';
    modeBtn.textContent = dark ? 'Light' : 'Dark';
    modeBtn.setAttribute('aria-label', dark ? 'Switch to light appearance' : 'Switch to dark appearance');
  };
  modeBtn.addEventListener('click', () => {
    const want = scheme() === 'dark' ? 'light' : 'dark';
    const radio = doc.querySelector(`#vd-mode input[value="${want}"]`);
    if (!radio) return;
    radio.checked = true;
    radio.dispatchEvent(new win.Event('change', { bubbles: true }));
    syncMode();
  });
  if (win.MutationObserver) new win.MutationObserver(syncMode).observe(doc.documentElement, { attributes: true, attributeFilter: ['data-vd-scheme'] });
  syncMode();

  // Edit / Preview on phones
  const paneBtns = Array.from(doc.querySelectorAll('.vd-ed-panes [data-vd-pane]'));
  const setPane = (p) => {
    doc.body.setAttribute('data-vd-pane', p);
    for (const b of paneBtns) b.setAttribute('aria-pressed', String(b.getAttribute('data-vd-pane') === p));
    if (p === 'preview' && isDirty()) render();
  };
  for (const b of paneBtns) b.addEventListener('click', () => setPane(b.getAttribute('data-vd-pane')));

  // ---- divider -----------------------------------------------------------
  let splitPct = 50;
  function setSplit(pct, persist) {
    splitPct = clampSplit(pct);
    split.style.setProperty('--vd-ed-split', splitPct + '%');
    divider.setAttribute('aria-valuenow', String(Math.round(splitPct)));
    if (persist) lsSet(LS_SPLIT, splitPct === 50 ? null : String(Math.round(splitPct * 10) / 10));
  }
  setSplit(lsGet(LS_SPLIT) ?? 50, false);
  divider.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const rect = split.getBoundingClientRect();
    if (!rect.width) return;
    try { divider.setPointerCapture(e.pointerId); } catch { /* old browsers */ }
    divider.classList.add('is-dragging');
    doc.body.classList.add('vd-ed-resizing');
    const move = (ev) => setSplit(((ev.clientX - rect.left) / rect.width) * 100, false);
    const up = () => {
      divider.removeEventListener('pointermove', move);
      divider.removeEventListener('pointerup', up);
      divider.removeEventListener('pointercancel', up);
      divider.classList.remove('is-dragging');
      doc.body.classList.remove('vd-ed-resizing');
      setSplit(splitPct, true);
    };
    divider.addEventListener('pointermove', move);
    divider.addEventListener('pointerup', up);
    divider.addEventListener('pointercancel', up);
  });
  divider.addEventListener('dblclick', () => setSplit(50, true));
  divider.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 10 : 2;
    const to = { ArrowLeft: splitPct - step, ArrowRight: splitPct + step, Home: 20, End: 80 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setSplit(to, true);
  });

  // ---- drop a file anywhere ----------------------------------------------
  let depth = 0;
  const hasFiles = (e) => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));
  win.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth++;
    doc.body.classList.add('vd-dragging');
  });
  win.addEventListener('dragleave', () => {
    if (--depth <= 0) {
      depth = 0;
      doc.body.classList.remove('vd-dragging');
    }
  });
  win.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  win.addEventListener('drop', async (e) => {
    depth = 0;
    doc.body.classList.remove('vd-dragging');
    const dt = e.dataTransfer;
    if (!dt || !dt.files || !dt.files.length) return; // dropped text goes into the textarea as usual
    e.preventDefault();
    const files = Array.from(dt.files);
    const i = files.findIndex((f) => DOC_RE.test(f.name));
    if (i < 0) {
      setStatus(`“${files[0].name}” is not a .vdocmd or .md file`);
      return;
    }
    // keep a writable handle when the browser offers one (must be asked for synchronously)
    const item = dt.items && dt.items[i];
    const pending = item && typeof item.getAsFileSystemHandle === 'function' ? item.getAsFileSystemHandle().catch(() => null) : null;
    const handle = pending ? await pending : null;
    await loadFile(files[i], handle && handle.kind === 'file' ? handle : null);
  });

  // ---- the viewer showed something by itself (Format guide, ?src=) ---------
  doc.addEventListener('vdocmd:shown', (e) => {
    const d = e.detail || {};
    if (d.origin === 'editor' || typeof d.src !== 'string' || d.src === st.rendered) return;
    ta.value = d.src;
    st.name = d.name || '';
    st.handle = null;
    st.rendered = d.src;
    showName();
    saveDraftNow();
    updateDirty();
  });

  // ---- first text --------------------------------------------------------
  const draft = lsGet(LS_DRAFT);
  ta.value = draft === null ? STARTER : draft;
  showName();
  const params = new URLSearchParams(win.location.search);
  if (helpRequested(win.location)) {
    st.rendered = null;
    showGuide();
  } else if (params.get('src') !== null) {
    // the viewer is fetching ?src=; its text replaces the draft when it arrives
    updateDirty();
  } else {
    checkSize();
    render();
  }
  return { render, loadText, save, setSplit, state: st };
}
