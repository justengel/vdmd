// Pinning tests for decided vdoc markdown design decisions (pinned-decision-tests).
// These pin the DESIGN DRAFT (docs/SPEC-v1.3-draft.md). The prototype in src/ still uses V1
// syntax, so behaviour pins against the renderer are left PLANNED until V1.3 is built.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const draft = readFileSync(new URL('../docs/SPEC-v1.3-draft.md', import.meta.url), 'utf8');
const section = (startHeading, endHeading) => {
  const s = draft.indexOf(startHeading);
  if (s < 0) throw new Error('missing heading: ' + startHeading);
  const e = endHeading ? draft.indexOf(endHeading, s + startHeading.length) : -1;
  return draft.slice(s, e < 0 ? undefined : e);
};
const decided = () => section('\n## Decided', '\n## Current open decisions');
const samples = () => section('\n## Cheat sheet examples');
const decidedRow = (id) => {
  const line = draft.split('\n').find((l) => l.startsWith('| ' + id + ' |'));
  if (!line) throw new Error('missing decision row ' + id);
  return line;
};

describe('decided design: syntax boundaries', () => {
  it('no braces: opener text and braces never render', () => {
    expect(decidedRow('D2')).toMatch(/Titles never go on the opener/);
    expect(draft).toMatch(/no HTML, scripts, style=, CSS classes, hex colors/i);
    expect(draft).toMatch(/^KEY\s+BLOCK is the implicit first key: ::: cards == ::: block=cards/m);
  });

  it('implicit first key is block', () => {
    expect(decided()).toMatch(/`block` is the implicit first key on the opener/);
    expect(decidedRow('D1')).toMatch(/\| Decided \|/);
  });

  it('child marker is the plus marker', () => {
    expect(decided()).toMatch(/`\+\+\+` is the child marker/);
    expect(decidedRow('D4')).toMatch(/The child marker is `\+\+\+ Label`/);
  });
});

describe('decided design: blocks and recovery', () => {
  it('properties block is named props', () => {
    expect(decided()).toMatch(/properties block is named `props`/);
    const props = samples().slice(samples().indexOf('<!-- sample: badges-color -->'));
    expect(props).toMatch(/::: props\n/);
  });

  it('unclosed blocks run to the end and the viewer shows a top banner', () => {
    expect(decided()).toMatch(/warning banner at the top of the page/);
    expect(decidedRow('D13')).toMatch(/runs to its parent's closer or EOF, with W101 and a banner at the top of the page/);
  });

  it('exclude= is removed with no migration', () => {
    expect(decided()).toMatch(/`exclude=` is removed entirely, with no migration/);
    expect(draft).not.toMatch(/exclude=` (is )?kept for one version/);
    expect(decidedRow('D15')).toMatch(/do not exist/);
  });
});

describe('decided design: callouts and principles', () => {
  it('callout tone is optional and the bare tone is canonical', () => {
    expect(decided()).toMatch(/Callout tone is optional\. `::: callout warning` is canonical/);
    expect(samples()).toMatch(/<!-- sample: callout -->\n```text\n::: callout warning\n/);
    expect(samples()).toMatch(/::: callout\nA plain note: no tone/);
  });

  it('callouts use the compact style', () => {
    expect(decided()).toMatch(/callouts are compact/);
    expect(samples()).toMatch(/::: callout warning\n### Freeze window\nDon't deploy on Friday/);
  });

  it('no auto-magic: the renderer never infers meaning the author did not write', () => {
    expect(draft).toMatch(/\*\*the renderer never infers meaning that the author did not write\*\*/);
    expect(draft).toMatch(/Nothing happens automatically unless it is established standard practice/);
    expect(decidedRow('D8')).toMatch(/No automatic status colors/);
  });

  it('badge lines carry no Status: label', () => {
    expect(samples()).not.toMatch(/Status: \[/);
    expect(samples()).not.toMatch(/^- Status: /m);
  });
});

describe('decided design: named styles', () => {
  it('named YAML styles in front matter, applied with style=', () => {
    expect(decided()).toMatch(/Named styles in YAML front matter under `styles:`/);
    expect(decidedRow('D19')).toMatch(/Named styles in YAML front matter/);
    expect(draft).toMatch(/Apply a style with `style=` on any block opener/);
    expect(samples()).toMatch(/^styles:$/m);
    expect(samples()).toMatch(/style=status/);
    expect(samples()).not.toMatch(/;;;/);
  });
});

describe('decided design: block-local style fence', () => {
  it('a style fence inside a block applies automatically', () => {
    expect(decidedRow('D20')).toMatch(/applies to that block automatically/);
    const s = samples().indexOf('<!-- sample: style-fence -->');
    const fence = samples().slice(s, samples().indexOf('<!-- end -->', s));
    expect(fence).toMatch(/```style\nLate: badge red\n```/);
    expect(fence).not.toMatch(/style=local/);
    expect(fence).not.toMatch(/^local:$/m);
  });
});
