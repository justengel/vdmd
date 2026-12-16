// Extension viewer page: if opened as viewer.html?file=<url>, load that file
// (a file:// URL works when "Allow access to file URLs" is on; http(s) URLs
// must be raw.githubusercontent.com or gist.githubusercontent.com).
(() => {
  const file = new URLSearchParams(location.search).get('file');
  if (!file) return;
  let u;
  try { u = new URL(file); } catch { return; }
  const ok = u.protocol === 'file:' || (u.protocol === 'https:' && /^(raw\.githubusercontent\.com|gist\.githubusercontent\.com)$/.test(u.hostname));
  const message = (text) => {
    const box = document.getElementById('vd-message');
    if (box) { box.textContent = text; box.hidden = false; }
  };
  if (!ok) { message('This page only opens file:// URLs and raw GitHub URLs.'); return; }
  fetch(u.href).then(async (res) => {
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    const name = decodeURIComponent(u.pathname.split('/').pop() || 'document.vdocmd');
    const dt = new DataTransfer();
    dt.items.add(new File([text], name, { type: 'text/plain' }));
    // theme files named by the document, from the same folder
    const refs = new Set();
    const lines = text.split(/\r?\n/);
    if (lines[0] && lines[0].trim() === '---') {
      for (let i = 1; i < lines.length; i++) {
        if (/^(\.\.\.|---)\s*$/.test(lines[i])) break;
        const m = /^theme:\s*(.+?)\s*$/.exec(lines[i]);
        if (m) refs.add(m[1].replace(/^["']|["']$/g, ''));
      }
    }
    for (const m of text.matchAll(/^\s*:{3,}.*?\btheme\s*=\s*("[^"]*"|'[^']*'|[^\s}]+)/gm)) refs.add(m[1].replace(/^["']|["']$/g, ''));
    for (const ref of refs) {
      if (!/^(\.\/)?[\w./-]+$/.test(ref) || ref.includes('..')) continue;
      const file = (ref.startsWith('./') ? ref.slice(2) : ref) + (/\.json$/i.test(ref) ? '' : '.theme.json');
      try {
        const tr = await fetch(new URL(file, u.href).href);
        if (!tr.ok) continue;
        const json = await tr.text();
        JSON.parse(json);
        dt.items.add(new File([json], file.split('/').pop(), { type: 'application/json' }));
      } catch { /* theme stays missing */ }
    }
    if (globalThis.VDOCMD_HOST) await globalThis.VDOCMD_HOST.ready;
    const input = document.getElementById('vd-file');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }).catch((e) => {
    message('Could not read ' + file + ' (' + e.message + '). If it is a file on your disk, turn on "Allow access to file URLs" for this extension, or drop the file onto this page.');
  });
})();
