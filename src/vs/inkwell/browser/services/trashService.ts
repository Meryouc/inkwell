/*---------------------------------------------------------------------------------------------
 *  Inkwell - recoverable deletion of author content.
 *
 *  Author-created files are moved into the project trash rather than removed
 *  from disk. The metadata file preserves the original location for restore.
 *--------------------------------------------------------------------------------------------*/

import type { InkwellFileAdapter } from './fileAdapter.js';

export interface TrashEntry {
	id: string;
	originalPath: string;
	storedPath: string;
	deletedAt: string;
	kind?: 'author-content' | 'draft';
	draft?: {
		id: string;
		number: number;
		label: string;
		createdAt: string;
		wordCount: number;
		notes?: string;
		pass?: 'macro' | 'micro' | 'polish' | 'other';
	};
}

function isWithinPath(absPath: string, root: string): boolean {
	const normalizedRoot = root.replace(/[\\/]+$/, '');
	return absPath === normalizedRoot
		|| absPath.startsWith(normalizedRoot + '\\')
		|| absPath.startsWith(normalizedRoot + '/');
}

export async function moveToTrash(
	fa: InkwellFileAdapter,
	projectRoot: string,
	absPath: string,
	context: Pick<TrashEntry, 'kind' | 'draft'> = { kind: 'author-content' },
): Promise<TrashEntry> {
	const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
	const base = fa.basename(absPath).replace(/[^a-zA-Z0-9_.-]+/g, '-');
	const id = `${stamp}__${base}__${Math.random().toString(36).slice(2, 8)}`;
	const entryRoot = fa.join(projectRoot, '.inkwell', 'trash', id);
	const storedPath = fa.join(entryRoot, fa.basename(absPath));
	const entry: TrashEntry = { id, originalPath: absPath, storedPath, deletedAt: new Date().toISOString(), ...context };

	await fa.mkdir(entryRoot);
	await fa.rename(absPath, storedPath);
	try {
		await fa.writeText(fa.join(entryRoot, 'trash.json'), JSON.stringify(entry, null, 2));
		return entry;
	} catch (error) {
		try { await fa.rename(storedPath, absPath); } catch { /* keep recoverable item in trash */ }
		throw error;
	}
}

export async function listTrash(fa: InkwellFileAdapter, projectRoot: string): Promise<TrashEntry[]> {
	const root = fa.join(projectRoot, '.inkwell', 'trash');
	if (!(await fa.isDirectory(root))) { return []; }
	const entries: TrashEntry[] = [];
	for (const id of await fa.listEntries(root)) {
		try {
			const raw = await fa.readText(fa.join(root, id, 'trash.json'));
			const item = JSON.parse(raw) as TrashEntry;
			if (item.id && item.originalPath && item.storedPath && await fa.exists(item.storedPath)) {
				entries.push(item);
			}
		} catch { /* damaged metadata must not delete the stored material */ }
	}
	return entries.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

export async function restoreTrashEntry(
	fa: InkwellFileAdapter,
	projectRoot: string,
	entry: TrashEntry,
): Promise<void> {
	const entryRoot = fa.join(projectRoot, '.inkwell', 'trash', entry.id);
	if (!isWithinPath(entry.storedPath, entryRoot) || !isWithinPath(entry.originalPath, projectRoot)) {
		throw new Error('This Trash item points outside the project and cannot be restored.');
	}
	if (!(await fa.exists(entry.storedPath))) {
		throw new Error('This Trash item no longer contains restorable content.');
	}
	if (await fa.exists(entry.originalPath)) {
		throw new Error('A file already exists at the original location. Move or rename it before restoring.');
	}
	await fa.mkdir(fa.dirname(entry.originalPath));
	await fa.rename(entry.storedPath, entry.originalPath);
	try { await fa.remove(entryRoot); } catch { /* restored content is already safe */ }
}
