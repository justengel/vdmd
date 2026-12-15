// vd-chart: a built-in vdmd extension (V2 stage 1 sample).
//   ::: vd-chart kind=bar y=Revenue
//   ### Revenue by quarter
//   | Quarter | Revenue |
//   |---|---|
//   | Q1 | 1.1 |
//   :::
// It reads only the parsed table it is given and builds its output with ui.h()
// and ui.svg(); the vdmd core sanitizes that output and puts it in the block's
// closed shadow root. No DOM access, no network, no storage, no globals.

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

// Picks the label and value columns and reads the points.
export function chartData(table, props) {
  if (!table || !table.head || !table.head.length) throw new Error('needs a Markdown table in the block');
  const head = table.head;
  const find = (name, what) => {
    const i = head.findIndex((h) => norm(h) === norm(name));
    if (i < 0) throw new Error(what + ' column "' + name + '" not found (columns: ' + head.join(', ') + ')');
    return i;
  };
  const xi = props.x ? find(props.x, 'x') : 0;
  let yi;
  if (props.y) yi = find(props.y, 'y');
  else {
    yi = head.findIndex((h, i) => i !== xi && table.rows.some((r) => parseValue(r[i]) !== null));
    if (yi < 0) throw new Error('no numeric column found; add y=COLUMN');
  }
  const points = table.rows
    .map((r) => ({ label: String(r[xi] == null ? '' : r[xi]), text: String(r[yi] == null ? '' : r[yi]), value: parseValue(r[yi]) }))
    .filter((p) => p.value !== null);
  if (!points.length) throw new Error('column "' + head[yi] + '" has no numbers');
  return { xName: head[xi], yName: head[yi], points };
}

const pct = (v) => (Math.round(v * 1000) / 10) + '%';

function bars(ui, d, title) {
  const lo = Math.min(0, ...d.points.map((p) => p.value));
  const hi = Math.max(0, ...d.points.map((p) => p.value));
  const span = hi - lo || 1;
  const zero = (0 - lo) / span;
  return ui.h('div', { class: 'chart bars', role: 'img', 'aria-label': (title || d.yName) + ': ' + d.points.map((p) => p.label + ' ' + p.text).join(', ') },
    ui.h('div', { class: 'axis' }, ui.h('span', {}, d.xName), ui.h('span', {}, d.yName)),
    d.points.map((p) => {
      const w = Math.abs(p.value) / span;
      const left = p.value < 0 ? zero - w : zero;
      return ui.h('div', { class: 'row', title: p.label + ': ' + p.text },
        ui.h('span', { class: 'label' }, p.label),
        ui.h('span', { class: 'track' }, ui.h('span', { class: p.value < 0 ? 'bar neg' : 'bar', style: '--l:' + pct(left) + ';--w:' + pct(w) })),
        ui.h('span', { class: 'value' }, p.text));
    }));
}

function line(ui, d, title, height) {
  const W = 400;
  const H = Math.round((height / 640) * W * 1.6);
  const pad = { l: 8, r: 8, t: 16, b: 26 };
  const vals = d.points.map((p) => p.value);
  const lo = Math.min(0, ...vals);
  const hi = Math.max(...vals, lo + 1e-9);
  const n = d.points.length;
  const X = (i) => pad.l + (n === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (n - 1));
  const Y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const pts = d.points.map((p, i) => X(i).toFixed(1) + ',' + Y(p.value).toFixed(1)).join(' ');
  const every = Math.max(1, Math.ceil(n / 8));
  return ui.svg('svg', { class: 'chart line', viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': (title || d.yName) + ': ' + d.points.map((p) => p.label + ' ' + p.text).join(', ') },
    ui.svg('line', { class: 'base', x1: pad.l, x2: W - pad.r, y1: Y(lo), y2: Y(lo) }),
    lo < 0 ? ui.svg('line', { class: 'zero', x1: pad.l, x2: W - pad.r, y1: Y(0), y2: Y(0) }) : null,
    ui.svg('polyline', { class: 'path', points: pts }),
    d.points.map((p, i) => ui.svg('g', {},
      ui.svg('circle', { class: 'dot', cx: X(i).toFixed(1), cy: Y(p.value).toFixed(1), r: 3.5 }, ui.svg('title', {}, p.label + ': ' + p.text)),
      i % every === 0 || i === n - 1 ? ui.svg('text', { class: 'tick', x: X(i).toFixed(1), y: H - 8, 'text-anchor': i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle' }, p.label) : null,
      ui.svg('text', { class: 'val', x: X(i).toFixed(1), y: (Y(p.value) - 7).toFixed(1), 'text-anchor': i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle' }, n <= 12 ? p.text : ''))));
}

export function render(block, ui) {
  const d = chartData(block.table, block.props);
  return block.props.kind === 'line' ? line(ui, d, block.title, block.props.height) : bars(ui, d, block.title);
}
