/*---------------------------------------------------------------------------------------------
 *  Inkwell — chat history service.
 *
 *  Persists chat sessions per project at <project>/.inkwell/chats/<id>.json.
 *  Allows listing, loading, saving, and deleting sessions.
 *--------------------------------------------------------------------------------------------*/

import type { ManuscriptService } from './manuscriptService.js';

export interface ChatTurn { who: 'You' | 'Inkwell'; when: string; text: string }
export interface ChatSession {
	id: string;
	title: string;
	createdAt: string;
	updatedAt: string;
	turns: ChatTurn[];
}

function chatDir(svc: ManuscriptService): string {
	return svc.adapter.join(svc.projectRoot, '.inkwell', 'chats');
}

export async function listChatSessions(svc: ManuscriptService): Promise<Array<{ id: string; title: string; updatedAt: string; turnCount: number }>> {
	const fa = svc.adapter;
	const dir = chatDir(svc);
	if (!(await fa.isDirectory(dir))) { return []; }
	const files = await fa.listEntries(dir);
	const out: Array<{ id: string; title: string; updatedAt: string; turnCount: number }> = [];
	for (const f of files) {
		if (!f.endsWith('.json')) { continue; }
		try {
			const raw = await fa.readText(fa.join(dir, f));
			const sess = JSON.parse(raw) as ChatSession;
			out.push({ id: sess.id, title: sess.title, updatedAt: sess.updatedAt, turnCount: sess.turns.length });
		} catch { /* skip */ }
	}
	return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function loadChatSession(svc: ManuscriptService, id: string): Promise<ChatSession | null> {
	const fa = svc.adapter;
	const p = fa.join(chatDir(svc), `${id}.json`);
	try {
		const raw = await fa.readText(p);
		return JSON.parse(raw) as ChatSession;
	} catch { return null; }
}

export async function saveChatSession(svc: ManuscriptService, sess: ChatSession): Promise<void> {
	const fa = svc.adapter;
	const dir = chatDir(svc);
	await fa.mkdir(dir);
	const p = fa.join(dir, `${sess.id}.json`);
	await fa.writeText(p, JSON.stringify(sess, null, 2));
}

export async function deleteChatSession(svc: ManuscriptService, id: string): Promise<void> {
	const fa = svc.adapter;
	const p = fa.join(chatDir(svc), `${id}.json`);
	await fa.remove(p);
}

export function newChatSession(): ChatSession {
	const now = new Date().toISOString();
	return {
		id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
		title: 'New conversation',
		createdAt: now,
		updatedAt: now,
		turns: [],
	};
}
