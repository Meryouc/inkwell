/*---------------------------------------------------------------------------------------------
 *  Inkwell — first-class drafts (Tier-1 explicit ask).
 *
 *  A writer working on Draft 2 should never fear losing Draft 1. This service
 *  manages numbered drafts under `<project>/.inkwell/drafts/d<N>/`. Each
 *  draft is a frozen copy of manuscript/ or books/, codex/, outline/, notes/
 *  plus the inkwell.json manifest at the moment it was created.
 *
 *  Switching drafts swaps the live folders out for the chosen draft's frozen
 *  copy. Before any switch, the *current* live state is auto-saved as a new
 *  numbered draft so nothing is ever lost.
 *
 *  Drafts are listed in <project>/.inkwell/drafts/index.json.
 *--------------------------------------------------------------------------------------------*/

import type { ManuscriptService } from './manuscriptService.js';
import { contentTransactionId, copyProjectContent, installStagedProjectContent } from './projectContent.js';
import { moveToTrash } from './trashService.js';

export interface DraftEntry {
	id: string;           // d1, d2, …
	number: number;       // ordinal
	label: string;        // user-given name
	createdAt: string;    // ISO
	wordCount: number;
	notes?: string;
	pass?: 'macro' | 'micro' | 'polish' | 'other';   // Bell's revision distinction
}

interface DraftIndex {
	currentDraft: string; // id of active draft (working tree)
	drafts: DraftEntry[];
}

function draftsRoot(svc: ManuscriptService): string {
	return svc.adapter.join(svc.projectRoot, '.inkwell', 'drafts');
}

function indexPath(svc: ManuscriptService): string {
	return svc.adapter.join(draftsRoot(svc), 'index.json');
}

async function readIndex(svc: ManuscriptService): Promise<DraftIndex> {
	const fa = svc.adapter;
	try {
		const raw = await fa.readText(indexPath(svc));
		return JSON.parse(raw) as DraftIndex;
	} catch { return { currentDraft: 'live', drafts: [] }; }
}

async function writeIndex(svc: ManuscriptService, idx: DraftIndex): Promise<void> {
	const fa = svc.adapter;
	await fa.mkdir(draftsRoot(svc));
	await fa.writeText(indexPath(svc), JSON.stringify(idx, null, 2));
}

async function approxWordCount(svc: ManuscriptService, manuscriptDir?: string): Promise<number> {
	const fa = svc.adapter;
	const root = manuscriptDir ?? fa.join(svc.projectRoot, 'manuscript');
	if (!(await fa.isDirectory(root))) { return 0; }
	let total = 0;
	const walk = async (dir: string): Promise<void> => {
		for (const entry of await fa.listEntries(dir)) {
			if (entry.startsWith('.')) { continue; }
			const full = fa.join(dir, entry);
			if (await fa.isDirectory(full)) { await walk(full); continue; }
			if (!/\.(md|markdown|txt)$/i.test(entry)) { continue; }
			try {
				const raw = await fa.readText(full);
				const matches = raw.match(/\b[\p{L}'\-]+\b/gu);
				if (matches) { total += matches.length; }
			} catch { /* skip */ }
		}
	};
	await walk(root);
	return total;
}

export async function listDrafts(svc: ManuscriptService): Promise<DraftIndex> {
	return readIndex(svc);
}

export async function createDraft(svc: ManuscriptService, label: string, notes?: string, pass?: DraftEntry['pass']): Promise<DraftEntry> {
	const fa = svc.adapter;
	const idx = await readIndex(svc);
	const number = (idx.drafts.reduce((m, d) => Math.max(m, d.number), 0)) + 1;
	const id = `d${number}`;
	const dir = fa.join(draftsRoot(svc), id);
	const stage = fa.join(draftsRoot(svc), `.${contentTransactionId(id)}`);
	await copyProjectContent(fa, svc.projectRoot, stage);
	await fa.rename(stage, dir);
	const entry: DraftEntry = {
		id, number, label: label || `Draft ${number}`,
		createdAt: new Date().toISOString(),
		wordCount: await approxWordCount(svc),
		notes, pass,
	};
	idx.drafts.push(entry);
	await writeIndex(svc, idx);
	return entry;
}

/** Switch to a stored draft. Auto-saves current live state as a new draft first. */
export async function switchToDraft(svc: ManuscriptService, draftId: string): Promise<void> {
	const fa = svc.adapter;
	const idx = await readIndex(svc);
	const target = idx.drafts.find(d => d.id === draftId);
	if (!target) { throw new Error(`Draft ${draftId} not found`); }

	// Auto-save current as a "from-X" draft so the user can return.
	const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
	await createDraft(svc, `auto-before-switch-${stamp}`, `Auto-saved before switching to ${target.label}`);

	const transactionRoot = fa.join(svc.projectRoot, '.inkwell', 'transactions', contentTransactionId('draft-switch'));
	let installed = false;
	try {
		const incoming = fa.join(transactionRoot, 'incoming');
		await copyProjectContent(fa, fa.join(draftsRoot(svc), draftId), incoming);
		await installStagedProjectContent(fa, svc.projectRoot, incoming, fa.join(transactionRoot, 'previous'));
		installed = true;
	} finally {
		if (installed) {
			try { await fa.remove(transactionRoot); } catch { /* retain remnants for manual recovery */ }
		}
	}

	// Update index
	const fresh = await readIndex(svc);
	fresh.currentDraft = draftId;
	await writeIndex(svc, fresh);
}

export async function deleteDraft(svc: ManuscriptService, draftId: string): Promise<void> {
	const fa = svc.adapter;
	const idx = await readIndex(svc);
	const target = idx.drafts.find(d => d.id === draftId);
	if (!target) { return; }
	const draftPath = fa.join(draftsRoot(svc), draftId);
	if (await fa.exists(draftPath)) {
		await moveToTrash(fa, svc.projectRoot, draftPath, { kind: 'draft', draft: { ...target } });
	}
	idx.drafts = idx.drafts.filter(d => d.id !== draftId);
	if (idx.currentDraft === draftId) { idx.currentDraft = 'live'; }
	await writeIndex(svc, idx);
}

export async function restoreDraftRecord(svc: ManuscriptService, draft: DraftEntry): Promise<void> {
	const idx = await readIndex(svc);
	if (!idx.drafts.some(existing => existing.id === draft.id)) {
		idx.drafts.push(draft);
		await writeIndex(svc, idx);
	}
}

export async function renameDraft(svc: ManuscriptService, draftId: string, newLabel: string): Promise<void> {
	const idx = await readIndex(svc);
	const d = idx.drafts.find(x => x.id === draftId);
	if (!d) { return; }
	d.label = newLabel;
	await writeIndex(svc, idx);
}
