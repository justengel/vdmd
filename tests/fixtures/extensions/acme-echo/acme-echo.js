export function render(block, ui) {
  const out = ui.h('div', { class: 'echo', 'data-count': block.props.count, 'data-tone': block.props.tone },
    ui.h('strong', {}, block.title || ''),
    ui.h('span', { class: 'label' }, block.props.label || ''),
    ui.h('span', { class: 'rows' }, String(block.table ? block.table.rows.length : 0)),
    ui.h('span', { class: 'items' }, String(block.list ? block.list.length : 0)),
    ui.h('span', { class: 'kids' }, String(block.children ? block.children.length : 0)));
  const btn = ui.h('button', { class: 'bump' }, 'clicks: 0');
  let n = 0;
  ui.on(btn, 'click', () => { n++; btn.textContent = 'clicks: ' + n; });
  return [out, btn];
}
