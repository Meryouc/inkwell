/*---------------------------------------------------------------------------------------------
 *  Inkwell — paragraph time machine (M11).
 *
 *  For a given paragraph in the live scene, find the corresponding paragraph
 *  in every prior snapshot. Matching priority:
 *
 *    1. <!--¶id:xxxx--> tags (cheap; exact across versions if both have IDs)
 *    2. Bag-of-words cosine similarity (≥ 0.6) when no ID match
 *
 *  All snapshots live under <project>/.inkwell/snapshots/<name>/.
 *--------------------------------------------------------------------------------------------*/

import type { ManuscriptService } from './manuscriptService.js';
import { parseFrontmatter } from './frontmatter.js';
import { takeSnapshot } from './snapshotService.js';

export interface ParagraphVersion {
	snapshotName: string;
	createdAt: string;
	text: string;
	similarity: number;            // 1.0 for ID match, else cosine
	matchKind: 'id' | 'cosine';
}

const STOPWORDS = new Set([
	'the', 'a', 'an', 'and', 'or', 'but', 'of', 'to', 'in', 'on', 'at', 'for', 'with',
	'is', 'was', 'were', 'are', 'be', 'been', 'being', 'as', 'by', 'that', 'this',
	'it', 'its', 'his', 'her', 'their', 'they', 'he', 'she', 'we', 'i', 'you',
	'not', 'no', 'so', 'if', 'then', 'than', 'do', 'did', 'have', 'has', 'had',
	'from', 'into', 'over', 'under', 'about', 'out', 'up', 'down', 'will', 'would',
	'shall', 'should', 'can', 'could', 'may', 'might', 'must', 'just',
]);

function tokenize(text: string): string[] {
	return (text.toLowerCase().match(/\b[\p{L}'\-]+\b/gu) || [])
		.filter(w => w.length > 2 && !STOPWORDS.has(w));
}

function bag(text: string): Map<string, number> {
	const m = new Map<string, number>();
	for (const t of tokenize(text)) { m.set(t, (m.get(t) ?? 0) + 1); }
	return m;
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
	let dot = 0, na = 0, nb = 0;
	for (const [, v] of a) { na += v * v; }
	for (const [, v] of b) { nb += v * v; }
	for (const [k, v] of a) {
		const w = b.get(k);
		if (w) { dot += v * w; }
	}
	if (na === 0 || nb === 0) { return 0; }
	return dot / Math.sqrt(na * nb);
}

export function paragraphIdOf(text: string): string | undefined {
	const m = text.match(/<!--¶id:([a-z0-9]+)-->/);
	return m?.[1];
}

export function stripIdFromText(text: string): string {
	return text.replace(/\s*<!--¶id:[a-z0-9]+-->\s*$/m, '').trim();
}

function splitParagraphs(body: string): string[] {
	return body.split(/\n\n+/).map(p => p.trim()).filter(p => p.length);
}

export async function findParagraphHistory(
	service: ManuscriptService,
	scenePath: string,
	paragraphText: string,
): Promise<ParagraphVersion[]> {
	const fa = service.adapter;
	const root = service.projectRoot;
	const targetId = paragraphIdOf(paragraphText);
	const targetText = stripIdFromText(paragraphText);
	const targetBag = bag(targetText);

	// Index of snapshots: .inkwell/snapshots/<name>/
	const snapsDir = fa.join(root, '.inkwell', 'snapshots');
	if (!(await fa.isDirectory(snapsDir))) { return []; }
	const snapshots = await fa.listEntries(snapsDir);

	// The relative path of the scene under the project root.
	const rel = scenePath.startsWith(root) ? scenePath.slice(root.length + 1) : scenePath;

	const out: ParagraphVersion[] = [];

	for (const snap of snapshots) {
		const candidatePath = fa.join(snapsDir, snap, rel.replace(/\\/g, '/'));
		const altPath = fa.join(snapsDir, snap, rel);
		const stat = await fa.stat(candidatePath).catch(() => null) ?? await fa.stat(altPath).catch(() => null);
		const pathToUse = stat ? (await fa.exists(candidatePath) ? candidatePath : altPath) : null;
		if (!pathToUse) { continue; }
		try {
			const raw = await fa.readText(pathToUse);
			const { body } = parseFrontmatter(raw);
			const paras = splitParagraphs(body);
			let best: { text: string; similarity: number; kind: 'id' | 'cosine' } | null = null;
			for (const p of paras) {
				const id = paragraphIdOf(p);
				if (targetId && id === targetId) { best = { text: stripIdFromText(p), similarity: 1, kind: 'id' }; break; }
				const sim = cosine(targetBag, bag(stripIdFromText(p)));
				if (sim >= 0.6 && (!best || sim > best.similarity)) { best = { text: stripIdFromText(p), similarity: sim, kind: 'cosine' }; }
			}
			if (!best) { continue; }
			// Pull createdAt from the snapshot index if available
			let createdAt = '';
			try {
				const indexRaw = await fa.readText(fa.join(root, '.inkwell', 'snapshots.json'));
				const idx = JSON.parse(indexRaw) as { snapshots: Array<{ name: string; createdAt: string }> };
				createdAt = idx.snapshots.find(s => s.name === snap)?.createdAt ?? '';
			} catch { /* skip */ }
			out.push({ snapshotName: snap, createdAt, text: best.text, similarity: best.similarity, matchKind: best.kind });
		} catch { /* skip */ }
	}

	return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Replace a paragraph in a scene with a chosen historical version. */
export async function restoreParagraph(
	service: ManuscriptService,
	scenePath: string,
	originalParagraph: string,
	replacement: string,
): Promise<void> {
	const fa = service.adapter;
	const raw = await fa.readText(scenePath);
	const { frontmatter, body } = parseFrontmatter(raw);
	const targetText = stripIdFromText(originalParagraph);
	const targetBag = bag(targetText);
	const paras = splitParagraphs(body);
	let bestIdx = -1;
	let bestSim = 0;
	for (let i = 0; i < paras.length; i++) {
		const id = paragraphIdOf(paras[i]);
		if (paragraphIdOf(originalParagraph) && id === paragraphIdOf(originalParagraph)) { bestIdx = i; bestSim = 1; break; }
		const sim = cosine(targetBag, bag(stripIdFromText(paras[i])));
		if (sim > bestSim) { bestSim = sim; bestIdx = i; }
	}
	if (bestIdx < 0) { throw new Error('Original paragraph not found in scene'); }
	const preservedId = paragraphIdOf(paras[bestIdx]);
	paras[bestIdx] = preservedId ? `${replacement.trim()} <!--¶id:${preservedId}-->` : replacement.trim();
	const newBody = paras.join('\n\n');
	const { serializeFrontmatter } = await import('./frontmatter.js');
	await takeSnapshot(service, `before-paragraph-restore-${Date.now()}`);
	await fa.writeText(scenePath, serializeFrontmatter(frontmatter, '\n' + newBody));
}
