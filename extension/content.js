// vdocmd viewer content script.
// On a page whose URL ends in .vdocmd and that the browser shows as plain text,
// it swaps in the bundled viewer (viewer.css, viewer.js, mermaid.js from this
// extension; nothing is loaded from the network) with the page text as the
// document. A small "Raw text" button switches back to the plain text.
(() => {
  'use strict';
  const url = location.href.split(/[?#]/)[0];
  if (!/\.vdocmd$/i.test(decodeURIComponent(url))) return;
  if (document.contentType !== 'text/plain') return;
  const pre = document.body && document.body.querySelector('pre');
  const raw = pre ? pre.textContent : (document.body ? document.body.textContent : '');
  const name = decodeURIComponent(url.split('/').pop() || 'document.vdocmd');

  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = chrome.runtime.getURL('viewer.css');

  // Build the viewer page in place. Scripts are added as extension files, which
  // the page's own CSP (raw.githubusercontent.com sends "sandbox") does not block
  // for content scripts; they run in this isolated world.
  const doc = document;
  const html = doc.documentElement;
  for (const a of Array.from(html.attributes)) html.removeAttribute(a.name);
  const open = /<html([^>]*)>/i.exec(globalThis.VDOCMD_HTML_OPEN || '');
  if (open) {
    for (const m of open[1].matchAll(/([\w-]+)="([^"]*)"/g)) html.setAttribute(m[1], m[2]);
  }
  const head = doc.head || html.appendChild(doc.createElement('head'));
  head.textContent = '';
  const meta = doc.createElement('meta');
  meta.setAttribute('charset', 'utf-8');
  head.appendChild(meta);
  const gen = doc.createElement('meta');
  gen.setAttribute('name', 'generator');
  gen.setAttribute('content', 'vdocmd ' + (globalThis.VDOCMD_VERSION || ''));
  head.appendChild(gen);
  const title = doc.createElement('title');
  title.textContent = name;
  head.appendChild(title);
  head.appendChild(css);
  // the built-in extensions packaged in this extension (vd-chart, ...)
  if (globalThis.VDOCMD_EXT_REGISTRY) {
    const reg = doc.createElement('script');
    reg.type = 'application/json';
    reg.id = 'vdocmd-extensions';
    reg.textContent = globalThis.VDOCMD_EXT_REGISTRY;
    head.appendChild(reg);
  }

  const source = doc.createElement('script');
  source.type = 'text/vdocmd';
  source.id = 'vdocmd-src';
  source.setAttribute('data-name', name);
  source.textContent = '\n' + raw.replace(/^\uFEFF/, '');

  doc.body.textContent = '';
  const holder = doc.createElement('div');
  holder.innerHTML = globalThis.VDOCMD_VIEWER_BODY || '';
  while (holder.firstChild) doc.body.appendChild(holder.firstChild);
  doc.body.appendChild(source);

  // Raw text view toggle.
  const toggle = doc.createElement('button');
  toggle.type = 'button';
  toggle.id = 'vdocmd-ext-toggle';
  toggle.textContent = 'Raw text';
  toggle.title = 'Show the plain text of this .vdocmd file (vdocmd viewer extension)';
  toggle.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647;padding:6px 10px;border:1px solid #8888;border-radius:6px;background:#fff;color:#222;font:13px system-ui,sans-serif;cursor:pointer;box-shadow:0 1px 4px #0003';
  const rawBox = doc.createElement('pre');
  rawBox.id = 'vdocmd-ext-raw';
  rawBox.textContent = raw;
  rawBox.style.cssText = 'display:none;margin:0;padding:16px;white-space:pre-wrap;word-wrap:break-word;font:13px ui-monospace,Consolas,monospace';
  let showingRaw = false;
  toggle.addEventListener('click', () => {
    showingRaw = !showingRaw;
    rawBox.style.display = showingRaw ? 'block' : 'none';
    for (const el of Array.from(doc.body.children)) {
      if (el !== toggle && el !== rawBox && el.tagName !== 'SCRIPT') el.style.display = showingRaw ? 'none' : '';
    }
    toggle.textContent = showingRaw ? 'Rendered' : 'Raw text';
  });

  // Theme files named by the document, fetched from next to it when the
  // browser allows (http(s) always; file:// only if the browser lets this
  // page read neighbouring files).
  async function embedThemes() {
    const refs = new Set();
    const lines = raw.split(/\r?\n/);
    if (lines[0] && lines[0].trim() === '---') {
      for (let i = 1; i < lines.length; i++) {
        if (/^(\.\.\.|---)\s*$/.test(lines[i])) break;
        const m = /^theme:\s*(.+?)\s*$/.exec(lines[i]);
        if (m) refs.add(m[1].replace(/^["']|["']$/g, ''));
      }
    }
    for (const m of raw.matchAll(/^\s*:{3,}.*?\btheme\s*=\s*("[^"]*"|'[^']*'|[^\s}]+)/gm)) refs.add(m[1].replace(/^["']|["']$/g, ''));
    for (const ref of refs) {
      if (!/^(\.\/)?[\w./-]+$/.test(ref) || ref.includes('..')) continue;
      const rel = (ref.startsWith('./') ? ref : './' + ref) + (/\.json$/i.test(ref) ? '' : '.theme.json');
      try {
        let text = null;
        // through the extension, because a file:// page and a sandboxed raw page cannot fetch
        text = await chrome.runtime.sendMessage({ type: 'vdocmd-fetch-theme', url: new URL(rel, location.href).href });
        if (!text) continue;
        JSON.parse(text);
        const tag = doc.createElement('script');
        tag.type = 'application/json';
        tag.setAttribute('data-vd-theme-ref', ref);
        tag.textContent = text;
        doc.body.insertBefore(tag, source);
      } catch { /* theme stays missing; the viewer reports it */ }
    }
  }

  (async () => {
    await embedThemes();
    if (globalThis.VDOCMD_HOST) await globalThis.VDOCMD_HOST.ready;
    await chrome.runtime.sendMessage({ type: 'vdocmd-render' });
    doc.body.appendChild(rawBox);
    doc.body.appendChild(toggle);
  })().catch((e) => console.warn('vdocmd viewer extension:', e));
})();
