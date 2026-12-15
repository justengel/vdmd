#!/usr/bin/env node
// vdmd CLI
//   vdmd fmt <file> [--write]
//   vdmd lint <file> [--theme FILE]
//   vdmd lint <NAME.theme.json>          check a theme file (§9.2)
//   vdmd render <file> [--theme FILE] [-o out.html]
// Themes named in front matter are read from NAME.theme.json next to the
// document (or a ./relative path inside its folder); --theme names a file
// directly and overrides the document's `theme:`.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fmt, lint, render } from '../src/index.js';
import { isError } from '../src/lint.js';
import { fileThemeResolver, readThemeFile } from '../src/themes-node.js';
import { validateTheme } from '../src/themes.js';

const USAGE = `usage:
  vdmd fmt <file> [--write]
  vdmd lint <file> [--theme FILE]
  vdmd lint <NAME.theme.json>
  vdmd render <file> [--theme FILE] [-o out.html]`;

function main(argv) {
  const [cmd, ...rest] = argv;
  const flags = new Set();
  let out = null;
  let themeFile = null;
  const files = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '-o' || rest[i] === '--out') out = rest[++i];
    else if (rest[i] === '--theme') themeFile = rest[++i];
    else if (rest[i].startsWith('-')) flags.add(rest[i]);
    else files.push(rest[i]);
  }
  const file = files[0];
  if (!cmd || !file || !['fmt', 'lint', 'render'].includes(cmd) || (rest.includes('--theme') && !themeFile)) {
    process.stderr.write(USAGE + '\n');
    return 2;
  }
  if (cmd === 'lint' && /\.theme\.json$/i.test(file)) {
    let json;
    try {
      json = readThemeFile(file);
    } catch (e) {
      process.stdout.write(`${file}: W217 ${e.message}\n`);
      return 1;
    }
    const { warnings } = validateTheme(json);
    for (const m of warnings) process.stdout.write(`${file}: W217 ${m}\n`);
    return 0;
  }
  let src;
  try {
    src = readFileSync(file, 'utf8');
  } catch (e) {
    process.stderr.write(`vdmd: cannot read ${file}: ${e.message}\n`);
    return 2;
  }
  if (cmd === 'fmt') {
    const res = fmt(src);
    if (flags.has('--write')) {
      if (res !== src) writeFileSync(file, res);
    } else process.stdout.write(res);
    return 0;
  }
  const opts = { themes: fileThemeResolver(file) };
  if (themeFile) {
    let json;
    try {
      json = readThemeFile(themeFile);
    } catch (e) {
      process.stderr.write(`vdmd: ${e.message}\n`);
      return 2;
    }
    const ref = basename(themeFile).replace(/\.theme\.json$/i, '').replace(/\.json$/i, '').toLowerCase().replace(/[^\w-]/g, '-') || 'theme';
    const near = opts.themes;
    opts.theme = ref;
    opts.themes = (r) => (r === ref ? json : near(r));
  }
  if (cmd === 'lint') {
    const ws = lint(src, opts);
    for (const w of ws) process.stdout.write(`${file}:${w.line} ${w.code} ${w.message}\n`);
    return ws.some(isError) ? 1 : 0;
  }
  const { html } = render(src, opts);
  if (out) writeFileSync(out, html);
  else process.stdout.write(html);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
