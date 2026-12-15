# Contributing

Thanks for helping with vdoc markdown. You only need Node.js for development. Viewing `.vdmd` files does not need Node (see [Viewing .vdmd files](README.md#viewing-vdmd-files)).

## Set up

```sh
git clone https://github.com/justengel/vdmd.git
cd vdmd
npm install
npm test          # test suite, including the SPEC.md samples
npm run build     # viewer and sample pages in dist/
npm run bundle    # release downloads in dist/ (Windows zip, Unix tar.gz, extension zip)
```

## Before you open a pull request

- Run `npm test`. It must pass.
- Keep documents safe: a `.vdmd` file never runs code, and the renderer keeps `html: false` and sanitizes its output.
- Follow the rule in [SPEC.md](SPEC.md): nothing changes meaning unless the author wrote it explicitly, or it is standard Markdown practice.
- If you change the syntax or how something renders, update `SPEC.md` and the matching sample in `docs/samples/`.
- The design rationale lives in [`decisions/`](decisions/). Do not mark a decision as confirmed by the author unless the author did.

## Reporting a problem

Open an issue with the `.vdmd` text, what you expected, and what you saw. Mention how you opened it (Windows bundle, `vdmd.sh`, browser extension, or the Node CLI).
