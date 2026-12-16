// Frame mode (SPEC §14.6): the fixed bootstrap script that runs inside an
// extension's <iframe sandbox="allow-scripts"> (opaque origin, no
// allow-same-origin). It is inlined into the frame's srcdoc; the build puts its
// SHA-256 in the page CSP and the frame's own CSP. It receives the block data
// once from the parent, calls the extension, and only ever sends back
// ready / done / error / height messages.
// A plain string (not Function#toString), so every tool that loads this file
// (Node, vitest, esbuild) sees the same bytes and the same SHA-256.
export const FRAME_BOOT = String.raw`(function () {
  var mod = null;
  var started = false;
  window.__vdocmdExtDefine = function (name, m) { if (!mod && m && typeof m.render === 'function') mod = m; };
  var NS = 'http://www.w3.org/2000/svg';
  var EVENTS = ['click', 'dblclick', 'input', 'change', 'keydown', 'keyup', 'pointerdown', 'pointerup', 'pointermove', 'pointerenter', 'pointerleave', 'mouseenter', 'mouseleave', 'focus', 'blur', 'wheel', 'scroll'];
  function post(m) { try { parent.postMessage(m, '*'); } catch (e) { /* ignore */ } }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { for (var i = 0; i < c.length; i++) add(el, c[i]); return; }
    if (typeof c === 'object' && typeof c.nodeType === 'number') { el.appendChild(c); return; }
    el.appendChild(document.createTextNode(String(c)));
  }
  function make(ns) {
    return function (tag, attrs) {
      var el = ns ? document.createElementNS(ns, String(tag)) : document.createElement(String(tag));
      if (attrs) for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k) && attrs[k] != null && attrs[k] !== false && !/^on/i.test(k)) el.setAttribute(k, attrs[k] === true ? '' : String(attrs[k]));
      for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
      return el;
    };
  }
  function height() { post({ type: 'vdocmd-ext-height', h: Math.ceil(document.documentElement.getBoundingClientRect().height) }); }
  var ui = Object.freeze({
    h: make(null),
    svg: make(NS),
    text: function (s) { return document.createTextNode(String(s)); },
    on: function (el, ev, fn) { if (EVENTS.indexOf(ev) >= 0 && typeof fn === 'function') el.addEventListener(ev, function (e) { try { fn(e); } catch (err) { /* contained */ } }); },
    resize: height,
  });
  function freeze(o) { if (o && typeof o === 'object') { Object.freeze(o); for (var k in o) freeze(o[k]); } return o; }
  function fail(e) { post({ type: 'vdocmd-ext-error', message: String((e && e.message) || e).slice(0, 200) }); }
  var block = null;
  var done = false;
  function setVars(vars) { vars = vars || {}; for (var k in vars) if (/^--vd-[a-z0-9-]+$/.test(k)) document.documentElement.style.setProperty(k, String(vars[k])); }
  function show(out) { document.body.textContent = ''; if (typeof out === 'string') document.body.innerHTML = out; else add(document.body, out); }
  window.addEventListener('message', function (e) {
    if (e.source !== parent || !e.data) return;
    if (e.data.type === 'vdocmd-ext-theme' && done && mod && block) {
      // theme switch: new colours, and a redraw with the new mode
      setVars(e.data.vars);
      var next = {}; for (var j in block) next[j] = block[j]; next.mode = e.data.mode === 'dark' ? 'dark' : 'light';
      try { Promise.resolve(mod.render(freeze(next), ui)).then(function (out) { show(out); height(); }, function () {}); } catch (err) { /* keep the old drawing */ }
      return;
    }
    if (started || e.data.type !== 'vdocmd-ext-render') return;
    started = true;
    try {
      setVars(e.data.vars);
      if (e.data.css) { var st = document.createElement('style'); st.textContent = String(e.data.css); document.head.appendChild(st); }
      if (!mod) throw new Error('extension code did not load');
      block = e.data.block;
      Promise.resolve(mod.render(freeze(e.data.block), ui)).then(function (out) {
        show(out);
        done = true;
        post({ type: 'vdocmd-ext-done' });
        height();
        if (typeof ResizeObserver === 'function') new ResizeObserver(height).observe(document.documentElement);
      }, fail);
    } catch (err) { fail(err); }
  });
  window.addEventListener('load', function () { post({ type: 'vdocmd-ext-ready' }); });
})();`;

export const FRAME_CSS = 'html,body{margin:0;padding:0;background:transparent;color:var(--vd-text,#1f2328);font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}';

// Settings-installed extensions on the hosted viewer (decision
// settings-installed-extensions). Their code is not part of the build, so
// the page CSP can't allow it by hash, and a srcdoc frame inherits that CSP.
// They run instead in vdocmd-ext-frame.html, a static page in the viewer's
// folder with its own CSP: no network (default-src 'none'), the loader and
// FRAME_BOOT by hash, and eval for the code that arrives once with the render
// message (the same model as the browser extension's sandbox page). The page
// is always framed with sandbox="allow-scripts" (opaque origin), so the code
// can't read the site's storage or the viewer page. The loader refuses to run
// anything unless it really is in an opaque-origin frame: opened directly or
// framed without a sandbox by another site, it does nothing.
export const FRAME_LOADER = String.raw`(function () {
  var loaded = false;
  var sandboxed = false;
  try { sandboxed = window.parent !== window && String(self.origin) === 'null'; } catch (e) { sandboxed = false; }
  if (!sandboxed) return;
  window.addEventListener('message', function (e) {
    if (loaded || e.source !== window.parent || !e.data || e.data.type !== 'vdocmd-ext-render' || typeof e.data.code !== 'string') return;
    loaded = true;
    try { (0, eval)(e.data.code); } catch (err) { /* the bootstrap reports "did not load" */ }
  });
})();`;

export const USER_FRAME_FILE = 'vdocmd-ext-frame.html';

// The page text; hashes are "'sha256-...'" CSP sources for FRAME_LOADER and FRAME_BOOT.
export function userFramePage(loaderHash, bootHash) {
  const lt = String.fromCharCode(60);
  const csp = "default-src 'none'; script-src " + loaderHash + ' ' + bootHash + " 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
  return '<!doctype html>\n<html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + csp + '"><meta name="robots" content="noindex">' +
    '<title>vdocmd extension frame</title><style>' + FRAME_CSS + '</style></head><body>' +
    lt + 'script>' + FRAME_LOADER + lt + '/script>' + lt + 'script>' + FRAME_BOOT + lt + '/script></body></html>\n';
}
