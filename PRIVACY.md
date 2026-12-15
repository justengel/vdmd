# Privacy Policy for the vdmd viewer browser extension

Last updated: December 15, 2026

The vdmd viewer browser extension renders vdoc markdown (`.vdmd`) files in your browser.

## Data collection

The extension does not collect, store, transmit, or sell any personal or user data. It has no analytics, no tracking, no accounts, and no advertising.

## How it works

- The extension reads the `.vdmd` file you open (from your disk, from raw.githubusercontent.com, or from a gist raw URL) and renders it in the same tab.
- If the document names a theme file next to it, the extension reads that theme file from the same folder or the same GitHub host.
- All code, including the Mermaid diagram library, is bundled with the extension. The extension does not load code from the network.
- Viewer settings you choose (such as appearance, density, and text size) are kept in your browser's local storage on your own device and are not sent anywhere.

## Permissions

- `scripting`: loads the bundled viewer code into the tab that shows a `.vdmd` file.
- Access to `file:///*`, `https://raw.githubusercontent.com/*`, and `https://gist.githubusercontent.com/*`: lets the extension read and render `.vdmd` files and their theme files from those locations only.

## Changes

If this policy changes, the updated version will be posted in this file.

## Contact

Questions can be opened as an issue at https://github.com/justengel/vdmd/issues.
