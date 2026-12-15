# Extensions and custom themes (V2 proposal)

**Status: Proposal, not implemented.** Nothing here is in vdmd 0.1.x. It records the rules that are already agreed, the design built on them, and the questions still open.

## 1. Rules (agreed)

1. **Themes stay pure data.** A theme is a validated `*.theme.json` of tokens and never CSS. Themes are allowed everywhere. A theme added with *Settings > Add theme file* stays in that person's browser and is never uploaded.
2. **Extensions run code, so they never load from content.** Code never comes from a document, a link, a URL parameter (`?src=` or any other) or a user upload on a hosted viewer (GitHub Pages, a future vdmd.com, a company's cloud service).
3. **Extension code comes from exactly three places:**
   - the operator's own build of the viewer (a company hosting vdmd bundles company-wide extensions into its deployment);
   - the local browser extension;
   - the local launcher or CLI on the person's machine.
4. **Documents name extensions and nothing more.** A block such as `::: acme-chart key=value` uses the existing block syntax and props. If the extension is not installed, the block is a plain placeholder card with a lint warning, and nothing runs.
5. **Operators can switch local additions off.** A hosted viewer has settings to disable local themes, local extensions or both.

The V1 principles still hold: readable raw text, prior-art syntax, no HTML escape hatch in documents, GitHub-safe, and no migration paths or aliases while vdmd is pre-release.

## 2. Themes

There's no change to the theme format (SPEC §9). This section only pins down where themes come from:

| Source | Scope | Can an operator turn it off? |
|---|---|---|
| Built-in themes | everyone | no |
| Operator themes bundled into the build | everyone on that viewer | n/a (the operator chose them) |
| Theme file next to the document (`theme: brand`) | that document | no (it is data and already validated) |
| *Add theme file* in Settings | that browser only (local storage) | yes: `allowLocalThemes: false` |

A theme never carries CSS, so a theme from any source is at worst ugly, never active.

## 3. Document syntax

An extension block is an ordinary `:::` block whose name contains a hyphen:

```text
::: acme-chart kind=bar y=Revenue
### Revenue by quarter

| Quarter | Revenue |
|---|---|
| Q1 | 1.1 |
| Q2 | 1.25 |
:::
```

- **The name must contain a hyphen.** This is the rule HTML custom elements use (`<acme-chart>`). V1 block names never contain a hyphen, so an extension can never shadow a built-in block, and adding a built-in later can never break an extension. Names match `[a-z][a-z0-9]*(-[a-z0-9]+)+`.
- **The first segment is the namespace.** In `acme-chart`, that's `acme`. `vd-` and `vdmd-` are reserved for official extensions. There's no central registry; a company uses its own short prefix.
- **Props are the usual `key=value` opener options.** The body is ordinary Markdown: headings for titles, `+++` for children, tables for data. An extension reads the parsed body; it never reads raw HTML, because documents still have none.
- **The document gives no version and no location.** It names the block and nothing else (rule 4), so there's never a URL to fetch.
- **On GitHub and in any plain Markdown viewer** the block reads as text: the opener line, a heading and a table. The data stays readable without vdmd.

### When the extension is missing

The block renders like V1's unknown-block container:

- a card with the title from the body heading and the chip "acme-chart: extension not installed";
- below it, the body rendered as normal sanitized Markdown, so the table is still visible;
- lint warning **W601** (`acme-chart is not installed; shown as plain content`).

`vdmd fmt` keeps the opener exactly as written, unknown props included, so a missing extension never loses data.

## 4. Where code may come from

| Source | Who installs it | How it reaches the page |
|---|---|---|
| Operator build | whoever deploys the viewer | bundled at build time; each script's SHA-256 is in the page CSP |
| Browser extension | the person, in the extension's options page | stored in the browser extension; runs only in the extension's sandbox page (see §6.2) |
| Launcher or CLI | the person, with `vdmd ext add` | copied into the generated page; hashes added to that page's CSP |

**Never** (enforced in code, with a test for each path):

- a document (no `<script>`, URL, import or "install from" field exists in the syntax);
- `?src=` or any other URL parameter;
- drag-and-drop or *Open* on any viewer, local or hosted (a `.js` or extension package dropped on a page is refused like any other non-document file);
- a network fetch at render time.

## 5. Extension package

An extension is a folder (or a .zip of one):

```text
acme-chart/
  vdmd-extension.json
  acme-chart.js
  acme-chart.css      (optional; applied inside the block's shadow root only)
```

```json
{
  "name": "acme-chart",
  "version": "1.2.0",
  "vdmdApi": 2,
  "description": "Bar and line charts from a Markdown table",
  "entry": "acme-chart.js",
  "style": "acme-chart.css",
  "isolation": "shadow",
  "props": {
    "kind": { "type": "enum", "values": ["bar", "line"], "default": "bar" },
    "y": { "type": "string", "pattern": "^[\\w ]{1,40}$" },
    "height": { "type": "integer", "min": 80, "max": 800, "default": 240 }
  },
  "body": ["title", "table"]
}
```

- **`props` is the schema.** The vdmd core checks every opener value against it before any extension code runs. Unknown props get W202, bad values W204, out-of-range numbers W203: the same codes and the same behaviour as built-in blocks. The extension only ever sees typed, validated values. Prop types are `string` (with an optional `pattern`), `integer`, `number`, `boolean` and `enum`.
- **`body`** says which parsed parts the extension wants: `title`, `table` (rows of cell text), `list`, `children` (from `+++`) and `markdown` (the already-sanitized rendered body).
- **`version`** is semver for the extension itself. **`vdmdApi`** is the major version of the extension API. A mismatch means the block shows the placeholder with **W604** (`acme-chart needs vdmd API 3`).

The entry is an ES module with one export:

```js
export function render(block, ui) {
  // block: { props, title, table, list, children, markdown, theme, mode }
  // ui: h(), text(), svg(), on(el, event, fn), resize()
  const rows = block.table ? block.table.rows : [];
  return ui.svg('svg', { viewBox: '0 0 300 120', role: 'img', 'aria-label': block.title || 'Chart' },
    rows.map((r, i) => ui.svg('rect', { x: i * 40, y: 120 - Number(r[1]) * 50, width: 30, height: Number(r[1]) * 50 })));
}
```

## 6. Rendering and security model

### 6.1 Shadow mode (default; operator and launcher extensions)

- The core creates a `<vd-ext data-name="acme-chart">` host with a **closed shadow root**, calls `render()` and puts the returned nodes inside that root.
- **Output is sanitized.** `render()` returns nodes built with `ui.h()` and `ui.svg()`. The core passes them through DOMPurify with the V1 document config plus the SVG profile. No `script`, `style` element, `foreignObject`, `on*` attribute or script URL survives. Event handlers are attached with `ui.on()`, never as attributes. If `render()` returns a string, it's sanitized the same way (the string is never trusted).
- **CSS stays inside the block.** `style` is applied as a constructable stylesheet in that shadow root only. It can't restyle the page, the toolbar or other blocks. Theme tokens are available as CSS variables (`--vd-accent` and others), so extensions follow the theme and dark mode.
- **CSP stays strict.** Bundled or embedded extension scripts are allowed only by SHA-256 hash, the same way the viewer and Mermaid are in 0.1.1. There's still no `unsafe-inline` and no `unsafe-eval`, and `connect-src` gains nothing. An extension that needs `eval` or the network doesn't load (see open questions).
- **Failures are contained.** An exception or a render longer than 2 s gives the placeholder card with **W602** (`acme-chart failed: <message>`). The rest of the document renders normally.

### 6.2 Frame mode (`"isolation": "frame"`; always used for browser-extension extensions)

- The block becomes an `<iframe sandbox="allow-scripts">`, **without** `allow-same-origin`. It has an opaque origin, no access to the viewer page, cookies or storage, no top navigation, no popups and no forms.
- Data goes in once with `postMessage` (the same `block` object as in shadow mode, as plain data). Only a requested height comes back. The viewer ignores every other message and checks `event.source`.
- The frame's own CSP is `default-src 'none'; script-src` (the extension's hash or its packaged file)`; style-src 'unsafe-inline'; img-src data:`, so it has no network either.
- **In the browser extension**, the frame is a page listed under `sandbox` in the extension manifest. Chrome lets locally added code run there without extension APIs, which keeps the store's "no remotely hosted code" policy: the browser extension's own code stays fixed, and code the person adds runs only in that sandbox.

### 6.3 What an extension can never do

It can't read or change the document text, other blocks, the toolbar, Settings, local storage, themes or the URL. It can't add page-level CSS, start a request (both the CSP and the sandbox block it), or run because of anything a document says other than its own name in a block.

## 7. Registering local extensions

**Launcher and CLI**

```sh
vdmd ext add ./acme-chart        # copies the folder, records its SHA-256
vdmd ext list
vdmd ext remove acme-chart
```

- Extensions live in `~/.local/share/vdmd/extensions/` (macOS and Linux) and `%LOCALAPPDATA%\vdmd\extensions\` (Windows).
- When a document is opened, the launcher embeds **only the extensions that document names**, checks each file against its recorded hash, and adds those hashes to the generated page's CSP.
- A changed file is refused with **W606** (`acme-chart changed since it was added; run vdmd ext add again`).
- The Windows launcher (vdmd-open.exe), `vdmd.sh` and `vdmd open` all share one folder layout.

**Browser extension**

- The options page gets an *Extensions* list: **Add folder or .zip**, an on/off switch per extension, and *Remove*.
- Packages are stored in the browser extension's storage with their hashes.
- Added extensions always run in frame mode (§6.2).
- Nothing is ever added from a web page; the options page is the only way in.

**Operator build**

```json
{
  "extensions": ["./extensions/acme-chart", "./extensions/acme-roadmap"],
  "themes": ["./themes/acme.theme.json"],
  "allowLocalThemes": true,
  "allowLocalExtensions": false
}
```

`vdmd build --config vdmd.config.json` writes the viewer with these extensions bundled and hashed into the CSP. The settings are fixed in the built page, so a document or a URL can't change them.

## 8. Operator settings (rule 5)

| Setting | Default | Effect when `false` |
|---|---|---|
| `allowLocalThemes` | `true` | *Add theme file* is hidden, and themes stored in the browser are ignored on this viewer. |
| `allowLocalExtensions` | `true` | The page carries `<meta name="vdmd-local-extensions" content="off">`, and the browser extension doesn't run local extensions on that page. Their blocks show the placeholder with **W605** (`local extensions are turned off on this viewer`). |

Operator-bundled extensions are always on: the operator chose them.

**Name conflicts.** If two sources provide the same name, the operator's build wins over local extensions, with lint **W603** (`two extensions named acme-chart; using the viewer's own`).

## 9. Lint codes (new)

| Code | Meaning |
|---|---|
| W601 | extension not installed; shown as plain content |
| W602 | extension failed or timed out |
| W603 | two sources provide the same extension name |
| W604 | extension needs a different vdmd API version |
| W605 | local extensions are turned off on this viewer |
| W606 | local extension file changed since it was added |

## 10. Not in V2

- **Inline (span) extensions.** `[x]{.acme-tag}` stays a theme class word.
- **Network access, `eval` and WebAssembly for extensions.**
- **A public registry or install-from-URL.**
- **Extensions that change parsing**, such as new syntax or new fence types.

## 11. Open questions

1. **Network.** Should an operator be able to grant an extension specific origins (added to `connect-src`) for live data, or stay offline-only in V2?
2. **WebAssembly.** Allow `'wasm-unsafe-eval'` for operator-bundled extensions only, as an explicit per-extension flag?
3. **Default for `allowLocalExtensions` on vdmd's own hosted site.** On (the person's own code, in a sandbox) or off?
4. **Signing.** Are recorded SHA-256 hashes enough for local installs, or should operator bundles be signed?
5. **Shadow vs frame default for operator extensions.** Shadow is lighter and themes cleanly; frame is stronger isolation. Should operators be allowed to force frame mode for every extension?
6. **Printing and export.** Frame-mode blocks don't print with the page. Should extensions provide a static SVG or text fallback for print and for `vdmd` HTML export?
7. **Firefox and Safari.** Confirm that sandboxed extension pages work the same way before the browser extension supports them.
