// A small YAML subset for front matter (docs/SPEC-v1.3-draft.md §9.3, §10.2,
// §10.3). No dependency: front matter in vdoc md only needs block maps, plain
// and quoted scalars, comments and simple lists.
//
//   parseYaml(lines, firstLine = 0) -> { root, errors }
//     root: node | null
//     node: { type: 'map', line, entries: [{ key, line, value: node }] }
//         | { type: 'list', line, items: [node] }
//         | { type: 'scalar', line, value: string }
//     errors: [{ line (0-based, absolute), message }]
//
// Supported: `key: value`, `key:` followed by a more-indented block, quoted
// keys and values ("..." and '...'), full-line and trailing ` #` comments,
// `- item` lists, flow lists `[a, b]`, and `|` / `>` block scalars (kept as
// text). Not supported (reported as errors): tabs for indentation, anchors,
// aliases, tags, flow maps and multi-document streams.

const indentOf = (s) => s.length - s.trimStart().length;

// Strip a trailing comment that is outside quotes.
function stripComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '\\' && q === '"') i++;
      else if (c === q) q = null;
    } else if (c === '"' || c === "'") {
      if (i === 0 || /[\s:[,]/.test(s[i - 1])) q = c;
    } else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).trimEnd();
  }
  return s.trimEnd();
}

function unquote(s, err) {
  s = s.trim();
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') {
    return s
      .slice(1, -1)
      .replace(/\\(["\\/nt])/g, (_, c) => ({ n: '\n', t: '\t' })[c] || c);
  }
  if (s.length >= 2 && s[0] === "'" && s[s.length - 1] === "'") return s.slice(1, -1).replace(/''/g, "'");
  if (/^["']/.test(s)) err('unterminated quoted string');
  if (/^[&*!]/.test(s)) err(`anchors, aliases and tags are not supported ("${s}")`);
  if (/^\{/.test(s)) err('flow maps {…} are not supported; use an indented block');
  return s;
}

// Split `key: rest`. Returns null if the line is not a map entry.
function splitKey(s) {
  let m = /^"((?:[^"\\]|\\.)*)"[ \t]*:(?:[ \t]+(.*)|[ \t]*)$/.exec(s);
  if (m) return { key: unquote(`"${m[1]}"`, () => {}), rest: m[2] || '' };
  m = /^'((?:[^']|'')*)'[ \t]*:(?:[ \t]+(.*)|[ \t]*)$/.exec(s);
  if (m) return { key: m[1].replace(/''/g, "'"), rest: m[2] || '' };
  m = /^([^\s#"'\-?:,[\]{}][^:]*?|-[^\s][^:]*?)[ \t]*:(?:[ \t]+(.*)|[ \t]*)$/.exec(s);
  if (m) return { key: m[1], rest: m[2] || '' };
  return null;
}

export function parseYaml(lines, firstLine = 0) {
  const errors = [];
  const rows = [];
  lines.forEach((raw, k) => {
    const line = firstLine + k;
    if (raw.trim() === '' || /^\s*#/.test(raw)) return;
    if (/^ *\t/.test(raw)) {
      errors.push({ line, message: 'tabs are not allowed for indentation in YAML' });
      return;
    }
    rows.push({ line, indent: indentOf(raw), text: stripComment(raw.trim()), raw });
  });
  let pos = 0;

  function scalarNode(text, line) {
    const err = (message) => errors.push({ line, message });
    const t = text.trim();
    if (/^\[.*\]$/.test(t)) {
      const inner = t.slice(1, -1).trim();
      return { type: 'list', line, items: inner ? inner.split(',').map((x) => ({ type: 'scalar', line, value: unquote(x, err) })) : [] };
    }
    return { type: 'scalar', line, value: unquote(t, err) };
  }

  // `|` or `>` block scalar: take every following line indented more than `indent`.
  function blockScalar(indent, line, folded) {
    const parts = [];
    while (pos < rows.length && rows[pos].indent > indent) parts.push(rows[pos++].raw.trim());
    return { type: 'scalar', line, value: parts.join(folded ? ' ' : '\n') };
  }

  function parseValue(rest, indent, line) {
    if (/^[|>][+-]?$/.test(rest.trim())) return blockScalar(indent, line, rest.trim()[0] === '>');
    if (rest.trim() !== '') return scalarNode(rest, line);
    // nested block, or an empty value
    if (pos < rows.length && rows[pos].indent > indent) return parseBlock(rows[pos].indent);
    // `key:` followed by a list at the same indent is also valid YAML
    if (pos < rows.length && rows[pos].indent === indent && /^-( |$)/.test(rows[pos].text)) return parseBlock(indent);
    return { type: 'scalar', line, value: '' };
  }

  function parseBlock(indent) {
    const first = rows[pos];
    const isList = /^-( |$)/.test(first.text);
    const node = isList ? { type: 'list', line: first.line, items: [] } : { type: 'map', line: first.line, entries: [] };
    while (pos < rows.length) {
      const r = rows[pos];
      if (r.indent < indent) break;
      if (r.indent > indent) {
        errors.push({ line: r.line, message: 'unexpected indentation' });
        pos++;
        continue;
      }
      if (isList) {
        if (!/^-( |$)/.test(r.text)) break;
        pos++;
        const rest = r.text.slice(1).trim();
        const kv = rest ? splitKey(rest) : null;
        if (kv) {
          // `- key: value` starts a map item
          const childIndent = r.indent + 2;
          const m = { type: 'map', line: r.line, entries: [{ key: kv.key, line: r.line, value: parseValue(kv.rest, childIndent - 1, r.line) }] };
          while (pos < rows.length && rows[pos].indent === childIndent && !/^-( |$)/.test(rows[pos].text)) {
            const r2 = rows[pos++];
            const kv2 = splitKey(r2.text);
            if (!kv2) errors.push({ line: r2.line, message: `expected "key: value", found "${r2.text}"` });
            else m.entries.push({ key: kv2.key, line: r2.line, value: parseValue(kv2.rest, childIndent, r2.line) });
          }
          node.items.push(m);
        } else node.items.push(parseValue(rest, r.indent, r.line));
        continue;
      }
      if (/^-( |$)/.test(r.text)) break;
      pos++;
      if (r.text === '---' || r.text === '...') {
        errors.push({ line: r.line, message: 'multiple YAML documents are not supported' });
        continue;
      }
      const kv = splitKey(r.text);
      if (!kv) {
        errors.push({ line: r.line, message: `expected "key: value", found "${r.text}"` });
        continue;
      }
      node.entries.push({ key: kv.key, line: r.line, value: parseValue(kv.rest, r.indent, r.line) });
    }
    return node;
  }

  let root = null;
  if (rows.length) {
    root = parseBlock(rows[0].indent);
    while (pos < rows.length) {
      errors.push({ line: rows[pos].line, message: 'unexpected content' });
      pos++;
    }
  }
  return { root, errors };
}

// Convenience: look up a top-level key of a map node.
export function mapGet(node, key) {
  if (!node || node.type !== 'map') return undefined;
  let hit;
  for (const e of node.entries) if (e.key === key) hit = e; // later duplicate wins
  return hit;
}
