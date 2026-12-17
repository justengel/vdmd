# Security policy

## Supported versions

Only the latest release (currently 0.1.x) gets security fixes.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**.

Include what you found, how to reproduce it, and which part is affected (the renderer, the viewer, a launcher or an installer). You should get a first reply within 7 days.

## What vdoc Markdown treats as a security boundary

- A .vdocmd document is data. It is never run as code, and raw HTML in a document is escaped, not rendered.
- Documents cannot supply CSS. Themes are files of validated tokens and allowlisted style rules (no raw CSS passthrough, no `url()`, no `@import`, no positioning/chrome access): every selector and value is parsed and written out again, and every style rule applies only inside the themed document.
- Rendered output is sanitized (DOMPurify), and Mermaid diagrams run with strict security.
- The launchers and installers do not start a server and do not need admin rights. They install for the current user only.
