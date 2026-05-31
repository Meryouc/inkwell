/*---------------------------------------------------------------------------------------------
 *  Inkwell - prose-pattern review library.
 *
 *  Drop-in regex bank ported from PROCESS/claude/04_REGEX_AND_PATTERN_LIBRARY.md
 *  and PROCESS/claude/10_OPERATIONAL_THRESHOLDS.md. Each pattern carries:
 *
 *    id           — stable key the analyzer + UI cross-reference.
 *    label        — short human name for the pattern.
 *    code         — diagnostic code from 05_DIAGNOSTIC_VOCABULARY.md (A1–F3),
 *                   plus a few rhetorical-concentration codes that
 *                   live outside the A–F taxonomy.
 *    codeName     — the one-line definition for the code (UI tooltip).
 *    rationale    — why this pattern is a risk; rendered as the "why" copy.
 *    diegeticHint — when the pattern is *sometimes* load-bearing. Surfaced
 *                   inline so the writer can defend, not just revise.
 *    weight       — sentence-level risk weight from §27 of the regex doc.
 *    lang         — 'fr' / 'en' / 'any'. Most are French; runs only when
 *                   the manuscript language matches.
 *    kind         — 'literal' (whole-text regex), 'sentence' (per-sentence
 *                   density check), 'paragraph', 'chapter'.
 *    regex        — the actual RegExp (compiled with /g).
 *
 *  This file is intentionally data-only. Logic lives in proseRisksService.ts.
 *
 *  The doctrine from PROCESS/codex/01_editorial_principles.md governs every
 *  finding produced from these patterns: the tool *signals*, never *convicts*.
 *--------------------------------------------------------------------------------------------*/

export type RiskLang = 'fr' | 'en' | 'any';
export type RiskKind = 'literal' | 'density' | 'rhythm';
export type RiskSeverity = 'info' | 'low' | 'medium' | 'high';

export interface RiskPattern {
	id: string;
	label: string;
	code: string;
	codeName: string;
	rationale: string;
	diegeticHint?: string;
	weight: number;
	lang: RiskLang;
	kind: RiskKind;
	regex: RegExp;
	severity?: RiskSeverity;
}

// ─── French connective and register candidates ───────────────────────────

const REGISTER_CANDIDATES: RiskPattern[] = [
	{
		id: 'fr-non-sans',
		label: '"Non sans"',
		code: 'R1',
		codeName: 'Register check - connector or qualifier worth rereading in context.',
		rationale: 'This hinge can explain an effect the scene already carries, or it can belong to a formal register.',
		diegeticHint: 'Acceptable in formal/legal register or for a character whose voice is deliberately bureaucratic.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\bnon sans\b/giu,
	},
	{
		id: 'fr-pas-exactement',
		label: '"Pas exactement"',
		code: 'R1', codeName: 'Register check - connector or qualifier worth rereading in context.',
		rationale: 'This hedge may delay commitment, or it may be exactly how the speaker avoids certainty.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\bpas exactement\b/giu,
	},
	{
		id: 'fr-cependant',
		label: '"Cependant"',
		code: 'R1', codeName: 'Register check - connector or qualifier worth rereading in context.',
		rationale: 'This formal conjunction changes the register and rhythm; decide whether that shift belongs to the voice.',
		diegeticHint: 'Fine inside a formal letter, news article, or report rendered diegetically.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\bcependant\b/giu,
	},
	{
		id: 'fr-simultanement',
		label: '"Simultanément"',
		code: 'R1', codeName: 'Register check - connector or qualifier worth rereading in context.',
		rationale: 'This adverb introduces an expository register; decide whether a plainer temporal relation would suit the passage.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\bsimultanément\b/giu,
	},
	{
		id: 'fr-d-une-certaine-maniere',
		label: "\"D'une certaine manière\"",
		code: 'R1', codeName: 'Register check - connector or qualifier worth rereading in context.',
		rationale: 'This phrase softens a claim; decide whether uncertainty is intentional or evasive.',
		weight: 2, lang: 'fr', kind: 'literal',
		regex: /\bd['’]une certaine manière\b/giu,
	},
	{
		id: 'fr-a-la-fois',
		label: '"À la fois"',
		code: 'R1', codeName: 'Register check - connector or qualifier worth rereading in context.',
		rationale: 'This connector often sets up balanced qualification; decide whether the symmetry earns its place.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\bà la fois\b/giu,
	},
	{
		id: 'fr-en-outre',
		label: '"En outre"',
		code: 'R1', codeName: 'Register check - connector or qualifier worth rereading in context.',
		rationale: 'This transition carries a bureaucratic register; decide whether that formality is intended.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\ben outre\b/giu,
	},
	{
		id: 'fr-de-plus',
		label: '"De plus"',
		code: 'R1', codeName: 'Register check - connector or qualifier worth rereading in context.',
		rationale: 'This phrase openly organizes information; decide whether the passage should sound explanatory.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\bde plus\b/giu,
	},
	{
		id: 'fr-il-est-important',
		label: '"Il est important de"',
		code: 'R1', codeName: 'Register check - connector or qualifier worth rereading in context.',
		rationale: 'This phrase can move from scene into explanation; decide whether that narrator posture belongs here.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\bil est important de\b/giu,
	},
	{
		id: 'fr-il-convient-de',
		label: '"Il convient de"',
		code: 'R1', codeName: 'Register check - connector or qualifier worth rereading in context.',
		rationale: 'This phrase carries an administrative register that may or may not be deliberate.',
		diegeticHint: 'Load-bearing in administrative or judicial documents quoted diegetically.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\bil convient de\b/giu,
	},
	{
		id: 'fr-dans-un-monde',
		label: '"Dans un monde où"',
		code: 'R1', codeName: 'Register check - connector or qualifier worth rereading in context.',
		rationale: 'This broad framing can keep a world abstract; decide whether the opening needs a more situated entry point.',
		weight: 2, lang: 'fr', kind: 'literal',
		regex: /\bdans un monde où\b/giu,
	},
];

// ─── Literary-meta commentary candidates ─────────────────────────────────

const META_COMMENTARY: RiskPattern[] = [
	{
		id: 'fr-phrase-resta',
		label: '"La phrase resta"',
		code: 'E2',
		codeName: 'Interpretive commentary - the narrator may name an effect already present.',
		rationale: 'Self-aware narration about speaking can over-name an effect, or can belong to a language-fixated narrator.',
		diegeticHint: 'Sometimes legitimate when a character is a journalist, writer, or analyst whose POV is professionally fixated on language.',
		weight: 2, lang: 'fr', kind: 'literal',
		regex: /\bla phrase resta\b/giu,
	},
	{
		id: 'fr-phrase-etait',
		label: '"La phrase était"',
		code: 'E2', codeName: 'Interpretive commentary - the narrator may name an effect already present.',
		rationale: 'Meta-language can name the effect a preceding sentence had already produced; decide whether the narrator needs it.',
		weight: 2, lang: 'fr', kind: 'literal',
		regex: /\bla phrase était\b/giu,
	},
	{
		id: 'fr-mot-resta',
		label: '"Le mot resta"',
		code: 'E2', codeName: 'Interpretive commentary - the narrator may name an effect already present.',
		rationale: 'Same as la-phrase-resta: a tic where the narrator hovers over the act of naming.',
		weight: 2, lang: 'fr', kind: 'literal',
		regex: /\ble mot resta\b/giu,
	},
	{
		id: 'fr-c-etait-le-probleme',
		label: "\"C'était le problème\"",
		code: 'F1', codeName: 'Abstract commentary - test whether this sentence opens or closes meaning.',
		rationale: 'This sentence can summarize a scene that had already made its pressure felt; test whether it adds or closes down meaning.',
		weight: 2, lang: 'fr', kind: 'literal',
		regex: /\bc['’]était le problème\b/giu,
	},
	{
		id: 'fr-je-ne-sais-pas-si',
		label: '"Je ne sais pas si"',
		code: 'R1', codeName: 'Register check - connector or qualifier worth rereading in context.',
		rationale: 'This hedge alters the degree of commitment; decide whether its uncertainty is the point.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\bje ne sais pas si\b/giu,
	},
];

// ─── Negative parallelism / antithesis ───────────────────────────────────

const ANTITHESIS: RiskPattern[] = [
	{
		id: 'fr-not-x-but-y',
		label: '"Pas X, mais Y" / negative parallelism',
		code: 'C8',
		codeName: 'Balanced phrasing - inspect the cumulative effect of a shaped sentence.',
		rationale: 'A symmetrical hinge can feel like performed insight in clusters, but negation may be central to the book\'s register.',
		diegeticHint: 'Apophatic register (F2) — saying-by-unsaying — can require this shape if the architecture of the book is built on negation. Look for cluster density across chapters before flagging.',
		weight: 3, lang: 'fr', kind: 'literal',
		regex: /\b(?:non pas|pas)\b[^.!?]{1,90}\bmais\b/giu,
	},
	{
		id: 'fr-not-only-but',
		label: '"Non seulement … mais"',
		code: 'C8', codeName: 'Balanced phrasing - inspect the cumulative effect of a shaped sentence.',
		rationale: 'The construction draws attention to its balanced shape; decide whether that emphasis is intended.',
		weight: 2, lang: 'fr', kind: 'literal',
		regex: /\bnon seulement\b[^.!?]{1,120}\bmais\b/giu,
	},
	{
		id: 'fr-ce-n-etait-pas-c-etait',
		label: "\"Ce n'était pas X. C'était Y.\"",
		code: 'C8', codeName: 'Balanced phrasing - inspect the cumulative effect of a shaped sentence.',
		rationale: 'This two-sentence reframing foregrounds its own pivot; it can clarify, or over-explain, depending on context.',
		weight: 3, lang: 'fr', kind: 'literal',
		regex: /\bce n['’]était pas\b[^.!?]{1,80}\.\s*C['’]était\b/giu,
	},
];

// ─── Hedges, filter words, stock body, prestige vagueness ────────────────

const HEDGES_FILTERS: RiskPattern[] = [
	{
		id: 'fr-hedge',
		label: 'Hedge ("presque", "peut-être", "comme si"…)',
		code: 'C8',
		codeName: 'Qualified phrasing - inspect the cumulative effect of uncertainty.',
		rationale: 'Single hedges are ordinary. Repetition can create useful uncertainty or unintended vagueness; decide in register.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\b(?:presque|peut-être|à peine|sans doute|comme si|une sorte de|une forme de|une manière de)\b/giu,
	},
	{
		id: 'fr-filter-word',
		label: 'Filter word ("elle vit", "il sentit"…)',
		code: 'B5',
		codeName: 'Observer distance - perception verbs may mediate experience.',
		rationale: 'Perception verbs create observer distance. That distance may be deliberate witness mode or an opportunity to test immediacy.',
		diegeticHint: 'Witness-mode interiority (A12) deliberately keeps the observer-frame; in that register filter words are constitutive, not weak.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\b(?:elle|il|je)\s+(?:vit|voyait|aperçut|sentit|remarqua|pensa|entendit|comprit|vis|sentis|remarquai|pensai|entendis|compris|pensais)\b/giu,
	},
	{
		id: 'fr-stock-body',
		label: 'Stock body tell',
		code: 'B2',
		codeName: 'Body-language pattern - a familiar cue worth checking for specificity.',
		rationale: 'A familiar body sensation may read generically, or it may be accurate for this character and moment.',
		weight: 2, lang: 'fr', kind: 'literal',
		regex: /\b(?:chaleur (?:monta|montait|monter) (?:dans|à) (?:la nuque|le cou)|épaules (?:tendues|baissées|relâchées|crispées)|gorge (?:serrée|accrochée|nouée)|mâchoire serrée|estomac (?:tordu|serré|noué)|cœur (?:qui cogna|qui battit|battait plus fort)|souffle (?:court|coupé|suspendu)|ventre (?:froid|contracté|noué)|mains? qui tremblai(?:t|ent)|larmes (?:montèrent|aux yeux|silencieuses)|frisson (?:parcourut|le long))\b/giu,
	},
	{
		id: 'fr-prestige-vagueness',
		label: 'Prestige vagueness ("une forme de…", "une manière de…")',
		code: 'F1',
		codeName: 'Abstract commentary - test whether this phrasing opens or closes meaning.',
		rationale: 'These constructions may gesture at depth without committing, or deliberately keep an experience unnameable.',
		weight: 2, lang: 'fr', kind: 'literal',
		regex: /\b(?:un|une)\s+(?:forme|manière|sorte|espèce|certaine?)\s+de\b/giu,
	},
	{
		id: 'fr-broad-indefinite',
		label: 'Broad indefinite ("quelque chose", "rien", "tout le monde")',
		code: 'E1',
		codeName: 'Abstraction measure - inspect distance and intended register.',
		rationale: 'Indefinite pronouns can dilute meaning, or preserve refusal, shock, secrecy, or an unnamed experience.',
		weight: 1, lang: 'fr', kind: 'literal',
		regex: /\b(?:quelque chose|tout le monde)\b/giu,
	},
];

// ─── Sentence-start tics ─────────────────────────────────────────────────

const TIC_OPENERS: RiskPattern[] = [
	{
		id: 'fr-tic-start',
		label: 'Tic opener',
		code: 'C7',
		codeName: 'Rhythm pattern - repeated sentence openings worth hearing aloud.',
		rationale: 'Repeated openers can create a noticeable rhythmic habit. The repetition may also be an intentional incantatory or procedural effect.',
		weight: 1, lang: 'fr', kind: 'rhythm',
		regex: /^(?:Il y avait|Il y eut|C['’]était|Ce fut|Ce n['’]était|Elle savait|Il savait|Je sais|Je ne sais|Il resta|Elle resta|Il fallut|Il suffit|Plus tard|Au fond|En vérité|D['’]une certaine)\b/giu,
	},
];

// ─── Em-dash typography check (French prose only) ────────────────────────

const EM_DASH: RiskPattern[] = [
	{
		id: 'fr-em-dash',
		label: 'Em-dash in prose',
		code: 'T1',
		codeName: 'Typography check - confirm the intended dash convention.',
		rationale: 'French typography often reserves this dash for dialogue or a chosen punctuation style. Confirm that the usage is intentional and consistent.',
		diegeticHint: 'Allowed in dialogue dash openers ("— Bonsoir.") and inside character writing where the character themselves uses em-dashes.',
		weight: 3, lang: 'fr', kind: 'literal',
		// True em-dash only, not regular hyphen.
		regex: /—/g,
	},
];

// ─── French targeted errors (HIGH severity) ──────────────────────────────

const FRENCH_HIGH: RiskPattern[] = [
	{
		id: 'fr-essayer-a',
		label: '"essayer À + inf" (should be "essayer DE")',
		code: 'E4',
		codeName: 'Micro-edit authenticity — does this line sit honestly?',
		rationale: 'French verb-preposition error. "Essayer" takes "de", not "à".',
		weight: 3, lang: 'fr', kind: 'literal',
		severity: 'high',
		regex: /\bessay(?:er|é|ais|ait|ent|ions|iez)\s+à\s+(?=\w)/giu,
	},
	{
		id: 'fr-se-rappeler-de',
		label: '"se rappeler DE" (should be "se rappeler X")',
		code: 'E4', codeName: 'Micro-edit authenticity — does this line sit honestly?',
		rationale: 'Transitive direct verb. The pronominal "se rappeler" takes no preposition.',
		weight: 3, lang: 'fr', kind: 'literal', severity: 'high',
		regex: /\bse\s+rappel(?:ler|le|lent|ait|aient|a|ais)\s+de\b/giu,
	},
	{
		id: 'fr-ca-fait-sens',
		label: '"ça fait sens" (anglicism)',
		code: 'E4', codeName: 'Micro-edit authenticity — does this line sit honestly?',
		rationale: 'Direct calque of English "makes sense". French native phrasing: "a du sens", "tient debout", "se tient".',
		weight: 3, lang: 'fr', kind: 'literal', severity: 'high',
		regex: /\b(?:ç|c)a\s+fait\s+sens\b/giu,
	},
	{
		id: 'fr-soit-disant',
		label: '"soit disant" → "soi-disant"',
		code: 'E4', codeName: 'Micro-edit authenticity — does this line sit honestly?',
		rationale: 'Spelling. The correct form is "soi-disant" (the pronoun "soi", hyphenated).',
		weight: 3, lang: 'fr', kind: 'literal', severity: 'high',
		regex: /\bsoit\s+disant\b/giu,
	},
	{
		id: 'fr-comme-meme',
		label: '"comme même" → "quand même"',
		code: 'E4', codeName: 'Micro-edit authenticity — does this line sit honestly?',
		rationale: 'Frequent homophone error.',
		weight: 3, lang: 'fr', kind: 'literal', severity: 'high',
		regex: /\bcomme\s+même\b/giu,
	},
	{
		id: 'fr-au-jour-d-aujourd-hui',
		label: '"au jour d\'aujourd\'hui" (pléonasme)',
		code: 'E4', codeName: 'Micro-edit authenticity — does this line sit honestly?',
		rationale: '"Aujourd\'hui" already means "this day". Doubling is pleonastic.',
		weight: 2, lang: 'fr', kind: 'literal', severity: 'high',
		regex: /\bau\s+jour\s+d['’]aujourd['’]hui\b/giu,
	},
	{
		id: 'fr-pallier-a',
		label: '"pallier À" (drop the À)',
		code: 'E4', codeName: 'Micro-edit authenticity — does this line sit honestly?',
		rationale: '"Pallier" is transitive direct in standard French.',
		weight: 2, lang: 'fr', kind: 'literal', severity: 'high',
		regex: /\bpallier\s+à\b/giu,
	},
];

// ─── French targeted errors (MEDIUM) ─────────────────────────────────────

const FRENCH_MEDIUM: RiskPattern[] = [
	{
		id: 'fr-au-final',
		label: '"au final" (anglicism)',
		code: 'E4', codeName: 'Micro-edit authenticity — does this line sit honestly?',
		rationale: 'Recent anglicism. "Finalement" or "en fin de compte" are native.',
		weight: 1, lang: 'fr', kind: 'literal', severity: 'medium',
		regex: /\bau\s+final\b/giu,
	},
	{
		id: 'fr-basiquement',
		label: '"basiquement" (anglicism)',
		code: 'E4', codeName: 'Micro-edit authenticity — does this line sit honestly?',
		rationale: 'Calque of "basically". Native: "fondamentalement", "essentiellement".',
		weight: 1, lang: 'fr', kind: 'literal', severity: 'medium',
		regex: /\bbasiquement\b/giu,
	},
	{
		id: 'fr-voire-meme',
		label: '"voire même" (pléonasme)',
		code: 'E4', codeName: 'Micro-edit authenticity — does this line sit honestly?',
		rationale: '"Voire" already includes "même".',
		weight: 1, lang: 'fr', kind: 'literal', severity: 'medium',
		regex: /\bvoire\s+même\b/giu,
	},
	{
		id: 'fr-puis-ensuite',
		label: '"puis ensuite" (pléonasme)',
		code: 'E4', codeName: 'Micro-edit authenticity — does this line sit honestly?',
		rationale: 'Both adverbs say the same thing.',
		weight: 1, lang: 'fr', kind: 'literal', severity: 'medium',
		regex: /\bpuis\s+ensuite\b/giu,
	},
	{
		id: 'fr-base-sur',
		label: '"basé sur" (calque récent)',
		code: 'E4', codeName: 'Micro-edit authenticity — does this line sit honestly?',
		rationale: 'Classical French prefers "fondé sur" / "qui repose sur".',
		weight: 1, lang: 'fr', kind: 'literal', severity: 'low',
		regex: /\bbasé(?:s|e|es)?\s+sur\b/giu,
	},
];

// ─── Density-based patterns (handled in the analyzer, not literal regex) ──
// These have no per-occurrence regex but are detected by aggregate counts.
// They live in proseRisksService.ts. The keys are listed here so the UI
// can present them as part of the same vocabulary.
export const DENSITY_PATTERN_INFO = {
	'pivot-density': {
		label: 'Pivot-noun density',
		code: 'C2',
		codeName: 'Register concentration - compare abstraction with the intended voice.',
		rationale: 'A concentration of literary-meta vocabulary may make a passage feel abstract. It may also be the chosen register; inspect it in context.',
		threshold: 'Provisional triage trigger: 5 per 1000 words. Calibrate against this project and POV before judging.',
		weight: 2,
	},
	'abstract-density': {
		label: 'Abstract-suffix density',
		code: 'E1',
		codeName: 'Abstraction measure - inspect distance and intended register.',
		rationale: 'A high concentration of abstract nouns may increase thematic distance. It may also serve the narrator or subject; inspect it in context.',
		threshold: 'Provisional triage trigger: 40 per 1000 words. Calibrate against this project and POV before judging.',
		weight: 2,
	},
	'weak-verb-density': {
		label: 'Weak-verb density',
		code: 'C7',
		codeName: 'Verb concentration - inspect whether plainness or specificity is intended.',
		rationale: 'Common verbs can coincide with less concrete action, but plainness and spoken register may require them.',
		threshold: 'Provisional triage trigger: 40 per 1000 words. Calibrate against this project and POV before judging.',
		weight: 1,
	},
	'adverb-ment-cluster': {
		label: '-ment adverbs',
		code: 'C7',
		codeName: 'Adverb concentration - inspect cumulative softness or precision.',
		rationale: 'Clusters of -ment adverbs can soften a passage; an individual adverb may be exact or voice-specific.',
		threshold: 'Provisional triage trigger: 12 per 1000 words. Calibrate against this project and POV before judging.',
		weight: 1,
	},
	'sentence-cv-low': {
		label: 'Uniform sentence lengths (low burstiness)',
		code: 'C5',
		codeName: 'Sentence-length variation - inspect the rhythm the scene creates.',
		rationale: 'Even sentence lengths can flatten rhythm, or deliberately produce control, trance, procedure, or pressure.',
		threshold: 'Provisional triage trigger: CV below 0.55. Calibrate against this scene type and project before judging.',
		weight: 2,
	},
} as const;

export type DensityPatternId = keyof typeof DENSITY_PATTERN_INFO;

export const PIVOT_NOUNS = new Set([
	'phrase', 'mot', 'dossier', 'trace', 'forme', 'interface',
	'seuil', 'protocole', 'fonction', 'signature', 'responsabilité',
	'décision', 'supervision', 'restitution', 'capture', 'transfert',
	'architecture', 'attention', 'refus', 'périmètre', 'exact',
	'utile', 'matière', 'matériau',
]);

export const ABSTRACT_SUFFIXES = ['tion', 'sion', 'ment', 'ance', 'ence', 'ité', 'isme'];

export const ABSTRACT_TERMS = new Set([
	'absence', 'présence', 'vérité', 'douleur', 'silence', 'monde',
	'temps', 'honte', 'peur', 'culpabilité', 'grâce', 'pardon',
	'âme', 'corps', 'calme', 'vide', 'mémoire', 'relation',
	'autorité', 'souveraineté', 'incertitude', 'responsabilité',
	'décision', 'attention', 'forme', 'fonction', 'système',
	'protocole', 'matière',
]);

export const WEAK_VERBS = new Set([
	// Stem forms — matched after stripping conjugation endings. Kept simple
	// on purpose; the analyzer compares lemmas after light normalization.
	'être', 'suis', 'es', 'est', 'sommes', 'êtes', 'sont', 'étais', 'était', 'étions', 'étiez', 'étaient',
	'avoir', 'ai', 'as', 'a', 'avons', 'avez', 'ont', 'avais', 'avait', 'avions', 'aviez', 'avaient',
	'faire', 'fais', 'fait', 'faisons', 'faites', 'font', 'faisait', 'faisaient',
	'dire', 'dis', 'dit', 'disons', 'dites', 'disent', 'disait',
	'pouvoir', 'peux', 'peut', 'pouvons', 'pouvez', 'peuvent', 'pouvait', 'pouvaient',
	'devoir', 'dois', 'doit', 'devons', 'devez', 'doivent', 'devait', 'devaient',
	'sembler', 'semble', 'semblait', 'semblaient',
]);

// ─── Combined export ─────────────────────────────────────────────────────

export const ALL_LITERAL_PATTERNS: RiskPattern[] = [
	...REGISTER_CANDIDATES,
	...META_COMMENTARY,
	...ANTITHESIS,
	...HEDGES_FILTERS,
	...EM_DASH,
	...FRENCH_HIGH,
	...FRENCH_MEDIUM,
];

export const TIC_OPENER_PATTERNS: RiskPattern[] = TIC_OPENERS;
