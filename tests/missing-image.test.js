// vdocmd lint W502: local image files that do not exist next to the document.
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lint = (file) => {
  try { return execFileSync(process.execPath, [join(root, 'bin', 'vdocmd.js'), 'lint', file], { encoding: 'utf8' }); }
  catch (e) { return String(e.stdout || ''); }
};

describe('missing local images', () => {
  it('warns W502 for a missing local image, not for remote images', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vdocmd-img-'));
    const f = join(dir, 'a.vdocmd');
    writeFileSync(f, '![a](nope.png)\n\n![b](https://example.com/x.png)\n');
    const out = lint(f);
    expect(out).toContain('W502 image file not found: nope.png');
    expect(out).not.toContain('example.com');
  });

  it('the showcase and cheat sheet samples reference images that exist', () => {
    for (const n of ['showcase', 'cheat-sheet']) expect(lint(join(root, 'docs', 'samples', n + '.vdocmd'))).not.toContain('W502');
  });
});
