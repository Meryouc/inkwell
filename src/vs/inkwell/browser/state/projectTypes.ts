/*---------------------------------------------------------------------------------------------
 *  Inkwell — project model types.
 *
 *  Pure-type module. Lives separately from ProjectContext.tsx so that .ts
 *  files (services) can import these without pulling in JSX.
 *--------------------------------------------------------------------------------------------*/

export interface CodexEntry {
	path: string;
	category: 'characters' | 'places' | 'items' | 'lore' | 'factions' | 'symbols' | 'arguments';
	name: string;
	subtitle?: string;
	role?: string;
	aliases?: string[];
	attributes?: Record<string, string>;
	relations?: Array<{ to: string; kind: string }>;
	// Canon flag — when true the entry is series-canon (locked, applies to all
	// books in the series). When false/undefined, it's WIP — applies to the
	// active book only until promoted. Default treats existing single-book
	// projects as canon so behaviour is unchanged.
	canon?: boolean;
	// Restricts a WIP entry to specific book ids. Empty/missing = applies to
	// every book in the series. Only meaningful when canon !== true.
	bookScope?: string[];
	lie?: string; truth?: string; want?: string; need?: string; ghost?: string; wound?: string;
	arcType?: string;
	characteristicMoment?: string;
	// Extensions (Truby + Weiland + Bingham):
	needPsychological?: string;     // Truby — heal himself
	needMoral?: string;             // Truby — stop hurting others
	lieProvisos?: string;           // Weiland — "the Lie that's only true when…"
	lieSymptoms?: string[];         // Weiland — Fear / Extreme hurt / Inability to forgive / Guilt / Horrible secrets / Shame
	edge?: string;                  // Bingham — one specific kink that distinguishes from the genre default
	innerLion?: string;             // Bell — what makes this character ROAR
	realWant?: string;              // S. Bell — what they really want vs what they say they want
	storyFunctions?: CharacterFunction[];  // archetype roles in the Overall perspective
	biography?: string;
}

export interface Codex {
	characters: CodexEntry[];
	places: CodexEntry[];
	items: CodexEntry[];
	lore: CodexEntry[];
	factions: CodexEntry[];
	symbols: CodexEntry[];      // Truby — symbol web; each entry tracks every appearance
	arguments: CodexEntry[];    // Truby — moral argument; each entry holds one premise the book argues
}

export interface SceneCard {
	path: string;
	title: string;
	chapter: number;
	order: number;
	wordCount: number;
	summary: string;
	status: 'draft' | 'revised' | 'polished' | 'locked';
	beat?: string;
	pov?: string;
	location?: string;
	timeOfDay?: string;
	dateInStory?: string;
	charactersPresent: string[];
	promises?: string[];
	payoffs?: string[];
	// Story Genius scene-card schema (Cron). Each scene asks:
	//   What happens?  →  alphaPlot
	//   And so?        →  consequencePlot
	//   What does the protagonist realize/learn?  →  alphaInner
	//   And so?        →  consequenceInner
	alphaPlot?: string;        // the cause in the external plot
	consequencePlot?: string;  // the effect — what changes externally
	alphaInner?: string;       // the cause in the protagonist's belief
	consequenceInner?: string; // the effect — what shifts internally
	// Revision memory: author intent persists beside the scene, not in an
	// ephemeral diagnostic result.
	revisionMustChange?: string;
	revisionMustSurvive?: string;
	revisionEarns?: string;
	protectedRegister?: string;
	protectedMotifs?: string[];
	intentionalRepetitions?: string[];
}

export interface Chapter {
	id: string;
	dir: string;
	title: string;
	wordCount: number;
	scenes: SceneCard[];
}

export interface Act {
	id: string;
	dir: string;
	title: string;
	wordCount: number;
	chapters: Chapter[];
	/**
	 * True when this act is a synthetic wrapper around chapters that live
	 * directly under `manuscript/` (no `act-XX/` folder on disk). Authors who
	 * don't think in acts shouldn't have one imposed; the UI hides the act
	 * header when this is true and renders the chapters at the top level.
	 */
	isImplicit?: boolean;
}

export interface BookEntry {
	/** Stable id derived from the folder name (e.g. "01-the-summons"). */
	id: string;
	/** Disk folder under <project-root>/books/<id>/. Empty for a single-book project. */
	dir: string;
	/** Human title — pulled from the book's inkwell.json, else from the folder name. */
	title: string;
	/** Optional subtitle. */
	subtitle?: string;
	/** Book number in the series, used for ordering. */
	number: number;
	/** Per-book Act tree. */
	manuscript: Act[];
}

export interface Project {
	title: string;
	subtitle?: string;
	genre?: string;
	/**
	 * Primary manuscript language (BCP-47-ish — e.g. 'en', 'fr', 'es'). Used
	 * by spellcheck, French typography, and the Insights analyzer when a
	 * scene's own `language:` frontmatter is missing. Free-form so future
	 * regions ('en-GB', 'pt-BR') can be added without a schema change.
	 */
	language?: string;
	wordGoal?: number;
	dailyGoal?: number;
	beatTemplate?: string;
	manuscript: Act[];
	codex: Codex;
	// Story-spine extensions stored in inkwell.json:
	designingPrinciple?: string;    // Truby — one-line organic process
	plotShape?: string;             // Bingham — <50 words, bare arc
	plotTheme?: string;             // Truby — central conflict in action
	theme?: string;                 // Theme line
	logline?: string;               // One-sentence pitch
	// Bingham Five-Heading Plan extension
	castNote?: string;              // who the characters are at a glance
	placeAndTime?: string;          // when & where the story is set
	voiceNote?: string;             // POV, tense, register
	// Structural Story Argument (inspired by Phillips & Huntley's Dramatica
	// theory + Cron + Truby; paraphrased — see INKWELL-STATS-DRAMATICA-PLAN.md
	// for the IP note). Optional. See storyArgument.ts for the full type.
	storyArgument?: StoryArgument;

	// ─── Series support ─────────────────────────────────────────────
	// A project becomes a series when `series: true` is set in inkwell.json
	// AND a `books/` folder exists at the project root. In series mode:
	//   - codex/ stays at the project root (shared across all books)
	//   - manuscript/ at the project root is empty; each book has its own
	//     manuscript/ under books/<id>/
	//   - `books` lists the loaded books in order; `activeBookId` indicates
	//     which one the current UI session is editing
	//   - The top-level `manuscript` field is populated from the ACTIVE book's
	//     manuscript so all existing single-book code paths continue to work.
	series?: boolean;
	books?: BookEntry[];
	activeBookId?: string;
}

/** Story Argument — paraphrased structural planner. All fields optional. */
export interface StoryArgument {
	// The 4 perspectives ("Throughlines"). Each holds free-form notes.
	overall?: PerspectiveData;            // objective view
	mainCharacter?: PerspectiveData;       // protagonist's "I" view
	influence?: PerspectiveData;           // the character who challenges MC
	relationship?: PerspectiveData;        // MC ↔ Influence "we" view

	// The 8 essential dynamic questions. Binary choices.
	resolve?: 'change' | 'steadfast';
	growth?: 'start' | 'stop';
	approach?: 'doer' | 'beer';
	reasoningStyle?: 'linear' | 'holistic';
	driver?: 'action' | 'decision';
	limit?: 'timelock' | 'optionlock';
	outcome?: 'success' | 'failure';
	judgment?: 'good' | 'bad';

	// The 8 plot story points.
	goal?: string;
	requirements?: string;
	consequences?: string;
	forewarnings?: string;
	costs?: string;
	dividends?: string;
	prerequisites?: string;
	preconditions?: string;

	// Author notes — anything else relevant to the structure.
	notes?: string;
}

export interface PerspectiveData {
	concern?: string;        // central worry
	problem?: string;        // unresolved issue
	issue?: string;          // thematic question
	symptom?: string;        // what's wrong from inside
	response?: string;       // how they try to fix it
	cls?: 'situation' | 'activity' | 'manipulation' | 'fixedAttitude';  // power-user class
}

/** Character function (Overall perspective archetype). */
export type CharacterFunction =
	| 'protagonist' | 'antagonist' | 'reason' | 'emotion'
	| 'sidekick' | 'skeptic' | 'guardian' | 'foil';
