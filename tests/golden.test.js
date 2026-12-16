import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fmt, lint, render } from '../src/index.js';

// Lint codes for which fmt applies a reviewable fix that changes the rendering:
// proposed closers, V1 rewrites, moved opener titles and bare values.
const REWRITES = new Set(['W101', 'W105', 'W206', 'W208', 'W303']);

const dir = join(dirname(fileURLToPath(import.meta.url)), 'golden');
const read = (f) => readFileSync(join(dir, f), 'utf8');
const cases = readdirSync(dir)
  .filter((f) => f.endsWith('.vdocmd') && !f.endsWith('.fmt.vdocmd'))
  .map((f) => f.slice(0, -'.vdocmd'.length))
  .sort();

describe('golden corpus', () => {
  it('has at least 25 cases, each with .fmt.vdocmd and .lint.json', () => {
    expect(cases.length).toBeGreaterThanOrEqual(25);
    for (const c of cases) {
      expect(existsSync(join(dir, `${c}.fmt.vdocmd`)), `${c}.fmt.vdocmd`).toBe(true);
      expect(existsSync(join(dir, `${c}.lint.json`)), `${c}.lint.json`).toBe(true);
    }
  });
});

describe.each(cases)('%s', (name) => {
  const src = read(`${name}.vdocmd`);
  const canonical = read(`${name}.fmt.vdocmd`);

  it('fmt matches golden output', () => {
    expect(fmt(src)).toBe(canonical);
  });

  it('fmt is idempotent', () => {
    expect(fmt(canonical)).toBe(canonical);
    expect(fmt(fmt(src))).toBe(fmt(src));
  });

  it('lint codes match', () => {
    const expected = JSON.parse(read(`${name}.lint.json`));
    expect(lint(src).map((w) => w.code)).toEqual(expected);
  });

  it('fmt never changes the rendered HTML unless it applies a fix', () => {
    const codes = lint(src).map((w) => w.code);
    if (codes.some((c) => REWRITES.has(c))) return;
    expect(render(canonical, { sanitize: false }).html).toBe(render(src, { sanitize: false }).html);
  });

  it('canonical form has no structural lint errors left except intended ones', () => {
    // fmt inserts missing closers, so W101 never survives formatting.
    expect(lint(canonical).map((w) => w.code)).not.toContain('W101');
  });
});
