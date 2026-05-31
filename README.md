<div align="center">

# Inkwell

**An open-source writing bench for novelists — a VS Code fork reshaped for fiction, not code.**

*"The manuscript knows itself."*

</div>

---

Inkwell is a desktop writing application built on the [Visual Studio Code](https://github.com/microsoft/vscode) engine. It keeps the editor quality of Monaco and VS Code's battle-tested file, settings, and extension services, but **replaces the developer IDE chrome entirely** with a manuscript-aware workbench designed for authors. The activity bar, debug tools, and terminal are gone; in their place is a writing environment that understands acts, chapters, scenes, characters, and continuity.

> **Status: alpha.** The architecture is in place and core flows work, but Inkwell is under active development and many features described below are partially implemented or in progress. Treat this as an early, evolving build — not a finished product.

## Why Inkwell

Existing tools each own one slice of the craft — prose (Sudowrite), structure (Scrivener), or the story bible (NovelCrafter) — but none fuse them so the manuscript itself becomes a continuously-validating knowledge graph. Inkwell's wedge is a **local-first manuscript workshop with continuity memory and optional, invocation-only editorial AI.**

Principles:

- **Writer-owned files.** Every project is plain Markdown on disk — portable, inspectable, and independent of Inkwell.
- **Local-first.** Your manuscript lives on your machine. Cloud sync is optional.
- **AI on invocation only.** Advisory readings are primary; generated alternatives require an explicit, opt-in action and never silently rewrite your prose.
- **Evidence-based diagnostics.** Structural and line observations support rereading — they don't grade your voice.

## The three modes

Inkwell organizes work into three top-level modes plus an optional chat panel:

| Mode | What it's for |
|------|---------------|
| **Plan** | Visual structure — chapters and scenes as cards in grid / matrix / outline views, beat sheets (Save the Cat, Truby, Weiland…), character arcs, and codex relations. |
| **Write** | Single-scene, distraction-free focus. A centered serif prose surface with Typewriter / Focus / First-Draft toggles. Your codex is auto-injected into AI prompts. |
| **Edit** | Editorial passes (developmental, line, copy) and health diagnostics: pacing curve, emotional tempo, POV balance, beat alignment, sentence-length histogram, dialogue ratio. |
| **Chat** *(optional)* | A conversational panel alongside any mode. Ask about your manuscript or request draft material — it never changes files automatically. |

## Core functionality

- **Continuity engine** — validates the manuscript against your codex: attribute consistency (eye colour, names), timeline math (ages across years), geographic continuity, promise/payoff (Chekhov's gun) tracking, and relationship-state evolution.
- **Living codex** — characters, places, items, lore, and factions as Markdown files with YAML frontmatter, linked to the scenes that reference them.
- **Time machine** — paragraph-level history. Select any paragraph and see how it evolved across drafts, with a prose-aware diff (not git's character diff).
- **Transparent versioning** — automatic, git-backed snapshots and named drafts as branches ("Romantic ending", "Dark ending") — without ever exposing SHAs, HEAD, or refs to the writer.
- **Bring your own AI key** — connect your own provider. Keys are stored in the OS keystore (DPAPI on Windows, Keychain on macOS, libsecret/kwallet on Linux) — never in plaintext on disk.

## Project structure on disk

```
my-novel/
  inkwell.json              # manifest: title, author, genre, plot model, word goal…
  manuscript/
    01-act-one/
      01-opening-scene.md   # one .md per scene
    02-act-two/
  codex/
    characters/ places/ items/ lore/ factions/
  outline/
    beats.md  synopsis.md  logline.md
```

## Building from source

Inkwell uses the Code – OSS toolchain.

```bash
npm install
npm run watch          # incremental compile
```

To launch the Inkwell shell (Windows):

```powershell
.\launch-inkwell.bat
```

This boots Electron with the renderer loading the custom Inkwell React app instead of the VS Code workbench. If you change React code under `src/vs/inkwell/browser/`, rebuild the bundle with `node src\vs\inkwell\build.mjs` (add `--watch` to watch).

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full development environment setup inherited from VS Code.

## License

Inkwell is released under the [MIT License](LICENSE-INKWELL.md).

It is a fork of Visual Studio Code and contains substantial portions of code derived from it, also under the MIT License — see [LICENSE.txt](LICENSE.txt) for the original copyright and [ThirdPartyNotices.txt](ThirdPartyNotices.txt) for third-party components. Inkwell is **not** affiliated with or endorsed by Microsoft.
