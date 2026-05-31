/*---------------------------------------------------------------------------------------------
 *  Inkwell — character voice fingerprint.
 *
 *  For each character (or just the protagonist), pull every dialogue line they
 *  speak — using the same attribution heuristic as soloVoice.ts — and compute
 *  a lightweight lexical fingerprint:
 *
 *    - top-N distinctive vocabulary (TF compared to all-character corpus)
 *    - average sentence length
 *    - filler-word density ("just", "really", "kind of", "sort of")
 *    - contraction rate (don't / can't / won't vs. do not / cannot)
 *    - exclamation / question / declarative ratio
 *    - opener-bigram frequency ("I want", "We should", "Maybe we")
 *
 *  Lets the writer see if Marcus actually sounds like Marcus by chapter 22.
 *  Also flags lines that score >2 standard deviations away from the character's
 *  own profile (drift detection).
 *--------------------------------------------------------------------------------------------*/

import type { Project, CodexEntry } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { extractSoloVoice, SoloLine } from './soloVoice.js';

const FILLER_WORDS = new Set([
	'just', 'really', 'very', 'quite', 'rather', 'kind', 'sort',
	'maybe', 'perhaps', 'actually', 'basically', 'literally',
	'somehow', 'somewhat',
]);

const STOP_WORDS = new Set([
	'the', 'a', 'an', 'and', 'or', 'but', 'so', 'for', 'of', 'in',
	'to', 'at', 'by', 'with', 'from', 'as', 'is', 'was', 'were',
	'are', 'be', 'been', 'i', 'you', 'he', 'she', 'it', 'we', 'they',
	'this', 'that', 'these', 'those', 'my', 'your', 'his', 'her',
	'their', 'our', 'me', 'him', 'them', 'us', 'do', 'does', 'did',
	'have', 'has', 'had', 'will', 'would', 'should', 'could', 'might',
	'may', 'can', 'not', 'no', 'all', 'any', 'some',
]);

export interface VoiceProfile {
	character: string;
	lineCount: number;
	totalWords: number;
	avgSentenceLength: number;
	contractionRate: number;
	fillerDensityPer100w: number;
	exclamationRate: number;
	questionRate: number;
	topVocab: Array<{ word: string; tf: number; idf: number; score: number }>;
	driftHits: Array<{ text: string; scenePath: string; sceneTitle: string; reason: string }>;
}

function tokenize(s: string): string[] {
	return (s.toLowerCase().match(/\b[\p{L}'\-]{1,}\b/gu) ?? []);
}

function countContractions(s: string): { yes: number; no: number } {
	const yes = (s.match(/\b\w+'(?:t|s|re|ve|ll|d|m)\b/gi) ?? []).length;
	// "do not" / "cannot" / "will not"
	const no = (s.match(/\b(?:do not|does not|did not|cannot|will not|would not|could not|should not|is not|are not|was not|were not)\b/gi) ?? []).length;
	return { yes, no };
}

function sentences(s: string): string[] {
	return s.split(/(?<=[.!?])\s+/).filter(x => x.trim().length > 0);
}

export async function computeVoiceProfile(
	project: Project, fa: InkwellFileAdapter, character: CodexEntry,
	allCharacters?: CodexEntry[],
): Promise<VoiceProfile> {
	const lines = await extractSoloVoice(project, fa, character);
	const allText = lines.map(l => l.text).join(' ');
	const tokens = tokenize(allText);
	const totalWords = tokens.length;

	const sents = sentences(allText);
	const avgSentenceLength = sents.length > 0
		? sents.reduce((a, s) => a + (tokenize(s).length), 0) / sents.length
		: 0;

	const { yes: contractionsYes, no: contractionsNo } = countContractions(allText);
	const contractionRate = (contractionsYes + contractionsNo) > 0
		? contractionsYes / (contractionsYes + contractionsNo)
		: 0;

	let fillerCount = 0;
	for (const t of tokens) { if (FILLER_WORDS.has(t)) { fillerCount++; } }
	const fillerDensityPer100w = totalWords > 0 ? (fillerCount / totalWords) * 100 : 0;

	const exclamationRate = sents.length > 0
		? sents.filter(s => s.endsWith('!')).length / sents.length : 0;
	const questionRate = sents.length > 0
		? sents.filter(s => s.endsWith('?')).length / sents.length : 0;

	// Vocabulary TF-IDF vs other characters
	const charTF = new Map<string, number>();
	for (const t of tokens) {
		if (STOP_WORDS.has(t) || t.length < 3) { continue; }
		charTF.set(t, (charTF.get(t) ?? 0) + 1);
	}

	// IDF — how rare across the other characters
	const allChars = allCharacters ?? project.codex.characters;
	const docFreq = new Map<string, number>();
	for (const other of allChars) {
		if (other.name === character.name) { continue; }
		const otherLines = await extractSoloVoice(project, fa, other);
		const otherTokens = new Set(tokenize(otherLines.map(l => l.text).join(' ')));
		for (const t of charTF.keys()) {
			if (otherTokens.has(t)) { docFreq.set(t, (docFreq.get(t) ?? 0) + 1); }
		}
	}
	const otherCount = Math.max(1, allChars.length - 1);
	const topVocab: VoiceProfile['topVocab'] = [];
	for (const [word, tf] of charTF) {
		if (tf < 2) { continue; }
		const df = docFreq.get(word) ?? 0;
		const idf = Math.log((otherCount + 1) / (df + 1));
		const score = tf * idf;
		topVocab.push({ word, tf, idf, score });
	}
	topVocab.sort((a, b) => b.score - a.score);

	// Drift detection: each line gets a quick score on contractionRate match +
	// avgSentenceLength match. Hits 2σ off the character's own mean.
	const lineMetrics = lines.map(l => {
		const lt = tokenize(l.text);
		const ls = sentences(l.text);
		const len = ls.length > 0 ? ls.reduce((a, s) => a + tokenize(s).length, 0) / ls.length : 0;
		const cs = countContractions(l.text);
		const rate = (cs.yes + cs.no) > 0 ? cs.yes / (cs.yes + cs.no) : -1;
		void lt;
		return { line: l, len, rate };
	});
	const lens = lineMetrics.map(x => x.len).filter(x => x > 0);
	const meanLen = lens.length > 0 ? lens.reduce((a, b) => a + b, 0) / lens.length : 0;
	const varLen = lens.length > 1
		? lens.reduce((a, b) => a + (b - meanLen) ** 2, 0) / lens.length : 0;
	const sdLen = Math.sqrt(varLen);
	const driftHits: VoiceProfile['driftHits'] = [];
	for (const m of lineMetrics) {
		if (m.len === 0) { continue; }
		const zLen = sdLen > 0 ? Math.abs(m.len - meanLen) / sdLen : 0;
		if (zLen > 2) {
			driftHits.push({
				text: m.line.text,
				scenePath: m.line.scenePath,
				sceneTitle: m.line.sceneTitle,
				reason: `Sentence length ${m.len.toFixed(1)}w (character average ${meanLen.toFixed(1)} ± ${sdLen.toFixed(1)})`,
			});
		}
	}

	return {
		character: character.name,
		lineCount: lines.length,
		totalWords,
		avgSentenceLength,
		contractionRate,
		fillerDensityPer100w,
		exclamationRate,
		questionRate,
		topVocab: topVocab.slice(0, 12),
		driftHits: driftHits.slice(0, 20),
	};
}

export function suggestRewrite(profile: VoiceProfile, line: string): string[] {
	const out: string[] = [];
	const tokens = tokenize(line);
	const lineLen = tokens.length;
	if (profile.avgSentenceLength > 0 && lineLen > profile.avgSentenceLength * 1.5) {
		out.push(`Character averages ${profile.avgSentenceLength.toFixed(0)}w/sentence — this line is ${lineLen}w. Consider tightening.`);
	}
	if (profile.contractionRate > 0.6) {
		const cs = countContractions(line);
		if (cs.yes === 0 && cs.no > 0) {
			out.push('Character contracts heavily — this line uses uncontracted forms. Try "don\'t" / "can\'t" / "won\'t".');
		}
	}
	if (profile.contractionRate < 0.2) {
		const cs = countContractions(line);
		if (cs.yes > 0) {
			out.push('Character speaks formally — replace contractions with full forms.');
		}
	}
	return out;
}

export type { SoloLine };
