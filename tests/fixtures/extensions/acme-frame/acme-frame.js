export function render(block, ui) {
  return ui.h('p', { class: 'framed' }, (block.title || '') + ' / ' + block.props.label + ' / rows ' + (block.table ? block.table.rows.length : 0));
}
