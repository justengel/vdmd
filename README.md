# vdoc markdown

**vdoc markdown** (vdoc md for short) is GitHub-Flavored Markdown plus a small set of blocks: cards, tabs, metrics, filter tables, timelines and more. Files end in `.vdmd`. A file reads cleanly as plain text and on GitHub. In the viewer it renders as standard browser UI with no document scripts. The folder, package and CLI are still called `vdmd`.

Try it online: [cheat sheet on GitHub Pages](https://justengel.github.io/vdmd/cheat-sheet.html) (index: [justengel.github.io/vdmd](https://justengel.github.io/vdmd/)).

The full grammar is in [SPEC.md](SPEC.md) (V1.3).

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

Other blocks: `progress` (`- Label: 60%` or `3/5`), `timeline` (`- WHEN: event`), `steps` (a numbered list), `tree` (nested bullets), `details`, `figure`, `section`. `docs/samples/cheat-sheet.vdmd` shows every component, and `docs/samples/showcase.vdmd` is another tour.

Removed in V1.3 (pre-release, no migration): automatic status colors and `Key: Value` chips, number and date formatting, `(+8%)` deltas, `good=`, `highlight=`, `exclude=` (use `hide=`), `--- Label` children (use `+++ Label`), titles on the opener and the line-1 `uses:` header. `vdmd fmt` rewrites the last three.

## Open the viewer

Run `npm install` once, then `npm run build`. The build writes self-contained HTML files to `dist/`. Each one inlines its JavaScript, CSS and Mermaid, so nothing is fetched from the network when you open it.

| File | What it is |
|---|---|
| `dist/cheat-sheet.html` | Every component from the SPEC cheat sheet, with a local theme (`docs/samples/brand.theme.json`) |
| `dist/showcase.html` | A tour of every V1.3 block |
| `dist/design-review.html` | The design-review sample |
| `dist/sloppy-ai.html` | A deliberately messy AI-written sample. It shows the unclosed-block banner and lint warnings. |
| `dist/vdmd-viewer.html` | The empty viewer. Drag a `.vdmd` or `.md` file (and its `NAME.theme.json`) onto the page, or click **Open**. |

The viewer picks its document in this order:

1. A source embedded in the page (`<script type="text/vdmd" id="vdmd-src">`). This is how the sample pages work.
2. `?src=path/to/file.vdmd`. This uses `fetch`, so it only works over http(s). A theme the document names is fetched from the same folder, same origin only.
3. Drag-and-drop, or the **Open** button.

The toolbar has **Open**, a **Theme** menu, **Add theme**, a **Lock my theme** switch and a **warnings** count that opens the lint panel. An unclosed block runs to its parent's closer or the end of the file, and a banner at the top of the page links to it.

`node scripts/build-viewer.js --theme ./ocean.theme.json` inlines a theme file into every page, so the theme travels with the HTML.

## Open a file in the browser

**To view a .vdmd file run `vdmd open <file>`** (from a clone: `node bin/vdmd.js open <file>`).

Once `vdmd register` has been run (see below), double-clicking a `.vdmd` file opens it rendered in the browser.

From a clone, after `npm install`:

```sh
node bin/vdmd.js open path/to/file.vdmd
```

This renders the file into a self-contained viewer page (the viewer with the document embedded, plus any theme file the document names and any local images it shows) in the OS temp folder, and opens it in the default browser. Nothing is written next to your file, and no server runs.

| Option | Effect |
|---|---|
| `--browser brave`, `--browser chrome`, `--browser edge`, `--browser firefox` | Open in that browser instead of the default. A path to a browser executable also works. |
| `--watch` | Re-render whenever the file (or a `NAME.theme.json` next to it) is saved. The page reloads itself every 2 seconds. Press Ctrl+C to stop. |
| `--no-open` | Only write the page and print its path. |

To type `vdmd open file.vdmd`, run `npm link` once in the clone. `npx vdmd open file.vdmd` works from inside the clone after `npm install`.

### Double-click a .vdmd file

```sh
node bin/vdmd.js register     # associate .vdmd for this user
node bin/vdmd.js unregister   # undo it completely
```

- **Windows:** writes only under `HKCU\Software\Classes` (no admin). `.vdmd` is associated with `vdmd.Document`, whose open command runs a small `wscript.exe` shim in `%LOCALAPPDATA%\vdmd\`. The shim starts `node.exe` (absolute path recorded at registration) with `bin\vdmd.js open "%1"` in a hidden window, so no console flashes. A blue "vd" icon is set for `.vdmd`. If `.vdmd` already had a per-user association, `unregister` restores it. If Windows has a default app chosen in Settings > Default apps, that choice wins; pick "vdoc markdown document" there once.
- **Linux:** writes `~/.local/share/applications/vdmd-open.desktop` and a mime definition, and sets it as the default with `xdg-mime`.
- **macOS:** not supported; use `vdmd open <file>`.
- Moving or deleting the clone breaks the association until `register` is run again from the new location.

You can also double-click `dist/vdmd-viewer.html` (after `npm run build`) and drop a `.vdmd` file onto the page, or click **Open** and pick a file.

## CLI

```sh
node bin/vdmd.js fmt    file.vdmd [--write]            # canonical form (print, or rewrite in place)
node bin/vdmd.js lint   file.vdmd [--theme FILE]       # file:line CODE message; exit 1 on W1xx/W3xx
node bin/vdmd.js lint   NAME.theme.json                # check a theme file
node bin/vdmd.js render file.vdmd [--theme FILE] [-o out.html]   # sanitized HTML fragment
node bin/vdmd.js open   file.vdmd [--browser NAME] [--watch]      # open in the browser
```

`lint` and `render` resolve `theme:` next to the document. `--theme FILE` overrides it. `npm run fmt -- file.vdmd` and `npm run lint -- file.vdmd` do the same; `npm test` runs the test suite.

`fmt` writes per-component spacing (callouts and list blocks compact, one blank line before each later child, blank lines around tables), proposes missing closers, and rewrites V1 forms. It applies spacing only when the rendered HTML stays the same, and it never deletes text. `docs/samples/sloppy-ai.fmt.vdmd` shows what it makes of `docs/samples/sloppy-ai.vdmd`.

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
- The cascade is built-in < your default < document < section < your lock, plus a 4.5:1 contrast floor.
- The built-in themes are `clean`, `slate`, `warm` and `dark`. A missing theme falls back to the default with W217.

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

## On GitHub

GitHub doesn't know `:::`, so openers, closers and `+++` lines show as text, and in the compact form a closer can trail the last paragraph. Spans show their braces (`[Done]{.badge .green}`), which still reads as an annotation. Front matter shows as a small table. Tables, lists and headings render normally. The test suite checks that an opener is never swallowed by the text before it.

## Security model

- Documents never run code. markdown-it runs with `html: false`, so raw HTML shows as text (W501). All output passes through DOMPurify; `style=` attributes, `<style>`, scripts and event handlers are removed.
- Span words and style values are a fixed vocabulary. They become `vd-` classes and `data-` attributes, never CSS from the document.
- Interactive parts (tabs, filters, sort, reveal toggles, tree toggles) are built by the viewer from data attributes after sanitizing.
- Mermaid runs with `securityLevel: "strict"`, and its SVG is sanitized.
- Sample pages carry a CSP with `default-src 'none'`. Theme paths stay inside the document's folder, and nothing is fetched cross-origin.

## Known limitations

- **File size:** each `dist/*.html` is about 5.9 MB, almost all of it inlined Mermaid.
- **Container queries** need a 2023+ browser.
- **Tests:** jsdom has no layout engine. DOM structure and behaviour are tested; visual layout and Mermaid drawing are not.
- **Not built:** the VS Code preview and the browser extension.

## Viewer extras

- **Source view:** the viewer's **Settings** menu has a **Show source toggles** switch (off by default, remembered by the browser). With it on, each block and section gets a **Source** button that shows its original `.vdmd` lines, and the toolbar gets **Show all source**. Adding `?source` or `#source` to the address turns the toggles on for that visit.

## Decisions

[`decisions/`](decisions/) records the design rationale for the format, using [pinned-decision-tests](https://github.com/justengel/pinned-decision-tests) (`pdt`): each record gives the rule, why it was chosen and the rejected alternatives. Most records are unconfirmed proposals (`decided_by = "agent"`), not decisions confirmed by the author.

## License

[MIT](LICENSE) © 2026 Justin Engel
