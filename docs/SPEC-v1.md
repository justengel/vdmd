# VDMD v1 specification (prototype)

.vdmd ("visual doc markdown") is a superset of GitHub-Flavored Markdown. Files read cleanly as plain text and render rich, script-free components in a browser viewer. The viewer also accepts .md.

## 1. One-page grammar (canonical cheat sheet)

```text
VDMD v1 CHEAT SHEET - GitHub Markdown + blocks. Anything not listed is plain GFM.
HEADER   optional line 1 only: uses: theme=NAME   (no front matter, nothing else)
OPEN     :::{name} Optional Title key=value flag   (one line; options after title)
CLOSE    :::                       bare, on its own line; one per opener
CHILD    --- Label                 starts a child in cards|tabs|compare|board
DIVIDER  ***                       divider inside a child
SPACING  blank line before/after every opener, closer and --- Label line
NESTING  max 2 levels (block inside block, never deeper)
BLOCKS   name      options (first = default)               body
callout   tone=info|tip|success|warning|danger  collapse    any Markdown
cards     cols=auto|1|2|3|4  mobile=stack|scroll           --- Label children
tabs      mobile=tabs|accordion                             --- Label children
compare   mobile=stack|tabs                                 2-3 --- Label children
board     mobile=scroll|stack                               --- Column, bullets = items
metrics   cols=auto|2|3|4                                   - Label: value (+5%)
progress  (none)                                            - Label: 60%
timeline  dir=down|across                                   - 2026-03: Event
steps     (none)                                            1. 2. 3. list
tree      collapse                                          nested bullets
table     search filter=Col,Col sort=Col|Col:desc exclude=Col mobile=scroll|cards
          body: exactly one pipe table
details   open                                              title = summary line
figure    width=normal|wide|full                            ![alt](src) + caption
section   theme=NAME density=cozy|compact                   scopes theme to body
ALIASES  :::{note|tip|info|warning|danger} = callout with that tone
PROPS    a paragraph made only of "Key: value" lines renders as chips:
           Owner: Ops
           Due: 2026-12-20
STATUS   Done | In progress | Open | At risk | Blocked -> auto-colored anywhere
TOOLTIP  [term](# "definition")   -> dotted underline + hover text
FOOTNOTE text[^1]   ...   [^1]: Source
DIAGRAM  ```mermaid fenced block
AUTO     numbers, status colors, cols, mobile layout, trend arrows are inferred
RECOVERY unclosed block ends before next # or ## heading, or at EOF (lint warns)
FORMAT   vdmd fmt canonicalizes: :::{x}, key=value, lowercase names, no trailing spaces
DON'T
- no HTML, scripts, style=, classes, or ::item lines
- no bold-as-title; titles go on the opener or after ---
- no options on their own line; no YAML; no extra header lines
- no invented block names, options, or values outside the lists above
- headings inside a block are just content; never duplicate content for mobile
- --- Label outside child-blocks is literal text; *** never starts a child
```

## 2. Settled design decisions

- Built on markdown-it; inherits GFM tables, footnotes [^1], task lists, strikethrough, autolinks, code highlighting; Mermaid via ```mermaid fences; DOMPurify gates all output.
- Blocks open with `:::{name} Title key=value flag` (single-line title on the opener). `::: {name}` is accepted and normalized.
- Children inside cards, tabs, compare and board are separated by `--- Label` lines. A bare `:::` closes the innermost open block. `***` is a divider inside a child. Headings inside a child are plain content. Titles are never inferred from bold text.
- One primitive per concept with small fixed option lists (one callout with tone=; aliases :::{note|tip|info|warning|danger}). Simple blocks (metrics, progress, timeline, tree, steps) use plain Markdown lists. No ::item lines. Nesting max 2 levels.
- Script-free: no raw HTML rendering (html: false in markdown-it), no scripts, no style=, no classes. Themes change design tokens only.
- No document header. At most one optional first line `uses: theme=NAME`.
- Mobile: each block switches layout automatically (container width), optional one-word `mobile=` hint; content is never duplicated.
- Theme cascade, lowest to highest: built-in < user default (localStorage in viewer) < document (uses: theme=) < section (:::{section theme=...}) < user lock ("always use my theme"), plus an accessibility contrast floor that always wins.
- Filter tables: `:::{table} search filter=Status,Category sort=Due exclude=Notes` around exactly one pipe table; one toolbar row (search + one compact dropdown per filter column + "N of M · Clear"), clickable sortable headers with ↑/↓; excluded columns get no filter/sort and search skips them.
- Tooltips: `[term](# "definition")` renders with a dotted underline only (no icon), keyboard-focusable, hover/tap to open.
- References: standard GFM footnotes with hover preview and jump/back.
- Metric trend colors are NEUTRAL by default; `good=up` or `good=down` on the metrics opener (or per item `{good=down}` is NOT supported in v1; opener only) enables green/red.
- Metadata: a paragraph made only of `Key: Value` lines (one per line) renders as property chips. Caveat for README: on github.com consecutive lines merge into one paragraph.

## 3. The five AI-parser rules

### 1 Forgiving parsing

| Agent wrote | Parser accepts or infers | Renders |
|---|---|---|
| ::: {Cards} Team | Space removed, name lower-cased to cards | Card grid titled Team |
| :::{callout} Heads up tone: WARNING | tone=warning | Amber callout titled Heads up |
| Opener followed by trailing spaces and 3 blank lines | Extra whitespace ignored | Normal block; fmt collapses it to 1 blank line |

### 2 Auto-inference

| Agent wrote | Parser accepts or infers | Renders |
|---|---|---|
| Table cells done, blocked, at risk | Status vocabulary, any case | Green, red and amber pills |
| :::{cards} with 4 children and no cols | cols=auto: 1-3 children -> that many columns, 4 -> 2, 5-6 -> 3, 7+ -> 4 | 2x2 grid; stacked on mobile |
| - Revenue: 1250000 (+8%) | Number formatted to 1.25M; sign gives the trend direction (years, IDs and ZIP codes are left alone) | Tile 1.25M up-arrow 8% |

### 3 Safe auto-recovery

| Agent wrote | Parser accepts or infers | Renders |
|---|---|---|
| :::{callout} Note, some text, then ## Next with no closer | Block closes just before ## Next | Callout, then the H2; lint W101 |
| :::{tabs} never closed | Block closes at end of file | Tabs; lint W101 |
| Unclosed :::{cards} containing ### Sub, then ## Part 2 | ### stays content; block closes at ## | Card with a subheading; next section outside |
| Closed :::{cards} whose child contains ## Step 1 and ## Step 2 | The block has a matching closer, so the headings are content | One card grid; headings inside the card; no warning |
| :::{cards} with an unclosed :::{note} inside, then one ::: | The ::: closes the cards; the note ends there too | Note inside the card; lint W101 on the note |

### 4 Tiny grammar

| Agent wrote | Parser accepts or infers | Renders |
|---|---|---|
| :::{warning} Careful | Alias for callout tone=warning | Amber callout |
| :::{cards} cols=6 | Clamped to 4 (the maximum); lint W203 | 4-column grid |
| **Q3 Plan** as the first line of a child | Not treated as a title (titles are never inferred from bold); lint hint suggests --- Q3 Plan | Bold paragraph |

### 5 Key-value metadata

| Agent wrote | Parser accepts or infers | Renders |
|---|---|---|
| Owner: Ops / Due: 2026-12-20 | Two properties; the date is recognized | Chips Owner - Ops and Due - Dec 20, 2026 |
| status: at risk | Key Status, status value At risk | Amber chip |
| Note: call the vendor first. | Not a chip: the value ends in . ! ? or is over 60 characters | Ordinary paragraph |

Additional rule details:
- Forgiving: `:::{cards}`, `::: {cards}`, `::: {Cards}` all mean cards. Options accept `key=value`, `key: value`, `key = value`, any case for names, option keys and enum values. Unknown options are dropped with a lint warning. Out-of-range values are clamped (cols max 4) with a warning. Trailing spaces and extra blank lines are ignored.
- Auto-inference: status words Done | In progress | Open | At risk | Blocked (any case) anywhere in table cells, metadata values, or as whole list items render as colored status pills (Done=success, In progress=accent, Open=neutral, At risk=warning, Blocked=danger). Numbers in metrics are formatted (1250000 -> 1.25M; leave years 1900-2100, IDs with leading zeros, ZIP-like 5-digit codes and values with units alone). cols=auto: 1-3 children -> that many columns, 4 -> 2, 5-6 -> 3, 7+ -> 4. Trend direction from the sign in the parenthesised delta: (+8%) up, (-0.4%) down.
- Safe auto-recovery: only a genuinely unclosed block is auto-closed. Closers are paired with openers by a lookahead that ignores code fences: at any line, the `:::` closers later in the file that are not used by blocks opened later belong to the blocks already open, outermost first. When there are fewer of them than open blocks, the innermost blocks are the unclosed ones. A genuinely unclosed block closes just before the next `#` or `##` heading that is outside any code fence, or at the closer of its enclosing block, or at end of file, whichever comes first. Lint warning W101 with line number. In a block that has a matching closer, `#` and `##` headings are plain content, like `###` and deeper.
- Tiny grammar: the cheat sheet above is the whole core spec.
- Key-value metadata: a line matches `^[A-Za-z][A-Za-z0-9 _-]{0,30}\s*:\s*\S` and the value is at most 60 characters and does not end in . ! or ?. A paragraph becomes chips only if every line matches. Keys are normalized to Title case by fmt (`owner : Ops` -> `Owner: Ops`, `DUE: x` -> `Due: x`); status values normalized (`done` -> `Done`). Dates YYYY-MM-DD render as e.g. Dec 20, 2026.

## 4. Sloppy sample and its canonical vdmd fmt output

Sloppy:

```text
uses: theme=Ocean
# Q4 Launch
owner : Ops
DUE: 2026-12-20
::: {METRICS}
- Revenue: 1250000 (+8%)
- Churn: 2.1% (-0.4%)   
:::
::: {Cards}  cols: 2
--- Build
status: done
--- QA
Status: blocked
:::   
:::{callout} heads up  tone: Warning
Vendor freeze starts Dec 18.
## Rollout
```

Canonical (expected `vdmd fmt` output):

```text
uses: theme=ocean
# Q4 Launch

Owner: Ops
Due: 2026-12-20

:::{metrics}

- Revenue: 1250000 (+8%)
- Churn: 2.1% (-0.4%)

:::

:::{cards} cols=2

--- Build

Status: Done

--- QA

Status: Blocked

:::

:::{callout} heads up tone=warning

Vendor freeze starts Dec 18.

:::

## Rollout
```

## 5. V1 core blocks

| Block | Purpose | Options | Mobile default | Plain GFM fallback |
|---|---|---|---|---|
| callout | Note or warning box | tone=info\|tip\|success\|warning\|danger; collapse | Full width | Opener line shown as text, then the body |
| cards | Grid of labelled panels | cols=auto\|1\|2\|3\|4; mobile=stack\|scroll | Stack | --- Label lines read as plain separators, content in order |
| tabs | Switchable views | mobile=tabs\|accordion | Accordion | All tabs shown one after another |
| compare | Side-by-side options | mobile=stack\|tabs | Stack | Sections one after another |
| board | Kanban-style columns | mobile=scroll\|stack | Horizontal scroll | Column labels plus bullet lists |
| metrics | KPI tiles | cols=auto\|2\|3\|4 | 2-up grid | Bullet list Label: value (+x%) |
| progress | Progress bars | none | Full-width bars | Bullet list Label: 60% |
| timeline | Dated events | dir=down\|across | Down | Dated bullet list |
| steps | Numbered procedure | none | Vertical | Numbered list |
| tree | Hierarchy | collapse | Indented, collapsible | Nested bullets |
| table | Searchable, filterable table | search; filter=Col,Col; sort=Col\|Col:desc; exclude=Col; mobile=scroll\|cards | Scroll | Plain pipe table |
| details | Collapsible section | open | Collapsed | Title line plus the body |
| figure | Image with caption | width=normal\|wide\|full | Full | Image plus caption paragraph |
| section | Theme scope (the section level of the theme cascade) | theme=NAME; density=cozy\|compact | Inherits | Body as normal |

## 6. Lint codes (suggested)

- W101 unclosed block auto-closed (line)
- W102 stray closer with no open block (rendered as text)
- W201 unknown block name (rendered as a plain container showing its content, with a small "unknown block" chip)
- W202 unknown option dropped
- W203 value out of range, clamped
- W204 invalid enum value, default used
- W301 nesting deeper than 2 levels
- W302 --- Label outside a child-block (literal text)
- W401 bold first line in a child looks like a title (hint: use --- Label)
- W501 raw HTML present (escaped, not rendered)
