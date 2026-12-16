// vdocmd extensions, V2 stage 1 (docs/proposals/extensions-v2.md).
// Browser-safe: names, manifests, prop schemas and the registry. Nothing in this
// file loads or runs extension code; the viewer does that, and only for code
// the page's own build put there (an operator or built-in extension).

export const EXT_API = 2;

// An extension block name contains a hyphen, like an HTML custom element (§3).
export const EXT_NAME_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)+$/;
export const RESERVED_NAMESPACES = ['vd', 'vdocmd'];
export const BODY_PARTS = ['title', 'table', 'list', 'children', 'markdown'];
export const SOURCES = ['builtin', 'operator', 'local'];
const PROP_NAME_RE = /^[a-z][a-z0-9]*$/;
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const FILE_RE = /^[A-Za-z0-9][\w.-]*$/;

export const isExtensionName = (name) => EXT_NAME_RE.test(String(name || ''));
export const namespaceOf = (name) => String(name).split('-')[0];
export const isReservedName = (name) => RESERVED_NAMESPACES.includes(namespaceOf(name));

// CSS an extension may ship: applied inside its own shadow root (or frame)
// only, and never allowed to load anything.
export const UNSAFE_EXT_CSS = /@import|url\s*\(|image-set\s*\(|expression\s*\(|javascript:|behavior\s*:|-moz-binding|<\/?style/i;

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Checks one prop schema entry. Returns an error string or null.
function checkPropSpec(key, spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return 'must be an object';
  const t = spec.type;
  if (!['string', 'integer', 'number', 'boolean', 'enum'].includes(t)) return 'type must be string, integer, number, boolean or enum';
  for (const k of Object.keys(spec)) if (!['type', 'values', 'default', 'min', 'max', 'pattern', 'description'].includes(k)) return 'unknown field "' + k + '"';
  if (t === 'enum') {
    if (!Array.isArray(spec.values) || !spec.values.length || !spec.values.every((v) => typeof v === 'string' && /^[a-z0-9][\w-]*$/.test(v))) return 'enum values must be lowercase words';
  } else if (own(spec, 'values')) return 'values is only for enum';
  if (own(spec, 'pattern')) {
    if (t !== 'string' || typeof spec.pattern !== 'string') return 'pattern is only for string';
    try { new RegExp(spec.pattern, 'u'); } catch (e) { return 'pattern is not a valid regular expression'; }
  }
  for (const k of ['min', 'max']) {
    if (own(spec, k) && (!(t === 'integer' || t === 'number') || typeof spec[k] !== 'number' || !Number.isFinite(spec[k]))) return k + ' is only for integer or number';
  }
  if (own(spec, 'default') && spec.default !== null) {
    const r = coerceProp(spec, String(spec.default), false);
    if (!r.ok || r.clamped) return 'default is not a valid value';
  }
  return null;
}

// Reads one opener value against its schema entry.
//   -> { ok, value, clamped, expected }
export function coerceProp(spec, raw, flag) {
  const s = String(raw);
  switch (spec.type) {
    case 'boolean': {
      const v = flag ? 'true' : s.toLowerCase();
      if (/^(true|yes|on)$/.test(v)) return { ok: true, value: true };
      if (/^(false|no|off)$/.test(v)) return { ok: true, value: false };
      return { ok: false, expected: 'true|false' };
    }
    case 'enum': {
      const v = s.toLowerCase();
      return spec.values.includes(v) ? { ok: true, value: v } : { ok: false, expected: spec.values.join('|') };
    }
    case 'integer':
    case 'number': {
      const re = spec.type === 'integer' ? /^-?\d{1,15}$/ : /^-?(\d{1,15}(\.\d{1,15})?|\.\d{1,15})$/;
      if (!re.test(s)) return { ok: false, expected: spec.type === 'integer' ? 'a whole number' : 'a number' };
      let n = Number(s);
      const lo = own(spec, 'min') ? spec.min : -Infinity;
      const hi = own(spec, 'max') ? spec.max : Infinity;
      const c = Math.min(hi, Math.max(lo, n));
      return { ok: true, value: c, clamped: c !== n, from: n };
    }
    case 'string': {
      if (s.length > 200) return { ok: false, expected: 'at most 200 characters' };
      if (spec.pattern && !new RegExp(spec.pattern, 'u').test(s)) return { ok: false, expected: 'text matching ' + spec.pattern };
      return { ok: true, value: s };
    }
    default:
      return { ok: false, expected: 'a known type' };
  }
}

// Validates a vdocmd-extension.json. Returns { ok, errors, manifest } where
// manifest is a normalised copy with only known fields.
export function validateManifest(m, { source = 'operator' } = {}) {
  const errors = [];
  const err = (e) => errors.push(e);
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { ok: false, errors: ['manifest must be a JSON object'], manifest: null };
  const known = ['name', 'version', 'vdocmdApi', 'description', 'example', 'entry', 'style', 'isolation', 'status', 'props', 'body', 'tableView'];
  for (const k of Object.keys(m)) if (!known.includes(k)) err('unknown field "' + k + '"');
  if (!isExtensionName(m.name)) err('name must match ' + EXT_NAME_RE.source + ' (it needs a hyphen)');
  else if (isReservedName(m.name) && source !== 'builtin') err('the ' + namespaceOf(m.name) + '- namespace is reserved for extensions in the vdocmd repo');
  if (typeof m.version !== 'string' || !SEMVER_RE.test(m.version)) err('version must be semver (for example 1.0.0)');
  if (!Number.isInteger(m.vdocmdApi) || m.vdocmdApi < 1) err('vdocmdApi must be a whole number');
  if (own(m, 'description') && (typeof m.description !== 'string' || m.description.length > 300)) err('description must be text (300 characters or fewer)');
  // example: a small .vdocmd snippet for describe() and the format guide; shown as text only
  if (own(m, 'example') && (typeof m.example !== 'string' || m.example.length > 2000)) err('example must be text (2000 characters or fewer)');
  if (typeof m.entry !== 'string' || !FILE_RE.test(m.entry) || !/\.m?js$/.test(m.entry)) err('entry must be a .js file name in the extension folder');
  if (own(m, 'style') && (typeof m.style !== 'string' || !FILE_RE.test(m.style) || !/\.css$/.test(m.style))) err('style must be a .css file name in the extension folder');
  const isolation = own(m, 'isolation') ? m.isolation : 'shadow';
  if (!['shadow', 'frame'].includes(isolation)) err('isolation must be "shadow" or "frame"');
  const status = own(m, 'status') ? m.status : 'stable';
  if (!['stable', 'incubating'].includes(status)) err('status must be "stable" or "incubating"');
  const props = {};
  if (own(m, 'props')) {
    if (!m.props || typeof m.props !== 'object' || Array.isArray(m.props)) err('props must be an object');
    else {
      for (const [k, spec] of Object.entries(m.props)) {
        if (!PROP_NAME_RE.test(k) || k === 'block' || k === 'style') { err('prop name "' + k + '" must be a lowercase word (not block or style)'); continue; }
        const e = checkPropSpec(k, spec);
        if (e) err('prop "' + k + '": ' + e);
        else props[k] = { ...spec };
      }
    }
  }
  let body = ['title'];
  if (own(m, 'body')) {
    if (!Array.isArray(m.body) || !m.body.every((p) => BODY_PARTS.includes(p))) err('body must list parts from ' + BODY_PARTS.join(', '));
    else body = [...new Set(m.body)];
  }
  // tableView: names a boolean prop; when it is on (the default) the viewer
  // adds a Chart / Table toggle that shows the block's own table as a
  // filterable, sortable table view (SPEC `14.7).
  if (own(m, 'tableView') && !(typeof m.tableView === 'string' && props[m.tableView] && props[m.tableView].type === 'boolean')) err('tableView must name a boolean prop');
  if (errors.length) return { ok: false, errors, manifest: null };
  const manifest = { name: m.name, version: m.version, vdocmdApi: m.vdocmdApi, description: m.description || '', example: m.example || '', entry: m.entry, isolation, status, props, body };
  if (m.style) manifest.style = m.style;
  if (m.tableView) manifest.tableView = m.tableView;
  return { ok: true, errors, manifest };
}

// Opener options -> typed props (§5). Unknown props W202, bad values W204,
// out-of-range numbers W203: the same codes as built-in blocks. Runs in the
// core before any extension code. opts: [{ key, value, flag }], words: bare
// words (a bare word that names a boolean prop turns it on).
export function validateProps(manifest, opts, words, warn) {
  const schema = manifest.props || {};
  const props = {};
  for (const [k, spec] of Object.entries(schema)) props[k] = own(spec, 'default') ? spec.default : spec.type === 'boolean' ? false : null;
  const unquote = (v) => String(v).replace(/^"(.*)"$/, '$1');
  const extra = [];
  for (const w of words || []) {
    const lw = String(w).toLowerCase();
    if (own(schema, lw) && schema[lw].type === 'boolean') props[lw] = true;
    else extra.push(w);
  }
  for (const o of opts || []) {
    if (!own(schema, o.key)) {
      warn('W202', 'unknown option "' + o.key + '" for ' + manifest.name + ' ignored');
      continue;
    }
    const spec = schema[o.key];
    const r = coerceProp(spec, o.flag ? 'true' : unquote(o.value), o.flag);
    if (!r.ok) warn('W204', 'invalid value "' + unquote(o.value) + '" for ' + o.key + ' (expected ' + r.expected + '); default used');
    else {
      if (r.clamped) warn('W203', o.key + '=' + r.from + ' out of range, clamped to ' + r.value);
      props[o.key] = r.value;
    }
  }
  return { props, extraWords: extra };
}

// The extensions a page knows about. entries: [{ manifest, source, enabled? }]
// settings: { allowLocalExtensions: 'opt-in'|'off'|'on', localOptIn: bool }
// One name means one syntax (decided by Justin, Dec 15, 2026): an extension
// never replaces a built-in or another installed extension with the same
// name. The one already there is kept (built-in, then the viewer's own, then
// local; within one source the first one), and the newcomer is left out with
// W607. Custom versions use their own names; themes handle restyling.
const RANK = { builtin: 3, operator: 2, local: 1 };
const SOURCE_LABEL = { local: 'a local extension', builtin: 'the built-in extension', operator: "the viewer's own extension" };
export function conflictMessage(name, conflict) {
  return 'the name ' + name + ' is already taken by ' + (SOURCE_LABEL[conflict.kept] || 'another extension') + '; ' + (SOURCE_LABEL[conflict.dropped] || 'another extension') + ' with the same name is not used (give it its own name)';
}
export function createRegistry(entries = [], settings = {}) {
  const byName = new Map();
  const conflicts = new Map(); // name -> source of the extension left out
  for (const e of entries) {
    if (!e || !e.manifest || !isExtensionName(e.manifest.name) || !own(RANK, e.source)) continue;
    const name = e.manifest.name;
    const prev = byName.get(name);
    if (prev) {
      if (RANK[e.source] <= RANK[prev.source]) {
        if (!conflicts.has(name)) conflicts.set(name, e.source);
        continue;
      }
      conflicts.set(name, prev.source);
    }
    byName.set(name, e);
  }
  const local = settings.allowLocalExtensions || 'on';
  return {
    names: () => [...byName.keys()],
    get: (name) => byName.get(name) || null,
    // -> { state: 'ready'|'missing', code, message, entry, conflict }
    resolve(name) {
      const e = byName.get(name);
      const conflict = conflicts.has(name) ? { kept: e ? e.source : null, dropped: conflicts.get(name) } : null;
      if (!e) return { state: 'missing', code: 'W601', message: name + ' is not installed; shown as plain content', entry: null, conflict };
      const m = e.manifest;
      if (m.vdocmdApi !== EXT_API) return { state: 'missing', code: 'W604', message: name + ' needs vdocmd API ' + m.vdocmdApi + ' (this viewer has API ' + EXT_API + '); shown as plain content', entry: e, conflict };
      if (m.status === 'incubating' && !e.enabled) return { state: 'missing', code: 'W601', message: name + ' is incubating and not turned on in this viewer; shown as plain content', entry: e, conflict };
      // installed: added by the person in this viewer's Settings > Install
      // extension, with the script warning; that is the opt-in
      if (e.source === 'local' && (local === 'off' || (local === 'opt-in' && !settings.localOptIn && !e.installed))) {
        return { state: 'missing', code: 'W605', message: 'local extensions are turned off on this viewer; ' + name + ' is shown as plain content', entry: e, conflict };
      }
      if (e.source === 'local' && e.changed) {
        return { state: 'missing', code: 'W606', message: name + ' changed since it was added (run vdocmd ext add again); shown as plain content', entry: e, conflict };
      }
      return { state: 'ready', code: null, message: null, entry: e, conflict };
    },
  };
}

let defaultRegistry = null;
export function setDefaultExtensions(reg) {
  defaultRegistry = reg;
}
export function getDefaultExtensions() {
  return defaultRegistry;
}

// ---- extension packages (NAME.vdocmd-ext.json) --------------------------------
// One data file: { format, manifest, code, css }, made by `vdocmd ext pack`.
// Used by `vdocmd ext add` and by the hosted viewer's Settings > Install
// extension. Checks only; never runs the code. Local and installed extensions
// always run in frame mode.
export const PACKAGE_FORMAT = 'vdocmd-extension-package/1';
export function checkPackage(pkg) {
  if (!pkg || typeof pkg !== 'object' || pkg.format !== PACKAGE_FORMAT) throw new Error('not a vdocmd extension package (format ' + PACKAGE_FORMAT + ')');
  const v = validateManifest(pkg.manifest, { source: 'local' });
  if (!v.ok) throw new Error('manifest:\n  - ' + v.errors.join('\n  - '));
  if (v.manifest.vdocmdApi !== EXT_API) throw new Error(v.manifest.name + ' needs vdocmd API ' + v.manifest.vdocmdApi + '; this vdocmd has API ' + EXT_API);
  if (typeof pkg.code !== 'string' || !pkg.code || pkg.code.length > 5e6) throw new Error('code must be text');
  if (/<[/]script|<[!]--|\ue000/i.test(pkg.code)) throw new Error('code may not contain "<\/script", "<!--" or U+E000');
  const css = typeof pkg.css === 'string' ? pkg.css : '';
  if (UNSAFE_EXT_CSS.test(css)) throw new Error('extension CSS may not load anything');
  return { manifest: { ...v.manifest, isolation: 'frame' }, code: pkg.code, css };
}
