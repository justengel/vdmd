// Runs inside sandbox.html, the extension's sandboxed page (opaque origin; its
// CSP, set in manifest.json, allows no network). A local extension's code
// arrives once with the render message and is run here, before the frame
// bootstrap (sandbox-boot.js, the same FRAME_BOOT as srcdoc frames) renders it.
(() => {
  'use strict';
  let loaded = false;
  window.addEventListener('message', (e) => {
    if (loaded || e.source !== parent || !e.data || e.data.type !== 'vdocmd-ext-render' || typeof e.data.code !== 'string') return;
    loaded = true;
    try { (0, eval)(e.data.code); } catch { /* the bootstrap reports "did not load" */ }
  });
})();
