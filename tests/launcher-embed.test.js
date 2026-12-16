// Embedding a document in the viewer page: the source sits inside
// <script type="text/vdocmd">, so nothing in the document may end that tag.
// Checks scripts/build-viewer.js escapeEmbedded and the no-Node launchers
// (launcher/unix/vdocmd.sh here; launcher/windows/vdocmd.ps1 on Windows PowerShell 5.1).
import { describe, it, expect, beforeAll } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, copyFileSync as cp, mkdtempSync, copyFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { escapeEmbedded } from '../scripts/build-viewer.js';
import { buildBundles } from '../scripts/build-bundles.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const MARK = '\ue000';
const unescape = (s) => s.replace(new RegExp('<' + MARK + '(/script|!--)', 'gi'), '<$1');

const HOSTILE = [
  '---',
  'title: hostile',
  '---',
  '',
  '# Break "out" <b>&</b>',
  '',
  '</script><script>window.pwned = 1</script>',
  '</SCRIPT ><img src=x onerror=alert(1)>',
  '</script\tfoo',
  '<!-- <script> alert(2) </script> -->',
  '<!- not a comment',
  '<scr<script>ipt>',
  '',
  '```html',
  '</script><svg onload=alert(3)>',
  '```',
  '',
  'Unicode: caf\u00e9 \u00a7 \ud83d\ude00 \u2028 end',
  '',
].join('\n');

function embeddedSource(html) {
  const open = '<script type="text/vdocmd" id="vdocmd-src"';
  const start = html.indexOf(open);
  expect(start).toBeGreaterThan(-1);
  const bodyStart = html.indexOf('>', start) + 1;
  const end = html.indexOf('</script>', bodyStart);
  return { attrs: html.slice(start, bodyStart), body: html.slice(bodyStart, end), count: html.split(open).length - 1 };
}

describe('embedded source escaping', () => {
  it('escapeEmbedded neutralises </script and <!-- in any case, and the viewer escape reverses it', () => {
    const e = escapeEmbedded(HOSTILE);
    expect(e).not.toMatch(/<\/script/i);
    expect(e).not.toContain('<!--');
    expect(e).toContain('<' + MARK + '/script>');
    expect(e).toContain('<' + MARK + '/SCRIPT >');
    expect(e).toContain('<' + MARK + '!--');
    expect(unescape(e)).toBe(HOSTILE);
    expect(escapeEmbedded('<scr<script>ipt>')).toBe('<scr<script>ipt>');
  });

  it('node: the page built by vdocmd open keeps the hostile document inside one script element', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vdocmd-esc-'));
    const doc = join(dir, 'hostile doc.vdocmd');
    writeFileSync(doc, HOSTILE);
    const out = join(dir, 'out.html');
    cp(execFileSync(process.execPath, [join(root, 'bin', 'vdocmd.js'), 'open', doc, '--no-open'], { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/).pop(), out);
    const html = readFileSync(out, 'utf8');
    const src = embeddedSource(html);
    expect(src.count).toBe(1);
    expect(src.body).not.toMatch(/<\/script/i);
    expect(unescape(src.body).replace(/^\n/, '')).toBe(HOSTILE);
    expect(src.body).toContain('<' + MARK + '/script><script>window.pwned');
  });
});

const unix = process.platform !== 'win32';
describe.runIf(unix)('launcher/unix/vdocmd.sh', () => {
  let bundle;
  beforeAll(async () => {
    await buildBundles({ quiet: true });
    bundle = join(root, 'dist', 'vdocmd-unix');
  }, 120000);

  const sh = (args) => execFileSync('sh', [join(bundle, 'vdocmd.sh'), ...args], { encoding: 'utf8' }).trim();

  it('writes the same page as node vdocmd open for every sample', { timeout: 60000 }, () => {
    for (const n of ['cheat-sheet', 'showcase', 'design-review', 'q4-launch', 'sloppy-ai']) {
      const doc = join(root, 'docs', 'samples', n + '.vdocmd');
      const dir = mkdtempSync(join(tmpdir(), 'vdocmd-sh-'));
      const a = join(dir, 'sh.html');
      const b = join(dir, 'node.html');
      sh([doc, '--no-open', '--out', a]);
      cp(execFileSync(process.execPath, [join(root, 'bin', 'vdocmd.js'), 'open', doc, '--no-open'], { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/).pop(), b);
      expect(readFileSync(a).equals(readFileSync(b)), n).toBe(true);
    }
  });

  it('escapes a hostile document exactly like the Node builder, and keeps a missing final newline', { timeout: 60000 }, () => {
    for (const text of [HOSTILE, HOSTILE.replace(/\n$/, ''), '\ufeff' + HOSTILE]) {
      const dir = mkdtempSync(join(tmpdir(), 'vdocmd-sh-esc-'));
      const doc = join(dir, 'hostile.vdocmd');
      writeFileSync(doc, text);
      const a = join(dir, 'sh.html');
      const b = join(dir, 'node.html');
      sh([doc, '--no-open', '--out', a]);
      cp(execFileSync(process.execPath, [join(root, 'bin', 'vdocmd.js'), 'open', doc, '--no-open'], { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/).pop(), b);
      expect(readFileSync(a).equals(readFileSync(b))).toBe(true);
      const src = embeddedSource(readFileSync(a, 'utf8'));
      expect(src.body).not.toMatch(/<\/script/i);
    }
  });

  it('copies local images next to the page and refuses a document with U+E000', { timeout: 60000 }, () => {
    const out = sh([join(root, 'docs', 'samples', 'cheat-sheet.vdocmd'), '--no-open']);
    expect(existsSync(join(dirname(out), 'images', 'flow.png'))).toBe(true);
    const dir = mkdtempSync(join(tmpdir(), 'vdocmd-sh-mark-'));
    const doc = join(dir, 'mark.vdocmd');
    writeFileSync(doc, '# x ' + MARK + '\n');
    const r = spawnSync('sh', [join(bundle, 'vdocmd.sh'), doc, '--no-open'], { encoding: 'utf8' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('U+E000');
  });
});

const win = process.platform === 'win32';
describe.runIf(win)('launcher/windows/vdocmd.ps1 (Windows PowerShell 5.1)', () => {
  let bundle;
  beforeAll(async () => {
    await buildBundles({ quiet: true });
    bundle = join(root, 'dist', 'vdocmd-windows');
  }, 120000);
  const ps = (args) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(bundle, 'vdocmd.ps1'), ...args], { encoding: 'utf8' }).trim();

  it('writes the same page as node vdocmd open, samples and hostile document', { timeout: 60000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'vdocmd-ps-'));
    const hostile = join(dir, 'hostile.vdocmd');
    writeFileSync(hostile, HOSTILE);
    for (const doc of ['cheat-sheet', 'showcase', 'design-review'].map((n) => join(root, 'docs', 'samples', n + '.vdocmd')).concat([hostile])) {
      const a = join(dir, 'ps-' + Math.random().toString(36).slice(2) + '.html');
      const rel = 'ps-rel.html';
      const b = join(dir, 'node-' + a.slice(dir.length + 4));
      ps([doc, '--no-open', '--out', a]);
      cp(execFileSync(process.execPath, [join(root, 'bin', 'vdocmd.js'), 'open', doc, '--no-open'], { cwd: root, encoding: 'utf8' }).trim().split(/\r?\n/).pop(), b);
      expect(readFileSync(a).equals(readFileSync(b)), doc).toBe(true);
    }
  });
});
