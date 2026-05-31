/*---------------------------------------------------------------------------------------------
 *  Inkwell — continuous codex sync.
 *
 *  Scans recent scene prose for proper nouns and capitalized entities that
 *  look like they should be in the codex but aren't. Returns a list of
 *  proposals the writer can accept (creates the codex entry) or dismiss.
 *
 *  Pure heuristic; runs entirely locally. No AI required.
 *
 *  Heuristic rules:
 *    - Capitalized two-word sequences ("Elena Hartwell") are character-likely
 *    - Capitalized single words appearing >= 3 times count
 *    - "the " followed by Capitalized = place-likely ("the Salt House")
 *    - Names already in codex (incl. aliases) are filtered out
 *    - Common stop-words and sentence-start false-positives are filtered
 *--------------------------------------------------------------------------------------------*/

import type { Project, CodexEntry } from '../state/projectTypes.js';
import type { InkwellFileAdapter } from './fileAdapter.js';
import { parseFrontmatter } from './frontmatter.js';

export interface CodexProposal {
	name: string;
	guessCategory: 'characters' | 'places' | 'items' | 'lore';
	mentions: number;
	contextSnippets: string[];   // ≤ 3 sample sentences
	relatedTo?: string;          // existing codex entry it might extend (alias?)
}

const STOPWORD_NAMES = new Set([
	'The', 'A', 'An', 'But', 'And', 'Or', 'So', 'For', 'Yet', 'Nor',
	'I', 'You', 'He', 'She', 'It', 'We', 'They', 'My', 'Your', 'His', 'Her', 'Its', 'Our', 'Their',
	'This', 'That', 'These', 'Those', 'There', 'Here',
	'Mr', 'Mrs', 'Ms', 'Dr', 'Sir', 'Madam', 'Mister',
	'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
	'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
	'September', 'October', 'November', 'December',
	'God', 'Lord', 'Jesus', 'Christ',
	'Chapter', 'Scene', 'Part', 'Book',
]);

const PLACE_HINTS = /\b(street|road|lane|avenue|hall|bridge|river|mountain|city|town|village|house|tower|castle|valley|sea|wood|forest|kingdom|abbey|palace|cathedral|harbor|harbour|cove|gate|hill|chapel|inn)\b/i;
const SAID_HINTS = /\b(said|asked|whispered|murmured|replied|answered|shouted|nodded|smiled|frowned|sighed)\b/i;

interface RawMention {
	name: string;
	idx: number;        // first-occurrence char offset
	sentence: string;
}

function collectMentions(body: string): RawMention[] {
	const out: RawMention[] = [];
	const sentenceRe = /[^.!?]+[.!?]+/g;
	let m: RegExpExecArray | null;
	while ((m = sentenceRe.exec(body))) {
		const sentence = m[0].trim();
		const offset = m.index;
		// Find capitalized words/phrases inside this sentence. Skip the very first word
		// (sentence-start cap is too noisy).
		const cleanSent = sentence.replace(/^[^A-Za-z]+/, ' ');
		const start = sentence.length - cleanSent.length;
		const propRe = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/g;
		let pm: RegExpExecArray | null;
		const seen = new Set<string>();
		while ((pm = propRe.exec(cleanSent))) {
			const local = pm.index;
			// Skip if at sentence start (still capitalized but probably sentence-start)
			if (local < 4) { continue; }
			const candidate = pm[1].trim();
			if (seen.has(candidate)) { continue; }
			seen.add(candidate);
			const first = candidate.split(/\s+/)[0];
			if (STOPWORD_NAMES.has(first)) { continue; }
			// Reject all-cap and 1-letter
			if (candidate.length < 3) { continue; }
			out.push({ name: candidate, idx: offset + start + local, sentence });
		}
	}
	return out;
}

export async function proposeCodexUpdates(
	project: Project,
	fa: InkwellFileAdapter,
	options?: { minMentions?: number; maxProposals?: number },
): Promise<CodexProposal[]> {
	const minMentions = options?.minMentions ?? 3;
	const maxProposals = options?.maxProposals ?? 30;

	// Build set of names already in the codex (incl. aliases) for filtering
	const known = new Set<string>();
	const allEntries: CodexEntry[] = [
		...project.codex.characters, ...project.codex.places, ...project.codex.items,
		...project.codex.lore, ...project.codex.factions, ...project.codex.symbols,
		...project.codex.arguments,
	];
	for (const e of allEntries) {
		known.add(e.name.toLowerCase());
		for (const a of (e.aliases ?? [])) { known.add(a.toLowerCase()); }
	}

	// Collect all mentions across the manuscript
	const tally = new Map<string, { mentions: number; samples: string[]; placeHints: number; saidHints: number }>();
	for (const act of project.manuscript) {
		for (const ch of act.chapters) {
			for (const sc of ch.scenes) {
				try {
					const raw = await fa.readText(sc.path);
					const { body } = parseFrontmatter(raw);
					const clean = body.replace(/<!--¶id:[a-z0-9]+-->/g, '');
					const mentions = collectMentions(clean);
					for (const m of mentions) {
						const k = m.name;
						if (known.has(k.toLowerCase())) { continue; }
						// Skip first-word-of-mention if it's a known entry first name
						const firstWord = k.split(/\s+/)[0];
						if (known.has(firstWord.toLowerCase())) { continue; }
						const cur = tally.get(k) ?? { mentions: 0, samples: [], placeHints: 0, saidHints: 0 };
						cur.mentions++;
						if (cur.samples.length < 3 && !cur.samples.includes(m.sentence)) {
							cur.samples.push(m.sentence.length > 180 ? m.sentence.slice(0, 177) + '…' : m.sentence);
						}
						if (PLACE_HINTS.test(m.sentence)) { cur.placeHints++; }
						if (SAID_HINTS.test(m.sentence)) { cur.saidHints++; }
						tally.set(k, cur);
					}
				} catch { /* skip */ }
			}
		}
	}

	const proposals: CodexProposal[] = [];
	for (const [name, info] of tally) {
		if (info.mentions < minMentions) { continue; }
		let cat: CodexProposal['guessCategory'] = 'lore';
		if (info.saidHints >= Math.max(1, Math.floor(info.mentions / 3))) { cat = 'characters'; }
		else if (info.placeHints >= 1) { cat = 'places'; }
		else if (/^[A-Z][a-z]+(\s+[A-Z][a-z]+)?$/.test(name) && name.split(/\s+/).length <= 2) {
			cat = 'characters';     // capitalised proper noun, no dialogue context — still likely a name
		}
		proposals.push({
			name, guessCategory: cat, mentions: info.mentions,
			contextSnippets: info.samples,
		});
	}

	proposals.sort((a, b) => b.mentions - a.mentions);
	return proposals.slice(0, maxProposals);
}
