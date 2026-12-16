// Toolbar button: open the extension's viewer page (file picker, drag and drop).
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('viewer.html') });
});

// Theme files next to a local .vdocmd: a file:// page cannot fetch neighbouring
// files itself, but the extension can when "Allow access to file URLs" is on.
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg && msg.type === 'vdocmd-render' && sender.tab) {
    // Inject the bundled viewer as extension scripts. Adding <script> tags to the
    // page would fail on raw.githubusercontent.com, whose CSP sandboxes the page.
    const target = { tabId: sender.tab.id, frameIds: [sender.frameId || 0] };
    chrome.scripting.executeScript({ target, files: ['mermaid.js', 'viewer.js'] })
      .then(() => reply(true), (e) => { console.warn('vdocmd viewer:', e); reply(false); });
    return true;
  }
  if (msg && msg.type === 'vdocmd-load-ext' && sender.tab && typeof msg.file === 'string' && /^ext\/vdocmd-ext-[a-z0-9-]+\.js$/.test(msg.file)) {
    // a built-in extension packaged in this extension, run in the same isolated world as the viewer
    const target = { tabId: sender.tab.id, frameIds: [sender.frameId || 0] };
    chrome.scripting.executeScript({ target, files: [msg.file] }).then(() => reply(true), () => reply(false));
    return true;
  }
  if (!msg || msg.type !== 'vdocmd-fetch-theme' || typeof msg.url !== 'string') return false;
  let u;
  try { u = new URL(msg.url); } catch { reply(null); return false; }
  const ok = u.protocol === 'file:' || (u.protocol === 'https:' && /^(raw\.githubusercontent\.com|gist\.githubusercontent\.com)$/.test(u.hostname));
  if (!ok || !/\.json$/i.test(u.pathname)) { reply(null); return false; }
  fetch(u.href).then((r) => (r.ok ? r.text() : null)).then((t) => reply(t), () => reply(null));
  return true;
});
