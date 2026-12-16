// vdocmd viewer extension: the bridge between the viewer and this extension
// (globalThis.VDOCMD_HOST). The viewer only uses it when chrome.runtime.id exists,
// i.e. inside this extension's isolated world or its own pages.
//  - loadFile: runs one of the built-in extension files packaged here (ext/*.js)
//  - localExtensions: the person's own extensions, added in the options page,
//    each checked against its recorded SHA-256 (a changed one shows W606)
//  - frameUrl: the sandboxed page local extensions run in (no network)
//  - localOptIn: local extensions run on files from disk and on this
//    extension's own viewer page; on raw GitHub pages only if turned on in the
//    options page (proposal section 8: off until the person opts in)
(() => {
  'use strict';
  if (!globalThis.chrome || !chrome.runtime || !chrome.runtime.id) return;
  const ownPage = location.protocol === 'chrome-extension:' || location.protocol === 'moz-extension:';
  const FILE = /^ext\/vdocmd-ext-[a-z0-9-]+\.js$/;
  const loaded = new Map();
  function loadFile(file) {
    if (!FILE.test(String(file))) return Promise.reject(new Error('not a packaged extension file'));
    if (!loaded.has(file)) {
      loaded.set(file, ownPage
        ? new Promise((ok, fail) => {
          const s = document.createElement('script');
          s.src = chrome.runtime.getURL(file);
          s.onload = () => ok();
          s.onerror = () => fail(new Error('extension file did not load'));
          document.head.appendChild(s);
        })
        : chrome.runtime.sendMessage({ type: 'vdocmd-load-ext', file }).then((ok) => { if (!ok) throw new Error('extension file did not load'); }));
    }
    return loaded.get(file);
  }
  async function sha256(text) {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    let s = '';
    for (const b of new Uint8Array(d)) s += String.fromCharCode(b);
    return 'sha256-' + btoa(s);
  }
  const host = { loadFile, frameUrl: chrome.runtime.getURL('sandbox.html'), localExtensions: [], localOptIn: ownPage || location.protocol === 'file:' };
  host.ready = chrome.storage.local.get(['localExtensions', 'localOnRaw']).then(async (st) => {
    if (st.localOnRaw === true) host.localOptIn = true;
    const out = [];
    for (const e of Array.isArray(st.localExtensions) ? st.localExtensions : []) {
      if (!e || e.enabled === false || typeof e.code !== 'string') continue;
      const changed = (await sha256(e.code)) !== e.hash;
      out.push({ manifest: e.manifest, css: e.css || '', hash: e.hash, code: changed ? null : e.code, changed });
    }
    host.localExtensions = out;
  }).catch(() => {});
  Object.defineProperty(globalThis, 'VDOCMD_HOST', { value: host, writable: false, configurable: false });
})();
