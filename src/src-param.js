// ?src= on the viewer page: which documents it may load.
// Only documents on the viewer's own origin whose resolved path is inside the
// folder that holds the viewer (on GitHub Pages, /vdocmd/; for a local or dev
// build, the viewer's directory tree). Anything else is refused before any
// request is made, so a link to the viewer can never show someone else's
// content under this site's address.

// Returns the resolved URL (a URL object) or null when the reference is refused.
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
