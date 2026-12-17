// vdocmd register / vdocmd unregister: per-user file association for .vdocmd.
// Windows: HKCU\Software\Classes only (no admin). The association opens
//   wscript.exe "<data>\vdocmd-open.vbs" "%1"
// and the shim runs node + vdocmd.js open with no console window.
// Linux: ~/.local/share/applications/vdocmd-open.desktop + xdg-mime.
// macOS: not supported here (needs an app bundle); use `vdocmd open <file>`.
// Everything written is recorded in a manifest so unregister removes exactly
// what register added and restores a previous .vdocmd association.
import { writeFileSync, readFileSync, mkdirSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(root, 'bin', 'vdocmd.js');
const ICON = join(root, 'assets', 'vdocmd.ico');
const PROG_ID = 'vdocmd.Document';

function dataDir(platform, env) {
  if (platform === 'win32') return join(env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'vdocmd');
  return join(env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'vdocmd');
}

// Real registry access through reg.exe. Tests pass a mock instead.
export function realRegistry() {
  const reg = (args) => {
    try {
      return execFileSync('reg', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) {
      return null;
    }
  };
  return {
    // returns { type, value } or null when missing
    get(key, name) {
      const out = reg(['query', key, name === '' ? '/ve' : '/v', ...(name === '' ? [] : [name])]);
      if (out == null) return null;
      const line = out.split(/\r?\n/).find((l) => /^\s+\S/.test(l) && /REG_/.test(l));
      if (!line) return null;
      const m = line.trim().match(/^(.+?)\s+(REG_\w+)\s+(.*)$/);
      return m ? { type: m[2], value: m[3] } : null;
    },
    set(key, name, value) {
      const args = ['add', key, name === '' ? '/ve' : '/v', ...(name === '' ? [] : [name]), '/t', 'REG_SZ', '/d', value, '/f'];
      execFileSync('reg', args, { stdio: 'ignore', windowsHide: true });
    },
    deleteValue(key, name) {
      reg(['delete', key, name === '' ? '/ve' : '/v', ...(name === '' ? [] : [name]), '/f']);
    },
    deleteKey(key) {
      reg(['delete', key, '/f']);
    },
    keyExists(key) {
      return reg(['query', key]) != null;
    },
  };
}

const q = (s) => '"' + s + '"';

export function shimScript(nodePath = process.execPath, cli = CLI) {
  return [
    "' vdocmd file association shim: opens a .vdocmd file with vdocmd open, no console window.",
    "' Created by `vdocmd register`; removed by `vdocmd unregister`.",
    'If WScript.Arguments.Count > 0 Then',
    '  Set sh = CreateObject("WScript.Shell")',
    '  sh.Run ' + vbs(q(nodePath) + ' ' + q(cli) + ' open ') + ' & Chr(34) & WScript.Arguments(0) & Chr(34), 0, False',
    'End If',
    '',
  ].join('\r\n');
}
function vbs(s) {
  return '"' + s.replace(/"/g, '""') + '"';
}

function notifyShell() {
  // Tell Explorer associations changed (best effort).
  try {
    execFileSync('powershell', ['-NoProfile', '-Command',
      "Add-Type -Namespace Vdocmd -Name Shell -MemberDefinition '[DllImport(\"shell32.dll\")] public static extern void SHChangeNotify(int e, uint f, IntPtr a, IntPtr b);'; [Vdocmd.Shell]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)"],
      { stdio: 'ignore', windowsHide: true });
  } catch { /* not fatal */ }
}

export function registerWindows({ registry = realRegistry(), env = process.env, nodePath = process.execPath, refresh = notifyShell, log = console.log } = {}) {
  const dir = dataDir('win32', env);
  mkdirSync(dir, { recursive: true });
  const shim = join(dir, 'vdocmd-open.vbs');
  const manifestPath = join(dir, 'register-manifest.json');
  const previousManifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null;
  writeFileSync(shim, '\ufeff' + shimScript(nodePath), 'utf16le');
  const icon = join(dir, 'vdocmd.ico');
  if (existsSync(ICON)) copyFileSync(ICON, icon);

  const extKey = 'HKCU\\Software\\Classes\\.vdocmd';
  const progKey = 'HKCU\\Software\\Classes\\' + PROG_ID;
  const current = registry.get(extKey, '');
  // Keep the original previous value if register runs twice.
  const previous = previousManifest ? previousManifest.previous : (current && current.value !== PROG_ID ? current.value : null);

  registry.set(progKey, '', 'vdoc Markdown document');
  registry.set(progKey + '\\DefaultIcon', '', icon + ',0');
  registry.set(progKey + '\\shell\\open\\command', '', 'wscript.exe //B //Nologo ' + q(shim) + ' "%1"');
  registry.set(extKey, '', PROG_ID);
  registry.set(extKey + '\\OpenWithProgids', PROG_ID, '');
  writeFileSync(manifestPath, JSON.stringify({ platform: 'win32', previous, shim, icon, nodePath, cli: CLI }, null, 2));
  refresh();
  log('Registered .vdocmd for this user: double-click opens it with vdocmd open.');
  if (previous) log('Previous .vdocmd association "' + previous + '" will be restored by vdocmd unregister.');
  return { shim, previous };
}

export function unregisterWindows({ registry = realRegistry(), env = process.env, refresh = notifyShell, log = console.log } = {}) {
  const dir = dataDir('win32', env);
  const manifestPath = join(dir, 'register-manifest.json');
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null;
  const extKey = 'HKCU\\Software\\Classes\\.vdocmd';
  const progKey = 'HKCU\\Software\\Classes\\' + PROG_ID;
  const current = registry.get(extKey, '');
  if (current && current.value === PROG_ID) {
    if (manifest && manifest.previous) registry.set(extKey, '', manifest.previous);
    else registry.deleteValue(extKey, '');
  }
  registry.deleteValue(extKey + '\\OpenWithProgids', PROG_ID);
  registry.deleteKey(progKey);
  for (const f of [manifest && manifest.shim, manifest && manifest.icon, manifestPath, join(dir, 'vdocmd-open.vbs'), join(dir, 'vdocmd.ico')]) {
    if (f && existsSync(f)) rmSync(f, { force: true });
  }
  refresh();
  log('Unregistered .vdocmd for this user.' + (manifest && manifest.previous ? ' Restored "' + manifest.previous + '".' : ''));
}

export function desktopEntry(nodePath = process.execPath, cli = CLI) {
  return ['[Desktop Entry]', 'Type=Application', 'Name=vdoc Markdown viewer', 'Comment=Open a .vdocmd file in the browser',
    'Exec=' + q(nodePath) + ' ' + q(cli) + ' open %f', 'Icon=' + join(root, 'assets', 'vdocmd.png'),
    'Terminal=false', 'NoDisplay=true', 'MimeType=text/x-vdocmd;', ''].join('\n');
}

export function registerLinux({ env = process.env, nodePath = process.execPath, run = defaultRun, log = console.log } = {}) {
  const apps = join(env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'applications');
  mkdirSync(apps, { recursive: true });
  const mimeDir = join(env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'mime', 'packages');
  mkdirSync(mimeDir, { recursive: true });
  writeFileSync(join(apps, 'vdocmd-open.desktop'), desktopEntry(nodePath));
  writeFileSync(join(mimeDir, 'vdocmd.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">\n  <mime-type type="text/x-vdocmd">\n    <comment>vdoc Markdown document</comment>\n    <glob pattern="*.vdocmd"/>\n  </mime-type>\n</mime-info>\n');
  run('update-mime-database', [dirname(mimeDir)]);
  run('update-desktop-database', [apps]);
  run('xdg-mime', ['default', 'vdocmd-open.desktop', 'text/x-vdocmd']);
  log('Registered .vdocmd for this user (vdocmd-open.desktop).');
}

export function unregisterLinux({ env = process.env, run = defaultRun, log = console.log } = {}) {
  const base = env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
  for (const f of [join(base, 'applications', 'vdocmd-open.desktop'), join(base, 'mime', 'packages', 'vdocmd.xml')]) if (existsSync(f)) rmSync(f, { force: true });
  run('update-mime-database', [join(base, 'mime')]);
  run('update-desktop-database', [join(base, 'applications')]);
  log('Unregistered .vdocmd for this user.');
}

function defaultRun(cmd, args) {
  try { execFileSync(cmd, args, { stdio: 'ignore' }); } catch { /* tool missing: files are still in place */ }
}

export async function registerCommand(action, opts = {}) {
  const platform = opts.platform || process.platform;
  if (platform === 'win32') return action === 'register' ? registerWindows(opts) : unregisterWindows(opts);
  if (platform === 'linux') return action === 'register' ? registerLinux(opts) : unregisterLinux(opts);
  throw new Error('vdocmd ' + action + ' is supported on Windows and Linux. On macOS, run: node bin/vdocmd.js open <file.vdocmd>');
}
