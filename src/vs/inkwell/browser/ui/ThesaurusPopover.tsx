/*---------------------------------------------------------------------------------------------
 *  Inkwell — right-click thesaurus popover.
 *
 *  Opens at the cursor when the user right-clicks a word in the editor. Shows
 *  synonyms and a brief gloss. Click a synonym to replace the word in place.
 *  Honors banned-phrase list (see Wellness or future BannedPhrases module).
 *--------------------------------------------------------------------------------------------*/

import * as React from 'react';
import { lookup, ThesaurusEntry } from '../services/thesaurus.js';

interface Pos { top: number; left: number }

interface Props {
	pos: Pos | null;
	word: string;
	onPick: (replacement: string) => void;
	onClose: () => void;
}

export function ThesaurusPopover({ pos, word, onPick, onClose }: Props) {
	const entries = React.useMemo(() => lookup(word), [word]);

	React.useEffect(() => {
		const onDoc = (e: MouseEvent) => {
			const t = e.target as HTMLElement;
			if (!t.closest('.thesaurus-popover')) { onClose(); }
		};
		const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { onClose(); } };
		document.addEventListener('mousedown', onDoc);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('mousedown', onDoc);
			document.removeEventListener('keydown', onKey);
		};
	}, [onClose]);

	if (!pos) { return null; }

	if (entries.length === 0) {
		return (
			<div className="thesaurus-popover" style={{ top: pos.top, left: pos.left }}>
				<div className="th-h">
					<span className="th-word">{word}</span>
					<span className="th-empty">no entry — try the AI "More like this" command</span>
				</div>
			</div>
		);
	}

	return (
		<div className="thesaurus-popover" style={{ top: pos.top, left: pos.left }}>
			{entries.map((e, i) => <ThesaurusSection key={i} entry={e} onPick={onPick} originalWord={word} />)}
		</div>
	);
}

function ThesaurusSection({ entry, onPick, originalWord }: { entry: ThesaurusEntry; onPick: (s: string) => void; originalWord: string }) {
	return (
		<div className="th-section">
			<div className="th-h">
				<span className="th-word">{entry.word}</span>
				{entry.gloss && <span className="th-gloss">{entry.gloss}</span>}
			</div>
			<div className="th-syns">
				{entry.synonyms.map(syn => (
					<button
						key={syn}
						className="th-syn"
						onClick={() => onPick(matchCase(syn, originalWord))}
					>{syn}</button>
				))}
			</div>
		</div>
	);
}

// Preserve initial-cap or all-caps of the original word in the replacement.
function matchCase(replacement: string, original: string): string {
	if (!original) { return replacement; }
	if (original === original.toUpperCase()) { return replacement.toUpperCase(); }
	if (original[0] === original[0].toUpperCase()) { return replacement[0].toUpperCase() + replacement.slice(1); }
	return replacement;
}
