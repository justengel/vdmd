import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const bin = join(root, 'bin', 'vdmd.js');
const g = (f) => join(root, 'tests', 'golden', f);
const run = (...args) => spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8' });

describe('cli', () => {
  it('fmt prints canonical text', () => {
    const r = run('fmt', g('01-spec-sloppy.vdmd'));
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(readFileSync(g('01-spec-sloppy.fmt.vdmd'), 'utf8'));
  });

  it('lint exits 1 on W1xx/W3xx, 0 otherwise', () => {
    const bad = run('lint', g('14-recovery-heading.vdmd'));
    expect(bad.status).toBe(1);
    expect(bad.stdout).toMatch(/:1 W101 /);
    expect(run('lint', g('06-cards-cols-clamp.vdmd')).status).toBe(0);
    expect(run('lint', g('02-forgiving-opener.fmt.vdmd')).status).toBe(0);
  });

  it('render prints an HTML fragment', () => {
    const r = run('render', g('19-metrics.fmt.vdmd'));
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('class="vd-block vd-metrics"');
  });

  it('usage error exits 2', () => {
    expect(run('bogus').status).toBe(2);
  });
});
