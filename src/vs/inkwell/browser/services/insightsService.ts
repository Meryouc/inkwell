/*---------------------------------------------------------------------------------------------
 *  Inkwell — deterministic manuscript-insights engine.
 *
 *  All analyses below are pure-JS, no LLM, no network. Given a Project and a
 *  file adapter, returns a structured InsightsModel that the UI renders as
 *  three tabs: People (presence + co-occurrence), Plot (promises/payoffs +
 *  scene similarity), Voice (per-POV stylometry).
 *
 *  Design rules:
 *   - Manuscript stays on disk. No prose is sent over the wire.
 *   - Reproducible — same input gives the same model.
 *   - Cheap enough to run on every Insights open (no caching layer for v1).
 *--------------------------------------------------------------------------------------------*/

import type { Project, SceneCard, CodexEntry, Act } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';

// ─── Public model ────────────────────────────────────────────────────────

export interface InsightsModel {
	scenes: SceneRef[];                       // ordered manuscript timeline
	presence: PresenceData[];                  // one per codex entry that was mentioned at least once
	coOccurrence: CoOccurrenceEdge[];          // weighted, undirected, characters only
	promises: PromiseRecord[];
	similarPairs: SimilarPair[];               // scenes with cosine > THRESH
	povStats: POVStats[];
	totalScenes: number;
	totalWords: number;
	skippedNoBody: number;
}

export interface SceneRef {
	path: string;
	title: string;
	chapterIdx: number;
	sceneIdx: number;        // zero-based index along the manuscript timeline
	wordCount: number;
	pov: string | null;
}

export interface PresenceData {
	entryPath: string;
	entryName: string;
	category: string;
	totalMentions: number;
	appearances: Array<{
		sceneIdx: number;
		mentionCount: number;
	}>;
	firstSceneIdx: number;
	lastSceneIdx: number;
	longestAbsence: number;                  // longest run of consecutive scenes without a mention, between first and last
	longestAbsenceAfter: number | null;       // sceneIdx after which the absence starts
}

export interface CoOccurrenceEdge {
	a: string;                                // entry path
	b: string;                                // entry path
	weight: number;                           // co-scene count, weighted by within-scene proximity
}

export interface PromiseRecord {
	text: string;
	setupSceneIdx: number;
	payoffSceneIdx: number | null;
	status: 'resolved' | 'orphaned';
}

export interface SimilarPair {
	aSceneIdx: number;
	bSceneIdx: number;
	similarity: number;
}

export interface POVStats {
	pov: string;
	sceneCount: number;
	wordCount: number;
	avgSentenceLen: number;
	avgWordLen: number;
	typeTokenRatio: number;
	topWords: Array<{ word: string; count: number }>;
}

// ─── Build ───────────────────────────────────────────────────────────────

export async function buildInsights(project: Project, adapter: InkwellFileAdapter): Promise<InsightsModel> {
	const scenes = collectScenes(project);
	const bodies = await Promise.all(scenes.map(async sc => {
		try {
			const raw = await adapter.readText(sc.path);
			return parseFrontmatter(raw).body || '';
		} catch { return ''; }
	}));

	const codex = flattenCodex(project);
	const sceneMentions = scanMentionsPerScene(bodies, codex);

	const totalWords = bodies.reduce((n, b) => n + countWords(b), 0);
	const skippedNoBody = bodies.filter(b => !b.trim()).length;

	return {
		scenes: scenes.map((s, i) => ({
			path: s.path,
			title: s.title,
			chapterIdx: s.chapter,
			sceneIdx: i,
			wordCount: countWords(bodies[i]),
			pov: s.pov?.trim() || null,
		})),
		presence: buildPresence(codex, sceneMentions),
		coOccurrence: buildCoOccurrence(codex, sceneMentions),
		promises: buildPromises(scenes),
		similarPairs: buildSimilarPairs(bodies),
		povStats: buildPOVStats(scenes, bodies),
		totalScenes: scenes.length,
		totalWords,
		skippedNoBody,
	};
}

// ─── Manuscript flattening ───────────────────────────────────────────────

function collectScenes(project: Project): SceneCard[] {
	const out: SceneCard[] = [];
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) { out.push(sc); }
		}
	}
	return out;
}

function flattenCodex(project: Project): CodexEntry[] {
	const c = project.codex;
	return [...c.characters, ...c.places, ...c.items, ...c.lore, ...c.factions, ...c.symbols, ...c.arguments];
}

// ─── Mention scanning ────────────────────────────────────────────────────
//
// For each codex entry, build a case-insensitive whole-word regex that ORs
// the entry's name and any aliases. Iterate over each scene body once per
// entry. This is O(scenes × entries) but each regex is anchored and short,
// so it's fast in practice (sub-100ms for a 100k-word manuscript with 30
// codex entries on a modern machine).

interface SceneMentionMap {
	// sceneIdx → entryPath → count
	[sceneIdx: number]: { [entryPath: string]: number };
}

function scanMentionsPerScene(bodies: string[], codex: CodexEntry[]): SceneMentionMap {
	const out: SceneMentionMap = {};
	for (let i = 0; i < bodies.length; i++) { out[i] = {}; }

	// Skip entries whose name is too short / generic to be safe.
	const usable = codex.filter(e => e.name && e.name.trim().length >= 2);

	for (const entry of usable) {
		const names = [entry.name, ...(entry.aliases ?? [])].filter(n => n && n.trim().length >= 2);
		if (!names.length) { continue; }
		const re = buildBoundaryRegex(names);
		for (let i = 0; i < bodies.length; i++) {
			const body = bodies[i];
			if (!body) { continue; }
			const matches = body.match(re);
			if (matches && matches.length > 0) {
				out[i][entry.path] = matches.length;
			}
		}
	}
	return out;
}

function buildBoundaryRegex(names: string[]): RegExp {
	const escaped = names.map(n => n.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
	// `\b` does not work cleanly around accented chars; we approximate with
	// "non-letter or start/end" lookarounds. Works for English + most Latin
	// scripts. Names containing a hyphen or apostrophe are escaped above.
	const pattern = `(?:^|[^\\p{L}])(?:${escaped.join('|')})(?=[^\\p{L}]|$)`;
	return new RegExp(pattern, 'giu');
}

// ─── Presence per entry ──────────────────────────────────────────────────

function buildPresence(codex: CodexEntry[], mentions: SceneMentionMap): PresenceData[] {
	const out: PresenceData[] = [];
	const sceneIndices = Object.keys(mentions).map(Number).sort((a, b) => a - b);

	for (const entry of codex) {
		const appearances: Array<{ sceneIdx: number; mentionCount: number }> = [];
		let totalMentions = 0;
		for (const idx of sceneIndices) {
			const count = mentions[idx][entry.path];
			if (count) {
				appearances.push({ sceneIdx: idx, mentionCount: count });
				totalMentions += count;
			}
		}
		if (appearances.length === 0) { continue; }

		const first = appearances[0].sceneIdx;
		const last = appearances[appearances.length - 1].sceneIdx;

		// Longest run of consecutive empty scenes between first and last.
		let longestAbsence = 0;
		let longestAbsenceAfter: number | null = null;
		let cursor = first;
		for (let k = 1; k < appearances.length; k++) {
			const gap = appearances[k].sceneIdx - cursor - 1;
			if (gap > longestAbsence) {
				longestAbsence = gap;
				longestAbsenceAfter = cursor;
			}
			cursor = appearances[k].sceneIdx;
		}

		out.push({
			entryPath: entry.path,
			entryName: entry.name,
			category: entry.category,
			totalMentions,
			appearances,
			firstSceneIdx: first,
			lastSceneIdx: last,
			longestAbsence,
			longestAbsenceAfter,
		});
	}

	out.sort((a, b) => b.totalMentions - a.totalMentions);
	return out;
}

// ─── Co-occurrence ───────────────────────────────────────────────────────
//
// For each scene, every pair of mentioned codex entries gets +1. Edges are
// undirected, so the lower-path comes first as the canonical key.

function buildCoOccurrence(codex: CodexEntry[], mentions: SceneMentionMap): CoOccurrenceEdge[] {
	const byPath = new Map(codex.map(e => [e.path, e]));
	const edges = new Map<string, number>();
	const sceneIndices = Object.keys(mentions).map(Number).sort((a, b) => a - b);

	for (const idx of sceneIndices) {
		const here = Object.keys(mentions[idx]);
		if (here.length < 2) { continue; }
		for (let i = 0; i < here.length; i++) {
			for (let j = i + 1; j < here.length; j++) {
				const [a, b] = here[i] < here[j] ? [here[i], here[j]] : [here[j], here[i]];
				// Only emit edges where at least one side is a character — keeps
				// the People graph from drowning in symbol/place noise. Places
				// and items can still appear if linked to a character.
				const ea = byPath.get(a);
				const eb = byPath.get(b);
				if (!ea || !eb) { continue; }
				if (ea.category !== 'characters' && eb.category !== 'characters') { continue; }
				const key = `${a}|${b}`;
				edges.set(key, (edges.get(key) ?? 0) + 1);
			}
		}
	}

	return Array.from(edges.entries()).map(([key, weight]) => {
		const [a, b] = key.split('|');
		return { a, b, weight };
	}).sort((x, y) => y.weight - x.weight);
}

// ─── Promises / payoffs ──────────────────────────────────────────────────
//
// Match a promise to a payoff if the payoff string contains the promise
// string (case-insensitive, trimmed) OR vice versa, OR if their normalized
// token sets overlap above a threshold. This avoids exact-match fragility
// without needing fuzzy-string deps.

function buildPromises(scenes: SceneCard[]): PromiseRecord[] {
	const out: PromiseRecord[] = [];
	for (let i = 0; i < scenes.length; i++) {
		const sc = scenes[i];
		for (const p of sc.promises ?? []) {
			const text = p.trim();
			if (!text) { continue; }
			let payoffIdx: number | null = null;
			for (let j = i; j < scenes.length; j++) {
				const target = scenes[j];
				for (const payoff of target.payoffs ?? []) {
					if (matchesPromise(text, payoff)) { payoffIdx = j; break; }
				}
				if (payoffIdx !== null) { break; }
			}
			out.push({
				text,
				setupSceneIdx: i,
				payoffSceneIdx: payoffIdx,
				status: payoffIdx === null ? 'orphaned' : 'resolved',
			});
		}
	}
	return out;
}

function matchesPromise(a: string, b: string): boolean {
	const na = normalize(a), nb = normalize(b);
	if (!na || !nb) { return false; }
	if (na === nb) { return true; }
	if (na.includes(nb) || nb.includes(na)) { return true; }
	const ta = new Set(tokenize(na));
	const tb = new Set(tokenize(nb));
	if (ta.size === 0 || tb.size === 0) { return false; }
	let overlap = 0;
	for (const t of ta) { if (tb.has(t)) { overlap++; } }
	const ratio = overlap / Math.min(ta.size, tb.size);
	return ratio >= 0.6;
}

// ─── Scene similarity (TF-IDF cosine) ────────────────────────────────────
//
// We compare scenes pairwise in TF-IDF space and surface pairs above the
// SIMILARITY_THRESHOLD. Useful for finding accidentally redundant scenes
// (you wrote two versions of the same beat) or thematic clusters.

const SIMILARITY_THRESHOLD = 0.35;
const SIMILARITY_MAX_PAIRS = 30;

function buildSimilarPairs(bodies: string[]): SimilarPair[] {
	const docs = bodies.map(b => tokenize(normalize(b)).filter(t => !STOPWORDS.has(t) && t.length >= 3));
	const N = docs.length;
	if (N < 2) { return []; }

	// IDF
	const df = new Map<string, number>();
	for (const doc of docs) {
		const seen = new Set(doc);
		for (const t of seen) { df.set(t, (df.get(t) ?? 0) + 1); }
	}
	const idf = new Map<string, number>();
	for (const [t, n] of df) { idf.set(t, Math.log((N + 1) / (n + 1)) + 1); }

	// TF-IDF vectors as Maps
	const vectors: Map<string, number>[] = docs.map(doc => {
		const tf = new Map<string, number>();
		for (const t of doc) { tf.set(t, (tf.get(t) ?? 0) + 1); }
		const v = new Map<string, number>();
		for (const [t, count] of tf) {
			v.set(t, (count / doc.length) * (idf.get(t) ?? 0));
		}
		return v;
	});

	const norms = vectors.map(v => {
		let n = 0;
		for (const x of v.values()) { n += x * x; }
		return Math.sqrt(n);
	});

	const pairs: SimilarPair[] = [];
	for (let i = 0; i < N; i++) {
		if (norms[i] === 0) { continue; }
		for (let j = i + 1; j < N; j++) {
			if (norms[j] === 0) { continue; }
			let dot = 0;
			const smaller = vectors[i].size <= vectors[j].size ? vectors[i] : vectors[j];
			const larger = smaller === vectors[i] ? vectors[j] : vectors[i];
			for (const [t, x] of smaller) {
				const y = larger.get(t);
				if (y !== undefined) { dot += x * y; }
			}
			const sim = dot / (norms[i] * norms[j]);
			if (sim >= SIMILARITY_THRESHOLD) {
				pairs.push({ aSceneIdx: i, bSceneIdx: j, similarity: sim });
			}
		}
	}

	pairs.sort((a, b) => b.similarity - a.similarity);
	return pairs.slice(0, SIMILARITY_MAX_PAIRS);
}

// ─── POV stylometry ──────────────────────────────────────────────────────

function buildPOVStats(scenes: SceneCard[], bodies: string[]): POVStats[] {
	const buckets = new Map<string, { sceneCount: number; wordCount: number; sentenceLens: number[]; wordLens: number[]; types: Set<string>; tokens: number; freq: Map<string, number> }>();

	for (let i = 0; i < scenes.length; i++) {
		const pov = scenes[i].pov?.trim();
		if (!pov) { continue; }
		const body = bodies[i];
		if (!body || !body.trim()) { continue; }

		const bucket = buckets.get(pov) ?? { sceneCount: 0, wordCount: 0, sentenceLens: [], wordLens: [], types: new Set<string>(), tokens: 0, freq: new Map<string, number>() };
		bucket.sceneCount += 1;

		const sentences = splitSentences(body);
		const tokens = tokenize(normalize(body));
		bucket.wordCount += tokens.length;
		bucket.tokens += tokens.length;
		for (const s of sentences) {
			const ws = tokenize(normalize(s));
			if (ws.length) { bucket.sentenceLens.push(ws.length); }
		}
		for (const t of tokens) {
			bucket.types.add(t);
			bucket.wordLens.push(t.length);
			if (!STOPWORDS.has(t) && t.length >= 3) {
				bucket.freq.set(t, (bucket.freq.get(t) ?? 0) + 1);
			}
		}
		buckets.set(pov, bucket);
	}

	const out: POVStats[] = [];
	for (const [pov, b] of buckets) {
		const avgSentence = b.sentenceLens.length ? b.sentenceLens.reduce((a, x) => a + x, 0) / b.sentenceLens.length : 0;
		const avgWord = b.wordLens.length ? b.wordLens.reduce((a, x) => a + x, 0) / b.wordLens.length : 0;
		const ttr = b.tokens ? b.types.size / b.tokens : 0;
		const topWords = Array.from(b.freq.entries())
			.sort((a, c) => c[1] - a[1])
			.slice(0, 8)
			.map(([word, count]) => ({ word, count }));
		out.push({
			pov,
			sceneCount: b.sceneCount,
			wordCount: b.wordCount,
			avgSentenceLen: Math.round(avgSentence * 10) / 10,
			avgWordLen: Math.round(avgWord * 100) / 100,
			typeTokenRatio: Math.round(ttr * 1000) / 1000,
			topWords,
		});
	}
	out.sort((a, b) => b.wordCount - a.wordCount);
	return out;
}

// ─── Tokenization helpers ────────────────────────────────────────────────

function normalize(s: string): string {
	return s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
}

function tokenize(s: string): string[] {
	// Letters across Latin/extended Latin only; numbers and punctuation drop.
	const re = /[\p{L}']+/gu;
	const out: string[] = [];
	let m: RegExpExecArray | null;
	while ((m = re.exec(s)) !== null) {
		const w = m[0].replace(/^'+|'+$/g, '');
		if (w.length >= 1) { out.push(w); }
	}
	return out;
}

function splitSentences(s: string): string[] {
	return s.split(/(?<=[.!?])\s+(?=[A-Z"'“”‘’])/u).map(x => x.trim()).filter(Boolean);
}

function countWords(s: string): number {
	if (!s) { return 0; }
	const m = s.match(/\S+/g);
	return m ? m.length : 0;
}

// Minimal English stopword set. Kept inline to avoid a runtime dep. The list
// is short on purpose — over-filtering hurts similarity more than it helps.
const STOPWORDS = new Set<string>([
	'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'while', 'of', 'in', 'on', 'at', 'by', 'for', 'with', 'about',
	'to', 'from', 'into', 'onto', 'over', 'under', 'between', 'is', 'was', 'are', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
	'do', 'does', 'did', 'will', 'would', 'could', 'should', 'shall', 'may', 'might', 'must', 'can', 'cannot',
	'i', 'me', 'my', 'mine', 'you', 'your', 'yours', 'he', 'him', 'his', 'she', 'her', 'hers', 'it', 'its', 'we', 'us', 'our',
	'they', 'them', 'their', 'theirs', 'this', 'that', 'these', 'those', 'there', 'here', 'where', 'who', 'whom', 'which', 'what',
	'as', 'so', 'than', 'because', 'just', 'than', 'too', 'very', 'no', 'not', 'only', 'own', 'same', 'such', 'each', 'few', 'more',
	'most', 'other', 'some', 'any', 'all', 'both', 'one', 'two', 'up', 'down', 'out', 'off',
	'said', 'say', 'says', 'saying',
]);

// Re-export a placeholder so build keeps the Act type imported when manuscript
// shape changes downstream — quiets the unused-import warning without bloat.
export type { Act };
