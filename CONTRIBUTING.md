# Contributing

Thanks for helping with vdocmd. You only need Node.js for development. Viewing `.vdocmd` files does not need Node (see [Viewing .vdocmd files](README.md#viewing-vdocmd-files)).

## Set up

```sh
git clone https://github.com/justengel/vdocmd.git
cd vdocmd
npm install
npm test          # test suite, including the SPEC.md samples
npm run build     # viewer and sample pages in dist/
npm run bundle    # release downloads in dist/ (Windows zip, Unix tar.gz, extension zip)
```

## Before you open a pull request

- Run `npm test`. It must pass.
- Keep documents safe: a `.vdocmd` file never runs code, and the renderer keeps `html: false` and sanitizes its output.
- Follow the rule in [SPEC.md](SPEC.md): nothing changes meaning unless the author wrote it explicitly, or it is standard Markdown practice.
- If you change the syntax or how something renders, update `SPEC.md` and the matching sample in `docs/samples/`.
- The design rationale lives in [`decisions/`](decisions/). Do not mark a decision as confirmed by the author unless the author did.

## Reporting a problem

Open an issue with the `.vdocmd` text, what you expected, and what you saw. Mention how you opened it (Windows bundle, `vdocmd.sh`, browser extension, or the Node CLI).

## Release files

`npm run bundle` also copies the one-line installers (`installers/install.ps1`, `installers/install.sh`) to `dist/`. The Release workflow attaches them to the GitHub Release. Store listing assets for the browser extension are in `extension/store/` and are not included in the extension zip. Nothing is published to npm or a browser store from this repository.
