// vd-chart: a built-in vdocmd extension.
//   ::: vd-chart kind=line x=Quarter y=Revenue,Margin
//   ### Revenue and margin
//   | Quarter | Revenue | Margin |
//   |---|---|---|
//   | Q1 | 1.1 | 12% |
//   :::
// kind: bar, line, area, scatter, stacked (stacked bars) or pie. x is the
// label column (a number column for scatter), y one or more value columns
// (pie uses the first). It reads only the parsed table it is given and builds
// its output with ui.h() and ui.svg(); the vdocmd core sanitizes that output and
// puts it in the block's closed shadow root. No DOM access, no network, no
// storage, no globals. The core adds the Show table / Show chart button (prop table).

const NUM_RE = /^[^\d.+-]*([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|[+-]?\.\d+)/;

// "1,250", "$4.5M", "12%", "-3" -> number; anything else -> null.
export function parseValue(text) {
  const s = String(text == null ? '' : text).trim().replace(/[\u2212]/g, '-');
  if (!s || /^[-\u2013\u2014]$/.test(s)) return null;
  const m = NUM_RE.exec(s);
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

const norm = (s) => String(s || '').trim().toLowerCase();
const cell = (r, i) => String(r[i] == null ? '' : r[i]);
export const MAX_SERIES = 6;

// Picks the x column and the y columns and reads the rows.
// Returns { xName, series: [{ name, col }], rows: [{ label, x, cells: [{ text, value }] }] }.
export function chartData(table, props) {
  if (!table || !table.head || !table.head.length) throw new Error('needs a Markdown table in the block');
  const head = table.head;
  const find = (name, what) => {
    const i = head.findIndex((h) => norm(h) === norm(name));
    if (i < 0) throw new Error(what + ' column "' + String(name).trim() + '" not found (columns: ' + head.join(', ') + ')');
    return i;
  };
  const xi = props.x ? find(props.x, 'x') : 0;
  let ys;
  if (props.y) {
    ys = [...new Set(String(props.y).split(',').map((s) => s.trim()).filter(Boolean).map((n) => find(n, 'y')))];
    if (ys.length > MAX_SERIES) throw new Error('at most ' + MAX_SERIES + ' y columns');
  } else {
    const yi = head.findIndex((h, i) => i !== xi && table.rows.some((r) => parseValue(r[i]) !== null));
    if (yi < 0) throw new Error('no numeric column found; add y=COLUMN');
    ys = [yi];
  }
  if (!ys.length) throw new Error('add y=COLUMN');
  const rows = table.rows.map((r) => ({ label: cell(r, xi), x: parseValue(r[xi]), cells: ys.map((i) => ({ text: cell(r, i), value: parseValue(r[i]) })) }));
  for (let k = 0; k < ys.length; k++) if (!rows.some((r) => r.cells[k].value !== null)) throw new Error('column "' + head[ys[k]] + '" has no numbers');
  return { xName: head[xi], series: ys.map((i) => ({ name: head[i], col: i })), rows };
}

const pct = (v) => (Math.round(v * 1000) / 10) + '%';
const f1 = (v) => v.toFixed(1);
const range = (vals) => {
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  return [lo, hi === lo ? lo + 1 : hi];
};
const nums = (d) => d.rows.flatMap((r) => r.cells.map((c) => c.value)).filter((v) => v !== null);
const label = (title, d) => (title || d.series.map((s) => s.name).join(', ')) + ': ' + d.rows.map((r) => r.label + ' ' + r.cells.map((c) => c.text).join(' / ')).join(', ');

function legend(ui, d) {
  return d.series.length < 2 ? null : ui.h('div', { class: 'legend' }, d.series.map((s, k) => ui.h('span', { class: 'key' }, ui.h('i', { class: 's' + k }), s.name)));
}

// bar (one bar per row and series) and stacked (one stacked bar per row)
function bars(ui, d, title, stacked) {
  const rows = d.rows.filter((r) => r.cells.some((c) => c.value !== null));
  const totals = rows.map((r) => r.cells.reduce((a, c) => a + Math.max(0, c.value || 0), 0));
  const [lo, hi] = stacked ? [0, Math.max(...totals, 1e-9)] : range(nums(d));
  const span = hi - lo;
  const zero = (0 - lo) / span;
  return ui.h('div', { class: 'chart bars', role: 'img', 'aria-label': label(title, d) },
    legend(ui, d),
    ui.h('div', { class: 'axis' }, ui.h('span', {}, d.xName), ui.h('span', {}, d.series.map((s) => s.name).join(stacked ? ' + ' : ' / '))),
    rows.map((r, ri) => {
      let acc = 0;
      const segs = r.cells.map((c, k) => {
        if (c.value === null) return null;
        if (stacked) {
          const w = Math.max(0, c.value) / span;
          const s = ui.h('span', { class: 'bar s' + k, style: '--l:' + pct(acc) + ';--w:' + pct(w) });
          acc += w;
          return s;
        }
        const w = Math.abs(c.value) / span;
        return ui.h('span', { class: 'track' }, ui.h('span', { class: 'bar s' + k + (c.value < 0 ? ' neg' : ''), style: '--l:' + pct(c.value < 0 ? zero - w : zero) + ';--w:' + pct(w) }));
      });
      const text = stacked ? String(Math.round(totals[ri] * 100) / 100) : r.cells.map((c) => c.text).join(' / ');
      return ui.h('div', { class: 'row', title: r.label + ': ' + r.cells.map((c, k) => d.series[k].name + ' ' + c.text).join(', ') },
        ui.h('span', { class: 'label' }, r.label),
        stacked ? ui.h('span', { class: 'track' }, segs) : ui.h('span', { class: 'tracks' }, segs),
        ui.h('span', { class: 'value' }, text));
    }));
}

// line, area and scatter share one SVG plot
function plot(ui, d, title, height, kind) {
  const W = 400;
  const H = Math.round((height / 640) * W * 1.6);
  const pad = { l: 8, r: 8, t: 16, b: 26 };
  const scatter = kind === 'scatter';
  const rows = scatter ? d.rows.filter((r) => r.x !== null) : d.rows;
  if (scatter && !rows.length) throw new Error('scatter needs numbers in the x column "' + d.xName + '"');
  const [lo, hi] = range(nums(d));
  const n = rows.length;
  const xs = rows.map((r) => r.x);
  const xlo = Math.min(...xs);
  const xhi = Math.max(...xs);
  const X = scatter
    ? (i) => pad.l + (xhi === xlo ? 0.5 : (xs[i] - xlo) / (xhi - xlo)) * (W - pad.l - pad.r)
    : (i) => pad.l + (n === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (n - 1));
  const Y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const every = Math.max(1, Math.ceil(n / 8));
  const anchor = (i) => (i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle');
  const ticks = scatter
    ? [[xlo, pad.l, 'start'], [xhi, W - pad.r, 'end']].map(([v, x, a]) => ui.svg('text', { class: 'tick', x, y: H - 8, 'text-anchor': a }, String(v)))
    : rows.map((r, i) => (i % every === 0 || i === n - 1 ? ui.svg('text', { class: 'tick', x: f1(X(i)), y: H - 8, 'text-anchor': anchor(i) }, r.label) : null));
  const one = d.series.length === 1 && n <= 12 && !scatter;
  const series = d.series.map((s, k) => {
    const pts = rows.map((r, i) => (r.cells[k].value === null ? null : [X(i), Y(r.cells[k].value), r, i])).filter(Boolean);
    const line = pts.map((p) => f1(p[0]) + ',' + f1(p[1])).join(' ');
    return ui.svg('g', { class: 's' + k },
      kind === 'area' && pts.length > 1 ? ui.svg('polygon', { class: 'fill', points: f1(pts[0][0]) + ',' + f1(Y(Math.max(lo, 0))) + ' ' + line + ' ' + f1(pts[pts.length - 1][0]) + ',' + f1(Y(Math.max(lo, 0))) }) : null,
      scatter ? null : ui.svg('polyline', { class: 'path', points: line }),
      pts.map(([x, y, r, i]) => ui.svg('g', {},
        ui.svg('circle', { class: 'dot', cx: f1(x), cy: f1(y), r: scatter ? 4.5 : 3.5 }, ui.svg('title', {}, (scatter ? d.xName + ' ' + r.label + ', ' : r.label + ': ') + s.name + ' ' + r.cells[k].text)),
        one ? ui.svg('text', { class: 'val', x: f1(x), y: f1(y - 7), 'text-anchor': anchor(i) }, r.cells[k].text) : null)));
  });
  return ui.h('div', { class: 'chart' }, legend(ui, d),
    ui.svg('svg', { class: 'plot ' + kind, viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': label(title, d) },
      ui.svg('line', { class: 'base', x1: pad.l, x2: W - pad.r, y1: f1(Y(lo)), y2: f1(Y(lo)) }),
      lo < 0 ? ui.svg('line', { class: 'zero', x1: pad.l, x2: W - pad.r, y1: f1(Y(0)), y2: f1(Y(0)) }) : null,
      series, ticks));
}

// pie: labels from x, values from the first y column (negative and empty skipped)
function pie(ui, d, title) {
  const slices = d.rows.map((r) => ({ label: r.label, text: r.cells[0].text, v: r.cells[0].value })).filter((s) => s.v !== null && s.v > 0);
  const total = slices.reduce((a, s) => a + s.v, 0);
  if (!total) throw new Error('pie needs positive numbers in "' + d.series[0].name + '"');
  const R = 90;
  const C = 100;
  let a = -Math.PI / 2;
  const pt = (ang) => f1(C + R * Math.cos(ang)) + ' ' + f1(C + R * Math.sin(ang));
  const parts = slices.map((s, i) => {
    const frac = s.v / total;
    const b = a + frac * 2 * Math.PI;
    const shape = frac >= 0.9999
      ? ui.svg('circle', { class: 'slice s' + (i % MAX_SERIES), cx: C, cy: C, r: R })
      : ui.svg('path', { class: 'slice s' + (i % MAX_SERIES), d: 'M' + C + ' ' + C + ' L' + pt(a) + ' A' + R + ' ' + R + ' 0 ' + (b - a > Math.PI ? 1 : 0) + ' 1 ' + pt(b) + ' Z' });
    a = b;
    return ui.svg('g', {}, shape, ui.svg('title', {}, s.label + ': ' + s.text + ' (' + pct(frac) + ')'));
  });
  return ui.h('div', { class: 'chart pie', role: 'img', 'aria-label': (title || d.series[0].name) + ': ' + slices.map((s) => s.label + ' ' + pct(s.v / total)).join(', ') },
    ui.svg('svg', { class: 'disc', viewBox: '0 0 200 200' }, parts),
    ui.h('div', { class: 'legend col' }, slices.map((s, i) => ui.h('span', { class: 'key' }, ui.h('i', { class: 's' + (i % MAX_SERIES) }), s.label + ' ', ui.h('b', {}, pct(s.v / total))))));
}

export function render(block, ui) {
  const p = block.props;
  const d = chartData(block.table, p);
  const k = p.kind;
  if (k === 'pie') return pie(ui, d, block.title);
  if (k === 'line' || k === 'area' || k === 'scatter') return plot(ui, d, block.title, p.height, k);
  return bars(ui, d, block.title, k === 'stacked');
}
