// Extension runtime for the viewer (V2 stage 1, SPEC §14).
//
// Code only ever comes from the page's own build: inert text the build inlined
// (single-file viewer) or a file in the viewer's own folder (hosted / split
// builds). Each script is allowed by its SHA-256 or exact URL in the page CSP.
// A document only names a block; it can't add, point to or upload code.
// Nothing here runs until a document actually contains the extension's block.
// The one other source is the person: on the hosted viewer, Settings > Install
// extension (with a warning to confirm) stores a package in this browser; it
// always runs in a sandboxed frame (see "extensions installed in Settings").

import createDOMPurify from 'dompurify';
import { createRegistry, validateManifest, UNSAFE_EXT_CSS, EXT_API, conflictMessage, checkPackage, PACKAGE_FORMAT } from '../src/extensions.js';
import { safeUrl } from '../src/render.js';
import { FRAME_CSS, USER_FRAME_FILE } from '../src/ext-frame.js';

export const RENDER_TIMEOUT_MS = 2000;
const LOAD_TIMEOUT_MS = 15000;
const MAX_FRAME_HEIGHT = 4000;
const ESC_MARK = '\ue000';
const unescapeEmbedded = (s) => String(s).replace(new RegExp('<' + ESC_MARK + '(/script|!--)', 'gi'), '<$1');
const SVG_NS = 'http://www.w3.org/2000/svg';
// tag text for the frame's srcdoc, spelled so the inlined viewer bundle never
// contains a literal script tag
const LT = String.fromCharCode(60);
const S_OPEN = LT + 'script';
const S_CLOSE = LT + '/script>';
const EVENTS = ['click', 'dblclick', 'input', 'change', 'keydown', 'keyup', 'pointerdown', 'pointerup', 'pointermove', 'pointerenter', 'pointerleave', 'mouseenter', 'mouseleave', 'focus', 'blur', 'wheel', 'scroll'];
const VARS = ['--vd-text', '--vd-muted', '--vd-bg', '--vd-surface', '--vd-surface-2', '--vd-border', '--vd-accent', '--vd-accent-soft', '--vd-on-accent', '--vd-success', '--vd-warning', '--vd-danger', '--vd-info', '--vd-neutral', '--vd-radius'];

// ---- page settings and registry --------------------------------------------

function headMeta(name) {
  const m = document.head && document.head.querySelector('meta[name="' + name + '"]');
  return m ? m.getAttribute('content') : null;
}

// allowLocalThemes / allowLocalExtensions (§8). Set by the operator's build
// in <head>; a document can't write tags, and the page is parsed before any
// document is shown. Local pages (file://) default to "on", hosted to "opt-in".
export function pageSettings() {
  const t = headMeta('vdocmd-local-themes');
  const x = headMeta('vdocmd-local-extensions');
  return {
    allowLocalThemes: t !== 'off',
    allowLocalExtensions: ['opt-in', 'off', 'on'].includes(x) ? x : window.location.protocol === 'file:' ? 'on' : 'opt-in',
  };
}

// The browser extension's bridge (host.js), present only in its own isolated
// world or extension pages: loads packaged built-in files, and supplies the
// person's local extensions (picked in its options page, hash-checked) and the
// URL of its sandboxed frame page. Ordinary pages never have chrome.runtime.id.
export function hostApi() {
  const h = globalThis.VDOCMD_HOST;
  try {
    if (!h || typeof h !== 'object' || !globalThis.chrome || !globalThis.chrome.runtime || !globalThis.chrome.runtime.id) return null;
  } catch {
    return null;
  }
  return h;
}

// Local extensions (stage 2, proposal `7). Launcher pages (file:) list them in
// <head> as #vdocmd-local-extensions with each code as inert text allowed by
// SHA-256 in the page CSP; the browser extension passes them through its
// bridge. Local extensions always run in frame mode.
function localEntries() {
  const out = [];
  const add = (e, codeId, code) => {
    if (!e || typeof e !== 'object') return;
    const v = validateManifest(e.manifest, { source: 'local' });
    if (!v.ok) return;
    if (typeof e.css === 'string' && UNSAFE_EXT_CSS.test(e.css)) return;
    if (!/^sha256-[A-Za-z0-9+/]{43}=$/.test(String(e.hash || ''))) return;
    out.push({ manifest: { ...v.manifest, isolation: 'frame' }, source: 'local', enabled: true, css: e.css || '', hash: e.hash, file: null, codeId, code: typeof code === 'string' ? code : null, changed: !!e.changed });
  };
  const el = document.getElementById('vdocmd-local-extensions');
  if (el && el.parentNode === document.head && el.type === 'application/json' && window.location.protocol === 'file:') {
    try {
      const list = JSON.parse(unescapeEmbedded(el.textContent));
      for (const e of Array.isArray(list) ? list : []) add(e, 'vdocmd-local-code-' + String(e && e.manifest && e.manifest.name), null);
    } catch { /* no local extensions */ }
  }
  const host = hostApi();
  if (host && Array.isArray(host.localExtensions)) for (const e of host.localExtensions) add(e, null, e && e.code);
  return out;
}

// ---- extensions installed in Settings (hosted viewer) -----------------------
// Decision settings-installed-extensions: on the hosted viewer the person may
// install an extension package (NAME.vdocmd-ext.json, made by vdocmd ext pack)
// in Settings > Install extension, after a warning that it runs code. That is
// the only way in: documents, links, URL parameters, dropped and opened files
// never add extension code. Installed packages are kept in this site's
// localStorage with their SHA-256, are checked again (checkPackage, then the
// hash before each use) and always run in frame mode, in the static frame page
// USER_FRAME_FILE (sandbox="allow-scripts", opaque origin, no network).
export const LS_INSTALLED = 'vdocmd:extensions';

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

// The frame page of a hosted build: same origin, inside the viewer's folder.
export function userFrameUrl(meta, loc = window.location) {
  if (!meta || meta.userFrame !== USER_FRAME_FILE || !/^https?:$/.test(loc.protocol)) return null;
  let u;
  let b;
  try {
    b = new URL(meta.base || loc.href, loc.href);
    u = new URL(USER_FRAME_FILE, b);
  } catch {
    return null;
  }
  return u.origin === loc.origin && b.origin === loc.origin && u.protocol === loc.protocol ? u : null;
}

// Install extension is offered on hosted pages that have the frame page,
// unless the operator turned local extensions off.
export function installSupported(reg = pageExtensions()) {
  return pageSettings().allowLocalExtensions !== 'off' && !hostApi() && !!userFrameUrl(reg.meta);
}

// The stored list (raw records); [] when there is none or it is unreadable.
export function installedExtensions() {
  const s = storage();
  try {
    const list = JSON.parse((s && s.getItem(LS_INSTALLED)) || '[]');
    return Array.isArray(list) ? list.filter((e) => e && typeof e === 'object' && e.manifest && typeof e.manifest === 'object') : [];
  } catch {
    return [];
  }
}

function saveInstalled(list) {
  const s = storage();
  if (!s) throw new Error('this browser does not allow the viewer to store anything');
  s.setItem(LS_INSTALLED, JSON.stringify(list));
  pageReg = null;
}

// Registry entries for the turned-on installed extensions, each checked again
// with the same package check as vdocmd ext add.
function installedEntries(meta) {
  if (pageSettings().allowLocalExtensions === 'off' || hostApi() || !userFrameUrl(meta)) return [];
  const out = [];
  for (const e of installedExtensions()) {
    if (e.enabled === false || !/^sha256-[A-Za-z0-9+/]{43}=$/.test(String(e.hash || ''))) continue;
    let p;
    try {
      p = checkPackage({ format: PACKAGE_FORMAT, manifest: e.manifest, code: e.code, css: e.css });
    } catch {
      continue;
    }
    out.push({ manifest: p.manifest, source: 'local', installed: true, enabled: true, css: p.css, hash: e.hash, file: null, code: p.code, changed: false });
  }
  return out;
}

export async function sha256Text(text) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) throw new Error('this page cannot check extension code (it needs https)');
  const d = await subtle.digest('SHA-256', new TextEncoder().encode(text));
  let s = '';
  for (const b of new Uint8Array(d)) s += String.fromCharCode(b);
  return 'sha256-' + btoa(s);
}

// Step 1 of Install extension: read and check a package file. Never runs the
// code. One name means one syntax (W607): a name that this viewer already has
// (built-in, the viewer's own, or installed, even if turned off) is refused.
// -> { manifest, code, css, blocks }
export function checkInstall(text, reg = pageExtensions()) {
  let pkg;
  try {
    pkg = JSON.parse(String(text));
  } catch (e) {
    throw new Error('not valid JSON (' + e.message + ')');
  }
  const p = checkPackage(pkg);
  const name = p.manifest.name;
  if (installedExtensions().some((e) => e.manifest.name === name)) throw new Error('W607: an extension named ' + name + ' is already installed in this viewer; remove it first, or give the new one its own name');
  const have = reg.get(name);
  if (have) throw new Error('W607: ' + conflictMessage(name, { kept: have.installed ? 'local' : have.source, dropped: 'local' }));
  return { ...p, blocks: [name] };
}

// Step 2, only after the person confirmed the warning: store it.
export async function installExtension(checked) {
  const p = checkPackage({ format: PACKAGE_FORMAT, manifest: checked.manifest, code: checked.code, css: checked.css });
  const list = installedExtensions();
  if (list.some((e) => e.manifest.name === p.manifest.name)) throw new Error('W607: an extension named ' + p.manifest.name + ' is already installed in this viewer');
  const hash = await sha256Text(p.code);
  list.push({ manifest: p.manifest, code: p.code, css: p.css, hash, enabled: true });
  saveInstalled(list);
  return { name: p.manifest.name, version: p.manifest.version, hash };
}

export function setInstalledEnabled(name, on) {
  const list = installedExtensions();
  const e = list.find((x) => x.manifest.name === name);
  if (!e) return false;
  e.enabled = !!on;
  saveInstalled(list);
  return true;
}

export function removeInstalled(name) {
  const list = installedExtensions();
  const next = list.filter((x) => x.manifest.name !== name);
  if (next.length === list.length) return false;
  saveInstalled(next);
  return true;
}

let pageReg = null;
// The registry the build wrote into <head> (operator and built-in extensions),
// plus local ones. Every manifest is validated again here; anything odd is
// left out.
export function pageExtensions() {
  if (pageReg && !hostApi()) return pageReg;
  const entries = [];
  let meta = { base: null, frameBoot: '', frameBootHash: '', userFrame: null };
  const el = document.getElementById('vdocmd-extensions');
  if (el && el.parentNode === document.head && el.type === 'application/json') {
    try {
      const data = JSON.parse(unescapeEmbedded(el.textContent));
      meta = { base: el.getAttribute('data-base') || null, frameBoot: String(data.frameBoot || ''), frameBootHash: String(data.frameBootHash || ''), userFrame: data.userFrame === USER_FRAME_FILE ? USER_FRAME_FILE : null };
      for (const e of Array.isArray(data.extensions) ? data.extensions : []) {
        if (!e || (e.source !== 'builtin' && e.source !== 'operator')) continue; // local code never comes from the page
        const v = validateManifest(e.manifest, { source: e.source });
        if (!v.ok) continue;
        if (typeof e.css === 'string' && UNSAFE_EXT_CSS.test(e.css)) continue;
        if (!/^sha256-[A-Za-z0-9+/]{43}=$/.test(String(e.hash || ''))) continue;
        if (e.file !== undefined && !/^ext\/vdocmd-ext-[a-z0-9-]+\.js$/.test(String(e.file))) continue;
        entries.push({ manifest: v.manifest, source: e.source, enabled: !!e.enabled, css: e.css || '', hash: e.hash, file: e.file || null });
      }
    } catch {
      /* a broken registry means no extensions; blocks show the placeholder */
    }
  }
  entries.push(...localEntries(), ...installedEntries(meta));
  const s = pageSettings();
  const host = hostApi();
  pageReg = Object.assign(createRegistry(entries, { allowLocalExtensions: s.allowLocalExtensions, localOptIn: !!(host && host.localOptIn) }), { meta });
  return pageReg;
}

// ---- loading code (lazy, once per extension) --------------------------------

const defined = new Map();
const expected = new Set();
function installDefine() {
  if (typeof window.__vdocmdExtDefine === 'function') return;
  Object.defineProperty(window, '__vdocmdExtDefine', {
    value: (name, mod) => {
      if (!expected.has(name) || !mod || typeof mod.render !== 'function') return;
      expected.delete(name);
      defined.set(name, Object.freeze({ render: mod.render }));
    },
    writable: false,
    configurable: false,
  });
}

// URL of a split/hosted extension file: same origin and inside the viewer's
// own folder (http/https), or a file: URL next to a local split viewer.
export function extFileUrl(file, base, loc = window.location) {
  let u;
  let b;
  try {
    b = new URL(base || loc.href, loc.href);
    u = new URL(file, b);
  } catch {
    return null;
  }
  if (/%2f|%5c/i.test(u.pathname)) return null;
  if (u.protocol === 'file:') return b.protocol === 'file:' && loc.protocol === 'file:' ? u : null;
  const pkg = /^(chrome|moz)-extension:$/.test(u.protocol);
  if ((!/^https?:$/.test(u.protocol) && !pkg) || u.origin !== loc.origin || b.origin !== loc.origin) return null;
  const dir = b.pathname.replace(/[^/]*$/, '');
  return u.pathname.startsWith(dir + 'ext/') && u.search === '' && u.hash === '' ? u : null;
}

const loads = new Map();
function loadCode(entry, reg) {
  const name = entry.manifest.name;
  if (loads.has(name)) return loads.get(name);
  const p = new Promise((ok, fail) => {
    installDefine();
    expected.add(name);
    const done = () => (defined.has(name) ? ok(defined.get(name)) : fail(new Error('extension code did not register')));
    const host = hostApi();
    if (entry.file && host && typeof host.loadFile === 'function' && entry.source === 'builtin') {
      // packaged in the browser extension: injected as one of its own files
      const t = setTimeout(() => fail(new Error('extension file did not load')), LOAD_TIMEOUT_MS);
      Promise.resolve(host.loadFile(entry.file)).then(() => { clearTimeout(t); done(); }, () => { clearTimeout(t); fail(new Error('extension file did not load')); });
      return;
    }
    if (entry.file) {
      const url = extFileUrl(entry.file, reg.meta.base);
      if (!url) return fail(new Error('extension file is outside this viewer'));
      const s = document.createElement('script');
      if (/^https?:$/.test(url.protocol)) s.integrity = entry.hash;
      s.src = url.href;
      const t = setTimeout(() => fail(new Error('extension file did not load')), LOAD_TIMEOUT_MS);
      s.onload = () => { clearTimeout(t); done(); };
      s.onerror = () => { clearTimeout(t); fail(new Error('extension file did not load')); };
      document.head.appendChild(s);
      return;
    }
    const holder = document.getElementById('vdocmd-ext-code-' + name);
    if (!holder || holder.type !== 'text/plain' || (holder.parentNode !== document.body && holder.parentNode !== document.head)) return fail(new Error('extension code not found in this page'));
    const s = document.createElement('script');
    s.textContent = unescapeEmbedded(holder.textContent);
    document.head.appendChild(s);
    s.remove();
    done();
  });
  loads.set(name, p);
  return p;
}

function codeText(entry) {
  if (entry.source === 'local' && entry.code != null) return entry.code;
  const holder = document.getElementById(entry.codeId || 'vdocmd-ext-code-' + entry.manifest.name);
  return holder && holder.type === 'text/plain' ? unescapeEmbedded(holder.textContent) : null;
}

// ---- shadow mode: sanitized output in a closed shadow root -----------------

let purify = null;
const EXT_PURIFY = {
  USE_PROFILES: { html: true, svg: true, svgFilters: true },
  FORBID_TAGS: ['style', 'script', 'iframe', 'frame', 'frameset', 'object', 'embed', 'form', 'input', 'textarea', 'select', 'option', 'link', 'meta', 'base', 'template', 'noscript', 'portal', 'math', 'foreignObject', 'image', 'feImage', 'use', 'animate', 'set', 'animateMotion', 'animateTransform', 'audio', 'video', 'source', 'track', 'picture', 'dialog', 'slot'],
  FORBID_ATTR: ['srcdoc', 'srcset', 'formaction', 'action', 'ping', 'poster', 'background', 'autofocus', 'popover', 'is', 'slot', 'part'],
  ALLOW_DATA_ATTR: true,
  ALLOW_UNKNOWN_PROTOCOLS: false,
};
const URL_IN_VALUE = /url\s*\(\s*['"]?(?!#)/i;
const DATA_IMG = /^data:image\/(?:png|gif|jpe?g|webp|avif);base64,[a-z0-9+/=\s]*$/i;
function extPurify() {
  if (purify) return purify;
  purify = createDOMPurify(window);
  purify.addHook('afterSanitizeAttributes', (node) => {
    if (!node.attributes) return;
    for (const a of Array.from(node.attributes)) {
      const n = a.name.toLowerCase();
      if (/^on/.test(n)) node.removeAttribute(a.name);
      else if (n === 'style' ? UNSAFE_EXT_CSS.test(a.value) : URL_IN_VALUE.test(a.value)) node.removeAttribute(a.name);
    }
    const tag = node.nodeName.toLowerCase();
    for (const n of ['href', 'xlink:href']) {
      if (!node.hasAttribute(n)) continue;
      const v = node.getAttribute(n);
      // links may go anywhere safe (opened in a new tab on click); any other
      // href only points inside the output (#gradient), so nothing is fetched
      if (tag === 'a' ? !safeUrl(v) : !/^#[\w-]*$/.test(v)) node.removeAttribute(n);
    }
    if (node.hasAttribute('src') && !DATA_IMG.test(node.getAttribute('src'))) node.removeAttribute('src');
    if (tag === 'a' && node.hasAttribute('href') && !node.getAttribute('href').startsWith('#')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
    if (tag === 'button') node.setAttribute('type', 'button');
  });
  return purify;
}

// ui helpers (§5): elements are made in an inert document, so nothing loads
// or runs while the extension builds them; on* attributes are never set.
function makeUi(inert) {
  const add = (el, c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) return c.forEach((x) => add(el, x));
    if (typeof c === 'object' && typeof c.nodeType === 'number') return el.appendChild(c);
    el.appendChild(inert.createTextNode(String(c)));
  };
  const make = (ns) => (tag, attrs, ...children) => {
    const el = ns ? inert.createElementNS(ns, String(tag)) : inert.createElement(String(tag));
    if (attrs && typeof attrs === 'object') {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false || /^on/i.test(k) || !/^[A-Za-z_:][\w:.-]*$/.test(k)) continue;
        el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    children.forEach((c) => add(el, c));
    return el;
  };
  return Object.freeze({
    h: make(null),
    svg: make(SVG_NS),
    text: (s) => inert.createTextNode(String(s)),
    on: (el, ev, fn) => {
      if (EVENTS.includes(ev) && typeof fn === 'function' && el && typeof el.addEventListener === 'function') {
        el.addEventListener(ev, (e) => { try { fn(e); } catch { /* contained */ } });
      }
    },
    resize: () => {},
  });
}

// Sanitizes whatever render() returned (nodes, arrays, strings) and returns a
// fragment owned by this document. Event listeners added with ui.on() stay,
// because the nodes are cleaned in place, not re-parsed.
export function sanitizeOutput(out, inert) {
  const p = extPurify();
  const wrap = inert.createElement('div');
  const add = (x) => {
    if (x == null || x === false) return;
    if (Array.isArray(x)) return x.forEach(add);
    if (typeof x === 'string') {
      const f = p.sanitize(x, { ...EXT_PURIFY, RETURN_DOM_FRAGMENT: true });
      return wrap.appendChild(inert.adoptNode(f));
    }
    if (typeof x === 'object' && typeof x.nodeType === 'number' && (x.nodeType === 1 || x.nodeType === 3 || x.nodeType === 11)) return wrap.appendChild(inert.adoptNode(x));
    wrap.appendChild(inert.createTextNode(String(x)));
  };
  add(out);
  p.sanitize(wrap, { ...EXT_PURIFY, IN_PLACE: true });
  const frag = document.createDocumentFragment();
  for (const n of Array.from(wrap.childNodes)) frag.appendChild(document.adoptNode(n));
  return frag;
}

const deepFreeze = (o) => {
  if (o && typeof o === 'object') {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
};

function withTimeout(promise, ms, what) {
  let t;
  return Promise.race([promise, new Promise((_, fail) => { t = setTimeout(() => fail(new Error(what)), ms); })]).finally(() => clearTimeout(t));
}

const BASE_CSS = ':host{display:block;color:var(--vd-text,inherit);font:inherit;max-width:100%;overflow-x:auto}';
function applyCss(root, css) {
  const text = BASE_CSS + '\n' + (css || '');
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(text);
    root.adoptedStyleSheets = [sheet];
  } catch {
    const st = document.createElement('style');
    st.textContent = text;
    root.appendChild(st);
  }
}

async function mountShadow(el, body, entry, block, reg) {
  const mod = await loadCode(entry, reg);
  const inert = document.implementation.createHTMLDocument('');
  const ui = makeUi(inert);
  const out = await withTimeout(Promise.resolve().then(() => mod.render(block, ui)), RENDER_TIMEOUT_MS, 'took longer than 2 s');
  const frag = sanitizeOutput(out, inert);
  const host = document.createElement('vd-ext');
  host.setAttribute('data-name', entry.manifest.name);
  const root = host.attachShadow({ mode: 'closed' });
  applyCss(root, entry.css);
  root.appendChild(frag);
  body.replaceChildren(host);
}

// ---- frame mode: sandboxed iframe, data in once, height back ---------------

function cssVars(el) {
  const cs = getComputedStyle(el);
  const out = {};
  for (const v of VARS) {
    const val = cs.getPropertyValue(v).trim();
    if (val && val.length < 200 && !/[;{}<>]|url\s*\(/i.test(val)) out[v] = val;
  }
  return out;
}

function frameHtml(entry, reg) {
  const boot = reg.meta.frameBoot;
  if (!boot || !/^'sha256-[A-Za-z0-9+/]{43}='$/.test(reg.meta.frameBootHash)) throw new Error('this viewer has no frame support');
  let codeSrc;
  let codeTag;
  if (entry.file) {
    const url = extFileUrl(entry.file, reg.meta.base);
    if (!url) throw new Error('extension file is outside this viewer');
    codeSrc = url.protocol === 'file:' ? 'file:' : url.href;
    codeTag = S_OPEN + ' src="' + url.href.replace(/[&"<>]/g, encodeURIComponent) + '"' + (url.protocol === 'file:' ? '' : ' integrity="' + entry.hash + '"') + '>' + S_CLOSE;
  } else {
    const code = codeText(entry);
    if (code == null) throw new Error('extension code not found in this page');
    if (/<[/]script|<[!]--/i.test(code)) throw new Error('extension code cannot be framed');
    codeSrc = "'" + entry.hash + "'";
    codeTag = S_OPEN + '>' + code + S_CLOSE;
  }
  const csp = "default-src 'none'; script-src " + reg.meta.frameBootHash + ' ' + codeSrc + "; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
  return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + csp + '"><style>' + FRAME_CSS + '</style></head><body>' + S_OPEN + '>' + boot + S_CLOSE + codeTag + '</body></html>';
}

function mountFrame(el, body, entry, block, reg) {
  return new Promise((ok, fail) => {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');
    f.setAttribute('referrerpolicy', 'no-referrer');
    f.setAttribute('title', entry.manifest.name);
    f.className = 'vd-ext-frame';
    f.style.height = '0px';
    let started = false;
    let timer = null;
    let renderMsg = (m) => m;
    const cleanup = () => { window.removeEventListener('message', onMsg); clearTimeout(timer); };
    const bad = (e) => { cleanup(); f.remove(); fail(e); };
    const onMsg = (e) => {
      if (e.source !== f.contentWindow || !e.data || typeof e.data !== 'object') return;
      const d = e.data;
      if (d.type === 'vdocmd-ext-ready' && !started) {
        started = true;
        timer = setTimeout(() => bad(new Error('took longer than 2 s')), RENDER_TIMEOUT_MS);
        f.contentWindow.postMessage(renderMsg({ type: 'vdocmd-ext-render', block: JSON.parse(JSON.stringify(block)), vars: cssVars(el), css: entry.css || '' }), '*');
      } else if (d.type === 'vdocmd-ext-done' && started) {
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        window.addEventListener('message', onHeight);
        // moving an iframe reloads it, so the fallback around it is removed instead
        for (const n of Array.from(body.childNodes)) if (n !== f) n.remove();
        f.removeAttribute('data-ext-loading');
        frames.add({ frame: f, el });
        ok();
      } else if (d.type === 'vdocmd-ext-error') bad(new Error(String(d.message || 'failed').slice(0, 200)));
      else if (d.type === 'vdocmd-ext-height') setHeight(d.h);
    };
    const setHeight = (v) => {
      const h = Number(v);
      if (Number.isFinite(h)) f.style.height = Math.max(0, Math.min(MAX_FRAME_HEIGHT, Math.round(h))) + 'px';
    };
    const onHeight = (e) => {
      if (!f.isConnected) return window.removeEventListener('message', onHeight);
      if (e.source === f.contentWindow && e.data && e.data.type === 'vdocmd-ext-height') setHeight(e.data.h);
    };
    window.addEventListener('message', onMsg);
    const host = hostApi();
    let code = null;
    try {
      if (entry.installed) {
        // installed in Settings: the static frame page of this hosted viewer
        // (its own CSP, no network); the code goes in with the render message
        const u = userFrameUrl(reg.meta);
        if (!u || typeof entry.code !== 'string') throw new Error('this viewer has no frame page for installed extensions');
        code = entry.code;
        f.src = u.href;
      } else if (entry.source === 'local' && entry.code != null && host && host.frameUrl) {
        // browser extension: its sandboxed page (manifest "sandbox"), whose
        // CSP has no network; the code goes in with the render message
        code = entry.code;
        f.src = host.frameUrl;
      } else f.srcdoc = frameHtml(entry, reg);
    } catch (e) {
      return bad(e);
    }
    renderMsg = (msg) => (code == null ? msg : { ...msg, code });
    // the frame stays out of sight until it reports done
    f.setAttribute('data-ext-loading', '');
    body.appendChild(f);
    setTimeout(() => { if (!started) bad(new Error('extension frame did not start')); }, LOAD_TIMEOUT_MS);
  });
}

// ---- mounting ---------------------------------------------------------------

// Mounts every ready extension block of a rendered document. blocks is
// render().extensions (plain data). onWarn(w) reports W602.
// Chart / Table toggle (manifest tableView, SPEC `14.7): the block's own
// sanitized body (a copy taken before the extension ran) becomes a table view
// that the viewer makes searchable and sortable. Nothing from the extension
// goes into it.
let viewSeq = 0;
function addTableView(el, body, saved, enhanceTable) {
  const wrap = document.createElement('div');
  wrap.className = 'vd-ext-tableview';
  wrap.hidden = true;
  const t = document.createElement('div');
  t.className = 'vd-table';
  t.setAttribute('data-search', 'true');
  for (const n of saved) t.appendChild(n);
  wrap.appendChild(t);
  const bar = document.createElement('div');
  bar.className = 'vd-ext-views';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'View');
  const id = 'vd-ext-view-' + ++viewSeq;
  wrap.id = id;
  const chartParts = Array.from(body.childNodes);
  const mk = (label, on) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'vd-ext-view';
    b.textContent = label;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.setAttribute('aria-controls', id);
    return b;
  };
  const bc = mk('Chart', true);
  const bt = mk('Table', false);
  const show = (table) => {
    bc.setAttribute('aria-pressed', String(!table));
    bt.setAttribute('aria-pressed', String(table));
    wrap.hidden = !table;
    for (const n of chartParts) if (n.nodeType === 1) n.hidden = table;
  };
  bc.addEventListener('click', () => show(false));
  bt.addEventListener('click', () => show(true));
  bar.append(bc, bt);
  body.insertBefore(bar, body.firstChild);
  body.appendChild(wrap);
  try { if (enhanceTable) enhanceTable(wrap); } catch { /* the plain table still shows */ }
  el.setAttribute('data-ext-views', 'chart table');
}

// Theme switch (light / dark, another theme): frame-mode blocks get the new
// colours and mode and redraw; shadow-mode blocks follow the CSS variables.
const frames = new Set();
export function refreshExtensionTheme(mode) {
  for (const f of Array.from(frames)) {
    if (!f.frame.isConnected) { frames.delete(f); continue; }
    try { f.frame.contentWindow.postMessage({ type: 'vdocmd-ext-theme', vars: cssVars(f.el), mode: mode === 'dark' ? 'dark' : 'light' }, '*'); } catch { /* frame gone */ }
  }
}

export function mountExtensions(root, blocks, { reg = pageExtensions(), mode = 'light', theme = null, onWarn = () => {}, enhanceTable = null } = {}) {
  const jobs = [];
  for (const data of blocks || []) {
    const el = root.querySelector('[data-ext-id="' + Number(data.id) + '"]');
    const entry = reg.get(data.name);
    if (!el || !entry || el.getAttribute('data-ext') !== data.name) continue;
    const res = reg.resolve(data.name);
    if (res.conflict && !el.previousElementSibling?.classList.contains('vd-ext-conflict')) {
      // one name, one syntax: the extension already there is kept; say so on the page
      const card = document.createElement('div');
      card.className = 'vd-ext-conflict';
      card.setAttribute('role', 'note');
      const code = document.createElement('strong');
      code.textContent = 'W607';
      card.append(code, ' ' + conflictMessage(data.name, res.conflict));
      el.parentNode.insertBefore(card, el);
    }
    if (res.state !== 'ready') continue;
    const body = el.querySelector(':scope > .vd-body');
    if (!body) continue;
    const { id, line, ...rest } = data;
    const block = deepFreeze({ ...JSON.parse(JSON.stringify(rest)), mode, theme, api: EXT_API });
    const tv = entry.manifest.tableView;
    const saved = tv && block.props && block.props[tv] !== false && body.querySelector('table') ? Array.from(body.childNodes).map((n) => n.cloneNode(true)) : null;
    // installed extensions: the stored code must still match the SHA-256
    // recorded when the person installed it (W606 otherwise)
    const run = entry.installed
      ? sha256Text(entry.code).then((h) => {
        if (h !== entry.hash) throw new Error('changed since it was installed (W606); remove it and install it again');
        return mountFrame(el, body, entry, block, reg);
      })
      : entry.manifest.isolation === 'frame' ? mountFrame(el, body, entry, block, reg) : mountShadow(el, body, entry, block, reg);
    jobs.push(
      run.then(
        () => {
          if (saved) addTableView(el, body, saved, enhanceTable);
          el.setAttribute('data-ext-state', 'ready');
        },
        (e) => {
          const msg = String((e && e.message) || e).slice(0, 200);
          el.setAttribute('data-ext-state', 'failed');
          const chip = document.createElement('span');
          chip.className = 'vd-chip vd-ext-chip';
          chip.textContent = data.name + ' failed: ' + msg;
          el.insertBefore(chip, el.firstChild);
          onWarn({ code: 'W602', line, message: data.name + ' failed: ' + msg + '; shown as plain content' });
        },
      ),
    );
  }
  return Promise.all(jobs);
}
