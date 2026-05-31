/*---------------------------------------------------------------------------------------------
 *  Inkwell — JS-only manuscript diagnostics.
 *
 *  Pure functions, no external deps. Used by ReviewView to compute real
 *  numbers from the loaded project.
 *
 *  This is the v0.4 layer per the GPT-revised plan: regex + simple heuristics,
 *  no Python/spaCy/sentence-transformers. Those land in v1.x.
 *--------------------------------------------------------------------------------------------*/

import type { Project, SceneCard } from '../state/projectTypes.js';
import { getDefaultFileAdapter } from './fileAdapter.js';

// Stripped of frontmatter + markdown markers.
function plainText(raw: string): string {
	const idx = raw.startsWith('---') ? raw.indexOf('\n---', 3) : -1;
	const body = idx >= 0 ? raw.substring(idx + 4) : raw;
	return body
		.replace(/```[\s\S]*?```/g, '')      // fenced code
		.replace(/`[^`]*`/g, '')             // inline code
		.replace(/^#{1,6}\s+/gm, '')         // headers
		.replace(/^>\s+/gm, '')              // blockquotes
		.replace(/\*\*([^*]+)\*\*/g, '$1')   // bold
		.replace(/\*([^*]+)\*/g, '$1')       // italic
		.replace(/_([^_]+)_/g, '$1');        // emphasis
}

export function countWords(text: string): number {
	const m = text.match(/\b[\p{L}'\-]+\b/gu);
	return m ? m.length : 0;
}

export function splitSentences(text: string): string[] {
	return text
		.split(/(?<=[.!?])(?:\s+|$)/)
		.map(s => s.trim())
		.filter(s => s.length > 0);
}

export interface SceneMetrics {
	path: string;
	title: string;
	pov?: string;
	location?: string;
	wordCount: number;
	sentenceCount: number;
	paragraphCount: number;
	avgSentenceLength: number;
	sentenceLengthStdDev: number;
	longestSentence: number;
	dialogueWords: number;
	dialogueRatio: number;          // 0..1
	adverbCount: number;            // -ly words
	adverbDensityPer1k: number;
	passiveHints: number;
	filterWordCount: number;        // saw, felt, noticed, realized, wondered, …
	fillerWordCount: number;        // just, really, very, …
	cargoSentences: number;         // > 30 words with multi-clauses
	readingTimeMinutes: number;
	fleschReadingEase: number;      // higher = easier (60-70 = plain English)
}

const FILTER_WORDS = ['saw', 'felt', 'heard', 'noticed', 'realized', 'wondered', 'thought', 'watched', 'looked', 'seemed'];
const FILLER_WORDS = ['just', 'really', 'very', 'quite', 'rather', 'somewhat', 'actually', 'basically', 'literally', 'simply', 'merely', 'started to', 'began to', 'seemed to'];
const PASSIVE_RE = /\b(was|were|been|being|is|are|be)\s+\w+ed\b/gi;
const VOWEL_RUN_RE = /[aeiouy]+/gi;

function syllables(word: string): number {
	const w = word.toLowerCase();
	if (w.length <= 3) return 1;
	const trimmed = w.replace(/e\b/, '').replace(/[^aeiouy]+e\b/, '');
	const matches = trimmed.match(VOWEL_RUN_RE);
	return Math.max(1, matches ? matches.length : 1);
}

export function computeSceneMetrics(scene: SceneCard, rawBody: string): SceneMetrics {
	const text = plainText(rawBody);
	const sentences = splitSentences(text);
	const sentenceLengths = sentences.map(s => countWords(s));
	const words = sentenceLengths.reduce((a, b) => a + b, 0);
	const avg = sentenceLengths.length ? words / sentenceLengths.length : 0;
	const variance = sentenceLengths.length
		? sentenceLengths.reduce((acc, n) => acc + (n - avg) ** 2, 0) / sentenceLengths.length
		: 0;

	const dialogueMatches = text.match(/[""][^""\n]+[""]/g) || text.match(/"[^"\n]+"/g) || [];
	const dialogueWords = countWords(dialogueMatches.join(' '));

	const adverbs = (text.match(/\b\w+ly\b/gi) || []).length;
	const passiveHints = (text.match(PASSIVE_RE) || []).length;

	const lower = text.toLowerCase();
	let filterCount = 0;
	for (const w of FILTER_WORDS) {
		const re = new RegExp(`\\b${w}\\b`, 'g');
		filterCount += (lower.match(re) || []).length;
	}
	let fillerCount = 0;
	for (const w of FILLER_WORDS) {
		const re = new RegExp(`\\b${w.replace(/ /g, '\\s+')}\\b`, 'g');
		fillerCount += (lower.match(re) || []).length;
	}

	const cargoSentences = sentences.filter(s => countWords(s) > 30 && (s.match(/,|;|—/g) || []).length >= 2).length;

	// Flesch reading ease
	const wordsForSyllables = text.match(/\b[\p{L}'\-]+\b/gu) || [];
	const syllableTotal = wordsForSyllables.reduce((acc, w) => acc + syllables(w), 0);
	const flesch = sentences.length && words
		? 206.835 - 1.015 * (words / sentences.length) - 84.6 * (syllableTotal / words)
		: 0;

	const paragraphs = text.split(/\r?\n\r?\n/).filter(p => p.trim().length > 0).length;

	return {
		path: scene.path,
		title: scene.title,
		pov: scene.pov,
		location: scene.location,
		wordCount: words,
		sentenceCount: sentences.length,
		paragraphCount: paragraphs,
		avgSentenceLength: avg,
		sentenceLengthStdDev: Math.sqrt(variance),
		longestSentence: sentenceLengths.length ? Math.max(...sentenceLengths) : 0,
		dialogueWords,
		dialogueRatio: words ? dialogueWords / words : 0,
		adverbCount: adverbs,
		adverbDensityPer1k: words ? (adverbs / words) * 1000 : 0,
		passiveHints,
		filterWordCount: filterCount,
		fillerWordCount: fillerCount,
		cargoSentences,
		readingTimeMinutes: words / 250,
		fleschReadingEase: Math.max(0, Math.min(100, flesch)),
	};
}

export interface ProjectMetrics {
	scenes: SceneMetrics[];
	totalWords: number;
	totalSentences: number;
	dialogueRatio: number;
	avgSentenceLength: number;
	avgFlesch: number;
	povShare: { name: string; pct: number; wordCount: number }[];
	pacingPerScene: { title: string; words: number }[];
}

export async function computeProjectMetrics(project: Project): Promise<ProjectMetrics> {
	const fa = getDefaultFileAdapter();
	const allScenes: SceneCard[] = project.manuscript.flatMap((a: Project['manuscript'][number]) =>
		a.chapters.flatMap((c: Project['manuscript'][number]['chapters'][number]) => c.scenes));
	const scenes: SceneMetrics[] = [];
	for (const s of allScenes) {
		try {
			const raw = await fa.readText(s.path);
			scenes.push(computeSceneMetrics(s, raw));
		} catch {
			// scene unreadable — skip
		}
	}

	const totalWords = scenes.reduce((a, s) => a + s.wordCount, 0);
	const totalSentences = scenes.reduce((a, s) => a + s.sentenceCount, 0);
	const totalDialogue = scenes.reduce((a, s) => a + s.dialogueWords, 0);

	const povMap = new Map<string, number>();
	for (const s of scenes) {
		if (!s.pov) continue;
		povMap.set(s.pov, (povMap.get(s.pov) || 0) + s.wordCount);
	}
	const povShare = [...povMap.entries()]
		.map(([name, wordCount]) => ({ name, wordCount, pct: totalWords ? (wordCount / totalWords) * 100 : 0 }))
		.sort((a, b) => b.pct - a.pct);

	return {
		scenes,
		totalWords,
		totalSentences,
		dialogueRatio: totalWords ? totalDialogue / totalWords : 0,
		avgSentenceLength: totalSentences ? totalWords / totalSentences : 0,
		avgFlesch: scenes.length ? scenes.reduce((a, s) => a + s.fleschReadingEase, 0) / scenes.length : 0,
		povShare,
		pacingPerScene: scenes.map(s => ({ title: s.title, words: s.wordCount })),
	};
}
