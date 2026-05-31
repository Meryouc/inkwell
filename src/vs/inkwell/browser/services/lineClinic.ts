/*---------------------------------------------------------------------------------------------
 *  Inkwell — line-clinic detectors.
 *
 *  Pure-JS detectors that run across the manuscript and surface specific
 *  craft-grounded issues. Each detector returns hits with scene path +
 *  paragraph index + a short context excerpt so the Review UI can render
 *  click-to-jump warnings.
 *--------------------------------------------------------------------------------------------*/

import type { Project } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';

export interface LintHit {
	scenePath: string;
	sceneTitle: string;
	paragraphIdx: number;
	preview: string;          // ≤180 chars
	match: string;            // the offending text fragment
	ruleId: string;
	ruleLabel: string;
	suggestion?: string;
}

interface SceneBody { path: string; title: string; paragraphs: string[]; lang?: string }

async function loadScenes(project: Project, fa: InkwellFileAdapter): Promise<SceneBody[]> {
	const out: SceneBody[] = [];
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) {
				try {
					const raw = await fa.readText(sc.path);
					const { frontmatter, body } = parseFrontmatter(raw);
					const paras = body.replace(/<!--¶id:[a-z0-9]+-->/g, '').split(/\n\n+/).map(p => p.trim()).filter(Boolean);
					const lang = (frontmatter.language as string | undefined)?.toLowerCase();
					out.push({ path: sc.path, title: sc.title, paragraphs: paras, lang });
				} catch { /* skip */ }
			}
		}
	}
	return out;
}

function preview(text: string, around?: string): string {
	if (!around) { return text.length > 180 ? text.slice(0, 177) + '…' : text; }
	const i = text.toLowerCase().indexOf(around.toLowerCase());
	if (i < 0) { return text.length > 180 ? text.slice(0, 177) + '…' : text; }
	const start = Math.max(0, i - 70);
	const end = Math.min(text.length, i + around.length + 70);
	return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
}

// ─── R.U.E. — Resist the Urge to Explain (Browne) ─────────────────
// Flag emotion-name + intensifier-clause patterns: "she was furious", "he felt
// embarrassed", "in disgust", "with relief", etc.

const EMOTION_WORDS = [
	'angry', 'furious', 'enraged', 'livid', 'irate', 'wrathful',
	'sad', 'sorrowful', 'mournful', 'dejected', 'crestfallen', 'desolate',
	'happy', 'cheerful', 'elated', 'overjoyed', 'thrilled',
	'afraid', 'scared', 'terrified', 'frightened', 'apprehensive',
	'embarrassed', 'mortified', 'flustered',
	'surprised', 'startled', 'astonished',
	'confused', 'bewildered', 'perplexed', 'baffled',
	'worried', 'anxious', 'troubled',
	'excited', 'eager',
	'jealous', 'envious',
	'disgusted', 'revolted', 'horrified', 'appalled',
	'relieved', 'grateful',
	'nervous', 'rattled',
];

const EMOTION_PHRASES = [
	'in astonishment', 'in confirmation', 'in affirmation', 'in disgust', 'in horror',
	'in fear', 'in anger', 'in surprise', 'in shock', 'in relief', 'in confusion',
	'with relief', 'with anger', 'with horror', 'with disgust', 'with surprise',
	'with concern', 'with worry', 'with embarrassment',
];

export function detectRUE(scenes: SceneBody[]): LintHit[] {
	const hits: LintHit[] = [];
	const wordRE = new RegExp(`\\b(?:was|were|felt|became|seemed|grew)\\s+(?:${EMOTION_WORDS.join('|')})\\b`, 'gi');
	const phraseRE = new RegExp(`\\b(?:${EMOTION_PHRASES.join('|').replace(/ /g, '\\s+')})\\b`, 'gi');
	for (const sc of scenes) {
		for (let i = 0; i < sc.paragraphs.length; i++) {
			const para = sc.paragraphs[i];
			for (const re of [wordRE, phraseRE]) {
				re.lastIndex = 0;
				let m: RegExpExecArray | null;
				while ((m = re.exec(para))) {
					hits.push({
						scenePath: sc.path, sceneTitle: sc.title, paragraphIdx: i,
						preview: preview(para, m[0]), match: m[0],
						ruleId: 'r-u-e', ruleLabel: 'R.U.E. — naming an emotion the action already shows',
						suggestion: 'Would the body language already carry this emotion if the label were removed?',
					});
					if (hits.length > 200) { return hits; }
				}
			}
		}
	}
	return hits;
}

// ─── -ing / As opener sentences (Browne, Klinkenborg) ──────────────
// Buries the main action; risks impossible simultaneity.

export function detectIngAsOpener(scenes: SceneBody[]): LintHit[] {
	const hits: LintHit[] = [];
	const sentenceRE = /(?:^|(?<=[.!?]\s))([A-Z][^.!?]*[.!?])/g;
	const ingOpenRE = /^[A-Z][a-z]+ing\b/;
	const asOpenRE = /^As\s+[a-z]+/;
	for (const sc of scenes) {
		for (let i = 0; i < sc.paragraphs.length; i++) {
			const para = sc.paragraphs[i];
			sentenceRE.lastIndex = 0;
			let count = 0;
			let m: RegExpExecArray | null;
			while ((m = sentenceRE.exec(para))) {
				const s = m[1].trim();
				if (ingOpenRE.test(s) || asOpenRE.test(s)) { count++; }
			}
			if (count >= 2) {
				hits.push({
					scenePath: sc.path, sceneTitle: sc.title, paragraphIdx: i,
					preview: preview(para), match: '', ruleId: 'ing-as-opener',
					ruleLabel: `${count} sentences open with "-ing" or "As X…"`,
					suggestion: 'Would one plain main clause clarify the actual sequence of actions?',
				});
			}
		}
	}
	return hits;
}

// ─── Beat starvation (Browne ch. 8) ───────────────────────────────
// A long stretch of pure dialogue with no action beats or interiority.

export function detectBeatStarvation(scenes: SceneBody[]): LintHit[] {
	const hits: LintHit[] = [];
	for (const sc of scenes) {
		for (let i = 0; i < sc.paragraphs.length; i++) {
			const para = sc.paragraphs[i];
			// Count contiguous dialogue paragraphs (paragraphs that start with " or ")
			if (!/^["“]/.test(para)) { continue; }
			let run = 0;
			for (let j = i; j < sc.paragraphs.length; j++) {
				if (/^["“]/.test(sc.paragraphs[j])) { run++; } else { break; }
			}
			if (run >= 6) {
				hits.push({
					scenePath: sc.path, sceneTitle: sc.title, paragraphIdx: i,
					preview: preview(para), match: '', ruleId: 'beat-starvation',
					ruleLabel: `${run} pure-dialogue paragraphs in a row`,
					suggestion: 'Is the lack of an action, reaction, or sensory beat deliberate here?',
				});
				i += run; // skip past the run
			}
		}
	}
	return hits;
}

// ─── Stock gestures (Bell's polish hit-list) ──────────────────────

const STOCK_GESTURES = [
	'took a deep breath',
	'exhaled slowly',
	'ran a hand through his hair',
	'ran a hand through her hair',
	'raised an eyebrow',
	'shrugged his shoulders',
	'shrugged her shoulders',
	'nodded his head',
	'nodded her head',
	'shook his head',
	'shook her head',
	'cleared his throat',
	'cleared her throat',
	'crossed her arms',
	'crossed his arms',
	'sat down in a chair',
	'stood up from his seat',
	'stood up from her seat',
	'lit a cigarette',
	'sipped his coffee',
	'sipped her coffee',
	'rolled his eyes',
	'rolled her eyes',
	'pinched the bridge of',
	'looked at his watch',
	'looked at her watch',
	'smiled to himself',
	'smiled to herself',
];

export function detectStockGestures(scenes: SceneBody[]): LintHit[] {
	const hits: LintHit[] = [];
	const re = new RegExp(`\\b(?:${STOCK_GESTURES.map(g => g.replace(/ /g, '\\s+')).join('|')})\\b`, 'gi');
	for (const sc of scenes) {
		for (let i = 0; i < sc.paragraphs.length; i++) {
			const para = sc.paragraphs[i];
			re.lastIndex = 0;
			let m: RegExpExecArray | null;
			while ((m = re.exec(para))) {
				hits.push({
					scenePath: sc.path, sceneTitle: sc.title, paragraphIdx: i,
					preview: preview(para, m[0]), match: m[0],
					ruleId: 'stock-gesture', ruleLabel: 'Stock gesture',
					suggestion: 'Is this gesture specific to this character and moment, or replaceable by a more owned beat?',
				});
				if (hits.length > 200) { return hits; }
			}
		}
	}
	return hits;
}

// ─── Bad dialogue tags (Browne ch. 5) ─────────────────────────────

const BAD_DIALOGUE_TAGS = [
	'grimaced', 'smirked', 'chuckled', 'snarled', 'hissed', 'growled', 'snapped',
	'frowned', 'demanded', 'interjected', 'mused', 'stated', 'countered', 'concluded',
	'intoned', 'fumed', 'exploded', 'retorted', 'inquired', 'queried', 'opined', 'huffed',
];

export function detectBadDialogueTags(scenes: SceneBody[]): LintHit[] {
	const hits: LintHit[] = [];
	const re = new RegExp(`["”]\\s*[,.]?\\s*(?:[A-Z][a-z]+\\s+|she\\s+|he\\s+|they\\s+)?(?:${BAD_DIALOGUE_TAGS.join('|')})\\b`, 'gi');
	for (const sc of scenes) {
		for (let i = 0; i < sc.paragraphs.length; i++) {
			const para = sc.paragraphs[i];
			re.lastIndex = 0;
			let m: RegExpExecArray | null;
			while ((m = re.exec(para))) {
				hits.push({
					scenePath: sc.path, sceneTitle: sc.title, paragraphIdx: i,
					preview: preview(para, m[0]), match: m[0],
					ruleId: 'bad-tag', ruleLabel: 'Showy dialogue tag',
					suggestion: 'Does this tag add necessary action, or would an unobtrusive attribution preserve the line better?',
				});
				if (hits.length > 200) { return hits; }
			}
		}
	}
	return hits;
}

// ─── Narrator intrusions (Rand) ─────────────────────────────────

const NARRATOR_INTRUSIONS = [
	'gentle reader', 'dear reader', 'little did he know', 'little did she know',
	'as we shall see', 'it should be noted that', 'as fate would have it',
	'but i am getting ahead of myself', 'i must confess',
];

export function detectNarratorIntrusion(scenes: SceneBody[]): LintHit[] {
	const hits: LintHit[] = [];
	const re = new RegExp(`\\b(?:${NARRATOR_INTRUSIONS.map(p => p.replace(/ /g, '\\s+')).join('|')})\\b`, 'gi');
	for (const sc of scenes) {
		for (let i = 0; i < sc.paragraphs.length; i++) {
			const para = sc.paragraphs[i];
			re.lastIndex = 0;
			let m: RegExpExecArray | null;
			while ((m = re.exec(para))) {
				hits.push({
					scenePath: sc.path, sceneTitle: sc.title, paragraphIdx: i,
					preview: preview(para, m[0]), match: m[0],
					ruleId: 'narrator-intrusion', ruleLabel: 'Narrator winks at the reader',
					suggestion: 'Does this narrator aside belong to the chosen register, or does the scene carry itself without it?',
				});
			}
		}
	}
	return hits;
}

// ─── "Indescribable" floaters (Rand) ─────────────────────────────

const FLOATER_WORDS = [
	'indescribable', 'ineffable', 'unutterable', 'unspeakable', 'inexpressible',
];

export function detectFloaters(scenes: SceneBody[]): LintHit[] {
	const hits: LintHit[] = [];
	const re = new RegExp(`\\b(?:${FLOATER_WORDS.join('|')})\\b`, 'gi');
	for (const sc of scenes) {
		for (let i = 0; i < sc.paragraphs.length; i++) {
			const para = sc.paragraphs[i];
			re.lastIndex = 0;
			let m: RegExpExecArray | null;
			while ((m = re.exec(para))) {
				hits.push({
					scenePath: sc.path, sceneTitle: sc.title, paragraphIdx: i,
					preview: preview(para, m[0]), match: m[0],
					ruleId: 'floater', ruleLabel: 'Attribute without entity',
					suggestion: 'Is the refusal to describe intentional, or would one precise detail do more work?',
				});
			}
		}
	}
	return hits;
}

// ─── Run all ───────────────────────────────────────────────────────

export interface ClinicResult {
	rue: LintHit[];
	ingAs: LintHit[];
	beatStarvation: LintHit[];
	stockGestures: LintHit[];
	badTags: LintHit[];
	narratorIntrusions: LintHit[];
	floaters: LintHit[];
}

export async function runLineClinic(
	project: Project, fa: InkwellFileAdapter,
): Promise<ClinicResult> {
	const scenes = await loadScenes(project, fa);
	return {
		rue: detectRUE(scenes),
		ingAs: detectIngAsOpener(scenes),
		beatStarvation: detectBeatStarvation(scenes),
		stockGestures: detectStockGestures(scenes),
		badTags: detectBadDialogueTags(scenes),
		narratorIntrusions: detectNarratorIntrusion(scenes),
		floaters: detectFloaters(scenes),
	};
}
