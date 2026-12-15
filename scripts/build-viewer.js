// Builds the single-file viewer and the sample pages.
//   npm run build
// Outputs (everything inlined; no network at view time):
//   dist/vdmd-viewer.html   empty viewer (drag-drop / Open / ?src=)
//   dist/design-review.html viewer + docs/samples/design-review.vdmd embedded
//   dist/sloppy-ai.html     viewer + docs/samples/sloppy-ai.vdmd embedded (unclosed-block banner)
//   dist/showcase.html      viewer + docs/samples/showcase.vdmd embedded (every V1.3 component)
//   dist/cheat-sheet.html   viewer + docs/samples/cheat-sheet.vdmd embedded (the SPEC cheat sheet)
//
//   node scripts/build-viewer.js --theme ./ocean.theme.json [--theme ...]
// inlines theme files into every page, so the themes travel with the HTML
// file (§9.2). Sample pages also embed the theme files their document names
// (NAME.theme.json next to the sample).
import { build, transform } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, statSync, cpSync, existsSync } from 'node:fs';
import { join, dirname, resolve, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { CSS_NAMED_COLORS, CORE_COLORS } from '../src/spans.js';
import { readThemeFile, fileThemeResolver } from '../src/themes-node.js';
import { render } from '../src/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const dist = join(root, 'dist');
const VERSION = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;

// Text placed inside <script> must not contain "</script" or "<!--" (which
// would end or confuse the HTML script-data state). We insert a private-use
// marker after "<" that the viewer removes again (see unescapeEmbedded in
// viewer/main.js). The marker never occurs in our inputs (checked below).
const MARK = '';
export function escapeEmbedded(text) {
  return String(text).replace(/<(\/script|!--)/gi, `<${MARK}$1`);
}

// JavaScript inlined as a *running* script: "<\/script" is equivalent inside
// strings/regexes/comments, which is the only place minified code contains it.
function escapeInlineJs(js) {
  return js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
}

const SAMPLES = [
  ['design-review.html', 'docs/samples/design-review.vdmd'],
  ['sloppy-ai.html', 'docs/samples/sloppy-ai.vdmd'],
  ['showcase.html', 'docs/samples/showcase.vdmd'],
  ['cheat-sheet.html', 'docs/samples/cheat-sheet.vdmd'],
];

// <script type="application/json" data-vd-theme-ref="REF"> holding a theme file.
function themeTag(ref, json) {
  const text = JSON.stringify(json);
  if (text.includes(MARK)) throw new Error(`theme ${ref} contains U+E000`);
  return `<script type="application/json" data-vd-theme-ref="${String(ref).replace(/[^\w./-]/g, '')}">${escapeEmbedded(text)}</script>`;
}

// Theme files a document names that exist next to it (document and sections).
function documentThemes(docPath, src) {
  const resolver = fileThemeResolver(docPath);
  const out = [];
  const res = render(src, { sanitize: false, themes: resolver });
  for (const r of res.themes) if (r.origin === 'file') out.push([r.ref, resolver(r.ref)]);
  return out;
}


// Content Security Policy: the template allows inline scripts only so the build
// can inline them; the built page allows exactly its own inline scripts (by
// SHA-256 hash) plus the mermaid bundle that the viewer runs on demand, and
// no eval. Anything a document could smuggle in has no matching hash.
const CSP_LOOSE = "script-src 'unsafe-inline' 'unsafe-eval'";
const sha256 = (text) => "'sha256-" + createHash('sha256').update(text, 'utf8').digest('base64') + "'";
export function strictCsp(html, extraScripts = []) {
  if (!html.includes(CSP_LOOSE)) throw new Error('viewer template: CSP script-src not found');
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const hashes = [...new Set([...inline, ...extraScripts].map(sha256))];
  return html.replace(CSP_LOOSE, "script-src " + hashes.join(' '));
}

// The page template for the split viewer. __VDMD_BASE__ is the file: URL of
// the folder that holds vdmd-viewer.js, vdmd-viewer.css and vdmd-mermaid.js.
export function litePage(template, version) {
  const out = template
    .replace(CSP_LOOSE, 'script-src file:')
    .replace("style-src 'unsafe-inline'", "style-src 'unsafe-inline' file:")
    .replace(/<style>\s*\/\*VDMD_CSS\*\/\s*<\/style>/, '<link rel="stylesheet" href="__VDMD_BASE__vdmd-viewer.css">')
    .replace('<!--VDMD_MERMAID-->', '<script type="text/plain" id="vdmd-mermaid" data-src="__VDMD_BASE__vdmd-mermaid.js"><\/script>')
    .replace(/<script>\s*\/\*VDMD_JS\*\/\s*<\/script>/, '<script src="__VDMD_BASE__vdmd-viewer.js"><\/script>')
    .replaceAll('<!--VDMD_VERSION-->', version);
  if (/VDMD_(CSS|JS|MERMAID)/.test(out)) throw new Error('lite page template: a placeholder was not replaced');
  return out;
}

// write: false returns the pages in memory ({ name, html }) without touching dist/.
export async function buildViewer({ quiet = false, themes = [], write: toDisk = true, documents = null, capture = null } = {}) {
  const log = quiet ? () => {} : (...a) => console.log(...a);
  if (toDisk) mkdirSync(dist, { recursive: true });
// Sample images sit next to the built pages, so relative image paths resolve.
if (toDisk && existsSync(join(root, 'docs/samples/images'))) cpSync(join(root, 'docs/samples/images'), join(dist, 'images'), { recursive: true });

  const js = await build({
    entryPoints: [join(root, 'viewer/main.js')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    minify: true,
    legalComments: 'none',
    write: false,
    logLevel: 'warning',
  });
  const jsText = escapeInlineJs(js.outputFiles[0].text);

  // Literal CSS named colors for spans (§7.2): generated rules, never inline styles.
  const colorCss = [...CSS_NAMED_COLORS]
    .filter((c) => !(c in CORE_COLORS))
    .map((c) => `.vd-span[data-color="${c}"]{--vd-span-color:${c}}`)
    .join('\n');
  const css = await transform(readFileSync(join(root, 'viewer/styles.css'), 'utf8') + '\n' + colorCss, { loader: 'css', minify: true });

  const mermaidPath = require.resolve('mermaid/dist/mermaid.min.js');
  const mermaidJs = readFileSync(mermaidPath, 'utf8');
  if (mermaidJs.includes(MARK)) throw new Error('mermaid bundle contains the escape marker U+E000');
  const mermaidTag = `<script type="text/plain" id="vdmd-mermaid">${escapeEmbedded(mermaidJs)}</script>`;

  const template = readFileSync(join(root, 'viewer/index.html'), 'utf8');
  const globalThemes = themes.map((f) => [basename(f).replace(/(\.theme)?\.json$/i, '').toLowerCase(), readThemeFile(f)]);
  // CSP hashes are taken from the page before any document is embedded, so
  // nothing a document contains can ever be counted as an allowed script.
  const shell = strictCsp(template
      .replace('/*VDMD_CSS*/', () => css.code)
      .replace('<!--VDMD_MERMAID-->', () => mermaidTag)
      .replace('/*VDMD_JS*/', () => jsText)
      .replaceAll('<!--VDMD_VERSION-->', () => VERSION), [mermaidJs]);
  const page = (sourceTag, docThemes = []) =>
    shell.replace('<!--VDMD_SOURCE-->', () => [...globalThemes, ...docThemes].map(([r, j]) => themeTag(r, j) + '\n').join('') + sourceTag);

  const outputs = [];
  const write = (name, html) => {
    if (!toDisk) {
      outputs.push({ name, bytes: html.length, html });
      return;
    }
    const p = join(dist, name);
    writeFileSync(p, html);
    outputs.push({ name, bytes: statSync(p).size });
  };

  if (documents) {
    for (const d of documents) {
      let html = page(`<script type="text/vdmd" id="vdmd-src" data-name="${basename(d.path).replace(/["<>]/g, '')}">
${escapeEmbedded(d.src)}</script>`, documentThemes(d.path, d.src));
      if (d.head) html = html.replace('</head>', () => d.head + String.fromCharCode(10) + '</head>');
      capture(html);
    }
    return outputs;
  }
  write('vdmd-viewer.html', page(''));
  // Split viewer for the fast Windows launcher (vdmd-open.exe): static script,
  // styles and mermaid files that stay in the install folder, plus a small page
  // template that the launcher fills with one document. Only the small page is
  // written per open, so nothing large is rewritten (or rescanned) each time.
  if (toDisk) {
    writeFileSync(join(dist, 'vdmd-viewer.js'), js.outputFiles[0].text);
    writeFileSync(join(dist, 'vdmd-viewer.css'), css.code);
    writeFileSync(join(dist, 'vdmd-mermaid.js'), mermaidJs);
    writeFileSync(join(dist, 'vdmd-page.html'), litePage(template, VERSION));
  }
  for (const [name, rel] of SAMPLES) {
    const src = readFileSync(join(root, rel), 'utf8');
    if (src.includes(MARK)) throw new Error(`${rel} contains U+E000`);
    const file = rel.split('/').pop();
    write(name, page(`<script type="text/vdmd" id="vdmd-src" data-name="${file}">\n${escapeEmbedded(src)}</script>`, documentThemes(join(root, rel), src)));
  }
  for (const o of outputs) log(`dist/${o.name}  ${(o.bytes / 1024).toFixed(0)} KB`);
  log(`  (viewer JS ${(jsText.length / 1024).toFixed(0)} KB, CSS ${(css.code.length / 1024).toFixed(0)} KB, mermaid ${(mermaidJs.length / 1024).toFixed(0)} KB)`);
  return outputs;
}

// Builds one self-contained page for a single document, the same way the
// sample pages are built: the viewer with the document embedded, plus the
// theme files the document names (read from next to the document).
// `head` is inserted before </head> (used by `vdmd open --watch`).
export async function buildDocumentPage(docPath, { head = '' } = {}) {
  const abs = resolve(docPath);
  const src = readFileSync(abs, 'utf8');
  if (src.includes(MARK)) throw new Error(`${docPath} contains U+E000`);
  let pageHtml = '';
  await buildViewer({
    quiet: true,
    write: false,
    documents: [{ name: 'page.html', path: abs, src, head }],
    capture: (html) => { pageHtml = html; },
  });
  return pageHtml;
}

const isMain = process.argv[1] && resolve(fileURLToPath(import.meta.url)).toLowerCase() === resolve(process.argv[1]).toLowerCase();
if (isMain) {
  const args = process.argv.slice(2);
  const themes = [];
  for (let i = 0; i < args.length; i++) if (args[i] === '--theme' && args[i + 1]) themes.push(args[++i]);
  buildViewer({ themes }).catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
