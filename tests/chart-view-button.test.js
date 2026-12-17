// vd-chart table view: one small "Show table" / "Show chart" button in the
// top-right corner (Justin's decision, Dec 17, 2026).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const js = readFileSync(join(root, 'viewer', 'extensions.js'), 'utf8');
const css = readFileSync(join(root, 'viewer', 'styles.css'), 'utf8');

describe('vd-chart Show table / Show chart button', () => {
  it('uses one button that flips between Show table and Show chart', () => {
    expect(js).toContain("const label = t ? 'Show chart' : 'Show table';");
    expect(js).toContain("btn.addEventListener('click', () => show(!table));");
    expect(js).not.toContain("mk('Chart', true)");
    expect(js).not.toContain('vd-ext-views');
  });
  it('puts the button in the top-right corner of the block, not in a row above the chart', () => {
    expect(js).toContain('el.insertBefore(btn, el.firstChild);');
    expect(js).not.toContain('body.insertBefore(bar');
    expect(css).toMatch(/\.vd-ext > \.vd-ext-view \{[^}]*position: absolute; top: 8px; right: 10px;/);
    expect(css).not.toContain('.vd-ext-views');
  });
  it('keeps the button clear of the title, and of the chart or table when there is no title', () => {
    expect(css).toContain('.vd-ext:has(> .vd-ext-view) > .vd-ext-title { padding-right: 6.5rem;');
    expect(css).toContain('.vd-ext:has(> .vd-ext-view):not(:has(> .vd-ext-title)) { padding-top: 36px; }');
  });
  it('is small and subtle, and uses theme colors so it follows light and dark mode', () => {
    const rule = /\.vd-ext > \.vd-ext-view \{([^}]*)\}/.exec(css)[1];
    expect(rule).toContain('font-size: .75rem');
    expect(rule).toContain('color: var(--vd-muted)');
    expect(rule).toContain('border: 1px solid var(--vd-border)');
  });
  it('table=false still turns the button off', () => {
    const m = JSON.parse(readFileSync(join(root, 'extensions', 'vd-chart', 'vdocmd-extension.json'), 'utf8'));
    expect(m.tableView).toBe('table');
    expect(m.props.table.default).toBe(true);
    expect(js).toContain('block.props[tv] !== false');
  });
});
