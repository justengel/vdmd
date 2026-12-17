// Callout tone aliases error and critical = danger (Justin's decision, Dec 17, 2026).
import { describe, it, expect } from 'vitest';
import { render, lint, fmt } from '../src/index.js';
import { describeFormat, describeMarkdown } from '../src/describe.js';

const html = (s) => render(s).html;
const forms = [
  '::: error\nx\n:::\n',
  '::: critical\nx\n:::\n',
  '::: callout error\nx\n:::\n',
  '::: callout critical\nx\n:::\n',
  '::: callout tone=error\nx\n:::\n',
  '::: callout tone=critical\nx\n:::\n',
];

describe('error and critical are aliases of the danger callout', () => {
  const danger = html('::: callout danger\nx\n:::\n');
  it('::: callout danger renders the danger tone', () => {
    expect(danger).toContain('data-tone="danger"');
  });
  for (const f of forms) {
    it(JSON.stringify(f.split('\n')[0]) + ' renders exactly like ::: callout danger, with no warnings', () => {
      const r = render(f);
      expect(r.html).toBe(danger);
      expect(r.warnings).toEqual([]);
      expect(lint(f)).toEqual([]);
    });
    it(JSON.stringify(f.split('\n')[0]) + ' is formatted to ::: callout danger', () => {
      expect(fmt(f)).toBe('::: callout danger\nx\n:::\n');
      expect(fmt(fmt(f))).toBe(fmt(f));
    });
  }
  it('keeps titles, collapse and case-insensitive names', () => {
    expect(html('::: CRITICAL\n### Stop\nNo.\n:::\n')).toBe(html('::: callout danger\n### Stop\nNo.\n:::\n'));
    expect(fmt('::: error collapse\nx\n:::\n')).toBe('::: callout danger collapse\nx\n:::\n');
    expect(render('::: alert Critical\nx\n:::\n').warnings).toEqual([]);
    expect(html('::: admonition error\nx\n:::\n')).toBe(danger);
  });
  it('collapsible aliases use the Danger summary', () => {
    const h = html('::: critical collapse\nx\n:::\n');
    expect(h).toContain('data-tone="danger"');
    expect(h).toContain('Danger');
  });
  it('other unknown tones still warn', () => {
    expect(render('::: callout tone=fatal\nx\n:::\n').warnings.map((w) => w.code)).toEqual(['W204']);
    expect(render('::: fatal\nx\n:::\n').warnings.map((w) => w.code)).toEqual(['W201']);
  });
  it('describe() lists error and critical as callout danger', () => {
    const d = describeFormat();
    expect(d.aliases).toContainEqual({ name: 'error', means: 'callout danger' });
    expect(d.aliases).toContainEqual({ name: 'critical', means: 'callout danger' });
    expect(d.tones).toEqual(['note', 'info', 'tip', 'success', 'warning', 'danger']);
    expect(describeMarkdown(d)).toContain('error = callout danger; critical = callout danger');
  });
});
