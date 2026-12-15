// Node-only theme loading for the CLI and the viewer build (§9.2, §9.3).
//   fileThemeResolver(docPath) -> resolver(ref) for render()/lint()
//   readThemeFile(path)        -> parsed JSON (throws on bad JSON)
// `theme: brand` reads brand.theme.json next to the document;
// `theme: ./themes/brand` reads ./themes/brand.theme.json. A path must stay
// inside the document's folder tree (also after following symlinks). Nothing
// is fetched over the network.
import { readFileSync, existsSync, realpathSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute, sep } from 'node:path';

function inside(dir, p) {
  const r = relative(dir, p);
  return r !== '' && !r.startsWith('..' + sep) && r !== '..' && !isAbsolute(r);
}

export function readThemeFile(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, ''));
  } catch (e) {
    throw new Error(`cannot read ${path}: ${e.message}`);
  }
}

export function themeFilePath(docDir, ref) {
  const dir = resolve(docDir);
  const rel = String(ref).startsWith('./') ? String(ref) : `./${ref}`;
  const p = resolve(dir, `${rel}.theme.json`);
  if (!inside(dir, p) || !existsSync(p)) return null;
  if (!inside(realpathSync(dir), realpathSync(p))) return null;
  return p;
}

export function fileThemeResolver(docPath) {
  const dir = dirname(resolve(docPath));
  return (ref) => {
    const p = themeFilePath(dir, ref);
    return p ? readThemeFile(p) : null;
  };
}
