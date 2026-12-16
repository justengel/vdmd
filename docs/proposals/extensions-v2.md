# Extensions and custom themes (V2 proposal)

**Status: Stages 1 and 2 implemented (Dec 15, 2026).** Section 14 records stage 2, Justin's decisions from that round and what is still open. Stage 1 is the core extension API and registry, built-in and operator extensions, operator settings, the placeholder and lint codes W601-W606, and the built-in `vd-chart` sample (SPEC §14). Stage 2 is local extensions from the launcher, the CLI and the browser extension (§7), the per-site opt-in and W605/W606 in practice. Nothing here is in a release yet. §13 records how stage 1 was built and what changed from the design.

## 1. Rules (agreed)

1. **Themes stay pure data.** A theme is a validated `*.theme.json` of tokens and never CSS. Themes are allowed everywhere. A theme added with *Settings > Add theme file* stays in that person's browser and is never uploaded.
2. **Extensions run code, so they never load from content.** Code never comes from a document, a link, a URL parameter (`?src=` or any other) or a user upload on a hosted viewer (GitHub Pages, a future vdocmd.com, a company's cloud service).
3. **Extension code comes from exactly three places:**
   - the operator's own build of the viewer (a company hosting vdocmd bundles company-wide extensions into its deployment);
   - the local browser extension;
   - the local launcher or CLI on the person's machine.
4. **Documents name extensions and nothing more.** A block such as `::: acme-chart key=value` uses the existing block syntax and props. If the extension is not installed, the block is a plain placeholder card with a lint warning, and nothing runs.
5. **Operators can switch local additions off.** A hosted viewer has settings to disable local themes, local extensions or both.

The V1 principles still hold: readable raw text, prior-art syntax, no HTML escape hatch in documents, GitHub-safe, and no migration paths or aliases while vdocmd is pre-release.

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
- **The first segment is the namespace.** In `acme-chart`, that's `acme`. `vd-` and `vdocmd-` are reserved for extensions that live in the vdocmd repo (§9.2). There's no central registry; a company uses its own short prefix.
- **Props are the usual `key=value` opener options.** The body is ordinary Markdown: headings for titles, `+++` for children, tables for data. An extension reads the parsed body; it never reads raw HTML, because documents still have none.
- **The document gives no version and no location.** It names the block and nothing else (rule 4), so there's never a URL to fetch.
- **On GitHub and in any plain Markdown viewer** the block reads as text: the opener line, a heading and a table. The data stays readable without vdocmd.

### When the extension is missing

The block renders like V1's unknown-block container:

- a card with the title from the body heading and the chip "acme-chart: extension not installed";
- below it, the body rendered as normal sanitized Markdown, so the table is still visible;
- lint warning **W601** (`acme-chart is not installed; shown as plain content`).

`vdocmd fmt` keeps the opener exactly as written, unknown props included, so a missing extension never loses data.

## 4. Where code may come from

| Source | Who installs it | How it reaches the page |
|---|---|---|
| Operator build | whoever deploys the viewer | bundled at build time; each script's SHA-256 is in the page CSP |
| Browser extension | the person, in the extension's options page | stored in the browser extension; runs only in the extension's sandbox page (see §6.2) |
| Launcher or CLI | the person, with `vdocmd ext add` | copied into the generated page; hashes added to that page's CSP |

**Never** (enforced in code, with a test for each path):

- a document (no `<script>`, URL, import or "install from" field exists in the syntax);
- `?src=` or any other URL parameter;
- drag-and-drop or *Open* on any viewer, local or hosted (a `.js` or extension package dropped on a page is refused like any other non-document file);
- a network fetch at render time.

## 5. Extension package

An extension is a folder (or a .zip of one):

```text
acme-chart/
  vdocmd-extension.json
  acme-chart.js
  acme-chart.css      (optional; applied inside the block's shadow root only)
```

```json
{
  "name": "acme-chart",
  "version": "1.2.0",
  "vdocmdApi": 2,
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

- **`props` is the schema.** The vdocmd core checks every opener value against it before any extension code runs. Unknown props get W202, bad values W204, out-of-range numbers W203: the same codes and the same behaviour as built-in blocks. The extension only ever sees typed, validated values. Prop types are `string` (with an optional `pattern`), `integer`, `number`, `boolean` and `enum`.
- **`body`** says which parsed parts the extension wants: `title`, `table` (rows of cell text), `list`, `children` (from `+++`) and `markdown` (the already-sanitized rendered body).
- **`version`** is semver for the extension itself. **`vdocmdApi`** is the major version of the extension API. A mismatch means the block shows the placeholder with **W604** (`acme-chart needs vdocmd API 3`).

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
- **In the browser extension**, the frame is a page listed under `sandbox` in the extension manifest. Sandboxed pages have no access to extension APIs and have their own CSP. The browser extension's own code stays fixed; only code the person picked runs, and it runs only in that sandbox. Whether the Chrome Web Store accepts this is still open (§12, question 7).

### 6.3 What an extension can never do

It can't read or change the document text, other blocks, the toolbar, Settings, local storage, themes or the URL. It can't add page-level CSS, start a request (both the CSP and the sandbox block it), or run because of anything a document says other than its own name in a block.

## 7. Registering local extensions

**Launcher and CLI**

```sh
vdocmd ext add ./acme-chart        # copies the folder, records its SHA-256
vdocmd ext list
vdocmd ext remove acme-chart
```

- Extensions live in `~/.local/share/vdocmd/extensions/` (macOS and Linux) and `%LOCALAPPDATA%\vdocmd\extensions\` (Windows).
- When a document is opened, the launcher embeds **only the extensions that document names**, checks each file against its recorded hash, and adds those hashes to the generated page's CSP.
- A changed file is refused with **W606** (`acme-chart changed since it was added; run vdocmd ext add again`).
- The Windows launcher (vdocmd-open.exe), `vdocmd.sh` and `vdocmd open` all share one folder layout.

**Browser extension**

The browser extension can host local vdocmd extensions:

- **Files the person picks, nothing else.** The options page gets an *Extensions* list with **Add folder or .zip** (a file picker), an on/off switch per extension, and *Remove*. Code is never fetched from a URL, and nothing is ever added from a web page, a document or a message. The options page is the only way in.
- **Stored locally with hashes.** Packages are kept in the browser extension's own storage, each with its SHA-256.
- **Always frame mode** (§6.2). Picked code runs only in the browser extension's sandboxed page, never in a content script, the page or the service worker.
- **Where they run.** By default they run on pages the browser extension already renders (local files and raw GitHub). On a hosted viewer they run only when that viewer allows it (§8).

**Operator build**

```json
{
  "extensions": ["./extensions/acme-chart", "./extensions/acme-roadmap"],
  "themes": ["./themes/acme.theme.json"],
  "allowLocalThemes": true,
  "allowLocalExtensions": "off"
}
```

`vdocmd build --config vdocmd.config.json` writes the viewer with these extensions bundled and hashed into the CSP. The settings are fixed in the built page, so a document or a URL can't change them.

## 8. Operator settings (rule 5)

| Setting | Values (default first) | Effect |
|---|---|---|
| `allowLocalThemes` | `true`, `false` | `false`: *Add theme file* is hidden, and themes stored in the browser are ignored on this viewer. |
| `allowLocalExtensions` | `"opt-in"`, `"off"`, `"on"` | See below. |

`allowLocalExtensions` values:

- **`"opt-in"`** (default for every hosted viewer): local extensions don't run until the person turns them on for that site (see below).
- **`"off"`**: local extensions never run there. Their blocks show the placeholder with **W605** (`local extensions are turned off on this viewer`).
- **`"on"`**: local extensions run there without asking, for example on a company's internal viewer.

The page states its setting in `<meta name="vdocmd-local-extensions" content="opt-in|off|on">`; the browser extension reads it and never runs local code against it. Local pages (files opened from disk, launcher pages) behave as `"on"`, because they are the person's own machine. Operator-bundled extensions are always on: the operator chose them.

**Decided (Justin, Dec 15, 2026): vdocmd's own hosted site** (GitHub Pages, a future vdocmd.com) **ships with local extensions off by default, and they can be turned on.** It uses `"opt-in"`: nothing local runs until the person turns it on. An operator can pick `"off"` or `"on"` for their own deployment.

**The person's opt-in.** On an `"opt-in"` viewer with the browser extension installed, Settings shows **Run my local vdocmd extensions on this site** (off). Turning it on:

- asks the browser for permission to that one site (an optional host permission, requested only at that moment);
- is remembered in the browser extension's storage, not in the page, so a page can't switch it on by itself;
- can be turned off again in Settings or in the browser extension's options.

Until then, extension blocks show the placeholder with **W605**.

**Name conflicts (decided by Justin, Dec 15, 2026: one name means one syntax).** An extension never overrides a built-in name or another installed extension's name. The one already there is kept (built-in, then the viewer's own, then local), the newcomer is left out, and a warning card with **W607** shows above the block. Custom versions use their own names (for example `acme-chart`); themes handle restyling. This replaces the earlier rule where a higher source silently won (W603, no longer used).

## 9. Promoting extensions into vdocmd

**Goal (Justin, Dec 15, 2026):** a really useful extension should have an easy way into the base product. Browser extensions don't show on phones, and running your own viewer website just to share one is a pain.

*Everything below this goal is an agent-made design choice, not yet confirmed by Justin.*

**Why it fits the rules.** vdocmd's own build is an operator build (rule 3a). A built-in extension is just one the vdocmd project chose to bundle, and it ships everywhere vdocmd ships: the single-file viewer, the Pages site, the launchers and the browser extension. It never needs a browser extension or a custom site.

### 9.1 Contribution path

1. Write the extension against the same API (§5). Develop and use it locally with `vdocmd ext add` or the browser extension.
2. Open a pull request that adds `extensions/<name>/` to the vdocmd repo: the package (§5), tests and a short README with an example document.
3. The pull request is reviewed against a checklist that CI enforces where it can:
   - **Schema:** every prop typed, defaults set, no free-form HTML or CSS props.
   - **Security:** shadow-mode output passes the sanitizer unchanged (CI renders the hostile-document corpus through it); no `eval`, no `Function`, no network, no storage, no globals.
   - **Tests:** unit tests plus a rendered example; lint codes covered for bad props.
   - **Size:** CI reports the minified and gzipped size in the pull request, so reviewers can see it and discuss a very large one. There is no fixed cap (§9.3).
   - **License:** MIT-compatible, dependencies included; third-party notices added.
   - **Placeholder:** the block still reads well as plain Markdown when the extension is missing (GitHub, older viewers).
4. Once merged, it ships in the next release. A built-in follows vdocmd's version, has a CHANGELOG entry, and can be removed only in a major version.

### 9.2 Names never change on promotion

Two kinds of name, decided from the start, so promotion never renames a block and no alias is ever needed (pre-release rule: no migration paths):

- **Third-party extensions keep their own name forever.** If `acme-chart` is promoted, it ships as `acme-chart`. Documents written before promotion keep working, and the author's prefix stays as credit.
- **`vd-` names exist only for extensions that live in the vdocmd repo from their first pull request.** An extension meant to be standard from day one is proposed there as `vd-chart`, can be merged off by default (`"status": "incubating"` in its manifest) while it settles, and keeps the name when turned on.

Why not rename to `vd-` on promotion: that would break every existing document or require an alias, which the pre-release rule forbids. Why not a shared namespace that anyone can use before review: two people could ship different `vd-chart`s locally, and promotion would break one of them. A built-in name is never replaced by a local or operator extension with the same name (**W607**, one name means one syntax).

### 9.3 Fast opening: on by default, loaded only when used

- **Built-ins are available by default.** A document that names one just works, with no setting. An operator can leave any of them out of their build.
- **Their code isn't run when the page opens.** Each built-in is stored like Mermaid is today: as inert text in the single-file viewer (or a separate file in the split and extension builds). It's evaluated only when the document contains its block. Its SHA-256 is in the page CSP, so loading on demand needs no `unsafe-eval`.
- **No size limit (Justin's decision, Dec 15, 2026).** Built-in, operator and local extensions can be any size. Because of lazy evaluation, a document that uses no extension opens just as fast whatever extensions the viewer carries. For built-ins, review shows each extension's size so reviewers can discuss very large ones; nothing fails automatically.

### 9.4 Phones

Phone browsers generally don't run the desktop vdocmd browser extension. Chrome on Android has no extension support, and Safari on iOS only runs extensions shipped inside an App Store app. The launcher and CLI don't exist on phones either. So on a phone:

- built-in (promoted) extensions work everywhere: the Pages site, a shared single-file viewer and an emailed viewer page;
- an operator's bundled extensions work on that operator's hosted viewer;
- extensions installed only locally (browser extension, launcher) show the placeholder card with **W601**. The block's content stays readable as plain Markdown.

That's the main reason the promotion path matters: it is the only way a third-party extension works for everyone, phones included.

## 10. Lint codes (new)

| Code | Meaning |
|---|---|
| W601 | extension not installed; shown as plain content |
| W602 | extension failed or timed out |
| W603 | two sources provide the same extension name |
| W604 | extension needs a different vdocmd API version |
| W605 | local extensions are turned off on this viewer |
| W606 | local extension file changed since it was added |

## 11. Not in V2

- **Inline (span) extensions.** `[x]{.acme-tag}` stays a theme class word.
- **Network access, `eval` and WebAssembly for extensions.**
- **A public registry or install-from-URL.** The way to share an extension widely is to promote it into vdocmd (§9).
- **Extensions that change parsing**, such as new syntax or new fence types.

## 12. Open questions

1. **Network.** Should an operator be able to grant an extension specific origins (added to `connect-src`) for live data, or stay offline-only in V2?
2. **WebAssembly.** Allow `'wasm-unsafe-eval'` for operator-bundled extensions only, as an explicit per-extension flag?
3. **Signing.** Are recorded SHA-256 hashes enough for local installs, or should operator bundles be signed?
4. **Shadow vs frame default for operator extensions.** Shadow is lighter and themes cleanly; frame is stronger isolation. Should operators be allowed to force frame mode for every extension?
5. **Printing and export.** Frame-mode blocks don't print with the page. Should extensions provide a static SVG or text fallback for print and for `vdocmd` HTML export?
6. **Firefox and Safari.** Confirm that sandboxed extension pages work the same way before the browser extension supports them.
7. **Chrome Web Store policy for picked code in the sandboxed page.** This needs confirming, ideally with a test submission, before the feature ships. As of Dec 15, 2026, the current documents say:
   - The MV3 requirements ([Additional Requirements for Manifest V3](https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements)) forbid running logic from a remote source. The only APIs they name as exceptions are the Debugger and User Scripts APIs. They also state: "code run in contexts that are isolated from extension APIs (such as iframes and sandboxed pages) are exempt from the restriction on loading code from remote sources". It must still be possible to determine the extension's full functionality, and its user data policies still apply.
   - The [manifest `sandbox` reference](https://developer.chrome.com/docs/extensions/reference/manifest/sandbox) confirms that sandboxed pages have no extension APIs, a unique origin, their own CSP (`eval` and inline scripts allowed there), and must not use `allow-same-origin`.
   - [Deal with remote hosted code violations](https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code) recommends a sandboxed iframe for evaluating code in a DOM context. It also points to the [User Scripts API](https://developer.chrome.com/docs/extensions/reference/api/userScripts) for user-supplied code. That API injects into web pages and needs the person to turn on **Allow User Scripts** (Chrome 138 and later), so it doesn't fit frame mode.

   Reading: the sandboxed-page design matches the documented exemption, and the code isn't fetched remotely at all (the person picks local files). Risks: whether a reviewer treats person-picked code like remote code, and whether the listing and privacy policy describe the feature clearly enough. Fallback if it's rejected: ship extension support only in the launcher, the CLI and operator builds, and leave it out of the store build.

## 13. Stage 1 implementation notes

*Everything in this section is an agent-made implementation choice, not yet confirmed by Justin, unless it says otherwise.*

**Built**

- `src/extensions.js`: names, manifest validation, prop schemas and the registry (operator > built-in > local; W601, W603, W604, W605). `src/resolve.js` validates props and collects block data before any extension code exists on the page. `viewer/extensions.js` loads and mounts extensions.
- **Sample built-in: `vd-chart`** (`extensions/vd-chart/`, status stable, on by default): bar and line charts from the first table in the block, props `kind`, `x`, `y`, `height`. It shows on the Pages site's new Extensions sample page.
- **Build switches** (`scripts/build-viewer.js`): `--extension DIR`, `--exclude-extension NAME`, `--enable-extension NAME` (turns on an incubating one), `--site-url URL`, `--local-themes on|off`, `--local-extensions opt-in|off|on`, `--config FILE`. The `vdocmd build` command named in §7 is still a script flag set, not a CLI command.
- **Hosted build.** With `--site-url`, each extension is `ext/vdocmd-ext-NAME.js` in the viewer's folder. The page CSP allows that exact URL (no `'self'`, because a github.io origin is shared by every Pages site of the account), and the viewer loads it with Subresource Integrity, so a changed file is refused (W602). The Pages workflow builds this way, with `--local-extensions opt-in`. The single-file viewer, the release assets and `vdocmd open` inline the code instead.
- **Block data.** `markdown` is the sanitized HTML of the body as a string; `children` is `{ title, text }` per `+++` marker (text is the raw Markdown); the block also gets `api`. A bare word turns on a boolean prop; other bare words give W206.
- **Output sanitizing.** `ui.h()` and `ui.svg()` build in an inert document, so nothing loads while an extension builds its output. Output is sanitized in place, which keeps `ui.on()` listeners. Beyond the V1 config it refuses media elements, `feImage`, `srcset`, any attribute value with a non-`#` `url()`, and any `src` other than raster data images. Links get `target="_blank" rel="noopener noreferrer"`.
- **Build-time checks.** Extension CSS that could load anything (`@import`, `url()`, `image-set()`) fails the build, and so does bundled code that contains `eval(` or `new Function(`. These are review aids, not the security boundary; the CSP is.

**Corrections to the design above**

- **§6.3 in shadow mode is enforced by review, not by the browser.** Shadow-mode code runs in the page's own JavaScript realm, so it *could* read the page; the closed shadow root and sanitizer only stop its *output* from escaping. That is acceptable because shadow-mode code is chosen by the operator or reviewed into vdocmd. Frame mode is the technical boundary, which is why local extensions will always use it.
- **The 2 s limit can't interrupt a synchronous infinite loop.** It catches slow or never-finishing async renders and throws (W602) per block; a busy loop in shadow mode would freeze the page. Frame mode removes the frame after 2 s.
- **W603 can't happen in stage 1 builds**: operator extensions can't use `vd-`, and two operator folders with one name fail the build. It is implemented in the registry and tested for stage 2.

**Known gaps**

- The browser extension doesn't run built-in extensions yet: `vd-chart` blocks show the W601 placeholder there. It needs the built-in files packaged into the extension; that belongs with stage 2 and a new store submission.
- Frame-mode extensions receive theme colours once and don't re-render when the reader switches light and dark. Shadow-mode extensions follow the theme through CSS variables.

**Security tests**

- Unit tests: `tests/extensions.test.js` and `tests/extensions-viewer.test.js`.
- Browser harness (headless Chromium, outside the repo): hostile documents against `vd-chart` (payloads in props, titles and cells; names like `constructor-x`; `src=` and `entry=` props; front matter; script tags calling the loader); hostile operator fixtures (`tests/fixtures/extensions/evil-out`, `evil-frame`) trying to escape the shadow root or frame; slow and throwing extensions; a hosted build over HTTP with `?src=` attacks and a tampered extension file; uploads of `.js` files and manifests. Result: 0 executions, 0 network requests, 0 dialogs, 0 popups.


## 14. Stage 2 (Dec 15, 2026)

### 14.1 Justin's decisions in this round

All recorded in `decisions/extensions-stage2.toml` with tests.

- **Lighter Mermaid.** Hosted and Pages builds fetch `vdocmd-mermaid.js` from the same folder only when a document has a diagram (exact URL in the CSP, Subresource Integrity). A light single-file viewer, `vdocmd-viewer-lite.html`, leaves Mermaid out; a `mermaid` block shows as code with a note and W503. Launcher installs already kept Mermaid separate and are unchanged.
- **Stage 2:** local extensions through the launcher (`vdocmd open`) and the browser extension, in a sandboxed frame, opt-in as in section 8; the built-in extensions packaged into the browser extension. Nothing submitted to the Chrome Web Store (0.1.1 stays in review); `docs/chrome-web-store.md` says what to upload later.
- **vd-chart:** no table-size warning or limit; `y=` takes several columns; a Chart / Table toggle on every block, on by default, `table=false` turns it off; kinds `bar`, `line`, `area`, `scatter`, `stacked` and `pie` with the same `x=` / `y=` props (pie: `x` labels, first `y` column values).
- **One name, one syntax** (W607), see section 8.
- **Agent docs.** The hosted format guide (`vdocmd-for-agents.md`) and `/llms.txt` are the primary agent path; an optional hidden first line `<!-- vdocmd: GUIDE_URL -->` points to it (no YAML key); the site URL is one constant (`src/site.js`) for the planned domain; `vdocmd check`, `vdocmd help` and `vdocmd init` are developer extras.

### 14.2 How it was built (agent-made, not yet confirmed)

- **Package format:** one `NAME.vdocmd-ext.json` (`format: "vdocmd-extension-package/1"`, manifest, bundled code, CSS), made by `vdocmd ext pack DIR`. `vdocmd ext add` takes the file or a folder and never runs the code; a different extension under an installed name is refused unless `--replace`.
- **Data folder:** `%LOCALAPPDATA%\vdocmd-extensions` or `$XDG_DATA_HOME/vdocmd-extensions` (`~/.local/share/vdocmd-extensions`), override `VDOCMD_EXTENSIONS_DIR`; outside the install folder, because reinstalling deletes that.
- **Launcher pages:** `vdocmd open` embeds only the local extensions the document names, as `<script type="application/json" id="vdocmd-local-extensions">` plus inert code holders, each allowed by its recorded SHA-256 in the page CSP. The viewer reads them only on `file:` pages and only from `<head>`. A changed file is left out (W606). Local extensions always run in frame mode.
- **Browser extension 0.2.0:** built-ins are packaged as `ext/vdocmd-ext-NAME.js` with a registry and run through a bridge (`host.js`, present only where `chrome.runtime.id` exists). Local extensions come from its Options page (stored with their SHA-256 in `chrome.storage.local`, checked again before every use) and run in `sandbox.html`, a manifest sandbox page whose CSP has `default-src 'none'` (no network); the code goes in with the render message. They run on files from disk and in the extension's viewer page; on raw GitHub pages only if turned on in Options. New permission: `storage`.
- **Table view:** a generic manifest field `tableView` naming a boolean prop; the core builds the table view from the block's own body with the viewer's filterable table. Nothing from the extension enters it.
- **Frame theme:** frame-mode extensions now redraw when the reader switches light and dark (`vdocmd-ext-theme` message).
- **Self-description:** `window.vdocmd.describe()`, `?help` / `#help`, **Settings > Format guide**, a static `#vdocmd-describe` JSON and `<link rel="help">` in built pages, and `vdocmd help --json` all come from `src/describe.js`, which reads the live schema, registry and themes. Manifests may add `example`; a missing description or example is a W608 note in that output, not a failure. Manifest text is escaped and shown as text only.

### 14.3 Still open

- **Fast Windows launcher, `vdocmd.ps1` and `vdocmd.sh`** don't embed local extensions yet (only `vdocmd open` in Node does). The C# launcher would need the same embedding.
- **`vdocmd check` without Node:** not possible with what the launchers ship (they have no JavaScript runtime besides the browser). A headless-browser checker (Edge/Chrome `--headless --dump-dom`) would work but is not built; the guide is the main path.
- **Browser extension on raw GitHub with a sandbox CSP:** the page CSP blocks the sandbox frame, so local extensions stay pending there; the extension's viewer page works. Firefox has no manifest sandbox pages, so local extensions are Chromium-only.
- **Per-site opt-in on hosted viewers** (section 8) is not built; local extensions stay off on hosted sites, which is the opt-in default.
- **Shadow-mode synchronous infinite loop** still freezes the page (section 13); not cheap to fix.
