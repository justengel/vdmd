// Fast Windows double-click path: vdmd-open.exe fills vdmd-page.html (a small
// page) with one document; the viewer script, styles and mermaid stay as static
// files in the install folder.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';
import { buildViewer, litePage } from '../scripts/build-viewer.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const cs = readFileSync(join(root, 'launcher', 'windows', 'vdmd-open.cs'), 'utf8');
const install = readFileSync(join(root, 'launcher', 'windows', 'install.ps1'), 'utf8');

beforeAll(async () => { await buildViewer({ quiet: true }); }, 120000);

describe('split viewer for vdmd-open.exe', () => {
  it('vdmd-page.html is small and references the static viewer files', () => {
    const page = readFileSync(join(dist, 'vdmd-page.html'), 'utf8');
    expect(page.length).toBeLessThan(16000);
    for (const f of ['vdmd-viewer.js', 'vdmd-viewer.css', 'vdmd-mermaid.js']) {
      expect(page).toContain('__VDMD_BASE__' + f);
      expect(existsSync(join(dist, f))).toBe(true);
    }
    expect(page).toContain('<!--VDMD_SOURCE-->');
    expect(page).not.toMatch(/VDMD_(CSS|JS|MERMAID)/);
    expect(page).toMatch(/script-src [^;]*file:/);
  });

  it('a filled page boots the viewer from the static files', async () => {
    const tpl = readFileSync(join(dist, 'vdmd-page.html'), 'utf8');
    const base = pathToFileURL(dist + '/').href;
    const src = '# Hello\n\n::: callout tip\nFast.\n:::\n';
    const html = tpl.replace('__VDMD_BASE__', base).replaceAll('__VDMD_BASE__', base)
      .replace('<!--VDMD_SOURCE-->', '<script type="text/vdmd" id="vdmd-src" data-name="a.vdmd">\n' + src + '</' + 'script>');
    const vc = new VirtualConsole();
    const dom = new JSDOM(html, { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, url: base + 'page.html', virtualConsole: vc });
    await new Promise((ok) => dom.window.addEventListener('load', ok));
    const doc = dom.window.document;
    expect(doc.documentElement.getAttribute('data-vd-ready')).toBe('true');
    expect(doc.querySelector('#vd-doc h1').textContent).toBe('Hello');
  });

  it('litePage refuses a template it cannot convert', () => {
    expect(() => litePage('<html><style>/*VDMD_CSS*/ x</style></html>', '0')).toThrow();
  });

  it('vdmd-open.cs skips unchanged writes and repeat opens, and is compiled at install time', () => {
    expect(cs).toContain('WriteIfChanged');
    expect(cs).toContain('RepeatWindowMs');
    expect(cs).toContain('Local\\vdmd-open-');
    expect(cs).not.toContain('<\\/script');
    expect(install).toContain('csc.exe');
    expect(install).toContain('/target:winexe');
    expect(install).toContain('vdmd-open.vbs'); // fallback shim stays
  });
});
