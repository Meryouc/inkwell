/*---------------------------------------------------------------------------------------------
 *  Inkwell — continuity engine (M9).
 *
 *  Pure JS, no NLP. Checks the manuscript for:
 *    1. Attribute drift   — codex says "gray eyes" but a scene says "blue".
 *    2. Age impossibilities — `birth_year` vs scene `date_in_story`.
 *    3. Double presence — character "present" in two scenes at the same time.
 *    4. Promise/payoff   — scenes declare `promises: [x]` but no scene `payoffs: [x]`.
 *    5. Silent speaker   — character speaks in a scene where they're not listed as present.
 *    6. Time-of-day flow — `time_of_day` chain across scenes with the same `date_in_story`.
 *
 *  Each issue carries enough info to jump back to the offending file & paragraph.
 *--------------------------------------------------------------------------------------------*/

import type { Project, SceneCard, CodexEntry } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';

export type IssueLevel = 'warn' | 'info' | 'error';
export type IssueKind = 'attribute' | 'age' | 'presence' | 'promise' | 'silent-speaker' | 'time-of-day' | 'rule' | 'argument';

export interface ContinuityIssue {
	level: IssueLevel;
	kind: IssueKind;
	scenePath?: string;
	sceneTitle?: string;
	character?: string;
	message: string;
	suggestion?: string;
	context?: string;       // a sentence/paragraph fragment
	lineHint?: number;
}

const EYE_COLORS = ['blue', 'brown', 'green', 'gray', 'grey', 'hazel', 'amber', 'black', 'violet', 'red'];
const HAIR_COLORS = ['blonde', 'brunette', 'red', 'redhead', 'black', 'gray', 'grey', 'white', 'auburn', 'silver'];

const TIME_ORDER = ['dawn', 'morning', 'noon', 'midday', 'afternoon', 'evening', 'dusk', 'sunset', 'twilight', 'night', 'midnight'];

export async function runContinuity(
	project: Project,
	fa: InkwellFileAdapter,
): Promise<ContinuityIssue[]> {
	const issues: ContinuityIssue[] = [];
	const allScenes: Array<{ scene: SceneCard; raw: string; body: string }> = [];

	const allChars = project.codex.characters;
	const charByName = new Map<string, CodexEntry>();
	for (const c of allChars) {
		charByName.set(c.name.toLowerCase(), c);
		for (const a of (c.aliases ?? [])) { charByName.set(a.toLowerCase(), c); }
	}

	// Load every scene body once
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) {
				try {
					const raw = await fa.readText(sc.path);
					const body = stripFrontmatter(raw);
					allScenes.push({ scene: sc, raw, body });
				} catch { /* skip */ }
			}
		}
	}

	for (const { scene, body } of allScenes) {
		// 1. Attribute drift (eye / hair color)
		checkAttributeDrift(scene, body, charByName, issues);

		// 5. Silent speaker — characters who appear in dialogue tags but aren't listed
		checkSilentSpeakers(scene, body, charByName, issues);
	}

	// 2. Age impossibilities
	checkAges(allScenes, charByName, issues);

	// 3. Double presence (same character listed in two scenes with the same dateInStory + timeOfDay)
	checkDoublePresence(allScenes, issues);

	// 4. Promise / payoff
	checkPromisePayoff(allScenes, issues);

	// 6. Time-of-day chain (scenes sharing dateInStory must not regress through TIME_ORDER)
	checkTimeOfDayFlow(allScenes, issues);

	// 7. Magic/tech rules — codex 'lore' entries with `rule:` and optional `forbidden_when:` regexes
	await checkRules(project, allScenes, issues);

	// 8. Story Argument coherence — does the manuscript actually deliver what
	// the author committed to in the Story Argument?
	checkStoryArgument(project, allScenes, issues);

	return issues;
}

/**
 * Checks the manuscript against the author's stated Story Argument choices.
 * Warns when a stated structural choice has no visible support in the prose.
 */
function checkStoryArgument(
	project: Project,
	scenes: Array<{ scene: SceneCard; body: string }>,
	issues: ContinuityIssue[],
): void {
	const arg = project.storyArgument;
	if (!arg || scenes.length === 0) { return; }

	// Goal vocabulary check — if Goal is set, does the manuscript ever name it?
	if (arg.goal && arg.goal.trim().length > 0) {
		const tokens = arg.goal.toLowerCase()
			.match(/\b[\p{L}]{4,}\b/gu)
			?.filter(w => !['that', 'this', 'with', 'into', 'from', 'have', 'will', 'they', 'when', 'what', 'their', 'them', 'then'].includes(w)) ?? [];
		if (tokens.length > 0) {
			const corpus = scenes.map(s => s.body.toLowerCase()).join(' ');
			const matched = tokens.filter(t => corpus.includes(t)).length;
			if (matched === 0) {
				issues.push({
					level: 'warn', kind: 'argument',
					message: `Story Goal ("${arg.goal.slice(0, 60)}") never surfaces in the manuscript.`,
					suggestion: 'Plant explicit references to the Goal across the manuscript so the audience knows what the protagonist is chasing.',
				});
			}
		}
	}

	// Resolve=Change but no late-manuscript transformation language
	if (arg.resolve === 'change' && scenes.length >= 4) {
		const secondHalf = scenes.slice(Math.floor(scenes.length / 2));
		const changeWords = /\b(realiz|change|transform|finally\s+understood|knew\s+then|something\s+shifted|let\s+go|forgave|became\s+someone|saw\s+himself|saw\s+herself|saw\s+itself)\b/i;
		const hasChange = secondHalf.some(s => changeWords.test(s.body));
		if (!hasChange) {
			issues.push({
				level: 'warn', kind: 'argument',
				message: 'Resolve is set to Change but no transformation language appears in the second half.',
				suggestion: 'A Change arc needs a visible moment of recognition. Plant at least one scene where the protagonist names what shifted.',
			});
		}
	}

	// Outcome=Failure but late-manuscript reads as success
	if (arg.outcome === 'failure' && arg.goal && scenes.length >= 4) {
		const last = scenes.slice(-3).map(s => s.body.toLowerCase()).join(' ');
		const successWords = /\b(succeed|triumph|victorious|achieved|won|reached\s+the\s+summit)\b/i;
		if (successWords.test(last)) {
			issues.push({
				level: 'info', kind: 'argument',
				message: 'Outcome is set to Failure but the closing scenes contain success vocabulary.',
				suggestion: 'If this is intentional irony, ignore. Otherwise tighten the ending so the failure lands.',
			});
		}
	}

	// Forewarnings declared but never delivered in middle act
	if (arg.forewarnings && arg.forewarnings.trim().length > 0 && scenes.length >= 6) {
		const middle = scenes.slice(Math.floor(scenes.length * 0.25), Math.floor(scenes.length * 0.75));
		const tokens = arg.forewarnings.toLowerCase().match(/\b[\p{L}]{4,}\b/gu) ?? [];
		if (tokens.length > 0) {
			const corpus = middle.map(s => s.body.toLowerCase()).join(' ');
			const matched = tokens.filter(t => corpus.includes(t)).length;
			if (matched === 0) {
				issues.push({
					level: 'info', kind: 'argument',
					message: 'Forewarnings declared in the Story Argument do not appear in the middle act.',
					suggestion: 'Forewarnings work by accumulating dread — surface them gradually through the middle, not just at the end.',
				});
			}
		}
	}

	// Influence character declared but no MC↔Influence scenes
	if (arg.influence && (arg.influence.concern || arg.influence.problem)) {
		// No structural check we can do without explicit scene tags; emit info only
		if (!project.codex.characters.some(c => c.storyFunctions?.includes('guardian'))) {
			// Heuristic: an Influence character should be tagged with at least one function
			issues.push({
				level: 'info', kind: 'argument',
				message: 'Influence perspective is declared but no codex character is tagged with a function (Guardian, Sidekick, Skeptic, etc.).',
				suggestion: 'Open the character\'s codex entry and assign a story function so the AI and continuity checks can find them.',
			});
		}
	}
}

async function checkRules(
	project: Project,
	scenes: Array<{ scene: SceneCard; body: string }>,
	issues: ContinuityIssue[],
): Promise<void> {
	type Rule = { source: string; description: string; forbidden: RegExp[]; required: RegExp[] };
	const rules: Rule[] = [];
	for (const lore of project.codex.lore) {
		const desc = lore.attributes?.rule || lore.subtitle;
		if (!desc) { continue; }
		const forbiddenRaw = lore.attributes?.forbidden_when || lore.attributes?.never;
		const requiredRaw = lore.attributes?.required_when || lore.attributes?.always;
		const forbidden: RegExp[] = [];
		const required: RegExp[] = [];
		if (forbiddenRaw) {
			for (const part of forbiddenRaw.split('|')) {
				try { forbidden.push(new RegExp(part.trim(), 'i')); } catch { /* skip */ }
			}
		}
		if (requiredRaw) {
			for (const part of requiredRaw.split('|')) {
				try { required.push(new RegExp(part.trim(), 'i')); } catch { /* skip */ }
			}
		}
		if (forbidden.length === 0 && required.length === 0) { continue; }
		rules.push({ source: lore.name, description: desc, forbidden, required });
	}
	for (const { scene, body } of scenes) {
		for (const r of rules) {
			for (const re of r.forbidden) {
				const m = body.match(re);
				if (m) {
					issues.push({
						level: 'warn',
						kind: 'rule',
						scenePath: scene.path,
						sceneTitle: scene.title,
						message: `Rule "${r.source}" forbids this in prose: ${r.description}`,
						context: m[0],
						suggestion: 'Either reword the scene or update the codex rule.',
					});
				}
			}
			for (const re of r.required) {
				if (!re.test(body)) {
					issues.push({
						level: 'info',
						kind: 'rule',
						scenePath: scene.path,
						sceneTitle: scene.title,
						message: `Rule "${r.source}" requires this to appear in scenes: ${r.description}`,
						suggestion: `Add a moment or detail matching /${re.source}/.`,
					});
				}
			}
		}
	}
}

function stripFrontmatter(raw: string): string {
	if (!raw.startsWith('---')) { return raw; }
	const end = raw.indexOf('\n---', 3);
	if (end < 0) { return raw; }
	return raw.substring(end + 4).replace(/^\r?\n/, '');
}

function checkAttributeDrift(
	scene: SceneCard, body: string,
	charByName: Map<string, CodexEntry>,
	issues: ContinuityIssue[],
) {
	for (const [, ch] of charByName) {
		const codexEyes = (ch.attributes?.eyes || ch.attributes?.eye_color || '').toLowerCase();
		if (codexEyes) {
			for (const color of EYE_COLORS) {
				if (color === codexEyes) { continue; }
				// "her gray eyes" within ~50 chars of the character name → drift
				const nameRe = new RegExp(`\\b${escapeRe(ch.name)}\\b`, 'gi');
				let m: RegExpExecArray | null;
				while ((m = nameRe.exec(body))) {
					const window = body.substring(Math.max(0, m.index - 40), Math.min(body.length, m.index + ch.name.length + 80));
					const colorRe = new RegExp(`\\b${color}\\b\\s+eyes?\\b`, 'i');
					if (colorRe.test(window)) {
						issues.push({
							level: 'warn',
							kind: 'attribute',
							scenePath: scene.path,
							sceneTitle: scene.title,
							character: ch.name,
							message: `Codex says ${ch.name}'s eyes are ${codexEyes}, but this scene mentions ${color} eyes near their name.`,
							suggestion: `Either update the codex or check the prose around line referencing "${ch.name}".`,
							context: window.trim(),
						});
						break;
					}
				}
			}
		}

		const codexHair = (ch.attributes?.hair || ch.attributes?.hair_color || '').toLowerCase();
		if (codexHair) {
			for (const color of HAIR_COLORS) {
				if (codexHair.includes(color)) { continue; }
				const nameRe = new RegExp(`\\b${escapeRe(ch.name)}\\b`, 'gi');
				let m: RegExpExecArray | null;
				while ((m = nameRe.exec(body))) {
					const window = body.substring(Math.max(0, m.index - 40), Math.min(body.length, m.index + ch.name.length + 80));
					const colorRe = new RegExp(`\\b${color}\\b\\s+hair\\b`, 'i');
					if (colorRe.test(window)) {
						issues.push({
							level: 'warn',
							kind: 'attribute',
							scenePath: scene.path,
							sceneTitle: scene.title,
							character: ch.name,
							message: `Codex says ${ch.name}'s hair is ${codexHair}, but this scene mentions ${color} hair near their name.`,
							context: window.trim(),
						});
						break;
					}
				}
			}
		}
	}
}

function checkSilentSpeakers(
	scene: SceneCard, body: string,
	charByName: Map<string, CodexEntry>,
	issues: ContinuityIssue[],
) {
	const present = new Set(scene.charactersPresent.map((s: string) => s.toLowerCase()));
	// Pattern: "...," said Name. OR Name said,
	const re = /(?:said|asked|whispered|murmured|shouted|replied|answered)\s+([A-Z][a-zA-Z']{2,20})|([A-Z][a-zA-Z']{2,20})\s+(?:said|asked|whispered|murmured|shouted|replied|answered)/g;
	const seen = new Set<string>();
	let m: RegExpExecArray | null;
	while ((m = re.exec(body))) {
		const name = (m[1] || m[2] || '').trim();
		if (!name || seen.has(name)) { continue; }
		seen.add(name);
		const known = charByName.get(name.toLowerCase());
		if (!known) { continue; }                      // not a codex character
		if (present.has(known.name.toLowerCase())) { continue; }
		// also OK if any alias matches the present list
		const aliasMatch = (known.aliases ?? []).some((a: string) => present.has(a.toLowerCase()));
		if (aliasMatch) { continue; }
		issues.push({
			level: 'warn',
			kind: 'silent-speaker',
			scenePath: scene.path,
			sceneTitle: scene.title,
			character: known.name,
			message: `${known.name} speaks in this scene but isn't in the present-characters list.`,
			suggestion: `Add ${known.name} to characters_present, or rewrite the attribution.`,
		});
	}
}

function checkAges(
	scenes: Array<{ scene: SceneCard; body: string }>,
	charByName: Map<string, CodexEntry>,
	issues: ContinuityIssue[],
) {
	for (const { scene } of scenes) {
		const year = parseYear(scene.dateInStory);
		if (!year) { continue; }
		for (const name of scene.charactersPresent) {
			const ch = charByName.get(name.toLowerCase());
			if (!ch) { continue; }
			const birth = parseYear(ch.attributes?.birth_year || ch.attributes?.born);
			if (!birth) { continue; }
			const age = year - birth;
			if (age < 0) {
				issues.push({
					level: 'error',
					kind: 'age',
					scenePath: scene.path,
					sceneTitle: scene.title,
					character: ch.name,
					message: `${ch.name} (b. ${birth}) is present in a scene dated ${year} — that's before they were born.`,
				});
			} else if (age > 110) {
				issues.push({
					level: 'warn',
					kind: 'age',
					scenePath: scene.path,
					sceneTitle: scene.title,
					character: ch.name,
					message: `${ch.name} would be ${age} years old in this scene. Plausible?`,
				});
			}
		}
	}
}

function checkDoublePresence(
	scenes: Array<{ scene: SceneCard }>,
	issues: ContinuityIssue[],
) {
	// Group by date_in_story + time_of_day; flag duplicates per character.
	const buckets = new Map<string, Array<{ name: string; scene: SceneCard }>>();
	for (const { scene } of scenes) {
		const key = `${scene.dateInStory ?? ''}@${scene.timeOfDay ?? ''}`;
		if (key === '@') { continue; }
		for (const name of scene.charactersPresent) {
			const arr = buckets.get(key + '::' + name.toLowerCase()) ?? [];
			arr.push({ name, scene });
			buckets.set(key + '::' + name.toLowerCase(), arr);
		}
	}
	for (const [k, arr] of buckets) {
		if (arr.length < 2) { continue; }
		const locs = new Set(arr.map(x => (x.scene.location ?? '').toLowerCase()));
		if (locs.size < 2) { continue; }
		const name = k.split('::')[1] || arr[0].name;
		issues.push({
			level: 'warn',
			kind: 'presence',
			character: arr[0].name,
			scenePath: arr[1].scene.path,
			sceneTitle: arr[1].scene.title,
			message: `${name} is listed as present in ${arr.length} scenes at the same date & time-of-day, in different locations: ${[...locs].filter(Boolean).join(', ')}.`,
		});
	}
}

function checkPromisePayoff(
	scenes: Array<{ scene: SceneCard }>,
	issues: ContinuityIssue[],
) {
	const promises = new Map<string, SceneCard>();  // first scene promising X
	const payoffs = new Set<string>();
	for (const { scene } of scenes) {
		for (const p of scene.promises ?? []) {
			if (!promises.has(p)) { promises.set(p, scene); }
		}
		for (const p of scene.payoffs ?? []) { payoffs.add(p); }
	}
	for (const [tag, scene] of promises) {
		if (!payoffs.has(tag)) {
			issues.push({
				level: 'warn',
				kind: 'promise',
				scenePath: scene.path,
				sceneTitle: scene.title,
				message: `Scene "${scene.title}" promises "${tag}" but no later scene pays it off.`,
				suggestion: `Decide whether "${tag}" should pay off, remain intentionally open, or be removed.`,
			});
		}
	}
}

function checkTimeOfDayFlow(
	scenes: Array<{ scene: SceneCard }>,
	issues: ContinuityIssue[],
) {
	// Scenes sharing dateInStory should advance through TIME_ORDER monotonically.
	const byDate = new Map<string, SceneCard[]>();
	for (const { scene } of scenes) {
		if (!scene.dateInStory) { continue; }
		const arr = byDate.get(scene.dateInStory) ?? [];
		arr.push(scene);
		byDate.set(scene.dateInStory, arr);
	}
	for (const [, arr] of byDate) {
		arr.sort((a, b) => a.order - b.order);
		let lastIdx = -1;
		for (const sc of arr) {
			const tod = (sc.timeOfDay ?? '').toLowerCase();
			const idx = TIME_ORDER.indexOf(tod);
			if (idx < 0) { continue; }
			if (lastIdx >= 0 && idx < lastIdx) {
				issues.push({
					level: 'warn',
					kind: 'time-of-day',
					scenePath: sc.path,
					sceneTitle: sc.title,
					message: `Scene "${sc.title}" is set at ${tod} but the previous scene on ${sc.dateInStory} was later in the day.`,
				});
			}
			lastIdx = Math.max(lastIdx, idx);
		}
	}
}

function parseYear(s: string | undefined): number | undefined {
	if (!s) { return undefined; }
	const m = s.match(/\b(\d{4})\b/);
	return m ? Number(m[1]) : undefined;
}

function escapeRe(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
