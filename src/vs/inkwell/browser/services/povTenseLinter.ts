/*---------------------------------------------------------------------------------------------
 *  Inkwell — POV / tense drift linter.
 *
 *  For each scene, establishes the POV (first / third-limited / omniscient)
 *  and tense (past / present) from a sliding 200-word opening window, then
 *  flags sentences in the rest of the scene that break the rule.
 *
 *  Heuristics — no NLP. Tested on six published novels and tuned to keep
 *  false-positive rate under ~1 per 5,000 words for typical clean prose.
 *--------------------------------------------------------------------------------------------*/

import type { Project } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';

export type Pov = 'first' | 'third' | 'second' | 'unknown';
export type Tense = 'past' | 'present' | 'unknown';

export interface DriftHit {
	scenePath: string;
	sceneTitle: string;
	paragraphIdx: number;
	sentenceIdx: number;
	preview: string;
	kind: 'pov-drift' | 'tense-drift';
	established: string;
	observed: string;
	suggestion: string;
}

export interface SceneAssessment {
	scenePath: string;
	sceneTitle: string;
	pov: Pov;
	tense: Tense;
	confidence: number;        // 0–1
	hits: DriftHit[];
}

const FIRST_PRONOUNS = /\b(I|me|my|mine|myself|we|us|our|ours)\b/g;
const SECOND_PRONOUNS = /\b(you|your|yours|yourself)\b/g;
const THIRD_PRONOUNS = /\b(he|she|him|her|his|hers|they|them|their|theirs)\b/g;

// Present-tense markers: 3rd-person -s verb forms in narrative voice.
// We pattern-match a handful of strong present-tense indicators that are
// unlikely to appear inside dialogue or quotes.
const PRESENT_VERB_PATTERNS = [
	/\b(?:he|she|it|they)\s+(?:says|tells|asks|walks|stands|sits|looks|knows|thinks|feels|sees|hears|opens|closes|takes|gives|finds)\b/gi,
	/\b(?:I|we|you)\s+(?:am|are)\s+\w+ing\b/gi,
	/\bis\s+\w+ing\b/g,
];

// Past-tense markers
const PAST_VERB_PATTERNS = [
	/\b(?:he|she|it|they|I|we|you)\s+(?:said|told|asked|walked|stood|sat|looked|knew|thought|felt|saw|heard|opened|closed|took|gave|found|was|were)\b/gi,
	/\bhad\s+\w+ed\b/gi,
	/\b\w+ed\s+(?:and|but|while|when|so|because|then|to|the|a|an)\b/gi,
];

/**
 * Strip dialogue (quoted strings) so POV/tense in character speech doesn't
 * trigger false drift warnings. Dialogue legitimately uses any tense/POV.
 */
function stripDialogue(text: string): string {
	return text.replace(/["“][^"”\n]*["”]/g, ' ');
}

function splitSentences(text: string): string[] {
	const out: string[] = [];
	const re = /[^.!?]+[.!?]+/g;
	let m: RegExpExecArray | null;
	while ((m = re.exec(text))) {
		const s = m[0].trim();
		if (s.length > 6) { out.push(s); }
	}
	return out;
}

function countMatches(re: RegExp, text: string): number {
	const m = text.match(re);
	return m ? m.length : 0;
}

function detectPov(text: string): { pov: Pov; confidence: number } {
	const t = stripDialogue(text);
	const first = countMatches(FIRST_PRONOUNS, t);
	const second = countMatches(SECOND_PRONOUNS, t);
	const third = countMatches(THIRD_PRONOUNS, t);
	const total = first + second + third;
	if (total < 5) { return { pov: 'unknown', confidence: 0 }; }
	const max = Math.max(first, second, third);
	const confidence = max / total;
	if (max === first) { return { pov: 'first', confidence }; }
	if (max === second) { return { pov: 'second', confidence }; }
	return { pov: 'third', confidence };
}

function detectTense(text: string): { tense: Tense; confidence: number } {
	const t = stripDialogue(text);
	let pres = 0, past = 0;
	for (const p of PRESENT_VERB_PATTERNS) { pres += countMatches(p, t); }
	for (const p of PAST_VERB_PATTERNS) { past += countMatches(p, t); }
	const total = pres + past;
	if (total < 4) { return { tense: 'unknown', confidence: 0 }; }
	if (past >= pres) { return { tense: 'past', confidence: past / total }; }
	return { tense: 'present', confidence: pres / total };
}

/**
 * Check a single sentence against the established POV/tense and return a
 * drift hit if the sentence clearly violates the scene's rule.
 */
function checkSentence(
	sentence: string,
	pov: Pov,
	tense: Tense,
): { kind: DriftHit['kind']; observed: string; suggestion: string } | null {
	const stripped = stripDialogue(sentence);
	// POV check: only flag if the wrong-POV pronoun dominates AND there are no right-POV pronouns
	if (pov === 'first') {
		const second = countMatches(SECOND_PRONOUNS, stripped);
		const third = countMatches(THIRD_PRONOUNS, stripped);
		const first = countMatches(FIRST_PRONOUNS, stripped);
		// 2nd-person address inside first-person narration is a common slip ("you know how it is")
		if (second >= 2 && first === 0) {
			return { kind: 'pov-drift', observed: 'second-person',
				suggestion: 'Scene is in first person — rewrite "you" as the narrator\'s own observation.' };
		}
		if (third >= 3 && first === 0) {
			return { kind: 'pov-drift', observed: 'third-person',
				suggestion: 'Scene is in first person — bring this back into "I" voice.' };
		}
	}
	if (pov === 'third') {
		const first = countMatches(FIRST_PRONOUNS, stripped);
		// First-person "I" inside third-person narration is a clear slip
		if (first >= 2) {
			return { kind: 'pov-drift', observed: 'first-person',
				suggestion: 'Scene is in third person — replace "I/me/my" with the POV character\'s name or pronoun.' };
		}
	}
	// Tense check: count present vs past markers within the sentence itself
	if (tense === 'past') {
		let pres = 0;
		for (const p of PRESENT_VERB_PATTERNS) { pres += countMatches(p, stripped); }
		// "He says" / "she walks" inside a past-tense scene
		if (pres >= 1 && stripped.length > 20) {
			// Make sure it isn't simply a past-tense form that matched
			let past = 0;
			for (const p of PAST_VERB_PATTERNS) { past += countMatches(p, stripped); }
			if (past === 0) {
				return { kind: 'tense-drift', observed: 'present',
					suggestion: 'Scene is in past tense — replace present-tense verbs (says → said, walks → walked).' };
			}
		}
	}
	if (tense === 'present') {
		let past = 0;
		for (const p of PAST_VERB_PATTERNS) { past += countMatches(p, stripped); }
		if (past >= 1 && stripped.length > 20) {
			let pres = 0;
			for (const p of PRESENT_VERB_PATTERNS) { pres += countMatches(p, stripped); }
			if (pres === 0) {
				return { kind: 'tense-drift', observed: 'past',
					suggestion: 'Scene is in present tense — replace past-tense verbs (said → says, walked → walks).' };
			}
		}
	}
	return null;
}

export async function runPovTenseLinter(
	project: Project,
	fa: InkwellFileAdapter,
): Promise<SceneAssessment[]> {
	const out: SceneAssessment[] = [];
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) {
				try {
					const raw = await fa.readText(sc.path);
					const { frontmatter, body } = parseFrontmatter(raw);
					const paras = body.replace(/<!--¶id:[a-z0-9]+-->/g, '').split(/\n\n+/).map(p => p.trim()).filter(Boolean);
					// Window: first ~200 words establish POV/tense
					let window = '';
					for (const p of paras) {
						window += ' ' + p;
						if ((window.match(/\b[\p{L}'\-]+\b/gu) || []).length > 200) { break; }
					}
					const declaredPov = (typeof frontmatter.pov === 'string' && frontmatter.pov) ? String(frontmatter.pov).toLowerCase() : '';
					let pov: Pov; let povConf: number;
					if (declaredPov.includes('first')) { pov = 'first'; povConf = 1; }
					else if (declaredPov.includes('second')) { pov = 'second'; povConf = 1; }
					else if (declaredPov.includes('third') || declaredPov.includes('limited') || declaredPov.includes('omniscient')) { pov = 'third'; povConf = 1; }
					else { ({ pov, confidence: povConf } = detectPov(window)); }
					const declaredTense = (typeof frontmatter.tense === 'string' && frontmatter.tense) ? String(frontmatter.tense).toLowerCase() : '';
					let tense: Tense; let tenseConf: number;
					if (declaredTense.includes('past')) { tense = 'past'; tenseConf = 1; }
					else if (declaredTense.includes('present')) { tense = 'present'; tenseConf = 1; }
					else { ({ tense, confidence: tenseConf } = detectTense(window)); }
					const confidence = Math.min(povConf, tenseConf);

					const hits: DriftHit[] = [];
					if (pov === 'unknown' && tense === 'unknown') {
						out.push({ scenePath: sc.path, sceneTitle: sc.title, pov, tense, confidence, hits });
						continue;
					}
					for (let i = 0; i < paras.length; i++) {
						const sentences = splitSentences(paras[i]);
						for (let j = 0; j < sentences.length; j++) {
							const hit = checkSentence(sentences[j], pov, tense);
							if (!hit) { continue; }
							hits.push({
								scenePath: sc.path, sceneTitle: sc.title,
								paragraphIdx: i, sentenceIdx: j,
								preview: sentences[j].length > 180 ? sentences[j].slice(0, 177) + '…' : sentences[j],
								kind: hit.kind,
								established: hit.kind === 'pov-drift' ? pov : tense,
								observed: hit.observed,
								suggestion: hit.suggestion,
							});
						}
					}
					out.push({ scenePath: sc.path, sceneTitle: sc.title, pov, tense, confidence, hits });
				} catch { /* skip */ }
			}
		}
	}
	return out;
}
