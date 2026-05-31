/*---------------------------------------------------------------------------------------------
 *  Inkwell — submission tracker (Bingham, ch. 33-36).
 *
 *  Tracks queries to agents/editors with status, sent dates, and an automatic
 *  6-week follow-up reminder. Stored in ~/.inkwell/submissions.json, NOT in the
 *  project — querying activity often spans multiple manuscripts.
 *--------------------------------------------------------------------------------------------*/

import { getDefaultFileAdapter, type InkwellFileAdapter } from './fileAdapter.js';

export type SubmissionStatus =
	| 'drafted'
	| 'queried'
	| 'partial'
	| 'full'
	| 'offer'
	| 'rejection'
	| 'withdrawn';

export interface Submission {
	id: string;
	agentName: string;
	agency?: string;
	manuscript: string;       // project title
	queryType?: string;       // "query letter", "synopsis + 50 pages", etc.
	status: SubmissionStatus;
	sentDate: string;         // ISO date
	responseDate?: string;
	notes?: string;
	guidelinesUrl?: string;
}

const FOLLOW_UP_DAYS = 42;   // Bingham: 6 weeks before nudging.

async function filePath(fa: InkwellFileAdapter): Promise<string> {
	const dir = fa.join(fa.homedir(), '.inkwell');
	await fa.mkdir(dir);
	return fa.join(dir, 'submissions.json');
}

export async function listSubmissions(): Promise<Submission[]> {
	const fa = getDefaultFileAdapter();
	try {
		const p = await filePath(fa);
		const raw = await fa.readText(p);
		const parsed = JSON.parse(raw) as Submission[];
		return Array.isArray(parsed) ? parsed : [];
	} catch { return []; }
}

async function writeAll(subs: Submission[]): Promise<void> {
	const fa = getDefaultFileAdapter();
	const p = await filePath(fa);
	await fa.writeText(p, JSON.stringify(subs, null, 2));
}

export async function addSubmission(s: Omit<Submission, 'id'>): Promise<Submission> {
	const all = await listSubmissions();
	const id = `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
	const next: Submission = { ...s, id };
	all.unshift(next);
	await writeAll(all);
	return next;
}

export async function updateSubmission(id: string, patch: Partial<Submission>): Promise<void> {
	const all = await listSubmissions();
	const idx = all.findIndex(s => s.id === id);
	if (idx < 0) { return; }
	all[idx] = { ...all[idx], ...patch };
	await writeAll(all);
}

export async function deleteSubmission(id: string): Promise<void> {
	const all = await listSubmissions();
	await writeAll(all.filter(s => s.id !== id));
}

export function needsFollowUp(sub: Submission, now = Date.now()): boolean {
	if (sub.status !== 'queried' && sub.status !== 'partial' && sub.status !== 'full') { return false; }
	const sent = Date.parse(sub.sentDate);
	if (isNaN(sent)) { return false; }
	const days = (now - sent) / (1000 * 60 * 60 * 24);
	return days >= FOLLOW_UP_DAYS;
}

export function daysSinceSent(sub: Submission, now = Date.now()): number {
	const sent = Date.parse(sub.sentDate);
	if (isNaN(sent)) { return 0; }
	return Math.floor((now - sent) / (1000 * 60 * 60 * 24));
}
