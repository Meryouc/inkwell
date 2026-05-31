/*---------------------------------------------------------------------------------------------
 *  Inkwell — banned-phrase list (Tier 1 #3).
 *
 *  A personal cliché filter. The writer adds phrases they want to never use
 *  again ("ghost of a smile", "her breath hitched", "eyes like storms").
 *  Persisted to `~/.inkwell/banned-phrases.json`. Two effects:
 *
 *    1. Highlight occurrences in the editor (in the same style as adverb chastity).
 *    2. Append to every AI prompt as "do not use these phrases".
 *
 *  Writers report this is the #2 unmet want across Sudowrite / NovelCrafter
 *  communities — AI tools recycle stock phrasing and there's no opt-out.
 *--------------------------------------------------------------------------------------------*/

import { getDefaultFileAdapter } from '../services/fileAdapter.js';

// No default phrases — we have no way of knowing which clichés a given author
// considers off-limits, and a seeded list silently shapes both highlighting
// and AI prompts. The user adds their own from Settings → AI Assistant.
const DEFAULT_BANNED: string[] = [];

function path(): string {
	const fa = getDefaultFileAdapter();
	return fa.join(fa.homedir(), '.inkwell', 'banned-phrases.json');
}

let cache: string[] | null = null;
let loadedAt = 0;

export async function readBanned(): Promise<string[]> {
	if (cache && Date.now() - loadedAt < 10_000) { return cache; }
	const fa = getDefaultFileAdapter();
	try {
		const raw = await fa.readText(path());
		const parsed = JSON.parse(raw);
		cache = Array.isArray(parsed) ? parsed.filter(s => typeof s === 'string') : DEFAULT_BANNED.slice();
	} catch {
		cache = DEFAULT_BANNED.slice();
	}
	loadedAt = Date.now();
	return cache;
}

export async function writeBanned(phrases: string[]): Promise<void> {
	const fa = getDefaultFileAdapter();
	const dir = fa.join(fa.homedir(), '.inkwell');
	await fa.mkdir(dir);
	await fa.writeText(path(), JSON.stringify(phrases, null, 2));
	cache = phrases.slice();
	loadedAt = Date.now();
}

/** Build a regex that matches any banned phrase (whole-word, case-insensitive). */
export function bannedRegex(phrases: string[]): RegExp | null {
	if (phrases.length === 0) { return null; }
	const escaped = phrases
		.filter(p => p.trim())
		.map(p => p.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
	if (escaped.length === 0) { return null; }
	return new RegExp(`\\b(${escaped.join('|')})\\b`, 'gi');
}

/** For an AI prompt: a "do not use these phrases" stanza. */
export function bannedPromptStanza(phrases: string[]): string {
	if (phrases.length === 0) { return ''; }
	return `\n\nAVOID these phrases entirely — the author has banned them:\n${phrases.map(p => '- ' + p).join('\n')}`;
}
