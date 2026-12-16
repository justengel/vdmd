# AGENTS.md

Notes for coding agents working in this repository.

- Build: `npm run build` (viewer pages in dist/). Tests: `npm test`. Decision records: `pdt check`.
- docs/vdmd-for-agents.md and the managed section below are generated: run `node scripts/build-agent-docs.js` after changing blocks, options, warning codes or built-in extensions (tests fail when they are stale).
- Never commit personal information, secrets or tokens.

<!-- vdmd:start (managed by vdmd init; edits inside are replaced) -->
## Writing .vdmd documents

Decision and review documents in this project are .vdmd (vdoc markdown): GitHub Markdown plus ::: blocks. Full guide: https://justengel.github.io/vdmd/vdmd-for-agents.md

- Open a block with "::: NAME key=value flag" on one line and close it with ":::" alone.
- Blocks: callout (note|info|tip|success|warning|danger), cards, tabs, compare, board, metrics, progress, timeline, props, steps, tree, table, details, figure, section.
- Titles go in the body as "### Title" or "+++ Title", never on the opener.
- Spans: [Done]{.badge .green}, [12% over plan]{.red}, [+8%]{.up .green}, [key point]{.highlight}.
- Charts: "::: vd-chart kind=bar|line|area|scatter|stacked|pie x=Col y=Col,Col" around a plain Markdown table.
- No HTML, CSS, style= or hex colors. Values and dates are never reformatted.
- Start each document with the hidden line <!-- vdmd: https://justengel.github.io/vdmd/vdmd-for-agents.md --> (optional; hidden on GitHub and in the viewer).
- Developer extra (Node): "vdmd check FILE" lists warnings with a fix each.
<!-- vdmd:end -->
