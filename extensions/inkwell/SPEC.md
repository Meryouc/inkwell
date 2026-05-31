# Inkwell — AI-native writing IDE (VS Code extension)

A writing environment that respects the writer's voice, hides VS Code's developer chrome, and bakes in the prep / write / edit workflow.

## Research synthesis

Pulled from r/writing, r/PubTips, r/fantasywriters, r/selfpublish discourse, Scrivener gripe threads, Sudowrite & Novelcrafter reviews, craft blogs (Helping Writers Become Authors, Jane Friedman, Kindlepreneur), and existing VS Code writer extensions.

### What writers actually complain about today

**Scrivener** — outdated UI, weak search, painful cloud sync, no real-time collab, steep learning curve, but still the standard because of its outline/binder.

**Sudowrite** — too opinionated. "AI in the driver's seat." Friction-heavy, slows naturally fast writers down. Sits in the awkward zone of "good enough to be serious, not good enough to be fun."

**Novelcrafter** — configuration tax (BYO API key, manual context selection). Powerful but feels like dev work, not writer work.

**AI tools in general**
- Voice flattening — output sounds technically correct but generic
- Context loss across long manuscripts (the character-consistency problem; no AI in 2026 holds 100k words coherently)
- Hallucination on factual claims
- Passive story bibles that the AI can reference but never enforces

**Existing VS Code extensions** — `vscode-writer` (pburrows), `vscode-fiction-writer` (zoctarine). Solid on markdown/dialogue/export. **Zero AI integration.** That is the wedge.

### What writers actually want (recurring across sources)

- **Codex / story bible** with relations between entries, auto-included as AI context
- **Scene cards / beat sheets** (Save the Cat, Story Grid templates)
- **Three explicit editing modes**: developmental (story-level), line (sentence-level), copy (grammar/punctuation)
- **Metrics**: word count per chapter/scene, dialogue ratio, pacing curves, sentence-length variance
- **Distraction-free / focus / typewriter modes**
- **Standard exports**: DOCX manuscript format (12pt Times New Roman, double-spaced, 1" margins), EPUB, PDF
- **Self-editing checklist** workflow: walk me through it
- **AI that augments voice, never replaces it** — the #1 trust requirement

## The three-phase workflow (load-bearing for the design)

### 1. Prep
Outline, story bible, character bible, worldbuilding, scene cards. Documents live alongside the manuscript, not in a separate app.

### 2. Write
Distraction-free surface. Codex auto-loaded into AI context. Inline AI assists (continue, expand, tighten, dialogue beat) on selection only — never auto-generating uninvited.

### 3. Edit
Three opinionated passes:
- **Developmental** — structure, pacing, character arc, scene purpose, POV consistency
- **Line** — sentence-level clarity, rhythm, word repetition, filler, voice
- **Copy** — grammar, punctuation, spelling, style guide

Each pass operates per-chapter/scene and produces structured feedback, not rewrites by default.

## v0.1 MVP scope (this build)

**In:**
- VS Code extension (not a fork — yet)
- Custom "Manuscript" tree view (chapters → scenes from a `manuscript/` folder)
- Custom "Codex" tree view (characters, places, lore from a `codex/` folder)
- Auto-context: when running AI commands, relevant codex entries are injected automatically based on mentions in the current selection/scene
- Editorial passes (developmental, line, copy) as commands → results in a side webview with structured suggestions
- Selection-based rewrites: continue, tighten, expand, dialogue-beat
- Metrics command: word count, dialogue ratio, sentence-length variance for current file
- Status bar word count
- BYO Anthropic API key via settings
- README with run instructions

**Deferred to v0.2+:**
- Export to DOCX/EPUB (use pandoc externally for now)
- Scene-card visual board
- Multi-LLM support (OpenAI, local)
- Continuity checker across whole manuscript
- Fork of VS Code with full rebrand

**Permanently out:**
- Comparable-books trained corpus (legal mess)
- Cover generation (different product entirely)
- Real-time collaboration

## Project layout (on disk)

The extension expects a workspace shaped like:

```
my-novel/
  manuscript/
    01-act-one/
      01-opening-scene.md
      02-meeting-the-mentor.md
    02-act-two/
      ...
  codex/
    characters/
      protagonist.md
      antagonist.md
    places/
      capital-city.md
    lore/
      magic-system.md
  outline/
    beats.md
    synopsis.md
  notes/
    research.md
```

Convention over configuration. Folders are discovered, not declared.

## AI prompt philosophy

Editorial passes use opinionated, craft-grounded prompts that explicitly:
- Cite specific lines from the selection
- Quote what's working before what isn't
- Frame suggestions as questions or options, not commands
- Never rewrite the prose itself (separate "rewrite" command does that, and asks first)
- Preserve voice — prompts include "match the existing prose register"

## License & distribution

MIT. Ship via VSIX directly for testing, marketplace later.
