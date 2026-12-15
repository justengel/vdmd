# vd-chart (built-in extension)

Bar and line charts from the first Markdown table in the block. Without vdmd
(GitHub, plain Markdown viewers) the table is shown as it is.

```text
::: vd-chart kind=bar y=Revenue
### Revenue by quarter ($M)

| Quarter | Revenue |
|---|---|
| Q1 | 1.1 |
| Q2 | 1.25 |
| Q3 | 1.4 |
:::
```

| Prop | Values | Default |
|---|---|---|
| `kind` | `bar` (one horizontal bar per row), `line` | `bar` |
| `x` | label column name | the first column |
| `y` | value column name | the first column with numbers |
| `height` | line chart height, 120-600 | 220 |

Values are read from the start of each cell: `1,250`, `$4.5M`, `12%` and
`-3` all work; the cell text is shown as written. A table with no numbers, or
a column that doesn't exist, shows the plain table with lint warning W602.
