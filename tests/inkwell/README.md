# Inkwell automated tests

`smoke.mjs` is a Playwright-driven end-to-end smoke test. It:

1. Launches `.build\electron\Inkwell.exe` with `--remote-debugging-port=9222`.
2. Attaches Playwright over CDP.
3. Captures every console error, uncaught exception, IPC failure, and failed
   network request from the renderer.
4. Walks through Plan / Write / Chat / Review, opens the command palette and
   shortcuts dialog, clicks the first scene, and waits for diagnostics.
5. Saves screenshots of each mode under
   `tests/inkwell/screenshots/<timestamp>/`.
6. Writes a structured report to `tests/inkwell/last-run.json`.
7. Exits non-zero if any errors were detected.

## Run

```bash
node tests/inkwell/smoke.mjs                     # uses bundled sample-project
node tests/inkwell/smoke.mjs --project <path>    # open a specific manuscript
node tests/inkwell/smoke.mjs --keep              # don't quit at end (for live debugging)
```

Requires `playwright` to be installed (it already is in this fork's
`node_modules/`).

## What it catches

- `[error]` — anything `console.error()` says during the run.
- `[crash]` — uncaught renderer exceptions.
- `[ipc-missing]` — any `inkwell:*` channel that has no handler.
- `[warn]` — console warnings, failed network requests, slow IPC.
- `[main-stderr]` — anything the main process prints to stderr.

## Adding a check

The structure is intentionally simple — a flat script, not a framework. To add
a new check, drop another `await page.click('...')` / `await page.evaluate(...)`
block in `main()` and use `record(kind, msg)` to log findings.

A future addition: feed the `last-run.json` errors back to an AI provider to
suggest fixes automatically.
