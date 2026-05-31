/*---------------------------------------------------------------------------------------------
 *  Inkwell — snapshot service (M10 lite).
 *
 *  Lightweight alternative to git: copies manuscript/, codex/, outline/, notes/
 *  into .inkwell/snapshots/<name>/ on demand. Restore replaces the live folders
 *  with the snapshot. A snapshot index lives at .inkwell/snapshots.json.
 *
 *  Trade-offs vs. real git: no per-line diff, no branching merge, no remote
 *  push. But: transparent, zero-dep, and a writer never sees git commands.
 *--------------------------------------------------------------------------------------------*/

import type { ManuscriptService } from './manuscriptService.js';
import { contentTransactionId, copyProjectContent, installStagedProjectContent } from './projectContent.js';

interface SnapshotIndex {
	snapshots: Array<{ name: string; createdAt: string; words: number }>;
}

async function readIndex(service: ManuscriptService): Promise<SnapshotIndex> {
	const fa = service.adapter;
	const p = fa.join(service.projectRoot, '.inkwell', 'snapshots.json');
	try {
		const raw = await fa.readText(p);
		return JSON.parse(raw) as SnapshotIndex;
	} catch { return { snapshots: [] }; }
}

async function writeIndex(service: ManuscriptService, idx: SnapshotIndex): Promise<void> {
	const fa = service.adapter;
	const dir = fa.join(service.projectRoot, '.inkwell');
	await fa.mkdir(dir);
	await fa.writeText(fa.join(dir, 'snapshots.json'), JSON.stringify(idx, null, 2));
}

export async function listSnapshots(service: ManuscriptService): Promise<Array<{ name: string; createdAt: string }>> {
	const idx = await readIndex(service);
	return idx.snapshots.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
		.map(s => ({ name: s.name, createdAt: s.createdAt }));
}

export async function takeSnapshot(service: ManuscriptService, name: string): Promise<void> {
	const fa = service.adapter;
	const root = service.projectRoot;
	const requestedName = sanitize(name);
	let storedName = requestedName;
	let dest = fa.join(root, '.inkwell', 'snapshots', storedName);
	if (await fa.exists(dest)) {
		let suffix = Date.now();
		do {
			storedName = `${requestedName}-${suffix++}`;
			dest = fa.join(root, '.inkwell', 'snapshots', storedName);
		} while (await fa.exists(dest));
	}
	const stage = fa.join(root, '.inkwell', 'snapshots', `.${contentTransactionId(storedName)}`);
	await copyProjectContent(fa, root, stage);
	await fa.rename(stage, dest);
	// Compute approximate words from manuscript count for index display
	let words = 0;
	try {
		const project = await service.load();
		words = project.manuscript.reduce((n: number, a) => n + a.wordCount, 0);
	} catch { /* skip */ }
	const idx = await readIndex(service);
	idx.snapshots.push({ name: storedName, createdAt: new Date().toISOString(), words });
	await writeIndex(service, idx);
}

export async function restoreSnapshot(service: ManuscriptService, name: string): Promise<void> {
	const fa = service.adapter;
	const root = service.projectRoot;
	const src = fa.join(root, '.inkwell', 'snapshots', sanitize(name));
	if (!(await fa.isDirectory(src))) { throw new Error('Snapshot not found'); }

	// Stash the current state into a safety snapshot so the user can roll back.
	const safety = `before-restore-${Date.now()}`;
	await takeSnapshot(service, safety);

	const transactionRoot = fa.join(root, '.inkwell', 'transactions', contentTransactionId('restore'));
	const incoming = fa.join(transactionRoot, 'incoming');
	const previous = fa.join(transactionRoot, 'previous');
	let installed = false;
	try {
		await copyProjectContent(fa, src, incoming);
		await installStagedProjectContent(fa, root, incoming, previous);
		installed = true;
	} finally {
		if (installed) {
			try { await fa.remove(transactionRoot); } catch { /* retain remnants for manual recovery */ }
		}
	}
}

function sanitize(s: string): string {
	return s.replace(/[^a-zA-Z0-9_.-]+/g, '-').slice(0, 64) || 'snapshot';
}
