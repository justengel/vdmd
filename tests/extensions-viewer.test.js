// @vitest-environment jsdom
// Viewer side of extensions (V2 stage 1): output sanitizing, file URLs and the
// page registry. Real-browser checks (CSP, closed shadow roots, sandboxed
// frames, network) live in the security harness.
import { describe, it, expect, beforeEach } from 'vitest';
import { sanitizeOutput, extFileUrl } from '../viewer/extensions.js';

const html = (frag) => { const d = document.createElement('div'); d.appendChild(frag); return d.innerHTML; };
const B = 'http://127.0.0.1:8765/';

describe('extension output is sanitized', () => {
  let inert;
  beforeEach(() => { inert = document.implementation.createHTMLDocument(''); });
  it('removes scripts, handlers, script URLs, frames, forms and loaders', () => {
    const s = "<img src=x onerror=__xss(1)><script>__xss(2)<\/script><style>body{}</style><a href=\"javascript:__xss(3)\">j</a>" +
      "<iframe srcdoc=x></iframe><svg><script>x<\/script><foreignObject><p>f</p></foreignObject><image href=\"" + B + "a\"/><use href=\"" + B + "b#x\"/><rect fill=\"url(" + B + "c#g)\"/><feImage href=\"" + B + "q\"/></svg>" +
      "<img src=\"" + B + "d\"><div style=\"background:url(" + B + "e)\">s</div><form action=x><button>b</button></form><link href=x><meta http-equiv=refresh content=0>" +
      "<details ontoggle=x>d</details><video poster=x><source src=x></video><object data=x></object><embed src=x><img srcset=\"" + B + "f 1x\"><input autofocus><base href=x><a href=\"data:text/html,x\">d</a>";
    const out = html(sanitizeOutput(s, inert));
    expect(out).not.toMatch(/<(script|style|iframe|foreignobject|image|use|feimage|form|link|meta|video|source|object|embed|input|base)\b/i);
    expect(out).not.toMatch(/\son\w+=/i);
    expect(out).not.toMatch(/javascript:|data:text|127\.0\.0\.1|srcset|poster|srcdoc|url\(/i);
    expect(out).toContain('<button type="button">b</button>');
  });
  it('keeps safe markup, SVG, local refs and data images; links open in a new tab', () => {
    const out = html(sanitizeOutput('<svg viewBox="0 0 10 10"><defs><linearGradient id="g"></linearGradient></defs><rect fill="url(#g)" width="5" height="5"></rect></svg><a href="https://example.com/x">ok</a><img src="data:image/png;base64,iVBORw0KGgo=" alt="dot"><div style="--w: 40%; color: red">w</div>', inert));
    expect(out).toContain('fill="url(#g)"');
    expect(out).toContain('target="_blank"');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('src="data:image/png;base64,iVBORw0KGgo="');
    expect(out).toContain('style="--w: 40%; color: red"');
  });
  it('nodes keep ui.on listeners after sanitizing; unsafe node attributes go', () => {
    const b = inert.createElement('button');
    let n = 0;
    b.addEventListener('click', () => n++);
    const bad = inert.createElement('div');
    bad.setAttribute('onclick', '__xss(1)');
    bad.setAttribute('style', 'background-image: url(' + B + 'z)');
    const svgA = inert.createElementNS('http://www.w3.org/2000/svg', 'a');
    svgA.setAttribute('href', 'javascript:__xss(2)');
    const frag = sanitizeOutput([b, bad, svgA, 42, null, ['t']], inert);
    const host = document.createElement('div');
    host.appendChild(frag);
    host.querySelector('button').click();
    expect(n).toBe(1);
    expect(host.innerHTML).not.toMatch(/onclick|url\(|javascript:/);
    expect(host.textContent).toContain('42');
  });
});

describe('extension files come only from the viewer folder', () => {
  const loc = new URL('https://justengel.github.io/vdocmd/vdocmd-viewer.html');
  const ok = (file, base) => !!extFileUrl(file, base, loc);
  it('accepts ext/ files next to the viewer', () => {
    expect(ok('ext/vdocmd-ext-vd-chart.js', 'https://justengel.github.io/vdocmd/')).toBe(true);
  });
  it('refuses other origins, folders, encoded separators and schemes', () => {
    expect(ok('ext/x.js', 'https://evil.example/vdocmd/')).toBe(false);
    expect(ok('https://evil.example/ext/x.js', 'https://justengel.github.io/vdocmd/')).toBe(false);
    expect(ok('../other/ext/x.js', 'https://justengel.github.io/vdocmd/')).toBe(false);
    expect(ok('ext/..%2fx.js', 'https://justengel.github.io/vdocmd/')).toBe(false);
    expect(ok('ext/x.js?y=1', 'https://justengel.github.io/vdocmd/')).toBe(false);
    expect(ok('//evil.example/ext/x.js', 'https://justengel.github.io/vdocmd/')).toBe(false);
    expect(ok('data:text/javascript,alert(1)', 'https://justengel.github.io/vdocmd/')).toBe(false);
    expect(ok('file:///C:/ext/x.js', 'https://justengel.github.io/vdocmd/')).toBe(false);
  });
  it('a local split viewer may use file: next to itself', () => {
    const floc = new URL('file:///C:/Users/x/AppData/vdocmd/page.html');
    expect(!!extFileUrl('ext/vdocmd-ext-vd-chart.js', 'file:///C:/Users/x/AppData/vdocmd/', floc)).toBe(true);
    expect(!!extFileUrl('ext/x.js', 'https://justengel.github.io/vdocmd/', floc)).toBe(false);
  });
});
