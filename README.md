# vdoc Markdown

**Stop reading walls of raw Markdown.**

Plain text in, rich UI out. **vdoc Markdown** is a lightweight Markdown extension that's easy for AI and humans to write and effortless to read—turning simple .vdocmd files into real browser UI like cards, tabs, collapsibles, trees, and charts. Install it once in a single click, then double-click any .vdocmd file to view it instantly. No servers, no setup, nothing uploaded: everything stays fast, offline-ready, and completely local.

[![CI](https://github.com/justengel/vdocmd/actions/workflows/ci.yml/badge.svg)](https://github.com/justengel/vdocmd/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/justengel/vdocmd)](https://github.com/justengel/vdocmd/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[vdocmd.com](https://vdocmd.com/) · [Live showcase](https://vdocmd.com/showcase.html) · [Cheat sheet](https://vdocmd.com/cheat-sheet.html) · [Viewer](https://vdocmd.com/vdocmd-viewer.html) · [Install](#install) · [Syntax](#syntax-at-a-glance)

![The q4-launch sample: the .vdocmd source on the left, the same file rendered in the viewer on the right](docs/images/source-and-rendered.png)

## For AI agents

Agents write vdoc Markdown from one page: the [format guide](https://vdocmd.com/vdocmd-for-agents.md) (also at [/llms.txt](https://vdocmd.com/llms.txt)). It lists every block, option, extension (vd-chart with all its kinds) and warning code with a tiny example each, and is short enough to paste into a prompt. It is generated from the parser's own schema and warning list ([docs/vdocmd-for-agents.md](docs/vdocmd-for-agents.md)), so it can't drift.

A document may start with one hidden line that points the next reader to the guide:

~~~text
<!-- vdocmd: https://vdocmd.com/vdocmd-for-agents.md -->
~~~

Only this exact HTML comment on line 1 is read, as metadata. GitHub and the viewer hide it; any other HTML is still escaped (W501). The guide's address is one constant (`src/site.js`), so moving to another domain is a one-line change.

The viewer describes itself too: **Settings > Format guide** (or `?help` / `#help` in the address) shows the guide for what that viewer has installed, `window.vdocmd.describe()` returns it as JSON, and every built page carries a static copy in `<script type="application/json" id="vdocmd-describe">` with `<link rel="help">` to the hosted guide, for tools that only download the file.

Developer extras (Node): `vdocmd check FILE [--json]` (warnings with code, line and a one-line fix; exit 1 on errors), `vdocmd help [--json]` (the guide, with the themes and extensions on this machine) and `vdocmd init` (adds or updates a short vdoc Markdown section in the project's AGENTS.md, keeping everything else). They need Node; the launchers don't include a checker.

## Why vdoc Markdown

- **Written like Markdown.** Blocks are fenced with `:::` lines and spans use `[text]{.word}`, so a `.vdocmd` file is easy for people and AI agents to write, read and diff.
- **Renders as real UI.** The viewer turns those blocks into standard browser components: cards, tabs, metric tiles, callouts, badges, filterable tables and more.
- **Nothing implied.** Nothing changes meaning unless the author wrote it explicitly, or it is standard Markdown practice. There are no automatic status colors, no derived arrows and no guessed titles.
- **No install needed to view.** A rendered page is a self-contained HTML file that opens in any browser, with no Node and no server. On Windows, double-clicking a `.vdocmd` file opens it rendered.
- **Readable on GitHub.** Files end in `.vdocmd` and stay readable as plain text; on GitHub the block markers show as text, and tables, lists and headings render normally.
- **Safe by design.** Documents never run code: raw HTML shows as text, and all output is sanitized.

## Before and after

The same few lines, as plain text and in the viewer:

```text
::: metrics
- Revenue: $1.25M [+8%]{.up .green} vs Q3
- Churn: 2.1% [-0.4%]{.down .green} vs Q3
:::

::: cards cols=2
### Build
[Done]{.badge .green}

### QA
[Blocked]{.badge .red}
:::
```

In the viewer, this becomes two metric tiles with green up and down arrows, and two cards with a green **Done** badge and a red **Blocked** badge, as in the picture above.

## Install

Install with one line, per user, with no admin and no Node.

### Windows (PowerShell)

```powershell
irm https://github.com/justengel/vdocmd/releases/latest/download/install.ps1 | iex
```

### macOS / Linux

```sh
curl -fsSL https://github.com/justengel/vdocmd/releases/latest/download/install.sh | sh
```

## Quick start

1. **Open files:** double-click any `.vdocmd` file (Windows, after installing), or run `vdocmd file.vdocmd` in a new terminal.
2. **Or use the browser extension** for Chrome, Brave or Edge, which also renders `.vdocmd` files opened from GitHub or a gist. See [Viewing .vdocmd files](#viewing-vdocmd-files).
3. **Or try it online:** drop a file onto the [hosted viewer](https://vdocmd.com/vdocmd-viewer.html).

**vdoc Markdown** is GitHub-Flavored Markdown plus a small set of blocks: cards, tabs, metrics, filter tables, timelines and more. Files end in `.vdocmd`. A file reads cleanly as plain text and on GitHub. In the viewer it renders as standard browser UI with no document scripts. The library, package, CLI and file extension are all called `vdocmd`.

![The showcase sample in the viewer, in dark mode](docs/images/showcase-dark.png)

The full grammar is in [SPEC.md](SPEC.md) (V1.3). Extensions and local themes for V2 are proposed (not implemented) in [docs/proposals/extensions-v2.md](docs/proposals/extensions-v2.md).

**The rule:** nothing changes meaning unless the author wrote it explicitly, or it is standard Markdown practice. Values, numbers and dates are shown exactly as written. There are no automatic status colors, no derived arrows and no guessed titles.

```text
---
theme: ocean
styles:
  status:
    Done: badge green
    Blocked: badge red
---

::: metrics
### Quarter
- Revenue: $1.25M [+8%]{.up .green} vs Q3
- Churn: 2.1% [-0.4%]{.down .green} vs Q3
:::

::: table search style=status:Status
| Task | Status |
|---|---|
| Docs | Done |
| Keys | Blocked |

:::

The release is [Blocked]{.badge .red}; [finance must sign off by Jan 8]{.highlight}.
```

## Syntax at a glance

| What | Write |
|---|---|
| A block | `::: cards cols=2` … `:::`. Options are `key=value`; the first bare word is the block (`::: cards` = `::: block=cards`). Only flags (`search`, `collapse`, `open`) and a callout tone may be bare. |
| A title | A heading on the first body line (`### Freeze window`). Nothing on the opener is ever rendered. |
| Children (cards, tabs, compare, board) | Each heading at the level of the first heading starts a child, or `+++ Label` lines (then every heading is content). Content before the first child is an intro. |
| Callout | `::: callout warning` (tones: note, info, tip, success, warning, danger). No tone is a plain note. `::: warning` is an alias. |
| Badge | `[Done]{.badge .green}` on its own line or inline. `[Draft]{.badge}` is neutral. |
| Color | `[over budget]{.red}`. The core words red, green, yellow, blue, purple and gray follow the theme (`amber` = yellow). Any other CSS color name (`.tomato`, `.teal`) is a literal color. No hex in documents. |
| Highlight | `[really important]{.highlight}` (`==text==` is not read) |
| Delta | `[+8%]{.up .green}`, `[-0.4%]{.down .green}`, `[0%]{.flat}`. The arrow comes only from `.up`/`.down`/`.flat`, never from the sign; the color only from a color word. |
| Metrics | `- Label: value [delta]{…} vs Q3`, or `+++ Label` tiles: value line, then one detail row per line |
| Properties | `::: props` with `- Key: value` items. A `Key: Value` paragraph elsewhere is just text. |
| Named styles | `styles:` in front matter maps values to class words. `style=status` on an opener styles whole matching table cells (exact, case-sensitive). `style=a,b` (later wins), `style=status:Status` (one column), `[Blocked]{.status}` inline. |
| Block-local styles | A ` ```style ` fence as the first thing in a block: a flat `Value: words` map that applies to that block and wins conflicts |
| Theme | Front matter `theme: ocean` (finds `ocean.theme.json` next to the document, then the built-ins) or `theme: ./themes/ocean`. `::: section theme=warm` scopes a theme. |
| Tooltip, footnote, diagram | `[term](# "definition")`, `text[^1]`, ` ```mermaid ` |

Other blocks: `progress` (`- Label: 60%` or `3/5`), `timeline` (`- WHEN: event`), `steps` (a numbered list), `tree` (nested bullets), `details`, `figure`, `section`. `docs/samples/cheat-sheet.vdocmd` shows every component, and `docs/samples/showcase.vdocmd` is another tour.

Removed in V1.3 (pre-release, no migration): automatic status colors and `Key: Value` chips, number and date formatting, `(+8%)` deltas, `good=`, `highlight=`, `exclude=` (use `hide=`), `--- Label` children (use `+++ Label`), titles on the opener and the line-1 `uses:` header. `vdocmd fmt` rewrites the last three.

## Viewing .vdocmd files

Viewing never needs Node, npm or a server. Pick one of these:

The one-line installers in [Install](#install) do the Windows or macOS/Linux setup below for you: they download the latest release, put it in a per-user folder (`%LOCALAPPDATA%\vdocmd` on Windows, `~/.local/share/vdocmd` on macOS and Linux) and set up double-click and the `vdocmd` command.

### 1. Windows: the download bundle (no Node)

Download `vdocmd-windows.zip` from the [Releases](https://github.com/justengel/vdocmd/releases) page and unzip it, then put the contents of the `vdocmd-windows` folder inside into `%LOCALAPPDATA%\vdocmd` (the same per-user folder the one-line installer uses), then run `install.cmd --path` there. The folder is ready to use as is: it contains the launcher (`vdocmd.cmd`, `vdocmd.ps1`), the viewer (`vdocmd-viewer.html`) and the icon. It uses only Windows PowerShell 5.1, which is part of Windows.

- **One file from a terminal or an agent:**

  ```bat
  vdocmd.cmd path\to\file.vdocmd
  ```

  or

  ```powershell
  powershell -ExecutionPolicy Bypass -File vdocmd.ps1 path\to\file.vdocmd
  ```

  It writes a self-contained page to `%TEMP%\vdocmd-open\` and opens it in your default browser (Brave, if that is your default). Options:
  - `--browser chrome|edge|firefox|<exe>`: choose another browser
  - `--no-open`: only write the page and print its path
  - `--out file.html`: save the page somewhere else
- **Double-click:** run `install.cmd` once. It associates `.vdocmd` with this folder for your user account only (`HKCU\Software\Classes`, no admin). After that, double-clicking a `.vdocmd` file opens it rendered. install.cmd compiles a small launcher, `vdocmd-open.exe`, from `vdocmd-open.cs` with the C# compiler built into Windows (only the source ships). A double-click runs it directly, with no console window: it writes a page of a few KB that loads the viewer files from this folder, skips unchanged pages and images, and does not open a second tab if you double-click the same file again within a few seconds. If the compiler is missing, opening falls back to `wscript.exe` and a `vdocmd-open.vbs` shim that starts PowerShell hidden. Pages from `vdocmd file.vdocmd --out page.html` are still one self-contained file. `uninstall.cmd` undoes it and restores any earlier association.
- **Optional:** `install.cmd --path` also adds the folder to your user PATH, so `vdocmd file.vdocmd` works from any terminal opened afterwards. `uninstall.cmd` removes it again.
- Keep the folder where it is. If you move it, run `install.cmd` again.
- If Windows keeps opening `.vdocmd` with another app, right-click the file, choose **Open with > Choose another app > vdoc Markdown document > Always**.

The launcher embeds the document in the viewer (safely: text such as `</script>` inside a document cannot break out of the page), adds the theme files the document names from its folder, and copies local images next to the page.

**macOS and Linux:** download `vdocmd-unix.tar.gz` from [Releases](https://github.com/justengel/vdocmd/releases). It holds `vdocmd.sh`, the viewer and a short `README.txt`, and needs only `sh` and `awk`, which macOS and Linux already have.

```sh
tar -xzf vdocmd-unix.tar.gz        # creates vdocmd-unix/
cd vdocmd-unix
chmod +x vdocmd.sh                # only if the archive lost the executable bit
./vdocmd.sh path/to/file.vdocmd     # writes a page to the temp folder and opens your default browser
```

`vdocmd.sh` takes the same `--browser`, `--no-open` and `--out file.html` options as the Windows launcher. macOS opens the page with `open`, Linux with `xdg-open`. There is no double-click installer for macOS or Linux yet; the browser extension below also works there.

### 2. Browser extension (Chrome, Brave, Edge)

With the extension, opening a `.vdocmd` file from disk (`file:///...vdocmd`), from `raw.githubusercontent.com` or from a gist raw URL shows it rendered instead of as plain text. A **Raw text** button in the corner switches back to the plain text.

1. Download `vdocmd-extension.zip` from [Releases](https://github.com/justengel/vdocmd/releases) and unzip it, or use the `extension/` sources after building them with `npm run bundle`.
2. Open `brave://extensions` (or `chrome://extensions`, `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder.
4. For files on your disk, open the extension's **Details** and turn on **Allow access to file URLs**.

The extension bundles all of its code, including DOMPurify and Mermaid. It loads nothing from the network. The toolbar button opens the extension's own viewer page, where you can drop a `.vdocmd` file or pick one with **Open**. That page also helps if a browser ever downloads a `.vdocmd` instead of showing it. In testing, Chrome showed local `.vdocmd` files as plain text, so the extension could render them directly.

Built-in extensions such as `vd-chart` are packaged in the extension. Your own extensions can be added in the extension's **Options** page (a `NAME.vdocmd-ext.json` file made with `vdocmd ext pack`); they always run in the extension's sandboxed page with no network, on files from disk and in the extension's viewer page, and on raw GitHub pages only if you turn that on.

Version 0.1.1 is in Chrome Web Store review; 0.2.0 (built-in and local extensions) is ready to submit later (see [docs/chrome-web-store.md](docs/chrome-web-store.md)).

### 3. Hosted viewer, for sharing

`https://vdocmd.com/vdocmd-viewer.html` is the viewer as a single web page. Send someone that link and they can drop a `.vdocmd` file onto it or use **Open**. Nothing is uploaded. `?src=` opens only documents that are part of this site (same origin, inside the viewer's folder, which on vdocmd.com is the whole site); a link to any other address is refused before anything is fetched, so the page can never show someone else's content under this address.

You can also send someone the single file `vdocmd-viewer.html` itself (it is in the Windows zip). They double-click it and drop a `.vdocmd` file onto the page. `vdocmd-viewer-lite.html` (about 0.3 MB instead of 5.9 MB) is the same viewer without diagram support: a `mermaid` block shows as code with a short note and warning W503.

The hosted pages are about 0.3 MB each: the diagram library (`vdocmd-mermaid.js`, 5.6 MB) is fetched from the same folder only when a document has a diagram, allowed by exact URL in the page CSP and checked with Subresource Integrity.

### Open .vdocmd files from vdocmd.com

[https://vdocmd.com/vdocmd-viewer.html](https://vdocmd.com/vdocmd-viewer.html) is an installable web app. In Brave, Chrome or Edge on a computer, open that page and click the **Install** icon in the address bar (or the browser menu's install item for vdoc Markdown). The browser adds vdoc Markdown as an app and registers it to open `.vdocmd` files. After that, double-clicking a `.vdocmd` file can open it in a vdocmd.com window. The first time, the browser asks for permission to let the app open files, and Windows may ask which app to use; pick **vdoc Markdown**.

- The file is read by the page in your browser. Nothing is uploaded, and the site has no server code that receives documents.
- After the first visit, the viewer works offline.
- On a phone or tablet, the layout adapts to the smaller screen. Add vdoc Markdown to your home screen from the browser menu to install it as an app that works offline; open files with **+ Open** or by dropping them onto the page.
- While the page is open, it checks the file about once a second (only while the tab is visible) and re-renders when the file changes, keeping your scroll position. Files opened with **+ Open** or dropped onto the page in these browsers get the same live reload.
- Limits: opening files by double-click through the web app works in Chromium browsers on desktop (Brave, Chrome, Edge), not Firefox or Safari. There, use **+ Open**, drag and drop, or the local opener. Images and theme files stored next to the document can't be read by the web page; the page says so, and the local opener shows them. The local opener (in the per-user install folder) stays installed as the fallback.

## For contributors / development

### Node users: `npx vdocmd`

If you already use Node.js, these will work once `vdocmd` is published to npm:

```sh
npx vdocmd open file.vdocmd
npx vdocmd lint file.vdocmd
npx vdocmd fmt file.vdocmd
```

It is not published yet; publishing is a later step. Everyone else can ignore this: the installers above do not use Node.


Everything here is optional. Viewing files does not need it (see [Viewing .vdocmd files](#viewing-vdocmd-files)).

### Build the viewer

Run `npm install` once, then `npm run build`. The build writes self-contained HTML files to `dist/`. Each one inlines its JavaScript, CSS and Mermaid, so nothing is fetched from the network when you open it.

| File | What it is |
|---|---|
| `dist/cheat-sheet.html` | Every component from the SPEC cheat sheet, with a local theme (`docs/samples/brand.theme.json`) |
| `dist/showcase.html` | A tour of every V1.3 block |
| `dist/design-review.html` | The design-review sample |
| `dist/sloppy-ai.html` | A deliberately messy AI-written sample. It shows the unclosed-block banner and lint warnings. |
| `dist/vdocmd-viewer.html` | The empty viewer. Drag a `.vdocmd` or `.md` file (and its `NAME.theme.json`) onto the page, or click **Open**. |

The viewer picks its document in this order:

1. A source embedded in the page (`<script type="text/vdocmd" id="vdocmd-src">`). This is how the sample pages work.
2. `?src=path/to/file.vdocmd`. This uses `fetch`, so it only works over http(s). Only documents on the viewer's own origin and inside the viewer's folder are loaded (for example `?src=docs/samples/showcase.vdocmd`); anything else shows a message and nothing is fetched. A theme the document names is fetched from the same folder, same origin only.
3. Drag-and-drop, or the **Open** button.

The toolbar has the file name, **Open**, a **warnings** count that opens the lint panel, and **Settings**. Everything else is in **Settings**: Appearance (Auto, Light or Dark), the Theme menu (**Document theme** follows the document; any other choice applies at once, even when the document names a theme), **Add theme file**, Density (Compact, Comfortable, Spacious), Text size (Small, Medium, Large), **Show source toggles**, and an About line with the vdoc Markdown version. Every choice is remembered by the browser. An unclosed block runs to its parent's closer or the end of the file, and a banner at the top of the page links to it.

`node scripts/build-viewer.js --theme ./ocean.theme.json` inlines a theme file into every page, so the theme travels with the HTML.

### Build the downloads

`npm run bundle` builds the viewer and writes the release files to `dist/`: `vdocmd-windows/` and `vdocmd-windows.zip`, `vdocmd-unix/` and `vdocmd-unix.tar.gz`, `vdocmd-extension/` and `vdocmd-extension.zip`. Pushing a tag `v*` runs the Release workflow, which attaches those files to a GitHub Release. The zips are fully built, so people who download them do not run npm.

### `vdocmd open` and `vdocmd register` (Node, optional)

From a clone, after `npm install`, this does what the launchers above do, using Node:

```sh
node bin/vdocmd.js open path/to/file.vdocmd
```

`--browser`, `--no-open` and `--watch` (re-render on save, the page reloads every 2 seconds) work here. To associate `.vdocmd` through Node instead of the bundle's `install.cmd`:

```sh
node bin/vdocmd.js register
node bin/vdocmd.js unregister
```

On Windows the bundle is the simpler choice, because it needs no Node.

### CLI (Node, optional)

The Node CLI is for development: formatting, linting, rendering fragments, and a cross-platform `vdocmd open`.


```sh
node bin/vdocmd.js fmt    file.vdocmd [--write]            # canonical form (print, or rewrite in place)
node bin/vdocmd.js lint   file.vdocmd [--theme FILE]       # file:line CODE message; exit 1 on W1xx/W3xx
node bin/vdocmd.js lint   NAME.theme.json                # check a theme file
node bin/vdocmd.js render file.vdocmd [--theme FILE] [-o out.html]   # sanitized HTML fragment
node bin/vdocmd.js open   file.vdocmd [--browser NAME] [--watch]      # open in the browser
node bin/vdocmd.js check  file.vdocmd [--json]             # warnings with code, line and a one-line fix
node bin/vdocmd.js help   [--json]                       # the format guide, with installed themes and extensions
node bin/vdocmd.js init                                  # add/update the vdocmd section in ./AGENTS.md
node bin/vdocmd.js ext pack DIR | ext add DIR-or-FILE [--replace] | ext list | ext remove NAME
```

`lint` and `render` resolve `theme:` next to the document. `--theme FILE` overrides it. `npm run fmt -- file.vdocmd` and `npm run lint -- file.vdocmd` do the same; `npm test` runs the test suite.

`fmt` writes per-component spacing (callouts and list blocks compact, one blank line before each later child, blank lines around tables), proposes missing closers, and rewrites V1 forms. It applies spacing only when the rendered HTML stays the same, and it never deletes text. `docs/samples/sloppy-ai.fmt.vdocmd` shows what it makes of `docs/samples/sloppy-ai.vdocmd`.

## Themes

A document can name a theme. It can never supply CSS. A theme is a `NAME.theme.json` file of tokens, and every token is optional:

```json
{
  "accent": "#0b6bcb",
  "green": "#1a7f37",
  "badge-style": "solid",
  "classes": {
    "brand": { "color": "#ffffff", "background": "#0b6bcb", "radius": "4px", "weight": "600" }
  }
}
```

- Tokens: page (`bg`, `surface`, `text`, `muted`, `accent`, `font`, `mono-font`, `radius`, `density`, `dark`), semantic (`info`, `tip`, `success`, `warning`, `danger`, `neutral`, each with `-bg`), palette (`red` … `gray`, each with `-bg`) and badge (`badge-shape`, `badge-style`, `badge-size`, `badge-weight`, `badge-case`).
- `classes` defines new class words such as `.brand`, usable in spans and style values. Each sets only `color`, `background`, `border`, `radius`, `icon` and `weight`. There is no raw CSS.
- Values are validated. Unknown tokens, bad values and contrast problems are reported as W217 and dropped or adjusted.
- The cascade is built-in < document < section, unless you pick a theme in Settings, which then applies to the whole page, plus a 4.5:1 contrast floor. Appearance (Auto, Light or Dark) is a separate choice: every theme, including section themes, has light and dark colors, so Dark mode keeps the document's theme. Auto shows a theme you or the document picked as it was designed (clean is light, dark is dark); only with no theme picked does Auto follow your system. Settings shows a line such as "Theme: Clean (you picked) · Light (the theme's own)".
- The built-in themes are `clean`, `slate`, `warm` and `dark`. A missing theme falls back to the default with W217.
- **Import theme** (viewer **Settings**): pick a `NAME.theme.json` file (or drop one onto the page). It is checked with the same validator as every theme file and refused as a whole if anything in it would be ignored (an unknown token, or a value that is not a color, length, font list or listed word), so no CSS or script can get in. `NAME` comes from the file name and may not be a built-in theme name (`clean`, `slate`, `warm`, `dark`, `default`, `light`). Imported themes are kept in this browser's storage, show up in the Theme selector for every document you open, and are listed in Settings with a **Remove** button. Nothing is uploaded. An operator can turn this off with `--local-themes off`.
- A theme file can add `light` and `dark` sections. If it gives only one set of colors, the other mode is derived from the built-in palette: neutrals from the base light or dark palette, and accent and named colors kept at the same hue in a tone that reads on that background.

## Mobile

Each block is a CSS container, so it adapts to its own width. Content is never duplicated: the narrow layouts restyle the same DOM.

| Block | Narrow layout | `mobile=` |
|---|---|---|
| cards | At most 2 per row (`cols=` is a maximum; `cols=1` stays 1) | `stack` (default), `carousel` or `scroll` (one swipeable row, only when written) |
| metrics | At most 2 per row (`cols=1` stays 1) | `stack` or `scroll` (one swipeable row) |
| tabs | Accordion (default) | `accordion` or `tabs` |
| compare | Stacked | `stack` or `tabs` |
| board | Columns scroll horizontally | `scroll` or `stack` |
| table | Scrolls horizontally | `scroll` or `cards` |
| timeline | `dir=across` turns vertical | — |

## Extensions

An extension block is a `:::` block whose name has a hyphen, such as `::: vd-chart`. vdoc Markdown ships one built-in extension, `vd-chart`: bar, line, area, scatter, stacked bar and pie charts from a Markdown table, with a Chart / Table toggle (see [extensions/vd-chart](extensions/vd-chart/README.md)):

~~~text
::: vd-chart kind=line x=Month y=Revenue,Margin
### Revenue and margin

| Month | Revenue | Margin |
|---|---|---|
| Jan | 120 | 30 |
| Feb | 135 | 34 |
:::
~~~

One name means one syntax: an extension never replaces a built-in or another installed extension with the same name. The one already there is kept and a warning card (W607) shows above the block. Custom versions use their own names (for example `acme-chart`); themes handle restyling. An extension that isn't installed shows its content as plain Markdown with lint warning W601, so nothing is lost on GitHub or in an older viewer.

Documents only name extensions. Code never comes from a document, a link, `?src=` or an upload. Operators bundle their own at build time:

```sh
node scripts/build-viewer.js --extension ./my-extensions/acme-chart --local-extensions off
```

**Local extensions** (stage 2): pack a folder into one data file with `vdocmd ext pack DIR` and add it with `vdocmd ext add`; `vdocmd open` then embeds the extensions a document names, each allowed by its SHA-256 in the page CSP and run in a sandboxed frame with no network. A changed file is left out (W606). They live in `%LOCALAPPDATA%\vdocmd-extensions` or `~/.local/share/vdocmd-extensions` (or `VDOCMD_EXTENSIONS_DIR`), so reinstalling vdoc Markdown keeps them. The browser extension takes the same package file in its Options page. The rules, security model and lint codes are in [SPEC §14](SPEC.md#14-extension-blocks-v2-stages-1-and-2) and [the V2 proposal](docs/proposals/extensions-v2.md).

**Install extension** (hosted viewer and the installed web app): open **Settings > Extensions > Install extension** and pick a package file made by `vdocmd ext pack` (`NAME.vdocmd-ext.json`). vdoc Markdown checks it with the same package check as `vdocmd ext add` (it never runs it to check it) and then asks before saving anything:

> **Extensions can run JavaScript code.** vdoc Markdown runs them in a sandboxed frame that cannot read your files or this page, but only install extensions you wrote yourself or fully trust.

The dialog names the extension and the blocks it adds (`::: NAME`). Only **Install** saves it; **Cancel** saves nothing. A name the viewer already has (a built-in, the site's own, or one you installed) is refused at once with W607, and `vd-` names are reserved. Installed extensions are kept in this browser with their SHA-256 (checked again before each use; a changed one does not run, W606), can be turned off and on or removed in Settings, and always run in `vdocmd-ext-frame.html`, a sandboxed frame page with its own CSP and no network. The viewer page's CSP only gains `frame-src` for that one URL. Documents, links, `?src=`, URL parameters, dropped files and **+ Open** never install or load extension code; a dropped package is refused with a note. Single-file pages (`vdocmd-viewer.html` from the zip, `vdocmd open`) don't offer it; use local extensions there.

## On GitHub

GitHub doesn't know `:::`, so openers, closers and `+++` lines show as text, and in the compact form a closer can trail the last paragraph. Spans show their braces (`[Done]{.badge .green}`), which still reads as an annotation. Front matter shows as a small table. Tables, lists and headings render normally. The test suite checks that an opener is never swallowed by the text before it.

## Security model

- Documents never run code. markdown-it runs with `html: false`, so raw HTML shows as text (W501). All output passes through DOMPurify; `style=` attributes, `<style>`, scripts and event handlers are removed.
- Span words and style values are a fixed vocabulary. They become `vd-` classes and `data-` attributes, never CSS from the document.
- Interactive parts (tabs, filters, sort, reveal toggles, tree toggles) are built by the viewer from data attributes after sanitizing.
- Mermaid runs with `securityLevel: "strict"`, and its SVG is sanitized.
- Extensions (SPEC §14) run only code bundled into the page by its build, evaluated when a document uses the block, or code the person installed themselves in the hosted viewer's Settings after a warning (always in a sandboxed frame page with no network). Props are validated before the code runs; output is sanitized into a closed shadow root, or the extension runs in a sandboxed iframe with no network.
- Sample pages carry a CSP with `default-src 'none'`. Theme paths stay inside the document's folder, and nothing is fetched cross-origin.

## Known limitations

- **File size:** the full single-file viewer (and pages built by `vdocmd open`) is about 5.9 MB, almost all of it inlined Mermaid. Hosted pages and `vdocmd-viewer-lite.html` are about 0.3 MB.
- **Local extensions:** `vdocmd open` (Node) embeds them; the Windows fast launcher (`vdocmd-open.exe`), `vdocmd.ps1` and `vdocmd.sh` don't yet. In the browser extension they can't run on raw GitHub pages that send a sandbox CSP; open the file in the extension's viewer page instead.
- **Container queries** need a 2023+ browser.
- **Tests:** jsdom has no layout engine. DOM structure and behaviour are tested; visual layout and Mermaid drawing are not.
- **Not built:** a VS Code preview. Viewing works with the Windows bundle, `vdocmd.sh` on macOS and Linux, and the browser extension (see [Viewing .vdocmd files](#viewing-vdocmd-files)).

## Viewer extras

- **Settings:** open **Settings** in the toolbar. **Appearance** switches Auto, Light and Dark with one click, and the choice is remembered. **Import theme** adds your own theme files and **Extensions** (hosted viewer) installs your own extensions; see [Themes](#themes) and [Extensions](#extensions). **Density** and **Text size** change spacing and text size for you, not for the document. The menu ends with `About: vdoc Markdown vX.Y.Z`, and generated pages carry `<meta name="generator" content="vdocmd X.Y.Z">`.
- **Source view:** the viewer's **Settings** menu has a **Show source toggles** switch (off by default, remembered by the browser). With it on, each block and section gets a **Source** button that shows its original `.vdocmd` lines, and the toolbar gets **Show all source**. Adding `?source` or `#source` to the address turns the toggles on for that visit.

## Decisions

[`decisions/`](decisions/) records the design rationale for the format, using [pinned-decision-tests](https://github.com/justengel/pinned-decision-tests) (`pdt`): each record gives the rule, why it was chosen and the rejected alternatives. Most records are unconfirmed proposals (`decided_by = "agent"`), not decisions confirmed by the author.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes to the format are recorded in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE) © 2026 Justin Engel

Privacy: the browser extension collects no data. See [PRIVACY.md](PRIVACY.md).
