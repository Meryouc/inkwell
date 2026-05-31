/*---------------------------------------------------------------------------------------------
 *  Inkwell — Solo Voice filter (Browne, ch. 12).
 *
 *  Read all of one character's dialogue back-to-back to test voice consistency.
 *  Attribution heuristic: a line of dialogue is "spoken by X" when either
 *
 *    (a) it is followed within ~80 characters by `said X` / `X said` / one of
 *        ASK/WHISPER/MURMUR/SHOUT/REPLY/ANSWER verbs + X,
 *    (b) the previous attributed line was X's and no other speaker has
 *        intervened (Browne: dialogue tags "stick" until the next attribution).
 *
 *  Skip everything where (a) doesn't match the codex character's name +
 *  aliases.
 *--------------------------------------------------------------------------------------------*/

import type { Project, CodexEntry } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';

export interface SoloLine {
	text: string;
	scenePath: string;
	sceneTitle: string;
	paragraphIdx: number;
	attribution: 'explicit' | 'inferred' | 'fallback';
}

const SAID_VERBS = [
	'said', 'asked', 'replied', 'answered', 'whispered', 'murmured',
	'shouted', 'snapped', 'muttered', 'sighed', 'noted', 'remarked',
	'admitted', 'observed', 'declared', 'agreed', 'cried',
];

const DIALOGUE_RE = /["“]([^"”\n]+)["”]/g;

function namesFor(entry: CodexEntry): string[] {
	return [entry.name, ...(entry.aliases ?? [])].filter(Boolean);
}

function escapeRe(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function extractSoloVoice(
	project: Project,
	fa: InkwellFileAdapter,
	character: CodexEntry,
): Promise<SoloLine[]> {
	const names = namesFor(character);
	if (names.length === 0) { return []; }
	const nameAlternation = names.map(escapeRe).join('|');
	const verbAlternation = SAID_VERBS.join('|');

	// "Hello," said Maren.   or   Maren said. "Hello,"
	const afterTagRE = new RegExp(`\\s*[,.]?\\s*(?:${verbAlternation})\\s+(${nameAlternation})\\b`, 'i');
	const beforeTagRE = new RegExp(`\\b(${nameAlternation})\\s+(?:${verbAlternation})\\b`, 'i');

	const out: SoloLine[] = [];
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) {
				try {
					const raw = await fa.readText(sc.path);
					const { body } = parseFrontmatter(raw);
					const paras = body.replace(/<!--¶id:[a-z0-9]+-->/g, '').split(/\n\n+/);
					let lastSpeaker: string | null = null;
					for (let i = 0; i < paras.length; i++) {
						const para = paras[i];
						const matches = [...para.matchAll(DIALOGUE_RE)];
						if (matches.length === 0) { lastSpeaker = null; continue; }
						for (const m of matches) {
							const quoted = m[1].trim();
							if (!quoted) { continue; }
							const idx = (m.index ?? 0) + m[0].length;
							const after = para.slice(idx, idx + 80);
							const before = para.slice(Math.max(0, (m.index ?? 0) - 80), m.index ?? 0);
							let attribution: SoloLine['attribution'] | null = null;
							if (afterTagRE.test(after) || beforeTagRE.test(before)) {
								attribution = 'explicit';
								lastSpeaker = character.name;
							} else if (lastSpeaker === character.name) {
								// New paragraph from same speaker continuing — Browne: tags stick
								attribution = 'inferred';
							} else {
								// Could still be character's line if no other speaker has appeared
								// in this paragraph. Skip — conservative.
								continue;
							}
							out.push({
								text: quoted, scenePath: sc.path, sceneTitle: sc.title,
								paragraphIdx: i, attribution,
							});
						}
					}
				} catch { /* skip */ }
			}
		}
	}
	return out;
}
