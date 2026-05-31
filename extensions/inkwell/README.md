# Inkwell

AI-native writing environment for fiction authors. A VS Code extension that respects the writer's voice, hides the developer chrome, and bakes in the **prep → write → edit** workflow.

> v0.1 MVP. Built fast, intentionally minimal. The spec lives in [SPEC.md](SPEC.md).

## What's in v0.1

- **Manuscript** view — chapters/scenes from a `manuscript/` folder, with per-chapter and total word counts
- **Codex** view — characters, places, lore from a `codex/` folder, with category icons
- **Outline & Notes** view — beats, synopsis, research
- **Auto codex context** — when you run an AI command, codex entries mentioned by name in your selection are automatically injected
- **Editorial passes** (three modes, each with a craft-specific prompt):
  - Developmental (story-level: scene purpose, character arcs, pacing, POV)
  - Line edit (sentence-level: rhythm, filler, filter words, adverbs, telling-not-showing)
  - Copy edit (grammar, punctuation, dialogue mechanics)
- **Rewrite commands**: tighten, expand, continue, add dialogue beats
- **Metrics panel** — word count, sentences, paragraphs, dialogue ratio, sentence-length variance, adverb density, passive-voice hints, filler words, with health hints
- **Status bar** — live word count and dialogue ratio for the active file
- **Focus mode** — toggles off all the IDE chrome (line numbers, minimap, tabs, breadcrumbs, activity bar)
- **Project scaffold** — one command creates the full folder layout with stub files

## Run it

```powershell
cd c:\Users\MY\Desktop\editing\inkwell
npm install
npm run compile
```

Open the `inkwell` folder in VS Code, press **F5**. A new VS Code window opens with `sample-project/` already loaded. The Inkwell activity-bar icon (the quill) is on the left.

Before the AI commands work:

1. Open Settings → search "Inkwell"
2. Paste your Anthropic API key into `Inkwell › Anthropic: Api Key`
3. Optionally set `Inkwell › Editorial: Voice Note` (e.g. *"British literary fiction, present tense, sparse"*)

Default model is **Claude Sonnet 4.6**. For developmental passes on serious work, switch to **Opus 4.7** — quality jump is worth the cost.

## Try this flow

1. Open `manuscript/01-act-one/01-opening.md`
2. Cmd/Ctrl+A to select all → right-click → **Inkwell: Line edit pass**
3. The panel opens on the right and streams in. Notice it quotes specific fragments — that's the prompt enforcing specificity.
4. Now select just the dialogue exchange between Maren and Edrin → **Inkwell: Add dialogue beat**
5. Open the command palette → **Inkwell: Show metrics for current file** — you'll see dialogue ratio, sentence variance, filler-word density.
6. **Inkwell: Toggle focus mode** to see the IDE chrome melt away.

## Project layout convention

Workspace shape (the extension expects this — `Inkwell: Scaffold writing project here` creates it):

```
my-novel/
  manuscript/
    01-act-one/
      01-opening.md
    02-act-two/
  codex/
    characters/   <-- person icon
    places/       <-- globe icon
    lore/         <-- sparkle icon
  outline/
    synopsis.md
    beats.md
  notes/
    research.md
```

Folder names are configurable in settings.

## Codex entry format

```markdown
---
name: Maren
aliases: [Mar, Maren Vela]
---

# Maren

**Role:** Protagonist...
**Wants:** ...
**Wound:** ...
**Voice:** ...
```

Frontmatter `name` and `aliases` drive mention detection. If you skip the frontmatter, the first `# H1` is used as the title.

## What's NOT in v0.1 (deferred)

- DOCX / EPUB export (use `pandoc` for now)
- Visual scene-card / corkboard board
- Multi-LLM support (Anthropic only; OpenAI/local coming)
- Whole-manuscript continuity checker
- VS Code fork with full debranding (this is still an extension)
- Distraction-free typewriter mode beyond focus toggle

## What's NOT planned (intentionally)

- Comparable-books corpus (copyright minefield)
- Cover generation (different product)
- Real-time collaboration

## Known limits

- API key currently stored in VS Code settings (`inkwell.anthropic.apiKey`). Move to `SecretStorage` in v0.2.
- Codex mention detection is substring-based — short names like "Ed" can over-match. Use frontmatter `aliases` deliberately.
- Editorial panel uses a tiny in-house markdown renderer (intentional — avoiding heavy deps for v0.1). Code blocks, tables, nested lists don't render perfectly.
- Focus mode writes to your global VS Code settings. Toggle off when done.

## Architecture

```
src/
  extension.ts            <- activation, tree-view + command wiring
  views/
    manuscriptTree.ts     <- chapters/scenes tree
    codexTree.ts          <- characters/places/lore tree
    outlineTree.ts        <- outline + notes tree
    editorialPanel.ts     <- streaming results webview
    statusBar.ts          <- live word count
  commands/
    editorial.ts          <- dev/line/copy passes
    rewrite.ts            <- tighten/expand/continue/dialogue-beat
    metrics.ts            <- metrics panel
    scaffold.ts           <- project scaffold
    focusMode.ts          <- focus-mode toggle
  ai/
    provider.ts           <- Anthropic client + streaming
    prompts.ts            <- editorial system prompts (craft-grounded)
    codexContext.ts       <- codex auto-loading + mention matching
  analysis/
    metrics.ts            <- word count, dialogue ratio, sentence stats
  util/
    fs.ts                 <- markdown tree walker
```

Prompt-caching (Anthropic `cache_control: ephemeral`) is enabled on the system prompts so codex injection doesn't get re-billed each turn.

## License

MIT.
