/*---------------------------------------------------------------------------------------------
 *  Inkwell — lost-work recovery (M12).
 *
 *  When a save shrinks the scene by >500 words versus its previous saved
 *  state, we copy the OLD body into .inkwell/recover/<timestamp>-<basename>.md
 *  with a small JSON sidecar. The Plan view's "Recovery" panel surfaces these
 *  for 24 hours so the writer can paste them back if it was a mistake.
 *--------------------------------------------------------------------------------------------*/

import type { InkwellFileAdapter } from './fileAdapter.js';

const THRESHOLD_WORDS = 500;
const TTL_MS = 24 * 60 * 60 * 1000;

interface Sidecar {
	scenePath: string;
	deletedAt: string;
	beforeWords: number;
	afterWords: number;
	reason?: 'large-deletion' | 'save-conflict';
}

function countWords(s: string): number {
	return (s.match(/\b[\p{L}'\-]+\b/gu) || []).length;
}

export async function maybeStashDeletion(
	fa: InkwellFileAdapter,
	projectRoot: string,
	scenePath: string,
	beforeBody: string,
	afterBody: string,
): Promise<void> {
	const b = countWords(beforeBody);
	const a = countWords(afterBody);
	if (b - a < THRESHOLD_WORDS) { return; }
	await writeRecovery(fa, projectRoot, scenePath, beforeBody, b, a, 'large-deletion');
}

export async function stashSaveConflict(
	fa: InkwellFileAdapter,
	projectRoot: string,
	scenePath: string,
	localBody: string,
	diskBody: string,
): Promise<void> {
	await writeRecovery(fa, projectRoot, scenePath, localBody, countWords(localBody), countWords(diskBody), 'save-conflict');
}

async function writeRecovery(
	fa: InkwellFileAdapter,
	projectRoot: string,
	scenePath: string,
	body: string,
	beforeWords: number,
	afterWords: number,
	reason: Sidecar['reason'],
): Promise<void> {
	const dir = fa.join(projectRoot, '.inkwell', 'recover');
	await fa.mkdir(dir);
	const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
	const base = fa.basename(scenePath).replace(/\.[^.]+$/, '');
	const target = fa.join(dir, `${stamp}__${base}.md`);
	const sidecar = fa.join(dir, `${stamp}__${base}.json`);
	await fa.writeText(target, body);
	const meta: Sidecar = { scenePath, deletedAt: new Date().toISOString(), beforeWords, afterWords, reason };
	await fa.writeText(sidecar, JSON.stringify(meta, null, 2));
}

export interface RecoveryItem {
	id: string;
	scenePath: string;
	beforeBodyPath: string;
	deletedAt: string;
	beforeWords: number;
	afterWords: number;
}

export async function listRecoveries(
	fa: InkwellFileAdapter, projectRoot: string,
): Promise<RecoveryItem[]> {
	const dir = fa.join(projectRoot, '.inkwell', 'recover');
	if (!(await fa.isDirectory(dir))) { return []; }
	const entries = await fa.listEntries(dir);
	const out: RecoveryItem[] = [];
	for (const e of entries) {
		if (!e.endsWith('.json')) { continue; }
		try {
			const meta = JSON.parse(await fa.readText(fa.join(dir, e))) as Sidecar;
			const age = Date.now() - new Date(meta.deletedAt).getTime();
			if (age > TTL_MS) {
				// Expired — clean up.
				try { await fa.remove(fa.join(dir, e)); } catch { /* skip */ }
				try { await fa.remove(fa.join(dir, e.replace(/\.json$/, '.md'))); } catch { /* skip */ }
				continue;
			}
			out.push({
				id: e.replace(/\.json$/, ''),
				scenePath: meta.scenePath,
				beforeBodyPath: fa.join(dir, e.replace(/\.json$/, '.md')),
				deletedAt: meta.deletedAt,
				beforeWords: meta.beforeWords,
				afterWords: meta.afterWords,
			});
		} catch { /* skip */ }
	}
	return out.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

export async function dismissRecovery(
	fa: InkwellFileAdapter, projectRoot: string, id: string,
): Promise<void> {
	const dir = fa.join(projectRoot, '.inkwell', 'recover');
	try { await fa.remove(fa.join(dir, id + '.json')); } catch { /* skip */ }
	try { await fa.remove(fa.join(dir, id + '.md')); } catch { /* skip */ }
}
