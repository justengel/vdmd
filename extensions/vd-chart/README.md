# vd-chart (built-in extension)

Charts from the first Markdown table in the block: bar, line, area, scatter,
stacked bar and pie. Without vdoc Markdown (GitHub, plain Markdown viewers) the table
is shown as it is. In the viewer each chart has a small **Show table** button in its top-right corner (it reads **Show chart** while the table is shown);
the table view is the viewer's own filterable table (search and sort).

~~~text
::: vd-chart kind=bar x=Quarter y=Revenue,Margin
### Revenue and margin by quarter

| Quarter | Revenue | Margin |
|---|---|---|
| Q1 | 1.1 | 12 |
| Q2 | 1.25 | 14 |
| Q3 | 1.4 | 15 |
:::
~~~

| Prop | Values | Default |
|---|---|---|
| `kind` | `bar` (grouped bars when `y` names several columns), `line`, `area`, `scatter` (numeric `x`), `stacked` (one stacked bar per row), `pie` (`x` labels, first `y` column values) | `bar` |
| `x` | label column, or the number column for scatter | the first column |
| `y` | one or more value columns, comma separated (up to 6) | the first column with numbers |
| `height` | line, area and scatter height, 120-600 | 220 |
| `table` | `false` turns the **Show table** button off (chart only) | `true` |

Values are read from the start of each cell: `1,250`, `$4.5M`, `12%` and
`-3` all work; the cell text is shown as written. Stacked bars treat negative
values as 0, and pie charts skip values that aren't positive. A table with no
numbers, or a column that doesn't exist, shows the plain table with lint
warning W602. There is no size limit on the table (Justin's decision): the
raw text stays a plain Markdown table.
