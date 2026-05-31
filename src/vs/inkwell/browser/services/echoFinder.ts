/*---------------------------------------------------------------------------------------------
 *  Inkwell — echo finder (Tier 1 #2).
 *
 *  Finds repeated words / short phrases within a configurable window of
 *  paragraphs. ProWritingAid's "Echoes" report is the gold standard; this is
 *  the same idea, local and free.
 *
 *  Stopwords (the, and, of, …) are excluded — repetition of those is grammar.
 *  Default window: 3 paragraphs. Default minimum length: 4 characters.
 *--------------------------------------------------------------------------------------------*/

import type { Project, SceneCard } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';

const STOPWORDS = new Set([
	'the', 'and', 'a', 'an', 'is', 'was', 'were', 'are', 'be', 'been', 'being',
	'have', 'has', 'had', 'do', 'does', 'did',
	'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might', 'must',
	'of', 'in', 'on', 'at', 'to', 'for', 'with', 'by', 'from', 'as', 'into',
	'that', 'this', 'these', 'those', 'it', 'its', 'they', 'them', 'their',
	'he', 'she', 'his', 'her', 'him', 'we', 'us', 'our', 'you', 'your',
	'i', 'me', 'my', 'mine', 'or', 'but', 'if', 'so', 'not', 'no',
	'about', 'over', 'under', 'after', 'before', 'than', 'then', 'when', 'where',
	'said', 'all', 'one', 'two', 'three', 'some', 'any', 'each',
]);

export interface EchoHit {
	word: string;
	count: number;          // total in window
	positions: Array<{ scenePath: string; sceneTitle: string; paragraphIdx: number; preview: string }>;
	authorProtection?: string;
}

export interface EchoOptions {
	windowParagraphs: number;     // how close repetitions count as echoes (default 3)
	minLength: number;            // word minimum character length (default 4)
	minRepetitions: number;       // minimum count to surface (default 3)
}

const DEFAULTS: EchoOptions = { windowParagraphs: 3, minLength: 4, minRepetitions: 3 };

function paragraphs(body: string): string[] {
	return body.replace(/<!--¶id:[a-z0-9]+-->/g, '').split(/\n\n+/).map(p => p.trim()).filter(p => p.length);
}

function wordsOf(text: string): string[] {
	return (text.toLowerCase().match(/\b[\p{L}'\-]+\b/gu) || []);
}

export async function findEchoes(
	project: Project,
	fa: InkwellFileAdapter,
	opts: Partial<EchoOptions> = {},
): Promise<EchoHit[]> {
	const { windowParagraphs, minLength, minRepetitions } = { ...DEFAULTS, ...opts };
	const sceneMemory = new Map<string, SceneCard>();

	// Flatten all scenes' paragraphs, with metadata back-references.
	interface ParaRef { scenePath: string; sceneTitle: string; idx: number; text: string; words: string[] }
	const allParas: ParaRef[] = [];
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) {
				sceneMemory.set(sc.path, sc);
				try {
					const raw = await fa.readText(sc.path);
					const { body } = parseFrontmatter(raw);
					const paras = paragraphs(body);
					for (let i = 0; i < paras.length; i++) {
						allParas.push({
							scenePath: sc.path,
							sceneTitle: sc.title,
							idx: i,
							text: paras[i],
							words: wordsOf(paras[i]),
						});
					}
				} catch { /* skip */ }
			}
		}
	}

	// Sliding window: for each paragraph, look at it + the next (windowParagraphs - 1).
	// Tally word counts; emit one hit per word that appears ≥ minRepetitions times
	// in any single window.
	const flagged = new Map<string, EchoHit>();
	for (let i = 0; i < allParas.length; i++) {
		const windowParas = allParas.slice(i, i + windowParagraphs);
		const counter = new Map<string, ParaRef[]>();
		for (const p of windowParas) {
			for (const w of p.words) {
				if (w.length < minLength || STOPWORDS.has(w)) { continue; }
				const arr = counter.get(w) ?? [];
				arr.push(p);
				counter.set(w, arr);
			}
		}
		for (const [w, refs] of counter) {
			if (refs.length < minRepetitions) { continue; }
			const existing = flagged.get(w + '@' + i);
			if (existing) { continue; }   // dedupe: don't re-flag the same window
			flagged.set(w + '@' + i, {
				word: w,
				count: refs.length,
				positions: refs.map(r => ({
					scenePath: r.scenePath,
					sceneTitle: r.sceneTitle,
					paragraphIdx: r.idx,
					preview: r.text.length > 120 ? r.text.slice(0, 117) + '…' : r.text,
				})),
				authorProtection: echoProtection(w, refs.map(ref => ref.scenePath), sceneMemory),
			});
		}
	}

	// Dedupe across overlapping windows: collapse same-word entries that share scene+para refs
	const deduped = new Map<string, EchoHit>();
	for (const h of flagged.values()) {
		const key = h.word + '|' + h.positions.map(p => p.scenePath + ':' + p.paragraphIdx).sort().join(',');
		if (!deduped.has(key)) { deduped.set(key, h); }
	}

	return [...deduped.values()].sort((a, b) => b.count - a.count);
}

function echoProtection(word: string, scenePaths: string[], sceneMemory: Map<string, SceneCard>): string | undefined {
	const normalizedWord = normalize(word);
	const motifs = new Set<string>();
	const repetitions = new Set<string>();
	for (const scenePath of scenePaths) {
		const scene = sceneMemory.get(scenePath);
		if (!scene) { continue; }
		for (const motif of scene.protectedMotifs ?? []) {
			if (normalize(motif).includes(normalizedWord)) { motifs.add(motif); }
		}
		for (const repetition of scene.intentionalRepetitions ?? []) {
			if (normalize(repetition).includes(normalizedWord)) { repetitions.add(repetition); }
		}
	}
	const notes: string[] = [];
	if (motifs.size) { notes.push(`protected motif: ${[...motifs].join(', ')}`); }
	if (repetitions.size) { notes.push(`intentional repetition: ${[...repetitions].join(', ')}`); }
	return notes.length ? notes.join(' · ') : undefined;
}

function normalize(value: string): string {
	return value.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}
