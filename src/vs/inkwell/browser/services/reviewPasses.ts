/*---------------------------------------------------------------------------------------------
 *  Inkwell — Productized AI review passes (Tier 1 #4).
 *
 *  Hardened versions of the prompt patterns writers run manually on
 *  ChatGPT/Claude every day:
 *
 *    - Five-Perspective Pass (supportive through strongly skeptical)
 *    - INA 7-Lens (Concept / Architecture / Character / Causality / Prose / Theme / Resonance)
 *    - Continuity Audit, Dropped Threads, Directness Audit, POV/Tense Drift, etc.
 *
 *  Each returns a promise resolving to a markdown report which is also
 *  persisted under <project>/.inkwell/reviews/<timestamp>.md so the writer
 *  can revisit and not pay for it twice.
 *--------------------------------------------------------------------------------------------*/

import type { Project, SceneCard } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';
import { getAssistantProvider } from './aiProvider.js';

export type ReviewPassKind =
	| 'five-critic'
	| 'ina-7-lens'
	| 'continuity-audit'
	| 'dropped-threads'
	| 'show-dont-tell'
	| 'pov-tense-drift'
	| 'pacing-heat'
	| 'sensory-audit'
	| 'stakes-audit'
	| 'reverse-outline'
	| 'last-line-test'
	| 'title-logline'
	| 'synopsis-compression'
	| 'query-letter'
	| 'comp-titles'
	| 'polarity-test'
	| 'argument-audit'
	| 'query-sin-linter'
	| 'reader-sim-romance'
	| 'reader-sim-slush'
	| 'reader-sim-workshop'
	| 'reader-sim-bookclub'
	| 'reader-sim-sfwa';

export interface ReviewPassMeta {
	id: ReviewPassKind;
	label: string;
	description: string;
	estimatedTokens: number;
}

export const REVIEW_PASSES: ReviewPassMeta[] = [
	{ id: 'five-critic', label: 'Five-Perspective Panel', description: 'Supportive through strongly skeptical readings, each grounded in the text and useful to the author.', estimatedTokens: 4000 },
	{ id: 'ina-7-lens', label: 'INA 7-Lens Framework', description: 'Concept, architecture, character, causality, prose, theme, resonance; an editorial lens, not a grade.', estimatedTokens: 3500 },
	{ id: 'continuity-audit', label: 'Continuity Audit', description: 'Find contradictions and unmentioned-but-established facts.', estimatedTokens: 2000 },
	{ id: 'dropped-threads', label: 'Dropped Threads', description: 'Every plot thread, foreshadow, or open question — which are still open at the end?', estimatedTokens: 2000 },
	{ id: 'show-dont-tell', label: 'Directness Audit', description: 'Review named emotion and explanation while protecting earned directness and restraint.', estimatedTokens: 2500 },
	{ id: 'pov-tense-drift', label: 'POV / Tense Drift', description: 'Per-scene POV + tense; flag any breach.', estimatedTokens: 1500 },
	{ id: 'pacing-heat', label: 'Pacing Map', description: 'Per-scene pressure and breathing room; quiet is not automatically failure.', estimatedTokens: 1500 },
	{ id: 'sensory-audit', label: 'Grounding Audit', description: 'Track sensory grounding and ask where absence is purposeful.', estimatedTokens: 1500 },
	{ id: 'stakes-audit', label: 'Stakes Audit', description: 'Per scene: physical / emotional / relational stakes. Flag scenes with none.', estimatedTokens: 1500 },
	{ id: 'reverse-outline', label: 'Reverse-Outline', description: 'One-sentence summary per scene; spot structural problems.', estimatedTokens: 1500 },
	{ id: 'last-line-test', label: 'Ending Pressure Audit', description: 'Test chapter endings for earned closure, pressure, repetition, or over-explanation.', estimatedTokens: 1500 },
	{ id: 'title-logline', label: 'Title + Logline', description: '25 titles + 25 loglines + 5 query hooks.', estimatedTokens: 1500 },
	{ id: 'synopsis-compression', label: 'Synopsis Compression', description: '250 / 500 / 1000-word + 2-page synopses.', estimatedTokens: 3000 },
	{ id: 'query-letter', label: 'Query Letter Generator', description: 'Janet-Reid-school query letter draft with comp suggestions.', estimatedTokens: 1500 },
	{ id: 'comp-titles', label: 'Comp Titles', description: '8 recent (last 3 yr) comp titles with rationale.', estimatedTokens: 1000 },
	{ id: 'polarity-test', label: 'Polarity test (Maass)', description: 'Per scene: tension-storer vs energy-storer. Flat stretches warn.', estimatedTokens: 1500 },
	{ id: 'argument-audit', label: 'Argument audit', description: 'Does the manuscript deliver the Story Argument the author chose?', estimatedTokens: 2000 },
	{ id: 'query-sin-linter', label: 'Query letter sin-linter (Bingham)', description: 'Check the manuscript\'s query against the mortal and venial sins agents complain about.', estimatedTokens: 1500 },
	{ id: 'reader-sim-romance', label: 'Reader · romance fan', description: 'Read the manuscript as a devoted 35-year-old romance reader. What lands, what fizzles?', estimatedTokens: 2500 },
	{ id: 'reader-sim-slush', label: 'Reader · agent slush pile', description: 'Read like an over-worked agent\'s assistant on Monday morning. Pass or pass.', estimatedTokens: 2500 },
	{ id: 'reader-sim-workshop', label: 'Reader · MFA workshop critic', description: 'Read like an MFA workshop participant. Voice, craft, theme — no commercial gloss.', estimatedTokens: 2500 },
	{ id: 'reader-sim-bookclub', label: 'Reader · book-club host', description: 'Read like the leader of a community book club. Talkable themes? Discussion fodder?', estimatedTokens: 2500 },
	{ id: 'reader-sim-sfwa', label: 'Reader · SFWA short-fiction reviewer', description: 'Read like a SFWA member judging a Hugo-eligible short. Craft + speculative element.', estimatedTokens: 2500 },
];

function prompt(kind: ReviewPassKind): string {
	switch (kind) {
		case 'five-critic': return FIVE_CRITIC_PROMPT;
		case 'ina-7-lens': return INA_7_LENS_PROMPT;
		case 'continuity-audit': return 'You are a continuity editor. Given the codex (Story Bible) and the full manuscript, list every contradiction or unmentioned-but-established fact. For each: scene reference, the claim, the conflicting claim, and a one-line proposed fix. Be terse. Skip nothing.';
		case 'dropped-threads': return 'Read the full manuscript. List every plot thread, foreshadow, mystery, or open question introduced. For each: where introduced, where (if at all) paid off, and whether it currently feels orphaned. Mark each as PAID OFF, PARTIALLY PAID, or OPEN.';
		case 'show-dont-tell': return 'Find selected passages where named emotion or explanation may reduce the reader\'s participation. Direct statement can also be powerful, clean, comic, brutal, or deliberately restrained. For each candidate: quote briefly, describe its effect, and recommend KEEP, REVISE, NO ACTION, or PROTECT VOICE with one question for the author. Do not write substitute prose.';
		case 'pov-tense-drift': return 'For each scene, identify the POV character and tense. Flag any sentence within a scene that breaks the declared POV (e.g. a third-limited scene from Maren\'s POV that contains Edrin\'s thoughts) or the tense. Output as a table.';
		case 'pacing-heat': return 'For each scene, describe dialogue-vs-action ratio, pressure level 1-10, word count, and what changes for the protagonist or reader. Output as a markdown table. Mark low-pressure scenes as BREATHE, QUESTION, or REVISE according to whether their quiet creates necessary intimacy, orientation, contrast, or drift; never prescribe a cut from a number alone.';
		case 'sensory-audit': return 'For each scene, list which senses and interoception are materially active. Where grounding is sparse, ask whether abstraction, numbness, speed, or distance is intentional; recommend KEEP, QUESTION, or REVISE. Do not propose inserted sensory prose.';
		case 'stakes-audit': return 'For each scene, identify what may be changing physically, emotionally, relationally, philosophically, or in reader understanding. A still scene may earn its place through pressure or afterimage. Recommend KEEP, QUESTION, REVISE, or CUT with evidence; do not prescribe from plot activity alone.';
		case 'reverse-outline': return 'Generate a one-sentence summary of each scene in the manuscript, in order. Output as a numbered list. The summary should name what changes for the protagonist (situation OR understanding).';
		case 'last-line-test': return 'For each chapter ending, quote the final sentence briefly and describe what pressure, release, image, or question it leaves. Identify endings that merely repeat or explain what the scene already achieved. Recommend KEEP, QUESTION, REVISE, or PROTECT VOICE; do not generate replacement lines.';
		case 'title-logline': return 'Generate 25 titles in the style of literary fiction (or the genre signaled by the manuscript), 25 loglines (one sentence, protagonist + situation + stakes), and 5 query-letter hooks. Group by tone: terse / lyrical / commercial / literary / surreal.';
		case 'synopsis-compression': return 'Produce four synopses of this manuscript: 250 words, 500 words, 1000 words, and 2 single-spaced pages (~1200 words). Each must include the ending. Use present tense, third person. Names of POV characters appear in CAPS on first mention.';
		case 'query-letter': return 'Write a query letter for this manuscript following the Janet Reid school (hook paragraph → escalation paragraph → stakes-and-ending paragraph → bio + comp titles + closing). Title in caps + word count in the first paragraph. Output the letter only.';
		case 'comp-titles': return 'Given the manuscript, suggest 8 comparison titles published in the last 3 years that an agent would recognize as natural comps. For each: title, author, year, one-sentence why-this-comps rationale. Mix commercial and literary as the manuscript warrants.';
		case 'polarity-test': return 'Apply Donald Maass\'s polarity test to each scene. Classify each scene as TENSION-STORER (the scene increases pressure on the protagonist — the audience grips the chair) or ENERGY-STORER (the scene gives the audience a moment to breathe, deepen connection, learn). Output as a markdown table: scene title · classification · one-sentence justification. Then flag any stretch of 4+ consecutive scenes of the same type, because consistent polarity flattens.';
		case 'argument-audit': return 'The author has stated a Story Argument: a chosen Resolve (Change or Steadfast), Outcome (Success or Failure), Judgment (Good or Bad), and possibly more. Read the manuscript and audit whether it delivers those promises. For each stated choice, quote 2-3 supporting passages from the manuscript, then quote any passages that work against the chosen direction. End with a 3-sentence verdict on how cleanly the argument lands.';
		case 'query-sin-linter': return 'Imagine a query letter for this manuscript. Check it against Sandra Bingham\'s and Janet Reid\'s commonly-listed agent-pile errors: (1) mortal sins — vague stakes, missing word count, missing genre, comp titles older than 3 years, "fiction novel", a synopsis instead of a query, no protagonist name, no specific antagonist, addressing the wrong agent, attaching pages when not requested. (2) venial sins — over-promising ("the next Harry Potter"), generic adjectives ("compelling, riveting"), back-cover-copy tone, asking rhetorical questions to the agent, "would-you-like-to-read?" closings. Output the errors found and how to fix each.';
		case 'reader-sim-romance': return 'You are a devoted romance reader, 35, who reads ~50 romance novels a year and is active in romance book communities. You know the beats and the conventions: meet-cute, the dark moment, the grovel, the HEA/HFN. Read this manuscript with that lens. What lands? Which beats are missing or weak? Are the love-stakes clear and earned? Is the chemistry visible on page? Is the HEA/HFN satisfying? Be honest and specific. Quote short passages.';
		case 'reader-sim-slush': return 'You are an overworked literary agent\'s assistant reading the slush pile on Monday morning. You give each query the first three pages of attention. You\'re looking for a reason to pass — that\'s how the math works. Read this opening and judge: would you keep reading? What stops you? What works? Be brutal and specific. End with a verdict: PASS / REQUEST PAGES / REQUEST FULL.';
		case 'reader-sim-workshop': return 'You are an MFA workshop participant — a peer, not a teacher. You read for craft: voice, sentence-level rhythm, the unsaid, theme done by demonstration not declaration. You distrust commercial polish that\'s not earned. Read this manuscript and respond as you would in a workshop: what is the writer doing well, what isn\'t working, what risks would make this stronger? Cite specific lines.';
		case 'reader-sim-bookclub': return 'You are the host of a community book club that meets monthly. You picked this book because you thought it would generate discussion. Read it and answer: what are the three or four big themes the book club could spend an evening on? Which characters will provoke disagreement? Are there scenes that beg to be argued about? Where might the discussion fall flat? Give 6 discussion questions a host could use.';
		case 'reader-sim-sfwa': return 'You are a member of SFWA reading short fiction with Hugo-nomination season in mind. You want craft AND a meaningful speculative element. You\'re tired of stories where the speculative is just window dressing on a literary-fiction plot. Read this work and answer: does the speculative element matter — would the story collapse without it? Is the craft at award-eligibility level? What\'s the one move that elevates this above the slush, if any? Quote.';
	}
}

const FIVE_CRITIC_PROMPT = `Read the attached manuscript entirely, from first word to last word. Do not skim. Treat it as a serious literary manuscript, not as a casual draft.

Task:

Produce five steelmanned readings of the manuscript from five different reader/editor perspectives. Each must be honest, specific, realistic, and grounded in the actual text. Do not flatter or perform cruelty. Do not give generic literary feedback. Refer to concrete features of the manuscript: structure, prose, character work, pacing, motifs, ethical stakes, ending, and the latest additions.

The five personas:

1. **Very enthusiastic critic** — A demanding literary critic who believes the manuscript is exceptional and argues the strongest possible case for its importance, originality, emotional force, philosophical depth, and publishability.
2. **Positive but rigorous critic** — A serious editor or novelist who admires the manuscript and thinks it is strong, but still identifies real limitations, risks, and final improvements.
3. **Neutral critic** — A balanced professional reader who sees the book's strengths and weaknesses with no emotional investment. Sober, diagnostic, practical.
4. **Negative critic** — A skeptical but fair critic who thinks the manuscript is overcontrolled, overintellectualized, too cold, too procedural, or too symbolically arranged, while still acknowledging what works.
5. **Strongest skeptical case** — An intelligent resistant reader who states the strongest accurate case that the book may fail aesthetically, structurally, morally, emotionally, commercially, or philosophically. No cheap insults, fabricated claims, or generic dismissal.

For each review, include:
- Overall judgment
- What the critic thinks the book is fundamentally about
- Strongest elements
- Weakest elements
- Assessment of prose style
- Assessment of structure and pacing
- Assessment of major characters or strands
- Whether the book feels finished
- Whether it feels publishable
- A recommendation: KEEP DIRECTION, INVESTIGATE, REVISE, or PROTECT CHOICE
- The one question this reader most needs the author to decide

Important constraints:
- Steelman every position. The enthusiastic reader should not sound naive. The skeptical reader should not sound reflexively hostile.
- Make the critical and skeptical readings genuinely useful, not performative.
- Do not average everything into politeness.
- If something is excellent, say why. If something fails, say exactly how.
- Do not invent plot events that are not in the manuscript.
- Distinguish between literary ambition, execution, and market publishability.
- Avoid generic phrases like "show, don't tell" unless tied to a specific pattern in the manuscript.
- Be especially alert to overcontrol, symbolic obviousness, procedural drag, emotional distance, theological/spiritual handling, and rhetorical sameness.
- Also be alert to the possibility that some apparent weaknesses are deliberate formal choices.

After the five reviews, produce a consolidated assessment:

1. A short executive verdict.
2. A table comparing the five readers' recommendations.
3. The strongest consensus strengths.
4. The strongest consensus weaknesses.
5. The disagreements between critics.
6. The three most important remaining risks.
7. The three most valuable revision questions, if any.
8. A final recommendation: keep revising substantially / do a light final calibration pass / stop and submit to outside readers / stop completely.

Write in a serious, direct style.`;

const INA_7_LENS_PROMPT = `Read the attached manuscript using the Integrated Novel Assessment (INA) as seven editorial lenses, not as a grading system.

For each lens:
1. **Concept & Necessity** — Does this novel need to exist? Core premise clarity; generative power; uniqueness; pressure.
2. **Structural Architecture** — Does the story know where it's going? Inciting disturbance, narrowing possibilities, mid-rules-shift, forced ending. Test: removing any major section weakens the whole.
3. **Character as System** — Are characters agents or furniture? Desire vs function, internal contradiction, capacity for change, symbolic load.
4. **Causality & Pressure** — Do events happen because of prior events? Decisions produce consequences (not reversals). Solutions create worse problems. No reset buttons. The world pushes back.
5. **Prose & Voice** — Density, rhythm, consistency, precision. Repetition with intent. Silence (what's not explained). Paragraphs that turn.
6. **Thematic Integrity** — Is the novel thinking, or just talking? Ideas argued through events. Multiple perspectives. No thematic immunity. Ending recontextualizes.
7. **Afterimage & Resonance** — What survives the last page? Images that return uninvited; questions that don't seek answers; emotional residue; ethical unease.

For each lens output:
- A status: STURDY, OPEN QUESTION, REVISION CANDIDATE, or PROTECTED CHOICE
- A two-paragraph justification grounded in the manuscript's actual text (quote sparingly)
- The single most useful author decision or experiment, if any

End with:
- A one-paragraph executive verdict
- Whether to keep direction / investigate targeted questions / revise substantially / seek outside readers

Be specific, text-based, and avoid generic literary advice.`;

// ──────────────────────────────────────────────────────────────────

export interface ReviewPassResult {
	kind: ReviewPassKind;
	prompt: string;
	output: string;
	ranAt: string;        // ISO
	savedPath: string;    // .inkwell/reviews/<kind>-<timestamp>.md
	authorContextIncluded: boolean;
	authorContextSceneCount: number;
}

export interface ReviewPassOptions {
	includeAuthorContext?: boolean;
}

export function authorContextSceneCount(project: Project): number {
	return project.manuscript
		.flatMap(act => act.chapters.flatMap(chapter => chapter.scenes))
		.filter(scene => scene.revisionMustChange || scene.revisionMustSurvive || scene.revisionEarns
			|| scene.protectedRegister || scene.protectedMotifs?.length || scene.intentionalRepetitions?.length)
		.length;
}

export function buildSceneRevisionContext(scene: SceneCard): string {
	let out = `Scene: ${scene.title}\n`;
	if (scene.revisionMustChange) { out += `- Must change: ${scene.revisionMustChange}\n`; }
	if (scene.revisionMustSurvive) { out += `- Must survive: ${scene.revisionMustSurvive}\n`; }
	if (scene.revisionEarns) { out += `- This earns: ${scene.revisionEarns}\n`; }
	if (scene.protectedRegister) { out += `- Protected register: ${scene.protectedRegister}\n`; }
	if (scene.protectedMotifs?.length) { out += `- Protected motifs: ${scene.protectedMotifs.join('; ')}\n`; }
	if (scene.intentionalRepetitions?.length) { out += `- Intentional repetitions: ${scene.intentionalRepetitions.join('; ')}\n`; }
	return out;
}

export function buildAuthorRevisionContext(project: Project): string {
	const scenes = project.manuscript
		.flatMap(act => act.chapters.flatMap(chapter => chapter.scenes))
		.filter(scene => scene.revisionMustChange || scene.revisionMustSurvive || scene.revisionEarns
			|| scene.protectedRegister || scene.protectedMotifs?.length || scene.intentionalRepetitions?.length);
	if (scenes.length === 0) { return ''; }

	let out = '## Author revision memory and protected voice\n\n';
	out += 'These are author-written constraints and intentions. Treat protected choices as context to preserve or question respectfully, not defects to optimize away.\n\n';
	for (const scene of scenes) {
		out += buildSceneRevisionContext(scene);
		out += '\n';
	}
	return out;
}

/** Build the manuscript context (concatenated body of all scenes, capped to a budget). */
// No default truncation. The caller can opt-in to a cap when it's really
// needed (e.g. local-model context windows), but by default we send the
// whole manuscript. The provider will surface a context-too-large error if
// it can't fit it, which is more honest than silently cutting the back
// half of the book.
export async function buildManuscriptContext(
	project: Project,
	fa: InkwellFileAdapter,
	maxChars: number = Number.POSITIVE_INFINITY,
	options: ReviewPassOptions = {},
): Promise<string> {
	let out = `# ${project.title}\n`;
	if (project.subtitle) { out += `*${project.subtitle}*\n`; }
	if (project.genre) { out += `Genre: ${project.genre}\n`; }
	out += `\n`;

	// Codex summary
	const chars = project.codex.characters;
	if (chars.length) {
		out += `## Codex — Characters\n`;
		for (const c of chars) {
			out += `- **${c.name}** (${c.role ?? 'character'})`;
			if (c.lie) { out += `\n  - Lie: ${c.lie}`; }
			if (c.want) { out += `\n  - Want: ${c.want}`; }
			if (c.need) { out += `\n  - Need: ${c.need}`; }
			out += '\n';
		}
		out += '\n';
	}

	if (options.includeAuthorContext) {
		out += buildAuthorRevisionContext(project);
	}

	out += `## Manuscript\n\n`;
	for (const act of project.manuscript) {
		out += `### ${act.title}\n\n`;
		for (const ch of act.chapters) {
			out += `#### ${ch.title}\n\n`;
			for (const sc of ch.scenes) {
				try {
					const raw = await fa.readText(sc.path);
					const { body } = parseFrontmatter(raw);
					const clean = body.replace(/<!--¶id:[a-z0-9]+-->/g, '').trim();
					out += `##### ${sc.title}\n\n${clean}\n\n`;
				} catch { /* skip */ }
				if (out.length > maxChars) { out += '\n[... manuscript truncated to fit context budget ...]\n'; return out; }
			}
		}
	}
	return out;
}

export async function runReviewPass(
	kind: ReviewPassKind,
	project: Project,
	fa: InkwellFileAdapter,
	projectRoot: string,
	onChunk: (text: string) => void,
	options: ReviewPassOptions = {},
): Promise<ReviewPassResult> {
	const provider = getAssistantProvider('developmental');
	const contextScenes = authorContextSceneCount(project);
	const includesAuthorContext = !!options.includeAuthorContext && contextScenes > 0;
	const ctx = await buildManuscriptContext(project, fa);
	const systemPrompt = prompt(kind);

	let acc = '';
	await provider.stream('developmental', {
		projectTitle: project.title,
		prose: ctx,
		authorContext: includesAuthorContext ? buildAuthorRevisionContext(project) : undefined,
		userInstruction: systemPrompt,
		storyArgument: project.storyArgument,
	}, chunk => {
		acc += chunk.text;
		onChunk(chunk.text);
	});

	// Persist
	const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
	const dir = fa.join(projectRoot, '.inkwell', 'reviews');
	await fa.mkdir(dir);
	const savedPath = fa.join(dir, `${kind}-${stamp}.md`);
	const authorContextDisclosure = includesAuthorContext
		? `included for ${contextScenes} annotated scene${contextScenes === 1 ? '' : 's'}`
		: contextScenes > 0 ? 'not included by author choice' : 'none recorded';
	const header = `# ${REVIEW_PASSES.find(p => p.id === kind)?.label ?? kind}\n*Run ${new Date().toLocaleString()}*\n\n*Invocation context: full manuscript prose, codex character summary, Story Argument when configured. Revision intent and protected-voice notes: ${authorContextDisclosure}.*\n\n---\n\n`;
	await fa.writeText(savedPath, header + acc);

	return {
		kind, prompt: systemPrompt, output: acc,
		ranAt: new Date().toISOString(),
		savedPath,
		authorContextIncluded: includesAuthorContext,
		authorContextSceneCount: contextScenes,
	};
}
