// Options page: add, turn on/off and remove local extensions (stored in
// chrome.storage.local with their SHA-256). One name means one syntax: a
// package whose name is already installed is refused unless you choose to
// replace it, and built-in names (vd-...) are never accepted.
(() => {
  'use strict';
  const FORMAT = 'vdocmd-extension-package/1';
  const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)+$/;
  const $ = (id) => document.getElementById(id);
  const msg = (t, err) => { $('msg').textContent = t; $('msg').className = err ? 'err' : ''; };
  async function sha256(text) {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    let s = '';
    for (const b of new Uint8Array(d)) s += String.fromCharCode(b);
    return 'sha256-' + btoa(s);
  }
  const get = async () => (await chrome.storage.local.get('localExtensions')).localExtensions || [];
  const put = (list) => chrome.storage.local.set({ localExtensions: list });
  async function draw() {
    const list = await get();
    const ul = $('list');
    ul.textContent = '';
    if (!list.length) { const li = document.createElement('li'); li.className = 'muted'; li.textContent = 'No local extensions yet.'; ul.appendChild(li); }
    list.forEach((e, i) => {
      const li = document.createElement('li');
      const on = document.createElement('input');
      on.type = 'checkbox';
      on.checked = e.enabled !== false;
      on.addEventListener('change', async () => { const l = await get(); l[i].enabled = on.checked; await put(l); });
      const label = document.createElement('label');
      label.append(on, ' ' + e.manifest.name + ' ' + e.manifest.version);
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.textContent = 'Remove';
      rm.addEventListener('click', async () => { const l = await get(); l.splice(i, 1); await put(l); draw(); });
      li.append(label, rm);
      ul.appendChild(li);
    });
    $('raw').checked = (await chrome.storage.local.get('localOnRaw')).localOnRaw === true;
  }
  $('raw').addEventListener('change', () => chrome.storage.local.set({ localOnRaw: $('raw').checked }));
  $('pick').addEventListener('change', async () => {
    const f = $('pick').files[0];
    $('pick').value = '';
    if (!f) return;
    try {
      const pkg = JSON.parse(await f.text());
      const m = pkg && pkg.manifest;
      if (!pkg || pkg.format !== FORMAT || !m || typeof m !== 'object') throw new Error('not a vdocmd extension package');
      if (!NAME.test(String(m.name)) || /^vd-/.test(m.name)) throw new Error('the name must be hyphenated and may not start with vd- (built-in names)');
      if (typeof pkg.code !== 'string' || !pkg.code) throw new Error('the package has no code');
      if (typeof pkg.css === 'string' && /@import|url\s*\(|expression\s*\(|behavior\s*:|-moz-binding/i.test(pkg.css)) throw new Error('extension CSS may not load anything');
      const list = await get();
      const at = list.findIndex((e) => e.manifest.name === m.name);
      if (at >= 0 && !confirm(m.name + ' is already installed. Replace it with this file? (One name means one syntax: give a different extension its own name.)')) { msg(m.name + ' was not changed.'); return; }
      const entry = { manifest: { ...m, isolation: 'frame' }, code: pkg.code, css: typeof pkg.css === 'string' ? pkg.css : '', hash: await sha256(pkg.code), enabled: true };
      if (at >= 0) list[at] = entry; else list.push(entry);
      await put(list);
      msg('Added ' + m.name + ' ' + m.version + '. The viewer checks it again before each use.');
      draw();
    } catch (e) {
      msg('Could not add ' + f.name + ': ' + e.message, true);
    }
  });
  draw();
})();
