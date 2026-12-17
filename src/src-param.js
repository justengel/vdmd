// ?src= on the viewer page: which documents it may load, and how.
//
// classifySrc(src, pageHref) sorts a ?src= value into one of four kinds,
// decided before any request is made:
//   local    a document on the viewer's own origin, inside the folder that holds
//            the viewer (on the hosted site, the whole site; for a local or dev build,
//            the viewer's directory tree). Loads as before, no banner.
//   trusted  a file on a public code host (GitHub blob/raw links, gists). Loads
//            right away under an "External document" banner. github.com/OWNER/
//            REPO/blob/REF/PATH (with or without https://) is fetched from
//            raw.githubusercontent.com; the banner and Share keep the github.com link.
//   confirm  any other public https:// URL. Nothing is fetched until the reader
//            clicks Load document on a confirmation card; then it loads under the
//            same banner.
//   blocked  everything else (other schemes, user:pass@, localhost, private and
//            reserved IP ranges, single-label and .local names, same-site paths
//            outside the viewer's folder). A message says why; nothing is fetched.
// External documents are text only: the same renderer and sanitizer as every
// document, no scripts or HTML, and never any extension code (only the viewer's
// built-in extensions, and those the reader installed in Settings, can render).

// Returns the resolved URL (a URL object) or null when the reference is refused.
// Same-origin rule only (kept for callers that need exactly that).
export function allowedSrcUrl(src, pageHref) {
  if (typeof src !== 'string' || !src.trim()) return null;
  let page;
  let u;
  try {
    page = new URL(pageHref);
    u = new URL(src.trim(), page);
  } catch {
    return null;
  }
  if (!/^(https?|file):$/.test(page.protocol) || u.protocol !== page.protocol) return null;
  // file: URLs have an opaque origin, so compare the host (empty or a share) instead
  if (u.protocol === 'file:' ? u.host !== page.host : u.origin !== page.origin) return null;
  if (u.username || u.password) return null;
  // the URL parser already resolved ".." and "%2e%2e"; encoded or back slashes
  // could still be read as separators by a server, so they are refused
  if (/%2f|%5c|\\/i.test(u.pathname)) return null;
  const dir = page.pathname.replace(/[^/]*$/, '');
  if (!u.pathname.startsWith(dir) || u.pathname === dir) return null;
  return u;
}

// Hosts whose files load without a confirmation click (public code hosts that
// serve raw text with CORS). Also accepted without "https://".
export const TRUSTED_HOSTS = ['github.com', 'www.github.com', 'raw.githubusercontent.com', 'gist.github.com', 'gist.githubusercontent.com'];
const SHORTHAND_RE = new RegExp('^(?:' + TRUSTED_HOSTS.map((h) => h.replace(/\./g, '\\.')).join('|') + ')/', 'i');
const SEG_RE = /^[A-Za-z0-9._-]+$/;
const GIST_ID_RE = /^[0-9a-f]{5,64}$/i;

// ---- address checks ---------------------------------------------------------

function ipv4Parts(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.every((n) => n <= 255) ? p : null;
}

// Private, loopback, link-local, shared, multicast and other reserved IPv4 ranges.
function privateIpv4([a, b]) {
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 198 && (b === 18 || b === 19));
}

// Expands an IPv6 literal (as the URL parser writes it, without brackets) to
// eight 16-bit numbers, or null.
function ipv6Words(host) {
  let h = host.toLowerCase();
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(h);
  if (v4) {
    const p = ipv4Parts(v4[1]);
    if (!p) return null;
    h = h.slice(0, -v4[1].length) + ((p[0] << 8) | p[1]).toString(16) + ':' + ((p[2] << 8) | p[3]).toString(16);
  }
  const halves = h.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - left.length - right.length : 0;
  if (fill < 0) return null;
  const words = [...left, ...Array(fill).fill('0'), ...right];
  if (words.length !== 8 || !words.every((w) => /^[0-9a-f]{1,4}$/.test(w))) return null;
  return words.map((w) => parseInt(w, 16));
}

// Loopback, unspecified, IPv4-mapped/compatible, unique-local (fc00::/7),
// link-local (fe80::/10), site-local, multicast, NAT64 and documentation ranges.
function privateIpv6(w) {
  if (!w) return true;
  if (w.slice(0, 5).every((x) => x === 0)) return true; // ::, ::1, ::ffff:a.b.c.d, ::a.b.c.d
  if ((w[0] & 0xfe00) === 0xfc00) return true;
  if ((w[0] & 0xffc0) === 0xfe80 || (w[0] & 0xffc0) === 0xfec0) return true;
  if ((w[0] & 0xff00) === 0xff00) return true;
  if (w[0] === 0x64 && w[1] === 0xff9b) return true;
  if (w[0] === 0x2001 && w[1] === 0x0db8) return true;
  return false;
}

// Why a host may not be fetched from a shared link, or null when it may.
export function blockedHostReason(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!h) return 'the address has no host name';
  if (h.startsWith('[')) return privateIpv6(ipv6Words(h.slice(1, -1))) ? 'it points to a private or local network address' : null;
  const v4 = ipv4Parts(h);
  if (v4) return privateIpv4(v4) ? 'it points to a private or local network address' : null;
  if (/^\d+$|^0x[0-9a-f]+$/i.test(h) || /^[\d.]+$/.test(h)) return 'the address is not a valid public host';
  if (h === 'localhost' || h.endsWith('.localhost')) return 'it points to this computer (localhost)';
  if (/\.(local|internal|lan|home\.arpa|intranet|corp)$/.test(h)) return 'it points to a local network name';
  if (!h.includes('.')) return 'it points to a local network name';
  return null;
}

// ---- code hosts -------------------------------------------------------------

const segs = (u) => u.pathname.split('/').slice(1);
// path segments after the repository: none empty (the URL parser already resolved . and ..)
const cleanSegs = (list) => list.length > 0 && list.every((s) => s !== '');

// github.com, raw.githubusercontent.com and gist links: { fetch, source, label }
// or { error } for a link to a host page that is not a file.
function codeHost(u) {
  const host = u.hostname.toLowerCase();
  const p = segs(u).filter((s, i, a) => s !== '' || i < a.length - 1);
  if (host === 'github.com' || host === 'www.github.com') {
    const [owner, repo, kind, ...rest] = p;
    if (!owner || !repo || !SEG_RE.test(owner) || !SEG_RE.test(repo) || !['blob', 'raw'].includes(kind) || rest.length < 2 || !cleanSegs(rest)) {
      return { error: 'GitHub links must point to a file: github.com/OWNER/REPO/blob/BRANCH/FILE' };
    }
    const tail = rest.join('/');
    return {
      fetch: `https://raw.githubusercontent.com/${owner}/${repo}/${tail}`,
      source: `https://github.com/${owner}/${repo}/blob/${tail}`,
      label: `github.com/${owner}/${repo}`,
    };
  }
  if (host === 'raw.githubusercontent.com') {
    const [owner, repo, ...rest] = p;
    if (!owner || !repo || !SEG_RE.test(owner) || !SEG_RE.test(repo) || rest.length < 2 || !cleanSegs(rest)) return { error: 'the raw.githubusercontent.com link does not point to a file' };
    const href = `https://raw.githubusercontent.com/${owner}/${repo}/${rest.join('/')}`;
    return { fetch: href, source: href, label: `github.com/${owner}/${repo}` };
  }
  if (host === 'gist.github.com') {
    const [user, id, ...rest] = p;
    if (!user || !id || rest.length || !SEG_RE.test(user) || !GIST_ID_RE.test(id)) return { error: 'gist links must look like gist.github.com/USER/ID' };
    return { fetch: `https://gist.githubusercontent.com/${user}/${id}/raw`, source: `https://gist.github.com/${user}/${id}`, label: `gist.github.com/${user}` };
  }
  if (host === 'gist.githubusercontent.com') {
    const [user, id, ...rest] = p;
    if (!user || !id || !SEG_RE.test(user) || !GIST_ID_RE.test(id) || !rest.length || rest[0] !== 'raw' || !cleanSegs(rest)) return { error: 'the gist.githubusercontent.com link does not point to a raw gist file' };
    const href = `https://gist.githubusercontent.com/${user}/${id}/${rest.join('/')}`;
    return { fetch: href, source: href, label: `gist.github.com/${user}` };
  }
  return null;
}

// ---- the classifier -----------------------------------------------------------

const blocked = (reason, input) => ({ kind: 'blocked', reason, input });

export function classifySrc(src, pageHref) {
  const input = typeof src === 'string' ? src.trim() : '';
  if (!input) return blocked('the link is empty', input);
  // control characters, backslashes and spaces are never part of a link we build
  if (/[\u0000-\u001f\u007f\\]/.test(input)) return blocked('the address contains characters a link may not have', input);
  let page = null;
  try { page = new URL(pageHref); } catch { /* no page: only absolute https links */ }
  const text = SHORTHAND_RE.test(input) ? 'https://' + input : input;
  let u;
  try {
    u = page ? new URL(text, page) : new URL(text);
  } catch {
    return blocked('it is not a valid web address', input);
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text);
  // same site as the viewer: the folder rule decides
  const sameSite = page && /^(https?|file):$/.test(page.protocol) && u.protocol === page.protocol &&
    (u.protocol === 'file:' ? u.host === page.host : u.origin === page.origin);
  if (sameSite || (!hasScheme && !text.startsWith('//'))) {
    const ok = allowedSrcUrl(input, pageHref);
    if (ok) return { kind: 'local', url: ok.href, source: ok.href, input };
    return blocked('it is outside this viewer’s folder', input);
  }
  if (u.protocol !== 'https:') return blocked(`only https:// links can be opened (this one is ${u.protocol.replace(/:$/, '') || 'not a web address'})`, input);
  if (u.username || u.password) return blocked('links with a user name or password are not opened', input);
  if (/%2f|%5c/i.test(u.pathname)) return blocked('the path contains encoded slashes', input);
  if (u.port && u.port !== '443') return blocked('links to a non-standard port are not opened', input);
  const why = blockedHostReason(u.hostname);
  if (why) return blocked(why, input);
  const host = codeHost(u);
  if (host && host.error) return blocked(host.error, input);
  if (host) return { kind: 'trusted', url: host.fetch, source: host.source, label: host.label, hostname: new URL(host.source).hostname, input };
  u.hash = '';
  return { kind: 'confirm', url: u.href, source: u.href, label: u.hostname, hostname: u.hostname, input };
}

// The ?src= value for a shared link: readable (slashes and colons kept), with
// "https://" dropped for the code hosts that accept the short form.
export function shareSrcValue(source) {
  let s = String(source);
  if (/^https:\/\/(?:www\.)?(?:gist\.)?github(?:usercontent)?\.com\//i.test(s)) s = s.replace(/^https:\/\//i, '');
  return encodeURIComponent(s).replace(/%2F/gi, '/').replace(/%3A/gi, ':').replace(/%40/gi, '@');
}

// SITE/?src=... for an external source (from classifySrc).
export function shareLink(siteUrl, source) {
  const base = String(siteUrl || '').replace(/[?#].*$/, '');
  return base + '?src=' + shareSrcValue(source);
}

// Base URLs for resolving relative images and links in an external document:
// images load from the fetched file's folder; links open next to the source
// (for GitHub, the github.com page of that file).
export function documentBases(info) {
  if (!info) return null;
  return { image: info.url, link: info.source || info.url };
}
