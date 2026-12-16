// Node side of vdocmd extensions (V2 stage 1): reads extension folders for the
// operator build (scripts/build-viewer.js) and gives lint/render in Node the
// built-in registry. Reading a folder never runs its code.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateManifest, createRegistry, UNSAFE_EXT_CSS } from './extensions.js';

export const BUILTIN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'extensions');

// Reads and checks one extension folder. Throws with every problem listed.
//   -> { dir, manifest, entryPath, css, source }
export function readExtensionDir(dir, { source = 'operator' } = {}) {
  const abs = resolve(dir);
  const mpath = join(abs, 'vdocmd-extension.json');
  if (!existsSync(mpath)) throw new Error(abs + ': no vdocmd-extension.json');
  let raw;
  try {
    raw = JSON.parse(readFileSync(mpath, 'utf8'));
  } catch (e) {
    throw new Error(mpath + ': ' + e.message);
  }
  const v = validateManifest(raw, { source });
  if (!v.ok) throw new Error(mpath + ':\n  - ' + v.errors.join('\n  - '));
  const m = v.manifest;
  if (basename(abs) !== m.name) throw new Error(abs + ': the folder name must be the extension name "' + m.name + '"');
  const entryPath = join(abs, m.entry);
  if (!existsSync(entryPath) || !statSync(entryPath).isFile()) throw new Error(abs + ': entry ' + m.entry + ' not found');
  let css = '';
  if (m.style) {
    const sp = join(abs, m.style);
    if (!existsSync(sp)) throw new Error(abs + ': style ' + m.style + ' not found');
    css = readFileSync(sp, 'utf8');
    if (UNSAFE_EXT_CSS.test(css)) throw new Error(sp + ': extension CSS may not load anything (no @import, url(), image-set() or expression())');
  }
  return { dir: abs, manifest: m, entryPath, css, source };
}

export function builtinExtensionDirs() {
  if (!existsSync(BUILTIN_DIR)) return [];
  return readdirSync(BUILTIN_DIR)
    .filter((n) => existsSync(join(BUILTIN_DIR, n, 'vdocmd-extension.json')))
    .sort()
    .map((n) => join(BUILTIN_DIR, n));
}

export function readBuiltinExtensions() {
  return builtinExtensionDirs().map((d) => readExtensionDir(d, { source: 'builtin' }));
}

// The registry lint and render use in Node by default: the built-ins.
export function builtinRegistry() {
  return createRegistry(readBuiltinExtensions().map((e) => ({ manifest: e.manifest, source: e.source })), { allowLocalExtensions: 'on' });
}
