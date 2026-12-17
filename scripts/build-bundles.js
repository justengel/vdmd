// Builds the no-install deliverables into dist/:
//   dist/vdocmd-windows/      vdocmd.cmd, vdocmd.ps1, vdocmd-viewer.html, vdocmd.ico, install/uninstall, README.txt
//   dist/vdocmd-windows.zip   the same folder, zipped
//   dist/vdocmd-unix/         vdocmd.sh, vdocmd-viewer.html, README.txt (macOS, Linux)
//   dist/vdocmd-unix.tar.gz
//   dist/vdocmd-viewer.html   the empty single-file viewer
//   dist/vdocmd-extension.zip the browser extension (Chrome, Brave, Edge; Firefox loads the same files)
// Usage: node scripts/build-bundles.js   (runs the viewer build first)
import { cpSync, mkdirSync, rmSync, copyFileSync, writeFileSync, readFileSync, existsSync, chmodSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { deflateRawSync, crc32 } from 'node:zlib';
import { buildViewer } from './build-viewer.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

// Minimal zip writer (no dependency). Entries are stored with deflate.
export function zipFiles(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const data = Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data);
    const comp = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const mode = e.mode ?? 0o644;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(0x21, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(0x0314, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(0x21, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(name.length, 28); ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32);
    ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36); ch.writeUInt32LE(((0o100000 | mode) << 16) >>> 0, 38);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, name, comp);
    centrals.push(ch, name);
    offset += lh.length + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

function folderEntries(dir, prefix, modes = {}) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...folderEntries(p, prefix + name + '/', modes));
    else out.push({ name: prefix + name, data: readFileSync(p), mode: modes[name] });
  }
  return out;
}

const WINDOWS_README = [
  'vdoc Markdown for Windows - view .vdocmd files in your browser',
  '=====================================================',
  '',
  'No install, no Node, no server. Everything here uses the Windows PowerShell 5.1',
  'that comes with Windows.',
  '',
  'Open a file',
  '  Double-click a .vdocmd file after running install.cmd (below), or run:',
  '    vdocmd.cmd path\\to\\file.vdocmd',
  '  The file is embedded in the viewer and the page is written to',
  '  %TEMP%\\vdocmd-open\\, then opened in your default browser.',
  '  Options:  --browser brave|chrome|edge|firefox|<path to browser exe>',
  '            --no-open   only write the page and print its path',
  '            --out FILE  write the page to FILE instead of the temp folder',
  '',
  'Make double-click work (optional, per user, no admin)',
  '  Double-click install.cmd',
  '  Undo with uninstall.cmd',
  '  install.cmd associates .vdocmd with this folder for your user account only',
  '  (HKCU\\Software\\Classes). Opening a file goes through wscript.exe and',
  '  vdocmd-open.exe, a small launcher that install.cmd compiles from vdocmd-open.cs with',
  '  the C# compiler built into Windows, so a double-click opens the page in well under',
  '  a second with no console window. If that compiler is missing, a wscript shim is used.',
  '  Keep this folder where it is; if you move it, run install.cmd again.',
  '  If Windows still opens .vdocmd with another app: right-click the file >',
  '  Open with > Choose another app > vdoc Markdown document > Always.',
  '',
  'Type "vdocmd file.vdocmd" from any folder (optional)',
  '  Run:  install.cmd --path',
  '  This adds this folder to your user PATH. Open a new terminal afterwards.',
  '  uninstall.cmd removes it again.',
  '',
  'Files',
  '  vdocmd.cmd, vdocmd.ps1    the launcher',
  '  vdocmd-viewer.html      the viewer (one self-contained file)',
  '  vdocmd.ico              icon for .vdocmd files',
  '  install.cmd/.ps1, uninstall.cmd/.ps1',
  '',
].join('\r\n');

const UNIX_README = [
  'vdoc Markdown for macOS and Linux - view .vdocmd files in your browser',
  '=============================================================',
  '',
  'No install, no Node, no server. Needs sh and awk, which macOS and Linux have.',
  '',
  '  ./vdocmd.sh path/to/file.vdocmd',
  '  Options:  --browser <app name on macOS, or browser command on Linux>',
  '            --no-open   only write the page and print its path',
  '            --out FILE  write the page to FILE instead of the temp folder',
  '',
  'The file is embedded in the viewer and the page is written to the temp folder',
  '(vdocmd-open/), then opened in your default browser.',
  '',
].join('\n');

export async function buildBundles({ quiet = false } = {}) {
  const log = quiet ? () => {} : (...a) => console.log(...a);
  await buildViewer({ quiet: true });
  const viewer = join(dist, 'vdocmd-viewer.html');

  const win = join(dist, 'vdocmd-windows');
  rmSync(win, { recursive: true, force: true });
  mkdirSync(win, { recursive: true });
  for (const f of ['vdocmd.cmd', 'vdocmd.ps1', 'install.cmd', 'install.ps1', 'uninstall.cmd', 'uninstall.ps1']) {
    copyFileSync(join(root, 'launcher', 'windows', f), join(win, f));
  }
  copyFileSync(viewer, join(win, 'vdocmd-viewer.html'));
  for (const f of ['vdocmd-viewer.js', 'vdocmd-viewer.css', 'vdocmd-mermaid.js', 'vdocmd-page.html']) copyFileSync(join(dist, f), join(win, f));
  // built-in extensions for the split viewer (vdocmd-open.exe), loaded on demand
  if (existsSync(join(dist, 'ext'))) cpSync(join(dist, 'ext'), join(win, 'ext'), { recursive: true });
  copyFileSync(join(root, 'launcher', 'windows', 'vdocmd-open.cs'), join(win, 'vdocmd-open.cs'));
  copyFileSync(join(root, 'assets', 'vdocmd.ico'), join(win, 'vdocmd.ico'));
  writeFileSync(join(win, 'README.txt'), WINDOWS_README);
  const winZip = join(dist, 'vdocmd-windows.zip');
  writeFileSync(winZip, zipFiles(folderEntries(win, 'vdocmd-windows/')));

  const unix = join(dist, 'vdocmd-unix');
  rmSync(unix, { recursive: true, force: true });
  mkdirSync(unix, { recursive: true });
  copyFileSync(join(root, 'launcher', 'unix', 'vdocmd.sh'), join(unix, 'vdocmd.sh'));
  chmodSync(join(unix, 'vdocmd.sh'), 0o755);
  copyFileSync(viewer, join(unix, 'vdocmd-viewer.html'));
  writeFileSync(join(unix, 'README.txt'), UNIX_README);
  const tar = join(dist, 'vdocmd-unix.tar.gz');
  try {
    execFileSync('tar', ['-czf', tar, '-C', dist, 'vdocmd-unix'], { stdio: 'ignore' });
  } catch {
    log('tar not available; skipped vdocmd-unix.tar.gz');
  }

  const ext = join(root, 'extension');
  if (existsSync(join(ext, 'manifest.json'))) {
    execFileSync(process.execPath, [join(root, 'scripts', 'build-extension.js')], { stdio: quiet ? 'ignore' : 'inherit' });
    writeFileSync(join(dist, 'vdocmd-extension.zip'), zipFiles(folderEntries(join(dist, 'vdocmd-extension'), '')));
  }

  // One-line installers, attached to the release as install.ps1 and install.sh.
  copyFileSync(join(root, 'installers', 'install.ps1'), join(dist, 'install.ps1'));
  copyFileSync(join(root, 'installers', 'install.sh'), join(dist, 'install.sh'));

  for (const p of [win, winZip, unix, existsSync(tar) ? tar : null, join(dist, 'vdocmd-extension.zip'), join(dist, 'install.ps1'), join(dist, 'install.sh')]) {
    if (p && existsSync(p)) log(p.slice(root.length + 1) + '  ' + (statSync(p).isDirectory() ? '(folder)' : Math.round(statSync(p).size / 1024) + ' KB'));
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) buildBundles().catch((e) => { console.error(e); process.exitCode = 1; });
