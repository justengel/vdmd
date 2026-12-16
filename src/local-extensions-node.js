// Local vdocmd extensions on this machine (V2 stage 2, proposal §7).
//   vdocmd ext pack <folder>            -> NAME.vdocmd-ext.json (one file: manifest, bundled code, css)
//   vdocmd ext add <folder | NAME.vdocmd-ext.json>
//   vdocmd ext list | vdocmd ext remove <name>
// Installed extensions live in one folder per extension under
//   %LOCALAPPDATA%\vdocmd-extensions\   (Windows)
//   $XDG_DATA_HOME/vdocmd-extensions/   or ~/.local/share/vdocmd-extensions/ (macOS, Linux)
// (VDOCMD_EXTENSIONS_DIR overrides it). Each folder holds entry.json (the
// registry entry: manifest, css, SHA-256), code.js (the bundled code) and
// sha256 (the recorded hash). It sits beside, not inside, the install folder,
// so reinstalling vdocmd keeps it. Adding never runs the code.
// When a page is built for a document (vdocmd open), only the extensions the
// document names are embedded, each checked against its recorded hash; a
// changed file is left out and shows W606.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { validateManifest, isExtensionName, UNSAFE_EXT_CSS, EXT_API } from './extensions.js';

export const PACKAGE_FORMAT = 'vdocmd-extension-package/1';
const sha = (text) => 'sha256-' + createHash('sha256').update(text, 'utf8').digest('base64');

export function extensionsDir(env = process.env, platform = process.platform) {
  if (env.VDOCMD_EXTENSIONS_DIR) return resolve(env.VDOCMD_EXTENSIONS_DIR);
  if (platform === 'win32') return join(env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'vdocmd-extensions');
  return join(env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'vdocmd-extensions');
}

// Checks a package object (from pack or a .vdocmd-ext.json file). Never runs code.
export function checkPackage(pkg) {
  if (!pkg || typeof pkg !== 'object' || pkg.format !== PACKAGE_FORMAT) throw new Error('not a vdocmd extension package (format ' + PACKAGE_FORMAT + ')');
  const v = validateManifest(pkg.manifest, { source: 'local' });
  if (!v.ok) throw new Error('manifest:\n  - ' + v.errors.join('\n  - '));
  if (v.manifest.vdocmdApi !== EXT_API) throw new Error(v.manifest.name + ' needs vdocmd API ' + v.manifest.vdocmdApi + '; this vdocmd has API ' + EXT_API);
  if (typeof pkg.code !== 'string' || !pkg.code || pkg.code.length > 5e6) throw new Error('code must be text');
  if (/<\/script|<!--|\ue000/i.test(pkg.code)) throw new Error('code may not contain "<\/script", "<!--" or U+E000');
  const css = typeof pkg.css === 'string' ? pkg.css : '';
  if (UNSAFE_EXT_CSS.test(css)) throw new Error('extension CSS may not load anything');
  return { manifest: { ...v.manifest, isolation: 'frame' }, code: pkg.code, css };
}

export async function packExtension(dir) {
  const { readExtensionDir } = await import('./extensions-node.js');
  const { bundleExtension } = await import('../scripts/build-viewer.js');
  const e = readExtensionDir(dir, { source: 'local' });
  const code = await bundleExtension(e);
  return checkPackage({ format: PACKAGE_FORMAT, manifest: e.manifest, code, css: e.css }) && { format: PACKAGE_FORMAT, manifest: e.manifest, code, css: e.css };
}

async function readPackageFrom(path) {
  const abs = resolve(path);
  if (existsSync(abs) && statSync(abs).isDirectory()) return packExtension(abs);
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(abs, 'utf8'));
  } catch (e) {
    throw new Error(abs + ': ' + e.message);
  }
  return pkg;
}

// One name means one syntax: adding a different extension under a name that
// is already installed is refused; replace: true updates it on purpose.
export async function addExtension(path, { dir = extensionsDir(), replace = false } = {}) {
  const p = checkPackage(await readPackageFrom(path));
  const name = p.manifest.name;
  if (!replace && existsSync(join(dir, name, 'entry.json'))) {
    const cur = readInstalled(name, { dir });
    if (!cur.entry || cur.entry.hash !== sha(p.code)) throw new Error(name + ' is already installed; give your extension its own name, or run vdocmd ext add --replace to update it');
  }
  const hash = sha(p.code);
  const target = join(dir, name);
  mkdirSync(target, { recursive: true });
  writeFileSync(join(target, 'code.js'), p.code);
  writeFileSync(join(target, 'sha256'), hash + '\n');
  writeFileSync(join(target, 'entry.json'), JSON.stringify({ manifest: p.manifest, css: p.css, hash }) + '\n');
  return { name, version: p.manifest.version, hash, dir: target };
}

export function listExtensions({ dir = extensionsDir() } = {}) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => isExtensionName(n) && existsSync(join(dir, n, 'entry.json'))).sort().map((n) => {
    const r = readInstalled(n, { dir });
    return { name: n, version: r.entry ? r.entry.manifest.version : '?', changed: r.changed, ok: !!r.entry };
  });
}

export function removeExtension(name, { dir = extensionsDir() } = {}) {
  if (!isExtensionName(name)) throw new Error('not an extension name: ' + name);
  const target = join(dir, name);
  if (!existsSync(join(target, 'entry.json'))) throw new Error(name + ' is not installed');
  rmSync(target, { recursive: true, force: true });
}

// -> { entry, code, changed } for one installed extension (entry null when unreadable)
export function readInstalled(name, { dir = extensionsDir() } = {}) {
  try {
    const entry = JSON.parse(readFileSync(join(dir, name, 'entry.json'), 'utf8'));
    const recorded = readFileSync(join(dir, name, 'sha256'), 'utf8').trim();
    const code = readFileSync(join(dir, name, 'code.js'), 'utf8');
    const v = validateManifest(entry.manifest, { source: 'local' });
    if (!v.ok || v.manifest.name !== name || entry.hash !== recorded) return { entry: null, code: null, changed: true };
    const changed = sha(code) !== recorded || /<\/script|<!--|\ue000/i.test(code);
    return { entry: { manifest: { ...v.manifest, isolation: 'frame' }, css: typeof entry.css === 'string' ? entry.css : '', hash: recorded }, code: changed ? null : code, changed };
  } catch {
    return { entry: null, code: null, changed: false };
  }
}

// Extension names a document's ::: openers use (block name or block=NAME).
export function documentExtensionNames(src) {
  const names = new Set();
  for (const m of String(src).matchAll(/^[ \t]{0,3}:{3,}[ \t]*\{?[ \t]*(?:block=)?([a-z][a-z0-9]*(?:-[a-z0-9]+)+)\b/gm)) names.add(m[1]);
  return [...names];
}

// Head tags and CSP hashes for the local extensions a document names.
export function localPageParts(src, { dir = extensionsDir() } = {}) {
  const list = [];
  const holders = [];
  const hashes = [];
  for (const name of documentExtensionNames(src)) {
    if (!existsSync(join(dir, name, 'entry.json'))) continue;
    const r = readInstalled(name, { dir });
    if (!r.entry) continue;
    list.push({ ...r.entry, changed: r.changed });
    if (r.code != null) {
      holders.push('<script type="text/plain" id="vdocmd-local-code-' + name + '">' + r.code + '<\/script>');
      hashes.push("'" + r.entry.hash + "'");
    }
  }
  if (!list.length) return null;
  const json = JSON.stringify(list).replace(/<\/script|<!--/gi, (m) => m.replace('<', '\\u003c'));
  return { head: '<script type="application/json" id="vdocmd-local-extensions">' + json + '<\/script>\n' + holders.join('\n'), hashes };
}
