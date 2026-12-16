# Chrome Web Store: what to upload later

**Do not submit while 0.1.1 is in review**; a new upload would restart that review.

When 0.1.1 is through review (VD-9):

1. On a clean checkout of `main`: `npm ci && npm run bundle`. Upload **`dist/vdocmd-extension.zip`** (version 0.2.0, from `extension/manifest.json`).
2. **New permission: `storage`** (local extensions picked in the Options page are stored in the browser). Justification: "Stores the user's own vdocmd extensions, added by the user in the Options page, on this device only."
3. **New pages:** `options.html` (Options) and `sandbox.html` (a manifest sandbox page; CSP `sandbox allow-scripts; default-src 'none'; script-src 'self' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:`). `unsafe-eval` applies only inside the sandbox page, which has an opaque origin, no extension APIs and no network; it runs extensions the user added themselves. Expect the reviewer to ask about it; the answer is this sentence.
4. Host permissions are unchanged (file:, raw.githubusercontent.com, gist.githubusercontent.com). No remote code: everything, including the built-in extensions, is in the zip.
5. Store text: add "Charts (vd-chart) and your own local extensions" to the description; the privacy answers are unchanged (no data leaves the device).
