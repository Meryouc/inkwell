/*---------------------------------------------------------------------------------------------
 *  Inkwell — manuscript retrieval (chunked + TF-IDF).
 *
 *  Solves the universal Claude/GPT context-limit complaint: a 150K-word novel
 *  doesn't fit in 200K context once codex, prompts, and output are added.
 *
 *  Approach (all local, no embedding API needed):
 *    1. Chunk the manuscript by scene; each chunk is title + first 800 words.
 *    2. Build a TF-IDF index of all chunks at load time.
 *    3. For each user question, rank chunks by cosine similarity to the
 *       question's TF-IDF vector. Take the top N (default 8) chunks.
 *    4. Return the chunks as Markdown sections, ready to inject into the
 *       chat system prompt.
 *
 *  This is cheap (a 150K-word novel produces ~150 chunks, indexed in <1s) and
 *  effective enough for the typical "what happens between Maren and Edrin in
 *  the Salt House?" question. For deeper questions, the answer still fits in
 *  the chosen heavy-pass provider's context window after retrieval.
 *--------------------------------------------------------------------------------------------*/

import type { Project } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';

export interface Chunk {
	scenePath: string;
	sceneTitle: string;
	chapterTitle: string;
	actTitle: string;
	text: string;
	tf: Map<string, number>;
}

export interface RetrievalIndex {
	chunks: Chunk[];
	idf: Map<string, number>;
	totalChunks: number;
}

const STOP_WORDS = new Set([
	'the', 'a', 'an', 'and', 'or', 'but', 'so', 'for', 'nor', 'yet',
	'of', 'in', 'on', 'at', 'to', 'by', 'with', 'from', 'as', 'is', 'was', 'were',
	'are', 'be', 'been', 'being', 'am', 'have', 'has', 'had', 'do', 'does', 'did',
	'will', 'would', 'should', 'could', 'might', 'may', 'can', 'i', 'you', 'he',
	'she', 'it', 'we', 'they', 'his', 'her', 'their', 'my', 'your', 'our',
	'this', 'that', 'these', 'those', 'there', 'here', 'where', 'when', 'why',
	'how', 'what', 'who', 'which', 'all', 'some', 'any', 'no', 'not', 'than',
	'then', 'one', 'two', 'three', 'said', 'told', 'asked',
]);

function tokenize(s: string): string[] {
	const words = s.toLowerCase().match(/\b[\p{L}'\-]{3,}\b/gu) ?? [];
	return words.filter(w => !STOP_WORDS.has(w));
}

function computeTF(tokens: string[]): Map<string, number> {
	const m = new Map<string, number>();
	for (const t of tokens) { m.set(t, (m.get(t) ?? 0) + 1); }
	return m;
}

function chunkText(body: string, maxWords = 800): string {
	const m = body.match(/\b[\p{L}'\-]+\b/gu) ?? [];
	if (m.length <= maxWords) { return body; }
	// Take first N words by walking source string until we hit the limit
	const re = /\b[\p{L}'\-]+\b/gu;
	let count = 0;
	let lastEnd = body.length;
	let match: RegExpExecArray | null;
	while ((match = re.exec(body))) {
		count++;
		if (count >= maxWords) { lastEnd = match.index + match[0].length; break; }
	}
	return body.slice(0, lastEnd) + '…';
}

export async function buildIndex(project: Project, fa: InkwellFileAdapter): Promise<RetrievalIndex> {
	const chunks: Chunk[] = [];
	const docFreq = new Map<string, number>();
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) {
				try {
					const raw = await fa.readText(sc.path);
					const { body } = parseFrontmatter(raw);
					const clean = body.replace(/<!--¶id:[a-z0-9]+-->/g, '').trim();
					if (!clean) { continue; }
					const text = chunkText(clean);
					const tokens = tokenize(text);
					const tf = computeTF(tokens);
					chunks.push({
						scenePath: sc.path, sceneTitle: sc.title,
						chapterTitle: ch.title, actTitle: act.title,
						text, tf,
					});
					for (const term of tf.keys()) {
						docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
					}
				} catch { /* skip */ }
			}
		}
	}
	const totalChunks = chunks.length;
	const idf = new Map<string, number>();
	for (const [term, df] of docFreq) {
		idf.set(term, Math.log((totalChunks + 1) / (df + 1)) + 1);
	}
	return { chunks, idf, totalChunks };
}

function score(chunk: Chunk, queryTokens: string[], idf: Map<string, number>): number {
	let s = 0;
	for (const t of queryTokens) {
		const tf = chunk.tf.get(t);
		if (!tf) { continue; }
		const i = idf.get(t) ?? 1;
		s += tf * i;
	}
	// Normalize by chunk length to avoid bias toward long chunks
	const len = Array.from(chunk.tf.values()).reduce((a, b) => a + b, 0);
	return s / Math.sqrt(Math.max(1, len));
}

export function retrieveChunks(index: RetrievalIndex, query: string, topN = 8): Chunk[] {
	const qTokens = tokenize(query);
	if (qTokens.length === 0) { return []; }
	const scored = index.chunks.map(c => ({ c, s: score(c, qTokens, index.idf) }));
	scored.sort((a, b) => b.s - a.s);
	return scored.slice(0, topN).filter(x => x.s > 0).map(x => x.c);
}

export function chunksToProse(chunks: Chunk[]): string {
	if (chunks.length === 0) { return ''; }
	const out: string[] = [];
	out.push('Most relevant passages from the manuscript (retrieved by lexical match):');
	for (const c of chunks) {
		out.push(`\n## ${c.actTitle} · ${c.chapterTitle} · ${c.sceneTitle}\n`);
		out.push(c.text);
	}
	return out.join('\n');
}
