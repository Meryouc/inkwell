/*---------------------------------------------------------------------------------------------
 *  Inkwell — cross-draft prose-aware diff.
 *
 *  Given two draft snapshots (or live + one snapshot), walk the manuscript
 *  tree of each, pair up scenes by relative path, and produce a paragraph-
 *  level diff for each pair. Paragraphs are matched by `¶id` markers when
 *  available; otherwise by sequence position.
 *
 *  Output is consumed by the DraftDiffPanel — a summary view (counts per
 *  scene) plus a per-scene drill-down showing kept / added / removed /
 *  modified paragraphs.
 *--------------------------------------------------------------------------------------------*/

import type { ManuscriptService } from './manuscriptService.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';

const TRACKED = ['manuscript'];

export interface ParagraphChange {
	kind: 'kept' | 'added' | 'removed' | 'modified';
	paraId?: string;
	oldText?: string;
	newText?: string;
}

export interface SceneDiff {
	relPath: string;
	title: string;
	scenePathA: string | null;       // null when scene exists only in B
	scenePathB: string | null;       // null when scene exists only in A
	wordsA: number;
	wordsB: number;
	wordDelta: number;
	added: number;
	removed: number;
	modified: number;
	kept: number;
	paragraphs: ParagraphChange[];
}

export interface DraftDiff {
	labelA: string;
	labelB: string;
	scenes: SceneDiff[];
	totalAdded: number;
	totalRemoved: number;
	totalModified: number;
	totalWordsA: number;
	totalWordsB: number;
}

const PARA_ID_RE = /<!--¶id:([a-z0-9]+)-->/;

function countWords(s: string): number {
	const m = s.match(/\b[\p{L}'\-]+\b/gu);
	return m ? m.length : 0;
}

function readId(p: string): string | null {
	const m = p.match(PARA_ID_RE);
	return m ? m[1] : null;
}

function normalize(p: string): string {
	return p.replace(/<!--¶id:[a-z0-9]+-->/g, '').replace(/\s+/g, ' ').trim();
}

/** Walk a manuscript directory and return ordered scene .md files (relative path → absolute path). */
async function listScenes(fa: InkwellFileAdapter, root: string): Promise<Array<{ rel: string; abs: string }>> {
	if (!(await fa.isDirectory(root))) { return []; }
	const out: Array<{ rel: string; abs: string }> = [];
	const walk = async (dir: string, rel: string): Promise<void> => {
		for (const entry of await fa.listEntries(dir)) {
			if (entry.startsWith('.')) { continue; }
			const full = fa.join(dir, entry);
			const relSub = rel ? `${rel}/${entry}` : entry;
			if (await fa.isDirectory(full)) { await walk(full, relSub); continue; }
			if (/\.(md|markdown)$/i.test(entry)) { out.push({ rel: relSub, abs: full }); }
		}
	};
	await walk(root, '');
	out.sort((a, b) => a.rel.localeCompare(b.rel));
	return out;
}

function diffParagraphs(bodyA: string, bodyB: string): ParagraphChange[] {
	const parasA = bodyA.split(/\n\n+/).map(p => p.trim()).filter(Boolean);
	const parasB = bodyB.split(/\n\n+/).map(p => p.trim()).filter(Boolean);

	// Build id maps where available
	const idMapA = new Map<string, number>();
	for (let i = 0; i < parasA.length; i++) {
		const id = readId(parasA[i]);
		if (id) { idMapA.set(id, i); }
	}

	const out: ParagraphChange[] = [];
	const consumedA = new Set<number>();

	for (let j = 0; j < parasB.length; j++) {
		const pB = parasB[j];
		const idB = readId(pB);
		if (idB && idMapA.has(idB)) {
			const i = idMapA.get(idB)!;
			consumedA.add(i);
			const a = normalize(parasA[i]);
			const b = normalize(pB);
			if (a === b) {
				out.push({ kind: 'kept', paraId: idB, oldText: parasA[i], newText: pB });
			} else {
				out.push({ kind: 'modified', paraId: idB, oldText: parasA[i], newText: pB });
			}
		} else {
			// Try a fuzzy match: any unconsumed paragraph in A with the same first
			// 8 normalized words counts as the predecessor.
			const firstWordsB = normalize(pB).split(' ').slice(0, 8).join(' ');
			let matchedIdx = -1;
			for (let i = 0; i < parasA.length; i++) {
				if (consumedA.has(i)) { continue; }
				const firstWordsA = normalize(parasA[i]).split(' ').slice(0, 8).join(' ');
				if (firstWordsA && firstWordsA === firstWordsB) { matchedIdx = i; break; }
			}
			if (matchedIdx >= 0) {
				consumedA.add(matchedIdx);
				out.push({ kind: 'modified', oldText: parasA[matchedIdx], newText: pB });
			} else {
				out.push({ kind: 'added', newText: pB });
			}
		}
	}
	// Everything left in A that wasn't matched = removed
	for (let i = 0; i < parasA.length; i++) {
		if (!consumedA.has(i)) {
			out.push({ kind: 'removed', oldText: parasA[i], paraId: readId(parasA[i]) ?? undefined });
		}
	}
	return out;
}

async function readBody(fa: InkwellFileAdapter, path: string): Promise<{ body: string; title: string }> {
	const raw = await fa.readText(path);
	const { frontmatter, body } = parseFrontmatter(raw);
	const title = (frontmatter.title as string) ?? path.split(/[\\/]/).pop() ?? '';
	return { body, title };
}

/**
 * Compute the diff between two roots. Each root must be a directory containing
 * a `manuscript/` subfolder. Pass `live` to compare against the live working
 * tree of the project.
 */
export async function diffDrafts(
	svc: ManuscriptService,
	rootA: string,           // absolute path, or 'live' for project root
	rootB: string,
	labelA: string,
	labelB: string,
): Promise<DraftDiff> {
	const fa = svc.adapter;
	const baseA = rootA === 'live' ? svc.projectRoot : rootA;
	const baseB = rootB === 'live' ? svc.projectRoot : rootB;
	const msA = fa.join(baseA, TRACKED[0]);
	const msB = fa.join(baseB, TRACKED[0]);
	const scenesA = await listScenes(fa, msA);
	const scenesB = await listScenes(fa, msB);

	const byRelA = new Map(scenesA.map(s => [s.rel, s]));
	const byRelB = new Map(scenesB.map(s => [s.rel, s]));
	const allRels = Array.from(new Set([...byRelA.keys(), ...byRelB.keys()])).sort();

	const out: DraftDiff = {
		labelA, labelB, scenes: [],
		totalAdded: 0, totalRemoved: 0, totalModified: 0,
		totalWordsA: 0, totalWordsB: 0,
	};

	for (const rel of allRels) {
		const a = byRelA.get(rel);
		const b = byRelB.get(rel);
		const aData = a ? await readBody(fa, a.abs).catch(() => null) : null;
		const bData = b ? await readBody(fa, b.abs).catch(() => null) : null;
		const bodyA = aData?.body ?? '';
		const bodyB = bData?.body ?? '';
		const title = bData?.title || aData?.title || rel;
		const wordsA = countWords(bodyA);
		const wordsB = countWords(bodyB);

		let paragraphs: ParagraphChange[];
		if (!a) {
			paragraphs = bodyB.split(/\n\n+/).filter(p => p.trim()).map(p => ({ kind: 'added' as const, newText: p }));
		} else if (!b) {
			paragraphs = bodyA.split(/\n\n+/).filter(p => p.trim()).map(p => ({ kind: 'removed' as const, oldText: p }));
		} else {
			paragraphs = diffParagraphs(bodyA, bodyB);
		}

		const added = paragraphs.filter(p => p.kind === 'added').length;
		const removed = paragraphs.filter(p => p.kind === 'removed').length;
		const modified = paragraphs.filter(p => p.kind === 'modified').length;
		const kept = paragraphs.filter(p => p.kind === 'kept').length;

		out.scenes.push({
			relPath: rel, title,
			scenePathA: a?.abs ?? null, scenePathB: b?.abs ?? null,
			wordsA, wordsB, wordDelta: wordsB - wordsA,
			added, removed, modified, kept, paragraphs,
		});
		out.totalAdded += added;
		out.totalRemoved += removed;
		out.totalModified += modified;
		out.totalWordsA += wordsA;
		out.totalWordsB += wordsB;
	}

	return out;
}
