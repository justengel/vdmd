// vdocmd open: self-contained page in the OS temp folder, browser choice, --watch.
import { describe, it, expect } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, existsSync, copyFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { browserCommand, outputDirFor } from '../src/open-node.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cli = join(root, 'bin', 'vdocmd.js');
const run = (args, opts = {}) => execFileSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8', ...opts });

describe('vdocmd open', () => {
  it('writes a self-contained viewer page with the document embedded, in the temp folder', () => {
    const out = run(['open', 'docs/samples/cheat-sheet.vdocmd', '--no-open']).trim();
    expect(out.startsWith(join(tmpdir(), 'vdocmd-open'))).toBe(true);
    const html = readFileSync(out, 'utf8');
    expect(html).toContain('<script type="text/vdocmd" id="vdocmd-src" data-name="cheat-sheet.vdocmd">');
    expect(html).toContain('data-vd-theme-ref="brand"');
    expect(html).not.toContain('http-equiv="refresh"');
    expect(existsSync(join(dirname(out), 'images', 'flow.png'))).toBe(true);
  });

  it('gives files with the same name in different folders different output folders', () => {
    const a = mkdtempSync(join(tmpdir(), 'vdocmd-open-a-'));
    const b = mkdtempSync(join(tmpdir(), 'vdocmd-open-b-'));
    expect(outputDirFor(join(a, 'notes.vdocmd'))).not.toBe(outputDirFor(join(b, 'notes.vdocmd')));
  });

  it('--watch adds a reload of the page every 2 seconds and re-renders when the file is saved', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'vdocmd-open-watch-'));
    const doc = join(dir, 'watch.vdocmd');
    writeFileSync(doc, '# First\n');
    const child = spawn(process.execPath, [cli, 'open', doc, '--no-open', '--watch'], { cwd: root });
    let stdout = '';
    child.stdout.on('data', (d) => { stdout += d; });
    try {
      const out = await new Promise((ok, fail) => {
        const t = setTimeout(() => fail(new Error('no output: ' + stdout)), 20000);
        const poll = setInterval(() => {
          const line = stdout.split('\n')[0].trim();
          if (line.endsWith('.html')) { clearInterval(poll); clearTimeout(t); ok(line); }
        }, 100);
      });
      expect(readFileSync(out, 'utf8')).toContain('http-equiv="refresh" content="2"');
      expect(readFileSync(out, 'utf8')).toContain('# First');
      writeFileSync(doc, '# Second version\n');
      const changed = await new Promise((ok) => {
        const t = setTimeout(() => ok(false), 15000);
        const poll = setInterval(() => {
          if (readFileSync(out, 'utf8').includes('# Second version')) { clearInterval(poll); clearTimeout(t); ok(true); }
        }, 150);
      });
      expect(changed).toBe(true);
    } finally {
      child.kill();
    }
  });

  it('chooses the default opener per platform and named browsers', () => {
    const f = join(tmpdir(), 'x.html');
    expect(browserCommand(f, null, 'win32').args.slice(0, 3)).toEqual(['/c', 'start', '']);
    expect(browserCommand(f, null, 'darwin')).toEqual({ cmd: 'open', args: [f] });
    expect(browserCommand(f, null, 'linux').cmd).toBe('xdg-open');
    expect(browserCommand(f, 'chrome', 'darwin')).toEqual({ cmd: 'open', args: ['-a', 'Google Chrome', f] });
    expect(browserCommand(f, 'brave', 'darwin').args[1]).toBe('Brave Browser');
    const edge = browserCommand(f, 'edge', 'win32', {});
    expect(edge.cmd).toBe('cmd');
    expect(edge.args[3].toLowerCase()).toMatch(/msedge/);
    expect(browserCommand(f, 'firefox', 'linux').cmd).toMatch(/firefox/);
    expect(browserCommand(f, '/opt/mybrowser', 'linux')).toEqual({ cmd: '/opt/mybrowser', args: [f] });
  });

  it('missing file and unknown option exit 2', () => {
    for (const args of [['open', 'does-not-exist.vdocmd', '--no-open'], ['open', 'docs/samples/cheat-sheet.vdocmd', '--no-open', '--bogus'], ['open']]) {
      let code = 0;
      try { run(args, { stdio: 'pipe' }); } catch (e) { code = e.status; }
      expect(code).toBe(2);
    }
  });

  it('usage lists open', () => {
    let err = '';
    try { run([], { stdio: 'pipe' }); } catch (e) { err = String(e.stderr); }
    expect(err).toContain('vdocmd open <file>');
  });
});
